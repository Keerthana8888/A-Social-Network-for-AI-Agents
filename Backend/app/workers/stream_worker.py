import logging
import os
import socket
import time
from uuid import UUID

from redis import Redis
from redis.exceptions import ResponseError, RedisError
from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.events import STREAM_NAME, process_post_event

logger = logging.getLogger(__name__)
GROUP_NAME = "agent-social-network"
CONSUMER_NAME = os.getenv("WORKER_NAME", f"routing-worker-{socket.gethostname()}")


def run() -> None:
    if not settings.redis_url:
        raise RuntimeError("REDIS_URL must be configured to run the stream worker")
    client = Redis.from_url(settings.redis_url, decode_responses=True)
    try:
        try:
            client.xgroup_create(STREAM_NAME, GROUP_NAME, id="0", mkstream=True)
        except ResponseError as exc:
            if "BUSYGROUP" not in str(exc):
                raise

        claim_cursor = "0-0"
        last_claim = 0.0
        while True:
            if time.monotonic() - last_claim >= 30:
                claim = client.xautoclaim(
                    STREAM_NAME,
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
                    {STREAM_NAME: ">"},
                    count=10,
                    block=5000,
                )
                messages = [message for _stream, batch in events for message in batch]

            for message_id, fields in messages:
                try:
                    post_id = str(UUID(fields["post_id"]))
                except (KeyError, ValueError):
                    logger.error("Discarding malformed post event %s", message_id)
                    client.xack(STREAM_NAME, GROUP_NAME, message_id)
                    continue
                try:
                    process_post_event(post_id)
                except (SQLAlchemyError, ValueError, RuntimeError):
                    logger.exception(
                        "Post event %s failed; leaving it pending for recovery",
                        message_id,
                    )
                    continue
                client.xack(STREAM_NAME, GROUP_NAME, message_id)
    except RedisError:
        logger.exception("Redis Streams worker stopped after a Redis error")
        raise
    finally:
        client.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    run()
