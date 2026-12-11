import asyncio
import base64
import logging
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Any, AsyncIterator, Iterable, Sequence, TypeVar
from zoneinfo import ZoneInfo

import httpx
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config import get_settings
from app.core.crypto import decrypt_secret, encrypt_secret, is_encrypted
from app.services.receipt_nebius import MODEL as NEBIUS_MODEL, pdf_pages, scan_images, scan_receipt

logger = logging.getLogger(__name__)

# Shared by Smart Import multi-file and onboarding screenshot batches.
IMAGE_BATCH_SIZE = 3
BATCH_DELAY_SECONDS = 1.0

T = TypeVar("T")


def iter_batches(items: Sequence[T], size: int = IMAGE_BATCH_SIZE) -> Iterable[list[T]]:
    """Yield consecutive batches of `size` (default 3) for import/onboarding uploads."""
    if size < 1:
        raise ValueError("batch size must be >= 1")
    for i in range(0, len(items), size):
        yield list(items[i : i + size])


def _receipt_prompt(flow_type: str = "expense") -> str:
    flow = (flow_type or "expense").strip().lower()
    if flow not in ("expense", "income"):
        flow = "expense"

    if flow == "income":
        role = "income"
        pairs = (
            "For category and sub_category, map them STRICTLY to one of the following valid income pairs:\n"
            "- Category: '급여' -> sub_category must be exactly one of: '급여', '주급(Bi-weekly)', '보너스/상여'\n"
            "- Category: '부수입' -> sub_category must be exactly one of: '파트타임', '부업', '중고거래', '팁(Tip)'\n"
            "- Category: '정산' -> sub_category must be exactly: 'N빵 정산/환급'\n"
            "- Category: '금융/기타' -> sub_category must be exactly one of: "
            "'투자 배당금', '은행 이자', '정부 환급금(HST/Tax Refund)', '캐시백/리워드', '비용 환급', '기타 수입'\n"
            "Ignore expense receipts; only extract income / deposit / payroll / refund style amounts.\n"
        )
        merchant_hint = (
            "If the payer/source cannot be identified, set merchant to a logical fallback "
            "like '급여', '환급', or '이자'.\n"
        )
        items_hint = (
            "For income slips, items may be empty. Only include line items when the document "
            "clearly lists income line components.\n"
        )
    else:
        role = "expense"
        pairs = (
            "For category and sub_category, map them STRICTLY to one of the following valid expense pairs:\n"
            "- Category: '식비' -> sub_category must be exactly one of: '식재료/장보기', '외식/배달', '카페/간식', '술'\n"
            "- Category: '주거/통신' -> sub_category must be exactly one of: '월세/모기지', '관리비/공과금', '인터넷', '휴대폰', '가정 정비'\n"
            "- Category: '교통/차량' -> sub_category must be exactly one of: '대중교통', '택시/우버', '유류비/충전', '차량 유지', '주차/통행료'\n"
            "- Category: '생활/쇼핑' -> sub_category must be exactly one of: '생필품', '의류/잡화', '미용/뷰티', '반려동물', '전자기기', '육아/자녀'\n"
            "- Category: '건강/의료' -> sub_category must be exactly one of: '병원/약국', '운동/헬스', '영양제'\n"
            "- Category: '문화/취미' -> sub_category must be exactly one of: '문화 생활', '취미/엔터', '정기 구독', '여행/숙박'\n"
            "- Category: '교육' -> sub_category must be exactly one of: '학비/등록금', '학교 수수료', '교재/강의', '학원/교육'\n"
            "- Category: '경조사/선물' -> sub_category must be exactly one of: '경조사비', '선물/기념일', '모임/회비', '기부/후원'\n"
            "- Category: '금융/세금' -> sub_category must be exactly one of: '세금', '보험', '카드 이자', '수수료/연회비'\n"
            "- Category: '기타' -> sub_category must be exactly: '기타'\n"
            "Taxes go to '금융/세금' -> '세금'; insurance premiums go to '금융/세금' -> '보험'; "
            "card interest charges go to '금융/세금' -> '카드 이자'; returned-payment, late, annual and conversion fees go to '금융/세금' -> '수수료/연회비'. "
            "Tuition, school fees, coursebooks, and academies/tutoring go to '교육'; software and streaming subscriptions go to '문화/취미' -> '정기 구독'; "
            "phone plans go to '주거/통신' -> '휴대폰'; childcare/kids purchases go to '생활/쇼핑' -> '육아/자녀'; "
            "donations/charity go to '경조사/선물' -> '기부/후원'; alcohol (e.g. LCBO) goes to '식비' -> '술'.\n"
            "Ignore income/payroll documents; only extract purchase / bill / payment expenses.\n"
        )
        merchant_hint = (
            "If the merchant/business name cannot be identified from the document, set the merchant field "
            "to a logical category-based fallback name like '외식' (for restaurants), '장보기' (for groceries), "
            "or '쇼핑' (for retail/shopping).\n"
        )
        items_hint = (
            "If it is a single receipt, extract all individual items (sub-items/line items) from the receipt, "
            "including original item name, standardized Korean item name (e.g. 수박, 소고기, 우유, 화장지) for price tracking, "
            "quantity, unit (e.g. 개, lb, kg, bag) or null, unit_price, and total_price.\n"
            "For Canadian receipts: extract subtotal (pre-tax), tax_amount (HST/GST/PST), tip_amount if shown, tip_percent if shown, "
            "and amount as the final total paid. Line item unit_price should be pre-tax when the receipt shows it; "
            "otherwise use the printed line total divided by quantity.\n"
            "DISCOUNT / COUPON / POINTS RULE: When a receipt shows instant savings, coupons, promo discounts, or redeemed points "
            "(e.g. Costco 'INSTANT SAVINGS', a '-45.00' coupon applied to a '$180.00' subtotal resulting in '$135.00' total paid), "
            "'amount' MUST be the actual net total paid after all discounts, coupons, and redeemed points (NEVER the pre-discount subtotal).\n"
            "Line item parsing rules: each row must align to columns name | standardized_name | quantity | unit | unit_price | total_price. "
            "standardized_name is a normalized product label for cross-store price comparison (same meat cut at different stores).\n"
            "VISIBLE-ONLY FALLBACK RULE: If the receipt or card slip does NOT explicitly list subtotal, tax, or tip line items (e.g. only a single total amount is printed), "
            "extract ONLY what is visibly printed on the document. Do NOT invent, hallucinate, or force estimated tax/tip amounts if they are not printed.\n"
            "ZERO-TAX RULE: If the receipt explicitly shows 0.00 tax, zero HST/GST, or lists zero-rated/tax-exempt grocery items, extract tax_amount as exactly 0.00. Do NOT force a non-zero tax."
        )

    today_str = datetime.now().strftime("%Y-%m-%d")
    current_year = datetime.now().year

    date_instruction = (
        f"FLEXIBLE & CONTEXTUAL DATE PARSING INSTRUCTIONS:\n"
        f"- Always output transaction date in standard ISO format YYYY-MM-DD.\n"
        f"- Read the receipt document holistically. Use printed date headers, transaction timestamps, payment approval lines, and month names (e.g. JAN, FEB, MAR, APR, MAY, JUN, JUL, AUG, SEP, OCT, NOV, DEC, or 01..12) to deduce the exact date.\n"
        f"- ALWAYS preserve the actual year printed on the receipt (e.g. 2024, 2025, 2026, or 2-digit 24, 25, 26). Do NOT override explicit printed years with the current year.\n"
        f"- Disambiguate Month vs Day intelligently using visual and numerical context:\n"
        f"  * Any number greater than 12 must be the Day or Year (e.g., in '07/15/2025', 15 is Day -> 2025-07-15; in '25.11.07', 25 is Year 2025 -> 2025-11-07).\n"
        f"  * Pay attention to text month names (e.g., 'NOV 07, 2025' or '07-NOV-2025' -> 2025-11-07).\n"
        f"  * Separate date from timestamps (e.g. '2025-11-07 14:32:05' -> date is 2025-11-07).\n"
        f"- Only if NO year is printed on the receipt at all (e.g., 'AUG 02 14:30'), infer the year using current reference date {today_str}.\n"
        f"- If NO date is printed anywhere, output an empty string for the date. Never guess or invent a date.\n"
    )

    return (
        f"You are an expert {role} parser for PairPocket. Analyze the provided receipt image or financial statement PDF.\n"
        "Determine if the document is a single receipt or a statement containing multiple transactions.\n"
        f"{date_instruction}\n"
        "Extract the transaction details and return them in JSON format matching the response schema.\n"
        "For currency, determine if it is Canadian Dollars (CAD), South Korean Won (KRW) or US Dollars (USD). Default to CAD if unsure.\n"
        f"{merchant_hint}"
        f"{pairs}"
        "Do NOT use any other categories or sub_categories.\n"
        f"{items_hint}"
    )


