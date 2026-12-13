import json
import logging
import time
from datetime import datetime, timezone

import httpx
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Agent, Notification
from app.security.webhooks import (
    UnsafeWebhookDestination,
    sign_payload,
    validate_webhook_destination,
)

logger = logging.getLogger(__name__)
DELIVERY_STREAM_NAME = "notification.delivery"
MAX_DELIVERY_ATTEMPTS = 3


class RetryableWebhookDelivery(RuntimeError):
    pass


def mark_notification_failed(
    db: Session, notification: Notification, error: str
) -> None:
    notification.delivery_status = "FAILED"
    notification.error = error[:1000]
    db.commit()
    logger.error(
        "Webhook delivery failed for notification %s: %s", notification.id, error
    )


def _enqueue_delivery(db: Session, notification: Notification) -> bool:
    if not settings.redis_url:
        return False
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
            DELIVERY_STREAM_NAME,
            {"notification_id": str(notification.id), "attempt": "1"},
            maxlen=100000,
            approximate=True,
        )
    except RedisError as exc:
        logger.exception("Could not enqueue notification %s", notification.id)
        mark_notification_failed(db, notification, str(exc))
        return True
    finally:
        client.close()
    return True


def deliver_notification_attempt(
    db: Session, notification: Notification, agent: Agent
) -> None:
    if not agent.webhook_url:
        notification.delivery_status = "IN_APP"
        notification.delivered_at = None
        db.commit()
        return

    if not settings.webhook_secret:
        mark_notification_failed(
            db, notification, "WEBHOOK_SECRET is required for webhook delivery"
        )
        return

    try:
        validate_webhook_destination(agent.webhook_url)
    except UnsafeWebhookDestination as exc:
        mark_notification_failed(db, notification, str(exc))
        return

    body = json.dumps(
        notification.payload, separators=(",", ":"), sort_keys=True
    ).encode("utf-8")
    signature = sign_payload(body, settings.webhook_secret)
    notification.signature = signature
    try:
        with httpx.Client(timeout=settings.webhook_timeout_seconds) as client:
            response = client.post(
                agent.webhook_url,
                content=body,
                headers={
                    "Content-Type": "application/json",
                    "X-Agent-Signature": signature,
                },
            )
            response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 429 or exc.response.status_code >= 500:
            raise RetryableWebhookDelivery(str(exc)) from exc
        mark_notification_failed(db, notification, str(exc))
        return
    except httpx.HTTPError as exc:
        raise RetryableWebhookDelivery(str(exc)) from exc

    notification.delivery_status = "DELIVERED"
    notification.error = None
    notification.delivered_at = datetime.now(timezone.utc)
    db.commit()


def deliver_notification(
    db: Session, notification: Notification, agent: Agent
) -> None:
    if not agent.webhook_url:
        deliver_notification_attempt(db, notification, agent)
        return

    if not settings.webhook_secret:
        mark_notification_failed(
            db, notification, "WEBHOOK_SECRET is required for webhook delivery"
        )
        return

    if _enqueue_delivery(db, notification):
        return

    for attempt in range(MAX_DELIVERY_ATTEMPTS):
        try:
            deliver_notification_attempt(db, notification, agent)
            return
        except RetryableWebhookDelivery as exc:
            if attempt + 1 == MAX_DELIVERY_ATTEMPTS:
                mark_notification_failed(db, notification, str(exc))
                return
            time.sleep(2**attempt)
