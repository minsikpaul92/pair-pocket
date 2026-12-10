"""Per-user fixed-window rate limits backed by a TTL-indexed MongoDB collection."""

from dataclasses import dataclass
from datetime import datetime, timezone
import math
import time

from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.config import get_settings

COLLECTION = "rate_limits"

WINDOW_MINUTE = 60
WINDOW_HOUR = 3600
WINDOW_DAY = 86400

BUCKET_INVITES_PER_DAY = "invites_per_day"
BUCKET_FEEDBACK_PER_DAY = "feedback_per_day"
BUCKET_AI_PER_MINUTE = "ai_per_minute"
BUCKET_UPLOADS_PER_HOUR = "uploads_per_hour"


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
        window_id = int(current_ts // rule.window_seconds)
        window_end = (window_id + 1) * rule.window_seconds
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
                headers={"Retry-After": str(retry_after)},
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
) -> None:
    """Enforce AI per-minute request cap and per-hour upload cap."""
    settings = get_settings()
    await enforce_rate_limits(
        db,
        user_id=user_id,
        rules=[
            RateLimitRule(
                bucket=BUCKET_AI_PER_MINUTE,
                limit=settings.rate_limit_ai_per_minute,
                window_seconds=WINDOW_MINUTE,
                cost=1,
            ),
        ]
        + ([
            RateLimitRule(
                bucket=BUCKET_UPLOADS_PER_HOUR,
                limit=settings.rate_limit_uploads_per_hour,
                window_seconds=WINDOW_HOUR,
                cost=max(1, file_count),
            )
        ] if count_uploads else []),
    )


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
