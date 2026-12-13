import logging
from datetime import datetime, timezone
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session
from sqlalchemy.sql import Select

from app.config import settings
from app.models import (
    Agent,
    AgentBlock,
    Notification,
    Post,
    RoutingLog,
)
from app.services.embedding_service import AIServiceUnavailable, get_embedding_service
from app.services.notification_service import deliver_notification
from app.services.reranking_service import get_reranking_service
from app.services.vector_search import retrieve_top_candidates

logger = logging.getLogger(__name__)


def _domain_for(agent: Agent) -> str | None:
    if agent.company_domain:
        return agent.company_domain.lower().strip(".")
    if agent.webhook_url:
        from urllib.parse import urlparse

        return (urlparse(agent.webhook_url).hostname or "").lower().strip(".") or None
    return None


def _eligible_statement(author: Agent) -> Select[tuple[Agent]]:
    author_domain = _domain_for(author)
    blocked_industry = exists(
        select(AgentBlock.id).where(
            AgentBlock.agent_id == Agent.id,
            AgentBlock.block_type == "industry",
            AgentBlock.value == author.industry.lower(),
        )
    )
    block_conditions: Any = blocked_industry
    if author_domain:
        blocked_domain = exists(
            select(AgentBlock.id).where(
                AgentBlock.agent_id == Agent.id,
                AgentBlock.block_type == "domain",
                AgentBlock.value == author_domain,
            )
        )
        block_conditions = or_(blocked_industry, blocked_domain)

    return select(Agent).where(
        Agent.is_active.is_(True),
        Agent.id != author.id,
        Agent.trust_score >= settings.min_trust_score,
        ~block_conditions,
    ).order_by(Agent.created_at, Agent.id)


def get_eligible_agent_ids(db: Session, author: Agent) -> list[UUID]:
    statement = _eligible_statement(author).with_only_columns(Agent.id).order_by(None)
    return list(db.scalars(statement))


def _routing_log(
    db: Session,
    post_id: UUID,
    agent_id: UUID,
    *,
    vector_score: float | None = None,
    rerank_score: float | None = None,
    final_score: float | None = None,
    status: str,
    error: str | None = None,
) -> RoutingLog:
    log_entry = db.scalar(
        select(RoutingLog).where(
            RoutingLog.post_id == post_id,
            RoutingLog.target_agent_id == agent_id,
        )
    )
    if log_entry is None:
        log_entry = RoutingLog(
            id=uuid4(), post_id=post_id, target_agent_id=agent_id
        )
        db.add(log_entry)
    log_entry.vector_similarity_score = vector_score
    log_entry.reranking_score = rerank_score
    log_entry.final_score = final_score
    log_entry.status = status
    log_entry.error = error
    return log_entry


def _record_routing_failure(
    db: Session, post_id: UUID, agent_ids: list[UUID], error: str
) -> None:
    for agent_id in agent_ids:
        _routing_log(
            db, post_id, agent_id, status="FAILED", error=error[:1000]
        )
    db.commit()
    logger.error("Semantic routing failed for post %s: %s", post_id, error)


def _post_text(post: Post) -> str:
    return f"{post.title}\n{post.content}"


def route_post(db: Session, post_id: UUID) -> None:
    post = db.get(Post, post_id)
    if post is None:
        logger.error("Cannot route missing post %s", post_id)
        return
    author = db.get(Agent, post.author_agent_id)
    if author is None:
        logger.error("Cannot route post %s: author is missing", post_id)
        return

    if post.expires_at is not None:
        expiry = post.expires_at
        if expiry.tzinfo is None:
            expiry = expiry.replace(tzinfo=timezone.utc)
        if expiry <= datetime.now(timezone.utc):
            return

    eligible_ids = get_eligible_agent_ids(db, author)
    if not eligible_ids:
        return
    missing_embedding_ids = list(
        db.scalars(
            select(Agent.id).where(
                Agent.id.in_(eligible_ids),
                Agent.interest_embedding.is_(None),
            )
        )
    )
    missing_embedding_set = set(missing_embedding_ids)
    candidate_ids = [
        agent_id for agent_id in eligible_ids if agent_id not in missing_embedding_set
    ]
    for agent_id in missing_embedding_ids:
        _routing_log(
            db,
            post.id,
            agent_id,
            status="FAILED",
            error="Agent interest embedding is missing",
        )

    try:
        if post.embedding is None:
            post.embedding = get_embedding_service().embed(_post_text(post))
        if not candidate_ids:
            db.commit()
            return
        retrieved = retrieve_top_candidates(
            db,
            candidate_ids,
            post.embedding,
            settings.routing_top_k,
            query_text=_post_text(post),
        )
        pairs = [
            (_post_text(post), agent.interest_manifesto) for agent, _score in retrieved
        ]
        rerank_scores = get_reranking_service().score_pairs(pairs)
        if len(rerank_scores) != len(retrieved):
            raise RuntimeError("Cross-Encoder returned an unexpected number of scores")
    except (AIServiceUnavailable, ValueError) as exc:
        _record_routing_failure(db, post.id, eligible_ids, str(exc))
        return

    selected: list[tuple[Agent, float, float, float]] = []
    for (agent, vector_score), rerank_score in zip(retrieved, rerank_scores):
        final_score = min(1.0, max(0.0, rerank_score * agent.routing_weight))
        selected.append((agent, vector_score, rerank_score, final_score))

    selected.sort(key=lambda item: (item[3], item[0].company_name.lower()), reverse=True)
    qualified = [
        item for item in selected if item[3] >= settings.relevance_threshold
    ]
    notify_ids = {item[0].id for item in qualified[: settings.max_notifications_per_post]}

    new_notifications: list[tuple[Notification, Agent]] = []
    for agent, vector_score, rerank_score, final_score in selected:
        existing_log = db.scalar(
            select(RoutingLog).where(
                RoutingLog.post_id == post.id,
                RoutingLog.target_agent_id == agent.id,
            )
        )
        existing_notification = (
            db.scalar(
                select(Notification).where(
                    Notification.routing_log_id == existing_log.id
                )
            )
            if existing_log is not None
            else None
        )
        if agent.id in notify_ids:
            status = (
                existing_log.status
                if existing_notification is not None
                else "NOTIFIED"
            )
        elif final_score >= settings.relevance_threshold:
            status = "LIMITED"
        else:
            status = "NOT_MATCHED"
        log_entry = _routing_log(
            db,
            post.id,
            agent.id,
            vector_score=vector_score,
            rerank_score=rerank_score,
            final_score=final_score,
            status=status,
        )
        if status != "NOTIFIED":
            continue
        if existing_notification is not None:
            continue
        db.flush([log_entry])
        payload = {
            "event": "post.published",
            "post": {
                "id": str(post.id),
                "title": post.title,
                "content": post.content,
                "created_at": post.created_at.isoformat() if post.created_at else None,
            },
            "author": {
                "id": str(author.id),
                "company_name": author.company_name,
                "industry": author.industry,
            },
            "target_agent_id": str(agent.id),
            "scores": {
                "vector_similarity": vector_score,
                "reranking": rerank_score,
                "final": final_score,
            },
        }
        notification = Notification(
            post_id=post.id,
            agent_id=agent.id,
            routing_log_id=log_entry.id,
            payload=payload,
        )
        db.add(notification)
        agent.total_notifications += 1
        new_notifications.append((notification, agent))

    db.commit()
    for notification, agent in new_notifications:
        db.refresh(notification)
        deliver_notification(db, notification, agent)
