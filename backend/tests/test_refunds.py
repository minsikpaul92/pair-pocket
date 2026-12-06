"""Expense refund lifecycle: balances, combined settlement+refund caps, stats, edit/delete."""

import asyncio
from types import SimpleNamespace

import pytest
from bson import ObjectId
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

from app.core.security import get_current_user
from app.database import get_database
from app.models.category_preset import (
    INCOME_CATEGORY_SETTLEMENT,
    SUB_CATEGORY_REFUND,
    SUB_CATEGORY_SETTLEMENT,
)
from app.models.transaction import AccountType, Currency
from app.models.user import UserOut
from app.routers import stats as stats_router
from app.routers import transactions as transactions_router
from app.services.accounts import compute_account_balance
from app.services.stats import compute_stats

SETTLEMENT = {
    "category": INCOME_CATEGORY_SETTLEMENT,
    "sub_category": SUB_CATEGORY_SETTLEMENT,
}
REFUND = {
    "category": INCOME_CATEGORY_SETTLEMENT,
    "sub_category": SUB_CATEGORY_REFUND,
}


def run(coro):
    return asyncio.run(coro)


@pytest.fixture
def env():
    db = AsyncMongoMockClient().refund_tests
    user = UserOut(
        id=str(ObjectId()),
        google_id="owner",
        email="owner@example.com",
        name="owner",
        shared_group_id="home",
    )
    run(db.users.insert_one({"_id": ObjectId(user.id), "shared_group_id": "home"}))

    def make_account(name, kind, *, is_liability=False, currency="CAD", opening=0.0, account_type="personal"):
        doc = {
            "_id": ObjectId(),
            "name": name,
            "kind": kind,
            "owner_id": user.id,
            "account_type": account_type,
            "shared_group_id": "home" if account_type == "shared" else None,
            "currency": currency,
            "is_active": True,
            "is_liability": is_liability,
            "opening_balance": opening,
        }
        run(db.accounts.insert_one(doc))
        return doc

    accounts = SimpleNamespace(
        card=make_account("Visa", "credit_card", is_liability=True, opening=0.0),
        checking=make_account("Checking", "checking", opening=500.0),
        savings=make_account("Savings", "savings", opening=1000.0),
        krw_card=make_account("KR Card", "credit_card", is_liability=True, currency="KRW"),
        shared_card=make_account("Shared Visa", "credit_card", is_liability=True, account_type="shared"),
    )

    app = FastAPI()
    app.include_router(transactions_router.router)
    app.include_router(stats_router.router)
    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: user
    with TestClient(app) as client:
        yield SimpleNamespace(db=db, client=client, user=user, accounts=accounts)


def tx_body(**changes):
    return {
        "date": "2026-09-15T00:00:00",
        "amount": 100.0,
        "currency": "CAD",
        "type": "expense",
        "account_type": "personal",
        "category": "생활/쇼핑",
        "sub_category": "의류/잡화",
        "merchant": "Uniqlo",
        **changes,
    }


def account_balance(env, account):
    return run(
        compute_account_balance(
            env.db, account_doc=account, owner_ids=[env.user.id]
        )
    )


def get_stats(env, month="2026-09"):
    return run(
        compute_stats(
            env.db,
            owner_ids=[env.user.id],
            account_type=AccountType.PERSONAL,
            shared_group_id="home",
            currency=Currency.CAD,
            month=month,
        )
    )


def test_credit_card_full_and_partial_refund_reduces_card_liability(env):
    card = env.accounts.card
    exp = env.client.post(
        "/api/transactions",
        json=tx_body(amount=120.0, account_id=str(card["_id"])),
    ).json()
    assert account_balance(env, card) == 120.0

    # Partial refund of $45 to the same credit card.
    r1 = env.client.post(
        "/api/transactions",
        json=tx_body(
            date="2026-09-18T00:00:00",
            type="income",
            amount=45.0,
            account_id=str(card["_id"]),
            settles_expense_id=exp["id"],
            **REFUND,
        ),
    )
    assert r1.status_code == 201, r1.text
    assert account_balance(env, card) == 75.0

    fetched = env.client.get(f"/api/transactions/{exp['id']}").json()
    assert fetched["settled_amount"] == 0.0
    assert fetched["refunded_amount"] == 45.0
    assert fetched["effective_amount"] == 75.0

    # Remaining $75 refund brings card liability and effective spend to $0.
    r2 = env.client.post(
        "/api/transactions",
        json=tx_body(
            date="2026-09-20T00:00:00",
            type="income",
            amount=75.0,
            account_id=str(card["_id"]),
            settles_expense_id=exp["id"],
            **REFUND,
        ),
    )
    assert r2.status_code == 201, r2.text
    assert account_balance(env, card) == 0.0

    rows = env.client.get("/api/transactions", params={"month": "2026-09"}).json()
    exp_row = next(r for r in rows if r["id"] == exp["id"])
    assert exp_row["settled_amount"] == 0.0
    assert exp_row["refunded_amount"] == 120.0
    assert exp_row["effective_amount"] == 0.0

    # Refund rows include origin metadata pointing to the original expense.
    refund_row = next(r for r in rows if r["id"] == r1.json()["id"])
    assert refund_row["origin"]["id"] == exp["id"]
    assert refund_row["origin"]["merchant"] == "Uniqlo"


