"""Tests for GET /api/me/export and DELETE /api/me."""

from __future__ import annotations

import asyncio
import csv
import io
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from bson import ObjectId
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

from app.database import get_database
from app.routers import auth, invitations, me
from app.services import partnerships, sessions
from app.services.sessions import LOGIN_CODES, PENDING_SIGNUPS, SESSIONS


def run(coro):
    return asyncio.run(coro)


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setattr(auth.settings, "session_cookie_secure", False)
    monkeypatch.setattr(auth.settings, "cors_origins", "https://app.example")

    async def direct_transaction(_db, callback):
        return await callback(None)

    monkeypatch.setattr(partnerships, "_transaction", direct_transaction)

    db = AsyncMongoMockClient().me_endpoint_tests
    for collection, key in (
        (SESSIONS, "token_hash"),
        (LOGIN_CODES, "code_hash"),
        (PENDING_SIGNUPS, "token_hash"),
    ):
        run(db[collection].create_index(key, unique=True))

    app = FastAPI()
    app.include_router(auth.router)
    app.include_router(invitations.router)
    app.include_router(me.router)
    app.dependency_overrides[get_database] = lambda: db

    def create_user(
        name: str,
        *,
        shared_group_id: str | None = None,
        google_tokens: dict | None = None,
    ) -> str:
        uid = ObjectId()
        run(
            db.users.insert_one(
                {
                    "_id": uid,
                    "google_id": f"google-{name}-{uid}",
                    "email": f"{name}@example.com",
                    "name": name.title(),
                    "picture": f"https://example.com/{name}.png",
                    "google_tokens": google_tokens or {"access_token": "secret-oauth"},
                    "shared_group_id": shared_group_id,
                    "terms_version": "2026-11-12",
                    "terms_agreed_at": datetime(2026, 11, 12, tzinfo=timezone.utc),
                }
            )
        )
        return str(uid)

    with TestClient(app) as client:

        def sign_in(user_id: str) -> tuple[str, str]:
            code = run(sessions.create_login_code(db, user_id))
            res = client.post("/api/auth/session", json={"code": code})
            assert res.status_code == 200, res.text
            token = res.json()["access_token"]
            cookie = client.cookies.get(auth.REFRESH_COOKIE)
            assert cookie
            return token, cookie

        yield SimpleNamespace(
            db=db,
            client=client,
            create_user=create_user,
            sign_in=sign_in,
        )


