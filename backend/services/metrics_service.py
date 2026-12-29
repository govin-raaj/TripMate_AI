
import logging

from redis.exceptions import RedisError
from services.redis_client import redis_client

logger = logging.getLogger(__name__)

METRICS_PREFIX = "tripmate:metrics:v1"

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


def increment_namespace_metric(
    namespace: str,
    name: str,
    amount: int = 1,
) -> bool:
    """
    Increment a cache metric for a specific namespace.
    """

    if namespace not in CACHE_NAMESPACES:
        raise ValueError(
            f"Invalid cache namespace: {namespace}"
        )

    if name not in METRIC_NAMES:
        raise ValueError(
            f"Invalid metric name: {name}"
        )

    if amount <= 0:
        raise ValueError(
            "Amount must be greater than zero"
        )

    key = (
        f"{METRICS_PREFIX}:namespace:"
        f"{namespace}:{name}"
    )

    try:
        redis_client.incrby(key, amount)
        return True

    except RedisError as exc:
        logger.warning(
            "Failed to increment namespace metric "
            "%s/%s: %s",
            namespace,
            name,
            exc,
        )
        return False



def increment_external_api_call(
    provider: str,
    amount: int = 1,
) -> bool:
    """
    Increment the number of actual external API calls.
    """

    if provider not in EXTERNAL_API_PROVIDERS:
        raise ValueError(
            f"Invalid API provider: {provider}"
        )

    if amount <= 0:
        raise ValueError(
            "Amount must be greater than zero"
        )

    key = (
        f"{METRICS_PREFIX}:external_api:"
        f"{provider}:calls"
    )

    try:
        redis_client.incrby(key, amount)
        return True

    except RedisError as exc:
        logger.warning(
            "Failed to increment external API metric "
            "%s: %s",
            provider,
            exc,
        )
        return False


def increment_metric(name: str, amount: int = 1) -> bool:
    """
    Atomically increment a Redis monitoring counter.

    Returns True if successful, otherwise False.
    """

    if name not in METRIC_NAMES:
        raise ValueError(f"Invalid metric name: {name}")

    if amount <= 0:
        raise ValueError("Amount must be greater than zero")

    key = f"{METRICS_PREFIX}:cache:{name}"

    try:
        redis_client.incrby(key, amount)
        return True

    except RedisError as exc:
        logger.warning(
            "Failed to increment cache metric %s: %s",
            name,
            exc,
        )
        return False



def get_cache_metrics() -> dict:
    """
    Retrieve cache monitoring counters and calculate ratios.
    """

    keys = [
        f"{METRICS_PREFIX}:cache:{name}"
        for name in METRIC_NAMES
    ]

    try:
        # Explicitly verify Redis availability.
        redis_client.ping()

        values = redis_client.mget(keys)

        metrics = {
            name: int(value) if value is not None else 0
            for name, value in zip(METRIC_NAMES, values)
        }

        total_requests = (
            metrics["hits"] + metrics["misses"]
        )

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
        logger.warning(
            "Failed to retrieve cache metrics: %s",
            exc
        )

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
    """
    Retrieve cache metrics separately for each namespace.
    """

    result = {}

    try:
        redis_client.ping()

        for namespace in CACHE_NAMESPACES:
            keys = [
                (
                    f"{METRICS_PREFIX}:namespace:"
                    f"{namespace}:{name}"
                )
                for name in METRIC_NAMES
            ]

            values = redis_client.mget(keys)

            metrics = {
                name: int(value) if value is not None else 0
                for name, value in zip(METRIC_NAMES, values)
            }

            total_requests = (
                metrics["hits"] + metrics["misses"]
            )

            metrics["total_requests"] = total_requests

            metrics["hit_ratio"] = round(
                metrics["hits"] / total_requests * 100,
                2
            ) if total_requests else 0.0

            metrics["miss_ratio"] = round(
                metrics["misses"] / total_requests * 100,
                2
            ) if total_requests else 0.0

            result[namespace] = metrics

        return {
            "available": True,
            "namespaces": result,
        }

    except (RedisError, ValueError) as exc:
        logger.warning(
            "Failed to retrieve namespace metrics: %s",
            exc
        )

        return {
            "available": False,
            "namespaces": {},
        }

def get_external_api_metrics() -> dict:
    """
    Retrieve external API call counters for all providers.
    """

    keys = [
        (
            f"{METRICS_PREFIX}:external_api:"
            f"{provider}:calls"
        )
        for provider in EXTERNAL_API_PROVIDERS
    ]

    try:
        redis_client.ping()

        values = redis_client.mget(keys)

        provider_metrics = {
            provider: int(value) if value is not None else 0
            for provider, value in zip(
                EXTERNAL_API_PROVIDERS,
                values,
            )
        }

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
    """Return combined global cache and external API metrics."""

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