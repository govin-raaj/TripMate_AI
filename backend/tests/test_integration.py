"""Redis-backed and service integration tests for TripMate AI.

Default run:
    pytest tests/test_integration.py -m "not external and not outage"

Live MCP provider tests (may call paid/limited APIs):
    $env:TRIPMATE_RUN_EXTERNAL_TESTS = "1"
    pytest tests/test_integration.py -m external -v -s

Redis outage test (requires stopping the Redis container first):
    $env:TRIPMATE_RUN_OUTAGE_TESTS = "1"
    pytest tests/test_integration.py -m outage -v -s
"""

from __future__ import annotations

import asyncio
import importlib
import json
import os
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import AsyncMock, MagicMock
from datetime import datetime, timedelta, timezone

import pytest
from dotenv import load_dotenv

from services.cache_service import (
    cache_delete,
    cache_get,
    cache_lock,
    cache_set,
    generate_cache_key,
)
from services.metrics_service import (
    METRIC_NAMES,
    METRICS_PREFIX,
    METRICS_RETENTION_SECONDS,
    get_cache_metrics,
    get_external_api_metrics,
    get_namespace_cache_metrics,
    increment_external_api_call,
    increment_metric,
    increment_namespace_metric,
)
import services.metrics_service as metrics_service
from services.redis_client import check_redis_connection, redis_client


def _unique_params(label: str) -> dict[str, str]:
    return {"test_id": f"{label}-{uuid.uuid4().hex}"}


def _load_weather_module(monkeypatch):
    """Load the weather module with a harmless test API key available."""
    load_dotenv()
    monkeypatch.setenv(
        "OPENWEATHER_API_KEY",
        os.getenv("OPENWEATHER_API_KEY") or "test-openweather-key-not-used",
    )
    module = importlib.import_module("client.weather_mcp")
    monkeypatch.setattr(module, "_get_api_key", lambda: "test-openweather-key-not-used")
    return module


def _load_mcp_client(monkeypatch):
    """Load MCP wrappers without requiring a Groq call for mocked tests."""
    load_dotenv()
    if not os.getenv("GROQ_API_KEY"):
        monkeypatch.setenv("GROQ_API_KEY", "test-groq-key-not-used")
    return importlib.import_module("client.mcp_client")


def _reset_global_cache_metrics() -> list[str]:
    today = datetime.now(timezone.utc).date()

    days = [
        (today - timedelta(days=offset)).isoformat()
        for offset in range(7)
    ]

    keys = [
        f"{METRICS_PREFIX}:cache:{day}:{name}"
        for day in days
        for name in METRIC_NAMES
    ]

    redis_client.delete(*keys)
    return keys


def test_redis_connection_and_read_write():
    assert redis_client.ping() is True

    key = f"tripmate:test:redis-connection:{uuid.uuid4().hex}"
    try:
        assert redis_client.set(key, "Hello from TripMate AI", ex=60)
        assert redis_client.get(key) == "Hello from TripMate AI"
    finally:
        redis_client.delete(key)


def test_cache_service_crud_and_ttl():
    key = generate_cache_key("weather:current", _unique_params("crud"))
    sample_data = {
        "city": "Delhi",
        "temperature": 25,
        "condition": "Clear sky",
    }

    try:
        assert cache_set(key, sample_data, ttl=60) is True
        assert cache_get(key) == sample_data

        remaining_ttl = redis_client.ttl(key)
        assert 0 < remaining_ttl <= 60

        assert cache_delete(key) is True
        assert cache_get(key) is None
    finally:
        redis_client.delete(key)


def test_cache_ttl_expiration():
    key = generate_cache_key("weather:current", _unique_params("ttl"))
    try:
        assert cache_set(key, {"message": "Hello TripMate"}, ttl=2) is True
        assert cache_get(key) == {"message": "Hello TripMate"}
        assert 0 < redis_client.ttl(key) <= 2

        time.sleep(2.2)
        assert cache_get(key) is None
    finally:
        redis_client.delete(key)


def test_metrics_service_calculations():
    metric_keys = _reset_global_cache_metrics()
    try:
        for _ in range(8):
            assert increment_metric("hits") is True
        for _ in range(2):
            assert increment_metric("misses") is True
        for _ in range(2):
            assert increment_metric("sets") is True
        assert increment_metric("errors") is True

        metrics = get_cache_metrics()
        assert metrics["available"] is True
        assert metrics["hits"] == 8
        assert metrics["misses"] == 2
        assert metrics["sets"] == 2
        assert metrics["errors"] == 1
        assert metrics["total_requests"] == 10
        assert metrics["hit_ratio"] == 80.0
        assert metrics["miss_ratio"] == 20.0
    finally:
        redis_client.delete(*metric_keys)