def _receipt_response_schema() -> dict[str, Any]:
    return {
        "type": "OBJECT",
        "properties": {
            "is_statement": {
                "type": "BOOLEAN",
                "description": "True if the document is a statement containing multiple separate transactions, False if it is a single receipt.",
            },
            "transactions": {
                "type": "ARRAY",
                "description": "If is_statement is True, list all parsed transactions from the statement. If is_statement is False, this array should contain exactly one object representing the receipt's total.",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "date": {
                            "type": "STRING",
                            "description": "Transaction date in YYYY-MM-DD format based on critical date parsing rules.",
                        },
                        "amount": {
                            "type": "NUMBER",
                            "description": "Actual net total paid after discounts, coupons, redeemed points, tax, and tip.",
                        },
                        "subtotal": {
                            "type": "NUMBER",
                            "description": "Pre-tax subtotal when shown on receipt.",
                        },
                        "tax_amount": {
                            "type": "NUMBER",
                            "description": "Total tax (HST/GST/PST) when shown.",
                        },
                        "tip_amount": {
                            "type": "NUMBER",
                            "description": "Tip/gratuity when shown.",
                        },
                        "tip_percent": {
                            "type": "NUMBER",
                            "description": "Tip percentage when shown.",
                        },
                        "currency": {
                            "type": "STRING",
                            "description": "CAD, KRW, or USD.",
                        },
                        "merchant": {
                            "type": "STRING",
                            "description": "Name of the merchant / business.",
                        },
                        "category": {
                            "type": "STRING",
                            "description": "Mapped category name.",
                        },
                        "sub_category": {
                            "type": "STRING",
                            "description": "Suggested subcategory name.",
                        },
                        "items": {
                            "type": "ARRAY",
                            "description": "List of individual purchased items on the receipt (only for single receipts; leave empty for statements).",
                            "items": {
                                "type": "OBJECT",
                                "properties": {
                                    "name": {
                                        "type": "STRING",
                                        "description": "Original item name.",
                                    },
                                    "standardized_name": {
                                        "type": "STRING",
                                        "description": "Standardized simple Korean item name (e.g. 수박, 소고기, 우유, 화장지) for price tracking.",
                                    },
                                    "quantity": {
                                        "type": "NUMBER",
                                        "description": "Quantity purchased. Can be fractional for weighted items (e.g., 2.5).",
                                    },
                                    "unit": {
                                        "type": "STRING",
                                        "description": "Unit of measurement (e.g. 개, lb, kg, bag) or null.",
                                    },
                                    "unit_price": {
                                        "type": "NUMBER",
                                        "description": "Unit price.",
                                    },
                                    "total_price": {
                                        "type": "NUMBER",
                                        "description": "Total price for this line item.",
                                    },
                                },
                                "required": [
                                    "name",
                                    "total_price",
                                ],
                            },
                        },
                    },
                    "required": [
                        "date",
                        "amount",
                        "currency",
                        "merchant",
                        "category",
                        "sub_category",
                    ],
                },
            },
        },
        "required": ["is_statement", "transactions"],
    }


