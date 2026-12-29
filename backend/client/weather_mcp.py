import os
import sys
from pathlib import Path
from typing import Any

import requests
from dotenv import load_dotenv
from mcp.server.fastmcp import FastMCP

BASE_DIR = Path(__file__).resolve().parent
BACKEND_DIR = BASE_DIR.parent

# Allow the MCP subprocess to import backend/services.
sys.path.insert(0, str(BACKEND_DIR))

# Load backend configuration.
for env_path in (
    BASE_DIR / ".env",
    BACKEND_DIR / ".env",
):
    if env_path.exists():
        load_dotenv(env_path)
        break

from services.cache_service import (
    cache_get,
    cache_set,
    cache_lock,
    generate_cache_key,
)
from services.metrics_service import increment_external_api_call

mcp = FastMCP("Weather MCP Server")

OPENWEATHER_API_KEY = os.getenv(
    "OPENWEATHER_API_KEY"
)

REQUEST_TIMEOUT_SECONDS = 20
CURRENT_WEATHER_TTL = 300
FORECAST_TTL = 1800


def _get_api_key() -> str:
    if not OPENWEATHER_API_KEY:
        raise RuntimeError(
            "OPENWEATHER_API_KEY is missing "
            "from the project .env file."
        )

    return OPENWEATHER_API_KEY


def _request_json(
    url: str,
    params: dict[str, Any],
) -> dict[str, Any]:
    try:
        response = requests.get(
            url,
            params=params,
            timeout=REQUEST_TIMEOUT_SECONDS,
        )

        response.raise_for_status()

        return response.json()

    except requests.RequestException as exc:
        details = ""

        failed_response = getattr(
            exc,
            "response",
            None,
        )

        if failed_response is not None:
            details = (
                f" Response: "
                f"{failed_response.text[:500]}"
            )

        raise RuntimeError(
            f"OpenWeather request failed: "
            f"{exc}.{details}"
        ) from exc




@mcp.tool()
def get_current_weather(
    city: str,
    request_id: str | None = None,
) -> dict[str, Any]:
    """Return current weather with Redis caching and locking."""

    city = city.strip()

    if not city:
        raise ValueError("city cannot be empty")

    cache_key = generate_cache_key(
        "weather:current",
        {"city": city.lower()}
    )

    # First cache check
    cached_data = cache_get(cache_key, request_id=request_id)

    if cached_data is not None:
        return cached_data

    # Acquire distributed lock
    with cache_lock(
        cache_key,
        timeout=30,
        blocking_timeout=25,
    ) as acquired:

        # Check cache again after acquiring or waiting for lock
        cached_data = cache_get(
            cache_key,
            track_metrics=False
        )

        if cached_data is not None:
            return cached_data

        # If Redis lock is unavailable, fall back to API
        increment_external_api_call("openweather")

        data = _request_json(
            "https://api.openweathermap.org/data/2.5/weather",
            {
                "q": city,
                "appid": _get_api_key(),
                "units": "metric",
            },
        )

        result = {
            "city": data["name"],
            "temperature_c": data["main"]["temp"],
            "feels_like_c": data["main"]["feels_like"],
            "humidity": data["main"]["humidity"],
            "condition": data["weather"][0]["description"],
            "wind_speed": data["wind"]["speed"],
        }

        cache_set(
            cache_key,
            result,
            ttl=CURRENT_WEATHER_TTL,
            request_id=request_id,
        )

        return result


@mcp.tool()
def get_forecast(
    city: str,
    request_id: str | None = None,
) -> dict[str, Any]:
    """Return weather forecast with Redis caching and locking."""

    city = city.strip()

    if not city:
        raise ValueError("city cannot be empty")

    cache_key = generate_cache_key(
        "weather:forecast",
        {"city": city.lower()}
    )

    # First cache check
    cached_data = cache_get(cache_key,request_id=request_id,)

    if cached_data is not None:
        return cached_data

    # Acquire distributed lock
    with cache_lock(
        cache_key,
        timeout=30,
        blocking_timeout=25,
    ) as acquired:

        # Always recheck cache after acquiring or waiting for lock.
        # Another worker may have populated the cache while we waited.
        cached_data = cache_get(
            cache_key,
            track_metrics=False
        )

        if cached_data is not None:
            return cached_data

        # Fetch forecast if cache is still empty
        increment_external_api_call("openweather")
        data = _request_json(
            "https://api.openweathermap.org/data/2.5/forecast",
            {
                "q": city,
                "appid": _get_api_key(),
                "units": "metric",
            },
        )

        forecast = [
            {
                "datetime": item["dt_txt"],
                "temperature_c": item["main"]["temp"],
                "condition": item["weather"][0]["description"],
            }
            for item in data.get("list", [])[:5]
        ]

        result = {
            "city": data.get(
                "city", {}
            ).get("name", city),
            "forecast": forecast,
        }

        cache_set(
            cache_key,
            result,
            ttl=FORECAST_TTL,
            request_id=request_id,
        )

        return result



if __name__ == "__main__":
    # mcp_client.py launches this as a stdio subprocess.
    mcp.run(
        transport="stdio",
    )