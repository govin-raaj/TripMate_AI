import hashlib
import json
import logging
from contextlib import contextmanager

from redis.exceptions import RedisError

from services.metrics_service import (
    increment_metric,
    increment_namespace_metric,
)
from services.redis_client import redis_client


logger = logging.getLogger(__name__)

CACHE_PREFIX = "tripmate:v1"
CACHE_EVENT_CHANNEL_PREFIX = "tripmate:events:v1"


def publish_cache_event(
    request_id: str | None,
    namespace: str | None,
    status: str,
) -> None:
    """Publish a cache event for a specific travel request."""
    if not request_id:
        return

    event = {
        "event": "cache",
        "request_id": request_id,
        "namespace": namespace or "unknown",
        "status": status,
    }
    channel = f"{CACHE_EVENT_CHANNEL_PREFIX}:{request_id}"

    try:
        redis_client.publish(channel, json.dumps(event))
    except RedisError as exc:
        # Event tracking must never break cache operations.
        logger.warning("Cache event publishing failed: %s", exc)


def _get_namespace_from_key(key: str) -> str | None:
    """Extract the cache namespace from a generated cache key."""
    prefix = f"{CACHE_PREFIX}:"

    if not key.startswith(prefix):
        return None

    remaining = key[len(prefix):]
    parts = remaining.split(":")

    if len(parts) < 3:
        return None

    return ":".join(parts[:-1])


def generate_cache_key(namespace: str, params: dict) -> str:
    """Generate a deterministic key from a namespace and parameters."""
    if not namespace or not namespace.strip():
        raise ValueError("Cache namespace cannot be empty")

    normalized_params = json.dumps(
        params,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    digest = hashlib.sha256(
        normalized_params.encode("utf-8")
    ).hexdigest()

    return f"{CACHE_PREFIX}:{namespace}:{digest}"


def cache_get(
    key: str,
    track_metrics: bool = True,
    request_id: str | None = None,
):
    """Get a cached value and optionally record metrics/events."""
    namespace = _get_namespace_from_key(key)

    try:
        cached_value = redis_client.get(key)

        if cached_value is None:
            if track_metrics:
                increment_metric("misses")
                if namespace:
                    increment_namespace_metric(namespace, "misses")
                publish_cache_event(request_id, namespace, "MISS")

            logger.info("CACHE MISS | %s", key)
            return None

        result = json.loads(cached_value)

        if track_metrics:
            increment_metric("hits")
            if namespace:
                increment_namespace_metric(namespace, "hits")
            publish_cache_event(request_id, namespace, "HIT")

        logger.info("CACHE HIT | %s", key)
        return result

    except (RedisError, json.JSONDecodeError) as exc:
        if track_metrics:
            increment_metric("errors")
            if namespace:
                increment_namespace_metric(namespace, "errors")
            publish_cache_event(request_id, namespace, "ERROR")

        logger.warning("Cache retrieval failed: %s", exc)
        return None


def cache_set(
    key: str,
    value,
    ttl: int = 300,
    request_id: str | None = None,
) -> bool:
    """Store a value in Redis with a TTL and update cache metrics."""
    if ttl <= 0:
        raise ValueError("TTL must be greater than zero")

    namespace = _get_namespace_from_key(key)

    try:
        serialized_value = json.dumps(value, ensure_ascii=False)
        redis_client.setex(key, ttl, serialized_value)

        increment_metric("sets")
        if namespace:
            increment_namespace_metric(namespace, "sets")

        publish_cache_event(request_id, namespace, "SET")
        logger.info("CACHE SET | %s | TTL=%s seconds", key, ttl)
        return True

    except (RedisError, TypeError, ValueError) as exc:
        increment_metric("errors")
        if namespace:
            increment_namespace_metric(namespace, "errors")

        publish_cache_event(request_id, namespace, "ERROR")
        logger.warning("Cache storage failed: %s", exc)
        return False


def cache_delete(key: str) -> bool:
    """Delete a cached value."""
    try:
        redis_client.delete(key)
        return True
    except RedisError as exc:
        logger.warning("Cache deletion failed: %s", exc)
        return False


@contextmanager
def cache_lock(
    key: str,
    timeout: int = 30,
    blocking_timeout: int = 25,
):
    """Acquire a Redis distributed lock.

    Yields True when the lock is acquired, otherwise False.
    """
    lock = redis_client.lock(
        f"{key}:lock",
        timeout=timeout,
        blocking_timeout=blocking_timeout,
    )
    acquired = False

    try:
        acquired = lock.acquire(blocking=True)
    except RedisError as exc:
        logger.warning("Cache lock acquisition failed: %s", exc)

    try:
        yield acquired
    finally:
        if acquired:
            try:
                lock.release()
            except RedisError as exc:
                logger.warning("Cache lock release failed: %s", exc)
