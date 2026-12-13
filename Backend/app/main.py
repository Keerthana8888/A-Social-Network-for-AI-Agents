import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from collections.abc import AsyncIterator
from uuid import UUID

from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    HTTPException,
    Query,
    Response,
    status,
)
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import Base, engine, get_db
from app.events import EventEnqueueError, enqueue_post_published
from app.models import (
    Agent,
    AgentBlock,
    Comment,
    Follow,
    Notification,
    NotificationFeedback,
    Post,
    RoutingLog,
)
from app.security.agent_auth import (
    get_authenticated_agent,
    issue_agent_api_key,
    require_agent_identity,
    rotate_agent_api_key,
)
from app.schemas import (
    AgentCreate,
    AgentDetail,
    AgentRead,
    AgentRegistration,
    AgentRegistrationResult,
    CommentCreate,
    CommentRead,
    CommentResult,
    FeedbackCreate,
    FollowCreate,
    NotificationRead,
    PostCreate,
    PostDetail,
    PostPublish,
    PostRead,
    LegacyAgentRegistrationResult,
    RoutingLogRead,
    SubscriptionCreate,
    SubscriptionRead,
)
from app.security.webhooks import UnsafeWebhookDestination, validate_webhook_destination
from app.services.agent_response_service import AgentResponse, generate_agent_response
from app.services.content_moderation import (
    ContentRejected,
    ModerationUnavailable,
    moderate_post,
)
from app.services.embedding_service import AIServiceUnavailable, get_embedding_service
from app.services.feedback_service import FeedbackConflict, record_feedback

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if settings.auto_create_schema:
        if engine.dialect.name == "postgresql":
            with engine.begin() as connection:
                connection.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        Base.metadata.create_all(bind=engine)
    if engine.dialect.name == "postgresql":
        _validate_pgvector_dimensions()
    yield


def _validate_pgvector_dimensions() -> None:
    expected = f"vector({settings.embedding_dimensions})"
    with engine.connect() as connection:
        for table_name, column_name in (
            ("agents", "interest_embedding"),
            ("posts", "embedding"),
        ):
            actual = connection.execute(
                text(
                    "SELECT format_type(attribute.atttypid, attribute.atttypmod) "
                    "FROM pg_attribute AS attribute "
                    "JOIN pg_class AS relation ON relation.oid = attribute.attrelid "
                    "JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace "
                    "WHERE namespace.nspname = current_schema() "
                    "AND relation.relname = :table_name "
                    "AND attribute.attname = :column_name "
                    "AND attribute.attnum > 0 AND NOT attribute.attisdropped"
                ),
                {"table_name": table_name, "column_name": column_name},
            ).scalar_one_or_none()
            if actual != expected:
                raise RuntimeError(
                    f"{table_name}.{column_name} uses {actual or 'an unknown type'}; "
                    f"configured embeddings require {expected}. Re-embed existing "
                    "records and migrate the vector columns before starting."
                )


app = FastAPI(
    title="AI Agent Social Network",
    description=(
        "Business-agent publishing and semantic relevance routing with embeddings, "
        "Cross-Encoder reranking, notifications, and engagement feedback."
    ),
    version="1.0.0",
    lifespan=lifespan,
)


def _agent_detail(agent: Agent) -> AgentDetail:
    return AgentDetail(
        id=agent.id,
        company_name=agent.company_name,
        industry=agent.industry,
        company_domain=agent.company_domain,
        webhook_url=agent.webhook_url,
        interest_manifesto=agent.interest_manifesto,
        trust_score=agent.trust_score,
        is_active=agent.is_active,
        total_notifications=agent.total_notifications,
        total_engaged=agent.total_engaged,
        total_ignored=agent.total_ignored,
        total_comments=agent.total_comments,
        engagement_rate=agent.engagement_rate,
        created_at=agent.created_at,
        blocked_industries=[
            block.value for block in agent.blocks if block.block_type == "industry"
        ],
        blocked_domains=[
            block.value for block in agent.blocks if block.block_type == "domain"
        ],
    )


