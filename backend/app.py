import asyncio
import json
import time
import traceback
import uuid
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from backend import (
    db,
    resume_travel_agent,
    run_travel_agent,
    stream_travel_agent,
)
from services.metrics_service import get_all_metrics
from services.redis_client import redis_client
from services.trip_service import TripService


BASE_DIR = Path(__file__).resolve().parent
trip_service = TripService(db)

app = FastAPI(
    title="TripMate AI",
    description=(
        "LangGraph Multi-Agent Travel Planner with Supervisor, Guardrails, "
        "Human-in-the-Loop, and FastAPI Frontend"
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://travelagent-ebon.vercel.app",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TravelRequest(BaseModel):
    message: str
    thread_id: str | None = None
    session_id: str | None = Field(
        default=None,
        min_length=8,
        max_length=128,
    )


class ApprovalRequest(BaseModel):
    thread_id: str = Field(min_length=1)
    approved: bool
    feedback: str = ""
    session_id: str | None = Field(
        default=None,
        min_length=8,
        max_length=128,
    )


async def _save_trip_for_session(
    session_id: str | None,
    result: dict,
    user_query: str = "",
) -> dict | None:
    """Persist a trip without blocking FastAPI's event loop."""
    if not session_id:
        return None

    return await asyncio.to_thread(
        trip_service.save_trip,
        session_id,
        result,
        user_query,
    )


def _add_saved_trip_metadata(
    result: dict,
    saved_trip: dict | None,
) -> None:
    if saved_trip:
        result["saved_trip"] = {
            "trip_id": saved_trip["trip_id"],
            "status": saved_trip["status"],
        }


@app.post("/api/travel")
async def travel_planner(request_data: TravelRequest):
    try:
        user_message = request_data.message.strip()

        if not user_message:
            return JSONResponse(
                status_code=400,
                content={
                    "success": False,
                    "error": "Message cannot be empty.",
                },
            )

        result = await run_travel_agent(
            user_input=user_message,
            thread_id=request_data.thread_id,
        )

        if request_data.session_id:
            try:
                saved_trip = await _save_trip_for_session(
                    request_data.session_id,
                    result,
                    user_message,
                )
                _add_saved_trip_metadata(result, saved_trip)
            except Exception as save_exc:
                print(f"TRIP SAVE ERROR: {save_exc}")

        return JSONResponse(
            content={
                "success": True,
                **result,
            }
        )

    except Exception as exc:
        print("ERROR:", exc)
        traceback.print_exc()

        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "error": str(exc),
            },
        )


@app.post("/api/travel/approve")
async def approve_travel_plan(request_data: ApprovalRequest):
    try:
        if not request_data.approved and not request_data.feedback.strip():
            return JSONResponse(
                status_code=400,
                content={
                    "success": False,
                    "error": "Please provide revision feedback when rejecting the draft.",
                },
            )

        result = await resume_travel_agent(
            thread_id=request_data.thread_id,
            approved=request_data.approved,
            feedback=request_data.feedback,
        )

        if request_data.session_id:
            try:
                saved_trip = await _save_trip_for_session(
                    request_data.session_id,
                    result,
                )
                _add_saved_trip_metadata(result, saved_trip)
            except Exception as save_exc:
                print(f"APPROVAL TRIP SAVE ERROR: {save_exc}")

        return JSONResponse(
            content={
                "success": True,
                **result,
            }
        )

    except Exception as exc:
        print("APPROVAL ERROR:", exc)
        traceback.print_exc()

        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "error": str(exc),
            },
        )


