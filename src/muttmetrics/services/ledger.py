"""The books' domain rules shared by the API and the ops scripts (#268, #269).

Kept out of ``muttmetrics.api`` so ``ops/books.py`` can book logged grooms
without importing the HTTP layer (#180). The API's money service builds on
these; docs/runbooks/money.md explains the rules.

- VAT is worked out from the gross and the rate (prices include VAT).
- A groom's income books itself: a completed visit's price and tip become
  income at the VAT rate in books_setting. When the visit changes, is
  cancelled or deleted, the booked income is reversed (a counter-entry with
  the reason) and the new figures are booked. Records are never rewritten.
- The cash box balance is every cash entry up to a day: in minus out.
"""

from __future__ import annotations

import uuid
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from muttmetrics.models import BooksSetting, LedgerCategory, LedgerEntry, Visit

CENT = Decimal("0.01")
# A visit with no status counts as completed, as everywhere else in the app.
INCOME_STATUSES = (None, "completed")


def vat_from_gross(gross: Decimal, rate: int | Decimal) -> Decimal:
    """VAT contained in a gross amount: 11.90 at 19% → 1.90."""
    rate = Decimal(rate)
    if rate == 0:
        return Decimal("0.00")
    return (gross * rate / (Decimal(100) + rate)).quantize(CENT, rounding=ROUND_HALF_UP)


def books_setting(session: Session) -> BooksSetting:
    setting = session.get(BooksSetting, 1)
    if setting is None:
        raise RuntimeError("books_setting is empty: run migrations")
    return setting


def not_reversed() -> ColumnElement[bool]:
    """Entries that are neither a counter-entry nor cancelled by one."""
    reversed_ids = select(LedgerEntry.reverses_id).where(LedgerEntry.reverses_id.is_not(None))
    return and_(LedgerEntry.reverses_id.is_(None), ~LedgerEntry.entry_id.in_(reversed_ids))


def reverse_entries(
    session: Session, group: list[LedgerEntry], reason: str
) -> tuple[uuid.UUID, list[LedgerEntry]]:
    """A counter-entry for each entry: same date and amounts, opposite
    direction, with the reason. The caller checks it may be reversed."""
    group_key = uuid.uuid4()
    reversals = [
        LedgerEntry(
            group_key=group_key,
            # Same date: the cancellation lands in the same period as the mistake.
            happened_on=e.happened_on,
            account=e.account,
            direction="in" if e.direction == "out" else "out",
            kind=e.kind,
            gross=e.gross,
            vat_rate=e.vat_rate,
            vat_amount=e.vat_amount,
            net=e.net,
            category_id=e.category_id,
            counterparty=e.counterparty,
            counterparty_address=e.counterparty_address,
            note=e.note,
            reverses_id=e.entry_id,
            reason=reason.strip(),
            visit_id=e.visit_id,
        )
        for e in group
    ]
    session.add_all(reversals)
    session.flush()
    return group_key, reversals


# ---------------------------------------------------------------------------
# Income from grooms
# ---------------------------------------------------------------------------


def _category_id(session: Session, slug: str) -> int:
    category_id = session.scalar(
        select(LedgerCategory.category_id).where(LedgerCategory.slug == slug)
    )
    if category_id is None:
        raise RuntimeError(f"ledger_category {slug!r} is missing: run migrations")
    return category_id


def live_income(session: Session, visit_id: int) -> list[LedgerEntry]:
    """The visit's income as the books show it now (no corrected entries)."""
    return list(
        session.scalars(
            select(LedgerEntry)
            .where(LedgerEntry.visit_id == visit_id, LedgerEntry.kind == "income", not_reversed())
            .order_by(LedgerEntry.entry_id)
        )
    )


def income_in_books(session: Session, visit_id: int) -> Decimal | None:
    total = sum((e.gross for e in live_income(session, visit_id)), Decimal("0"))
    return total if total > 0 else None


def sync_visit_income(
    session: Session, visit_id: int, visit: Visit | None, reason: str
) -> list[LedgerEntry]:
    """Make the books match the visit: book its income, or reverse what's
    booked and book the new figures. ``visit`` None means it was deleted.
    Changes that don't touch the money (minutes, notes) leave the books alone."""
    setting = books_setting(session)
    desired: list[tuple[int, Decimal]] = []
    account = "cash"
    if (
        visit is not None
        and visit.status in INCOME_STATUSES
        and visit.visit_date >= setting.starts_on
    ):
        account = "bank" if visit.paid_with == "card" else "cash"
        for slug, amount in (("grooming", visit.final_price), ("tips", visit.tip)):
            if amount is not None and Decimal(str(amount)) > 0:
                desired.append((_category_id(session, slug), Decimal(str(amount)).quantize(CENT)))

    live = live_income(session, visit_id)
    have = sorted((e.category_id or 0, e.gross) for e in live)
    unchanged = have == sorted(desired) and (
        not live
        or (
            visit is not None
            and live[0].happened_on == visit.visit_date
            and live[0].account == account
        )
    )
    if unchanged:
        return live
    if live:
        reverse_entries(session, live, reason)
    if not desired or visit is None:
        return []

    rate = Decimal(setting.income_vat_rate).quantize(CENT)
    group_key = uuid.uuid4()
    entries = []
    for category_id, gross in desired:
        vat = vat_from_gross(gross, rate)
        entries.append(
            LedgerEntry(
                group_key=group_key,
                happened_on=visit.visit_date,
                account=account,
                direction="in",
                kind="income",
                gross=gross,
                vat_rate=rate,
                vat_amount=vat,
                net=gross - vat,
                category_id=category_id,
                visit_id=visit_id,
            )
        )
    session.add_all(entries)
    session.flush()
    return entries


def book_all_visits(session: Session) -> tuple[int, Decimal]:
    """Book every groom since the books start that isn't in the books yet (or
    differs). Safe to repeat. Returns (visits booked, their total)."""
    setting = books_setting(session)
    booked = 0
    total = Decimal("0")
    visits = session.scalars(
        select(Visit).where(Visit.visit_date >= setting.starts_on).order_by(Visit.visit_date)
    ).all()
    for visit in visits:
        before = {e.entry_id for e in live_income(session, visit.visit_id)}
        after = sync_visit_income(session, visit.visit_id, visit, "Visit changed")
        if after and {e.entry_id for e in after} != before:
            booked += 1
            total += sum((e.gross for e in after), Decimal("0"))
    return booked, total


# ---------------------------------------------------------------------------
# The cash box
# ---------------------------------------------------------------------------


def cash_balance(session: Session, through: date) -> Decimal:
    """What the books say is in the cash box at the end of ``through``."""
    signed = case((LedgerEntry.direction == "in", LedgerEntry.gross), else_=-LedgerEntry.gross)
    value = session.scalar(
        select(func.coalesce(func.sum(signed), 0)).where(
            LedgerEntry.account == "cash", LedgerEntry.happened_on <= through
        )
    )
    return Decimal(value).quantize(CENT)
