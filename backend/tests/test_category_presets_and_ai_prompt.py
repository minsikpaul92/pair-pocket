import pytest

from app.models.category_preset import (
    EXPENSE_CATEGORY_INVESTMENT,
    EXPENSE_PRESETS,
    INCOME_CATEGORY_SETTLEMENT,
    INCOME_PRESETS,
    is_investment_expense,
    is_valid_pair,
    requires_institution,
)
from app.models.ledger import TRANSFER_CATEGORY
from app.models.transaction import TransactionType
from app.models.user_settings import CustomCategoryMap
from app.services.ai import _receipt_prompt, _receipt_response_schema
from app.services.category_merge import is_valid_merged_pair


def test_expense_presets_have_ten_major_categories():
    regular = [c for c in EXPENSE_PRESETS if c != TRANSFER_CATEGORY]
    assert regular == [
        "식비",
        "주거/통신",
        "교통/차량",
        "생활/쇼핑",
        "건강/의료",
        "문화/취미",
        "교육",
        "경조사/선물",
        "금융/세금",
        "기타",
    ]
    assert len(regular) == 10
    assert EXPENSE_CATEGORY_INVESTMENT not in EXPENSE_PRESETS
    assert "세금" not in EXPENSE_PRESETS
    assert "금융/수수료" not in EXPENSE_PRESETS

    assert EXPENSE_PRESETS["식비"] == ["식재료/장보기", "외식/배달", "카페/간식", "술"]
    assert EXPENSE_PRESETS["주거/통신"] == [
        "월세/모기지",
        "관리비/공과금",
        "인터넷",
        "휴대폰",
        "가정 정비",
    ]
    assert EXPENSE_PRESETS["교통/차량"] == [
        "대중교통",
        "택시/우버",
        "유류비/충전",
        "차량 유지",
        "주차/통행료",
    ]
    assert EXPENSE_PRESETS["생활/쇼핑"] == [
        "생필품",
        "의류/잡화",
        "미용/뷰티",
        "반려동물",
        "전자기기",
        "육아/자녀",
    ]
    assert EXPENSE_PRESETS["건강/의료"] == ["병원/약국", "운동/헬스", "영양제"]
    assert EXPENSE_PRESETS["문화/취미"] == [
        "문화 생활",
        "취미/엔터",
        "정기 구독",
        "여행/숙박",
    ]
    assert EXPENSE_PRESETS["교육"] == [
        "학비/등록금",
        "학교 수수료",
        "교재/강의",
        "학원/교육",
    ]
    assert EXPENSE_PRESETS["경조사/선물"] == [
        "경조사비",
        "선물/기념일",
        "모임/회비",
        "기부/후원",
    ]
    assert EXPENSE_PRESETS["금융/세금"] == [
        "세금",
        "보험",
        "카드 이자",
        "수수료/연회비",
    ]
    assert EXPENSE_PRESETS["기타"] == ["기타"]


def test_income_presets_have_three_regular_categories_and_keep_special_ones():
    regular = [
        c
        for c in INCOME_PRESETS
        if c not in (INCOME_CATEGORY_SETTLEMENT, TRANSFER_CATEGORY)
    ]
    assert regular == ["급여", "부수입", "금융/기타"]
    assert INCOME_PRESETS["급여"] == ["급여", "주급(Bi-weekly)", "보너스/상여"]
    assert INCOME_PRESETS["부수입"] == ["파트타임", "부업", "중고거래", "팁(Tip)"]
    assert INCOME_PRESETS["금융/기타"] == [
        "투자 배당금",
        "은행 이자",
        "정부 환급금(HST/Tax Refund)",
        "캐시백/리워드",
        "비용 환급",
        "기타 수입",
    ]
    assert "주식 판매수익" not in INCOME_PRESETS["금융/기타"]
    assert INCOME_CATEGORY_SETTLEMENT in INCOME_PRESETS
    assert TRANSFER_CATEGORY in INCOME_PRESETS