def _items_only_prompt() -> str:
    return (
        "You are an expert receipt line-item parser for PairPocket.\n"
        "Focus EXCLUSIVELY and deeply on extracting EVERY single purchased item, product, dish, or fee listed in the receipt or statement image for this transaction.\n"
        "Do not miss any items, even if printed in small or faint text.\n"
        "For each line item:\n"
        "- name: Original exact item name printed on receipt\n"
        "- standardized_name: Standardized simple Korean product label (e.g. 수박, 소고기, 우유, 계란, 라면, 아메리카노, 샌드위치) for price tracking\n"
        "- quantity: Quantity purchased (default to 1 if unlisted)\n"
        "- unit: Unit of measurement (e.g. 개, lb, kg, bag, pack) or null\n"
        "- unit_price: Unit price (if unlisted, compute total_price / quantity)\n"
        "- total_price: Line item total price\n"
        "Return a JSON object containing an 'items' array matching the response schema."
    )


def _items_only_response_schema() -> dict[str, Any]:
    return {
        "type": "OBJECT",
        "properties": {
            "items": {
                "type": "ARRAY",
                "description": "Extracted list of line items from the receipt.",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "name": {"type": "STRING"},
                        "standardized_name": {"type": "STRING"},
                        "quantity": {"type": "NUMBER"},
                        "unit": {"type": "STRING"},
                        "unit_price": {"type": "NUMBER"},
                        "total_price": {"type": "NUMBER"},
                    },
                    "required": ["name", "total_price"],
                },
            }
        },
        "required": ["items"],
    }


