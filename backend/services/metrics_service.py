
import logging
from datetime import datetime, timedelta, timezone

from redis.exceptions import RedisError
from services.redis_client import redis_client

logger = logging.getLogger(__name__)

METRICS_PREFIX = "tripmate:metrics:v1"

METRICS_RETENTION_DAYS = 7
METRICS_RETENTION_SECONDS = METRICS_RETENTION_DAYS * 24 * 60 * 60

METRIC_NAMES = (
    "hits",
    "misses",
    "sets",
    "errors",
)

CACHE_NAMESPACES = (
    "tavily:search",
    "weather:current",
    "weather:forecast",
    "destination:extraction",
)

EXTERNAL_API_PROVIDERS = (
    "tavily",
    "openweather",
    "aviationstack",
    "groq",
)


def _get_recent_metric_days():
    """Return the last seven UTC calendar dates, including today."""
    today = datetime.now(timezone.utc).date()

    return [
        today - timedelta(days=offset)
        for offset in range(METRICS_RETENTION_DAYS - 1, -1, -1)
    ]


def _increment_daily_metric(
    prefix: str,
    name: str,
    amount: int = 1,
) -> bool:
    """Atomically increment a daily metric and refresh its seven-day TTL."""
    bucket_date = datetime.now(timezone.utc).date()
    today = bucket_date.isoformat()
    key = f"{prefix}:{today}:{name}"

    # Keep each daily bucket until midnight UTC after its 7-day window.
    expiry_date = bucket_date + timedelta(days=METRICS_RETENTION_DAYS)
    expiry_at = datetime.combine(
        expiry_date,
        datetime.min.time(),
        tzinfo=timezone.utc,
    )

    try:
        with redis_client.pipeline(transaction=True) as pipeline:
            pipeline.incrby(key, amount)
            pipeline.expireat(key, int(expiry_at.timestamp()))
            pipeline.execute()

        return True

    except RedisError as exc:
        logger.warning(
            "Failed to increment metric %s/%s: %s",
            prefix,
            name,
            exc,
        )
        return False


def _read_daily_metrics(
    prefix: str,
    names: tuple,
) -> dict:
    """Aggregate metric counters for the last seven UTC calendar days."""
    days = _get_recent_metric_days()

    keys = [
        f"{prefix}:{day.isoformat()}:{name}"
        for day in days
        for name in names
    ]

    values = redis_client.mget(keys)

    totals = {name: 0 for name in names}

    for day_index in range(len(days)):
        for metric_index, name in enumerate(names):
            value = values[day_index * len(names) + metric_index]

            if value is not None:
                totals[name] += int(value)

    return totals


def increment_namespace_metric(
    namespace: str,
    name: str,
    amount: int = 1,
) -> bool:
    """Increment a cache metric for a specific namespace."""

    if namespace not in CACHE_NAMESPACES:
        raise ValueError(f"Invalid cache namespace: {namespace}")

    if name not in METRIC_NAMES:
        raise ValueError(f"Invalid metric name: {name}")

    if amount <= 0:
        raise ValueError("Amount must be greater than zero")

    prefix = f"{METRICS_PREFIX}:namespace:{namespace}"

    return _increment_daily_metric(prefix, name, amount)


def increment_external_api_call(
    provider: str,
    amount: int = 1,
) -> bool:
    """Increment the number of actual external API calls."""

    if provider not in EXTERNAL_API_PROVIDERS:
        raise ValueError(f"Invalid API provider: {provider}")

    if amount <= 0:
        raise ValueError("Amount must be greater than zero")

    prefix = f"{METRICS_PREFIX}:external_api:{provider}"

    return _increment_daily_metric(prefix, "calls", amount)


def increment_metric(name: str, amount: int = 1) -> bool:
    """Increment a global cache monitoring counter."""

    if name not in METRIC_NAMES:
        raise ValueError(f"Invalid cache metric: {name}")

    if amount <= 0:
        raise ValueError("Amount must be greater than zero")

    prefix = f"{METRICS_PREFIX}:cache"

    return _increment_daily_metric(prefix, name, amount)


def get_cache_metrics() -> dict:
    """Return global cache metrics aggregated over the last seven days."""

    try:
        redis_client.ping()

        metrics = _read_daily_metrics(
            f"{METRICS_PREFIX}:cache",
            METRIC_NAMES,
        )

        total_requests = metrics["hits"] + metrics["misses"]

        hit_ratio = (
            metrics["hits"] / total_requests * 100
            if total_requests > 0
            else 0.0
        )

        miss_ratio = (
            metrics["misses"] / total_requests * 100
            if total_requests > 0
            else 0.0
        )

        metrics.update({
            "total_requests": total_requests,
            "hit_ratio": round(hit_ratio, 2),
            "miss_ratio": round(miss_ratio, 2),
            "available": True,
        })

        return metrics

    except (RedisError, ValueError) as exc:
        logger.warning("Failed to retrieve cache metrics: %s", exc)

        return {
            "hits": 0,
            "misses": 0,
            "sets": 0,
            "errors": 0,
            "total_requests": 0,
            "hit_ratio": 0.0,
            "miss_ratio": 0.0,
            "available": False,
        }


def get_namespace_cache_metrics() -> dict:
    """Return namespace-level metrics for the last seven days."""

    result = {}

    try:
        redis_client.ping()

        for namespace in CACHE_NAMESPACES:
            prefix = f"{METRICS_PREFIX}:namespace:{namespace}"

            metrics = _read_daily_metrics(
                prefix,
                METRIC_NAMES,
            )

            total_requests = metrics["hits"] + metrics["misses"]

            metrics["total_requests"] = total_requests

            metrics["hit_ratio"] = round(
                metrics["hits"] / total_requests * 100,
                2,
            ) if total_requests else 0.0

            metrics["miss_ratio"] = round(
                metrics["misses"] / total_requests * 100,
                2,
            ) if total_requests else 0.0

            result[namespace] = metrics

        return {
            "available": True,
            "namespaces": result,
        }

    except (RedisError, ValueError) as exc:
        logger.warning(
            "Failed to retrieve namespace metrics: %s",
            exc,
        )

        return {
            "available": False,
            "namespaces": {},
        }

def get_external_api_metrics() -> dict:
    """Return external API call metrics for the last seven days."""

    try:
        redis_client.ping()

        provider_metrics = {}

        for provider in EXTERNAL_API_PROVIDERS:
            prefix = f"{METRICS_PREFIX}:external_api:{provider}"

            provider_metrics[provider] = _read_daily_metrics(
                prefix,
                ("calls",),
            )["calls"]

        total_calls = sum(provider_metrics.values())

        return {
            "available": True,
            "external_api_calls": provider_metrics,
            "total_external_api_calls": total_calls,
        }

    except (RedisError, ValueError) as exc:
        logger.warning(
            "Failed to retrieve external API metrics: %s",
            exc,
        )

        return {
            "available": False,
            "external_api_calls": {
                provider: 0
                for provider in EXTERNAL_API_PROVIDERS
            },
            "total_external_api_calls": 0,
        }

def get_all_metrics() -> dict:
    """Return combined metrics for the last seven days."""

    cache = get_cache_metrics()
    namespace_data = get_namespace_cache_metrics()
    external = get_external_api_metrics()

    return {
        "available": (
            cache["available"]
            and namespace_data["available"]
            and external["available"]
        ),
        "scope": "global",
        "cache": {
            key: value
            for key, value in cache.items()
            if key != "available"
        },
        "namespaces": namespace_data["namespaces"],
        "external_api": external["external_api_calls"],
        "total_external_api_calls": (
            external["total_external_api_calls"]
        ),
    }