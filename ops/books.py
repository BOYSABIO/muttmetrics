"""Show or change the books' settings (#268, #269): when they start, the bank,
the VAT inside groom prices, and booking the grooms already logged.

The start date: no money entry may be dated before it. It begins at the first
logged visit and can move while the real start is being decided. It can't move
past an entry that already exists (that entry would end up before the books).

The bank switch: shows *Bank* as an account in the app once the business
account exists. It can't be switched off again once an entry uses it.

The VAT rate: what's inside a groom's price and tip (19, 7 or 0). Applies to
grooms booked from then on; income already in the books keeps its rate. Also
changeable in the app (Money → settings).

Booking visits: every completed groom since the start that isn't in the books
yet becomes income (once, after deploying 0.12.0; new grooms book themselves).
Safe to run again: a visit already booked with the same figures is skipped.

Dry run unless --apply.

    python ops/books.py                              # show
    python ops/books.py --starts-on 2026-09-01       # dry run
    python ops/books.py --starts-on 2026-09-01 --apply
    python ops/books.py --bank on --apply
    python ops/books.py --income-vat 19 --apply
    python ops/books.py --book-visits                # dry run: how many, how much
    python ops/books.py --book-visits --apply
"""

from __future__ import annotations

import argparse
import sys
from datetime import date
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

# `python ops/books.py` puts ops/ on sys.path; tests use the repo root.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from muttmetrics.db.session import session_scope  # noqa: E402
from muttmetrics.models import BooksSetting, Document, LedgerEntry  # noqa: E402
from muttmetrics.services.ledger import book_all_visits  # noqa: E402


class BooksError(ValueError):
    """A change the books can't take."""


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--starts-on", type=date.fromisoformat, help="YYYY-MM-DD")
    p.add_argument("--bank", choices=("on", "off"))
    p.add_argument("--income-vat", type=int, choices=(0, 7, 19), help="VAT inside groom prices")
    p.add_argument("--book-visits", action="store_true", help="book logged grooms as income")
    p.add_argument("--apply", action="store_true", help="write it (default: dry run)")
    return p.parse_args(argv)


def describe(session: Session) -> list[str]:
    setting = session.get(BooksSetting, 1)
    if setting is None:
        raise BooksError("books_setting is empty: run migrations")
    entries = session.scalar(select(func.count()).select_from(LedgerEntry)) or 0
    documents = session.scalar(select(func.count()).select_from(Document)) or 0
    earliest = session.scalar(select(func.min(LedgerEntry.happened_on)))
    return [
        f"Books start on: {setting.starts_on:%Y-%m-%d}",
        f"Bank account:   {'on' if setting.bank_enabled else 'off'}",
        f"VAT in prices:  {int(setting.income_vat_rate)}%",
        f"Entries: {entries} (earliest {earliest or '-'}), documents: {documents}",
    ]


def change(
    session: Session,
    starts_on: date | None,
    bank: str | None,
    income_vat: int | None = None,
    book_visits: bool = False,
) -> list[str]:
    """Apply the changes to the session (the caller commits or not). Returns what changed."""
    setting = session.get(BooksSetting, 1)
    if setting is None:
        raise BooksError("books_setting is empty: run migrations")
    done: list[str] = []
    if starts_on is not None and starts_on != setting.starts_on:
        earliest = session.scalar(select(func.min(LedgerEntry.happened_on)))
        if earliest is not None and starts_on > earliest:
            raise BooksError(
                f"There is already an entry dated {earliest}; the books can't start after it."
            )
        done.append(f"start: {setting.starts_on} -> {starts_on}")
        setting.starts_on = starts_on
    if bank is not None and (bank == "on") != setting.bank_enabled:
        if bank == "off":
            used = session.scalar(
                select(func.count()).select_from(LedgerEntry).where(LedgerEntry.account == "bank")
            )
            if used:
                raise BooksError("Bank entries exist; the bank can't be switched off.")
        done.append(f"bank: {'off -> on' if bank == 'on' else 'on -> off'}")
        setting.bank_enabled = bank == "on"
    if income_vat is not None and income_vat != int(setting.income_vat_rate):
        done.append(f"VAT in prices: {int(setting.income_vat_rate)}% -> {income_vat}%")
        setting.income_vat_rate = income_vat  # type: ignore[assignment]
    if book_visits:
        session.flush()
        count, total = book_all_visits(session)
        if count:
            done.append(f"book {count} groom(s) as income, {total:.2f} in total")
    if done:
        setting.updated_at = func.now()
    session.flush()
    return done


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        with session_scope() as session:
            print("\n".join(describe(session)))
            if (
                args.starts_on is None
                and args.bank is None
                and args.income_vat is None
                and not args.book_visits
            ):
                return 0
            done = change(session, args.starts_on, args.bank, args.income_vat, args.book_visits)
            if not done:
                print("\nNothing to change.")
                return 0
            print("\nTo change: " + "; ".join(done))
            if not args.apply:
                session.rollback()
                print("Dry run - nothing changed. Re-run with --apply to save.")
                return 0
            print("Saved.")
    except BooksError as exc:
        print(f"\n{exc}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
