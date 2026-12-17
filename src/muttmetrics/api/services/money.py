"""The books (#267, #268, #269): the only code that writes money records.

Rules (docs/runbooks/money.md):

- Records are never changed. A mistake is fixed by reversing the whole group it
  was saved in (``reverse_group``): a counter-entry per entry, same date, same
  amounts, opposite direction, with a reason. Postgres enforces it too.
- Gross = net + VAT on every row. VAT is worked out from the gross and the rate
  unless the receipt prints a slightly different amount (rounding), which is
  accepted within ``VAT_TOLERANCE``.
- Paid with the owner's own money: the expense goes out of the ``owner``
  account and an owner contribution for the same total comes in, so profit
  sees the cost and the cash box doesn't move.
- An expense needs a receipt file or a reason why there is none. Without one
  (not given, lost) it becomes a self-made receipt (Eigenbeleg): it then needs
  the full name and address of who was paid and what it was for, and it carries
  no VAT, because VAT can't be claimed back without a proper receipt. "I'll add
  it later" is the exception: it waits for the receipt and keeps its VAT.
- A groom's income books itself: saving a completed visit writes its price and
  tip as income (VAT inside, at the rate in books_setting). Editing, cancelling
  or deleting the visit reverses that income and books the new figures, so
  the history stays visible. Income is never corrected by hand.
- The cash box: an opening amount, then counts. A count that doesn't match the
  books is explained as money taken out or put in by the owner, or recorded as
  a cash difference with a note.
- Every expense gets a document with our filing number (B-2026-0001) the
  moment it is saved, receipt photo or not: the number goes on the paper. The
  number is taken inside that save, so a cancelled form never leaves a gap in a
  year's numbers. Photos and PDFs attach to the document, then or later.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.orm import Session

from muttmetrics.api.schemas.money import (
    CashCountIn,
    CashCountOut,
    CounterpartyOut,
    DocumentRef,
    EntryOut,
    ExpenseIn,
    FileRef,
    MonthTotals,
    OwnerMoneyIn,
)
from muttmetrics.media import receipts, storage
from muttmetrics.models import (
    BooksSetting,
    CashCount,
    Document,
    DocumentFile,
    EntryDocument,
    LedgerCategory,
    LedgerEntry,
    Pet,
    Service,
    Visit,
)
from muttmetrics.services.ledger import (  # noqa: F401  (re-exported for the routes)
    CENT,
    book_all_visits,
    books_setting,
    cash_balance,
    income_in_books,
    live_income,
    not_reversed,
    reverse_entries,
    sync_visit_income,
    vat_from_gross,
)

# No receipt for these: the entry is a self-made receipt (see the module docstring).
SELF_MADE_REASONS = ("not_given", "lost", "self_made")
# A receipt's printed VAT may differ from gross × rate by rounding per item.
VAT_TOLERANCE = Decimal("0.10")


class MoneyError(ValueError):
    """A request the books can't accept. ``status`` is the HTTP answer."""

    def __init__(self, message: str, status: int = 422) -> None:
        super().__init__(message)
        self.status = status


@dataclass
class Saved:
    group_key: uuid.UUID
    entries: list[LedgerEntry]
    document: Document | None


def check_paid_with(session: Session, paid_with: str | None) -> None:
    if paid_with == "card" and not books_setting(session).bank_enabled:
        raise MoneyError("Card payments start once the card reader is switched on.")


def _check_date(setting: BooksSetting, happened_on: date, today: date) -> None:
    if happened_on < setting.starts_on:
        raise MoneyError(
            f"The books start on {setting.starts_on:%d %b %Y}; this date is before that."
        )
    if happened_on > today:
        raise MoneyError("That date is in the future.")


def _check_account(setting: BooksSetting, account: str) -> None:
    if account == "bank" and not setting.bank_enabled:
        raise MoneyError("The bank account isn't switched on yet.")


# ---------------------------------------------------------------------------
# Receipts
# ---------------------------------------------------------------------------


