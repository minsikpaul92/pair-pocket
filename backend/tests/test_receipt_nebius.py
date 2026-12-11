import asyncio
import base64
import io
from datetime import date

import pytest
from PIL import Image

from app.services.receipt_nebius import _two_variants, merge_reads, pdf_pages

TODAY = date(2026, 12, 9)


def read(**tx):
    base = {"amount": 46.31, "subtotal": 40.99, "tax_amount": 5.32, "date": "2026-12-07", "merchant": "Costco"}
    return {"is_statement": False, "transactions": [{**base, **tx}]}


def merged(first, second):
    return merge_reads(first, second, TODAY)["transactions"][0]


def test_agreeing_reads_are_kept():
    tx = merged(read(), read(merchant="COSTCO Wholesale"))
    assert tx["blank_fields"] == [] and tx["amount"] == 46.31 and tx["merchant"] == "Costco"


def test_disagreeing_fields_are_blanked_one_by_one():
    tx = merged(read(), read(merchant="Tim Hortons", tax_amount=0))
    assert tx["blank_fields"] == ["tax_amount", "merchant"]
    assert (tx["tax_amount"], tx["merchant"], tx["amount"]) == (None, "", 46.31)


@pytest.mark.parametrize("day", ["2025-11-07", "2027-01-01", ""])
def test_old_future_or_missing_date_is_blanked(day):
    assert merged(read(date=day), read(date=day))["date"] == ""


def test_refund_leaves_the_money_fields_empty():
    tx = merged(read(amount=-33.89, is_refund=True), read(amount=33.89))
    assert tx["is_refund"] and tx["amount"] == 0 and tx["subtotal"] is None and tx["tax_amount"] is None


def test_statement_or_two_receipts_are_not_merged():
    with pytest.raises(ValueError):
        merge_reads(read(), {"is_statement": True, "transactions": []}, TODAY)


def test_heic_photo_is_turned_into_two_jpegs():
    heic = io.BytesIO()
    Image.new("RGB", (64, 64), "white").save(heic, "HEIF")
    for url in _two_variants(heic.getvalue()):
        assert Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).format == "JPEG"


def test_subtotal_that_does_not_add_up_to_the_total_is_blanked():
    wrong = read(amount=99.90, subtotal=275.52, tax_amount=0)
    tx = merged(wrong, wrong)
    assert tx["amount"] == 99.90 and tx["subtotal"] is None and tx["tax_amount"] is None


def _png() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (40, 40), "white").save(out, "PNG")
    return out.getvalue()


def test_onboarding_scan_uses_nebius_without_gemini_key(monkeypatch):
    async def main():
        from app.services import ai

        calls = []

        async def fake_scan(files, prompt, schema):
            calls.append(len(files))
            return {"accounts": [{"name": "Chequing", "balance": 10}]}

        monkeypatch.setattr(ai, "scan_images", fake_scan)
        monkeypatch.setattr(ai, "get_settings", lambda: type("S", (), {"nebius_api_key": "k"})())
        files = [(_png(), "image/png", f"{i}.png") for i in range(4)]
        events = [e async for e in ai.parse_onboarding_screenshots_stream(None, "u", "assets", files, delay_seconds=0)]
        kinds = [e["event"] for e in events]
        assert kinds == ["scanning", "trying", "batch_done", "trying", "batch_done", "success"]
        assert calls == [3, 1]
        assert len(events[-1]["data"]["accounts"]) == 2
        assert events[-1]["models_used"] == [ai.NEBIUS_MODEL] * 2


    asyncio.run(main())


def test_onboarding_scan_errors_without_nebius_key(monkeypatch):
    async def main():
        from app.services import ai

        monkeypatch.setattr(ai, "get_settings", lambda: type("S", (), {"nebius_api_key": ""})())
        events = [e async for e in ai.parse_onboarding_screenshots_stream(None, "u", "assets", [(b"x", "image/png", "a.png")])]
        assert events[0]["event"] == "error" and "Gemini" not in events[0]["error"]


    asyncio.run(main())


