"""User data export and atomic account deletion.

Collection inventory (every MongoDB collection in `backend/app`):
- `users`: export profile (excluding `google_tokens`); delete on account deletion.
- `user_settings`: export settings (excluding `gemini_api_key`); delete by `owner_id`.
- `accounts`, `transactions`, `subscriptions`, `subscription_occurrences`,
  `holdings`, `import_pending`:
    - export: caller's personal docs + caller's active shared docs (`owner_id == user.id`).
    - delete: delete personal docs (and any legacy ungrouped shared docs with
      `shared_group_id: None`). Shared docs belonging to a group with a remaining
      partner stay intact with their `shared_group_id`; if no other member remains
      in `users`, the orphaned group and its shared records are removed too.
- `account_defaults`:
    - export: caller's personal slots (`scope_key == f"personal:{user.id}"`).
    - delete: delete personal slots; shared slots stay for the remaining partner
      with `updated_by` anonymized to `None` when it pointed to the deleting user
      (or deleted if the group is completely orphaned).
- `notifications`:
    - export: `recipient_id == user.id`.
    - delete: delete `recipient_id == user.id`; anonymize `actor_name` to `""` on
      remaining notifications where `actor_id == user.id`.
- `invitations`:
    - export: sent/received/accepted by caller (excluding raw invite `token`).
    - delete: delete all pending and historical invitations involving caller.
- `ocr_logs`: export by `owner_id`; delete by `owner_id`.
- `audit_logs`: export by `owner_id`; delete by `owner_id`.
- `shared_groups`:
    - export: active group summary when currently linked.
    - delete: unlink via `archive_partnership_in_session` if actively linked;
      keep archived group while another member still exists in `users`, or delete
      if no other member remains.
- `auth_sessions`, `auth_login_codes`, `auth_pending_signups`:
    - export: excluded (session/auth secrets).
    - delete: delete all records belonging to the user.
- `auth_legacy_upgrades`, `stock_prices`:
    - global / non-user-identifying TTL or cache collections; untouched.
"""

from __future__ import annotations

import csv
import io
from datetime import date, datetime, timezone
from typing import Any

from bson import ObjectId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.transaction import AccountType
from app.models.user import UserOut
from app.services import db_transactions
from app.services.partnerships import archive_partnership_in_session
from app.services.sessions import LOGIN_CODES, PENDING_SIGNUPS, SESSIONS

LEDGER_COLLECTIONS: tuple[str, ...] = (
    "accounts",
    "transactions",
    "subscriptions",
    "subscription_occurrences",
    "holdings",
    "import_pending",
)

PERSONAL_ONLY_COLLECTIONS: tuple[str, ...] = (
    "user_settings",
    "ocr_logs",
    "audit_logs",
)

CSV_HEADERS: tuple[str, ...] = (
    "Date",
    "Ledger",
    "Type",
    "Amount",
    "Currency",
    "Merchant",
    "Category",
    "SubCategory",
    "Account",
    "CounterAccount",
    "Note",
)


def _serialize_value(value: Any) -> Any:
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for k, v in value.items():
            key = "id" if k == "_id" else k
            out[key] = _serialize_value(v)
        return out
    if isinstance(value, (list, tuple)):
        return [_serialize_value(item) for item in value]
    return value


def _caller_ledger_query(user: UserOut) -> dict[str, Any]:
    """Match only documents owned by the caller in personal or active shared ledger."""
    personal = {
        "owner_id": user.id,
        "account_type": {"$ne": AccountType.SHARED.value},
    }
    if not user.shared_group_id:
        return personal
    return {
        "$or": [
            personal,
            {
                "owner_id": user.id,
                "account_type": AccountType.SHARED.value,
                "shared_group_id": user.shared_group_id,
            },
        ]
    }


def _serialize_profile(doc: dict[str, Any] | None, user: UserOut) -> dict[str, Any]:
    if not doc:
        return {
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "picture": user.picture,
            "shared_group_id": user.shared_group_id,
        }
    return {
        "id": str(doc["_id"]),
        "email": doc.get("email"),
        "name": doc.get("name"),
        "picture": doc.get("picture"),
        "shared_group_id": doc.get("shared_group_id"),
        "terms_version": doc.get("terms_version"),
        "terms_agreed_at": _serialize_value(doc.get("terms_agreed_at")),
    }