def _next_seq(session: Session, year: int) -> int:
    # One number at a time per year, even with two saves at once.
    session.execute(text("SELECT pg_advisory_xact_lock(268, :year)"), {"year": year})
    current = session.scalar(select(func.max(Document.seq)).where(Document.year == year))
    return (current or 0) + 1


def new_received_document(
    session: Session, year: int, kind: str, external_number: str | None = None
) -> Document:
    """A received document with the year's next filing number."""
    document = Document(
        direction="received",
        kind=kind,
        year=year,
        seq=_next_seq(session, year),
        external_number=external_number,
    )
    session.add(document)
    session.flush()
    return document


def store_file(session: Session, document: Document, raw: bytes, year: int) -> DocumentFile:
    """Write the file, then its row. Raises MoneyError for a bad file."""
    try:
        data, content_type = receipts.process_receipt(raw)
    except receipts.ReceiptTooLarge as exc:
        raise MoneyError(str(exc), status=413) from exc
    except receipts.ReceiptRejected as exc:
        raise MoneyError(str(exc), status=415) from exc

    key = receipts.build_key(year, content_type)
    storage.write_bytes(key, data)
    row = DocumentFile(
        document_id=document.document_id,
        storage_key=key,
        content_type=content_type,
        byte_size=len(data),
        sha256=storage.sha256_of(data),
    )
    try:
        session.add(row)
        session.flush()
    except Exception:
        # No row points at the file: remove it (best effort, never hides the error).
        try:
            storage.delete(key)
        except OSError:
            pass
        raise
    return row


def _files_of(session: Session, document_id: int) -> int:
    return (
        session.scalar(
            select(func.count())
            .select_from(DocumentFile)
            .where(DocumentFile.document_id == document_id)
        )
        or 0
    )


def _link(session: Session, document: Document, entries: list[LedgerEntry]) -> None:
    for entry in entries:
        session.add(EntryDocument(entry_id=entry.entry_id, document_id=document.document_id))
    session.flush()


# ---------------------------------------------------------------------------
# Writing
# ---------------------------------------------------------------------------


def _line_amounts(gross: Decimal, rate: int, printed: Decimal | None) -> tuple[Decimal, Decimal]:
    """(vat, net) for one line, checking a printed VAT amount against the rate."""
    computed = vat_from_gross(gross, rate)
    if printed is None:
        vat = computed
    else:
        if rate == 0 and printed != 0:
            raise MoneyError("A 0% line can't have VAT.")
        if abs(printed - computed) > VAT_TOLERANCE:
            raise MoneyError(
                f"The VAT ({printed}) doesn't fit {rate}% of {gross} (about {computed})."
            )
        vat = printed
    return vat, gross - vat


