"""The dashboard layout, including which account kinds the balance card offers."""

import asyncio

import pytest
from bson import ObjectId
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

from app.core.security import get_current_user
from app.database import get_database
from app.models.user import UserOut
from app.routers.settings import router as settings_router


def run(coro):
    return asyncio.run(coro)


@pytest.fixture
def client():
    db = AsyncMongoMockClient().dashboard_layout_tests
    user = UserOut(
        id=str(ObjectId()),
        google_id="owner",
        email="owner@example.com",
        name="owner",
        shared_group_id=None,
    )
    run(db.users.insert_one({"_id": ObjectId(user.id), "shared_group_id": None}))

    app = FastAPI()
    app.include_router(settings_router)
    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: user
    with TestClient(app) as test_client:
        yield test_client


def put_layout(client, country="CAD", **extra):
    return client.put(
        "/api/settings/dashboard-layout",
        json={"country": country, "order": ["balance"], "hidden": [], **extra},
    )


def test_every_kind_is_offered_when_nothing_is_saved(client):
    res = put_layout(client)
    assert res.status_code == 200, res.text
    assert res.json()["dashboard_layouts"]["CAD"]["balance_hidden_kinds"] == []


def test_hidden_kinds_are_saved_per_country(client):
    res = put_layout(client, balance_hidden_kinds=["cash", "savings"])
    assert res.status_code == 200, res.text
    put_layout(client, country="KRW")
    layouts = client.get("/api/settings").json()["dashboard_layouts"]
    assert layouts["CAD"]["balance_hidden_kinds"] == ["cash", "savings"]
    assert layouts["KRW"]["balance_hidden_kinds"] == []


def test_checking_cannot_be_hidden(client):
    res = put_layout(client, balance_hidden_kinds=["checking"])
    assert res.status_code == 422


def test_all_scope_layout_saved_independently(client):
    res_cad = put_layout(client, country="CAD", hidden=["netWorth"])
    assert res_cad.status_code == 200, res_cad.text
    res_all = put_layout(
        client,
        country="ALL",
        order=["netWorth", "balance"],
        hidden=[],
        balance_hidden_kinds=["cash"],
    )
    assert res_all.status_code == 200, res_all.text
    layouts = client.get("/api/settings").json()["dashboard_layouts"]
    assert layouts["CAD"]["hidden"] == ["netWorth"]
    assert layouts["CAD"]["balance_hidden_kinds"] == []
    assert layouts["ALL"]["order"] == ["netWorth", "balance"]
    assert layouts["ALL"]["hidden"] == []
    assert layouts["ALL"]["balance_hidden_kinds"] == ["cash"]
