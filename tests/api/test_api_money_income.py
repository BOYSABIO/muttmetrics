"""Money (#269): a groom's income books itself; the cash box. Made-up amounts."""

from __future__ import annotations

import json
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from muttmetrics.api.routes.money import _today
from muttmetrics.models import BooksSetting, Owner, Pet, Visit
from muttmetrics.services.ledger import book_all_visits

TODAY = date(2026, 12, 14)
MONTH = {"month": "2026-12-01"}


@pytest.fixture(autouse=True)
def books(db_session: Session) -> BooksSetting:
    setting = db_session.get(BooksSetting, 1)
    assert setting is not None
    setting.starts_on = date(2026, 9, 1)
    setting.bank_enabled = False
    setting.income_vat_rate = Decimal("19")
    db_session.flush()
    return setting


@pytest.fixture
def api(client: TestClient, auth_headers: dict[str, str]) -> TestClient:
    client.app.dependency_overrides[_today] = lambda: TODAY  # type: ignore[attr-defined]
    client.headers.update(auth_headers)
    return client


@pytest.fixture
def dog(db_session: Session) -> tuple[int, int]:
    owner = Owner(name="Syn Owner")
    db_session.add(owner)
    db_session.flush()
    pet = Pet(owner_id=owner.owner_id, name="Syn Rex")
    db_session.add(pet)
    db_session.flush()
    return owner.owner_id, pet.pet_id