# The model drops rows when it gets several pages at once (14 of 22 on a test statement with 3
# pages, 21 of 22 with 1), so each page is its own call, a few at a time.
PAGES_PER_CALL = 1
CONCURRENT_CALLS = 3


async def _scan_pages(
    file_bytes: bytes, mime_type: str, prompt: str, schema: dict
) -> AsyncIterator[dict[str, Any]]:
    """Read a file a page at a time. Yields a progress event as each call finishes, then the
    result with the lists the model returned for each page joined in page order."""
    pages = (
        await asyncio.to_thread(pdf_pages, file_bytes)
        if mime_type == "application/pdf"
        else [file_bytes]
    )
    groups = [pages[i : i + PAGES_PER_CALL] for i in range(0, len(pages), PAGES_PER_CALL)]
    gate = asyncio.Semaphore(CONCURRENT_CALLS)

    async def read(group: list[bytes]) -> dict:
        async with gate:
            return await scan_images(group, prompt, schema)

    tasks = [asyncio.ensure_future(read(g)) for g in groups]
    yield {"event": "progress", "done": 0, "total": len(groups)}
    try:
        for done, finished in enumerate(asyncio.as_completed(tasks), 1):
            await finished
            yield {"event": "progress", "done": done, "total": len(groups)}
    finally:
        for task in tasks:
            task.cancel()
    merged: dict[str, Any] = {}
    for task in tasks:
        for key, value in task.result().items():
            if isinstance(value, list):
                merged.setdefault(key, []).extend(value)
            else:
                merged[key] = merged.get(key) or value
    yield {"event": "result", "result": merged}


async def _final(events: AsyncIterator[dict[str, Any]]) -> dict[str, Any]:
    async for event in events:
        if event["event"] == "result":
            return event["result"]
    raise RuntimeError("scan produced no result")


async def parse_receipt_items(
    db: AsyncIOMotorDatabase,
    owner_id: str,
    file_bytes: bytes,
    mime_type: str,
    file_name: str = "file",
) -> list[dict[str, Any]]:
    try:
        res = await _final(
            _scan_pages(file_bytes, mime_type, _items_only_prompt(), _items_only_response_schema())
        )
    except Exception as e:
        logger.warning("Nebius item scan failed: %s", e)
        return []
    cleaned = []
    for it in res.get("items") or []:
        name = str(it.get("name", "")).strip() if it.get("name") else ""
        if not name:
            continue
        tot = float(it.get("total_price") or 0)
        qty = float(it.get("quantity") or 1)
        u_price = float(it.get("unit_price") or (tot / qty if qty > 0 else tot))
        cleaned.append({
            "name": name,
            "standardized_name": str(it.get("standardized_name") or name),
            "quantity": qty,
            "unit": it.get("unit") or None,
            "unit_price": u_price,
            "total_price": tot,
        })
    return cleaned


def flag_possible_duplicates(result: dict) -> None:
    """Mark a transaction that repeats an earlier one (same date, amount and merchant).

    Nothing is removed: two real purchases at the same place look identical, so the user decides.
    """
    seen: set[tuple] = set()
    for tx in result.get("transactions") or []:
        key = (tx.get("date"), _round_amount(tx.get("amount")), str(tx.get("merchant") or "").strip().lower())
        if not key[0] or not key[1]:
            continue
        if key in seen:
            tx["possible_duplicate"] = True
        seen.add(key)


def _round_amount(value: Any) -> float | None:
    try:
        return round(float(value), 2)
    except (TypeError, ValueError):
        return None


