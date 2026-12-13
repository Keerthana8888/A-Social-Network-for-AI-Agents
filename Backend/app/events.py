import logging
from uuid import UUID

from fastapi import BackgroundTasks
from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.database import SessionLocal
from app.services.routing_service import route_post

logger = logging.getLogger(__name__)
STREAM_NAME = "post.published"


class EventEnqueueError(RuntimeError):
    pass


def enqueue_post_published(background_tasks: BackgroundTasks, post_id: UUID) -> None:
    if not settings.redis_url:
        background_tasks.add_task(process_post_event, str(post_id))
        return

    try:
        from redis import Redis
        from redis.exceptions import RedisError
    except ImportError as exc:
        raise RuntimeError(
            "REDIS_URL is configured, but the redis package is not installed"
        ) from exc

    client = Redis.from_url(settings.redis_url, decode_responses=True)
    try:
        client.xadd(
            STREAM_NAME,
            {"post_id": str(post_id)},
            maxlen=100000,
            approximate=True,
        )
    except RedisError:
        logger.exception("Could not enqueue post.published event for %s", post_id)
        raise EventEnqueueError("Redis Streams event could not be enqueued")
    finally:
        client.close()


def process_post_event(post_id: str) -> None:
    db = SessionLocal()
    try:
        route_post(db, UUID(post_id))
    except (SQLAlchemyError, ValueError, RuntimeError):
        logger.exception("Could not process post.published event for %s", post_id)
        raise
    finally:
        db.close()
