"""Per-user fixed-window rate limits backed by a TTL-indexed MongoDB collection."""

from dataclasses import dataclass
from datetime import datetime, timezone
import math
import time
from datetime import timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.config import get_settings

COLLECTION = "rate_limits"

WINDOW_MINUTE = 60
WINDOW_HOUR = 3600
WINDOW_DAY = 86400
# The project runs on Eastern time, so a "day" starts at midnight there.
EASTERN = ZoneInfo("America/Toronto")


def _window(ts: float, seconds: int) -> tuple[int, int]:
    """Fixed window id and end (epoch seconds) containing ``ts``; daily windows follow Eastern midnight."""
    if seconds != WINDOW_DAY:
        window_id = int(ts // seconds)
        return window_id, (window_id + 1) * seconds
    local = datetime.fromtimestamp(ts, EASTERN)
    end = datetime.combine(local.date() + timedelta(days=1), datetime.min.time(), EASTERN)
    return local.date().toordinal(), int(end.timestamp())

BUCKET_INVITES_PER_DAY = "invites_per_day"
BUCKET_FEEDBACK_PER_DAY = "feedback_per_day"
BUCKET_AI_PER_MINUTE = "ai_per_minute"
BUCKET_UPLOADS_PER_HOUR = "uploads_per_hour"
BUCKET_UPLOADS_PER_DAY = "uploads_per_day"

# Save-log failure reasons for the caps above.
LIMIT_ERROR_CODES = {
    BUCKET_UPLOADS_PER_HOUR: "hourLimit",
    BUCKET_UPLOADS_PER_DAY: "dayLimit",
}


@dataclass(frozen=True)
class RateLimitRule:
    bucket: str
    limit: int
    window_seconds: int
    cost: int = 1


async def _increment_window(
    db: AsyncIOMotorDatabase,
    *,
    key: str,
    bucket: str,
    user_id: str,
    cost: int,
    expires_at: datetime,
) -> int:
    update = {
        "$inc": {"count": cost},
        "$setOnInsert": {
            "bucket": bucket,
            "user_id": user_id,
            "expires_at": expires_at,
        },
    }
    try:
        doc = await db[COLLECTION].find_one_and_update(
            {"key": key},
            update,
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError:
        # Two instances raced on the first insert for this window; retry once.
        doc = await db[COLLECTION].find_one_and_update(
            {"key": key},
            {"$inc": {"count": cost}},
            return_document=ReturnDocument.AFTER,
        )
    assert doc is not None
    return int(doc["count"])


async def _rollback_increments(
    db: AsyncIOMotorDatabase,
    applied: list[tuple[str, int]],
) -> None:
    for key, cost in applied:
        await db[COLLECTION].update_one({"key": key}, {"$inc": {"count": -cost}})


async def enforce_rate_limits(
    db: AsyncIOMotorDatabase,
    *,
    user_id: str,
    rules: list[RateLimitRule],
    now: float | None = None,
) -> None:
    """Enforce one or more per-user fixed-window rate limit rules.

    If any rule exceeds its cap, rolls back increments applied during this call
    and raises HTTP 429 with a translated error code and ``Retry-After`` header.
    """
    current_ts = time.time() if now is None else now
    applied: list[tuple[str, int]] = []

    for rule in rules:
        if rule.limit <= 0 or rule.cost <= 0:
            continue
        window_id, window_end = _window(current_ts, rule.window_seconds)
        expires_at = datetime.fromtimestamp(window_end, tz=timezone.utc)
        key = f"{rule.bucket}:{user_id}:{window_id}"

        new_count = await _increment_window(
            db,
            key=key,
            bucket=rule.bucket,
            user_id=user_id,
            cost=rule.cost,
            expires_at=expires_at,
        )
        applied.append((key, rule.cost))

        if new_count > rule.limit:
            await _rollback_increments(db, applied)
            retry_after = max(1, math.ceil(window_end - current_ts))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="errors.tooManyRequests",
                headers={"Retry-After": str(retry_after), "X-Rate-Limit-Bucket": rule.bucket},
            )


async def enforce_rate_limit(
    db: AsyncIOMotorDatabase,
    *,
    user_id: str,
    bucket: str,
    limit: int,
    window_seconds: int,
    cost: int = 1,
    now: float | None = None,
) -> None:
    """Enforce a single per-user fixed-window rate limit."""
    await enforce_rate_limits(
        db,
        user_id=user_id,
        rules=[
            RateLimitRule(
                bucket=bucket,
                limit=limit,
                window_seconds=window_seconds,
                cost=cost,
            )
        ],
        now=now,
    )


async def enforce_ai_upload_limits(
    db: AsyncIOMotorDatabase,
    user_id: str,
    *,
    file_count: int = 1,
    count_uploads: bool = True,
    file_names: list[str] | None = None,
) -> None:
    """Enforce AI per-minute request cap and per-hour and per-day upload caps.

    A refused scan is written to the save log (one row per file) so the cap shows up there.
    """
    settings = get_settings()
    cost = max(1, file_count)
    rules = [
        RateLimitRule(
            bucket=BUCKET_AI_PER_MINUTE,
            limit=settings.rate_limit_ai_per_minute,
            window_seconds=WINDOW_MINUTE,
            cost=1,
        )
    ]
    if count_uploads:
        rules += [
            RateLimitRule(BUCKET_UPLOADS_PER_HOUR, settings.rate_limit_uploads_per_hour, WINDOW_HOUR, cost),
            RateLimitRule(BUCKET_UPLOADS_PER_DAY, settings.rate_limit_uploads_per_day, WINDOW_DAY, cost),
        ]
    try:
        await enforce_rate_limits(db, user_id=user_id, rules=rules)
    except HTTPException as exc:
        code = LIMIT_ERROR_CODES.get((exc.headers or {}).get("X-Rate-Limit-Bucket", ""))
        if exc.status_code == status.HTTP_429_TOO_MANY_REQUESTS and code:
            await db["ocr_logs"].insert_many(
                [
                    {
                        "timestamp": datetime.utcnow(),
                        "owner_id": user_id,
                        "file_name": name,
                        "status": "failed",
                        "error_code": code,
                        "error_message": exc.detail,
                        "feedback": None,
                    }
                    for name in (file_names or ["file"])
                ]
            )
        raise


async def get_ai_daily_usage(db: AsyncIOMotorDatabase, user_id: str) -> dict:
    """Photos scanned today (Eastern day) against the daily cap."""
    window_id, _ = _window(time.time(), WINDOW_DAY)
    doc = await db[COLLECTION].find_one({"key": f"{BUCKET_UPLOADS_PER_DAY}:{user_id}:{window_id}"})
    return {
        "used": max(0, int(doc["count"])) if doc else 0,
        "limit": get_settings().rate_limit_uploads_per_day,
    }


async def enforce_upload_limit(
    db: AsyncIOMotorDatabase,
    user_id: str,
    *,
    file_count: int = 1,
) -> None:
    """Enforce the per-hour upload cap (e.g. bank CSV preview)."""
    settings = get_settings()
    await enforce_rate_limit(
        db,
        user_id=user_id,
        bucket=BUCKET_UPLOADS_PER_HOUR,
        limit=settings.rate_limit_uploads_per_hour,
        window_seconds=WINDOW_HOUR,
        cost=max(1, file_count),
    )


async def enforce_invite_limit(
    db: AsyncIOMotorDatabase,
    user_id: str,
) -> None:
    """Enforce the per-day partner invitation send cap."""
    settings = get_settings()
    await enforce_rate_limit(
        db,
        user_id=user_id,
        bucket=BUCKET_INVITES_PER_DAY,
        limit=settings.rate_limit_invites_per_day,
        window_seconds=WINDOW_DAY,
        cost=1,
    )


async def enforce_feedback_limit(
    db: AsyncIOMotorDatabase,
    user_id: str,
) -> None:
    """Enforce the per-day feedback/bug report cap."""
    settings = get_settings()
    await enforce_rate_limit(
        db,
        user_id=user_id,
        bucket=BUCKET_FEEDBACK_PER_DAY,
        limit=settings.rate_limit_feedback_per_day,
        window_seconds=WINDOW_DAY,
        cost=1,
    )
