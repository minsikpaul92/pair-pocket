import json
from datetime import timezone
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from motor.motor_asyncio import AsyncIOMotorDatabase
from bson import ObjectId

from app.config import get_settings
from app.core.rate_limit import enforce_ai_upload_limits, get_ai_daily_usage
from app.core.security import get_current_user, reject_guest
from app.core.uploads import read_capped
from app.database import get_database
from app.models.user import UserOut
from app.models.ocr_log import OCRLogOut, FeedbackUpdateBody, LinkTransactionBody
from app.services.ai import (
    ONBOARDING_STEPS,
    parse_files_in_batches,
    parse_onboarding_screenshots,
    parse_onboarding_screenshots_stream,
    parse_receipt_or_statement_stream,
    parse_receipt_items,
)

router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.post("/parse", dependencies=[Depends(reject_guest)])
async def parse_receipts_or_statements(
    files: list[UploadFile] = File(...),
    flow_type: str = Query("expense", description="expense | income"),
    retry_count: int = Query(0, description="Retry count for model escalation"),
    force_model: str | None = Query(None, description="Force specific Gemini model"),
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    prepared: list[tuple[bytes, str, str]] = []
    errors: list[str] = []
    normalized_flow = flow_type.strip().lower()
    if normalized_flow not in ("expense", "income"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="flow_type must be expense or income",
        )
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one file is required",
        )
    settings = get_settings()
    if len(files) > settings.ai_parse_max_files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="errors.tooManyFiles",
        )

    await enforce_ai_upload_limits(
        db,
        current_user.id,
        file_count=len(files),
        file_names=[f.filename or "file" for f in files],
    )

    for file in files:
        content_type = file.content_type or "image/jpeg"
        if not (content_type.startswith("image/") or content_type == "application/pdf"):
            errors.append(
                f"지원하지 않는 파일 형식입니다 ({file.filename}): {content_type}"
            )
            continue
        content = await read_capped(file, settings.ai_upload_max_bytes)
        prepared.append((content, content_type, file.filename or "file"))

    outcomes = await parse_files_in_batches(
        db,
        current_user.id,
        prepared,
        flow_type=normalized_flow,
        retry_count=retry_count,
        force_model=force_model,
    )
    results = []
    for item in outcomes:
        if "error" in item:
            errors.append(
                f"파일 분석 중 오류 발생 ({item['file_name']}): {item['error']}"
            )
            continue
        parsed = item["result"]
        parsed["file_name"] = item["file_name"]
        results.append(parsed)

    if errors and not results:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="; ".join(errors)
        )

    return {
        "status": "success",
        "results": results,
        "errors": errors if errors else None,
    }


@router.post("/parse-items", dependencies=[Depends(reject_guest)])
async def parse_items_endpoint(
    file: UploadFile = File(...),
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    content_type = file.content_type or "image/jpeg"
    if not (content_type.startswith("image/") or content_type == "application/pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"지원하지 않는 파일 형식입니다: {content_type}",
        )
    settings = get_settings()
    await enforce_ai_upload_limits(
        db, current_user.id, file_count=1, file_names=[file.filename or "file"]
    )
    content = await read_capped(file, settings.ai_upload_max_bytes)
    items = await parse_receipt_items(
        db, current_user.id, content, content_type, file.filename or "file"
    )
    return {"status": "success", "items": items}


@router.post("/parse-stream", dependencies=[Depends(reject_guest)])
async def parse_receipts_or_statements_stream(
    file: UploadFile = File(...),
    flow_type: str = Query("expense", description="expense | income"),
    retry_count: int = Query(0, description="Retry count for model escalation"),
    force_model: str | None = Query(None, description="Force specific Gemini model"),
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    content_type = file.content_type or "image/jpeg"
    if not (content_type.startswith("image/") or content_type == "application/pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"지원하지 않는 파일 형식입니다: {content_type}",
        )
    normalized_flow = flow_type.strip().lower()
    if normalized_flow not in ("expense", "income"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="flow_type must be expense or income",
        )
    settings = get_settings()
    await enforce_ai_upload_limits(
        db, current_user.id, file_count=1, file_names=[file.filename or "file"]
    )
    content = await read_capped(file, settings.ai_upload_max_bytes)

    async def sse_generator():
        try:
            async for update in parse_receipt_or_statement_stream(
                db,
                current_user.id,
                content,
                content_type,
                file.filename,
                flow_type=normalized_flow,
                retry_count=retry_count,
                force_model=force_model,
            ):
                yield f"data: {json.dumps(update)}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'event': 'error', 'reason': 'failed', 'error': str(e)})}\n\n"

    return StreamingResponse(sse_generator(), media_type="text/event-stream")


@router.post("/onboarding-parse", dependencies=[Depends(reject_guest)])
async def parse_onboarding_step_screenshots(
    step: str = Query(..., description="assets | subscriptions | brokerage"),
    files: list[UploadFile] = File(...),
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    if step not in ONBOARDING_STEPS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"step must be one of: {', '.join(ONBOARDING_STEPS)}",
        )
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one image is required",
        )
    settings = get_settings()

    # Setup screenshots run on the user's own key: no photo or hourly cap.
    await enforce_ai_upload_limits(db, current_user.id, count_uploads=False)

    prepared: list[tuple[bytes, str, str]] = []
    for file in files:
        content_type = file.content_type or "image/jpeg"
        if not content_type.startswith("image/"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file type ({file.filename}): {content_type}",
            )
        content = await read_capped(file, settings.ai_upload_max_bytes)
        prepared.append((content, content_type, file.filename or "image.jpg"))

    try:
        result = await parse_onboarding_screenshots(db, current_user.id, step, prepared)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        ) from e
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        ) from e

    return {"status": "success", **result}


