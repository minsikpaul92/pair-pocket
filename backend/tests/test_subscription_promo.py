"""Promotional pricing across subscriptions, occurrences, summaries, and history."""

import asyncio
from datetime import datetime

import pytest
from bson import ObjectId
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

from app.core.security import get_current_user
from app.database import get_database
from app.models.user import UserOut
from app.routers import subscriptions as router
from app.services import subscriptions as svc


def run(coro):
    return asyncio.run(coro)


OWNER = "owner-promo-1"


@pytest.fixture
def db(monkeypatch):
    async def _no_notify(*_args, **_kwargs):
        return None

    monkeypatch.setattr(svc, "notify_transaction", _no_notify)
    return AsyncMongoMockClient().subscription_promo_tests


def make_sub(
    db,
    *,
    name="Netflix",
    amount=20.0,
    cycle="monthly",
    start_date=datetime(2026, 1, 10),
    next_due=datetime(2026, 12, 10),
    owner_id=OWNER,
    interval_days=None,
    generate=True,
    **extra,
):
    doc = {
        "_id": ObjectId(),
        "owner_id": owner_id,
        "name": name,
        "amount": amount,
        "currency": "CAD",
        "account_type": "personal",
        "shared_group_id": None,
        "cycle": cycle,
        "interval_days": interval_days,
        "start_date": start_date,
        "next_due_date": next_due,
        "status": "active",
        "account_id": str(ObjectId()),
        "category": "구독",
        "sub_category": "OTT",
        "completed_installments": 0,
        "created_at": datetime(2026, 1, 1),
        "updated_at": datetime(2026, 1, 1),
        **extra,
    }
    run(db.subscriptions.insert_one(doc))
    if generate:
        run(svc.generate_occurrences(db, subscription=doc))
    return doc


def test_amount_for_due_date_promo_variants():
    active = {
        "amount": 20.0,
        "promo_amount": 9.99,
        "promo_end_date": datetime(2027, 1, 15),
    }
    assert svc.amount_for_due_date(active, datetime(2026, 12, 10)) == 9.99
    assert svc.amount_for_due_date(active, datetime(2027, 1, 15)) == 9.99
    assert svc.amount_for_due_date(active, datetime(2027, 1, 16)) == 20.0

    zero_promo = {
        "amount": 20.0,
        "promo_amount": 0.0,
        "promo_end_date": datetime(2027, 1, 15),
    }
    assert svc.amount_for_due_date(zero_promo, datetime(2026, 12, 10)) == 0.0
    assert svc.amount_for_due_date(zero_promo, datetime(2027, 2, 10)) == 20.0

    open_ended = {
        "amount": 20.0,
        "promo_amount": 7.5,
        "promo_end_date": None,
    }
    assert svc.amount_for_due_date(open_ended, datetime(2030, 6, 10)) == 7.5

    no_promo = {
        "amount": 20.0,
        "promo_amount": None,
        "promo_end_date": None,
    }
    assert svc.amount_for_due_date(no_promo, datetime(2026, 12, 10)) == 20.0


def test_due_date_for_month_handles_cycles_and_clamping():
    monthly = {
        "cycle": "monthly",
        "start_date": datetime(2026, 1, 31),
        "next_due_date": datetime(2026, 12, 31),
    }
    assert svc.due_date_for_month(monthly, "2026-12") == datetime(2026, 12, 31)
    assert svc.due_date_for_month(monthly, "2027-02") == datetime(2027, 2, 28)
    assert svc.due_date_for_month(monthly, "2028-02") == datetime(2028, 2, 29)

    weekly = {
        "cycle": "weekly",
        "start_date": datetime(2026, 12, 3),
        "next_due_date": datetime(2026, 12, 10),
    }
    assert svc.due_date_for_month(weekly, "2026-12") == datetime(2026, 12, 10)
    assert svc.due_date_for_month(weekly, "2027-01") == datetime(2027, 1, 7)