def _groom(api: TestClient, dog: tuple[int, int], **overrides) -> dict:
    owner_id, pet_id = dog
    body = {
        "pet_id": pet_id,
        "owner_id": owner_id,
        "visit_date": "2026-12-10",
        "actual_minutes": 90,
        "final_price": 119.0,
        "tip": 11.9,
        "status": "completed",
        **overrides,
    }
    r = api.post("/visits", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def _category(api: TestClient, slug: str) -> int:
    categories = api.get("/money/setup").json()["categories"]
    return next(c["category_id"] for c in categories if c["slug"] == slug)


def _expense(api: TestClient, **body) -> None:
    body.setdefault("no_receipt_reason", "later")
    r = api.post("/money/expenses", data={"data": json.dumps(body)})
    assert r.status_code == 201, r.text


def _income(api: TestClient) -> list[dict]:
    rows = api.get("/money/entries", params={**MONTH, "kind": "income"}).json()["entries"]
    return rows


def _totals(api: TestClient) -> dict:
    return api.get("/money/entries", params=MONTH).json()["totals"]


# --- Booking --------------------------------------------------------------


def test_a_groom_books_its_income(api: TestClient, dog: tuple[int, int]) -> None:
    visit = _groom(api, dog)
    assert visit["income_in_books"] == pytest.approx(130.9)
    assert visit["paid_with"] == "cash"
    rows = _income(api)
    assert sorted((e["category_name"], e["gross"], e["vat_amount"], e["net"]) for e in rows) == [
        ("Grooming", "119.00", "19.00", "100.00"),
        ("Tips", "11.90", "1.90", "10.00"),
    ]
    assert {e["account"] for e in rows} == {"cash"}
    assert {e["visit_label"] for e in rows} == {"Syn Rex"}
    totals = _totals(api)
    assert (totals["income_gross"], totals["income_vat"], totals["grooms"]) == (
        "130.90",
        "20.90",
        1,
    )
    assert totals["cash_box"] == "130.90"


def test_editing_the_visit_corrects_the_income(api: TestClient, dog: tuple[int, int]) -> None:
    visit = _groom(api, dog)
    r = api.patch(f"/visits/{visit['visit_id']}", json={"final_price": 59.5, "tip": 0})
    assert r.status_code == 200, r.text
    assert r.json()["income_in_books"] == pytest.approx(59.5)
    rows = _income(api)
    reversals = [e for e in rows if e["reverses_id"] is not None]
    assert {e["reason"] for e in reversals} == {"Visit changed"}
    assert _totals(api)["income_gross"] == "59.50"
    # Unrelated changes (minutes) don't touch the books.
    before = len(_income(api))
    api.patch(f"/visits/{visit['visit_id']}", json={"actual_minutes": 100})
    assert len(_income(api)) == before


def test_cancelling_or_deleting_reverses_it(api: TestClient, dog: tuple[int, int]) -> None:
    one = _groom(api, dog)
    two = _groom(api, dog, visit_date="2026-12-11")
    cancelled = api.patch(f"/visits/{one['visit_id']}", json={"status": "cancelled"})
    assert cancelled.json()["income_in_books"] is None
    assert api.delete(f"/visits/{two['visit_id']}").status_code == 204
    rows = _income(api)
    assert {e["reason"] for e in rows if e["reverses_id"]} == {"Visit cancelled", "Visit deleted"}
    # The deleted visit's income stays in the books, with a label that says so.
    assert any(e["visit_label"].endswith("(deleted)") for e in rows)
    totals = _totals(api)
    assert (totals["income_gross"], totals["grooms"]) == ("0.00", 0)


def test_income_is_corrected_only_through_the_visit(api: TestClient, dog: tuple[int, int]) -> None:
    _groom(api, dog)
    entry_id = _income(api)[0]["entry_id"]
    r = api.post(f"/money/entries/{entry_id}/reverse", json={"reason": "by hand"})
    assert r.status_code == 409
    assert "editing the visit" in r.json()["detail"]


def test_grooms_before_the_books_start_stay_out(api: TestClient, dog: tuple[int, int]) -> None:
    visit = _groom(api, dog, visit_date="2026-08-20")
    assert visit["income_in_books"] is None


def test_card_waits_for_the_card_reader(
    api: TestClient, dog: tuple[int, int], books: BooksSetting, db_session: Session
) -> None:
    owner_id, pet_id = dog
    body = {"pet_id": pet_id, "owner_id": owner_id, "visit_date": "2026-12-10"}
    r = api.post("/visits", json={**body, "actual_minutes": 60, "paid_with": "card"})
    assert r.status_code == 422
    assert "card reader" in r.json()["detail"]
    books.bank_enabled = True
    db_session.flush()
    visit = _groom(api, dog, paid_with="card")
    assert visit["paid_with"] == "card"
    assert {e["account"] for e in _income(api)} == {"bank"}
    assert _totals(api)["cash_box"] == "0.00"


def test_vat_rate_setting_applies_from_now_on(api: TestClient, dog: tuple[int, int]) -> None:
    _groom(api, dog, visit_date="2026-12-01", tip=0)
    setup = api.put("/money/settings", json={"income_vat_rate": 7}).json()
    assert setup["income_vat_rate"] == 7
    _groom(api, dog, visit_date="2026-12-02", final_price=107.0, tip=0)
    rates = sorted((e["happened_on"], e["vat_rate"], e["vat_amount"]) for e in _income(api))
    assert rates == [("2026-12-01", "19.00", "19.00"), ("2026-12-02", "7.00", "7.00")]


def test_booking_logged_visits_is_safe_to_repeat(
    db_session: Session, dog: tuple[int, int], api: TestClient
) -> None:
    owner_id, pet_id = dog
    for day, price in ((3, 50), (4, 60), (5, None)):
        db_session.add(
            Visit(
                owner_id=owner_id,
                pet_id=pet_id,
                visit_date=date(2026, 12, day),
                actual_minutes=60,
                final_price=price,
                status="completed",
            )
        )
    db_session.flush()
    assert book_all_visits(db_session) == (2, Decimal("110.00"))
    assert book_all_visits(db_session) == (0, Decimal("0"))


# --- Totals and filters ---------------------------------------------------


def test_profit_and_vat_to_pay(api: TestClient, dog: tuple[int, int], db_session) -> None:
    _groom(api, dog)  # 130.90 incl. 20.90 VAT
    _expense(
        api,
        happened_on="2026-12-11",
        paid_with="cash",
        category_id=_category(api, "supplies"),
        counterparty="Syn Shop",
        lines=[{"gross": "23.80", "vat_rate": 19}],
    )
    totals = _totals(api)
    assert totals["profit"] == "90.00"  # 110.00 net in − 20.00 net out
    assert totals["vat_to_pay"] == "17.10"  # 20.90 − 3.80
    assert totals["cash_box"] == "107.10"


def test_kind_filter_keeps_own_money_pairs_whole(api: TestClient, dog: tuple[int, int]) -> None:
    _groom(api, dog)
    _expense(
        api,
        happened_on="2026-12-01",
        paid_with="owner",
        category_id=_category(api, "rent"),
        counterparty="Syn Landlord",
        lines=[{"gross": "900.00", "vat_rate": 0}],
    )
    api.post(
        "/money/owner",
        json={"happened_on": "2026-12-02", "direction": "in", "account": "cash", "amount": "50"},
    )

    def kinds(kind: str) -> list[str]:
        rows = api.get("/money/entries", params={**MONTH, "kind": kind}).json()["entries"]
        return sorted(e["kind"] for e in rows)

    assert kinds("income") == ["income", "income"]
    assert kinds("expense") == ["expense", "owner_contribution"]  # both halves
    assert kinds("owner") == ["owner_contribution"]  # only the standalone one
    found = api.get("/money/entries", params={**MONTH, "q": "rex"}).json()["entries"]
    assert {e["kind"] for e in found} == {"income"}


# --- The cash box ----------------------------------------------------------


def test_opening_cash_once(api: TestClient) -> None:
    assert api.get("/money/setup").json()["opening_set"] is False
    r = api.post("/money/opening", json={"amount": "150.00"})
    assert r.status_code == 201, r.text
    assert r.json()["entries"][0]["happened_on"] == "2026-09-01"
    assert api.get("/money/setup").json()["opening_set"] is True
    assert api.post("/money/opening", json={"amount": "10.00"}).status_code == 409
    assert _totals(api)["cash_box"] == "150.00"


def test_counting_the_cash(api: TestClient, dog: tuple[int, int]) -> None:
    api.post("/money/opening", json={"amount": "100.00"})
    _groom(api, dog, final_price=50.0, tip=0)  # expected now 150.00

    def count(counted: str, **extra) -> object:
        return api.post(
            "/money/cash-count", json={"counted_on": "2026-12-12", "counted": counted, **extra}
        )

    matches = count("150.00")
    assert matches.status_code == 201
    assert matches.json()["difference"] == "0.00"

    short = count("120.00")
    assert short.status_code == 422  # say what the difference was
    wrong_way = count("120.00", explain="owner_contribution")
    assert wrong_way.status_code == 422
    no_note = count("120.00", explain="difference")
    assert no_note.status_code == 422

    took_out = count("120.00", explain="owner_draw")
    assert took_out.status_code == 201, took_out.text
    assert (took_out.json()["expected"], took_out.json()["difference"]) == ("150.00", "-30.00")
    totals = _totals(api)
    assert (totals["cash_box"], totals["owner_out"]) == ("120.00", "30.00")

    extra = count("121.50", explain="difference", note="Coins found under the till")
    assert extra.status_code == 201
    assert _totals(api)["cash_box"] == "121.50"
    last = api.get("/money/setup").json()["last_count"]
    assert (last["counted"], last["difference"]) == ("121.50", "1.50")
    rows = api.get("/money/entries", params={**MONTH, "kind": "cash"}).json()["entries"]
    assert [e["kind"] for e in rows] == ["cash_difference"]


def test_summary_for_any_range(api: TestClient, dog: tuple[int, int]) -> None:
    _groom(api, dog, visit_date="2026-12-07", tip=0)  # 119.00 incl. 19.00 VAT
    _groom(api, dog, visit_date="2026-11-20", tip=0)
    week = api.get("/money/summary", params={"start": "2026-12-07", "end": "2026-12-13"}).json()
    assert (week["income_vat_rate"], week["books_start"]) == (19, "2026-09-01")
    t = week["totals"]
    assert (t["income_gross"], t["income_net"], t["grooms"], t["profit"]) == (
        "119.00",
        "100.00",
        1,
        "100.00",
    )
    everything = api.get("/money/summary").json()
    assert (everything["start"], everything["end"]) == ("2026-09-01", "2026-12-14")
    assert everything["totals"]["income_net"] == "200.00"
    bad = api.get("/money/summary", params={"start": "2026-12-10", "end": "2026-12-01"})
    assert bad.status_code == 422


def test_entries_for_any_range_and_a_limit(api: TestClient, dog: tuple[int, int]) -> None:
    for day in ("2026-12-07", "2026-12-08", "2026-11-20"):
        _groom(api, dog, visit_date=day, tip=0)
    week = api.get("/money/entries", params={"start": "2026-12-07", "end": "2026-12-13"}).json()
    assert (week["start"], week["end"], week["has_more"]) == ("2026-12-07", "2026-12-13", False)
    assert [e["happened_on"] for e in week["entries"]] == ["2026-12-08", "2026-12-07"]
    assert week["totals"]["grooms"] == 2

    # All, a page at a time: the newest groups first, then "there's more".
    first = api.get(
        "/money/entries", params={"start": "2026-09-01", "end": "2026-12-14", "limit": 2}
    ).json()
    assert [e["happened_on"] for e in first["entries"]] == ["2026-12-08", "2026-12-07"]
    assert first["has_more"] is True
    assert first["totals"]["grooms"] == 3  # totals are the whole range, not the page
    whole = api.get(
        "/money/entries", params={"start": "2026-09-01", "end": "2026-12-14", "limit": 3}
    ).json()
    assert (len(whole["entries"]), whole["has_more"]) == (3, False)

    half = api.get("/money/entries", params={"start": "2026-12-07"})
    assert half.status_code == 422