def _headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _seed_user_data(
    db,
    user_id: str,
    *,
    email: str,
    prefix: str,
    shared_group_id: str | None = None,
) -> dict[str, str]:
    """Insert representative personal (and optional shared) docs for a user."""
    now = datetime(2026, 12, 1, 12, 0, 0)
    personal_acct = ObjectId()
    run(
        db.user_settings.insert_one(
            {
                "owner_id": user_id,
                "merchants": [f"{prefix}-cafe"],
                "institutions": [f"{prefix}-bank"],
                "gemini_api_key": f"enc:secret-{prefix}",
                "preferred_locale": "en",
            }
        )
    )
    run(
        db.accounts.insert_one(
            {
                "_id": personal_acct,
                "owner_id": user_id,
                "account_type": "personal",
                "shared_group_id": None,
                "name": f"{prefix}-checking",
                "kind": "checking",
                "currency": "CAD",
            }
        )
    )
    run(
        db.account_defaults.insert_one(
            {
                "scope_key": f"personal:{user_id}",
                "account_type": "personal",
                "owner_id": user_id,
                "shared_group_id": None,
                "currency": "CAD",
                "role": "bank",
                "account_id": str(personal_acct),
                "updated_by": user_id,
                "updated_at": now,
            }
        )
    )
    run(
        db.transactions.insert_one(
            {
                "owner_id": user_id,
                "account_type": "personal",
                "shared_group_id": None,
                "type": "expense",
                "amount": 25.5,
                "currency": "CAD",
                "date": now,
                "merchant": f"{prefix}-coffee",
                "category": "식비",
                "sub_category": "카페",
                "account_id": str(personal_acct),
                "note": f"{prefix}-note",
            }
        )
    )
    sub_id = ObjectId()
    run(
        db.subscriptions.insert_one(
            {
                "_id": sub_id,
                "owner_id": user_id,
                "account_type": "personal",
                "shared_group_id": None,
                "name": f"{prefix}-sub",
                "amount": 15.0,
                "currency": "CAD",
            }
        )
    )
    run(
        db.subscription_occurrences.insert_one(
            {
                "owner_id": user_id,
                "account_type": "personal",
                "shared_group_id": None,
                "subscription_id": str(sub_id),
                "scheduled_date": now,
            }
        )
    )
    run(
        db.holdings.insert_one(
            {
                "owner_id": user_id,
                "account_type": "personal",
                "shared_group_id": None,
                "account_id": str(personal_acct),
                "ticker": "XEQT.TO",
                "shares": 10,
            }
        )
    )
    run(
        db.import_pending.insert_one(
            {
                "owner_id": user_id,
                "created_by": user_id,
                "account_type": "personal",
                "shared_group_id": None,
                "account_id": str(personal_acct),
                "source_name": f"{prefix}.csv",
                "state": {"merchant": f"{prefix}-pending"},
                "created_at": now,
            }
        )
    )
    run(
        db.notifications.insert_one(
            {
                "recipient_id": user_id,
                "transaction_id": str(ObjectId()),
                "shared_group_id": shared_group_id or "none",
                "actor_id": user_id,
                "actor_name": prefix,
                "merchant": f"{prefix}-notif",
                "is_read": True,
                "created_at": now,
            }
        )
    )
    run(
        db.ocr_logs.insert_one(
            {
                "owner_id": user_id,
                "file_name": f"{prefix}-receipt.jpg",
                "status": "success",
                "timestamp": now,
            }
        )
    )
    run(
        db.audit_logs.insert_one(
            {
                "owner_id": user_id,
                "action": "test_action",
                "entity": "user_data",
                "detail": {"prefix": prefix},
                "timestamp": now,
            }
        )
    )
    run(
        db.invitations.insert_one(
            {
                "inviter_id": user_id,
                "invitee_email": f"friend-of-{prefix}@example.com",
                "token": f"secret-token-{prefix}",
                "status": "revoked",
                "created_at": now,
                "expires_at": now + timedelta(days=7),
            }
        )
    )
    run(
        db[PENDING_SIGNUPS].insert_one(
            {
                "token_hash": f"pending-{prefix}",
                "profile": {"google_id": f"g-{prefix}", "email": email},
                "created_at": now,
                "expires_at": now + timedelta(minutes=15),
            }
        )
    )
    ids = {"personal_account_id": str(personal_acct)}

    if shared_group_id:
        shared_acct = ObjectId()
        run(
            db.accounts.insert_one(
                {
                    "_id": shared_acct,
                    "owner_id": user_id,
                    "account_type": "shared",
                    "shared_group_id": shared_group_id,
                    "name": f"{prefix}-shared-checking",
                    "kind": "checking",
                    "currency": "CAD",
                }
            )
        )
        run(
            db.transactions.insert_one(
                {
                    "owner_id": user_id,
                    "account_type": "shared",
                    "shared_group_id": shared_group_id,
                    "type": "expense",
                    "amount": 80.0,
                    "currency": "CAD",
                    "date": now,
                    "merchant": f"{prefix}-shared-grocery",
                    "category": "식비",
                    "sub_category": "장보기",
                    "account_id": str(shared_acct),
                    "note": "shared",
                }
            )
        )
        shared_sub = ObjectId()
        run(
            db.subscriptions.insert_one(
                {
                    "_id": shared_sub,
                    "owner_id": user_id,
                    "account_type": "shared",
                    "shared_group_id": shared_group_id,
                    "name": f"{prefix}-shared-sub",
                    "amount": 30.0,
                    "currency": "CAD",
                }
            )
        )
        run(
            db.subscription_occurrences.insert_one(
                {
                    "owner_id": user_id,
                    "account_type": "shared",
                    "shared_group_id": shared_group_id,
                    "subscription_id": str(shared_sub),
                    "scheduled_date": now,
                }
            )
        )
        run(
            db.holdings.insert_one(
                {
                    "owner_id": user_id,
                    "account_type": "shared",
                    "shared_group_id": shared_group_id,
                    "account_id": str(shared_acct),
                    "ticker": "VFV.TO",
                    "shares": 5,
                }
            )
        )
        run(
            db.import_pending.insert_one(
                {
                    "owner_id": user_id,
                    "created_by": user_id,
                    "account_type": "shared",
                    "shared_group_id": shared_group_id,
                    "account_id": str(shared_acct),
                    "source_name": f"{prefix}-shared.csv",
                    "state": {"merchant": f"{prefix}-shared-pending"},
                    "created_at": now,
                }
            )
        )
        ids["shared_account_id"] = str(shared_acct)

    return ids