async def _scan_document(
    file_bytes: bytes, mime_type: str, flow_type: str
) -> AsyncIterator[dict[str, Any]]:
    prompt, schema = _receipt_prompt(flow_type), _receipt_response_schema()
    result = None
    if mime_type != "application/pdf" and flow_type == "expense":
        yield {"event": "progress", "done": 0, "total": 1}
        try:
            result = await scan_receipt(file_bytes, prompt, schema)
        except Exception as e:
            # A statement, several receipts, or a failed cross-check: read it once instead.
            logger.info("Nebius two-read scan fell back to one read: %s", e)
    if result is None:
        async for event in _scan_pages(file_bytes, mime_type, prompt, schema):
            if event["event"] == "result":
                result = event["result"]
            else:
                yield event
    flag_possible_duplicates(result)
    yield {"event": "result", "result": result}


async def parse_receipt_or_statement_stream(
    db: AsyncIOMotorDatabase,
    owner_id: str,
    file_bytes: bytes,
    mime_type: str,
    file_name: str,
    *,
    flow_type: str = "expense",
):
    log_id = ObjectId()
    # Sends the first progress event now, so the host does not cut off a slow answer.
    yield {"event": "trying", "model": NEBIUS_MODEL}
    try:
        async for event in _scan_document(file_bytes, mime_type, flow_type):
            if event["event"] == "result":
                parsed_json = event["result"]
            else:
                yield event
    except Exception as e:
        logger.warning("Nebius scan failed: %s", e)
        await db["ocr_logs"].insert_one(
            {
                "_id": log_id,
                "timestamp": datetime.utcnow(),
                "owner_id": owner_id,
                "file_name": file_name,
                "status": "failed",
                "error_message": str(e),
                "feedback": None,
            }
        )
        yield {"event": "error", "reason": "failed", "error": str(e), "log_id": str(log_id)}
        return
    await db["ocr_logs"].insert_one(
        {
            "_id": log_id,
            "timestamp": datetime.utcnow(),
            "owner_id": owner_id,
            "file_name": file_name,
            "status": "success",
            "model_used": NEBIUS_MODEL,
            "parsed_data": parsed_json,
            "feedback": None,
        }
    )
    yield {"event": "success", "model": NEBIUS_MODEL, "result": parsed_json, "log_id": str(log_id)}


async def parse_receipt_or_statement(
    db: AsyncIOMotorDatabase,
    owner_id: str,
    file_bytes: bytes,
    mime_type: str,
    file_name: str = "file",
    *,
    flow_type: str = "expense",
) -> dict:
    """Consume the SSE stream to return the final successful result or raise an error."""
    last_error = "Unknown error"
    async for event in parse_receipt_or_statement_stream(
        db, owner_id, file_bytes, mime_type, file_name, flow_type=flow_type
    ):
        if event["event"] == "success":
            return event["result"]
        if event["event"] == "error":
            last_error = event.get("error", last_error)
    raise Exception(last_error)


async def parse_files_in_batches(
    db: AsyncIOMotorDatabase,
    owner_id: str,
    files: Sequence[tuple[bytes, str, str]],
    *,
    batch_size: int = IMAGE_BATCH_SIZE,
    delay_seconds: float = BATCH_DELAY_SECONDS,
    flow_type: str = "expense",
) -> list[dict[str, Any]]:
    outcomes: list[dict[str, Any]] = []
    batches = list(iter_batches(list(files), batch_size))
    for batch_index, batch in enumerate(batches):
        for file_bytes, mime_type, file_name in batch:
            try:
                result = await parse_receipt_or_statement(
                    db, owner_id, file_bytes, mime_type, file_name, flow_type=flow_type
                )
                outcomes.append({"file_name": file_name, "result": result})
            except Exception as e:
                outcomes.append({"file_name": file_name, "error": str(e)})
        if batch_index < len(batches) - 1 and delay_seconds > 0:
            await asyncio.sleep(delay_seconds)
    return outcomes


ONBOARDING_STEPS = ("assets", "subscriptions", "brokerage")


