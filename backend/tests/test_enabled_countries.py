"""Which countries' ledgers are shown is its own setting, apart from languages."""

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
    db = AsyncMongoMockClient().enabled_countries_tests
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
    with TestClient(app) as client:
        yield type("Env", (), {"client": client, "db": db, "user": user})


def save_locales(env, locales):
    res = env.client.put(
        "/api/settings/locales",
        json={"preferred_locales": locales, "preferred_locale": locales[0]},
    )
    assert res.status_code == 200, res.text


def set_countries(env, countries, default_country=None):
    body = {"countries": countries}
    if default_country is not None:
        body["default_country"] = default_country
    return env.client.put("/api/settings/countries", json=body)


def settings_json(env):
    return env.client.get("/api/settings").json()


def countries(env):
    return settings_json(env)["enabled_countries"]


def test_new_user_has_canada_only_and_default_ca(env):
    data = settings_json(env)
    assert data["enabled_countries"] == ["CA"]
    assert data["default_country"] == "CA"


@pytest.mark.parametrize(
    "locales, expected",
    [(["en"], ["CA"]), (["ko"], ["CA", "KR"]), (["en", "ko"], ["CA", "KR"])],
)
def test_older_documents_fall_back_to_the_languages(env, locales, expected):
    save_locales(env, locales)
    assert countries(env) == expected


def test_english_user_turns_korea_on_and_off_without_changing_languages(env):
    save_locales(env, ["en"])

    res = set_countries(env, ["CA", "KR"])
    assert res.status_code == 200, res.text
    assert res.json()["enabled_countries"] == ["CA", "KR"]
    assert res.json()["preferred_locales"] == ["en"]

    res = set_countries(env, ["CA"])
    assert res.json()["enabled_countries"] == ["CA"]
    assert countries(env) == ["CA"]


def test_korean_user_can_turn_korea_off(env):
    save_locales(env, ["ko", "en"])

    res = set_countries(env, ["CA"])

    assert res.json()["enabled_countries"] == ["CA"]
    assert res.json()["preferred_locales"] == ["ko", "en"]


def test_order_is_fixed(env):
    res = set_countries(env, ["KR", "CA"])
    assert res.json()["enabled_countries"] == ["CA", "KR"]


@pytest.mark.parametrize("body", [[], ["CA", "US"]])
def test_one_country_is_required_and_unknown_codes_are_rejected(env, body):
    set_countries(env, ["CA", "KR"])

    assert set_countries(env, body).status_code in (400, 422)
    assert countries(env) == ["CA", "KR"]


def test_korea_alone_is_allowed(env):
    res = set_countries(env, ["KR"])

    assert res.status_code == 200
    assert res.json()["enabled_countries"] == ["KR"]
    assert res.json()["default_country"] == "KR"


def test_turning_korea_off_keeps_korean_data(env):
    run(
        env.db.accounts.insert_one(
            {"owner_id": env.user.id, "currency": "KRW", "country": "KR"}
        )
    )
    set_countries(env, ["CA", "KR"])
    set_countries(env, ["CA"])

    assert run(env.db.accounts.count_documents({"owner_id": env.user.id})) == 1


def test_switching_language_never_changes_countries(env):
    save_locales(env, ["en"])
    env.client.put("/api/settings/active-locale", json={"preferred_locale": "ko"})
    assert countries(env) == ["CA"]

    set_countries(env, ["CA", "KR"])
    env.client.put("/api/settings/active-locale", json={"preferred_locale": "en"})
    assert countries(env) == ["CA", "KR"]


def test_switching_language_keeps_korea_for_older_korean_documents(env):
    save_locales(env, ["ko"])
    env.client.put("/api/settings/active-locale", json={"preferred_locale": "en"})
    assert countries(env) == ["CA", "KR"]


def test_onboarding_does_not_turn_on_korea_from_korean_language(env):
    res = env.client.post(
        "/api/settings/onboarding/basics",
        json={"preferred_locales": ["ko", "en"], "ledger_start_date": "2026-11-01"},
    )
    assert res.status_code == 200, res.text
    assert res.json()["enabled_countries"] == ["CA"]
    assert res.json()["default_country"] == "CA"
    stored = run(env.db.user_settings.find_one({"owner_id": env.user.id}))
    assert stored["enabled_countries"] == ["CA"]
    assert stored["default_country"] == "CA"