def test_export_json_contains_only_callers_data_and_strips_secrets(env):
    group_id = "active-group"
    archived_group_id = "archived-group"
    alice = env.create_user("alice", shared_group_id=group_id)
    bob = env.create_user("bob", shared_group_id=group_id)
    carol = env.create_user("carol")

    run(
        env.db.shared_groups.insert_one(
            {
                "_id": group_id,
                "members": [alice, bob],
                "status": "active",
                "created_at": datetime(2026, 10, 1),
                "shared_ledger_start_date": "2026-10-01",
            }
        )
    )
    _seed_user_data(
        env.db, alice, email="alice@example.com", prefix="alice", shared_group_id=group_id
    )
    _seed_user_data(
        env.db, bob, email="bob@example.com", prefix="bob", shared_group_id=group_id
    )
    _seed_user_data(env.db, carol, email="carol@example.com", prefix="carol")
    # Archived shared record from a past partnership must not appear in export.
    run(
        env.db.transactions.insert_one(
            {
                "owner_id": alice,
                "account_type": "shared",
                "shared_group_id": archived_group_id,
                "type": "expense",
                "amount": 999.0,
                "currency": "CAD",
                "date": datetime(2025, 1, 1),
                "merchant": "archived-merchant",
            }
        )
    )

    token, _ = env.sign_in(alice)
    res = env.client.get("/api/me/export", headers=_headers(token))
    assert res.status_code == 200, res.text
    assert "attachment;" in res.headers["content-disposition"]
    assert ".json" in res.headers["content-disposition"]
    assert res.headers["cache-control"] == "no-store"

    data = res.json()
    assert data["version"] == 1
    assert data["profile"]["email"] == "alice@example.com"
    assert "google_tokens" not in data["profile"]
    assert data["settings"]["merchants"] == ["alice-cafe"]
    assert "gemini_api_key" not in data["settings"]
    assert data["settings"]["has_gemini_key"] is True
    assert data["shared_group"]["id"] == group_id

    # Caller owns 1 personal + 1 active shared doc per ledger collection; never Bob's, Carol's, or archived.
    assert sorted(a["name"] for a in data["accounts"]) == [
        "alice-checking",
        "alice-shared-checking",
    ]
    assert sorted(t["merchant"] for t in data["transactions"]) == [
        "alice-coffee",
        "alice-shared-grocery",
    ]
    assert sorted(s["name"] for s in data["subscriptions"]) == [
        "alice-shared-sub",
        "alice-sub",
    ]
    assert len(data["subscription_occurrences"]) == 2
    assert sorted(h["ticker"] for h in data["holdings"]) == ["VFV.TO", "XEQT.TO"]
    assert sorted(p["source_name"] for p in data["import_pending"]) == [
        "alice-shared.csv",
        "alice.csv",
    ]
    assert len(data["account_defaults"]) == 1
    assert data["account_defaults"][0]["scope_key"] == f"personal:{alice}"
    assert [n["merchant"] for n in data["notifications"]] == ["alice-notif"]
    assert len(data["invitations"]) == 1
    assert "token" not in data["invitations"][0]
    assert [o["file_name"] for o in data["ocr_logs"]] == ["alice-receipt.jpg"]
    assert len(data["audit_logs"]) == 1

    # Stable reference IDs are preserved across collections for future JSON restore.
    exported_account_ids = {a["id"] for a in data["accounts"]}
    exported_sub_ids = {s["id"] for s in data["subscriptions"]}
    assert all(t["account_id"] in exported_account_ids for t in data["transactions"])
    assert all(d["account_id"] in exported_account_ids for d in data["account_defaults"])
    assert all(h["account_id"] in exported_account_ids for h in data["holdings"])
    assert all(o["subscription_id"] in exported_sub_ids for o in data["subscription_occurrences"])

    # Double-check no partner/other user strings leaked anywhere in the payload.
    serialized = res.text
    assert "bob-checking" not in serialized
    assert "bob-coffee" not in serialized
    assert "bob-shared-grocery" not in serialized
    assert "carol-coffee" not in serialized
    assert "archived-merchant" not in serialized
    assert "secret-oauth" not in serialized
    assert "enc:secret-alice" not in serialized
    assert "secret-token-alice" not in serialized