def create_expense(
    session: Session, body: ExpenseIn, receipt_file: bytes | None, today: date
) -> Saved:
    setting = books_setting(session)
    _check_date(setting, body.happened_on, today)
    _check_account(setting, body.paid_with)

    category = session.get(LedgerCategory, body.category_id)
    if category is None or category.kind != "expense" or not category.active:
        raise MoneyError("Pick a category from the list.")

    counterparty = body.counterparty.strip()
    if not counterparty:
        raise MoneyError("Say who was paid (shop, landlord, supplier).")
    note = (body.note or "").strip() or None
    address = (body.counterparty_address or "").strip() or None
    external_number = (body.external_number or "").strip() or None

    existing: Document | None = None
    if body.existing_document_id is not None:
        if receipt_file is not None:
            raise MoneyError("Either a new receipt or the one on file, not both.")
        existing = session.get(Document, body.existing_document_id)
        if existing is None or existing.direction != "received":
            raise MoneyError("That receipt isn't on file.", status=404)

    # Why there's no receipt file, if there isn't one (stays on the entry).
    reason: str | None
    if receipt_file is not None:
        reason = None
    elif existing is not None:
        if _files_of(session, existing.document_id):
            reason = None
        elif existing.kind == "self_made":
            reason = (
                body.no_receipt_reason
                if body.no_receipt_reason in SELF_MADE_REASONS
                else "not_given"
            )
        else:
            reason = "later"
    else:
        if body.no_receipt_reason is None:
            raise MoneyError("Add the receipt, or say why there isn't one.")
        reason = body.no_receipt_reason

    if reason in SELF_MADE_REASONS:
        if address is None:
            raise MoneyError("Without a receipt, add the full name and address of who was paid.")
        if note is None:
            raise MoneyError("Without a receipt, say what it was for.")
        if any(line.vat_rate != 0 for line in body.lines):
            raise MoneyError(
                "Without a receipt the VAT can't be claimed back: save it with VAT None."
            )

    group_key = uuid.uuid4()
    entries: list[LedgerEntry] = []
    for line in body.lines:
        vat, net = _line_amounts(line.gross, line.vat_rate, line.vat_amount)
        entries.append(
            LedgerEntry(
                group_key=group_key,
                happened_on=body.happened_on,
                account=body.paid_with,
                direction="out",
                kind="expense",
                gross=line.gross,
                vat_rate=Decimal(line.vat_rate).quantize(CENT),
                vat_amount=vat,
                net=net,
                category_id=category.category_id,
                counterparty=counterparty,
                counterparty_address=address,
                note=note,
                no_receipt_reason=reason,
            )
        )

    if body.paid_with == "owner":
        # His own money came into the business to pay this: not income, no VAT.
        total = sum((line.gross for line in body.lines), Decimal("0"))
        entries.append(
            LedgerEntry(
                group_key=group_key,
                happened_on=body.happened_on,
                account="owner",
                direction="in",
                kind="owner_contribution",
                gross=total,
                vat_rate=None,
                vat_amount=Decimal("0"),
                net=total,
                counterparty=counterparty,
                note=note,
            )
        )

    session.add_all(entries)
    session.flush()

    # Every expense has its paper, and the paper its number, from this moment.
    year = body.happened_on.year
    document = existing
    if document is None:
        kind = "self_made" if reason in SELF_MADE_REASONS else "receipt"
        document = new_received_document(session, year, kind, external_number)
    if receipt_file is not None:
        store_file(session, document, receipt_file, year)
    _link(session, document, [e for e in entries if e.kind == "expense"])
    return Saved(group_key=group_key, entries=entries, document=document)


def create_owner_money(session: Session, body: OwnerMoneyIn, today: date) -> Saved:
    setting = books_setting(session)
    _check_date(setting, body.happened_on, today)
    _check_account(setting, body.account)
    entry = LedgerEntry(
        group_key=uuid.uuid4(),
        happened_on=body.happened_on,
        account=body.account,
        direction=body.direction,
        kind="owner_contribution" if body.direction == "in" else "owner_draw",
        gross=body.amount,
        vat_rate=None,
        vat_amount=Decimal("0"),
        net=body.amount,
        note=(body.note or "").strip() or None,
    )
    session.add(entry)
    session.flush()
    return Saved(group_key=entry.group_key, entries=[entry], document=None)


def _group_of(session: Session, entry_id: int) -> list[LedgerEntry]:
    entry = session.get(LedgerEntry, entry_id)
    if entry is None:
        raise MoneyError(f"Entry {entry_id} not found", status=404)
    return list(
        session.scalars(
            select(LedgerEntry)
            .where(LedgerEntry.group_key == entry.group_key)
            .order_by(LedgerEntry.entry_id)
        )
    )


def reverse_group(
    session: Session, entry_id: int, reason: str, *, from_visit: bool = False
) -> Saved:
    """Cancel everything saved together with ``entry_id``, with a reason.

    A groom's income is corrected only through its visit (``from_visit``)."""
    group = _group_of(session, entry_id)
    if not from_visit and any(e.visit_id is not None for e in group):
        raise MoneyError("This is a groom's income: change it by editing the visit.", 409)
    if any(e.reverses_id is not None for e in group):
        raise MoneyError("This is already a correction; it can't be corrected again.", 409)
    ids = [e.entry_id for e in group]
    already = session.scalar(
        select(func.count()).select_from(LedgerEntry).where(LedgerEntry.reverses_id.in_(ids))
    )
    if already:
        raise MoneyError("This entry has already been corrected.", 409)

    group_key, reversals = reverse_entries(session, group, reason)
    return Saved(group_key=group_key, entries=reversals, document=None)


