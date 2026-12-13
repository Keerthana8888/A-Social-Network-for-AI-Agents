import json
import logging
import os
import socket
import time
from urllib.parse import urlsplit
from uuid import UUID

from redis import Redis
from redis.exceptions import ResponseError, RedisError
from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.database import SessionLocal
from app.models import Agent, Notification
from app.services.notification_service import (
    DELIVERY_STREAM_NAME,
    MAX_DELIVERY_ATTEMPTS,
    RetryableWebhookDelivery,
    deliver_notification_attempt,
    mark_notification_failed,
)

logger = logging.getLogger(__name__)
GROUP_NAME = "agent-webhook-delivery"
DELAYED_DELIVERIES = "notification.delivery.delayed"
CONSUMER_NAME = os.getenv(
    "WEBHOOK_WORKER_NAME", f"webhook-worker-{socket.gethostname()}"
)
_CIRCUIT_FAILURES: dict[str, int] = {}
_CIRCUIT_OPEN_UNTIL: dict[str, float] = {}
_CIRCUIT_FAILURE_LIMIT = 5
_CIRCUIT_OPEN_SECONDS = 60


def _hostname(agent: Agent) -> str:
    return (urlsplit(agent.webhook_url or "").hostname or "").lower()


def _record_failure(hostname: str) -> float:
    if not hostname:
        return 0.0
    failures = _CIRCUIT_FAILURES.get(hostname, 0) + 1
    if failures >= _CIRCUIT_FAILURE_LIMIT:
        _CIRCUIT_FAILURES.pop(hostname, None)
        open_until = time.monotonic() + _CIRCUIT_OPEN_SECONDS
        _CIRCUIT_OPEN_UNTIL[hostname] = open_until
        return _CIRCUIT_OPEN_SECONDS
    _CIRCUIT_FAILURES[hostname] = failures
    return 0.0


def _circuit_delay(hostname: str) -> float:
    open_until = _CIRCUIT_OPEN_UNTIL.get(hostname)
    if open_until is None:
        return 0.0
    delay = open_until - time.monotonic()
    if delay > 0:
        return delay
    _CIRCUIT_OPEN_UNTIL.pop(hostname, None)
    return 0.0


def _record_success(hostname: str) -> None:
    _CIRCUIT_FAILURES.pop(hostname, None)
    _CIRCUIT_OPEN_UNTIL.pop(hostname, None)


def _schedule_retry(
    client: Redis, notification_id: UUID, attempt: int, delay_seconds: float
) -> None:
    event = json.dumps(
        {"notification_id": str(notification_id), "attempt": str(attempt)},
        sort_keys=True,
        separators=(",", ":"),
    )
    client.zadd(
        DELAYED_DELIVERIES,
        {event: time.time() + max(0.0, delay_seconds)},
        nx=True,
    )


_RELEASE_DUE_SCRIPT = """
local due = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1],
    'LIMIT', 0, ARGV[2])
for _, event in ipairs(due) do
    local data = cjson.decode(event)
    redis.call('XADD', KEYS[2], '*',
        'notification_id', data.notification_id,
        'attempt', data.attempt)
    redis.call('ZREM', KEYS[1], event)
end
return #due
"""


def _release_due_retries(client: Redis) -> int:
    return int(
        client.eval(
            _RELEASE_DUE_SCRIPT,
            2,
            DELAYED_DELIVERIES,
            DELIVERY_STREAM_NAME,
            time.time(),
            100,
        )
    )


def _process_delivery(
    client: Redis, message_id: str, fields: dict[str, str]
) -> bool:
    try:
        notification_id = UUID(fields["notification_id"])
        attempt = int(fields.get("attempt", "1"))
        if attempt < 1:
            raise ValueError("attempt must be positive")
    except (KeyError, ValueError):
        logger.error("Discarding malformed webhook delivery event %s", message_id)
        return True

    db = SessionLocal()
    try:
        notification = db.get(Notification, notification_id)
        if notification is None:
            logger.error("Webhook event %s refers to a missing notification", message_id)
            return True
        if notification.delivery_status in {"DELIVERED", "FAILED", "IN_APP"}:
            return True
        agent = db.get(Agent, notification.agent_id)
        if agent is None:
            mark_notification_failed(db, notification, "Notification agent is missing")
            return True

        hostname = _hostname(agent)
        circuit_delay = _circuit_delay(hostname)
        if circuit_delay:
            try:
                _schedule_retry(client, notification.id, attempt, circuit_delay)
            except RedisError as enqueue_error:
                mark_notification_failed(db, notification, str(enqueue_error))
            return True
        try:
            deliver_notification_attempt(db, notification, agent)
        except RetryableWebhookDelivery as exc:
            circuit_delay = _record_failure(hostname)
            if attempt >= MAX_DELIVERY_ATTEMPTS:
                mark_notification_failed(db, notification, str(exc))
                return True
            delay = max(2 ** (attempt - 1), circuit_delay)
            notification.error = str(exc)[:1000]
            db.commit()
            try:
                _schedule_retry(client, notification.id, attempt + 1, delay)
            except RedisError as enqueue_error:
                mark_notification_failed(db, notification, str(enqueue_error))
                return True
            return True
        if notification.delivery_status == "DELIVERED":
            _record_success(hostname)
        return True
    except SQLAlchemyError:
        logger.exception("Could not process webhook delivery event %s", message_id)
        return False
    finally:
        db.close()


def run() -> None:
    if not settings.redis_url:
        raise RuntimeError("REDIS_URL must be configured to run the webhook worker")
    client = Redis.from_url(settings.redis_url, decode_responses=True)
    claim_cursor = "0-0"
    last_claim = 0.0
    try:
        try:
            client.xgroup_create(
                DELIVERY_STREAM_NAME, GROUP_NAME, id="0", mkstream=True
            )
        except ResponseError as exc:
            if "BUSYGROUP" not in str(exc):
                raise

        while True:
            _release_due_retries(client)
            if time.monotonic() - last_claim >= 30:
                claim = client.xautoclaim(
                    DELIVERY_STREAM_NAME,
                    GROUP_NAME,
                    CONSUMER_NAME,
                    min_idle_time=60000,
                    start_id=claim_cursor,
                    count=10,
                )
                claim_cursor, messages = claim[0], claim[1]
                last_claim = time.monotonic()
            else:
                events = client.xreadgroup(
                    GROUP_NAME,
                    CONSUMER_NAME,
                    {DELIVERY_STREAM_NAME: ">"},
                    count=10,
                    block=5000,
                )
                messages = [message for _stream, batch in events for message in batch]

            for message_id, fields in messages:
                if _process_delivery(client, message_id, fields):
                    client.xack(DELIVERY_STREAM_NAME, GROUP_NAME, message_id)
    except RedisError:
        logger.exception("Webhook delivery worker stopped after a Redis error")
        raise
    finally:
        client.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    run()