def test_export_csv_returns_only_callers_transactions_with_account_names(env):
    group_id = "csv-group"
    alice = env.create_user("alice", shared_group_id=group_id)
    bob = env.create_user("bob", shared_group_id=group_id)
    alice_ids = _seed_user_data(
        env.db, alice, email="alice@example.com", prefix="alice", shared_group_id=group_id
    )
    bob_ids = _seed_user_data(
        env.db, bob, email="bob@example.com", prefix="bob", shared_group_id=group_id
    )
    # Alice records a shared transaction on a shared account created by Bob.
    run(
        env.db.transactions.insert_one(
            {
                "owner_id": alice,
                "account_type": "shared",
                "shared_group_id": group_id,
                "type": "expense",
                "amount": 42.25,
                "currency": "CAD",
                "date": datetime(2026, 12, 2),
                "merchant": "No Frills, Inc.",
                "category": "식비",
                "sub_category": "장보기",
                "account_id": bob_ids["shared_account_id"],
                "note": "milk & eggs",
            }
        )
    )

    token, _ = env.sign_in(alice)
    res = env.client.get("/api/me/export?format=csv", headers=_headers(token))
    assert res.status_code == 200, res.text
    assert res.headers["content-type"].startswith("text/csv")
    assert ".csv" in res.headers["content-disposition"]
    assert res.text.startswith("\ufeff")

    rows = list(csv.DictReader(io.StringIO(res.text.lstrip("\ufeff"))))
    assert len(rows) == 3
    merchants = {r["Merchant"] for r in rows}
    assert merchants == {"alice-coffee", "alice-shared-grocery", "No Frills, Inc."}

    by_merchant = {r["Merchant"]: r for r in rows}
    assert by_merchant["alice-coffee"]["Account"] == "alice-checking"
    assert by_merchant["No Frills, Inc."]["Account"] == "bob-shared-checking"
    assert by_merchant["No Frills, Inc."]["Ledger"] == "shared"
    assert by_merchant["No Frills, Inc."]["Amount"] == "42.25"
    assert alice_ids["personal_account_id"]  # sanity


def test_delete_solo_user_erases_all_personal_data_and_leaves_others_untouched(env):
    alice = env.create_user("alice")
    carol = env.create_user("carol")
    _seed_user_data(env.db, alice, email="alice@example.com", prefix="alice")
    _seed_user_data(env.db, carol, email="carol@example.com", prefix="carol")

    alice_token, _ = env.sign_in(alice)
    carol_token, _ = env.sign_in(carol)

    res = env.client.delete("/api/me", headers=_headers(alice_token))
    assert res.status_code == 204, res.text

    # Every collection for Alice is empty.
    assert run(env.db.users.find_one({"_id": ObjectId(alice)})) is None
    for col in (
        "user_settings",
        "accounts",
        "transactions",
        "subscriptions",
        "subscription_occurrences",
        "holdings",
        "import_pending",
        "ocr_logs",
        "audit_logs",
    ):
        assert run(env.db[col].count_documents({"owner_id": alice})) == 0, col
    assert run(env.db.account_defaults.count_documents({"scope_key": f"personal:{alice}"})) == 0
    assert run(env.db.notifications.count_documents({"recipient_id": alice})) == 0
    assert run(env.db.invitations.count_documents({"inviter_id": alice})) == 0
    assert run(env.db[SESSIONS].count_documents({"user_id": alice})) == 0
    assert run(env.db[LOGIN_CODES].count_documents({"user_id": alice})) == 0
    assert run(env.db[PENDING_SIGNUPS].count_documents({"profile.email": "alice@example.com"})) == 0

    # Carol is completely untouched and still signed in.
    assert run(env.db.users.find_one({"_id": ObjectId(carol)})) is not None
    assert run(env.db.transactions.count_documents({"owner_id": carol})) == 1
    assert run(env.db.accounts.count_documents({"owner_id": carol})) == 1
    assert run(env.db.user_settings.count_documents({"owner_id": carol})) == 1
    assert run(env.db[SESSIONS].count_documents({"user_id": carol})) == 1
    assert env.client.get("/api/auth/me", headers=_headers(carol_token)).status_code == 200