def attach_receipt(session: Session, entry_id: int, raw: bytes) -> Saved:
    """Add the photo or PDF of a receipt found later to its document (same
    number). Neither the entry nor the document changes."""
    group = _group_of(session, entry_id)
    if any(e.reverses_id is not None for e in group):
        raise MoneyError("Receipts go on the original entry, not on a correction.", 409)
    ids = [e.entry_id for e in group]
    document = session.scalar(
        select(Document)
        .join(EntryDocument, EntryDocument.document_id == Document.document_id)
        .where(EntryDocument.entry_id.in_(ids))
        .limit(1)
    )
    if document is None:
        raise MoneyError("Only expenses have receipts.", 409)
    store_file(session, document, raw, group[0].happened_on.year)
    return Saved(group_key=group[0].group_key, entries=group, document=document)


# ---------------------------------------------------------------------------
# The cash box (#269)
# ---------------------------------------------------------------------------


def opening_set(session: Session) -> bool:
    has_opening = session.scalar(
        select(func.count())
        .select_from(LedgerEntry)
        .where(LedgerEntry.kind == "opening", not_reversed())
    )
    has_count = session.scalar(select(func.count()).select_from(CashCount))
    return bool(has_opening or has_count)


def set_opening(session: Session, amount: Decimal) -> Saved:
    """Cash in the box on the day the books start."""
    setting = books_setting(session)
    if opening_set(session):
        raise MoneyError("The starting cash is already set; count the cash instead.", 409)
    if amount <= 0:
        raise MoneyError("An empty box needs no starting cash: just count the cash later.")
    entry = LedgerEntry(
        group_key=uuid.uuid4(),
        happened_on=setting.starts_on,
        account="cash",
        direction="in",
        kind="opening",
        gross=amount,
        vat_rate=None,
        vat_amount=Decimal("0"),
        net=amount,
        note="Cash in the box when the books start",
    )
    session.add(entry)
    session.flush()
    return Saved(group_key=entry.group_key, entries=[entry], document=None)


def count_out(count: CashCount) -> CashCountOut:
    return CashCountOut(
        count_id=count.count_id,
        counted_on=count.counted_on,
        counted=count.counted,
        expected=count.expected,
        difference=(count.counted - count.expected).quantize(CENT),
        note=count.note,
    )


def last_count(session: Session) -> CashCountOut | None:
    count = session.scalar(
        select(CashCount).order_by(CashCount.counted_on.desc(), CashCount.count_id.desc())
    )
    return count_out(count) if count is not None else None


def count_cash(session: Session, body: CashCountIn, today: date) -> CashCountOut:
    """Record a count. A difference is explained: money the owner took out or
    put in, or a plain cash difference with a note."""
    setting = books_setting(session)
    _check_date(setting, body.counted_on, today)
    expected = cash_balance(session, body.counted_on)
    counted = body.counted.quantize(CENT)
    difference = counted - expected
    note = (body.note or "").strip() or None

    group_key = None
    if difference != 0:
        explain = body.explain
        if explain is None:
            raise MoneyError("The count doesn't match the books: say what the difference was.")
        if explain == "owner_draw" and difference > 0:
            raise MoneyError("There's more cash than expected, so nothing was taken out.")
        if explain == "owner_contribution" and difference < 0:
            raise MoneyError("There's less cash than expected, so nothing was put in.")
        if explain == "difference" and note is None:
            raise MoneyError("Add a note on what might explain the difference.")
        kind = {
            "owner_draw": "owner_draw",
            "owner_contribution": "owner_contribution",
            "difference": "cash_difference",
        }[explain]
        entry = LedgerEntry(
            group_key=uuid.uuid4(),
            happened_on=body.counted_on,
            account="cash",
            direction="in" if difference > 0 else "out",
            kind=kind,
            gross=abs(difference),
            vat_rate=None,
            vat_amount=Decimal("0"),
            net=abs(difference),
            note=note or "Found at the cash count",
        )
        session.add(entry)
        session.flush()
        group_key = entry.group_key

    count = CashCount(
        counted_on=body.counted_on,
        counted=counted,
        expected=expected,
        difference_group=group_key,
        note=note,
    )
    session.add(count)
    session.flush()
    return count_out(count)