def test_monthly_summary_and_pending_reflect_active_zero_open_ended_and_expired_promos(db):
    # Active discounted promo through Jan 2027
    make_sub(
        db,
        name="ActivePromo",
        amount=20.0,
        promo_amount=10.0,
        promo_end_date=datetime(2027, 1, 15),
        next_due=datetime(2026, 12, 10),
    )
    # $0 promo through Jan 2027
    make_sub(
        db,
        name="ZeroPromo",
        amount=15.0,
        promo_amount=0.0,
        promo_end_date=datetime(2027, 1, 15),
        next_due=datetime(2026, 12, 10),
    )
    # Open-ended promo (no end date)
    make_sub(
        db,
        name="OpenEndedPromo",
        amount=30.0,
        promo_amount=12.0,
        promo_end_date=None,
        next_due=datetime(2026, 12, 10),
    )
    # Expired promo (ended in Nov 2026)
    make_sub(
        db,
        name="ExpiredPromo",
        amount=25.0,
        promo_amount=5.0,
        promo_end_date=datetime(2026, 11, 30),
        next_due=datetime(2026, 12, 10),
    )

    dec_pending = run(
        svc.list_pending_occurrences(
            db, owner_id=OWNER, account_type="personal", month="2026-12"
        )
    )
    # ZeroPromo is omitted from pending in Dec; the other 3 use promo/regular amounts.
    assert sorted(o["amount"] for o in dec_pending) == [10.0, 12.0, 25.0]

    dec_summary = run(
        svc.monthly_subscription_summary(
            db, owner_id=OWNER, account_type="personal", month="2026-12"
        )
    )
    assert dec_summary["subscription_total"]["CAD"] == pytest.approx(47.0)

    # In Feb 2027: ActivePromo -> 20, ZeroPromo -> 15, OpenEndedPromo -> 12, ExpiredPromo -> 25
    feb_pending = run(
        svc.list_pending_occurrences(
            db, owner_id=OWNER, account_type="personal", month="2027-02"
        )
    )
    assert sorted(o["amount"] for o in feb_pending) == [12.0, 15.0, 20.0, 25.0]

    feb_summary = run(
        svc.monthly_subscription_summary(
            db, owner_id=OWNER, account_type="personal", month="2027-02"
        )
    )
    assert feb_summary["subscription_total"]["CAD"] == pytest.approx(72.0)


def test_stale_pending_occurrence_amounts_use_current_promo_in_pending_summary_and_sync(db):
    sub = make_sub(
        db,
        name="StalePromo",
        amount=20.0,
        promo_amount=8.0,
        promo_end_date=datetime(2027, 1, 15),
        next_due=datetime(2026, 12, 10),
        generate=False,
    )
    # Insert a stale occurrence still carrying the regular amount ($20)
    run(
        db.subscription_occurrences.insert_one(
            {
                "subscription_id": str(sub["_id"]),
                "owner_id": OWNER,
                "account_type": "personal",
                "shared_group_id": None,
                "due_date": datetime(2026, 12, 10),
                "amount": 20.0,
                "currency": "CAD",
                "status": "pending",
                "transaction_id": None,
                "created_at": datetime(2026, 11, 1),
            }
        )
    )

    pending = run(
        svc.list_pending_occurrences(
            db, owner_id=OWNER, account_type="personal", month="2026-12"
        )
    )
    assert len(pending) == 1
    assert pending[0]["amount"] == 8.0

    summary = run(
        svc.monthly_subscription_summary(
            db, owner_id=OWNER, account_type="personal", month="2026-12"
        )
    )
    assert summary["subscription_total"]["CAD"] == pytest.approx(8.0)

    # Materializing uses the effective promo amount ($8) and repairs the occurrence doc
    count = run(
        svc.materialize_due_occurrences(
            db, owner_id=OWNER, account_type="personal", as_of="2026-12-10"
        )
    )
    assert count == 1
    tx = run(db.transactions.find_one({"subscription_id": str(sub["_id"])}))
    assert tx is not None
    assert tx["amount"] == 8.0