def test_delete_linked_user_unlinks_and_preserves_shared_ledger_for_partner(env):
    group_id = "couple-group"
    alice = env.create_user("alice", shared_group_id=group_id)
    bob = env.create_user("bob", shared_group_id=group_id)
    run(
        env.db.shared_groups.insert_one(
            {
                "_id": group_id,
                "members": [alice, bob],
                "status": "active",
                "created_at": datetime(2026, 10, 1),
            }
        )
    )
    alice_ids = _seed_user_data(
        env.db, alice, email="alice@example.com", prefix="alice", shared_group_id=group_id
    )
    _seed_user_data(
        env.db, bob, email="bob@example.com", prefix="bob", shared_group_id=group_id
    )
    # Shared default updated by Alice, and a partner notification where Alice was actor.
    run(
        env.db.account_defaults.insert_one(
            {
                "scope_key": f"shared:{group_id}",
                "account_type": "shared",
                "shared_group_id": group_id,
                "owner_id": None,
                "currency": "CAD",
                "role": "bank",
                "account_id": alice_ids["shared_account_id"],
                "updated_by": alice,
                "updated_at": datetime(2026, 12, 1),
            }
        )
    )
    bob_notif_id = run(
        env.db.notifications.insert_one(
            {
                "recipient_id": bob,
                "transaction_id": str(ObjectId()),
                "shared_group_id": group_id,
                "actor_id": alice,
                "actor_name": "Alice",
                "merchant": "alice-shared-grocery",
                "is_read": False,
                "created_at": datetime(2026, 12, 1),
            }
        )
    ).inserted_id

    alice_token, _ = env.sign_in(alice)
    bob_token, _ = env.sign_in(bob)

    res = env.client.delete("/api/me", headers=_headers(alice_token))
    assert res.status_code == 204, res.text

    # Partnership is archived via the unlink flow; Bob is unlinked cleanly.
    group = run(env.db.shared_groups.find_one({"_id": group_id}))
    assert group is not None
    assert group["status"] == "archived"
    assert group["archived_at"] is not None
    bob_doc = run(env.db.users.find_one({"_id": ObjectId(bob)}))
    assert bob_doc is not None
    assert bob_doc["shared_group_id"] is None

    # Shared ledger records from BOTH Alice and Bob stay intact with their group id!
    for col in (
        "accounts",
        "transactions",
        "subscriptions",
        "subscription_occurrences",
        "holdings",
        "import_pending",
    ):
        assert (
            run(
                env.db[col].count_documents(
                    {"account_type": "shared", "shared_group_id": group_id}
                )
            )
            == 2
        ), col

    # Shared default stays intact, with Alice's updated_by anonymized.
    shared_default = run(
        env.db.account_defaults.find_one({"scope_key": f"shared:{group_id}"})
    )
    assert shared_default is not None
    assert shared_default["updated_by"] is None

    # Bob's notification stays, with Alice's personal name anonymized.
    bob_notif = run(env.db.notifications.find_one({"_id": bob_notif_id}))
    assert bob_notif is not None
    assert bob_notif["actor_name"] == ""

    # Alice's personal data and user document are completely removed.
    assert run(env.db.users.find_one({"_id": ObjectId(alice)})) is None
    for col in (
        "accounts",
        "transactions",
        "subscriptions",
        "subscription_occurrences",
        "holdings",
        "import_pending",
    ):
        assert (
            run(
                env.db[col].count_documents(
                    {"owner_id": alice, "account_type": {"$ne": "shared"}}
                )
            )
            == 0
        ), col
    assert run(env.db.user_settings.count_documents({"owner_id": alice})) == 0
    assert run(env.db.account_defaults.count_documents({"scope_key": f"personal:{alice}"})) == 0
    assert run(env.db.notifications.count_documents({"recipient_id": alice})) == 0
    assert run(env.db[SESSIONS].count_documents({"user_id": alice})) == 0

    # Bob's personal data and session are completely untouched.
    assert run(env.db.transactions.count_documents({"owner_id": bob, "account_type": "personal"})) == 1
    assert run(env.db.accounts.count_documents({"owner_id": bob, "account_type": "personal"})) == 1
    assert run(env.db.user_settings.count_documents({"owner_id": bob})) == 1
    assert env.client.get("/api/auth/me", headers=_headers(bob_token)).status_code == 200

    # When Bob later deletes his account too, the now-orphaned shared group is cleaned up.
    res_bob = env.client.delete("/api/me", headers=_headers(bob_token))
    assert res_bob.status_code == 204, res_bob.text
    assert run(env.db.shared_groups.find_one({"_id": group_id})) is None
    for col in (
        "accounts",
        "transactions",
        "subscriptions",
        "subscription_occurrences",
        "holdings",
        "import_pending",
    ):
        assert run(env.db[col].count_documents({"shared_group_id": group_id})) == 0, col
    assert run(env.db.account_defaults.count_documents({"scope_key": f"shared:{group_id}"})) == 0


