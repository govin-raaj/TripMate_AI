import os
import shutil
import sys
import asyncio
from pathlib import Path
from typing import Any

import certifi
from dotenv import load_dotenv
from langchain_groq import ChatGroq
from langchain_mcp_adapters.client import MultiServerMCPClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from services.cache_service import (  # noqa: E402
    cache_get,
    cache_set,
    generate_cache_key,
)
from services.metrics_service import increment_external_api_call  # noqa: E402

# =========================================================
# Environment setup
# =========================================================

BASE_DIR = Path(__file__).resolve().parent
for env_path in (
    BASE_DIR / ".env",
    BASE_DIR.parent / ".env",
    Path.cwd() / ".env",
):
    if env_path.exists():
        load_dotenv(env_path)
        break

# Fallback for shells that already exported variables.
load_dotenv()

os.environ["SSL_CERT_FILE"] = certifi.where()
os.environ["REQUESTS_CA_BUNDLE"] = certifi.where()

TAVILY_API_KEY = os.getenv("TAVILY_API_KEY")

# Support both environment-variable names.
AVIATION_STACK_API_KEY = (
    os.getenv("AVIATION_STACK_API_KEY")
    or os.getenv("AVIATIONSTACK_API_KEY")
)

OPENWEATHER_API_KEY = os.getenv("OPENWEATHER_API_KEY")
GROQ_API_KEY = os.getenv("GROQ_API_KEY")

WEATHER_SERVER_PATH = BASE_DIR / "weather_mcp.py"
UVX_COMMAND = shutil.which("uvx") or "uvx"


def _require_env(name: str, value: str | None) -> str:
    """Return an environment value or raise a readable setup error."""
    if not value:
        raise RuntimeError(
            f"{name} is missing. "
            f"Add {name}=your_key to the project .env file."
        )
    return value


def _subprocess_env(**updates: str | None) -> dict[str, str]:
    """Preserve the current environment and add MCP API keys."""
    env = os.environ.copy()
    for key, value in updates.items():
        if value:
            env[key] = value
    return env


# =========================================================
# LLM
# =========================================================

llm = ChatGroq(
    model="openai/gpt-oss-120b",
    api_key=_require_env("GROQ_API_KEY", GROQ_API_KEY),
    max_tokens=256,
)


# =========================================================
# MCP client
# =========================================================

client = MultiServerMCPClient(
    {
        "tavily": {
            "transport": "streamable_http",
            "url": (
                "https://mcp.tavily.com/mcp/"
                f"?tavilyApiKey={TAVILY_API_KEY or ''}"
            ),
        },
        "aviationstack": {
            "transport": "stdio",
            "command": UVX_COMMAND,
            "args": [
                "--with",
                "mcp<2",
                "aviationstack-mcp",
            ],
            "env": _subprocess_env(
                AVIATION_STACK_API_KEY=AVIATION_STACK_API_KEY,
            ),
        },
        "weather": {
            "transport": "stdio",
            # Uses the Python executable from the active environment.
            "command": sys.executable,
            # Uses the weather server inside the current project folder.
            "args": [str(WEATHER_SERVER_PATH)],
            "env": _subprocess_env(
                OPENWEATHER_API_KEY=OPENWEATHER_API_KEY,
            ),
        },
    }
)


async def _get_server_tool(server_name: str, tool_name: str):
    """Load one tool from one MCP server."""
    if server_name == "tavily":
        _require_env("TAVILY_API_KEY", TAVILY_API_KEY)

    elif server_name == "aviationstack":
        _require_env("AVIATION_STACK_API_KEY", AVIATION_STACK_API_KEY)
        if shutil.which("uvx") is None:
            raise RuntimeError(
                "uvx was not found. Install uv, reopen the terminal, "
                "activate the travel environment, and run `uvx --version`."
            )

    elif server_name == "weather":
        _require_env("OPENWEATHER_API_KEY", OPENWEATHER_API_KEY)
        if not WEATHER_SERVER_PATH.is_file():
            raise FileNotFoundError(
                f"Weather MCP server not found: {WEATHER_SERVER_PATH}"
            )

    # Load only the requested MCP server.
    tools = await client.get_tools(server_name=server_name)
    tool = next((item for item in tools if item.name == tool_name), None)

    if tool is None:
        available_tools = ", ".join(
            sorted(item.name for item in tools)
        ) or "none"
        raise RuntimeError(
            f"MCP tool '{tool_name}' was not found on server '{server_name}'. "
            f"Available tools: {available_tools}"
        )

    return tool