def _serialize_settings(doc: dict[str, Any] | None) -> dict[str, Any] | None:
    if not doc:
        return None
    sanitized = {k: v for k, v in doc.items() if k != "gemini_api_key"}
    serialized = _serialize_value(sanitized)
    serialized["has_gemini_key"] = bool(str(doc.get("gemini_api_key") or "").strip())
    return serialized


def _serialize_invitation(doc: dict[str, Any]) -> dict[str, Any]:
    sanitized = {k: v for k, v in doc.items() if k != "token"}
    return _serialize_value(sanitized)


async def build_user_export(
    db: AsyncIOMotorDatabase, user: UserOut
) -> dict[str, Any]:
    """Collect every piece of data owned by `user` into a JSON-safe payload."""
    user_doc = await db["users"].find_one({"_id": ObjectId(user.id)})
    settings_doc = await db["user_settings"].find_one({"owner_id": user.id})

    ledger_query = _caller_ledger_query(user)
    accounts = await db["accounts"].find(ledger_query).sort("name", 1).to_list(None)
    transactions = (
        await db["transactions"]
        .find(ledger_query)
        .sort([("date", -1), ("_id", -1)])
        .to_list(None)
    )
    subscriptions = (
        await db["subscriptions"].find(ledger_query).sort("name", 1).to_list(None)
    )
    occurrences = (
        await db["subscription_occurrences"]
        .find(ledger_query)
        .sort("scheduled_date", -1)
        .to_list(None)
    )
    holdings = (
        await db["holdings"].find(ledger_query).sort("ticker", 1).to_list(None)
    )
    import_pending = (
        await db["import_pending"]
        .find(ledger_query)
        .sort("created_at", -1)
        .to_list(None)
    )

    account_defaults = (
        await db["account_defaults"]
        .find({"scope_key": f"personal:{user.id}"})
        .to_list(None)
    )
    notifications = (
        await db["notifications"]
        .find({"recipient_id": user.id})
        .sort("created_at", -1)
        .to_list(None)
    )

    email_lower = (user.email or "").lower()
    invite_clauses: list[dict[str, Any]] = [
        {"inviter_id": user.id},
        {"accepted_by": user.id},
    ]
    if email_lower:
        invite_clauses.append({"invitee_email": email_lower})
    invitations = (
        await db["invitations"]
        .find({"$or": invite_clauses})
        .sort("created_at", -1)
        .to_list(None)
    )

    ocr_logs = (
        await db["ocr_logs"]
        .find({"owner_id": user.id})
        .sort("timestamp", -1)
        .to_list(None)
    )
    audit_logs = (
        await db["audit_logs"]
        .find({"owner_id": user.id})
        .sort("timestamp", -1)
        .to_list(None)
    )

    shared_group: dict[str, Any] | None = None
    if user.shared_group_id:
        group_doc = await db["shared_groups"].find_one({"_id": user.shared_group_id})
        if group_doc:
            shared_group = {
                "id": str(group_doc["_id"]),
                "status": group_doc.get("status"),
                "created_at": _serialize_value(group_doc.get("created_at")),
                "shared_ledger_start_date": group_doc.get("shared_ledger_start_date"),
            }

    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "version": 1,
        "profile": _serialize_profile(user_doc, user),
        "settings": _serialize_settings(settings_doc),
        "shared_group": shared_group,
        "accounts": [_serialize_value(d) for d in accounts],
        "account_defaults": [_serialize_value(d) for d in account_defaults],
        "transactions": [_serialize_value(d) for d in transactions],
        "subscriptions": [_serialize_value(d) for d in subscriptions],
        "subscription_occurrences": [_serialize_value(d) for d in occurrences],
        "holdings": [_serialize_value(d) for d in holdings],
        "notifications": [_serialize_value(d) for d in notifications],
        "invitations": [_serialize_invitation(d) for d in invitations],
        "import_pending": [_serialize_value(d) for d in import_pending],
        "ocr_logs": [_serialize_value(d) for d in ocr_logs],
        "audit_logs": [_serialize_value(d) for d in audit_logs],
    }


