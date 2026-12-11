"""Tests for upload size/count caps and per-user MongoDB-backed rate limits."""

import asyncio
from datetime import datetime, timezone
import io
import time
from types import SimpleNamespace

from bson import ObjectId
from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient
import pytest

from app.config import Settings
from app.core.rate_limit import (
    COLLECTION as RATE_LIMIT_COLLECTION,
    enforce_rate_limit,
)
from app.core.security import get_current_user
from app.core.uploads import read_capped
from app.database import get_database
from app.models.user import UserOut
from app.routers import ai as ai_router, bank_import, invitations


def run(coro):
    return asyncio.run(coro)


def _make_user(label: str) -> UserOut:
    return UserOut(
        id=str(ObjectId()),
        google_id=f"google-{label}",
        email=f"{label}@example.com",
        name=label.title(),
        shared_group_id=None,
    )


@pytest.fixture
def env(monkeypatch):
    db = AsyncMongoMockClient().upload_caps_tests
    run(db[RATE_LIMIT_COLLECTION].create_index("key", unique=True))
    run(db[RATE_LIMIT_COLLECTION].create_index("expires_at", expireAfterSeconds=0))

    users = {"alice": _make_user("alice"), "bob": _make_user("bob")}
    for user in users.values():
        run(
            db.users.insert_one(
                {
                    "_id": ObjectId(user.id),
                    "google_id": user.google_id,
                    "email": user.email,
                    "name": user.name,
                    "shared_group_id": None,
                }
            )
        )

    account_id = run(
        db.accounts.insert_one(
            {
                "owner_id": users["alice"].id,
                "account_type": "personal",
                "currency": "CAD",
                "kind": "checking",
                "name": "Checking",
            }
        )
    ).inserted_id

    # Stub AI services so endpoint tests never call the AI or hit the network.
    async def fake_parse_batches(db_, user_id, prepared, **kwargs):
        return [
            {"file_name": name, "result": {"merchant": "Shop", "amount": 10.0}}
            for _, _, name in prepared
        ]

    async def fake_parse_items(db_, user_id, content, content_type, filename):
        return [{"name": "Coffee", "quantity": 1, "unit_price": 5.0, "total_price": 5.0}]

    async def fake_parse_stream(db_, user_id, content, content_type, filename, **kwargs):
        yield {"event": "success", "result": {"merchant": "Shop", "amount": 10.0}}

    async def fake_onboarding(db_, user_id, step, prepared):
        return {"items": [], "image_count": len(prepared)}

    async def fake_onboarding_stream(db_, user_id, step, prepared):
        yield {"event": "result", "result": {"items": [], "image_count": len(prepared)}}

    monkeypatch.setattr(ai_router, "parse_files_in_batches", fake_parse_batches)
    monkeypatch.setattr(ai_router, "parse_receipt_items", fake_parse_items)
    monkeypatch.setattr(ai_router, "parse_receipt_or_statement_stream", fake_parse_stream)
    monkeypatch.setattr(ai_router, "parse_onboarding_screenshots", fake_onboarding)
    monkeypatch.setattr(
        ai_router, "parse_onboarding_screenshots_stream", fake_onboarding_stream
    )
    monkeypatch.setattr(invitations, "email_configured", lambda: False)

    active_user = {"current": users["alice"]}
    app = FastAPI()
    app.include_router(ai_router.router)
    app.include_router(bank_import.router)
    app.include_router(invitations.router)
    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: active_user["current"]

    with TestClient(app) as client:

        def as_user(name: str):
            active_user["current"] = users[name]
            return client

        yield SimpleNamespace(
            db=db,
            users=users,
            account_id=str(account_id),
            as_user=as_user,
        )


# --- Default configuration values ------------------------------------------


def test_default_upload_caps_and_rate_limits():
    defaults = Settings(_env_file=None)
    assert defaults.ai_upload_max_bytes == 10 * 1024 * 1024
    assert defaults.ai_parse_max_files == 15
    assert defaults.bank_import_max_bytes == 1_000_000
    assert defaults.rate_limit_ai_per_minute == 30
    assert defaults.rate_limit_uploads_per_hour == 30
    assert defaults.rate_limit_invites_per_day == 10


# --- read_capped unit tests ------------------------------------------------


def test_read_capped_allows_exact_limit_and_rejects_oversize():
    exact = UploadFile(filename="ok.bin", file=io.BytesIO(b"a" * 128))
    assert run(read_capped(exact, 128)) == b"a" * 128

    oversize = UploadFile(filename="big.bin", file=io.BytesIO(b"a" * 129))
    with pytest.raises(HTTPException) as exc:
        run(read_capped(oversize, 128))
    assert exc.value.status_code == 413
    assert exc.value.detail == "errors.fileTooLarge"