def test_delete_cleans_up_pending_invitations(env):
    alice = env.create_user("alice")
    dave = env.create_user("dave")
    erin = env.create_user("erin")
    now = datetime.utcnow()

    run(
        env.db.invitations.insert_many(
            [
                {
                    "inviter_id": alice,
                    "invitee_email": "dave@example.com",
                    "token": "outgoing-from-alice",
                    "status": "pending",
                    "created_at": now,
                    "expires_at": now + timedelta(days=7),
                },
                {
                    "inviter_id": erin,
                    "invitee_email": "alice@example.com",
                    "token": "incoming-to-alice",
                    "status": "pending",
                    "created_at": now,
                    "expires_at": now + timedelta(days=7),
                },
                {
                    "inviter_id": erin,
                    "invitee_email": "other@example.com",
                    "token": "unrelated-invite",
                    "status": "pending",
                    "created_at": now,
                    "expires_at": now + timedelta(days=7),
                },
            ]
        )
    )

    alice_token, _ = env.sign_in(alice)
    dave_token, _ = env.sign_in(dave)

    assert env.client.delete("/api/me", headers=_headers(alice_token)).status_code == 204

    remaining_tokens = [
        doc["token"] for doc in run(env.db.invitations.find({}).to_list(None))
    ]
    assert remaining_tokens == ["unrelated-invite"]

    # Dave can no longer accept Alice's deleted invite.
    accept = env.client.post(
        "/api/invitations/accept",
        headers=_headers(dave_token),
        json={"token": "outgoing-from-alice"},
    )
    assert accept.status_code == 404


def test_second_request_and_refresh_return_401_after_delete(env):
    alice = env.create_user("alice")
    token, refresh_cookie = env.sign_in(alice)

    first = env.client.delete("/api/me", headers=_headers(token))
    assert first.status_code == 204

    assert env.client.delete("/api/me", headers=_headers(token)).status_code == 401
    assert env.client.get("/api/me/export", headers=_headers(token)).status_code == 401
    assert env.client.get("/api/auth/me", headers=_headers(token)).status_code == 401

    env.client.cookies.clear()
    env.client.cookies.set(auth.REFRESH_COOKIE, refresh_cookie)
    refreshed = env.client.post("/api/auth/refresh")
    assert refreshed.status_code == 401


def test_delete_rolls_back_atomically_on_mid_transaction_error(env, monkeypatch):
    group_id = "atomic-group"
    alice = env.create_user("alice", shared_group_id=group_id)
    bob = env.create_user("bob", shared_group_id=group_id)
    run(
        env.db.shared_groups.insert_one(
            {"_id": group_id, "members": [alice, bob], "status": "active"}
        )
    )
    _seed_user_data(
        env.db, alice, email="alice@example.com", prefix="alice", shared_group_id=group_id
    )
    token, _ = env.sign_in(alice)

    users_col_cls = type(env.db["users"])
    original_delete_one = users_col_cls.delete_one

    async def explode(self, *args, **kwargs):
        if self.name == "users":
            raise RuntimeError("simulated database failure")
        return await original_delete_one(self, *args, **kwargs)

    monkeypatch.setattr(users_col_cls, "delete_one", explode)

    with pytest.raises(RuntimeError, match="simulated database failure"):
        env.client.delete("/api/me", headers=_headers(token))

    # Everything rolled back: Alice, Bob's link, personal docs, and sessions remain intact.
    assert run(env.db.users.find_one({"_id": ObjectId(alice)}))["shared_group_id"] == group_id
    assert run(env.db.users.find_one({"_id": ObjectId(bob)}))["shared_group_id"] == group_id
    assert run(env.db.shared_groups.find_one({"_id": group_id}))["status"] == "active"
    assert run(env.db.transactions.count_documents({"owner_id": alice, "account_type": "personal"})) == 1
    assert run(env.db[SESSIONS].count_documents({"user_id": alice})) == 1