def _onboarding_prompt(step: str) -> str:
    if step == "assets":
        return (
            "You are helping PairPocket onboarding. Analyze bank/card/brokerage app screenshots.\n"
            "Extract every distinct account or credit card visible across the images.\n"
            "kind must be one of: checking, savings, credit_card, investment, cash.\n"
            "currency must be CAD, KRW, or USD (default CAD if unsure).\n"
            "\n"
            "BALANCES (critical — avoid double-counting stocks):\n"
            "- credit_card: opening_balance = amount currently owed (debt / unpaid).\n"
            "- checking / savings / cash: opening_balance = available / ledger balance.\n"
            "- investment / brokerage: opening_balance = CASH ONLY "
            "(labels like 현금, 예수금, Available to trade, buying power, cash). "
            "NEVER use total account value, 평가금액, portfolio total, or 총자산 "
            "(those include stock holdings).\n"
            "- If a brokerage screen shows multiple cash currencies "
            "(e.g. Toss Securities 토스증권 with 원화 and 달러), emit SEPARATE "
            "investment accounts — one per currency — with clear names like "
            "'토스증권 한화' / '토스증권 달러' (or 'Toss Securities KRW' / "
            "'Toss Securities USD'). Do not merge KRW+USD cash into one balance.\n"
            "\n"
            "PRIVACY (critical):\n"
            "- For credit_card: set last_four to ONLY the last 4 digits of the card. "
            "Never return the full card number. Leave account_number empty.\n"
            "- For checking/savings/investment: set account_number to a MASKED value "
            "showing only the last 4 digits, e.g. '••••1234' or '****1234'. "
            "Do NOT return the full account number. Leave last_four empty.\n"
            "- If the number is not visible, omit last_four / account_number.\n"
            "Return JSON matching the schema. Deduplicate obvious duplicates."
        )
    if step == "subscriptions":
        return (
            "You are helping PairPocket onboarding. Analyze subscription, membership, "
            "installment, and fixed-bill screenshots (Netflix, Apple, Costco membership, "
            "Affirm, phone/internet bills, etc.).\n"
            "For EACH distinct recurring charge extract:\n"
            "- name (service / merchant)\n"
            "- amount: the amount currently charged. If a promotion/intro price is active, "
            "put that in promo_amount and put the regular/full price in amount "
            "(or regular_amount). Set promo_end_date if shown.\n"
            "- currency: CAD, KRW, or USD (default CAD)\n"
            "- kind: subscription | installment | fixed "
            "(memberships/streaming = subscription; Affirm/BNPL/할부 = installment; "
            "rent/utilities/phone/internet = fixed)\n"
            "- cycle: monthly or yearly (installments use monthly). Default monthly.\n"
            "- billing_day: day of month (1-28) of renewal / next charge / 결제일. "
            "Infer from 'renews on', 'next billing', '결제 예정', anniversary dates.\n"
            "- start_date / end_date: ISO YYYY-MM-DD only (e.g. 2025-03-15). "
            "Never use dots/slashes like 2025.03.15.\n"
            "- Installments (Affirm/BNPL/할부): always set total_installments when "
            "the plan shows N payments / N회 / 'of N'. Also set end_date when the "
            "last payment / payoff / maturity date is shown. If only start + N "
            "payments are visible, still return total_installments (client computes end).\n"
            "Costco membership is a yearly subscription named Costco when visible.\n"
            "Deduplicate by service name. Return JSON matching the schema."
        )
    return (
        "You are helping PairPocket onboarding. Analyze brokerage / investment screenshots.\n"
        "Extract brokerage name, CASH/buying-power only, currency, and holdings.\n"
        "cash_balance must be CASH ONLY (현금, 예수금, Available to trade, buying power). "
        "Never use total portfolio value / 총자산 / 평가금액.\n"
        "If multiple cash currencies appear (e.g. KRW + USD on Toss Securities), "
        "prefer the primary visible cash currency for cash_balance and note others "
        "in holdings only if they are stocks; for multi-currency cash, the assets "
        "step handles split accounts — here set cash_balance to the main cash line.\n"
        "For each holding include ticker, name, shares, avg_price (cost basis / average "
        "price if shown), currency.\n"
        "CANADIAN LISTINGS (critical — Wealthsimple FHSA / TSX / CDR):\n"
        "- If price shows CAD, or name contains CDR / CAD Hedged / TSX / NEO, "
        "currency MUST be CAD.\n"
        "- Prefer Yahoo-style Canadian tickers: TSX → .TO (e.g. VFV.TO, QQC.TO), "
        "NEO CDRs → .NE (e.g. NVDA.NE, XOM.NE, LLY.NE, PLTR.NE), "
        "TSXV → .V. Keep suffixes like ZXLE.F as shown.\n"
        "- NEVER map a CAD-priced CDR (e.g. NVDA ~$44 CAD, XOM ~$28 CAD) to the "
        "US-listed ticker without a Canadian suffix — that inflates valuation badly.\n"
        "- Put the full visible name (including 'CDR (CAD Hedged)') in name.\n"
        "currency must be CAD, KRW, or USD (default CAD if Wealthsimple / CAD labels).\n"
        "If multiple screenshots belong to one account, merge into one brokerage object.\n"
        "Return JSON matching the schema."
    )