def test_cache_metrics_are_collected_automatically():
    metric_keys = _reset_global_cache_metrics()
    cache_key = generate_cache_key("weather:current", _unique_params("metrics"))
    try:
        assert cache_get(cache_key) is None
        assert cache_set(cache_key, {"city": "Delhi"}, ttl=60) is True
        assert cache_get(cache_key) == {"city": "Delhi"}

        metrics = get_cache_metrics()
        assert metrics["available"] is True
        assert metrics["misses"] == 1
        assert metrics["hits"] == 1
        assert metrics["sets"] == 1
        assert metrics["total_requests"] == 2
        assert metrics["hit_ratio"] == 50.0
        assert metrics["miss_ratio"] == 50.0
    finally:
        redis_client.delete(cache_key, *metric_keys)


def test_distributed_cache_lock_allows_one_worker_at_a_time():
    key = f"tripmate:test:distributed-lock:{uuid.uuid4().hex}"
    active_workers = 0
    max_active_workers = 0
    counter_lock = threading.Lock()

    def worker(_: int) -> bool:
        nonlocal active_workers, max_active_workers
        with cache_lock(key, timeout=10, blocking_timeout=10) as acquired:
            if not acquired:
                return False
            with counter_lock:
                active_workers += 1
                max_active_workers = max(max_active_workers, active_workers)
            time.sleep(0.2)
            with counter_lock:
                active_workers -= 1
            return True

    try:
        with ThreadPoolExecutor(max_workers=3) as executor:
            results = list(executor.map(worker, range(3)))
        assert all(results)
        assert max_active_workers == 1
    finally:
        redis_client.delete(f"{key}:lock")


def test_destination_extraction_uses_redis_cache(monkeypatch):
    mcp_client = _load_mcp_client(monkeypatch)
    query = f"Plan a 3-day trip to Manali {uuid.uuid4().hex}"
    normalized_query = " ".join(query.lower().split())
    key = generate_cache_key(
        "destination:extraction",
        {"query": normalized_query},
    )
    mock_llm = MagicMock()
    mock_response = MagicMock()
    mock_response.content = "Manali"
    mock_llm.invoke.return_value = mock_response

    try:
        monkeypatch.setattr(mcp_client, "llm", mock_llm)
        assert mcp_client.extract_destination(query) == "Manali"
        assert mock_llm.invoke.call_count == 1

        assert mcp_client.extract_destination(query) == "Manali"
        assert mock_llm.invoke.call_count == 1
    finally:
        redis_client.delete(key)


@pytest.mark.asyncio
async def test_tavily_cache_avoids_second_tool_call(monkeypatch):
    mcp_client = _load_mcp_client(monkeypatch)
    query = f"Best hotels in Delhi {uuid.uuid4().hex}"
    key = generate_cache_key("tavily:search", {"query": query})
    sample_result = {
        "results": [
            {
                "title": "Hotel Example",
                "url": "https://example.com",
                "content": "Example hotel information",
            }
        ]
    }
    mock_tool = AsyncMock()
    mock_tool.ainvoke.return_value = sample_result
    mock_server_lookup = AsyncMock(return_value=mock_tool)

    try:
        monkeypatch.setattr(mcp_client, "_get_server_tool", mock_server_lookup)
        first = await mcp_client.tavily_mcp_search(query)
        second = await mcp_client.tavily_mcp_search(query)

        assert first
        assert second == first
        assert mock_tool.ainvoke.await_count == 1
    finally:
        redis_client.delete(key)


