from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from pymongo import ASCENDING, DESCENDING
from pymongo.collection import Collection


class TripService:
    """MongoDB persistence service for session-scoped saved travel plans."""

    def __init__(self, database):
        self.collection: Collection = database["trips"]
        self._ensure_indexes()

    def _ensure_indexes(self) -> None:
        """Create indexes for efficient session-scoped trip retrieval."""

        self.collection.create_index(
            [("session_id", ASCENDING), ("updated_at", DESCENDING)]
        )

        self.collection.create_index(
            [
                ("session_id", ASCENDING),
                ("thread_id", ASCENDING),
            ],
            unique=True,
        )

    @staticmethod
    def _serialize_trip(trip: dict | None) -> dict | None:
        """Convert a MongoDB document into JSON-friendly data."""

        if not trip:
            return None

        trip["_id"] = str(trip["_id"])

        for field in ("created_at", "updated_at", "approved_at"):
            value = trip.get(field)

            if isinstance(value, datetime):
                trip[field] = value.isoformat()

        return trip

    def save_trip(
        self,
        session_id: str,
        result: dict[str, Any],
        user_query: str = "",
    ) -> dict | None:
        """Insert a new trip or update its existing session/thread record."""

        if not session_id or not session_id.strip():
            raise ValueError("session_id is required.")

        thread_id = result.get("thread_id")

        if not thread_id:
            raise ValueError("thread_id is required.")

        plan = result.get("structured_plan") or result.get("plan")

        if not isinstance(plan, dict):
            return None

        now = datetime.now(timezone.utc)
        summary = plan.get("trip_summary") or {}

        title = (
            plan.get("headline")
            or summary.get("destination")
            or "Untitled Trip"
        )
        destination = summary.get("destination", "")

        if result.get("approved") is True:
            status = "approved"
        elif result.get("requires_approval"):
            status = "draft"
        else:
            status = "completed"

        update_fields = {
            "title": title,
            "destination": destination,
            "structured_plan": plan,
            "answer": result.get("answer", ""),
            "status": status,
            "plan_is_complete": result.get("plan_is_complete", False),
            "missing_fields": result.get("missing_fields", []),
            "updated_at": now,
        }

        # Approval/revision saves often pass no query. Preserve the original
        # query instead of replacing it with an empty string.
        if user_query and user_query.strip():
            update_fields["user_query"] = user_query.strip()

        update_document = {
            "$set": update_fields,
            "$setOnInsert": {
                "trip_id": str(ObjectId()),
                "session_id": session_id,
                "thread_id": thread_id,
                "created_at": now,
            },
        }

        if status == "approved":
            update_fields["approved_at"] = now
        else:
            # A revised draft should no longer retain an old approval date.
            update_document["$unset"] = {"approved_at": ""}

        self.collection.update_one(
            {
                "session_id": session_id,
                "thread_id": thread_id,
            },
            update_document,
            upsert=True,
        )

        saved_trip = self.collection.find_one({
            "session_id": session_id,
            "thread_id": thread_id,
        })

        return self._serialize_trip(saved_trip)

    def list_trips(
        self,
        session_id: str,
        limit: int = 50,
    ) -> list[dict]:
        """Return recent saved trips for one browser session."""

        if not session_id or not session_id.strip():
            raise ValueError("session_id is required.")

        safe_limit = max(1, min(limit, 100))

        trips = self.collection.find(
            {"session_id": session_id},
            {
                "_id": 1,
                "trip_id": 1,
                "thread_id": 1,
                "title": 1,
                "destination": 1,
                "status": 1,
                "created_at": 1,
                "updated_at": 1,
                "plan_is_complete": 1,
            },
        ).sort(
            "updated_at",
            DESCENDING,
        ).limit(safe_limit)

        return [self._serialize_trip(trip) for trip in trips]

    def get_trip(
        self,
        session_id: str,
        trip_id: str,
    ) -> dict | None:
        """Retrieve one complete saved trip from the given session."""

        if not session_id or not trip_id:
            raise ValueError("session_id and trip_id are required.")

        trip = self.collection.find_one({
            "session_id": session_id,
            "trip_id": trip_id,
        })

        return self._serialize_trip(trip)

    def delete_trip(
        self,
        session_id: str,
        trip_id: str,
    ) -> bool:
        """Delete a saved trip belonging to the given session."""

        if not session_id or not trip_id:
            raise ValueError("session_id and trip_id are required.")

        result = self.collection.delete_one({
            "session_id": session_id,
            "trip_id": trip_id,
        })

        return result.deleted_count > 0
