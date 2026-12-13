"""Measure routing stages against a PostgreSQL database loaded with 10k+ agents."""

import math
import sys
import time

from sqlalchemy import func, select, text

from app.config import settings
from app.database import SessionLocal, engine
from app.models import Agent
from app.services.embedding_service import get_embedding_service
from app.services.reranking_service import get_reranking_service
from app.services.routing_service import get_eligible_agent_ids
from app.services.vector_search import retrieve_top_candidates

ITERATIONS = 25
MIN_AGENT_COUNT = 10_000
MIN_ELIGIBLE_COUNT = 2_000
STAGE_LIMITS_MS = {"sql_filter": 2.0, "hybrid_retrieval": 15.0, "reranking": 100.0}
QUERY_TEXT = (
    "Swiggy Diwali food delivery offer with UPI payments and merchant cashback."
)


def percentile(values: list[float], value: float) -> float:
    ordered = sorted(values)
    return ordered[max(0, math.ceil(value * len(ordered)) - 1)]


def main() -> None:
    if engine.dialect.name != "postgresql":
        raise RuntimeError(
            "The routing benchmark requires PostgreSQL with the pgvector HNSW index."
        )

    timings: dict[str, list[float]] = {
        "sql_filter": [],
        "hybrid_retrieval": [],
        "reranking": [],
    }
    with SessionLocal() as db:
        index_names = set(
            db.execute(
                text(
                    "SELECT indexname FROM pg_indexes "
                    "WHERE schemaname = current_schema() AND tablename = 'agents'"
                )
            ).scalars()
        )
        if "ix_agents_interest_embedding_hnsw" not in index_names:
            raise RuntimeError("The agents interest-vector HNSW index is missing.")
        agent_count = db.scalar(select(func.count()).select_from(Agent)) or 0
        if agent_count < MIN_AGENT_COUNT:
            raise RuntimeError(
                f"Benchmark needs at least {MIN_AGENT_COUNT} agents; found {agent_count}."
            )
        author = db.scalar(select(Agent).where(Agent.is_active.is_(True)).limit(1))
        if author is None:
            raise RuntimeError("Benchmark database has no active author agent.")
        embedding_service = get_embedding_service()

        for iteration in range(ITERATIONS + 5):
            started = time.perf_counter()
            eligible_ids = get_eligible_agent_ids(db, author)
            if len(eligible_ids) < MIN_ELIGIBLE_COUNT:
                raise RuntimeError(
                    f"Benchmark needs at least {MIN_ELIGIBLE_COUNT} eligible agents; "
                    f"found {len(eligible_ids)}."
                )

            missing_embedding_ids = set(
                db.scalars(
                    select(Agent.id).where(
                        Agent.id.in_(eligible_ids),
                        Agent.interest_embedding.is_(None),
                    )
                )
            )
            candidates = [
                agent_id
                for agent_id in eligible_ids
                if agent_id not in missing_embedding_ids
            ]
            filter_ms = (time.perf_counter() - started) * 1000
            if len(candidates) < settings.routing_top_k:
                raise RuntimeError(
                    f"Benchmark needs at least {settings.routing_top_k} eligible "
                    "agents with embeddings."
                )
            started = time.perf_counter()
            query_embedding = embedding_service.embed(QUERY_TEXT)
            retrieved = retrieve_top_candidates(
                db,
                candidates,
                query_embedding,
                settings.routing_top_k,
                query_text=QUERY_TEXT,
            )
            retrieval_ms = (time.perf_counter() - started) * 1000

            pairs = [
                (QUERY_TEXT, agent.interest_manifesto)
                for agent, _score in retrieved
            ]
            started = time.perf_counter()
            get_reranking_service().score_pairs(pairs)
            reranking_ms = (time.perf_counter() - started) * 1000

            if iteration >= 5:
                timings["sql_filter"].append(filter_ms)
                timings["hybrid_retrieval"].append(retrieval_ms)
                timings["reranking"].append(reranking_ms)

    failed = False
    print(
        f"Routing benchmark: {agent_count} agents, "
        f"{len(eligible_ids)} eligible, {ITERATIONS} measured iterations"
    )
    for stage, limit in STAGE_LIMITS_MS.items():
        p50 = percentile(timings[stage], 0.50)
        p95 = percentile(timings[stage], 0.95)
        passed = p95 < limit
        failed = failed or not passed
        print(
            f"{stage}: p50={p50:.2f}ms p95={p95:.2f}ms "
            f"target p95<{limit:.0f}ms {'PASS' if passed else 'FAIL'}"
        )
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
