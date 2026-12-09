"""Try-it-out guest accounts: sample data, no Google sign-in, gone after GUEST_DAYS.

A guest starts alone with the demo month of partner "a" (app/services/
staging_demo.py). Choosing to link a partner adds a demo partner, its data and
a shared ledger. Signing up with a new Google account turns the guest into a
real account in place: its own data stays, the demo partners and every shared
ledger they had with the guest are deleted. The daily cron deletes guests whose
time ran out, with everything they own (delete_user_account).
"""

from __future__ import annotations

import secrets
from datetime import date, datetime, timedelta

from bson import ObjectId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.user import CURRENT_TERMS_VERSION, UserOut
from app.services import staging_demo
from app.services.partnerships import archive_partnership
from app.services.user_data import delete_shared_group_data, delete_user_account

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


async def convert_guest(db: AsyncIOMotorDatabase, guest_id: str, profile: dict) -> bool:
    """Turn a guest into a real account in place; False if it is no guest (any more).

    `profile` holds the Google fields and terms agreement to store. The guest's
    own data stays; the demo partners, their data and every shared ledger the
    guest had with them are deleted.
    """
    if not ObjectId.is_valid(guest_id):
        return False
    doc = await db["users"].find_one({"_id": ObjectId(guest_id), "is_guest": True})
    if doc is None:
        return False
    if doc.get("shared_group_id"):
        await archive_partnership(db, _user_out(doc))

    group_ids = [
        g["_id"]
        async for g in db["shared_groups"].find({"members": guest_id}, {"_id": 1})
    ]
    shared_accounts = [
        str(a["_id"])
        async for a in db["accounts"].find(
            {"shared_group_id": {"$in": group_ids}, "account_type": "shared"},
            {"_id": 1},
        )
    ]
    # Moves from the guest's own accounts into the demo shared ledger go too.
    await db["transactions"].delete_many(
        {"owner_id": guest_id, "counter_account_id": {"$in": shared_accounts}}
    )
    async for partner in db["users"].find({"guest_of": guest_id, "is_guest": True}):
        await delete_user_account(db, _user_out(partner))
    await delete_shared_group_data(db, group_ids)

    await db["users"].update_one(
        {"_id": doc["_id"]},
        {"$set": profile, "$unset": {"is_guest": "", "guest_expires_at": ""}},
    )
    return True


async def delete_expired_guests(db: AsyncIOMotorDatabase) -> int:
    """Delete every guest (and demo partner) whose time ran out; return how many."""
    expired = await db["users"].find(
        {"is_guest": True, "guest_expires_at": {"$lte": datetime.utcnow()}}
    ).to_list(None)
    for doc in expired:
        await delete_user_account(db, _user_out(doc))
    return len(expired)