def test_statement_pdf_and_income_use_one_nebius_read(monkeypatch):
    async def main():
        from app.services import ai

        seen = []

        async def fake_scan(files, prompt, schema):
            seen.append(len(files))
            return {"is_statement": True, "transactions": []}

        async def boom(*a):
            raise AssertionError("two-read receipt scan must not run")

        monkeypatch.setattr(ai, "scan_images", fake_scan)
        monkeypatch.setattr(ai, "scan_receipt", boom)
        monkeypatch.setattr(ai, "pdf_pages", lambda b: [b"p1", b"p2"])
        assert (await ai._final(ai._scan_document(b"%PDF", "application/pdf", "expense")))["is_statement"]
        await ai._final(ai._scan_document(_png(), "image/png", "income"))
        assert seen == [1, 1, 1]  # two PDF pages, one image


    asyncio.run(main())


def test_long_pdf_is_read_page_by_page_and_joined(monkeypatch):
    async def main():
        from app.services import ai

        async def fake_scan(files, prompt, schema):
            return {"is_statement": True, "transactions": [{"page": f} for f in files]}

        monkeypatch.setattr(ai, "scan_images", fake_scan)
        monkeypatch.setattr(ai, "pdf_pages", lambda b: [str(i).encode() for i in range(10)])
        res = await ai._final(ai._scan_document(b"%PDF", "application/pdf", "expense"))
        assert res["is_statement"] and [t["page"] for t in res["transactions"]] == [str(i).encode() for i in range(10)]


    asyncio.run(main())


def test_receipt_falls_back_to_one_read(monkeypatch):
    async def main():
        from app.services import ai

        async def not_single(*a):
            raise ValueError("not a single receipt")

        async def one_read(files, prompt, schema):
            return {"is_statement": True, "transactions": []}

        monkeypatch.setattr(ai, "scan_receipt", not_single)
        monkeypatch.setattr(ai, "scan_images", one_read)
        assert (await ai._final(ai._scan_document(_png(), "image/png", "expense")))["is_statement"]


    asyncio.run(main())


def test_pdf_pages_renders_png():
    import pypdfium2

    pdf = pypdfium2.PdfDocument.new()
    pdf.new_page(200, 200)
    out = io.BytesIO()
    pdf.save(out)
    pages = pdf_pages(out.getvalue())
    assert len(pages) == 1 and Image.open(io.BytesIO(pages[0])).size == (300, 300)


def test_progress_events_and_duplicate_flags(monkeypatch):
    async def main():
        from app.services import ai

        tx = {"date": "2026-12-01", "amount": 4.5, "merchant": "Tim Hortons"}

        async def fake_scan(files, prompt, schema):
            return {"is_statement": True, "transactions": [dict(tx), dict(tx, amount=9)]}

        monkeypatch.setattr(ai, "scan_images", fake_scan)
        monkeypatch.setattr(ai, "pdf_pages", lambda b: [b"x"] * 7)
        events = [e async for e in ai._scan_document(b"%PDF", "application/pdf", "expense")]
        assert [(e["done"], e["total"]) for e in events if e["event"] == "progress"] == [(i, 7) for i in range(8)]
        flags = [t.get("possible_duplicate", False) for t in events[-1]["result"]["transactions"]]
        # Each of the 7 reads returns the same 2 rows: later copies of a row are flagged, the first is not.
        assert flags == [False, False] + [True] * 12


    asyncio.run(main())


def test_two_identical_rows_are_flagged_but_kept():
    from app.services.ai import flag_possible_duplicates

    result = {"transactions": [{"date": "2026-12-01", "amount": 4.5, "merchant": "A"}] * 1
              + [{"date": "2026-12-01", "amount": 4.5, "merchant": "a "}, {"date": "", "amount": 0, "merchant": ""}]}
    flag_possible_duplicates(result)
    assert [t.get("possible_duplicate", False) for t in result["transactions"]] == [False, True, False]