def _format_tx_date(value: Any) -> str:
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, str):
        return value[:10]
    return ""


async def build_transactions_csv(db: AsyncIOMotorDatabase, user: UserOut) -> str:
    """Build a UTF-8 CSV (with BOM for spreadsheet apps) of caller's transactions."""
    ledger_query = _caller_ledger_query(user)
    transactions = (
        await db["transactions"]
        .find(ledger_query)
        .sort([("date", -1), ("_id", -1)])
        .to_list(None)
    )

    # Resolve account names from caller's personal accounts + active shared group.
    account_clauses: list[dict[str, Any]] = [
        {"owner_id": user.id, "account_type": {"$ne": AccountType.SHARED.value}}
    ]
    if user.shared_group_id:
        account_clauses.append(
            {
                "account_type": AccountType.SHARED.value,
                "shared_group_id": user.shared_group_id,
            }
        )
    accounts = await db["accounts"].find(
        {"$or": account_clauses}, {"_id": 1, "name": 1}
    ).to_list(None)
    account_names = {str(a["_id"]): a.get("name", "") for a in accounts}

    buffer = io.StringIO()
    buffer.write("\ufeff")
    writer = csv.writer(buffer, lineterminator="\r\n")
    writer.writerow(CSV_HEADERS)
    for tx in transactions:
        account_id = tx.get("account_id")
        counter_id = tx.get("counter_account_id")
        writer.writerow(
            [
                _format_tx_date(tx.get("date")),
                tx.get("account_type", AccountType.PERSONAL.value),
                tx.get("type", ""),
                tx.get("amount", ""),
                tx.get("currency", ""),
                tx.get("merchant") or "",
                tx.get("category") or "",
                tx.get("sub_category") or "",
                account_names.get(str(account_id), "") if account_id else "",
                account_names.get(str(counter_id), "") if counter_id else "",
                tx.get("note") or "",
            ]
        )
    return buffer.getvalue()


async def delete_shared_group_data(
    db: AsyncIOMotorDatabase, group_ids: list[str], *, session=None
) -> dict[str, int]:
    """Delete shared groups and their whole shared ledger; return deleted counts."""
    deleted: dict[str, int] = {}

    async def _delete_many(collection: str, query: dict[str, Any]) -> None:
        result = await db[collection].delete_many(query, session=session)
        deleted[collection] = deleted.get(collection, 0) + result.deleted_count

    shared_query = {
        "account_type": AccountType.SHARED.value,
        "shared_group_id": {"$in": group_ids},
    }
    for collection in LEDGER_COLLECTIONS:
        await _delete_many(collection, shared_query)
    await _delete_many(
        "account_defaults",
        {"scope_key": {"$in": [f"shared:{gid}" for gid in group_ids]}},
    )
    await _delete_many("notifications", {"shared_group_id": {"$in": group_ids}})
    await _delete_many("shared_groups", {"_id": {"$in": group_ids}})
    return deleted


