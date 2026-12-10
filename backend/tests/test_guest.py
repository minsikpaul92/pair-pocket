"""Guest (try-it-out) accounts: sample data, demo partner, sign-up, expiry, limits."""

import asyncio
from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest
from bson import ObjectId
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient
from starlette.middleware.sessions import SessionMiddleware

from app.database import get_database
from app.routers import ai, auth, email, feedback, internal, invitations, settings
from app.services import partnerships, sessions
from app.services.subscriptions import run_all_reminder_jobs

CRON = "cron-secret"


def run(coro):
    return asyncio.run(coro)


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setattr(auth.settings, "session_cookie_secure", False)
    monkeypatch.setattr(internal, "get_settings", lambda: SimpleNamespace(cron_secret=CRON))

    async def execute(_db, callback):
        return await callback(None)

    monkeypatch.setattr(partnerships, "_transaction", execute)

    db = AsyncMongoMockClient().guest_tests
    app = FastAPI()
    app.add_middleware(SessionMiddleware, secret_key="test")
    for module in (ai, auth, email, feedback, internal, invitations, settings):
        app.include_router(module.router)
    app.dependency_overrides[get_database] = lambda: db
    with TestClient(app) as client:
        yield SimpleNamespace(db=db, client=client)


def start_guest(env, locale="ko", ip="203.0.113.7") -> tuple[str, dict]:
    res = env.client.post(
        "/api/auth/guest", json={"locale": locale}, headers={"X-Forwarded-For": ip}
    )
    assert res.status_code == 200, res.text
    session = env.client.post("/api/auth/session", json={"code": res.json()["code"]})
    assert session.status_code == 200
    headers = {"Authorization": f"Bearer {session.json()['access_token']}"}
    me = env.client.get("/api/auth/me", headers=headers).json()
    return me["id"], headers


def count(env, collection, query) -> int:
    return run(env.db[collection].count_documents(query))


def test_guest_starts_alone_with_sample_data_for_seven_days(env):
    user_id, headers = start_guest(env)

    me = env.client.get("/api/auth/me", headers=headers).json()
    assert me["is_guest"] is True
    assert me["terms_accepted"] is True
    assert me["shared_group_id"] is None
    assert me["name"] == "김민준"
    user = run(env.db.users.find_one({"_id": ObjectId(user_id)}))
    left = user["guest_expires_at"] - datetime.utcnow()
    assert timedelta(days=6, hours=23) < left <= timedelta(days=7)
    settings_doc = run(env.db.user_settings.find_one({"owner_id": user_id}))
    assert settings_doc["onboarding_personal_completed"] is True

    accounts = run(env.db.accounts.find({"owner_id": user_id}).to_list(None))
    assert {a["account_type"] for a in accounts} == {"personal"}
    assert "TD 입출금" in {a["name"] for a in accounts}
    assert count(env, "transactions", {"owner_id": user_id}) > 0
    assert count(env, "holdings", {"owner_id": user_id}) == 6
    assert count(env, "users", {}) == 1


def test_demo_partner_adds_partner_and_shared_ledger(env):
    user_id, headers = start_guest(env)

    res = env.client.post("/api/invitations/demo-partner", headers=headers)
    assert res.status_code == 200, res.text
    assert res.json()["partner"]["name"] == "이서연"
    group_id = res.json()["shared_group_id"]
    partner_id = res.json()["partner"]["id"]
    partner = run(env.db.users.find_one({"_id": ObjectId(partner_id)}))
    assert partner["is_guest"] and partner["guest_of"] == user_id
    assert count(env, "accounts", {"shared_group_id": group_id, "account_type": "shared"}) == 2
    assert count(env, "transactions", {"owner_id": partner_id}) > 0
    # The guest's own sample month is not added twice.
    assert count(env, "holdings", {"owner_id": user_id}) == 6

    again = env.client.post("/api/invitations/demo-partner", headers=headers)
    assert again.status_code == 400


def test_signing_up_from_a_demo_starts_an_empty_account_at_onboarding(env):
    guest_id, _ = start_guest(env)
    profile = {
        "google_id": "google-123",
        "email": "real@gmail.com",
        "name": "Real Person",
        "picture": None,
        "google_tokens": {},
    }
    token = run(sessions.create_pending_signup(env.db, profile))
    res = env.client.post("/api/auth/signup", json={"token": token, "agree": True})
    assert res.status_code == 200
    user = run(env.db.users.find_one({"google_id": "google-123"}))
    user_id = str(user["_id"])
    assert user_id != guest_id and "is_guest" not in user
    settings_doc = run(env.db.user_settings.find_one({"owner_id": user_id}))
    assert settings_doc["onboarding_personal_completed"] is False
    for collection in ("accounts", "transactions", "subscriptions", "holdings"):
        assert count(env, collection, {"owner_id": user_id}) == 0