def update_settings(session: Session, income_vat_rate: int) -> BooksSetting:
    """The VAT inside groom prices. Applies to grooms booked from now on;
    income already in the books keeps the rate it was booked with."""
    setting = books_setting(session)
    setting.income_vat_rate = Decimal(income_vat_rate)
    setting.updated_at = func.now()
    session.flush()
    return setting


# ---------------------------------------------------------------------------
# Reading
# ---------------------------------------------------------------------------


def to_out(session: Session, entries: list[LedgerEntry]) -> list[EntryOut]:
    """Entries with their category name, document and who reversed them."""
    if not entries:
        return []
    ids = [e.entry_id for e in entries]
    names = dict(session.execute(select(LedgerCategory.category_id, LedgerCategory.name_en)).all())
    doc_of_entry: dict[int, Document] = {}
    for entry_id, document in session.execute(
        select(EntryDocument.entry_id, Document)
        .join(Document, Document.document_id == EntryDocument.document_id)
        .where(EntryDocument.entry_id.in_(ids))
        .order_by(Document.document_id)
    ).all():
        doc_of_entry.setdefault(entry_id, document)
    files: dict[int, list[FileRef]] = defaultdict(list)
    doc_ids = {d.document_id for d in doc_of_entry.values()}
    if doc_ids:
        for row in session.scalars(
            select(DocumentFile)
            .where(DocumentFile.document_id.in_(doc_ids))
            .order_by(DocumentFile.file_id)
        ):
            files[row.document_id].append(
                FileRef(file_id=row.file_id, content_type=row.content_type)
            )

    def ref(entry_id: int) -> DocumentRef | None:
        d = doc_of_entry.get(entry_id)
        if d is None:
            return None
        return DocumentRef(
            document_id=d.document_id,
            number=d.number,
            kind=d.kind,
            external_number=d.external_number,
            files=files.get(d.document_id, []),
        )

    reversed_by = dict(
        session.execute(
            select(LedgerEntry.reverses_id, LedgerEntry.entry_id).where(
                LedgerEntry.reverses_id.in_(ids)
            )
        ).all()
    )
    visit_ids = {e.visit_id for e in entries if e.visit_id is not None}
    labels: dict[int, str] = {}
    if visit_ids:
        for visit_id, pet_name, service_name in session.execute(
            select(Visit.visit_id, Pet.name, Service.name_en)
            .join(Pet, Pet.pet_id == Visit.pet_id)
            .outerjoin(
                Service,
                Service.service_id
                == func.coalesce(Visit.actual_service_id, Visit.booked_service_id),
            )
            .where(Visit.visit_id.in_(visit_ids))
        ).all():
            labels[visit_id] = " · ".join(x for x in (pet_name, service_name) if x)
    return [
        EntryOut(
            entry_id=e.entry_id,
            group_key=e.group_key,
            happened_on=e.happened_on,
            entered_at=e.entered_at,
            account=e.account,  # type: ignore[arg-type]
            direction=e.direction,  # type: ignore[arg-type]
            kind=e.kind,
            gross=e.gross,
            vat_rate=e.vat_rate,
            vat_amount=e.vat_amount,
            net=e.net,
            category_id=e.category_id,
            category_name=names.get(e.category_id) if e.category_id else None,
            counterparty=e.counterparty,
            counterparty_address=e.counterparty_address,
            note=e.note,
            no_receipt_reason=e.no_receipt_reason,  # type: ignore[arg-type]
            reverses_id=e.reverses_id,
            reason=e.reason,
            reversed_by=reversed_by.get(e.entry_id),
            external_ref=e.external_ref,
            document=ref(e.entry_id),
            visit_id=e.visit_id,
            visit_label=(
                labels.get(e.visit_id, f"Visit {e.visit_id} (deleted)")
                if e.visit_id is not None
                else None
            ),
        )
        for e in entries
    ]


