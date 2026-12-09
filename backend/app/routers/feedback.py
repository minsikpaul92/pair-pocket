from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel, Field

from app.config import get_settings
from app.core.rate_limit import enforce_feedback_limit
from app.core.security import get_current_user, reject_guest
from app.database import get_database
from app.models.user import UserOut
from app.services.email import email_configured, send_email

router = APIRouter(prefix="/api/feedback", tags=["feedback"])

COLLECTION = "feedback_reports"


class FeedbackBody(BaseModel):
    category: Literal["bug", "feedback", "other"] = "bug"
    title: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=1, max_length=2000)
    app_version: str | None = Field(default=None, max_length=32)
    locale: str | None = Field(default=None, max_length=16)


class FeedbackOut(BaseModel):
    id: str
    emailed: bool


@router.post(
    "",
    response_model=FeedbackOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(reject_guest)],
)
async def submit_feedback(
    payload: FeedbackBody,
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
) -> FeedbackOut:
    title = payload.title.strip()
    message = payload.message.strip()
    if not title or not message:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Title and message are required",
        )

    await enforce_feedback_limit(db, current_user.id)

    now = datetime.now(timezone.utc)
    doc = {
        "user_id": current_user.id,
        "user_email": current_user.email,
        "user_name": current_user.name,
        "category": payload.category,
        "title": title,
        "message": message,
        "app_version": (payload.app_version or "").strip() or None,
        "locale": (payload.locale or "").strip() or None,
        "created_at": now,
    }
    inserted = await db[COLLECTION].insert_one(doc)
    report_id = str(inserted.inserted_id)

    settings = get_settings()
    to_addr = settings.feedback_to_email.strip()
    emailed = False
    if to_addr and email_configured():
        tag = payload.category.upper()
        subject = f"[PairPocket {tag}] {title}"
        lines = [
            f"Category: {payload.category}",
            f"From: {current_user.name or 'User'} <{current_user.email}>",
            f"User ID: {current_user.id}",
        ]
        if doc["app_version"]:
            lines.append(f"App Version: {doc['app_version']}")
        if doc["locale"]:
            lines.append(f"Locale: {doc['locale']}")
        lines.extend(["", message, "", f"Report ID: {report_id}"])
        emailed = send_email(
            to=to_addr,
            subject=subject,
            body="\n".join(lines),
            reply_to=current_user.email or None,
        )

    return FeedbackOut(id=report_id, emailed=emailed)
