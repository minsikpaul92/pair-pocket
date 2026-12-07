"""Tests for in-app bug report and feedback submission (`POST /api/feedback`)."""

import asyncio
from unittest.mock import patch

import mongomock
import pytest
from fastapi import HTTPException

from app.config import Settings
from app.models.user import UserOut
from app.routers.feedback import FeedbackBody, submit_feedback


class AsyncCollection:
    def __init__(self, col):
        self._col = col

    async def insert_one(self, doc):
        return self._col.insert_one(doc)

    async def find_one(self, query):
        return self._col.find_one(query)

    async def find_one_and_update(self, *args, **kwargs):
        return self._col.find_one_and_update(*args, **kwargs)

    async def update_one(self, *args, **kwargs):
        return self._col.update_one(*args, **kwargs)


class AsyncDB:
    def __init__(self):
        self._db = mongomock.MongoClient()["test_feedback"]

    def __getitem__(self, name):
        return AsyncCollection(self._db[name])


USER = UserOut(
    id="user-feedback-1",
    google_id="google-fb-1",
    email="reporter@example.com",
    name="Paul",
)


def test_submit_feedback_stores_and_emails_owner():
    db = AsyncDB()
    fake_settings = Settings(
        feedback_to_email="owner@example.com",
        resend_api_key="re_test_key",
        rate_limit_feedback_per_day=10,
    )
    sent = {}

    def fake_send_email(*, to, subject, body, reply_to=None):
        sent["to"] = to
        sent["subject"] = subject
        sent["body"] = body
        sent["reply_to"] = reply_to
        return True

    with (
        patch("app.routers.feedback.get_settings", return_value=fake_settings),
        patch("app.routers.feedback.email_configured", return_value=True),
        patch("app.routers.feedback.send_email", side_effect=fake_send_email),
        patch("app.core.rate_limit.get_settings", return_value=fake_settings),
    ):
        result = asyncio.run(
            submit_feedback(
                FeedbackBody(
                    category="bug",
                    title="Chart flicker",
                    message="Line chart flickers on mobile resize.",
                    app_version="0.49.0",
                    locale="ko",
                ),
                current_user=USER,
                db=db,
            )
        )

    assert result.emailed is True
    assert result.id
    assert sent["to"] == "owner@example.com"
    assert sent["subject"] == "[PairPocket BUG] Chart flicker"
    assert sent["reply_to"] == "reporter@example.com"
    assert "Line chart flickers" in sent["body"]
    assert "0.49.0" in sent["body"]


def test_submit_feedback_without_email_config_still_saves():
    db = AsyncDB()
    fake_settings = Settings(
        feedback_to_email="",
        resend_api_key="",
        smtp_host="",
        rate_limit_feedback_per_day=10,
    )
    with (
        patch("app.routers.feedback.get_settings", return_value=fake_settings),
        patch("app.routers.feedback.email_configured", return_value=False),
        patch("app.core.rate_limit.get_settings", return_value=fake_settings),
    ):
        result = asyncio.run(
            submit_feedback(
                FeedbackBody(category="feedback", title="Nice app", message="Love the guide."),
                current_user=USER,
                db=db,
            )
        )

    assert result.emailed is False
    saved = asyncio.run(db["feedback_reports"].find_one({"user_id": USER.id}))
    assert saved is not None
    assert saved["title"] == "Nice app"


def test_submit_feedback_enforces_daily_rate_limit():
    db = AsyncDB()
    fake_settings = Settings(
        feedback_to_email="",
        rate_limit_feedback_per_day=1,
    )
    with (
        patch("app.routers.feedback.get_settings", return_value=fake_settings),
        patch("app.routers.feedback.email_configured", return_value=False),
        patch("app.core.rate_limit.get_settings", return_value=fake_settings),
    ):
        asyncio.run(
            submit_feedback(
                FeedbackBody(category="bug", title="First", message="First report"),
                current_user=USER,
                db=db,
            )
        )
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(
                submit_feedback(
                    FeedbackBody(category="bug", title="Second", message="Second report"),
                    current_user=USER,
                    db=db,
                )
            )
    assert exc_info.value.status_code == 429
