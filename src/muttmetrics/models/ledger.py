"""The books (#267, #268): money records that are never rewritten.

``ledger_entry``, ``document``, ``document_file``, ``entry_document`` and
``cash_count`` are append-only: Postgres
triggers refuse UPDATE, DELETE and TRUNCATE (migration f2a3b4c5d6e7). A mistake
is fixed by a counter-entry (``reverses_id`` + ``reason``). The services in
``muttmetrics.api.services.money`` are the only writers; see
docs/runbooks/money.md.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Computed,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from muttmetrics.db.base import Base

ACCOUNTS = ("cash", "bank", "owner")
DIRECTIONS = ("in", "out")
KINDS = (
    "expense",
    "income",
    "owner_contribution",
    "owner_draw",
    "transfer",
    "cash_difference",
    "opening",
)
VAT_RATES = (0, 7, 19)
NO_RECEIPT_REASONS = ("not_given", "lost", "later", "self_made")
RECEIPT_TYPES = ("image/jpeg", "application/pdf", "application/xml")
DOCUMENT_DIRECTIONS = ("received", "issued")
# Received: what the groomer gets. Issued: what the groomer hands out (later steps).
DOCUMENT_KINDS = (
    "receipt",
    "invoice",
    "self_made",
    "contract",
    "bank_statement",
    "receipt_book",
    "card_receipt",
    "till_receipt",
)
_KINDS_SQL = ", ".join(f"'{k}'" for k in DOCUMENT_KINDS)


class LedgerCategory(Base):
    """Expense categories: English in the app, German on the export."""

    __tablename__ = "ledger_category"
    __table_args__ = (
        CheckConstraint("kind IN ('expense', 'income')", name="ck_ledger_category_kind"),
        CheckConstraint("default_vat_rate IN (0, 7, 19)", name="ck_ledger_category_vat"),
        UniqueConstraint("slug", name="uq_ledger_category_slug"),
    )

    category_id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String, nullable=False)
    name_en: Mapped[str] = mapped_column(String, nullable=False)
    name_de: Mapped[str] = mapped_column(String, nullable=False)
    kind: Mapped[str] = mapped_column(String, nullable=False, server_default="expense")
    default_vat_rate: Mapped[Decimal] = mapped_column(Numeric(4, 2), nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class Document(Base):
    """The paper behind an entry. A received one carries our filing number,
    ``B-2026-0001``, from the moment its expense is saved, photo or not."""

    __tablename__ = "document"
    __table_args__ = (
        CheckConstraint("direction IN ('received', 'issued')", name="ck_document_direction"),
        CheckConstraint(f"kind IN ({_KINDS_SQL})", name="ck_document_kind"),
        CheckConstraint(
            "(direction = 'received') = (year IS NOT NULL AND seq IS NOT NULL)",
            name="ck_document_number_when_received",
        ),
        CheckConstraint("seq IS NULL OR seq > 0", name="ck_document_seq"),
        UniqueConstraint("year", "seq", name="uq_document_year_seq"),
        UniqueConstraint("number", name="uq_document_number"),
    )

    document_id: Mapped[int] = mapped_column(primary_key=True)
    direction: Mapped[str] = mapped_column(String, nullable=False)
    kind: Mapped[str] = mapped_column(String, nullable=False)
    year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    seq: Mapped[int | None] = mapped_column(Integer, nullable=True)
    number: Mapped[str | None] = mapped_column(
        String,
        Computed(
            "CASE WHEN seq IS NULL THEN NULL ELSE "
            "'B-' || year::text || '-' || lpad(seq::text, greatest(4, length(seq::text)), '0') "
            "END",
            persisted=True,
        ),
        nullable=True,
    )
    # The number printed by whoever issued it (shop, card terminal), if any.
    external_number: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class DocumentFile(Base):
    """A photo, PDF or e-invoice of a document, added with the entry or later."""

    __tablename__ = "document_file"
    __table_args__ = (
        CheckConstraint("byte_size > 0", name="ck_document_file_byte_size"),
        CheckConstraint(
            "content_type IN ('image/jpeg', 'application/pdf', 'application/xml')",
            name="ck_document_file_content_type",
        ),
        UniqueConstraint("storage_key", name="uq_document_file_storage_key"),
        Index("ix_document_file_document_id", "document_id"),
    )

    file_id: Mapped[int] = mapped_column(primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("document.document_id"), nullable=False)
    storage_key: Mapped[str] = mapped_column(Text, nullable=False)
    content_type: Mapped[str] = mapped_column(String, nullable=False)
    byte_size: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class LedgerEntry(Base):
    """One movement of money. Gross = net + VAT. Never changed once written."""

    __tablename__ = "ledger_entry"
    __table_args__ = (
        CheckConstraint("account IN ('cash', 'bank', 'owner')", name="ck_ledger_entry_account"),
        CheckConstraint("direction IN ('in', 'out')", name="ck_ledger_entry_direction"),
        CheckConstraint(
            "kind IN ('expense', 'income', 'owner_contribution', 'owner_draw', "
            "'transfer', 'cash_difference', 'opening')",
            name="ck_ledger_entry_kind",
        ),
        CheckConstraint("gross > 0", name="ck_ledger_entry_gross"),
        CheckConstraint(
            "vat_rate IS NULL OR vat_rate IN (0, 7, 19)", name="ck_ledger_entry_vat_rate"
        ),
        CheckConstraint(
            "vat_amount >= 0 AND vat_amount <= gross", name="ck_ledger_entry_vat_amount"
        ),
        CheckConstraint(
            "vat_rate IS NOT NULL OR vat_amount = 0", name="ck_ledger_entry_vat_needs_rate"
        ),
        CheckConstraint("gross = net + vat_amount", name="ck_ledger_entry_gross_is_net_plus_vat"),
        CheckConstraint(
            "kind <> 'expense' OR category_id IS NOT NULL",
            name="ck_ledger_entry_expense_category",
        ),
        CheckConstraint(
            "kind <> 'income' OR (category_id IS NOT NULL AND vat_rate IS NOT NULL)",
            name="ck_ledger_entry_income_category",
        ),
        CheckConstraint(
            "no_receipt_reason IS NULL OR no_receipt_reason IN "
            "('not_given', 'lost', 'later', 'self_made')",
            name="ck_ledger_entry_no_receipt_reason",
        ),
        CheckConstraint(
            "reverses_id IS NULL OR length(trim(coalesce(reason, ''))) > 0",
            name="ck_ledger_entry_reversal_reason",
        ),
        UniqueConstraint("reverses_id", name="uq_ledger_entry_reverses_id"),
        Index("ix_ledger_entry_happened_on", "happened_on"),
        Index("ix_ledger_entry_group_key", "group_key"),
        Index("ix_ledger_entry_visit_id", "visit_id"),
    )

    entry_id: Mapped[int] = mapped_column(primary_key=True)
    group_key: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    happened_on: Mapped[date] = mapped_column(Date, nullable=False)
    entered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    account: Mapped[str] = mapped_column(String, nullable=False)
    direction: Mapped[str] = mapped_column(String, nullable=False)
    kind: Mapped[str] = mapped_column(String, nullable=False)
    gross: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    vat_rate: Mapped[Decimal | None] = mapped_column(Numeric(4, 2), nullable=True)
    vat_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, server_default="0")
    net: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("ledger_category.category_id"), nullable=True
    )
    counterparty: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Full name and address of who was paid: required on a self-made receipt.
    counterparty_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    no_receipt_reason: Mapped[str | None] = mapped_column(String, nullable=True)
    reverses_id: Mapped[int | None] = mapped_column(
        ForeignKey("ledger_entry.entry_id"), nullable=True
    )
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    # An outside reference (a bank transaction ID) for matching an import later.
    external_ref: Mapped[str | None] = mapped_column(Text, nullable=True)
    # A groom's income points at its visit. Not a foreign key: a visit can be
    # deleted, its (corrected) income stays in the books.
    visit_id: Mapped[int | None] = mapped_column(Integer, nullable=True)


class EntryDocument(Base):
    """Which document belongs to which entry."""

    __tablename__ = "entry_document"
    __table_args__ = (Index("ix_entry_document_document_id", "document_id"),)

    entry_id: Mapped[int] = mapped_column(ForeignKey("ledger_entry.entry_id"), primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("document.document_id"), primary_key=True)
    linked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class BooksSetting(Base):
    """One row: when the books start, and whether the bank account is in use."""

    __tablename__ = "books_setting"
    __table_args__ = (
        CheckConstraint("setting_id = 1", name="ck_books_setting_single_row"),
        CheckConstraint("income_vat_rate IN (0, 7, 19)", name="ck_books_setting_income_vat_rate"),
    )

    setting_id: Mapped[int] = mapped_column(primary_key=True)
    starts_on: Mapped[date] = mapped_column(Date, nullable=False)
    bank_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    # VAT inside groom prices and tips (prices are what the customer pays).
    income_vat_rate: Mapped[Decimal] = mapped_column(
        Numeric(4, 2), nullable=False, server_default="19"
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class CashCount(Base):
    """One count of the cash box: counted, what the books expected, and the
    difference entry's group when they didn't match. Never changed."""

    __tablename__ = "cash_count"
    __table_args__ = (CheckConstraint("counted >= 0", name="ck_cash_count_counted"),)

    count_id: Mapped[int] = mapped_column(primary_key=True)
    counted_on: Mapped[date] = mapped_column(Date, nullable=False)
    counted: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    expected: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    difference_group: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
