"""Self-service account data export and account deletion endpoints."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.security import get_current_user
from app.database import get_database
from app.models.user import UserOut
from app.routers.auth import _clear_refresh_cookie
from app.services.user_data import (
    build_transactions_csv,
    build_user_export,
    delete_user_account,
)

router = APIRouter(prefix="/api/me", tags=["me"])


@router.get("/export")
async def export_my_data(
    format: Literal["json", "csv"] = Query(
        "json",
        description="json (all user data) | csv (transactions only)",
    ),
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
) -> Response:
    """Download everything the signed-in user owns as JSON, or transactions as CSV."""
    today = datetime.now(timezone.utc).date().isoformat()
    if format == "csv":
        csv_text = await build_transactions_csv(db, current_user)
        return Response(
            content=csv_text.encode("utf-8"),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": (
                    f'attachment; filename="pairpocket-transactions-{today}.csv"'
                ),
                "Cache-Control": "no-store",
            },
        )

    payload = await build_user_export(db, current_user)
    body = json.dumps(payload, ensure_ascii=False, indent=2)
    return Response(
        content=body.encode("utf-8"),
        media_type="application/json; charset=utf-8",
        headers={
            "Content-Disposition": (
                f'attachment; filename="pairpocket-export-{today}.json"'
            ),
            "Cache-Control": "no-store",
        },
    )


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def delete_my_account(
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
) -> Response:
    """Permanently delete the signed-in user's account and personal data."""
    await delete_user_account(db, current_user)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    _clear_refresh_cookie(response)
    return response