@app.post("/api/travel/stream")
async def travel_planner_stream(
    request_data: TravelRequest,
    request: Request,
):
    user_message = request_data.message.strip()

    if not user_message:
        return JSONResponse(
            status_code=400,
            content={
                "success": False,
                "error": "Message cannot be empty.",
            },
        )

    request_id = uuid.uuid4().hex
    thread_id = request_data.thread_id
    channel = f"tripmate:events:v1:{request_id}"

    # Subscribe before starting LangGraph so early cache events are not missed.
    pubsub = None
    cache_subscription_available = False

    try:
        pubsub = redis_client.pubsub()
        await asyncio.to_thread(pubsub.subscribe, channel)
        cache_subscription_available = True
    except Exception as exc:
        print(f"Cache event subscription unavailable: {exc}")

        if pubsub:
            try:
                await asyncio.to_thread(pubsub.close)
            except Exception:
                pass

        pubsub = None

    async def event_stream():
        queue: asyncio.Queue = asyncio.Queue()
        graph_done = asyncio.Event()
        stop_cache_reader = asyncio.Event()
        last_cache_event_time = time.monotonic()

        async def run_graph():
            try:
                async for event in stream_travel_agent(
                    user_input=user_message,
                    thread_id=thread_id,
                    request_id=request_id,
                ):
                    # Persist the final draft before sending it to the frontend.
                    if (
                        event.get("event") == "result"
                        and request_data.session_id
                    ):
                        result_data = event.get("data") or {}

                        try:
                            saved_trip = await _save_trip_for_session(
                                request_data.session_id,
                                result_data,
                                user_message,
                            )
                            _add_saved_trip_metadata(result_data, saved_trip)
                            event["data"] = result_data
                        except Exception as save_exc:
                            # Saving failure must not interrupt trip generation.
                            print(f"STREAM TRIP SAVE ERROR: {save_exc}")

                    await queue.put(event)

            except Exception as exc:
                await queue.put(
                    {
                        "event": "error",
                        "request_id": request_id,
                        "message": str(exc),
                    }
                )
            finally:
                graph_done.set()

        async def read_cache_events():
            nonlocal last_cache_event_time

            while not stop_cache_reader.is_set():
                try:
                    message = await asyncio.to_thread(
                        pubsub.get_message,
                        ignore_subscribe_messages=True,
                        timeout=0.2,
                    )

                    if not message or message.get("type") != "message":
                        continue

                    raw_data = message.get("data")
                    if isinstance(raw_data, bytes):
                        raw_data = raw_data.decode("utf-8")

                    event = json.loads(raw_data)
                    last_cache_event_time = time.monotonic()
                    await queue.put(event)

                except asyncio.CancelledError:
                    raise
                except Exception as exc:
                    print(f"Cache event reader stopped: {exc}")
                    break

        graph_task = asyncio.create_task(run_graph())
        cache_task = None

        if cache_subscription_available:
            cache_task = asyncio.create_task(read_cache_events())

        try:
            while True:
                if await request.is_disconnected():
                    break

                if graph_done.is_set() and queue.empty():
                    quiet_time = time.monotonic() - last_cache_event_time
                    if quiet_time >= 0.5:
                        break
                    timeout = max(0.05, 0.5 - quiet_time)
                else:
                    timeout = 15.0

                try:
                    event = await asyncio.wait_for(
                        queue.get(),
                        timeout=timeout,
                    )
                    yield f"data: {json.dumps(event, default=str)}\n\n"
                except asyncio.TimeoutError:
                    if graph_done.is_set() and queue.empty():
                        continue
                    yield ": keep-alive\n\n"

        finally:
            stop_cache_reader.set()

            if not graph_task.done():
                graph_task.cancel()

            if cache_task and not cache_task.done():
                cache_task.cancel()

            await asyncio.gather(
                graph_task,
                *([cache_task] if cache_task else []),
                return_exceptions=True,
            )

            if pubsub:
                try:
                    await asyncio.to_thread(pubsub.unsubscribe, channel)
                    await asyncio.to_thread(pubsub.close)
                except Exception as exc:
                    print(f"PubSub cleanup warning: {exc}")

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/trips")
async def list_saved_trips(
    session_id: str = Query(..., min_length=8, max_length=128),
    limit: int = Query(50, ge=1, le=100),
):
    """List saved trips associated with the current browser session."""
    try:
        trips = await asyncio.to_thread(
            trip_service.list_trips,
            session_id,
            limit,
        )

        return {
            "success": True,
            "count": len(trips),
            "trips": trips,
        }

    except Exception as exc:
        print(f"LIST SAVED TRIPS ERROR: {exc}")
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "error": "Unable to retrieve saved trips.",
            },
        )


@app.get("/api/trips/{trip_id}")
async def get_saved_trip(
    trip_id: str,
    session_id: str = Query(..., min_length=8, max_length=128),
):
    """Retrieve one saved trip, scoped to the current browser session."""
    try:
        trip = await asyncio.to_thread(
            trip_service.get_trip,
            session_id,
            trip_id,
        )

        if not trip:
            raise HTTPException(
                status_code=404,
                detail="Saved trip not found.",
            )

        return {
            "success": True,
            "trip": trip,
        }

    except HTTPException:
        raise
    except Exception as exc:
        print(f"GET SAVED TRIP ERROR: {exc}")
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "error": "Unable to retrieve the saved trip.",
            },
        )


@app.delete("/api/trips/{trip_id}")
async def delete_saved_trip(
    trip_id: str,
    session_id: str = Query(..., min_length=8, max_length=128),
):
    """Delete one saved trip, scoped to the current browser session."""
    try:
        deleted = await asyncio.to_thread(
            trip_service.delete_trip,
            session_id,
            trip_id,
        )

        if not deleted:
            raise HTTPException(
                status_code=404,
                detail="Saved trip not found.",
            )

        return {
            "success": True,
            "deleted": True,
            "trip_id": trip_id,
        }

    except HTTPException:
        raise
    except Exception as exc:
        print(f"DELETE SAVED TRIP ERROR: {exc}")
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "error": "Unable to delete the saved trip.",
            },
        )


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "message": "TripMate AI API is running",
        "features": [
            "supervisor_agent",
            "input_guardrail",
            "human_in_the_loop",
            "saved_trips",
        ],
    }


@app.get("/favicon.ico")
async def favicon():
    return JSONResponse(content={})


@app.get("/api/metrics")
async def all_metrics():
    metrics = get_all_metrics()
    return {
        "success": metrics["available"],
        "metrics": metrics,
    }


if __name__ == "__main__":
    uvicorn.run(
        "app:app",
        host="127.0.0.1",
        port=8000,
        reload=True,
    )
