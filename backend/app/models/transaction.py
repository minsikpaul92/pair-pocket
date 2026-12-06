from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field, field_validator

from app.models.ledger import TransactionKind


class Currency(str, Enum):
    KRW = "KRW"
    CAD = "CAD"
    USD = "USD"


class TransactionType(str, Enum):
    INCOME = "income"
    EXPENSE = "expense"


class AccountType(str, Enum):
    SHARED = "shared"
    PERSONAL = "personal"


class TransactionItem(BaseModel):
    name: str
    standardized_name: str | None = None
    quantity: float = Field(default=1.0)
    unit: str | None = None
    unit_price: float = Field(default=0.0)
    total_price: float = Field(default=0.0)


class TransactionBase(BaseModel):
    """3-level hierarchy: category → sub_category → merchant.

    `institution` is required for [투자/저축] expense transfers (bank/brokerage).
    `owner_id` is set by the server from the JWT, never from the client.
    """

    date: datetime
    amount: float = Field(ge=0)
    currency: Currency
    type: TransactionType
    account_type: AccountType = AccountType.PERSONAL

    # Level 1 — 대분류 (chart summary)
    category: str
    # Level 2 — 중분류 (purpose within category)
    sub_category: str
    # Level 3 — 상세 사용처 (free text / autocomplete)
    merchant: str = "미지정"

    # Financial institution for [투자/저축] expense only
    institution: str | None = None

    # Links [정산 › N빵 정산/환급] income to the original expense transaction
    settles_expense_id: str | None = None

    # Financial account this movement touches (card, bank, etc.)
    account_id: str | None = None
    # For TRANSFER / shared funding: the counterpart account
    counter_account_id: str | None = None
    # Links personal expense ↔ shared income for 공용 계좌 입금
    linked_transaction_id: str | None = None
    kind: TransactionKind = TransactionKind.NORMAL

    # Populated by stats/list layer — effective spend after settlements & refunds (read-only)
    effective_amount: float | None = None
    settled_amount: float | None = None
    refunded_amount: float | None = None

    # Set when expense is auto-generated from a subscription/installment schedule.
    subscription_billing_cycle: str | None = None
    subscription_id: str | None = None

    # Stock trading metadata
    is_stock_trade: bool = False
    trade_type: str | None = None  # "buy" | "sell"
    ticker: str | None = None
    shares: float | None = None
    price: float | None = None
    fee: float | None = None

    # Sub-items (line items) for detailed itemization
    items: list[TransactionItem] | None = None

    # Dining tip metadata (optional)
    tip_amount: float | None = None
    tip_percent: float | None = None
    subtotal: float | None = None
    tax_amount: float | None = None

    # Free-text memo / note
    note: str | None = None

    @field_validator(
        "category", "sub_category", "merchant", "institution", "ticker", "note", mode="before"
    )
    @classmethod
    def strip_strings(cls, v):
        if isinstance(v, str):
            return v.strip()
        return v


class TransactionCreate(TransactionBase):
    # Only the server may create relationships between ledger entries.
    linked_transaction_id: None = Field(default=None, exclude=True)


class SettlementOrigin(BaseModel):
    """The expense a settlement entry pays back, as shown on the settlement."""

    id: str
    date: datetime
    amount: float
    currency: Currency
    account_type: AccountType
    category: str
    sub_category: str
    merchant: str


class TransactionOut(TransactionBase):
    id: str
    owner_id: str
    # "settlement" for the two entries of a settlement paid across ledgers.
    pair_kind: str | None = None
    # Set on settlement entries when the user may see the settled expense.
    origin: SettlementOrigin | None = None


class CrossSettlementCreate(BaseModel):
    """Settle an expense with money from the other ledger (personal ↔ shared).

    `receive_account_id` is in the expense's ledger and receives the money;
    `pay_account_id` is in the other ledger and pays it.
    """

    expense_id: str
    amount: float = Field(gt=0)
    date: datetime
    receive_account_id: str
    pay_account_id: str
    note: str | None = None