def test_demo_partner_is_for_guests_only(env):
    run(env.db.users.insert_one({"google_id": "g", "email": "a@b.com", "name": "A"}))
    user = run(env.db.users.find_one({"google_id": "g"}))
    code = run(sessions.create_login_code(env.db, str(user["_id"])))
    session = env.client.post("/api/auth/session", json={"code": code})
    headers = {"Authorization": f"Bearer {session.json()['access_token']}"}
    assert env.client.post("/api/invitations/demo-partner", headers=headers).status_code == 403


def test_expired_guests_are_deleted_with_everything_they_own(env):
    user_id, headers = start_guest(env)
    env.client.post("/api/invitations/demo-partner", headers=headers)
    keep_id, _ = start_guest(env, "en")
    run(
        env.db.users.update_many(
            {"_id": {"$ne": ObjectId(keep_id)}},
            {"$set": {"guest_expires_at": datetime.utcnow() - timedelta(minutes=1)}},
        )
    )

    assert env.client.post("/api/internal/cron/guest-cleanup").status_code == 422
    res = env.client.post(
        "/api/internal/cron/guest-cleanup", headers={"X-Cron-Secret": CRON}
    )
    assert res.json() == {"deleted": 2}

    kept = {keep_id}
    for name in run(env.db.list_collection_names()):
        if name == "rate_limits":
            continue
        for doc in run(env.db[name].find({}).to_list(None)):
            owners = {
                str(doc.get(field))
                for field in ("_id", "owner_id", "user_id", "recipient_id")
                if doc.get(field) is not None
            }
            assert owners & kept, (name, doc)


def test_guest_creation_is_rate_limited_per_ip(env, monkeypatch):
    monkeypatch.setattr(auth.settings, "rate_limit_guests_per_ip_per_hour", 2)
    for _ in range(2):
        start_guest(env, ip="198.51.100.1")
    blocked = env.client.post(
        "/api/auth/guest", json={"locale": "en"}, headers={"X-Forwarded-For": "198.51.100.1"}
    )
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "errors.tooManyRequests"
    start_guest(env, ip="198.51.100.2")
    assert count(env, "users", {}) == 3


def test_guest_creation_has_an_app_wide_daily_cap(env, monkeypatch):
    monkeypatch.setattr(auth.settings, "rate_limit_guests_per_day", 1)
    start_guest(env, ip="198.51.100.1")
    blocked = env.client.post(
        "/api/auth/guest", json={"locale": "en"}, headers={"X-Forwarded-For": "198.51.100.9"}
    )
    assert blocked.status_code == 429


@pytest.mark.parametrize(
    ("path", "kwargs"),
    [
        ("/api/invitations", {"json": {"invitee_email": "x@y.com", "shared_ledger_start_date": "2026-12-01"}}),
        ("/api/invitations/accept", {"json": {"token": "t"}}),
        ("/api/feedback", {"json": {"title": "t", "message": "m"}}),
        ("/api/email/test", {}),
        ("/api/ai/parse", {"files": {"files": ("r.jpg", b"x", "image/jpeg")}}),
        ("/api/ai/parse-items", {"files": {"file": ("r.jpg", b"x", "image/jpeg")}}),
        ("/api/ai/parse-stream", {"files": {"file": ("r.jpg", b"x", "image/jpeg")}}),
        ("/api/ai/onboarding-parse", {"files": {"files": ("r.jpg", b"x", "image/jpeg")}}),
        ("/api/ai/onboarding-parse-stream", {"files": {"files": ("r.jpg", b"x", "image/jpeg")}}),
        ("/api/settings/ai", {"json": {"api_key": "AIza-test"}}),
        ("/api/settings/ai/share", {"json": {"share": True}}),
    ],
)
def test_guests_cannot_send_mail_or_call_ai(env, path, kwargs):
    _, headers = start_guest(env)
    res = env.client.post(path, headers=headers, **kwargs)
    assert res.status_code == 403, res.text
    assert res.json()["detail"] == "errors.guestNotAllowed"


def test_onboarding_drops_a_guest_gemini_key(env):
    user_id, headers = start_guest(env)
    res = env.client.post(
        "/api/settings/onboarding/basics",
        headers=headers,
        json={"preferred_locales": ["ko"], "ledger_start_date": "2026-12-01", "api_key": "AIza-test"},
    )
    assert res.status_code == 200, res.text
    settings_doc = run(env.db.user_settings.find_one({"owner_id": user_id}))
    assert not settings_doc.get("gemini_api_key")


def test_reminder_emails_skip_guests(env, monkeypatch):
    start_guest(env)
    seen = []

    async def record(db, *, user_email, **_):
        seen.append(user_email)
        return 0

    from app.services import subscriptions

    monkeypatch.setattr(subscriptions, "send_promo_reminders", record)
    monkeypatch.setattr(subscriptions, "send_end_reminders", record)
    run(run_all_reminder_jobs(env.db))
    assert seen == []
