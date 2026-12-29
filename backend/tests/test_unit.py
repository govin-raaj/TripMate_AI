"""Fast unit tests for TripMate AI cache primitives.

These tests do not require a running Redis server or external API credentials.
"""

from unittest.mock import Mock

from redis.exceptions import ConnectionError as RedisConnectionError

from services import cache_service
from services.cache_service import generate_cache_key


def test_cache_key_is_deterministic_and_isolated():
    """Equivalent inputs share a key; different inputs/namespaces do not."""
    manali_one = generate_cache_key(
        "weather:current",
        {"city": "manali"},
    )
    manali_two = generate_cache_key(
        "weather:current",
        {"city": "manali"},
    )
    delhi = generate_cache_key(
        "weather:current",
        {"city": "delhi"},
    )
    forecast = generate_cache_key(
        "weather:forecast",
        {"city": "manali"},
    )

    assert manali_one == manali_two
    assert manali_one != delhi
    assert manali_one != forecast


def test_cache_key_isolated_by_search_query():
    hotel_query = generate_cache_key(
        "tavily:search",
        {"query": "Best hotels in Manali"},
    )
    restaurant_query = generate_cache_key(
        "tavily:search",
        {"query": "Best restaurants in Manali"},
    )

    assert hotel_query != restaurant_query


def test_cache_get_handles_redis_connection_failure(monkeypatch):
    """A Redis GET outage should degrade to a cache miss, not crash."""
    monkeypatch.setattr(
        cache_service.redis_client,
        "get",
        Mock(side_effect=RedisConnectionError("Redis unavailable")),
    )
    monkeypatch.setattr(cache_service, "increment_metric", Mock(return_value=True))
    monkeypatch.setattr(
        cache_service,
        "increment_namespace_metric",
        Mock(return_value=True),
    )

    result = cache_service.cache_get("tripmate:test:redis-get-failure")

    assert result is None


def test_cache_set_handles_redis_connection_failure(monkeypatch):
    """A Redis SET outage should return False without raising."""
    monkeypatch.setattr(
        cache_service.redis_client,
        "setex",
        Mock(side_effect=RedisConnectionError("Redis unavailable")),
    )
    monkeypatch.setattr(cache_service, "increment_metric", Mock(return_value=True))
    monkeypatch.setattr(
        cache_service,
        "increment_namespace_metric",
        Mock(return_value=True),
    )

    result = cache_service.cache_set(
        "tripmate:test:redis-set-failure",
        {"message": "hello"},
        ttl=60,
    )

    assert result is False
