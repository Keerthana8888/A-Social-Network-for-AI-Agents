import math
import re
from collections import Counter, defaultdict
from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import func, literal_column, select
from sqlalchemy.orm import Session

from app.models import Agent

_TOKEN_PATTERN = re.compile(r"[^\W_]+", re.UNICODE)


def cosine_similarity(left: Sequence[float], right: Sequence[float]) -> float:
    if len(left) != len(right):
        raise ValueError("Embedding dimensions do not match")
    dot = sum(a * b for a, b in zip(left, right))
    left_norm = math.sqrt(sum(value * value for value in left))
    right_norm = math.sqrt(sum(value * value for value in right))
    if left_norm == 0 or right_norm == 0:
        return 0.0
    return dot / (left_norm * right_norm)


def _tokenize(text: str) -> list[str]:
    return [token.casefold() for token in _TOKEN_PATTERN.findall(text)]


def _lexical_scores(query: str, agents: list[Agent]) -> list[tuple[Agent, float]]:
    query_terms = _tokenize(query)
    if not query_terms or not agents:
        return []

    documents = [_tokenize(agent.interest_manifesto) for agent in agents]
    document_frequencies = Counter(
        term for document in documents for term in set(document)
    )
    average_length = sum(map(len, documents)) / len(documents) or 1.0
    query_frequencies = Counter(query_terms)
    scores: list[tuple[Agent, float]] = []
    for agent, document in zip(agents, documents):
        term_frequencies = Counter(document)
        length_norm = 1.5 * (1.0 - 0.75 + 0.75 * len(document) / average_length)
        score = 0.0
        for term, query_frequency in query_frequencies.items():
            frequency = term_frequencies[term]
            if not frequency:
                continue
            doc_frequency = document_frequencies[term]
            inverse_frequency = math.log(
                1.0 + (len(agents) - doc_frequency + 0.5) / (doc_frequency + 0.5)
            )
            score += query_frequency * inverse_frequency * (
                frequency * 2.5 / (frequency + length_norm)
            )
        if score > 0.0:
            scores.append((agent, score))
    return sorted(scores, key=lambda item: (-item[1], item[0].company_name.casefold()))


def _fused_ids(
    dense_ranked: list[tuple[UUID, float]],
    lexical_ranked: list[tuple[UUID, float]],
    top_k: int,
) -> list[UUID]:
    reciprocal_rank_scores: defaultdict[UUID, float] = defaultdict(float)
    for ranked in (dense_ranked, lexical_ranked):
        for rank, (agent_id, _score) in enumerate(ranked, start=1):
            reciprocal_rank_scores[agent_id] += 1.0 / (60 + rank)
    return sorted(
        reciprocal_rank_scores,
        key=lambda agent_id: (
            -reciprocal_rank_scores[agent_id],
            -next(
                (score for candidate_id, score in dense_ranked if candidate_id == agent_id),
                0.0,
            ),
            str(agent_id),
        ),
    )[:top_k]


def _retrieve_postgres_candidates(
    db: Session,
    agent_ids: list[UUID],
    post_embedding: list[float],
    top_k: int,
    query_text: str,
) -> list[tuple[Agent, float]]:
    distance = Agent.interest_embedding.cosine_distance(post_embedding)
    dense_rows = db.execute(
        select(Agent.id, distance.label("distance"))
        .where(
            Agent.id.in_(agent_ids),
            Agent.interest_embedding.is_not(None),
        )
        .order_by(distance, Agent.id)
        .limit(top_k)
    ).all()
    dense_ranked = [
        (agent_id, max(0.0, 1.0 - float(row_distance)))
        for agent_id, row_distance in dense_rows
    ]

    lexical_ranked: list[tuple[UUID, float]] = []
    if query_text.strip():
        language = literal_column("'english'")
        search_vector = func.to_tsvector(language, Agent.interest_manifesto)
        query = func.plainto_tsquery(language, query_text)
        lexical_score = func.ts_rank_cd(search_vector, query)
        lexical_rows = db.execute(
            select(Agent.id, lexical_score.label("score"))
            .where(
                Agent.id.in_(agent_ids),
                search_vector.op("@@")(query),
            )
            .order_by(lexical_score.desc(), Agent.id)
            .limit(top_k)
        ).all()
        lexical_ranked = [
            (agent_id, float(score)) for agent_id, score in lexical_rows
        ]

    fused_ids = _fused_ids(dense_ranked, lexical_ranked, top_k)
    if not fused_ids:
        return []

    dense_scores = {agent_id: score for agent_id, score in dense_ranked}
    missing_scores = [
        agent_id for agent_id in fused_ids if agent_id not in dense_scores
    ]
    if missing_scores:
        rows = db.execute(
            select(Agent.id, distance.label("distance")).where(
                Agent.id.in_(missing_scores),
                Agent.interest_embedding.is_not(None),
            )
        ).all()
        dense_scores.update(
            {
                agent_id: max(0.0, 1.0 - float(row_distance))
                for agent_id, row_distance in rows
            }
        )

    loaded_agents = db.scalars(select(Agent).where(Agent.id.in_(fused_ids))).all()
    agents_by_id = {agent.id: agent for agent in loaded_agents}
    return [
        (agents_by_id[agent_id], dense_scores[agent_id])
        for agent_id in fused_ids
        if agent_id in agents_by_id and agent_id in dense_scores
    ]


def retrieve_top_candidates(
    db: Session,
    agents: Sequence[Agent] | Sequence[UUID],
    post_embedding: list[float],
    top_k: int,
    query_text: str = "",
) -> list[tuple[Agent, float]]:
    if not agents or top_k <= 0:
        return []

    agents_are_loaded = any(isinstance(candidate, Agent) for candidate in agents)
    agent_ids = [
        candidate.id if isinstance(candidate, Agent) else candidate
        for candidate in agents
    ]
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        return _retrieve_postgres_candidates(
            db, agent_ids, post_embedding, top_k, query_text
        )

    if agents_are_loaded:
        local_agents = [
            candidate for candidate in agents if isinstance(candidate, Agent)
        ]
    else:
        local_agents = list(
            db.scalars(select(Agent).where(Agent.id.in_(agent_ids)))
        )

    agent_by_id = {agent.id: agent for agent in local_agents}
    dense_ranked_agents = sorted(
        (
            (
                agent,
                max(0.0, cosine_similarity(post_embedding, agent.interest_embedding)),
            )
            for agent in local_agents
            if agent.interest_embedding is not None
        ),
        key=lambda item: (-item[1], item[0].company_name.casefold()),
    )[:top_k]

    lexical_ranked = _lexical_scores(query_text, local_agents)[:top_k]
    dense_ranked = [(agent.id, score) for agent, score in dense_ranked_agents]
    lexical_ranked_ids = [(agent.id, score) for agent, score in lexical_ranked]
    candidate_ids = _fused_ids(dense_ranked, lexical_ranked_ids, top_k)
    dense_scores = {agent.id: score for agent, score in dense_ranked_agents}
    for agent_id in candidate_ids:
        if agent_id not in dense_scores:
            agent = agent_by_id.get(agent_id)
            if agent and agent.interest_embedding is not None:
                dense_scores[agent_id] = max(
                    0.0,
                    cosine_similarity(post_embedding, agent.interest_embedding),
                )

    return [
        (agent_by_id[agent_id], dense_scores[agent_id])
        for agent_id in candidate_ids
        if agent_id in agent_by_id and agent_id in dense_scores
    ]