@pytest.mark.parametrize(
    ("tx_type", "category", "sub_category"),
    [
        # Stock trade pairs
        (TransactionType.EXPENSE, "투자/저축", "주식 매수"),
        (TransactionType.INCOME, "금융/기타", "주식 판매수익"),
        # Legacy expense pairs
        (TransactionType.EXPENSE, "세금", "세금"),
        (TransactionType.EXPENSE, "금융/수수료", "카드 이자"),
        (TransactionType.EXPENSE, "금융/수수료", "수수료/연회비"),
        (TransactionType.EXPENSE, "투자/저축", "FHSA 납입"),
        (TransactionType.EXPENSE, "투자/저축", "TFSA 납입"),
        (TransactionType.EXPENSE, "투자/저축", "저축성 예금"),
        (TransactionType.EXPENSE, "주거/통신", "통신비"),
        (TransactionType.EXPENSE, "교통/차량", "비행기"),
        (TransactionType.EXPENSE, "문화/취미", "학원/교육"),
        # New pairs
        (TransactionType.EXPENSE, "생활/쇼핑", "육아/자녀"),
        (TransactionType.EXPENSE, "교육", "학원/교육"),
        (TransactionType.EXPENSE, "경조사/선물", "기부/후원"),
        (TransactionType.EXPENSE, "금융/세금", "세금"),
        (TransactionType.EXPENSE, "금융/세금", "보험"),
        (TransactionType.EXPENSE, "금융/세금", "카드 이자"),
        (TransactionType.EXPENSE, "금융/세금", "수수료/연회비"),
        (TransactionType.EXPENSE, "기타", "기타"),
        (TransactionType.INCOME, "급여", "보너스/상여"),
        (TransactionType.INCOME, "금융/기타", "캐시백/리워드"),
        (TransactionType.INCOME, "금융/기타", "기타 수입"),
    ],
)
def test_valid_new_legacy_and_stock_pairs(tx_type, category, sub_category):
    custom = CustomCategoryMap()
    assert is_valid_pair(tx_type, category, sub_category)
    assert is_valid_merged_pair(custom, tx_type, category, sub_category)


def test_invalid_pairs_still_rejected():
    custom = CustomCategoryMap()
    assert not is_valid_pair(TransactionType.EXPENSE, "식비", "존재하지않는분류")
    assert not is_valid_merged_pair(
        custom, TransactionType.EXPENSE, "식비", "존재하지않는분류"
    )
    assert not is_valid_pair(TransactionType.INCOME, "투자/저축", "주식 매수")
    assert not is_valid_merged_pair(
        custom, TransactionType.EXPENSE, "금융/기타", "주식 판매수익"
    )


def test_investment_expense_helpers_preserved():
    assert EXPENSE_CATEGORY_INVESTMENT == "투자/저축"
    assert is_investment_expense("투자/저축")
    assert requires_institution("투자/저축")
    assert not is_investment_expense("금융/세금")
    assert not requires_institution("금융/세금")


def test_ai_receipt_prompt_matches_new_presets_and_discount_rules():
    expense_prompt = _receipt_prompt("expense")
    for expected in (
        "'금융/세금'",
        "'보험'",
        "'육아/자녀'",
        "'기부/후원'",
        "'학원/교육'",
        "'기타'",
        "INSTANT SAVINGS",
        "DISCOUNT / COUPON / POINTS RULE",
    ):
        assert expected in expense_prompt
    for removed in ("'투자/저축'", "'금융/수수료'", "'통신비'", "'비행기'"):
        assert removed not in expense_prompt

    income_prompt = _receipt_prompt("income")
    assert "'보너스/상여'" in income_prompt
    assert "'캐시백/리워드'" in income_prompt
    assert "'기타 수입'" in income_prompt
    assert "'주식 판매수익'" not in income_prompt

    schema = _receipt_response_schema()
    tx_props = schema["properties"]["transactions"]["items"]["properties"]
    assert "note" not in tx_props  # scans leave the note field to the user
