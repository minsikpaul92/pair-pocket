import base64
import io
from datetime import date

import pytest
from PIL import Image

from app.services.receipt_nebius import _two_variants, merge_reads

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