def test_read_capped_handles_multichunk_payloads():
    payload = b"x" * (100 * 1024)
    ok = UploadFile(filename="chunked.bin", file=io.BytesIO(payload))
    assert len(run(read_capped(ok, 100 * 1024))) == 100 * 1024

    too_big = UploadFile(filename="chunked-big.bin", file=io.BytesIO(payload + b"y"))
    with pytest.raises(HTTPException) as exc:
        run(read_capped(too_big, 100 * 1024))
    assert exc.value.status_code == 413


# --- Upload size caps (413) across AI and bank import routes ---------------


@pytest.mark.parametrize(
    "path,field_name",
    [
        ("/api/ai/parse", "files"),
        ("/api/ai/parse-items", "file"),
        ("/api/ai/parse-stream", "file"),
        ("/api/ai/onboarding-parse?step=assets", "files"),
        ("/api/ai/onboarding-parse-stream?step=assets", "files"),
    ],
)
def test_ai_routes_reject_oversize_files_with_413(env, monkeypatch, path, field_name):
    monkeypatch.setenv("AI_UPLOAD_MAX_BYTES", "64")
    client = env.as_user("alice")

    oversize = client.post(
        path,
        files=[(field_name, ("receipt.jpg", b"0" * 65, "image/jpeg"))],
    )
    assert oversize.status_code == 413, oversize.text
    assert oversize.json()["detail"] == "errors.fileTooLarge"

    within_limit = client.post(
        path,
        files=[(field_name, ("receipt.jpg", b"0" * 64, "image/jpeg"))],
    )
    assert within_limit.status_code == 200, within_limit.text


def test_bank_import_preview_rejects_oversize_csv_with_413(env, monkeypatch):
    monkeypatch.setenv("BANK_IMPORT_MAX_BYTES", "128")
    client = env.as_user("alice")

    oversize = client.post(
        "/api/import/bank/preview",
        data={"account_id": env.account_id},
        files={"file": ("statement.csv", b"2026-10-01,SHOP,5.00,,10.00\n" * 10, "text/csv")},
    )
    assert oversize.status_code == 413, oversize.text
    assert oversize.json()["detail"] == "errors.fileTooLarge"


# --- File count caps on multi-file AI routes -------------------------------


def test_multi_file_scan_rejects_too_many_files(env, monkeypatch):
    monkeypatch.setenv("AI_PARSE_MAX_FILES", "2")
    path = "/api/ai/parse"
    client = env.as_user("alice")

    three_files = [
        ("files", (f"img{i}.jpg", b"img", "image/jpeg")) for i in range(3)
    ]
    res = client.post(path, files=three_files)
    assert res.status_code == 400, res.text
    assert res.json()["detail"] == "errors.tooManyFiles"

    two_files = [
        ("files", (f"img{i}.jpg", b"img", "image/jpeg")) for i in range(2)
    ]
    ok = client.post(path, files=two_files)
    assert ok.status_code == 200, ok.text


@pytest.mark.parametrize("path", ["/api/ai/onboarding-parse", "/api/ai/onboarding-parse-stream"])
def test_setup_screenshots_have_no_photo_or_hourly_cap(env, monkeypatch, path):
    monkeypatch.setenv("RATE_LIMIT_UPLOADS_PER_HOUR", "1")
    client = env.as_user("alice")
    many = [("files", (f"img{i}.jpg", b"img", "image/jpeg")) for i in range(40)]
    for _ in range(2):
        res = client.post(f"{path}?step=assets", files=many)
        assert res.status_code == 200, res.text


# --- Per-user rate limits (429 + Retry-After) ------------------------------