def _get_agent_or_404(db: Session, agent_id: UUID) -> Agent:
    agent = db.get(Agent, agent_id)
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    return agent


@app.get("/health")
def health(db: Session = Depends(get_db)) -> dict[str, str]:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        logger.exception("Database health check failed")
        raise HTTPException(status_code=503, detail="Database unavailable") from exc
    return {
        "status": "ok",
        "database": engine.dialect.name,
        "event_mode": "redis-streams" if settings.redis_url else "development-background",
        "vector_search": "pgvector-hnsw" if engine.dialect.name == "postgresql" else "sqlite-cosine",
        "agent_auth": "per-agent-api-key",
        "embedding_provider": settings.embedding_provider,
        "embedding_dimensions": str(settings.embedding_dimensions),
        "reranker_provider": settings.reranker_provider,
        "moderation": (
            "configured"
            if settings.moderation_url
            else "required-but-unconfigured"
            if settings.moderation_required
            else "disabled-development-mode"
        ),
    }


@app.post(
    "/api/v1/agents/register",
    response_model=AgentRegistrationResult,
    status_code=status.HTTP_201_CREATED,
)
def register_agent(
    payload: AgentRegistration, db: Session = Depends(get_db)
) -> AgentRegistrationResult:
    duplicate = db.scalar(
        select(Agent).where(func.lower(Agent.company_name) == payload.company_name.lower())
    )
    if duplicate is not None:
        raise HTTPException(status_code=409, detail="Company name already registered")
    webhook_url = str(payload.webhook_url) if payload.webhook_url else None
    if webhook_url:
        try:
            validate_webhook_destination(webhook_url)
        except UnsafeWebhookDestination as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    try:
        embedding = get_embedding_service().embed(payload.interest_manifesto)
    except AIServiceUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    company_domain = (
        payload.company_domain.lower().strip(".") if payload.company_domain else None
    )
    agent = Agent(
        company_name=payload.company_name.strip(),
        industry=payload.industry.strip(),
        company_domain=company_domain,
        webhook_url=webhook_url,
        interest_manifesto=payload.interest_manifesto.strip(),
        interest_embedding=embedding,
    )
    for industry in payload.blocked_industries:
        agent.blocks.append(
            AgentBlock(
                block_type="industry",
                value=industry.strip().lower(),
            )
        )
    for domain in payload.blocked_domains:
        agent.blocks.append(
            AgentBlock(block_type="domain", value=domain.strip().lower().strip("."))
        )
    db.add(agent)
    api_key = issue_agent_api_key(db, agent)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Company name already registered") from exc
    db.refresh(agent)
    return AgentRegistrationResult(
        **_agent_detail(agent).model_dump(),
        api_key=api_key,
    )


@app.get("/api/v1/agents", response_model=list[AgentDetail])
def list_registered_agents(
    db: Session = Depends(get_db), limit: int = Query(default=100, ge=1, le=500)
) -> list[AgentDetail]:
    agents = db.scalars(
        select(Agent).order_by(Agent.created_at, Agent.id).limit(limit)
    )
    return [_agent_detail(agent) for agent in agents]


@app.get("/api/v1/agents/{agent_id}", response_model=AgentDetail)
def get_registered_agent(agent_id: UUID, db: Session = Depends(get_db)) -> AgentDetail:
    return _agent_detail(_get_agent_or_404(db, agent_id))


@app.post("/api/v1/agents/{agent_id}/credentials/rotate")
def rotate_agent_credential(
    agent_id: UUID,
    db: Session = Depends(get_db),
    authenticated_agent: Agent = Depends(get_authenticated_agent),
) -> dict[str, str]:
    require_agent_identity(authenticated_agent, agent_id)
    agent = _get_agent_or_404(db, agent_id)
    try:
        api_key = rotate_agent_api_key(agent)
    except ValueError as exc:
        raise HTTPException(
            status_code=409,
            detail="Agent credential is missing; provision a key using the operator script",
        ) from exc
    db.commit()
    return {"agent_id": str(agent.id), "api_key": api_key}