# =========================================================
# MCP connection test
# =========================================================

async def get_all_tools() -> None:
    """Test every MCP server independently."""
    for server_name in ("tavily", "aviationstack", "weather"):
        try:
            tools = await client.get_tools(server_name=server_name)
            tool_names = ", ".join(tool.name for tool in tools) or "no tools"
            print(f"{server_name}: OK -> {tool_names}")
        except Exception as exc:
            print(
                f"{server_name}: FAILED -> "
                f"{type(exc).__name__}: {exc}"
            )


# =========================================================
# Tavily MCP
# =========================================================

async def tavily_mcp_search(
    query: str,
    request_id: str | None = None,
):
    """Search using Tavily MCP with Redis caching (15-minute TTL)."""
    query = query.strip()
    if not query:
        raise ValueError("Search query cannot be empty")

    cache_key = generate_cache_key(
        "tavily:search",
        {"query": query},
    )

    print(f"\n[TAVILY CACHE] Checking Redis for: {query}")

    # Pass the trip request ID so Redis can publish request-scoped events.
    cached_result = await asyncio.to_thread(
        cache_get,
        cache_key,
        request_id=request_id,
    )

    if cached_result is not None:
        print("[TAVILY CACHE] HIT - Returning cached result")
        return cached_result

    print("[TAVILY CACHE] MISS - Calling Tavily MCP API")

    search_tool = await _get_server_tool("tavily", "tavily_search")

    # This counter records an API invocation attempt, not guaranteed success.
    await asyncio.to_thread(
        increment_external_api_call,
        "tavily",
    )

    result = await search_tool.ainvoke({"query": query})
    print("[TAVILY CACHE] Tavily API response received")

    cache_saved = await asyncio.to_thread(
        cache_set,
        cache_key,
        result,
        900,
        request_id=request_id,
    )

    if cache_saved:
        print("[TAVILY CACHE] SET SUCCESS - TTL 900 seconds")
    else:
        print("[TAVILY CACHE] SET FAILED - Result was not cached")

    return result


# =========================================================
# AviationStack MCP
# =========================================================

async def aviation_mcp_call(
    tool_name: str,
    tool_args: dict[str, Any] | None = None,
):
    aviation_tool = await _get_server_tool("aviationstack", tool_name)

    # This counter records an API invocation attempt, not guaranteed success.
    await asyncio.to_thread(
        increment_external_api_call,
        "aviationstack",
    )

    return await aviation_tool.ainvoke(tool_args or {})


# =========================================================
# Weather MCP
# =========================================================

async def weather_mcp_search(
    city: str,
    request_id: str | None = None,
):
    weather_tool = await _get_server_tool(
        "weather",
        "get_current_weather",
    )
    return await weather_tool.ainvoke(
        {
            "city": city,
            "request_id": request_id,
        }
    )


async def forecast_mcp_search(
    city: str,
    request_id: str | None = None,
):
    forecast_tool = await _get_server_tool(
        "weather",
        "get_forecast",
    )
    return await forecast_tool.ainvoke(
        {
            "city": city,
            "request_id": request_id,
        }
    )


# =========================================================
# Destination extractor
# =========================================================

def extract_destination(
    query: str,
    request_id: str | None = None,
) -> str:
    """Extract a destination using Groq with Redis caching (24-hour TTL)."""
    query = query.strip()
    if not query:
        raise ValueError("Travel query cannot be empty")

    normalized_query = " ".join(query.lower().split())
    cache_key = generate_cache_key(
        "destination:extraction",
        {"query": normalized_query},
    )

    cached_result = cache_get(
        cache_key,
        request_id=request_id,
    )
    if cached_result is not None:
        return cached_result["destination"]

    prompt = f"""
        Extract only the destination city or country from the travel request.

        Travel request:
        {query}

        Return only the destination name.
        Do not add any explanation.
    """

    # This counter records an API invocation attempt, not guaranteed success.
    increment_external_api_call("groq")
    response = llm.invoke(prompt)

    destination = str(response.content).strip()
    if not destination:
        raise ValueError("The destination could not be extracted.")

    cache_set(
        cache_key,
        {"destination": destination},
        ttl=86400,
        request_id=request_id,
    )

    return destination


if __name__ == "__main__":
    asyncio.run(get_all_tools())
