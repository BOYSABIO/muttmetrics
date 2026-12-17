"""ledger: money records that can't be rewritten: income, expenses, cash, documents (2026-12, #268)

Revision ID: f2a3b4c5d6e7
Revises: e1f2a3b4c5d6
Create Date: 2026-12-14

Step 1 of the books (#267). Everything here is append-only: a mistake is
fixed by a counter-entry with a reason, never by changing or deleting a row
(GoBD: changes must stay traceable). Triggers refuse UPDATE, DELETE and
TRUNCATE on the four record tables, so not even a bug can rewrite them.

ledger_category  Expense and income categories: English in the app, German on
                 the export, with a default VAT rate. Seeded here (not private
                 data).
document         The paper behind an entry, in either direction. Received
                 (a shop receipt, an invoice, a self-made receipt) gets our
                 filing number per year, B-2026-0001, the moment its expense is
                 saved, photo or not; the number is written on the paper.
                 Issued (later: a receipt-book copy, a card or till receipt for
                 a groom) keeps only the issuer's number. external_number is the
                 number printed by whoever issued it, when there is one.
document_file    A photo, PDF or e-invoice of a document under
                 PHOTO_ROOT/receipts/. Added with the entry or any time later,
                 without touching the document or the entry.
ledger_entry     One movement of money. Gross = net + VAT, always.
                 group_key ties together what was saved at once (the lines of a
                 split-VAT receipt, an own-money payment's two halves).
                 reverses_id + reason make a counter-entry. external_ref holds
                 an outside reference (a bank transaction ID) for checking the
                 books against an import later. visit_id ties a groom's income
                 to its visit: a plain number, not a foreign key, because a
                 visit can be deleted while its (corrected) income must stay.
cash_count       Each count of the cash box: what was counted, what the books
                 expected, and the difference entry if they didn't match.
entry_document   Which document belongs to which entry.
books_setting    One row: when the books start (no entry may be dated before),
                 whether the bank account (and so card payments) is in use yet,
                 and the VAT rate inside groom prices. A setting, so it
                 can be changed (ops/books.py); it starts at the first logged
                 visit.

visit.paid_with  Cash or card for a groom (card only once the bank is on).

The amounts themselves are the salon's own data: they live in this database
only, never in the repo.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "f2a3b4c5d6e7"
down_revision: str | Sequence[str] | None = "e1f2a3b4c5d6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Frozen copy of the starting categories as of this revision:
# (slug, name_en, name_de, default VAT %, sort order[, kind])
CATEGORIES: tuple[tuple, ...] = (
    ("rent", "Rent & service charges", "Miete & Nebenkosten", 0, 10),
    ("utilities", "Electricity & water", "Strom & Wasser", 19, 20),
    ("supplies", "Grooming products & supplies", "Pflegeprodukte & Verbrauchsmaterial", 19, 30),
    ("tools", "Tools & equipment", "Werkzeug & Geräte", 19, 40),
    ("repairs", "Repairs & maintenance", "Reparaturen & Instandhaltung", 19, 50),
    ("insurance", "Insurance", "Versicherungen", 0, 60),
    ("advertising", "Advertising", "Werbung", 19, 70),
    ("phone_internet", "Phone & internet", "Telefon & Internet", 19, 80),
    ("accountant", "Accountant & bookkeeping", "Steuerberatung & Buchführung", 19, 90),
    ("bank_fees", "Bank & payment fees", "Bank- & Zahlungsgebühren", 0, 100),
    ("vehicle", "Vehicle", "Fahrzeugkosten", 19, 110),
    ("training", "Training", "Fortbildung", 19, 120),
    ("office_other", "Office & other", "Bürobedarf & Sonstiges", 19, 130),
    ("grooming", "Grooming", "Erlöse Hundepflege", 19, 200, "income"),
    ("tips", "Tips", "Trinkgelder", 19, 210, "income"),
)

APPEND_ONLY_TABLES = (
    "ledger_entry",
    "document",
    "document_file",
    "entry_document",
    "cash_count",
)

DOCUMENT_KINDS = (
    # received
    "receipt",
    "invoice",
    "self_made",
    "contract",
    "bank_statement",
    # issued (for later steps)
    "receipt_book",
    "card_receipt",
    "till_receipt",
)

# migration-safety: reviewed - upgrade() destroys nothing. The words DELETE and
# TRUNCATE appear only in the triggers that *refuse* deletes and truncates on
# the new tables.


def upgrade() -> None:
    op.create_table(
        "ledger_category",
        sa.Column("category_id", sa.Integer(), primary_key=True),
        sa.Column("slug", sa.String(), nullable=False),
        sa.Column("name_en", sa.String(), nullable=False),
        sa.Column("name_de", sa.String(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False, server_default="expense"),
        sa.Column("default_vat_rate", sa.Numeric(4, 2), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.CheckConstraint("kind IN ('expense', 'income')", name="ck_ledger_category_kind"),
        sa.CheckConstraint("default_vat_rate IN (0, 7, 19)", name="ck_ledger_category_vat"),
        sa.UniqueConstraint("slug", name="uq_ledger_category_slug"),
    )

    kinds = ", ".join(f"'{k}'" for k in DOCUMENT_KINDS)
    op.create_table(
        "document",
        sa.Column("document_id", sa.Integer(), primary_key=True),
        sa.Column("direction", sa.String(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=True),
        sa.Column("seq", sa.Integer(), nullable=True),
        sa.Column(
            "number",
            sa.String(),
            sa.Computed(
                "CASE WHEN seq IS NULL THEN NULL ELSE "
                "'B-' || year::text || '-' || lpad(seq::text, greatest(4, length(seq::text)), '0') "
                "END",
                persisted=True,
            ),
            nullable=True,
        ),
        sa.Column("external_number", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("direction IN ('received', 'issued')", name="ck_document_direction"),
        sa.CheckConstraint(f"kind IN ({kinds})", name="ck_document_kind"),
        # Our filing number belongs to every received document, and only to those.
        sa.CheckConstraint(
            "(direction = 'received') = (year IS NOT NULL AND seq IS NOT NULL)",
            name="ck_document_number_when_received",
        ),
        sa.CheckConstraint("seq IS NULL OR seq > 0", name="ck_document_seq"),
        sa.UniqueConstraint("year", "seq", name="uq_document_year_seq"),
        sa.UniqueConstraint("number", name="uq_document_number"),
    )

    op.create_table(
        "document_file",
        sa.Column("file_id", sa.Integer(), primary_key=True),
        sa.Column(
            "document_id",
            sa.Integer(),
            sa.ForeignKey("document.document_id"),
            nullable=False,
        ),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("content_type", sa.String(), nullable=False),
        sa.Column("byte_size", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column(
            "added_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("byte_size > 0", name="ck_document_file_byte_size"),
        sa.CheckConstraint(
            "content_type IN ('image/jpeg', 'application/pdf', 'application/xml')",
            name="ck_document_file_content_type",
        ),
        sa.UniqueConstraint("storage_key", name="uq_document_file_storage_key"),
    )
    op.create_index("ix_document_file_document_id", "document_file", ["document_id"])

    op.create_table(
        "ledger_entry",
        sa.Column("entry_id", sa.Integer(), primary_key=True),
        sa.Column("group_key", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("happened_on", sa.Date(), nullable=False),
        sa.Column(
            "entered_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("account", sa.String(), nullable=False),
        sa.Column("direction", sa.String(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("gross", sa.Numeric(12, 2), nullable=False),
        sa.Column("vat_rate", sa.Numeric(4, 2), nullable=True),
        sa.Column("vat_amount", sa.Numeric(12, 2), nullable=False, server_default="0"),
        sa.Column("net", sa.Numeric(12, 2), nullable=False),
        sa.Column(
            "category_id",
            sa.Integer(),
            sa.ForeignKey("ledger_category.category_id"),
            nullable=True,
        ),
        sa.Column("counterparty", sa.Text(), nullable=True),
        # Full name and address of who was paid: required on a self-made receipt.
        sa.Column("counterparty_address", sa.Text(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("no_receipt_reason", sa.String(), nullable=True),
        sa.Column(
            "reverses_id",
            sa.Integer(),
            sa.ForeignKey("ledger_entry.entry_id"),
            nullable=True,
        ),
        sa.Column("reason", sa.Text(), nullable=True),
        # An outside reference (a bank transaction ID) for matching an import later.
        sa.Column("external_ref", sa.Text(), nullable=True),
        sa.Column("visit_id", sa.Integer(), nullable=True),
        sa.CheckConstraint("account IN ('cash', 'bank', 'owner')", name="ck_ledger_entry_account"),
        sa.CheckConstraint("direction IN ('in', 'out')", name="ck_ledger_entry_direction"),
        sa.CheckConstraint(
            "kind IN ('expense', 'income', 'owner_contribution', 'owner_draw', "
            "'transfer', 'cash_difference', 'opening')",
            name="ck_ledger_entry_kind",
        ),
        sa.CheckConstraint("gross > 0", name="ck_ledger_entry_gross"),
        sa.CheckConstraint(
            "vat_rate IS NULL OR vat_rate IN (0, 7, 19)", name="ck_ledger_entry_vat_rate"
        ),
        sa.CheckConstraint(
            "vat_amount >= 0 AND vat_amount <= gross", name="ck_ledger_entry_vat_amount"
        ),
        sa.CheckConstraint(
            "vat_rate IS NOT NULL OR vat_amount = 0", name="ck_ledger_entry_vat_needs_rate"
        ),
        sa.CheckConstraint(
            "gross = net + vat_amount", name="ck_ledger_entry_gross_is_net_plus_vat"
        ),
        sa.CheckConstraint(
            "kind <> 'expense' OR category_id IS NOT NULL",
            name="ck_ledger_entry_expense_category",
        ),
        sa.CheckConstraint(
            "kind <> 'income' OR (category_id IS NOT NULL AND vat_rate IS NOT NULL)",
            name="ck_ledger_entry_income_category",
        ),
        sa.CheckConstraint(
            "no_receipt_reason IS NULL OR no_receipt_reason IN "
            "('not_given', 'lost', 'later', 'self_made')",
            name="ck_ledger_entry_no_receipt_reason",
        ),
        sa.CheckConstraint(
            "reverses_id IS NULL OR length(trim(coalesce(reason, ''))) > 0",
            name="ck_ledger_entry_reversal_reason",
        ),
        sa.UniqueConstraint("reverses_id", name="uq_ledger_entry_reverses_id"),
    )
    op.create_index("ix_ledger_entry_happened_on", "ledger_entry", ["happened_on"])
    op.create_index("ix_ledger_entry_group_key", "ledger_entry", ["group_key"])
    op.create_index("ix_ledger_entry_visit_id", "ledger_entry", ["visit_id"])

    op.create_table(
        "entry_document",
        sa.Column(
            "entry_id",
            sa.Integer(),
            sa.ForeignKey("ledger_entry.entry_id"),
            primary_key=True,
        ),
        sa.Column(
            "document_id",
            sa.Integer(),
            sa.ForeignKey("document.document_id"),
            primary_key=True,
        ),
        sa.Column(
            "linked_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_entry_document_document_id", "entry_document", ["document_id"])

    op.create_table(
        "books_setting",
        sa.Column("setting_id", sa.Integer(), primary_key=True),
        sa.Column("starts_on", sa.Date(), nullable=False),
        sa.Column("bank_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        # VAT contained in groom prices and tips (prices are what the customer pays).
        sa.Column("income_vat_rate", sa.Numeric(4, 2), nullable=False, server_default="19"),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("setting_id = 1", name="ck_books_setting_single_row"),
        sa.CheckConstraint(
            "income_vat_rate IN (0, 7, 19)", name="ck_books_setting_income_vat_rate"
        ),
    )

    op.create_table(
        "cash_count",
        sa.Column("count_id", sa.Integer(), primary_key=True),
        sa.Column("counted_on", sa.Date(), nullable=False),
        sa.Column("counted", sa.Numeric(12, 2), nullable=False),
        sa.Column("expected", sa.Numeric(12, 2), nullable=False),
        # The cash_difference entry, when counted and expected didn't match.
        sa.Column("difference_group", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("counted >= 0", name="ck_cash_count_counted"),
    )

    op.add_column("visit", sa.Column("paid_with", sa.String(), nullable=True))
    op.create_check_constraint(
        "ck_visit_paid_with", "visit", "paid_with IS NULL OR paid_with IN ('cash', 'card')"
    )

    # Append-only: the record tables refuse to be changed or emptied.
    op.execute(
        """
        CREATE FUNCTION ledger_append_only() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION
                '% rows are never changed or deleted: record a correction instead',
                TG_TABLE_NAME;
        END
        $$
        """
    )
    for table in APPEND_ONLY_TABLES:
        op.execute(
            f"""
            CREATE TRIGGER {table}_no_update_delete
            BEFORE UPDATE OR DELETE ON {table}
            FOR EACH ROW EXECUTE FUNCTION ledger_append_only()
            """
        )
        op.execute(
            f"""
            CREATE TRIGGER {table}_no_truncate
            BEFORE TRUNCATE ON {table}
            FOR EACH STATEMENT EXECUTE FUNCTION ledger_append_only()
            """
        )

    for slug, name_en, name_de, vat, order, *kind in CATEGORIES:
        op.execute(
            sa.text(
                "INSERT INTO ledger_category "
                "(slug, name_en, name_de, default_vat_rate, sort_order, kind) "
                "VALUES (:slug, :en, :de, :vat, :order, :kind)"
            ).bindparams(
                slug=slug,
                en=name_en,
                de=name_de,
                vat=vat,
                order=order,
                kind=kind[0] if kind else "expense",
            )
        )

    # The books start at the first logged visit for now (still being decided).
    op.execute(
        """
        INSERT INTO books_setting (setting_id, starts_on)
        SELECT 1, COALESCE(MIN(visit_date), CURRENT_DATE) FROM visit
        """
    )


def downgrade() -> None:
    # Dropping a table doesn't fire its row triggers; the money records go
    # with it. Never run this on the box without a backup.
    # IF EXISTS, and the old names too (receipt, entry_receipt): a dev database
    # that ran an earlier draft of this revision before 0.12.0 was released can
    # still step back cleanly.
    op.execute("ALTER TABLE visit DROP CONSTRAINT IF EXISTS ck_visit_paid_with")
    op.execute("ALTER TABLE visit DROP COLUMN IF EXISTS paid_with")
    for table in (
        "cash_count",
        "books_setting",
        "entry_document",
        "entry_receipt",
        "ledger_entry",
        "document_file",
        "document",
        "receipt",
        "ledger_category",
    ):
        op.execute(f"DROP TABLE IF EXISTS {table}")
    op.execute("DROP FUNCTION IF EXISTS ledger_append_only()")
