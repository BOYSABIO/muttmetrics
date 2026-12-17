"""Money (#268, #269): income from grooms, expenses, owner money, the cash box,
corrections, documents (receipts)."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Account = Literal["cash", "bank", "owner"]
PaidWith = Literal["cash", "bank", "owner"]
VatRate = Literal[0, 7, 19]
NoReceiptReason = Literal["not_given", "lost", "later", "self_made"]

# Large enough for a year's rent at once, small enough to catch a typo of 100x.
MAX_AMOUNT = Decimal("100000")


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    category_id: int
    slug: str
    name_en: str
    name_de: str
    default_vat_rate: int
    sort_order: int


class CashCountOut(BaseModel):
    count_id: int
    counted_on: date
    counted: Decimal
    expected: Decimal
    difference: Decimal
    note: str | None


class MoneySetupOut(BaseModel):
    """What the Money screen needs before it can show a form."""

    starts_on: date
    bank_enabled: bool
    today: date
    categories: list[CategoryOut]
    # VAT inside groom prices and tips.
    income_vat_rate: int
    # Whether the cash box's starting amount has been entered.
    opening_set: bool
    last_count: CashCountOut | None


class SettingsIn(BaseModel):
    """What can be changed in the app (the rest lives in ops/books.py)."""

    income_vat_rate: VatRate


class OpeningIn(BaseModel):
    """Cash in the box when the books start: counted once."""

    amount: Decimal = Field(ge=0, le=MAX_AMOUNT, decimal_places=2)


class CashCountIn(BaseModel):
    counted_on: date
    counted: Decimal = Field(ge=0, le=MAX_AMOUNT, decimal_places=2)
    # When the count doesn't match the books: the owner took money out, put
    # money in, or it's an unexplained difference (then a note is required).
    explain: Literal["owner_draw", "owner_contribution", "difference"] | None = None
    note: str | None = Field(default=None, max_length=500)


class ExpenseLineIn(BaseModel):
    """One VAT rate's part of a receipt (most receipts have one line)."""

    gross: Decimal = Field(gt=0, le=MAX_AMOUNT, decimal_places=2)
    vat_rate: VatRate
    # As printed on the receipt; worked out from gross and rate when left out.
    vat_amount: Decimal | None = Field(default=None, ge=0, decimal_places=2)


class ExpenseIn(BaseModel):
    happened_on: date
    paid_with: PaidWith
    category_id: int
    counterparty: str = Field(min_length=1, max_length=200)
    # Full name and address: required when there's no receipt (self-made receipt).
    counterparty_address: str | None = Field(default=None, max_length=500)
    # "What was it for?": required when there's no receipt.
    note: str | None = Field(default=None, max_length=2000)
    lines: list[ExpenseLineIn] = Field(min_length=1, max_length=3)
    # Required when no receipt file comes with the expense.
    no_receipt_reason: NoReceiptReason | None = None
    # A document already on file (a correction keeps its paper and number).
    existing_document_id: int | None = None
    # The number printed on the receipt or invoice by the shop, if worth keeping.
    external_number: str | None = Field(default=None, max_length=100)


class OwnerMoneyIn(BaseModel):
    """Owner money moving into (contribution) or out of (draw) the business."""

    happened_on: date
    direction: Literal["in", "out"]
    account: Literal["cash", "bank"]
    amount: Decimal = Field(gt=0, le=MAX_AMOUNT, decimal_places=2)
    note: str | None = Field(default=None, max_length=2000)


class ReverseIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class FileRef(BaseModel):
    file_id: int
    content_type: str


class DocumentRef(BaseModel):
    """The paper behind an entry: our filing number, and its photos or PDFs."""

    document_id: int
    # Our filing number (B-2026-0001), on every received document.
    number: str | None
    kind: str
    external_number: str | None
    files: list[FileRef]


class EntryOut(BaseModel):
    entry_id: int
    group_key: uuid.UUID
    happened_on: date
    entered_at: datetime
    account: Account
    direction: Literal["in", "out"]
    kind: str
    gross: Decimal
    vat_rate: Decimal | None
    vat_amount: Decimal
    net: Decimal
    category_id: int | None
    category_name: str | None
    counterparty: str | None
    counterparty_address: str | None
    note: str | None
    no_receipt_reason: NoReceiptReason | None
    reverses_id: int | None
    reason: str | None
    # The counter-entry that cancelled this one, if any.
    reversed_by: int | None
    external_ref: str | None
    document: DocumentRef | None
    # Income from a groom: its visit, and a label like "Rex · Full groom".
    visit_id: int | None
    visit_label: str | None


class MonthTotals(BaseModel):
    """The month at a glance, corrections netted out (all filters ignored)."""

    income_gross: Decimal
    income_vat: Decimal
    income_net: Decimal
    expenses_gross: Decimal
    expenses_vat: Decimal
    expenses_net: Decimal
    # Income minus expenses, both without VAT (what the accountant's EÜR uses).
    profit: Decimal
    # VAT collected on grooms minus VAT paid on receipts. Negative: money back.
    vat_to_pay: Decimal
    # What the books say is in the cash box at the end of the month (or today).
    cash_box: Decimal
    grooms: int
    # Expenses saved as "I'll add it later" whose receipt hasn't been attached.
    receipts_to_follow: int
    # Owner money this month: put in (incl. costs paid from own money) / taken out.
    owner_in: Decimal
    owner_out: Decimal


class PeriodMoneyOut(BaseModel):
    """Any range's money at a glance (Home's Month and All views, the saved
    groom's week): the same figures as Money's month, for start..end."""

    start: date
    end: date
    # Nothing before this is in the books.
    books_start: date
    income_vat_rate: int
    totals: MonthTotals


class EntriesOut(BaseModel):
    """A range's entries (newest first) and its totals.

    ``month`` is the range's first day (kept for older callers). With a
    ``limit``, ``has_more`` says there are older groups to ask for.
    """

    month: date
    start: date | None = None
    end: date | None = None
    totals: MonthTotals
    entries: list[EntryOut]
    has_more: bool = False


class SavedOut(BaseModel):
    """What a save produced: its entries, and the number to write on the paper."""

    group_key: uuid.UUID
    entries: list[EntryOut]
    document_number: str | None


class CounterpartyOut(BaseModel):
    """A shop or supplier used before, with what it was last booked as."""

    name: str
    category_id: int | None
    vat_rate: Decimal | None
    last_used: date