async def delete_user_account(
    db: AsyncIOMotorDatabase, user: UserOut
) -> dict[str, int]:
    """Atomically unlink partner (if any), erase personal data, revoke sessions,
    and delete the user document inside a single MongoDB transaction.

    Shared ledger records stay intact with their `shared_group_id` whenever
    another partner still exists in `users`.
    """
    user_oid = ObjectId(user.id)

    async def _delete(session) -> dict[str, int]:
        user_doc = await db["users"].find_one({"_id": user_oid}, session=session)
        if user_doc is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found.",
            )

        deleted: dict[str, int] = {}

        async def _delete_many(collection: str, query: dict[str, Any]) -> None:
            result = await db[collection].delete_many(query, session=session)
            deleted[collection] = deleted.get(collection, 0) + result.deleted_count

        # 1. Unlink active partnership first via the existing unlink flow.
        active_group_id = user_doc.get("shared_group_id")
        if active_group_id:
            await archive_partnership_in_session(
                db, user.id, active_group_id, session=session
            )

        # 2. Identify any shared groups that no longer have any other live user.
        groups = (
            await db["shared_groups"]
            .find({"members": user.id}, session=session)
            .to_list(length=100)
        )
        orphaned_group_ids: list[str] = []
        for group in groups:
            other_oids = [
                ObjectId(m)
                for m in group.get("members", [])
                if m != user.id and ObjectId.is_valid(m)
            ]
            other_member_alive = (
                await db["users"].find_one(
                    {"_id": {"$in": other_oids}}, {"_id": 1}, session=session
                )
                is not None
                if other_oids
                else False
            )
            if not other_member_alive:
                orphaned_group_ids.append(group["_id"])

        # 3. Delete caller's personal ledger docs (never touching partner's shared ledger).
        personal_query = {
            "owner_id": user.id,
            "account_type": {"$ne": AccountType.SHARED.value},
        }
        ungrouped_legacy_shared_query = {
            "owner_id": user.id,
            "account_type": AccountType.SHARED.value,
            "shared_group_id": None,
        }
        personal_accounts = (
            await db["accounts"]
            .find(personal_query, {"_id": 1}, session=session)
            .to_list(length=None)
        )
        personal_account_ids = [str(a["_id"]) for a in personal_accounts]

        for collection in LEDGER_COLLECTIONS:
            await _delete_many(
                collection, {"$or": [personal_query, ungrouped_legacy_shared_query]}
            )

        # Clean up completely orphaned shared groups (when both partners are gone).
        if orphaned_group_ids:
            counts = await delete_shared_group_data(
                db, orphaned_group_ids, session=session
            )
            for collection, count in counts.items():
                deleted[collection] = deleted.get(collection, 0) + count

        # 4. Delete personal account defaults; anonymize updated_by on kept shared slots.
        default_clauses: list[dict[str, Any]] = [
            {"scope_key": f"personal:{user.id}"},
            {"owner_id": user.id, "account_type": {"$ne": AccountType.SHARED.value}},
        ]
        if personal_account_ids:
            default_clauses.append(
                {
                    "account_id": {"$in": personal_account_ids},
                    "account_type": {"$ne": AccountType.SHARED.value},
                }
            )
        await _delete_many("account_defaults", {"$or": default_clauses})
        await db["account_defaults"].update_many(
            {"updated_by": user.id, "account_type": AccountType.SHARED.value},
            {"$set": {"updated_by": None}},
            session=session,
        )

        # 5. Delete personal-only collections.
        for collection in PERSONAL_ONLY_COLLECTIONS:
            await _delete_many(collection, {"owner_id": user.id})

        # 6. Delete user's notifications; anonymize actor_name on partner notifications.
        await _delete_many("notifications", {"recipient_id": user.id})
        await db["notifications"].update_many(
            {"actor_id": user.id},
            {"$set": {"actor_name": ""}},
            session=session,
        )

        # 7. Clean up all invitations (pending and historical) involving this user.
        email_lower = (user_doc.get("email") or "").lower()
        invite_clauses: list[dict[str, Any]] = [
            {"inviter_id": user.id},
            {"accepted_by": user.id},
        ]
        if email_lower:
            invite_clauses.append({"invitee_email": email_lower})
        await _delete_many("invitations", {"$or": invite_clauses})

        # 8. Revoke all sessions and pending auth tokens.
        await _delete_many(SESSIONS, {"user_id": user.id})
        await _delete_many(LOGIN_CODES, {"user_id": user.id})
        pending_clauses: list[dict[str, Any]] = []
        if user_doc.get("google_id"):
            pending_clauses.append({"profile.google_id": user_doc["google_id"]})
        if user_doc.get("email"):
            pending_clauses.append({"profile.email": user_doc["email"]})
        if pending_clauses:
            await _delete_many(PENDING_SIGNUPS, {"$or": pending_clauses})

        # 9. Delete the user document last.
        result = await db["users"].delete_one({"_id": user_oid}, session=session)
        deleted["users"] = result.deleted_count
        return deleted

    return await db_transactions.run_in_transaction(db, _delete)