def test_weather_and_forecast_cache_avoid_second_api_call(monkeypatch):
    weather = _load_weather_module(monkeypatch)
    city = f"Delhi-{uuid.uuid4().hex}"
    current_key = generate_cache_key("weather:current", {"city": city.lower()})
    forecast_key = generate_cache_key("weather:forecast", {"city": city.lower()})

    current_response = {
        "name": city,
        "main": {"temp": 25, "feels_like": 26, "humidity": 60},
        "weather": [{"description": "clear sky"}],
        "wind": {"speed": 3.5},
    }
    forecast_response = {
        "city": {"name": city},
        "list": [
            {
                "dt_txt": "2026-12-23 12:00:00",
                "main": {"temp": 25},
                "weather": [{"description": "clear sky"}],
            }
        ],
    }

    try:
        current_api = MagicMock(return_value=current_response)
        monkeypatch.setattr(weather, "_request_json", current_api)
        current_first = weather.get_current_weather(city)
        current_second = weather.get_current_weather(city)
        assert current_first == current_second
        assert current_api.call_count == 1

        forecast_api = MagicMock(return_value=forecast_response)
        monkeypatch.setattr(weather, "_request_json", forecast_api)
        forecast_first = weather.get_forecast(city)
        forecast_second = weather.get_forecast(city)
        assert forecast_first == forecast_second
        assert forecast_api.call_count == 1
    finally:
        redis_client.delete(current_key, forecast_key)


def test_weather_concurrent_requests_call_provider_once(monkeypatch):
    weather = _load_weather_module(monkeypatch)
    city = f"Manali-{uuid.uuid4().hex}"
    cache_key = generate_cache_key("weather:current", {"city": city.lower()})
    api_call_count = 0
    counter_lock = threading.Lock()

    def mock_request(_url, _params):
        nonlocal api_call_count
        with counter_lock:
            api_call_count += 1
        time.sleep(0.25)
        return {
            "name": city,
            "main": {"temp": 28.0, "feels_like": 30.0, "humidity": 60},
            "weather": [{"description": "clear sky"}],
            "wind": {"speed": 1.5},
        }

    try:
        monkeypatch.setattr(weather, "_request_json", mock_request)
        with ThreadPoolExecutor(max_workers=5) as executor:
            results = list(
                executor.map(weather.get_current_weather, [city] * 5)
            )
        assert len(results) == 5
        assert api_call_count == 1
        assert all(result == results[0] for result in results)
    finally:
        redis_client.delete(cache_key)


def test_forecast_concurrent_requests_call_provider_once(monkeypatch):
    weather = _load_weather_module(monkeypatch)
    city = f"Manali-{uuid.uuid4().hex}"
    cache_key = generate_cache_key("weather:forecast", {"city": city.lower()})
    api_call_count = 0
    counter_lock = threading.Lock()

    def mock_request(_url, _params):
        nonlocal api_call_count
        with counter_lock:
            api_call_count += 1
        time.sleep(0.25)
        return {
            "city": {"name": city},
            "list": [
                {
                    "dt_txt": "2026-12-24 12:00:00",
                    "main": {"temp": 25.0},
                    "weather": [{"description": "clear sky"}],
                },
                {
                    "dt_txt": "2026-12-24 15:00:00",
                    "main": {"temp": 24.0},
                    "weather": [{"description": "cloudy"}],
                },
            ],
        }

    try:
        monkeypatch.setattr(weather, "_request_json", mock_request)
        with ThreadPoolExecutor(max_workers=5) as executor:
            results = list(executor.map(weather.get_forecast, [city] * 5))
        assert len(results) == 5
        assert api_call_count == 1
        assert all(result == results[0] for result in results)
    finally:
        redis_client.delete(cache_key)


def test_forecast_cache_miss_metric_counts_one_logical_miss(monkeypatch):
    weather = _load_weather_module(monkeypatch)
    city = f"NamespaceTestCity-{uuid.uuid4().hex}"
    cache_key = generate_cache_key("weather:forecast", {"city": city.lower()})

    before = get_namespace_cache_metrics()
    assert before["available"] is True
    before_misses = before["namespaces"]["weather:forecast"]["misses"]

    def fail_request(_url, _params):
        raise RuntimeError("Controlled provider failure for test")

    try:
        monkeypatch.setattr(weather, "_request_json", fail_request)
        with pytest.raises(RuntimeError, match="Controlled provider failure"):
            weather.get_forecast(city)

        after = get_namespace_cache_metrics()
        after_misses = after["namespaces"]["weather:forecast"]["misses"]
        assert after_misses - before_misses == 1
    finally:
        redis_client.delete(cache_key)


@pytest.mark.integration
@pytest.mark.external
@pytest.mark.asyncio
async def test_tavily_mcp_live_integration(monkeypatch):
    if os.getenv("TRIPMATE_RUN_EXTERNAL_TESTS") != "1":
        pytest.skip("Set TRIPMATE_RUN_EXTERNAL_TESTS=1 to call live MCP APIs")

    mcp_client = _load_mcp_client(monkeypatch)
    if not mcp_client.TAVILY_API_KEY:
        pytest.skip("TAVILY_API_KEY is required for this live test")

    query = "Best places to visit in Manali"
    key = generate_cache_key("tavily:search", {"query": query})
    redis_client.delete(key)
    try:
        first = await mcp_client.tavily_mcp_search(query)
        assert first
        assert redis_client.exists(key) == 1
        second = await mcp_client.tavily_mcp_search(query)
        assert second == first
    finally:
        redis_client.delete(key)