def test_ai_per_minute_rate_limit_and_user_isolation(env, monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_AI_PER_MINUTE", "2")
    monkeypatch.setenv("RATE_LIMIT_UPLOADS_PER_HOUR", "100")

    alice = env.as_user("alice")
    f = ("file", ("r.jpg", b"img", "image/jpeg"))
    assert alice.post("/api/ai/parse-items", files=[f]).status_code == 200
    assert alice.post("/api/ai/parse-stream", files=[f]).status_code == 200

    blocked = alice.post("/api/ai/parse-items", files=[f])
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "errors.tooManyRequests"
    retry_after = int(blocked.headers["Retry-After"])
    assert 1 <= retry_after <= 60

    # Bob has his own independent counter.
    bob = env.as_user("bob")
    assert bob.post("/api/ai/parse-items", files=[f]).status_code == 200


def test_uploads_per_hour_limit_shared_across_bank_and_ai_with_batch_rollback(
    env, monkeypatch
):
    monkeypatch.setenv("RATE_LIMIT_AI_PER_MINUTE", "50")
    monkeypatch.setenv("RATE_LIMIT_UPLOADS_PER_HOUR", "3")

    alice = env.as_user("alice")
    csv_bytes = b"2026-10-01,SHOP,5.00,,10.00\n"
    res1 = alice.post(
        "/api/import/bank/preview",
        data={"account_id": env.account_id},
        files={"file": ("s.csv", csv_bytes, "text/csv")},
    )
    assert res1.status_code == 200, res1.text

    # Remaining hourly upload budget is 2; a 3-file batch must be rejected
    # WITHOUT consuming quota so a 2-file retry still succeeds.
    three_files = [("files", (f"r{i}.jpg", b"img", "image/jpeg")) for i in range(3)]
    too_big_batch = alice.post("/api/ai/parse", files=three_files)
    assert too_big_batch.status_code == 429
    assert too_big_batch.json()["detail"] == "errors.tooManyRequests"
    assert int(too_big_batch.headers["Retry-After"]) >= 1

    two_files = [("files", (f"r{i}.jpg", b"img", "image/jpeg")) for i in range(2)]
    assert alice.post("/api/ai/parse", files=two_files).status_code == 200

    # Now all 3 hourly uploads are used; next bank upload is rejected.
    blocked_bank = alice.post(
        "/api/import/bank/preview",
        data={"account_id": env.account_id},
        files={"file": ("s.csv", csv_bytes, "text/csv")},
    )
    assert blocked_bank.status_code == 429
    assert blocked_bank.json()["detail"] == "errors.tooManyRequests"
    assert int(blocked_bank.headers["Retry-After"]) >= 1


def test_invitations_daily_rate_limit_preserves_pending_invite(env, monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_INVITES_PER_DAY", "2")
    sent_emails: list[str] = []
    monkeypatch.setattr(invitations, "email_configured", lambda: True)
    monkeypatch.setattr(
        invitations,
        "send_email",
        lambda *, to, subject, body: sent_emails.append(to) or True,
    )

    alice = env.as_user("alice")
    body = {
        "invitee_email": "partner@example.com",
        "shared_ledger_start_date": "2026-10-01",
    }
    first = alice.post("/api/invitations", json=body)
    assert first.status_code == 201, first.text
    second = alice.post("/api/invitations", json=body)
    assert second.status_code == 201, second.text
    second_id = second.json()["id"]

    third = alice.post("/api/invitations", json=body)
    assert third.status_code == 429
    assert third.json()["detail"] == "errors.tooManyRequests"
    assert int(third.headers["Retry-After"]) >= 1

    # No third email was sent, and the second invite is still pending (not revoked).
    assert len(sent_emails) == 2
    pending = run(
        env.db.invitations.find_one({"_id": ObjectId(second_id)})
    )
    assert pending["status"] == "pending"


def test_rate_limit_window_rollover_and_ttl_expiry():
    db = AsyncMongoMockClient().rollover_tests
    run(db[RATE_LIMIT_COLLECTION].create_index("key", unique=True))
    run(db[RATE_LIMIT_COLLECTION].create_index("expires_at", expireAfterSeconds=0))

    base = time.time()
    run(
        enforce_rate_limit(
            db,
            user_id="u1",
            bucket="ai_per_minute",
            limit=1,
            window_seconds=60,
            now=base,
        )
    )
    with pytest.raises(HTTPException) as exc:
        run(
            enforce_rate_limit(
                db,
                user_id="u1",
                bucket="ai_per_minute",
                limit=1,
                window_seconds=60,
                now=base + 1,
            )
        )
    assert exc.value.status_code == 429
    assert exc.value.detail == "errors.tooManyRequests"
    assert int(exc.value.headers["Retry-After"]) >= 1

    # Advancing into the next 60s window allows requests again.
    run(
        enforce_rate_limit(
            db,
            user_id="u1",
            bucket="ai_per_minute",
            limit=1,
            window_seconds=60,
            now=base + 61,
        )
    )
    docs = run(db[RATE_LIMIT_COLLECTION].find({"user_id": "u1"}).to_list(length=None))
    assert len(docs) == 2
    now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
    assert all(doc["expires_at"] > now_naive for doc in docs)
