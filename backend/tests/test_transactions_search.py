"""Tests for GET /api/transactions keyword search (q) and pagination (limit/offset)."""

import asyncio
from datetime import datetime
from types import SimpleNamespace

import pytest
from bson import ObjectId
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

from app.core.security import get_current_user
from app.database import get_database
from app.models.user import UserOut
from app.routers.transactions import router


def run(coro):
    return asyncio.run(coro)


def make_doc(owner_id: str, **changes):
    return {
        "_id": ObjectId(),
        "owner_id": owner_id,
        "shared_group_id": None,
        "date": datetime(2026, 9, 1),
        "amount": 25.0,
        "currency": "CAD",
        "type": "expense",
        "account_type": "personal",
        "category": "식비",
        "sub_category": "외식/배달",
        "merchant": "Default Merchant",
        "institution": None,
        "note": None,
        "items": None,
        **changes,
    }


@pytest.fixture
def env():
    db = AsyncMongoMockClient().transactions_search_tests
    user = UserOut(
        id=str(ObjectId()),
        google_id="search-user",
        email="search@example.com",
        name="Searcher",
        shared_group_id=None,
    )
    run(db.users.insert_one({"_id": ObjectId(user.id), "shared_group_id": None}))
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: user
    with TestClient(app) as client:
        yield SimpleNamespace(db=db, client=client, user=user)


def test_search_matches_merchant_note_category_institution_and_items(env):
    uid = env.user.id
    docs = [
        make_doc(uid, date=datetime(2026, 11, 10), merchant="Starbucks Reserve"),
        make_doc(uid, date=datetime(2026, 10, 15), merchant="Costco", note="birthday cake for mom"),
        make_doc(
            uid,
            date=datetime(2026, 9, 20),
            merchant="T&T Supermarket",
            items=[
                {
                    "name": "Organic Matcha Powder",
                    "quantity": 1,
                    "unit_price": 18.5,
                    "total_price": 18.5,
                }
            ],
        ),
        make_doc(
            uid,
            date=datetime(2026, 8, 5),
            merchant="Brokerage Transfer",
            category="투자/저축",
            sub_category="주식/ETF",
            institution="Wealthsimple",
        ),
    ]
    run(env.db.transactions.insert_many(docs))

    # Merchant (case-insensitive partial)
    res = env.client.get("/api/transactions", params={"q": "sTaRbUcKs"})
    assert res.status_code == 200
    assert [r["merchant"] for r in res.json()] == ["Starbucks Reserve"]

    # Note
    res = env.client.get("/api/transactions", params={"q": "BIRTHDAY"})
    assert res.status_code == 200
    assert [r["merchant"] for r in res.json()] == ["Costco"]

    # items.name
    res = env.client.get("/api/transactions", params={"q": "matcha"})
    assert res.status_code == 200
    assert [r["merchant"] for r in res.json()] == ["T&T Supermarket"]

    # Institution
    res = env.client.get("/api/transactions", params={"q": "wealth"})
    assert res.status_code == 200
    assert [r["merchant"] for r in res.json()] == ["Brokerage Transfer"]

    # Sub-category
    res = env.client.get("/api/transactions", params={"q": "etf"})
    assert res.status_code == 200
    assert [r["merchant"] for r in res.json()] == ["Brokerage Transfer"]

    # Whitespace-only query returns all
    res = env.client.get("/api/transactions", params={"q": "   "})
    assert res.status_code == 200
    assert len(res.json()) == 4


def test_search_escapes_regex_special_characters(env):
    uid = env.user.id
    docs = [
        make_doc(uid, date=datetime(2026, 11, 1), merchant="C++ Bookstore (West)"),
        make_doc(uid, date=datetime(2026, 11, 2), merchant="Cafe Plus"),
        make_doc(uid, date=datetime(2026, 11, 3), merchant="Item [50% OFF]"),
    ]
    run(env.db.transactions.insert_many(docs))

    res = env.client.get("/api/transactions", params={"q": "C++"})
    assert res.status_code == 200
    assert [r["merchant"] for r in res.json()] == ["C++ Bookstore (West)"]

    res = env.client.get("/api/transactions", params={"q": "(West)"})
    assert res.status_code == 200
    assert [r["merchant"] for r in res.json()] == ["C++ Bookstore (West)"]

    res = env.client.get("/api/transactions", params={"q": "[50%"})
    assert res.status_code == 200
    assert [r["merchant"] for r in res.json()] == ["Item [50% OFF]"]

    # Unescaped dot would match "Cafe", escaped dot matches nothing here
    res = env.client.get("/api/transactions", params={"q": "C.fe"})
    assert res.status_code == 200
    assert res.json() == []


def test_pagination_across_multiple_months_and_bounds(env):
    uid = env.user.id
    docs = [
        make_doc(uid, date=datetime(2026, month, 10), merchant=f"M{month:02d}")
        for month in range(1, 11)
    ]
    run(env.db.transactions.insert_many(docs))

    page1 = env.client.get("/api/transactions", params={"limit": 4, "offset": 0})
    page2 = env.client.get("/api/transactions", params={"limit": 4, "offset": 4})
    page3 = env.client.get("/api/transactions", params={"limit": 4, "offset": 8})

    assert page1.status_code == 200
    assert page2.status_code == 200
    assert page3.status_code == 200

    names1 = [r["merchant"] for r in page1.json()]
    names2 = [r["merchant"] for r in page2.json()]
    names3 = [r["merchant"] for r in page3.json()]

    assert names1 == ["M10", "M09", "M08", "M07"]
    assert names2 == ["M06", "M05", "M04", "M03"]
    assert names3 == ["M02", "M01"]

    # Combined with start/end date range
    ranged = env.client.get(
        "/api/transactions",
        params={"start": "2026-04-01", "end": "2026-07-31", "limit": 2, "offset": 1},
    )
    assert ranged.status_code == 200
    assert [r["merchant"] for r in ranged.json()] == ["M06", "M05"]

    # Validation bounds
    assert env.client.get("/api/transactions", params={"limit": 0}).status_code == 422
    assert env.client.get("/api/transactions", params={"limit": 501}).status_code == 422
    assert env.client.get("/api/transactions", params={"offset": -1}).status_code == 422