def test_dashboard_hide_zero_respects_viewed_month_promo_period(db):
    user = UserOut(
        id=str(ObjectId()),
        google_id="g-promo",
        email="promo@example.com",
        name="Promo User",
        shared_group_id=None,
    )
    make_sub(
        db,
        name="FreeUntilJan",
        amount=20.0,
        promo_amount=0.0,
        promo_end_date=datetime(2027, 1, 15),
        next_due=datetime(2026, 12, 10),
        owner_id=user.id,
    )
    make_sub(
        db,
        name="Discounted",
        amount=20.0,
        promo_amount=9.0,
        promo_end_date=datetime(2027, 1, 15),
        next_due=datetime(2026, 12, 10),
        owner_id=user.id,
    )
    make_sub(
        db,
        name="OpenEndedFree",
        amount=20.0,
        promo_amount=0.0,
        promo_end_date=None,
        next_due=datetime(2026, 12, 10),
        owner_id=user.id,
    )

    app = FastAPI()
    app.include_router(router.router)
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)

    dec_dash = client.get(
        "/api/subscriptions", params={"month": "2026-12", "hide_zero": "true"}
    ).json()
    assert [s["name"] for s in dec_dash] == ["Discounted"]

    feb_dash = client.get(
        "/api/subscriptions", params={"month": "2027-02", "hide_zero": "true"}
    ).json()
    assert [s["name"] for s in feb_dash] == ["Discounted", "FreeUntilJan"]


def test_patch_subscription_promo_syncs_pending_and_summary(db):
    user = UserOut(
        id=str(ObjectId()),
        google_id="g-patch",
        email="patch@example.com",
        name="Patch User",
        shared_group_id=None,
    )
    sub = make_sub(
        db,
        name="Cloud",
        amount=20.0,
        promo_amount=None,
        promo_end_date=None,
        next_due=datetime(2026, 12, 10),
        owner_id=user.id,
    )

    app = FastAPI()
    app.include_router(router.router)
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)

    # Apply discounted promo through Jan 2027
    res = client.patch(
        f"/api/subscriptions/{sub['_id']}",
        json={"promo_amount": 7.0, "promo_end_date": "2027-01-15T00:00:00"},
    )
    assert res.status_code == 200, res.text

    dec_summary = client.get(
        "/api/subscriptions/summary", params={"month": "2026-12"}
    ).json()
    assert dec_summary["subscription_total"]["CAD"] == pytest.approx(7.0)

    feb_summary = client.get(
        "/api/subscriptions/summary", params={"month": "2027-02"}
    ).json()
    assert feb_summary["subscription_total"]["CAD"] == pytest.approx(20.0)

    # Switch to open-ended $0 promo
    res = client.patch(
        f"/api/subscriptions/{sub['_id']}",
        json={"promo_amount": 0.0, "promo_end_date": None},
    )
    assert res.status_code == 200, res.text

    feb_pending = client.get(
        "/api/subscriptions/pending", params={"month": "2027-02"}
    ).json()
    assert feb_pending == []

    feb_summary_zero = client.get(
        "/api/subscriptions/summary", params={"month": "2027-02"}
    ).json()
    assert feb_summary_zero["subscription_total"].get("CAD", 0.0) == pytest.approx(0.0)


def test_history_counts_savings_for_open_ended_promo(db):
    user = UserOut(
        id=str(ObjectId()),
        google_id="g-hist",
        email="hist@example.com",
        name="Hist User",
        shared_group_id=None,
    )
    sub = make_sub(
        db,
        name="OpenPromoHist",
        amount=20.0,
        promo_amount=12.0,
        promo_end_date=None,
        start_date=datetime(2026, 11, 10),
        next_due=datetime(2026, 11, 10),
        owner_id=user.id,
    )
    run(
        svc.materialize_due_occurrences(
            db, owner_id=user.id, account_type="personal", as_of="2026-12-10"
        )
    )
    history = run(
        svc.get_subscription_history(
            db,
            subscription_id=str(sub["_id"]),
            current_user=user,
            owner_id=user.id,
        )
    )
    assert history is not None
    assert history["payment_count"] == 2
    assert history["total_paid"] == pytest.approx(24.0)
    assert history["regular_total"] == pytest.approx(40.0)
    assert history["total_saved"] == pytest.approx(16.0)
    assert history["avg_saved_per_month"] == pytest.approx(8.0)