@pytest.mark.external
@pytest.mark.asyncio
async def test_forecast_mcp_live_integration(monkeypatch):
    if os.getenv("TRIPMATE_RUN_EXTERNAL_TESTS") != "1":
        pytest.skip("Set TRIPMATE_RUN_EXTERNAL_TESTS=1 to call live MCP APIs")

    mcp_client = _load_mcp_client(monkeypatch)
    if not mcp_client.OPENWEATHER_API_KEY:
        pytest.skip("OPENWEATHER_API_KEY is required for this live test")

    city = "Manali"
    key = generate_cache_key("weather:forecast", {"city": city.lower()})
    redis_client.delete(key)
    try:
        first = await mcp_client.forecast_mcp_search(city)
        first_data = json.loads(first[0]["text"])
        assert redis_client.exists(key) == 1

        second = await mcp_client.forecast_mcp_search(city)
        second_data = json.loads(second[0]["text"])
        assert second_data == first_data
    finally:
        redis_client.delete(key)


@pytest.mark.external
@pytest.mark.asyncio
async def test_weather_mcp_live_integration(monkeypatch):
    if os.getenv("TRIPMATE_RUN_EXTERNAL_TESTS") != "1":
        pytest.skip("Set TRIPMATE_RUN_EXTERNAL_TESTS=1 to call live MCP APIs")

    mcp_client = _load_mcp_client(monkeypatch)
    if not mcp_client.OPENWEATHER_API_KEY:
        pytest.skip("OPENWEATHER_API_KEY is required for this live test")

    city = "Manali"
    key = generate_cache_key("weather:current", {"city": city.lower()})
    redis_client.delete(key)
    try:
        first = await mcp_client.weather_mcp_search(city)
        assert first and first[0].get("text")
        first_data = json.loads(first[0]["text"])
        assert redis_client.exists(key) == 1

        second = await mcp_client.weather_mcp_search(city)
        second_data = json.loads(second[0]["text"])
        assert second_data == first_data
    finally:
        redis_client.delete(key)


@pytest.mark.outage
def test_real_redis_outage_fallback_manual_only():
    if os.getenv("TRIPMATE_RUN_OUTAGE_TESTS") != "1":
        pytest.skip("Set TRIPMATE_RUN_OUTAGE_TESTS=1 after stopping Redis")

    # Run only after deliberately stopping the Redis service/container.
    assert check_redis_connection() is False
    assert cache_get("tripmate:test:real-redis-outage") is None
    assert cache_set(
        "tripmate:test:real-redis-outage",
        {"message": "fallback"},
        ttl=60,
    ) is False

def test_metrics_counters_have_seven_day_ttl(monkeypatch):
    test_prefix = (
        f"tripmate:test:metrics-retention:{uuid.uuid4().hex}"
    )

    monkeypatch.setattr(
        metrics_service,
        "METRICS_PREFIX",
        test_prefix,
    )

    today = datetime.now(timezone.utc).date().isoformat()

    keys = [
        f"{test_prefix}:cache:{today}:hits",
        f"{test_prefix}:namespace:weather:current:{today}:hits",
        f"{test_prefix}:external_api:openweather:{today}:calls",
    ]

    try:
        assert increment_metric("hits")

        assert increment_namespace_metric(
            "weather:current",
            "hits",
        )

        assert increment_external_api_call("openweather")

        # Verify every daily metrics key has a seven-day expiry.
        for key in keys:
            ttl = redis_client.ttl(key)

            assert 0 < ttl <= METRICS_RETENTION_SECONDS

        # Verify daily aggregation through existing getters.
        assert metrics_service.get_cache_metrics()["hits"] == 1

        namespace_metrics = metrics_service.get_namespace_cache_metrics()

        assert (
            namespace_metrics["namespaces"]["weather:current"]["hits"]
            == 1
        )

        external_metrics = get_external_api_metrics()

        assert (
            external_metrics["external_api_calls"]["openweather"]
            == 1
        )

    finally:
        redis_client.delete(*keys)