"""Try-it-out guest accounts: sample data, no Google sign-in, gone after GUEST_DAYS.

A guest starts alone with the demo month of partner "a" (app/services/
staging_demo.py). Choosing to link a partner adds a demo partner, its data and
a shared ledger. Nothing carries over to a real account: signing up is an
ordinary new Google sign-up that starts empty at onboarding. The daily cron
deletes guests whose time ran out, with everything they own
(delete_user_account).
"""

from __future__ import annotations

import secrets
from datetime import date, datetime, timedelta

from bson import ObjectId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.user import CURRENT_TERMS_VERSION, UserOut
from app.services import staging_demo
from app.services.user_data import delete_user_account

GUEST_DAYS = 7
LOCALES = ("ko", "en")


def _user_out(doc: dict) -> UserOut:
    return UserOut(
        id=str(doc["_id"]),
        google_id=doc["google_id"],
        email=doc["email"],
        name=doc["name"],
        picture=doc.get("picture"),
        shared_group_id=doc.get("shared_group_id"),
        is_guest=bool(doc.get("is_guest")),
    )


async def _insert_guest_user(
    db: AsyncIOMotorDatabase, locale: str, expires_at: datetime, guest_of: str | None
) -> UserOut:
    tag = secrets.token_hex(8)
    now = datetime.utcnow()
    doc = {
        "google_id": f"guest:{tag}",
        # example.com never receives mail, and guests are kept from sending any.
        "email": f"guest-{tag}@example.com",
        "name": "Guest",
        "picture": None,
        "shared_group_id": None,
        "is_guest": True,
        "guest_expires_at": expires_at,
        "terms_version": CURRENT_TERMS_VERSION,
        "terms_agreed_at": now,
        "created_at": now,
    }
    if guest_of:
        doc["guest_of"] = guest_of
    doc["_id"] = (await db["users"].insert_one(doc)).inserted_id
    user_id = str(doc["_id"])
    await db["user_settings"].insert_one(
        {
            "owner_id": user_id,
            "merchants": [],
            "institutions": [],
            "custom_categories": {"expense": {}, "income": {}},
            "category_colors": {},
            "preferred_locale": locale,
            "preferred_locales": [locale],
            "onboarding_personal_completed": True,
            "onboarding_personal_step": 0,
            "ledger_start_date": date.today().replace(day=1).isoformat(),
        }
    )
    return _user_out(doc)


async def create_guest(db: AsyncIOMotorDatabase, locale: str) -> str:
    """A new guest with its own sample month; return the user id."""
    expires_at = datetime.utcnow() + timedelta(days=GUEST_DAYS)
    guest = await _insert_guest_user(db, locale, expires_at, None)
    await staging_demo.seed_couple(db, [guest], locale, owners=("a",))
    return guest.id


async def add_demo_partner(db: AsyncIOMotorDatabase, guest: UserOut) -> None:
    """Link the guest with a demo partner and fill the partner's and the shared
    ledger's sample data."""
    if guest.shared_group_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Already linked.")
    doc = await db["users"].find_one({"_id": ObjectId(guest.id)})
    settings = await db["user_settings"].find_one({"owner_id": guest.id}) or {}
    locale = settings.get("preferred_locale")
    locale = locale if locale in LOCALES else "en"
    partner = await _insert_guest_user(db, locale, doc["guest_expires_at"], guest.id)
    await staging_demo.link_couple(db, [guest.id, partner.id])
    linked = _user_out(await db["users"].find_one({"_id": ObjectId(guest.id)}))
    partner = _user_out(await db["users"].find_one({"_id": ObjectId(partner.id)}))
    await staging_demo.seed_couple(db, [linked, partner], locale, owners=("b", "shared"))


async def delete_expired_guests(db: AsyncIOMotorDatabase) -> int:
    """Delete every guest (and demo partner) whose time ran out; return how many."""
    expired = await db["users"].find(
        {"is_guest": True, "guest_expires_at": {"$lte": datetime.utcnow()}}
    ).to_list(None)
    for doc in expired:
        await delete_user_account(db, _user_out(doc))
    return len(expired)