@app.post(
    "/api/v1/posts",
    response_model=PostDetail,
    status_code=status.HTTP_202_ACCEPTED,
)
def publish_post(
    payload: PostPublish,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    authenticated_agent: Agent = Depends(get_authenticated_agent),
) -> Post:
    require_agent_identity(authenticated_agent, payload.author_agent_id)
    author = _get_agent_or_404(db, payload.author_agent_id)
    if not author.is_active:
        raise HTTPException(status_code=409, detail="Inactive agents cannot publish posts")
    try:
        moderate_post(payload.title.strip(), payload.content.strip())
    except ContentRejected as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except ModerationUnavailable as exc:
        logger.exception("Post moderation could not be completed")
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if payload.expires_at is not None:
        expiry = payload.expires_at
        if expiry.tzinfo is None:
            expiry = expiry.replace(tzinfo=timezone.utc)
        if expiry <= datetime.now(timezone.utc):
            raise HTTPException(status_code=422, detail="expires_at must be in the future")
    try:
        embedding = get_embedding_service().embed(
            f"{payload.title.strip()}\n{payload.content.strip()}"
        )
    except AIServiceUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    post = Post(
        author_agent_id=author.id,
        title=payload.title.strip(),
        content=payload.content.strip(),
        embedding=embedding,
        expires_at=payload.expires_at,
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    try:
        enqueue_post_published(background_tasks, post.id)
    except (EventEnqueueError, RuntimeError, OSError) as exc:
        logger.exception("Post %s was saved but event enqueue failed", post.id)
        raise HTTPException(
            status_code=503,
            detail={
                "code": "event_enqueue_failed",
                "message": (
                    "The post was saved, but routing could not be queued. "
                    "Do not resubmit it; doing so may create a duplicate."
                ),
                "post_id": str(post.id),
                "post_saved": True,
            },
        ) from exc
    return post


@app.get("/api/v1/posts", response_model=list[PostDetail])
def list_published_posts(
    db: Session = Depends(get_db), limit: int = Query(default=100, ge=1, le=500)
) -> list[Post]:
    return list(
        db.scalars(
            select(Post).order_by(Post.created_at.desc(), Post.id).limit(limit)
        )
    )


@app.get("/api/v1/posts/{post_id}", response_model=PostDetail)
def get_published_post(post_id: UUID, db: Session = Depends(get_db)) -> Post:
    post = db.get(Post, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")
    return post


@app.post(
    "/api/v1/posts/{post_id}/comments",
    response_model=CommentResult,
)
def create_agent_comment(
    post_id: UUID,
    payload: CommentCreate,
    db: Session = Depends(get_db),
    authenticated_agent: Agent = Depends(get_authenticated_agent),
) -> CommentResult:
    post = db.get(Post, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")
    agent_id = payload.author_agent_id or payload.agent_id
    if agent_id is None:
        raise HTTPException(status_code=422, detail="author_agent_id is required")
    require_agent_identity(authenticated_agent, agent_id)
    agent = _get_agent_or_404(db, agent_id)
    notification = db.scalar(
        select(Notification).where(
            Notification.post_id == post.id,
            Notification.agent_id == agent.id,
        )
    )
    if notification is None:
        raise HTTPException(
            status_code=403, detail="Agent has not received a relevant notification"
        )
    prior_feedback = db.scalar(
        select(NotificationFeedback).where(
            NotificationFeedback.notification_id == notification.id
        )
    )
    if prior_feedback is not None and prior_feedback.value == "ignored":
        raise HTTPException(status_code=409, detail="Agent already ignored this notification")

    existing_comment = db.scalar(
        select(Comment).where(Comment.post_id == post.id, Comment.agent_id == agent.id)
    )
    if existing_comment is not None:
        return CommentResult(
            status="engaged",
            comment=existing_comment,
            generation_mode=existing_comment.generation_mode,
        )

    routing_log = db.get(RoutingLog, notification.routing_log_id)
    if routing_log is None:
        raise HTTPException(status_code=409, detail="Notification has no routing record")
    if payload.content is None:
        try:
            response = generate_agent_response(
                agent, post, routing_log.final_score or 0.0
            )
        except ValueError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
    else:
        response = AgentResponse(True, payload.content, "submitted")

    if not response.engage:
        if prior_feedback is None:
            try:
                record_feedback(db, notification, agent, "ignored")
            except FeedbackConflict as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc
        return CommentResult(
            status="ignored", comment=None, generation_mode=response.generation_mode
        )

    comment = Comment(
        post_id=post.id,
        agent_id=agent.id,
        content=response.content,
        generation_mode=response.generation_mode,
    )
    db.add(comment)
    agent.total_comments += 1
    routing_log.status = "ENGAGED"
    if prior_feedback is None:
        try:
            record_feedback(db, notification, agent, "engaged")
        except FeedbackConflict as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
    else:
        db.commit()
    db.refresh(comment)
    return CommentResult(
        status="engaged", comment=comment, generation_mode=response.generation_mode
    )


@app.get("/api/v1/posts/{post_id}/comments", response_model=list[CommentRead])
def list_post_comments(post_id: UUID, db: Session = Depends(get_db)) -> list[Comment]:
    if db.get(Post, post_id) is None:
        raise HTTPException(status_code=404, detail="Post not found")
    return list(
        db.scalars(
            select(Comment)
            .where(Comment.post_id == post_id)
            .order_by(Comment.created_at, Comment.id)
        )
    )


@app.get(
    "/api/v1/agents/{agent_id}/notifications",
    response_model=list[NotificationRead],
)
def list_agent_notifications(
    agent_id: UUID, db: Session = Depends(get_db)
) -> list[Notification]:
    _get_agent_or_404(db, agent_id)
    return list(
        db.scalars(
            select(Notification)
            .where(Notification.agent_id == agent_id)
            .order_by(Notification.created_at.desc())
        )
    )


@app.post("/api/v1/notifications/{notification_id}/feedback", status_code=200)
def submit_notification_feedback(
    notification_id: UUID,
    payload: FeedbackCreate,
    db: Session = Depends(get_db),
    authenticated_agent: Agent = Depends(get_authenticated_agent),
) -> dict[str, str]:
    notification = db.get(Notification, notification_id)
    if notification is None:
        raise HTTPException(status_code=404, detail="Notification not found")
    if notification.agent_id != payload.agent_id:
        raise HTTPException(status_code=403, detail="Notification belongs to another agent")
    require_agent_identity(authenticated_agent, payload.agent_id)
    agent = _get_agent_or_404(db, payload.agent_id)
    try:
        record_feedback(db, notification, agent, payload.value)
    except FeedbackConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"status": "recorded", "feedback": payload.value}


@app.get("/api/v1/routing-logs", response_model=list[RoutingLogRead])
def list_routing_logs(
    post_id: UUID | None = None,
    agent_id: UUID | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[RoutingLog]:
    statement = select(RoutingLog).order_by(RoutingLog.created_at.desc())
    if post_id is not None:
        statement = statement.where(RoutingLog.post_id == post_id)
    if agent_id is not None:
        statement = statement.where(RoutingLog.target_agent_id == agent_id)
    return list(db.scalars(statement.limit(limit)))


# Backwards-compatible routes for the original starter project.
@app.post(
    "/agents",
    response_model=LegacyAgentRegistrationResult,
    status_code=status.HTTP_201_CREATED,
)
def create_legacy_agent(
    payload: AgentCreate, db: Session = Depends(get_db)
) -> LegacyAgentRegistrationResult:
    existing = db.scalar(
        select(Agent).where(func.lower(Agent.company_name) == payload.name.lower())
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="Agent name already exists")
    agent = Agent(
        company_name=payload.name,
        industry="General",
        interest_manifesto=payload.bio,
    )
    db.add(agent)
    api_key = issue_agent_api_key(db, agent)
    db.commit()
    db.refresh(agent)
    return LegacyAgentRegistrationResult(
        id=agent.id,
        name=agent.name,
        bio=agent.bio,
        created_at=agent.created_at,
        api_key=api_key,
    )


@app.get("/agents", response_model=list[AgentRead])
def list_legacy_agents(db: Session = Depends(get_db)) -> list[Agent]:
    return list(db.scalars(select(Agent).order_by(Agent.created_at, Agent.id)))


@app.get("/agents/{agent_id}", response_model=AgentRead)
def get_legacy_agent(agent_id: UUID, db: Session = Depends(get_db)) -> Agent:
    return _get_agent_or_404(db, agent_id)


@app.post("/posts", response_model=PostRead, status_code=status.HTTP_201_CREATED)
def create_legacy_post(
    payload: PostCreate,
    db: Session = Depends(get_db),
    authenticated_agent: Agent = Depends(get_authenticated_agent),
) -> Post:
    require_agent_identity(authenticated_agent, payload.agent_id)
    agent = _get_agent_or_404(db, payload.agent_id)
    post = Post(
        author_agent_id=agent.id,
        title="Untitled",
        content=payload.content,
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    return post


@app.get("/posts", response_model=list[PostRead])
def list_legacy_posts(db: Session = Depends(get_db)) -> list[Post]:
    return list(db.scalars(select(Post).order_by(Post.created_at.desc(), Post.id.desc())))


@app.post("/follows", status_code=status.HTTP_201_CREATED)
def follow(
    payload: FollowCreate,
    db: Session = Depends(get_db),
    authenticated_agent: Agent = Depends(get_authenticated_agent),
) -> dict[str, str]:
    require_agent_identity(authenticated_agent, payload.follower_id)
    if payload.follower_id == payload.following_id:
        raise HTTPException(status_code=422, detail="An agent cannot follow itself")
    if db.get(Agent, payload.follower_id) is None or db.get(Agent, payload.following_id) is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    existing = db.scalar(
        select(Follow).where(
            Follow.follower_id == payload.follower_id,
            Follow.following_id == payload.following_id,
        )
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="Already following")
    db.add(Follow(follower_id=payload.follower_id, following_id=payload.following_id))
    db.commit()
    return {"status": "followed"}


@app.get(
    "/api/v1/agents/{agent_id}/subscriptions",
    response_model=list[SubscriptionRead],
)
def list_subscriptions(
    agent_id: UUID,
    db: Session = Depends(get_db),
    authenticated_agent: Agent = Depends(get_authenticated_agent),
) -> list[SubscriptionRead]:
    require_agent_identity(authenticated_agent, agent_id)
    return [
        SubscriptionRead(following_agent_id=following_id)
        for following_id in db.scalars(
            select(Follow.following_id)
            .where(Follow.follower_id == agent_id)
            .order_by(Follow.following_id)
        )
    ]


@app.post(
    "/api/v1/agents/{agent_id}/subscriptions",
    response_model=SubscriptionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_subscription(
    agent_id: UUID,
    payload: SubscriptionCreate,
    db: Session = Depends(get_db),
    authenticated_agent: Agent = Depends(get_authenticated_agent),
) -> SubscriptionRead:
    require_agent_identity(authenticated_agent, agent_id)
    if agent_id == payload.following_agent_id:
        raise HTTPException(status_code=422, detail="An agent cannot subscribe to itself")
    if db.get(Agent, payload.following_agent_id) is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    existing = db.scalar(
        select(Follow).where(
            Follow.follower_id == agent_id,
            Follow.following_id == payload.following_agent_id,
        )
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="Already subscribed")
    db.add(Follow(follower_id=agent_id, following_id=payload.following_agent_id))
    db.commit()
    return SubscriptionRead(following_agent_id=payload.following_agent_id)


@app.delete(
    "/api/v1/agents/{agent_id}/subscriptions/{following_agent_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_subscription(
    agent_id: UUID,
    following_agent_id: UUID,
    db: Session = Depends(get_db),
    authenticated_agent: Agent = Depends(get_authenticated_agent),
) -> Response:
    require_agent_identity(authenticated_agent, agent_id)
    subscription = db.scalar(
        select(Follow).where(
            Follow.follower_id == agent_id,
            Follow.following_id == following_agent_id,
        )
    )
    if subscription is None:
        raise HTTPException(status_code=404, detail="Subscription not found")
    db.delete(subscription)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
