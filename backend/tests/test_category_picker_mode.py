"""Category picker mode preference (dropdown vs buttons) in user settings."""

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
    db = AsyncMongoMockClient().category_picker_mode_tests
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


def test_defaults_to_dropdown(client):
    res = client.get("/api/settings")
    assert res.status_code == 200, res.text
    assert res.json()["category_picker_mode"] == "dropdown"


def test_update_to_buttons_and_back_to_dropdown(client):
    res = client.patch("/api/settings", json={"category_picker_mode": "buttons"})
    assert res.status_code == 200, res.text
    assert res.json()["category_picker_mode"] == "buttons"
    assert client.get("/api/settings").json()["category_picker_mode"] == "buttons"

    res_back = client.patch("/api/settings", json={"category_picker_mode": "dropdown"})
    assert res_back.status_code == 200, res_back.text
    assert res_back.json()["category_picker_mode"] == "dropdown"
    assert client.get("/api/settings").json()["category_picker_mode"] == "dropdown"


def test_invalid_mode_is_rejected_and_keeps_existing_value(client):
    client.patch("/api/settings", json={"category_picker_mode": "buttons"})
    res = client.patch("/api/settings", json={"category_picker_mode": "grid"})
    assert res.status_code == 422
    assert client.get("/api/settings").json()["category_picker_mode"] == "buttons"


def test_empty_patch_preserves_existing_mode(client):
    client.patch("/api/settings", json={"category_picker_mode": "buttons"})
    res = client.patch("/api/settings", json={})
    assert res.status_code == 200, res.text
    assert res.json()["category_picker_mode"] == "buttons"