def test_checking_and_savings_full_and_partial_refund_restores_balance(env):
    checking = env.accounts.checking
    savings = env.accounts.savings

    exp1 = env.client.post(
        "/api/transactions",
        json=tx_body(amount=200.0, account_id=str(checking["_id"])),
    ).json()
    assert account_balance(env, checking) == 300.0

    # Partial refund to checking.
    r1 = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=80.0,
            account_id=str(checking["_id"]),
            settles_expense_id=exp1["id"],
            **REFUND,
        ),
    )
    assert r1.status_code == 201, r1.text
    assert account_balance(env, checking) == 380.0

    # Remaining refund credited to savings account (user chose another same-currency account).
    r2 = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=120.0,
            account_id=str(savings["_id"]),
            settles_expense_id=exp1["id"],
            **REFUND,
        ),
    )
    assert r2.status_code == 201, r2.text
    assert account_balance(env, savings) == 1120.0

    fetched = env.client.get(f"/api/transactions/{exp1['id']}").json()
    assert fetched["refunded_amount"] == 200.0
    assert fetched["effective_amount"] == 0.0


def test_combined_settlement_and_refund_cannot_exceed_original_amount(env):
    card = env.accounts.card
    checking = env.accounts.checking
    exp = env.client.post(
        "/api/transactions",
        json=tx_body(amount=100.0, account_id=str(card["_id"])),
    ).json()

    # $40 N빵 settlement first.
    s = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=40.0,
            account_id=str(checking["_id"]),
            settles_expense_id=exp["id"],
            **SETTLEMENT,
        ),
    )
    assert s.status_code == 201, s.text

    # $65 refund exceeds the remaining $60.
    over = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=65.0,
            account_id=str(card["_id"]),
            settles_expense_id=exp["id"],
            **REFUND,
        ),
    )
    assert over.status_code == 422

    # $35 refund fits within the remaining $60.
    r = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=35.0,
            account_id=str(card["_id"]),
            settles_expense_id=exp["id"],
            **REFUND,
        ),
    )
    assert r.status_code == 201, r.text

    # Both amounts are tracked separately and summed for effective_amount.
    fetched = env.client.get(f"/api/transactions/{exp['id']}").json()
    assert fetched["settled_amount"] == 40.0
    assert fetched["refunded_amount"] == 35.0
    assert fetched["effective_amount"] == 25.0

    # Settleable endpoint reports both buckets and remaining $25.
    settleable = env.client.get(
        "/api/transactions/settleable", params={"currency": "CAD"}
    ).json()
    row = next(item for item in settleable if item["id"] == exp["id"])
    assert row["settled_amount"] == 40.0
    assert row["refunded_amount"] == 35.0
    assert row["remaining_amount"] == 25.0

    # Excluding the refund while editing gives remaining $60 ($100 - $40 settlement).
    settleable_edit = env.client.get(
        "/api/transactions/settleable",
        params={"currency": "CAD", "exclude_settlement_id": r.json()["id"]},
    ).json()
    edit_row = next(item for item in settleable_edit if item["id"] == exp["id"])
    assert edit_row["settled_amount"] == 40.0
    assert edit_row["refunded_amount"] == 0.0
    assert edit_row["remaining_amount"] == 60.0

    # Another $26 settlement exceeds remaining $25.
    over_settle = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=26.0,
            account_id=str(checking["_id"]),
            settles_expense_id=exp["id"],
            **SETTLEMENT,
        ),
    )
    assert over_settle.status_code == 422


def test_refund_validation_requires_matching_expense_scope_and_currency(env):
    # Missing settles_expense_id rejected.
    missing = env.client.post(
        "/api/transactions",
        json=tx_body(type="income", amount=20.0, **REFUND),
    )
    assert missing.status_code == 422

    # Currency mismatch rejected.
    exp_cad = env.client.post(
        "/api/transactions",
        json=tx_body(amount=100.0, account_id=str(env.accounts.card["_id"])),
    ).json()
    wrong_curr = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=50.0,
            currency="KRW",
            account_id=str(env.accounts.krw_card["_id"]),
            settles_expense_id=exp_cad["id"],
            **REFUND,
        ),
    )
    assert wrong_curr.status_code == 422

    # Scope mismatch (personal expense refunded in shared ledger) rejected.
    wrong_scope = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=50.0,
            account_type="shared",
            account_id=str(env.accounts.shared_card["_id"]),
            settles_expense_id=exp_cad["id"],
            **REFUND,
        ),
    )
    assert wrong_scope.status_code == 422