def month_bounds(month: date) -> tuple[date, date]:
    start = month.replace(day=1)
    end = date(start.year + 1, 1, 1) if start.month == 12 else date(start.year, start.month + 1, 1)
    return start, end


GROUP_KINDS = {
    "income": ("income",),
    "expense": ("expense",),
    "owner": ("owner_contribution", "owner_draw"),
    "cash": ("opening", "cash_difference"),
}


def list_entries(
    session: Session,
    start: date,
    end: date,
    *,
    kind: str | None = None,
    category_id: int | None = None,
    q: str | None = None,
    to_follow: bool = False,
    limit: int | None = None,
) -> tuple[list[EntryOut], bool]:
    """Entries from ``start`` up to (not including) ``end``, newest first,
    and whether there are more. Filters pick whole groups, so an own-money
    payment always comes with both halves; ``limit`` counts groups for the
    same reason."""
    in_month = and_(LedgerEntry.happened_on >= start, LedgerEntry.happened_on < end)
    match = select(LedgerEntry.group_key).where(in_month)
    if kind is not None:
        kinds = GROUP_KINDS[kind]
        match = match.where(LedgerEntry.kind.in_(kinds))
        if kind == "owner":
            # Owner money on its own, not the second half of an own-money payment.
            with_expense = select(LedgerEntry.group_key).where(LedgerEntry.kind == "expense")
            match = match.where(~LedgerEntry.group_key.in_(with_expense))
    if category_id is not None:
        match = match.where(LedgerEntry.category_id == category_id)
    if q:
        like = f"%{q.strip()}%"
        with_number = (
            select(EntryDocument.entry_id)
            .join(Document, Document.document_id == EntryDocument.document_id)
            .where(or_(Document.number.ilike(like), Document.external_number.ilike(like)))
        )
        with_pet = (
            select(Visit.visit_id).join(Pet, Pet.pet_id == Visit.pet_id).where(Pet.name.ilike(like))
        )
        match = match.where(
            or_(
                LedgerEntry.counterparty.ilike(like),
                LedgerEntry.note.ilike(like),
                LedgerEntry.entry_id.in_(with_number),
                LedgerEntry.visit_id.in_(with_pet),
            )
        )
    if to_follow:
        with_file = select(EntryDocument.entry_id).join(
            DocumentFile, DocumentFile.document_id == EntryDocument.document_id
        )
        match = match.where(
            LedgerEntry.kind == "expense",
            LedgerEntry.no_receipt_reason == "later",
            not_reversed(),
            ~LedgerEntry.entry_id.in_(with_file),
        )
    more = False
    groups = LedgerEntry.group_key.in_(match)
    if limit is not None:
        newest_groups = (
            select(LedgerEntry.group_key)
            .where(in_month, groups)
            .group_by(LedgerEntry.group_key)
            .order_by(
                func.max(LedgerEntry.happened_on).desc(), func.max(LedgerEntry.entry_id).desc()
            )
            .limit(limit + 1)
        )
        keys = list(session.scalars(newest_groups))
        more = len(keys) > limit
        groups = LedgerEntry.group_key.in_(keys[:limit])
    stmt = (
        select(LedgerEntry)
        .where(in_month, groups)
        .order_by(LedgerEntry.happened_on.desc(), LedgerEntry.entry_id.desc())
    )
    return to_out(session, list(session.scalars(stmt))), more


def month_totals(session: Session, month: date, today: date) -> MonthTotals:
    """The month at a glance. Counter-entries net out their originals."""
    start, end = month_bounds(month)
    return period_totals(session, start, end, today)


