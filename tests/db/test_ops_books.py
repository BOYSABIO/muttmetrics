"""ops/books.py: the start of the books, the bank, the VAT in prices, booking
logged grooms (#268, #269)."""

from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

import pytest
from ops.books import BooksError, change, describe
from sqlalchemy.orm import Session

from muttmetrics.models import BooksSetting, LedgerEntry, Owner, Pet, Visit


@pytest.fixture
def setting(db_session: Session) -> BooksSetting:
    row = db_session.get(BooksSetting, 1)
    assert row is not None
    row.starts_on = date(2026, 9, 1)
    row.bank_enabled = False
    row.income_vat_rate = Decimal("19")
    db_session.flush()
    return row


def _entry(session: Session, on: date, account: str = "cash") -> None:
    session.add(
        LedgerEntry(
            group_key=uuid.uuid4(),
            happened_on=on,
            account=account,
            direction="in",
            kind="owner_contribution",
            gross=Decimal("10"),
            vat_amount=Decimal("0"),
            net=Decimal("10"),
        )
    )
    session.flush()


def test_describe(db_session: Session, setting: BooksSetting) -> None:
    lines = describe(db_session)
    assert lines[0] == "Books start on: 2026-09-01"
    assert lines[1] == "Bank account:   off"
    assert lines[2] == "VAT in prices:  19%"


def test_start_can_move_earlier_but_not_past_an_entry(
    db_session: Session, setting: BooksSetting
) -> None:
    _entry(db_session, date(2026, 10, 5))
    assert change(db_session, date(2026, 8, 1), None) == ["start: 2026-09-01 -> 2026-08-01"]
    assert change(db_session, date(2026, 10, 5), None)  # on the entry's day is fine
    with pytest.raises(BooksError, match="2026-10-05"):
        change(db_session, date(2026, 10, 6), None)


def test_bank_on_then_not_off_once_used(db_session: Session, setting: BooksSetting) -> None:
    assert change(db_session, None, "on") == ["bank: off -> on"]
    assert change(db_session, None, "on") == []
    _entry(db_session, date(2026, 10, 5), account="bank")
    with pytest.raises(BooksError, match="switched off"):
        change(db_session, None, "off")


def test_income_vat_rate(db_session: Session, setting: BooksSetting) -> None:
    assert change(db_session, None, None, income_vat=7) == ["VAT in prices: 19% -> 7%"]
    assert setting.income_vat_rate == 7
    assert change(db_session, None, None, income_vat=7) == []


def test_book_visits(db_session: Session, setting: BooksSetting) -> None:
    owner = Owner(name="Syn Owner")
    db_session.add(owner)
    db_session.flush()
    pet = Pet(owner_id=owner.owner_id, name="Syn Dog")
    db_session.add(pet)
    db_session.flush()
    for day in (1, 2):
        db_session.add(
            Visit(
                owner_id=owner.owner_id,
                pet_id=pet.pet_id,
                visit_date=date(2026, 10, day),
                actual_minutes=60,
                final_price=40,
                tip=5,
            )
        )
    db_session.flush()
    assert change(db_session, None, None, book_visits=True) == [
        "book 2 groom(s) as income, 90.00 in total"
    ]
    assert change(db_session, None, None, book_visits=True) == []
