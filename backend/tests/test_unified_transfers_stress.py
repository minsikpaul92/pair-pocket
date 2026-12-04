"""4x10 stress test covering all four personal/shared account transfer combinations."""

import asyncio
from decimal import Decimal
from types import SimpleNamespace

import pytest
from bson import ObjectId
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

from app.core.security import get_current_user
from app.database import get_database
from app.models.ledger import (
    TRANSFER_CATEGORY,
    TRANSFER_SUB_ACCOUNT_TRANSFER,
    TRANSFER_SUB_SHARED_FUNDING,
    TRANSFER_SUB_SHARED_WITHDRAWAL,
)
from app.models.user import UserOut
from app.routers import transactions as transactions_router
from app.services.accounts import compute_account_balance


def _run(coro):
    return asyncio.run(coro)


@pytest.fixture
def transfer_env():
    db = AsyncMongoMockClient().unified_transfer_stress_tests
    users = {}
    for name, group in [("owner", "home"), ("partner", "home")]:
        user = UserOut(
            id=str(ObjectId()),
            google_id=name,
            email=f"{name}@example.com",
            name=name,
            shared_group_id=group,
        )
        _run(db.users.insert_one({"_id": ObjectId(user.id), "shared_group_id": group}))
        users[name] = user

    def create_account(name, kind, account_type, opening_balance):
        doc = {
            "_id": ObjectId(),
            "name": name,
            "kind": kind,
            "owner_id": users["owner"].id,
            "account_type": account_type,
            "shared_group_id": "home" if account_type == "shared" else None,
            "currency": "CAD",
            "is_active": True,
            "is_liability": False,
            "opening_balance": float(opening_balance),
        }
        _run(db.accounts.insert_one(doc))
        return doc

    accounts = SimpleNamespace(
        personal_checking=create_account(
            "Personal Checking", "checking", "personal", Decimal("5000.00")
        ),
        personal_savings=create_account(
            "Personal Savings", "savings", "personal", Decimal("2000.00")
        ),
        shared_checking=create_account(
            "Shared Checking", "checking", "shared", Decimal("3000.00")
        ),
        shared_savings=create_account(
            "Shared Savings", "savings", "shared", Decimal("1000.00")
        ),
    )

    app = FastAPI()
    app.include_router(transactions_router.router)
    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: users["owner"]

    with TestClient(app) as client:
        yield SimpleNamespace(db=db, client=client, users=users, accounts=accounts)