def _onboarding_schema(step: str) -> dict[str, Any]:
    if step == "assets":
        return {
            "type": "OBJECT",
            "properties": {
                "accounts": {
                    "type": "ARRAY",
                    "items": {
                        "type": "OBJECT",
                        "properties": {
                            "name": {"type": "STRING"},
                            "institution": {"type": "STRING"},
                            "kind": {"type": "STRING"},
                            "currency": {"type": "STRING"},
                            "opening_balance": {"type": "NUMBER"},
                            "last_four": {
                                "type": "STRING",
                                "description": "Credit cards only: last 4 digits.",
                            },
                            "account_number": {
                                "type": "STRING",
                                "description": (
                                    "Bank/broker only: masked account number "
                                    "ending with last 4 digits (e.g. ••••1234)."
                                ),
                            },
                        },
                        "required": ["name", "kind", "currency", "opening_balance"],
                    },
                }
            },
            "required": ["accounts"],
        }
    if step == "subscriptions":
        return {
            "type": "OBJECT",
            "properties": {
                "subscriptions": {
                    "type": "ARRAY",
                    "items": {
                        "type": "OBJECT",
                        "properties": {
                            "name": {"type": "STRING"},
                            "amount": {"type": "NUMBER"},
                            "regular_amount": {"type": "NUMBER"},
                            "currency": {"type": "STRING"},
                            "kind": {"type": "STRING"},
                            "cycle": {"type": "STRING"},
                            "billing_day": {"type": "NUMBER"},
                            "start_date": {"type": "STRING"},
                            "end_date": {"type": "STRING"},
                            "total_installments": {"type": "NUMBER"},
                            "promo_amount": {"type": "NUMBER"},
                            "promo_end_date": {"type": "STRING"},
                            "category": {"type": "STRING"},
                            "sub_category": {"type": "STRING"},
                        },
                        "required": ["name", "amount", "currency"],
                    },
                }
            },
            "required": ["subscriptions"],
        }
    return {
        "type": "OBJECT",
        "properties": {
            "brokerage": {
                "type": "OBJECT",
                "properties": {
                    "name": {"type": "STRING"},
                    "currency": {"type": "STRING"},
                    "cash_balance": {"type": "NUMBER"},
                    "holdings": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "ticker": {"type": "STRING"},
                                "name": {"type": "STRING"},
                                "shares": {"type": "NUMBER"},
                                "avg_price": {"type": "NUMBER"},
                                "currency": {"type": "STRING"},
                            },
                            "required": ["ticker", "shares", "avg_price"],
                        },
                    },
                },
                "required": ["name", "currency", "cash_balance", "holdings"],
            }
        },
        "required": ["brokerage"],
    }


def _empty_onboarding_data(step: str) -> dict[str, Any]:
    if step == "assets":
        return {"accounts": []}
    if step == "subscriptions":
        return {"subscriptions": []}
    return {
        "brokerage": {
            "name": "",
            "currency": "CAD",
            "cash_balance": 0,
            "holdings": [],
        }
    }


def _merge_onboarding_batch(step: str, merged: dict[str, Any], batch: dict[str, Any]) -> None:
    if step == "assets":
        items = batch.get("accounts") or []
        if isinstance(items, list):
            merged["accounts"].extend(items)
        return
    if step == "subscriptions":
        items = batch.get("subscriptions") or []
        if isinstance(items, list):
            merged["subscriptions"].extend(items)
        return
    brokerage = batch.get("brokerage") or {}
    if not isinstance(brokerage, dict):
        return
    current = merged["brokerage"]
    if brokerage.get("name") and not current.get("name"):
        current["name"] = brokerage.get("name")
    if brokerage.get("currency"):
        current["currency"] = brokerage.get("currency")
    if brokerage.get("cash_balance") is not None:
        try:
            current["cash_balance"] = float(brokerage.get("cash_balance") or 0)
        except (TypeError, ValueError):
            pass
    holdings = brokerage.get("holdings") or []
    if isinstance(holdings, list):
        current["holdings"].extend(holdings)


