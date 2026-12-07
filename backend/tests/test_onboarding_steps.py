"""Tests for 5-step onboarding progress and backward compatibility."""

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
def env():
    db = AsyncMongoMockClient().onboarding_steps_tests
    user = UserOut(
        id=str(ObjectId()),
        google_id="owner",
        email="owner@example.com",
        name="Owner",
        shared_group_id=None,
    )
    run(db.users.insert_one({"_id": ObjectId(user.id), "shared_group_id": None}))

    app = FastAPI()
    app.include_router(settings_router)
    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: user
    with TestClient(app) as client:
        yield type("Env", (), {"client": client, "db": db, "user": user})


@pytest.mark.parametrize("step", [0, 1, 2, 3, 4])
def test_save_onboarding_step_accepts_zero_through_four(env, step):
    res = env.client.post("/api/settings/onboarding/step", json={"step": step})
    assert res.status_code == 200, res.text
    assert res.json()["onboarding_personal_step"] == step
    stored = run(env.db.user_settings.find_one({"owner_id": env.user.id}))
    assert stored["onboarding_personal_step"] == step


@pytest.mark.parametrize("step", [-1, 5, 10])
def test_save_onboarding_step_rejects_out_of_range(env, step):
    res = env.client.post("/api/settings/onboarding/step", json={"step": step})
    assert res.status_code == 422


def test_complete_onboarding_sets_step_four_and_reopen_resets_to_zero(env):
    res = env.client.post("/api/settings/onboarding/complete", json={"completed": True})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["onboarding_personal_completed"] is True
    assert body["onboarding_personal_step"] == 4

    reopen = env.client.post(
        "/api/settings/onboarding/complete", json={"completed": False}
    )
    assert reopen.status_code == 200, reopen.text
    reopened = reopen.json()
    assert reopened["onboarding_personal_completed"] is False
    assert reopened["onboarding_personal_step"] == 0


@pytest.mark.parametrize("saved_step", [0, 1, 2, 3])
def test_existing_mid_onboarding_step_is_preserved(env, saved_step):
    run(
        env.db.user_settings.insert_one(
            {
                "owner_id": env.user.id,
                "onboarding_personal_completed": False,
                "onboarding_personal_step": saved_step,
            }
        )
    )
    res = env.client.get("/api/settings")
    assert res.status_code == 200, res.text
    assert res.json()["onboarding_personal_completed"] is False
    assert res.json()["onboarding_personal_step"] == saved_step
