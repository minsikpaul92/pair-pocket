"""Receipt photo scan on Nebius Token Factory.

The same photo is read twice (original and an enhanced grayscale copy). A field
the two reads disagree on is left blank instead of guessed.
"""

import asyncio
import base64
import io
import json
import re
from datetime import date, timedelta
from typing import Any

import httpx
import pypdfium2
from PIL import Image, ImageEnhance, ImageOps
from pillow_heif import register_heif_opener

from app.config import get_settings

register_heif_opener()  # lets Pillow open iPhone HEIC photos

MODEL = "zai-org/GLM-5.3-Flash"
URL = "https://api.tokenfactory.nebius.com/v1/chat/completions"
MAX_RECEIPT_AGE_DAYS = 90

EXTRA_RULES = """
ADDITIONAL RULES:
- REFUND: if the document is a refund or return (REFUND, RETURN, 환불, 반품, amounts printed like 33.89- or -$38.75), set is_refund true and make amount NEGATIVE. subtotal, tax_amount and item prices stay positive. Otherwise is_refund is false.
- TAX: if a tax line (HST, GST, PST, TAX) is printed, tax_amount is the number on that line and subtotal is the number on the SUBTOTAL line. If no tax line is printed, tax_amount is 0 and subtotal equals the total. NEVER calculate tax from the total or from a tax rate.
- ITEMS: one entry per printed purchase line, no more and no fewer. A line with a product code or name and a price is a purchase line and MUST be listed, also on refunds. Never include total, subtotal, tax, payment or savings lines as items. The item totals must add up to the subtotal. If no purchase line is printed, items is empty.
- NEVER GUESS: take the merchant only from the logo or header text actually printed, and the date only from printed digits. If you cannot read one, return an empty string.
"""


def _json_schema(gemini_schema: Any) -> Any:
    """Gemini writes types in uppercase; JSON Schema wants lowercase."""
    if isinstance(gemini_schema, dict):
        return {
            k: v.lower() if k == "type" and isinstance(v, str) else _json_schema(v)
            for k, v in gemini_schema.items()
        }
    if isinstance(gemini_schema, list):
        return [_json_schema(v) for v in gemini_schema]
    return gemini_schema