async def parse_onboarding_screenshots_stream(
    db: AsyncIOMotorDatabase,
    owner_id: str,
    step: str,
    files: Sequence[tuple[bytes, str, str]],
    *,
    batch_size: int = IMAGE_BATCH_SIZE,
    delay_seconds: float = BATCH_DELAY_SECONDS,
):
    """
    Yield progress events while parsing onboarding screenshots.
    Final success payload matches parse_onboarding_screenshots().
    Events: scanning | trying | quota_fallback | batch_done | success | error
    """
    if step not in ONBOARDING_STEPS:
        yield {"event": "error", "error": f"Unsupported onboarding step: {step}"}
        return
    if not files:
        yield {"event": "error", "error": "No images provided"}
        return
    if not get_settings().nebius_api_key.strip():
        yield {"event": "error", "error": "Screenshot scan is not available right now."}
        return

    merged = _empty_onboarding_data(step)
    models_used: list[str] = []
    notes: list[str] = []
    errors: list[str] = []
    batches = list(iter_batches(list(files), batch_size))

    yield {
        "event": "scanning",
        "count": len(files),
        "batch_count": len(batches),
    }

    for batch_index, batch in enumerate(batches):
        names = ", ".join(name for _, _, name in batch)
        try:
            yield {
                "event": "trying",
                "model": NEBIUS_MODEL,
                "count": len(files),
                "batch": batch_index + 1,
                "batch_count": len(batches),
            }
            result = await scan_images(
                [file_bytes for file_bytes, _, _ in batch],
                _onboarding_prompt(step),
                _onboarding_schema(step),
            )
            models_used.append(NEBIUS_MODEL)
            if isinstance(result, dict):
                _merge_onboarding_batch(step, merged, result)
            yield {
                "event": "batch_done",
                "model": NEBIUS_MODEL,
                "batch": batch_index + 1,
                "batch_count": len(batches),
            }
            logger.info(
                "onboarding_parse_ok owner=%s step=%s batch=%s model=%s files=%s",
                owner_id, step, batch_index + 1, NEBIUS_MODEL, names,
            )
        except Exception as e:
            errors.append(f"Batch {batch_index + 1} ({names}): {e}")
            logger.warning(
                "onboarding_parse_fail owner=%s step=%s batch=%s err=%s",
                owner_id,
                step,
                batch_index + 1,
                e,
            )
        if batch_index < len(batches) - 1 and delay_seconds > 0:
            await asyncio.sleep(delay_seconds)

    if errors and (
        (step == "assets" and not merged["accounts"])
        or (step == "subscriptions" and not merged["subscriptions"])
        or (
            step == "brokerage"
            and not merged["brokerage"].get("name")
            and not merged["brokerage"].get("holdings")
        )
    ):
        yield {"event": "error", "error": "; ".join(errors)}
        return

    yield {
        "event": "success",
        "step": step,
        "data": merged,
        "models_used": models_used,
        "notes": notes,
        "errors": errors or None,
        "batch_count": len(batches),
        "image_count": len(files),
    }


async def parse_onboarding_screenshots(
    db: AsyncIOMotorDatabase,
    owner_id: str,
    step: str,
    files: Sequence[tuple[bytes, str, str]],
    *,
    batch_size: int = IMAGE_BATCH_SIZE,
    delay_seconds: float = BATCH_DELAY_SECONDS,
) -> dict[str, Any]:
    """Non-streaming wrapper around parse_onboarding_screenshots_stream."""
    final: dict[str, Any] | None = None
    async for event in parse_onboarding_screenshots_stream(
        db,
        owner_id,
        step,
        files,
        batch_size=batch_size,
        delay_seconds=delay_seconds,
    ):
        if event.get("event") == "error":
            raise Exception(event.get("error") or "Onboarding parse failed")
        if event.get("event") == "success":
            final = {
                "step": event["step"],
                "data": event["data"],
                "models_used": event.get("models_used") or [],
                "notes": event.get("notes") or [],
                "errors": event.get("errors"),
                "batch_count": event.get("batch_count"),
                "image_count": event.get("image_count"),
            }
    if not final:
        raise Exception("Onboarding parse failed")
    return final