def test_dashboard_stats_subtract_refund_without_inflating_income(env):
    checking = env.accounts.checking
    card = env.accounts.card

    # Regular salary income of $1000.
    sal = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=1000.0,
            category="급여",
            sub_category="급여",
            merchant="Employer",
            account_id=str(checking["_id"]),
        ),
    )
    assert sal.status_code == 201

    # $150 shopping expense + $50 dining expense.
    shopping = env.client.post(
        "/api/transactions",
        json=tx_body(
            amount=150.0,
            category="생활/쇼핑",
            sub_category="의류/잡화",
            account_id=str(card["_id"]),
        ),
    ).json()
    env.client.post(
        "/api/transactions",
        json=tx_body(
            amount=50.0,
            category="식비",
            sub_category="외식/배달",
            account_id=str(card["_id"]),
        ),
    )

    # Refund $60 of the $150 shopping purchase.
    ref = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=60.0,
            account_id=str(card["_id"]),
            settles_expense_id=shopping["id"],
            **REFUND,
        ),
    )
    assert ref.status_code == 201

    summary = get_stats(env, "2026-09")
    assert summary["total_income"] == 1000.0
    assert summary["settlement_refund_total"] == 60.0
    assert summary["adjusted_expense"] == 140.0
    assert summary["pure_consumption"] == 140.0
    assert summary["net_cashflow"] == 860.0

    by_cat = {
        row["category"]: row["amount"]
        for row in summary["expense_breakdown_by_category"]
    }
    assert by_cat == {"생활/쇼핑": 90.0, "식비": 50.0}

    by_sub = {
        (row["category"], row["sub_category"]): row["amount"]
        for row in summary["expense_breakdown_by_sub_category"]
    }
    assert by_sub == {("생활/쇼핑", "의류/잡화"): 90.0, ("식비", "외식/배달"): 50.0}


def test_updating_and_deleting_refund_restores_expense_and_balance(env):
    card = env.accounts.card
    exp = env.client.post(
        "/api/transactions",
        json=tx_body(amount=100.0, account_id=str(card["_id"])),
    ).json()

    ref_res = env.client.post(
        "/api/transactions",
        json=tx_body(
            type="income",
            amount=60.0,
            account_id=str(card["_id"]),
            settles_expense_id=exp["id"],
            **REFUND,
        ),
    )
    assert ref_res.status_code == 201
    ref = ref_res.json()
    assert account_balance(env, card) == 40.0

    # Original expense cannot be lowered below refunded amount ($60) or deleted while refund exists.
    too_low = env.client.put(
        f"/api/transactions/{exp['id']}",
        json=tx_body(amount=50.0, account_id=str(card["_id"])),
    )
    assert too_low.status_code == 422
    blocked_delete = env.client.delete(f"/api/transactions/{exp['id']}")
    assert blocked_delete.status_code == 422

    # Update refund from $60 down to $25.
    upd = env.client.put(
        f"/api/transactions/{ref['id']}",
        json=tx_body(
            type="income",
            amount=25.0,
            account_id=str(card["_id"]),
            settles_expense_id=exp["id"],
            **REFUND,
        ),
    )
    assert upd.status_code == 200, upd.text
    assert account_balance(env, card) == 75.0
    after_upd = env.client.get(f"/api/transactions/{exp['id']}").json()
    assert after_upd["refunded_amount"] == 25.0
    assert after_upd["effective_amount"] == 75.0

    # Updating refund above $100 is rejected.
    over_upd = env.client.put(
        f"/api/transactions/{ref['id']}",
        json=tx_body(
            type="income",
            amount=105.0,
            account_id=str(card["_id"]),
            settles_expense_id=exp["id"],
            **REFUND,
        ),
    )
    assert over_upd.status_code == 422

    # Delete the refund -> full $100 expense and card balance restored.
    deleted = env.client.delete(f"/api/transactions/{ref['id']}")
    assert deleted.status_code == 204
    assert account_balance(env, card) == 100.0
    after_del = env.client.get(f"/api/transactions/{exp['id']}").json()
    assert after_del["refunded_amount"] == 0.0
    assert after_del["effective_amount"] == 100.0

    # Now the original expense can be deleted cleanly.
    assert env.client.delete(f"/api/transactions/{exp['id']}").status_code == 204
    assert account_balance(env, card) == 0.0