def _two_variants(file_bytes: bytes) -> list[str]:
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(file_bytes))).convert("RGB")
    image.thumbnail((2000, 2000))
    enhanced = image.copy()
    enhanced.thumbnail((1500, 1500))
    enhanced = ImageOps.autocontrast(ImageOps.grayscale(enhanced), 1).convert("RGB")
    enhanced = ImageEnhance.Sharpness(enhanced).enhance(2)
    urls = []
    for variant in (image, enhanced):
        out = io.BytesIO()
        variant.save(out, "JPEG", quality=90)
        urls.append("data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode())
    return urls


async def _read(client: httpx.AsyncClient, image_urls: list[str], prompt: str, schema: dict) -> dict:
    body = {
        "model": MODEL,
        # Longer thinking made a read take 10 to 80 seconds with no better result.
        "reasoning_effort": "low",
        "temperature": 0.2,
        "max_tokens": 8000,
        "response_format": {"type": "json_schema", "json_schema": {"name": "receipt", "schema": schema}},
        "messages": [{"role": "user", "content": [
            {"type": "text", "text": prompt},
            *({"type": "image_url", "image_url": {"url": url}} for url in image_urls),
        ]}],
    }
    # One retry: a single unchecked read is never returned.
    for attempt in range(2):
        try:
            response = await client.post(
                URL, json=body,
                headers={"Authorization": f"Bearer {get_settings().nebius_api_key.strip()}"},
            )
            response.raise_for_status()
            return json.loads(response.json()["choices"][0]["message"]["content"])
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
            if attempt:
                raise


def _money(value: Any) -> float | None:
    try:
        return round(abs(float(value)), 2)
    except (TypeError, ValueError):
        return None


def _merchant_key(value: Any) -> str:
    # shortcut: compares the first 5 letters, so "Costco" matches "Costco Wholesale".
    return re.sub(r"[^a-z0-9가-힣]", "", str(value or "").lower())[:5]


def merge_reads(first: dict, second: dict, today: date) -> dict:
    """Keep the first read; blank every key field the second read disagrees on."""
    a, b = first.get("transactions") or [], second.get("transactions") or []
    # shortcut: only single receipts are cross-checked; statements go to the fallback.
    if first.get("is_statement") or second.get("is_statement") or len(a) != 1 or len(b) != 1:
        raise ValueError("not a single receipt")
    one, two = a[0], b[0]
    tx = dict(one)
    refund = any(t.get("is_refund") or (_money(t.get("amount")) and float(t["amount"]) < 0) for t in (one, two))
    blank = [k for k in ("amount", "subtotal", "tax_amount") if _money(one.get(k)) != _money(two.get(k))]
    if _merchant_key(one.get("merchant")) != _merchant_key(two.get("merchant")):
        blank.append("merchant")
    try:
        age = (today - date.fromisoformat(str(one.get("date")))).days
    except ValueError:
        age = None
    # -1 day: the receipt's local date can be ahead of the server's UTC date.
    if one.get("date") != two.get("date") or age is None or not -1 <= age <= MAX_RECEIPT_AGE_DAYS:
        blank.append("date")
    # Both reads can agree on the wrong line (a drug's list price as the subtotal).
    sub, tax, tip, total = (_money(one.get(k)) for k in ("subtotal", "tax_amount", "tip_amount", "amount"))
    if sub is not None and total is not None and abs(sub + (tax or 0) + (tip or 0) - total) > 0.02:
        blank = sorted({*blank, "subtotal", "tax_amount"})
    if refund:
        # Refunds are registered by hand against the original expense.
        blank = sorted({*blank, "amount", "subtotal", "tax_amount"})
    for key in blank:
        tx[key] = {"amount": 0, "merchant": "", "date": ""}.get(key)
    for key in ("amount", "subtotal", "tax_amount"):
        if tx.get(key) is not None:
            tx[key] = _money(tx[key]) or 0
    tx["is_refund"] = refund
    tx["blank_fields"] = blank
    return {"is_statement": False, "transactions": [tx]}


async def scan_receipt(file_bytes: bytes, prompt: str, gemini_schema: dict) -> dict:
    schema = _json_schema(gemini_schema)
    item = schema["properties"]["transactions"]["items"]
    item["properties"]["is_refund"] = {"type": "boolean"}
    item["required"] += ["is_refund", "subtotal", "tax_amount", "items"]
    urls = await asyncio.to_thread(_two_variants, file_bytes)
    async with httpx.AsyncClient(timeout=25) as client:
        first, second = await asyncio.gather(
            *(_read(client, [url], prompt + EXTRA_RULES, schema) for url in urls)
        )
    return merge_reads(first, second, date.today())


async def scan_images(files: list[bytes], prompt: str, gemini_schema: dict) -> dict:
    """One read of several screenshots (onboarding); no cross-check, the user reviews the result."""
    urls = await asyncio.to_thread(lambda: [_two_variants(f)[0] for f in files])
    async with httpx.AsyncClient(timeout=90) as client:
        return await _read(client, urls, prompt, _json_schema(gemini_schema))


def pdf_pages(file_bytes: bytes, limit: int = 40) -> list[bytes]:
    """Render the first pages of a PDF as PNG; the model reads images, not PDFs."""
    # shortcut: pages past the limit are ignored (a cap against huge uploads), raise it if real statements get cut off.
    pdf = pypdfium2.PdfDocument(file_bytes)
    pages = []
    for index in range(min(len(pdf), limit)):
        out = io.BytesIO()
        pdf[index].render(scale=1.5).to_pil().save(out, "PNG")
        pages.append(out.getvalue())
    return pages