def period_totals(session: Session, start: date, end: date, today: date) -> MonthTotals:
    """Totals for start (inclusive) to end (exclusive); the cash box at the
    last day of the range, or today if that's earlier."""
    row = session.execute(
        text(
            """
            SELECT
                COALESCE(SUM(CASE WHEN direction = 'in' THEN gross ELSE -gross END)
                    FILTER (WHERE kind = 'income'), 0) AS income_gross,
                COALESCE(SUM(CASE WHEN direction = 'in' THEN vat_amount ELSE -vat_amount END)
                    FILTER (WHERE kind = 'income'), 0) AS income_vat,
                COALESCE(SUM(CASE WHEN direction = 'in' THEN net ELSE -net END)
                    FILTER (WHERE kind = 'income'), 0) AS income_net,
                COALESCE(SUM(CASE WHEN direction = 'out' THEN gross ELSE -gross END)
                    FILTER (WHERE kind = 'expense'), 0) AS expenses_gross,
                COALESCE(SUM(CASE WHEN direction = 'out' THEN vat_amount ELSE -vat_amount END)
                    FILTER (WHERE kind = 'expense'), 0) AS expenses_vat,
                COALESCE(SUM(CASE WHEN direction = 'out' THEN net ELSE -net END)
                    FILTER (WHERE kind = 'expense'), 0) AS expenses_net,
                COALESCE(SUM(CASE WHEN direction = 'in' THEN gross ELSE -gross END)
                    FILTER (WHERE kind = 'owner_contribution'), 0) AS put_in,
                COALESCE(SUM(CASE WHEN direction = 'out' THEN gross ELSE -gross END)
                    FILTER (WHERE kind = 'owner_draw'), 0) AS taken_out,
                COUNT(DISTINCT visit_id) FILTER (
                    WHERE kind = 'income' AND reverses_id IS NULL
                      AND NOT EXISTS (SELECT 1 FROM ledger_entry r WHERE r.reverses_id = e.entry_id)
                ) AS grooms,
                COUNT(DISTINCT group_key) FILTER (
                    WHERE kind = 'expense'
                      AND reverses_id IS NULL
                      AND no_receipt_reason = 'later'
                      AND NOT EXISTS (SELECT 1 FROM ledger_entry r WHERE r.reverses_id = e.entry_id)
                      AND NOT EXISTS (
                          SELECT 1 FROM entry_document l
                          JOIN document_file f ON f.document_id = l.document_id
                          WHERE l.entry_id = e.entry_id
                      )
                ) AS to_follow
            FROM ledger_entry e
            WHERE happened_on >= :start AND happened_on < :end
            """
        ),
        {"start": start, "end": end},
    ).one()
    last_day = min(end - timedelta(days=1), today)
    return MonthTotals(
        income_gross=Decimal(row.income_gross).quantize(CENT),
        income_vat=Decimal(row.income_vat).quantize(CENT),
        income_net=Decimal(row.income_net).quantize(CENT),
        expenses_gross=Decimal(row.expenses_gross).quantize(CENT),
        expenses_vat=Decimal(row.expenses_vat).quantize(CENT),
        expenses_net=Decimal(row.expenses_net).quantize(CENT),
        profit=(Decimal(row.income_net) - Decimal(row.expenses_net)).quantize(CENT),
        vat_to_pay=(Decimal(row.income_vat) - Decimal(row.expenses_vat)).quantize(CENT),
        cash_box=cash_balance(session, last_day),
        grooms=int(row.grooms),
        receipts_to_follow=int(row.to_follow),
        owner_in=Decimal(row.put_in).quantize(CENT),
        owner_out=Decimal(row.taken_out).quantize(CENT),
    )


def counterparties(session: Session, limit: int = 50) -> list[CounterpartyOut]:
    """Shops and suppliers paid before, most recent first, with their last booking."""
    rows = session.execute(
        text(
            """
            SELECT DISTINCT ON (lower(counterparty))
                   counterparty, category_id, vat_rate, happened_on
            FROM ledger_entry
            WHERE kind = 'expense' AND reverses_id IS NULL AND counterparty IS NOT NULL
            ORDER BY lower(counterparty), happened_on DESC, entry_id DESC
            """
        )
    ).all()
    rows = sorted(rows, key=lambda r: r.happened_on, reverse=True)[:limit]
    return [
        CounterpartyOut(
            name=r.counterparty,
            category_id=r.category_id,
            vat_rate=r.vat_rate,
            last_used=r.happened_on,
        )
        for r in rows
    ]