@router.post("/onboarding-parse-stream", dependencies=[Depends(reject_guest)])
async def parse_onboarding_step_screenshots_stream(
    step: str = Query(..., description="assets | subscriptions | brokerage"),
    files: list[UploadFile] = File(...),
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    if step not in ONBOARDING_STEPS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"step must be one of: {', '.join(ONBOARDING_STEPS)}",
        )
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one image is required",
        )
    settings = get_settings()

    # Setup screenshots run on the user's own key: no photo or hourly cap.
    await enforce_ai_upload_limits(db, current_user.id, count_uploads=False)

    prepared: list[tuple[bytes, str, str]] = []
    for file in files:
        content_type = file.content_type or "image/jpeg"
        if not content_type.startswith("image/"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file type ({file.filename}): {content_type}",
            )
        content = await read_capped(file, settings.ai_upload_max_bytes)
        prepared.append((content, content_type, file.filename or "image.jpg"))

    async def sse_generator():
        try:
            async for update in parse_onboarding_screenshots_stream(
                db, current_user.id, step, prepared
            ):
                yield f"data: {json.dumps(update)}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'event': 'error', 'error': str(e)})}\n\n"

    return StreamingResponse(sse_generator(), media_type="text/event-stream")


def _error_code(message: str | None) -> str | None:
    """Reason for a failed scan that was not refused by a cap."""
    if not message:
        return None
    lowered = message.lower()
    if any(w in lowered for w in ("timeout", "timed out", "connect", "network", "dns")):
        return "network"
    return "other"


def _serialize_log(
    doc: dict, transaction_id: str | None = None, deleted: bool = False
) -> dict:
    return {
        "id": str(doc["_id"]),
        # Mongo returns naive UTC; mark it so the browser converts to local time.
        "timestamp": doc["timestamp"].replace(tzinfo=timezone.utc),
        "file_name": doc["file_name"],
        # The model stays in the database for us, but the app never shows it.
        "ai_used": bool(doc.get("model_used")),
        "error_code": doc.get("error_code") or _error_code(doc.get("error_message")),
        "parsed_data": doc.get("parsed_data"),
        "feedback": doc.get("feedback"),
        "status": doc.get("status"),
        "error_message": doc.get("error_message"),
        "owner_id": doc["owner_id"],
        "transaction_id": transaction_id,
        "deleted": deleted,
    }


@router.get("/logs", response_model=list[OCRLogOut])
async def list_ocr_logs(
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    cursor = (
        db["ocr_logs"]
        .find({"owner_id": current_user.id})
        .sort("timestamp", -1)
        .limit(50)
    )
    logs = await cursor.to_list(length=50)
    # Only point at transactions that still exist; a scan whose entry is gone shows as deleted.
    linked = {tid for log in logs for tid in log.get("transaction_ids", []) if ObjectId.is_valid(tid)}
    existing = {
        str(d["_id"])
        async for d in db["transactions"].find(
            {"_id": {"$in": [ObjectId(t) for t in linked]}}, {"_id": 1}
        )
    } if linked else set()
    out = []
    for log in logs:
        ids = log.get("transaction_ids", [])
        live = next((t for t in ids if t in existing), None)
        out.append(_serialize_log(log, live, deleted=bool(ids) and live is None))
    return out


@router.get("/usage")
async def ai_usage(
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await get_ai_daily_usage(db, current_user.id)


@router.patch("/logs/{log_id}/transaction")
async def link_ocr_log_transaction(
    log_id: str,
    body: LinkTransactionBody,
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Record which transaction was saved from this scan."""
    if not ObjectId.is_valid(log_id) or not ObjectId.is_valid(body.transaction_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid ID")
    result = await db["ocr_logs"].update_one(
        {"_id": ObjectId(log_id), "owner_id": current_user.id},
        {"$addToSet": {"transaction_ids": body.transaction_id}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Log not found")
    return {"status": "success"}


@router.patch("/logs/{log_id}/feedback")
async def update_ocr_log_feedback(
    log_id: str,
    body: FeedbackUpdateBody,
    current_user: UserOut = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    # Validate feedback type
    if body.feedback not in [None, "thumbs_up", "thumbs_down"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Feedback must be 'thumbs_up', 'thumbs_down', or null",
        )

    try:
        oid = ObjectId(log_id)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid log ID"
        )

    log_doc = await db["ocr_logs"].find_one({"_id": oid})
    if not log_doc:
        raise HTTPException(
            status_code=(
                status.HTTP_444_NOT_FOUND
                if hasattr(status, "HTTP_444_NOT_FOUND")
                else 404
            ),
            detail="Log not found",
        )

    if log_doc["owner_id"] != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Access denied"
        )

    await db["ocr_logs"].update_one({"_id": oid}, {"$set": {"feedback": body.feedback}})
    return {"status": "success"}
