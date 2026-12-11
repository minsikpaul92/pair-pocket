"""The daily and hourly scan caps refuse the scan and leave a failed row in the save log."""

import asyncio
from unittest.mock import patch

import mongomock
import pytest
from fastapi import HTTPException

from app.config import Settings
from app.core.rate_limit import enforce_ai_upload_limits, get_ai_daily_usage


class AsyncCollection:
    def __init__(self, col):
        self._col = col

    async def insert_many(self, docs):
        return self._col.insert_many(docs)

    async def find_one(self, query):
        return self._col.find_one(query)

    async def find_one_and_update(self, *args, **kwargs):
        return self._col.find_one_and_update(*args, **kwargs)

    async def update_one(self, *args, **kwargs):
        return self._col.update_one(*args, **kwargs)


class AsyncDB:
    def __init__(self):
        self._db = mongomock.MongoClient()["test_ai_scan_limits"]

    def __getitem__(self, name):
        return AsyncCollection(self._db[name])

    def logs(self):
        return list(self._db["ocr_logs"].find())


def scan(db, settings, name="a.jpg"):
    with patch("app.core.rate_limit.get_settings", return_value=settings):
        asyncio.run(enforce_ai_upload_limits(db, "u1", file_names=[name]))


@pytest.mark.parametrize(
    "hour, day, code",
    [(1, 100, "hourLimit"), (100, 1, "dayLimit")],
)
def test_cap_refuses_and_logs_the_reason(hour, day, code):
    db = AsyncDB()
    settings = Settings(rate_limit_uploads_per_hour=hour, rate_limit_uploads_per_day=day)
    scan(db, settings)
    with pytest.raises(HTTPException) as exc:
        scan(db, settings, "b.jpg")
    assert exc.value.status_code == 429
    [log] = db.logs()
    assert (log["file_name"], log["status"], log["error_code"]) == ("b.jpg", "failed", code)


def test_daily_usage_counts_scans_and_ignores_refused_ones():
    db = AsyncDB()
    settings = Settings(rate_limit_uploads_per_hour=100, rate_limit_uploads_per_day=2)
    scan(db, settings)
    scan(db, settings)
    with pytest.raises(HTTPException):
        scan(db, settings)
    with patch("app.core.rate_limit.get_settings", return_value=settings):
        assert asyncio.run(get_ai_daily_usage(db, "u1")) == {"used": 2, "limit": 2}


def test_daily_window_rolls_over_at_eastern_midnight():
    from datetime import datetime

    from app.core.rate_limit import EASTERN, WINDOW_DAY, _window

    before = datetime(2026, 12, 10, 23, 59, tzinfo=EASTERN).timestamp()
    after = datetime(2026, 12, 11, 0, 1, tzinfo=EASTERN).timestamp()
    assert _window(before, WINDOW_DAY)[0] != _window(after, WINDOW_DAY)[0]
    assert _window(before, WINDOW_DAY)[1] == int(datetime(2026, 12, 11, tzinfo=EASTERN).timestamp())
