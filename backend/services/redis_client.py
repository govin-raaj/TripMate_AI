
import os
import logging

import redis
from redis.exceptions import RedisError

logger = logging.getLogger(__name__)

REDIS_URL = os.getenv(
    "REDIS_URL",
    "redis://localhost:6379/0"
)

# Create Redis client (connection is established lazily)
redis_client = redis.Redis.from_url(
    REDIS_URL,
    decode_responses=True,
    socket_connect_timeout=2,
    socket_timeout=2,
    health_check_interval=30,
)


def check_redis_connection() -> bool:
    """Check whether Redis is reachable."""

    try:
        return redis_client.ping()

    except RedisError as exc:
        logger.error("Redis connection failed: %s", exc)
        return False


def close_redis_connection() -> None:
    """Close Redis connection pool."""

    redis_client.close()