def test_unified_transfers_4x10_stress_and_exact_balances(transfer_env):
    acc = transfer_env.accounts
    expected = {
        str(acc.personal_checking["_id"]): Decimal("5000.00"),
        str(acc.personal_savings["_id"]): Decimal("2000.00"),
        str(acc.shared_checking["_id"]): Decimal("3000.00"),
        str(acc.shared_savings["_id"]): Decimal("1000.00"),
    }

    def post_transfer(
        *,
        from_acc,
        to_acc,
        account_type: str,
        sub_category: str,
        kind: str,
        amount: Decimal,
        day: int,
    ):
        payload = {
            "date": f"2026-10-{day:02d}T00:00:00",
            "amount": float(amount),
            "currency": "CAD",
            "type": "expense",
            "account_type": account_type,
            "category": TRANSFER_CATEGORY,
            "sub_category": sub_category,
            "merchant": f"{from_acc['name']} -> {to_acc['name']}",
            "account_id": str(from_acc["_id"]),
            "counter_account_id": str(to_acc["_id"]),
            "kind": kind,
        }
        res = transfer_env.client.post("/api/transactions", json=payload)
        assert res.status_code == 201, res.text
        expected[str(from_acc["_id"])] -= amount
        expected[str(to_acc["_id"])] += amount
        return res.json()

    created_cross_ids: list[str] = []

    # 1. 10x personal -> personal
    for i in range(10):
        amt = Decimal(f"{11 + i}.{10 + i:02d}")
        from_a, to_a = (
            (acc.personal_checking, acc.personal_savings)
            if i % 2 == 0
            else (acc.personal_savings, acc.personal_checking)
        )
        row = post_transfer(
            from_acc=from_a,
            to_acc=to_a,
            account_type="personal",
            sub_category=TRANSFER_SUB_ACCOUNT_TRANSFER,
            kind="transfer",
            amount=amt,
            day=i + 1,
        )
        assert row["linked_transaction_id"] is None

    # 2. 10x personal -> shared
    for i in range(10):
        amt = Decimal(f"{25 + i}.{31 + i:02d}")
        from_a = acc.personal_checking if i % 2 == 0 else acc.personal_savings
        to_a = acc.shared_checking if i % 2 == 0 else acc.shared_savings
        row = post_transfer(
            from_acc=from_a,
            to_acc=to_a,
            account_type="personal",
            sub_category=TRANSFER_SUB_SHARED_FUNDING,
            kind="normal",
            amount=amt,
            day=i + 1,
        )
        assert row["linked_transaction_id"] is not None
        created_cross_ids.append(row["id"])

    # 3. 10x shared -> personal
    for i in range(10):
        amt = Decimal(f"{17 + i}.{42 + i:02d}")
        from_a = acc.shared_checking if i % 2 == 0 else acc.shared_savings
        to_a = acc.personal_checking if i % 2 == 0 else acc.personal_savings
        row = post_transfer(
            from_acc=from_a,
            to_acc=to_a,
            account_type="shared",
            sub_category=TRANSFER_SUB_SHARED_WITHDRAWAL,
            kind="normal",
            amount=amt,
            day=i + 1,
        )
        assert row["linked_transaction_id"] is not None
        created_cross_ids.append(row["id"])

    # 4. 10x shared -> shared
    for i in range(10):
        amt = Decimal(f"{14 + i}.{53 + i:02d}")
        from_a, to_a = (
            (acc.shared_checking, acc.shared_savings)
            if i % 2 == 0
            else (acc.shared_savings, acc.shared_checking)
        )
        row = post_transfer(
            from_acc=from_a,
            to_acc=to_a,
            account_type="shared",
            sub_category=TRANSFER_SUB_ACCOUNT_TRANSFER,
            kind="transfer",
            amount=amt,
            day=i + 1,
        )
        assert row["linked_transaction_id"] is None

    all_docs = _run(transfer_env.db.transactions.find({}).to_list(length=200))
    # 20 same-ledger transfers + 20 cross-ledger transfers (each creating 2 linked docs) = 60 docs
    assert len(all_docs) == 60

    docs_by_id = {str(d["_id"]): d for d in all_docs}
    assert len(created_cross_ids) == 20
    for primary_id in created_cross_ids:
        primary = docs_by_id[primary_id]
        twin_id = primary["linked_transaction_id"]
        assert twin_id in docs_by_id
        twin = docs_by_id[twin_id]
        assert twin["linked_transaction_id"] == primary_id
        assert primary["type"] == "expense"
        assert twin["type"] == "income"
        assert primary["account_type"] != twin["account_type"]
        assert primary["account_id"] == twin["counter_account_id"]
        assert primary["counter_account_id"] == twin["account_id"]
        assert primary["amount"] == twin["amount"]

    owners = [transfer_env.users["owner"].id, transfer_env.users["partner"].id]
    for doc in [
        acc.personal_checking,
        acc.personal_savings,
        acc.shared_checking,
        acc.shared_savings,
    ]:
        computed = _run(
            compute_account_balance(
                transfer_env.db,
                account_doc=doc,
                owner_ids=owners,
            )
        )
        exp = float(expected[str(doc["_id"])])
        assert round(computed, 2) == round(exp, 2), (
            f"Balance mismatch for {doc['name']}: got {computed}, expected {exp}"
        )