def test_onboarding_saves_explicit_countries_and_default_country(env):
    res = env.client.post(
        "/api/settings/onboarding/basics",
        json={
            "preferred_locales": ["en"],
            "ledger_start_date": "2026-11-01",
            "enabled_countries": ["CA", "KR"],
            "default_country": "KR",
        },
    )
    assert res.status_code == 200, res.text
    assert res.json()["enabled_countries"] == ["CA", "KR"]
    assert res.json()["default_country"] == "KR"
    stored = run(env.db.user_settings.find_one({"owner_id": env.user.id}))
    assert stored["enabled_countries"] == ["CA", "KR"]
    assert stored["default_country"] == "KR"


def test_onboarding_rejects_default_country_outside_enabled(env):
    res = env.client.post(
        "/api/settings/onboarding/basics",
        json={
            "preferred_locales": ["en"],
            "ledger_start_date": "2026-11-01",
            "enabled_countries": ["CA"],
            "default_country": "KR",
        },
    )
    assert res.status_code in (400, 422)


def test_set_default_country_and_reject_outside_enabled(env):
    res = set_countries(env, ["CA", "KR"], default_country="KR")
    assert res.status_code == 200, res.text
    assert res.json()["enabled_countries"] == ["CA", "KR"]
    assert res.json()["default_country"] == "KR"

    # Keeping both countries without sending default_country preserves KR.
    res = set_countries(env, ["CA", "KR"])
    assert res.status_code == 200, res.text
    assert res.json()["default_country"] == "KR"

    # Explicitly choosing a default outside enabled_countries is rejected.
    bad = set_countries(env, ["CA"], default_country="KR")
    assert bad.status_code in (400, 422)
    assert settings_json(env)["default_country"] == "KR"

    # Unknown default_country code is rejected.
    unknown = set_countries(env, ["CA", "KR"], default_country="US")
    assert unknown.status_code in (400, 422)


def test_disabling_default_country_switches_default_to_remaining(env):
    set_countries(env, ["CA", "KR"], default_country="KR")
    assert settings_json(env)["default_country"] == "KR"

    res = set_countries(env, ["CA"])
    assert res.status_code == 200, res.text
    assert res.json()["enabled_countries"] == ["CA"]
    assert res.json()["default_country"] == "CA"
    stored = run(env.db.user_settings.find_one({"owner_id": env.user.id}))
    assert stored["default_country"] == "CA"


@pytest.mark.parametrize(
    "collection, doc",
    [
        ("transactions", {"currency": "KRW", "amount": 5000}),
        ("accounts", {"currency": "KRW", "name": "KB"}),
        ("accounts", {"currency": "USD", "country": "KR", "name": "Toss US"}),
        ("subscriptions", {"currency": "KRW", "name": "Coupang"}),
        ("holdings", {"currency": "KRW", "ticker": "005930.KS"}),
    ],
)
def test_lazy_migration_keeps_korea_for_english_user_with_krw_data(env, collection, doc):
    run(
        env.db.user_settings.insert_one(
            {
                "owner_id": env.user.id,
                "preferred_locale": "en",
                "preferred_locales": ["en"],
                "onboarding_personal_completed": True,
            }
        )
    )
    run(env.db[collection].insert_one({"owner_id": env.user.id, **doc}))

    first = settings_json(env)
    assert first["enabled_countries"] == ["CA", "KR"]
    assert first["default_country"] == "CA"

    # Running again is idempotent and persisted in MongoDB.
    second = settings_json(env)
    assert second["enabled_countries"] == ["CA", "KR"]
    assert second["default_country"] == "CA"

    stored = run(env.db.user_settings.find_one({"owner_id": env.user.id}))
    assert stored["enabled_countries"] == ["CA", "KR"]
    assert stored["default_country"] == "CA"

    # Once migrated, turning Korea off stays off even though KRW data remains.
    res = set_countries(env, ["CA"])
    assert res.status_code == 200
    assert settings_json(env)["enabled_countries"] == ["CA"]


def test_lazy_migration_english_user_without_krw_data_stays_ca_only(env):
    run(
        env.db.user_settings.insert_one(
            {
                "owner_id": env.user.id,
                "preferred_locale": "en",
                "preferred_locales": ["en"],
                "onboarding_personal_completed": True,
            }
        )
    )
    run(env.db.transactions.insert_one({"owner_id": env.user.id, "currency": "CAD", "amount": 12.5}))

    first = settings_json(env)
    second = settings_json(env)
    assert first["enabled_countries"] == ["CA"]
    assert first["default_country"] == "CA"
    assert second["enabled_countries"] == ["CA"]
    assert second["default_country"] == "CA"


def test_every_supported_country_can_be_turned_on(env):
    from app.models.user_settings import COUNTRY_ORDER

    res = set_countries(env, list(reversed(COUNTRY_ORDER)))

    assert res.status_code == 200, res.text
    assert res.json()["enabled_countries"] == list(COUNTRY_ORDER)
