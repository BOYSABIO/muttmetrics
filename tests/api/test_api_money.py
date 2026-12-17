"""Money (#268): expenses, own money, corrections, documents. Made-up amounts."""

from __future__ import annotations

import io
import json
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from muttmetrics.api.routes.money import _today
from muttmetrics.models import BooksSetting
from muttmetrics.services.ledger import vat_from_gross

TODAY = date(2026, 12, 14)


@pytest.fixture(autouse=True)
def photo_root(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Receipt files go to a throwaway folder, like the photo tests."""
    monkeypatch.setenv("PHOTO_ROOT", str(tmp_path))
    return tmp_path


@pytest.fixture(autouse=True)
def books(db_session: Session) -> BooksSetting:
    setting = db_session.get(BooksSetting, 1)
    assert setting is not None
    setting.starts_on = date(2026, 9, 1)
    setting.bank_enabled = False
    db_session.flush()
    return setting


@pytest.fixture
def money(client: TestClient, auth_headers: dict[str, str]) -> TestClient:
    client.app.dependency_overrides[_today] = lambda: TODAY  # type: ignore[attr-defined]
    client.headers.update(auth_headers)
    return client


def _category(money: TestClient, slug: str) -> int:
    setup = money.get("/money/setup").json()
    return next(c["category_id"] for c in setup["categories"] if c["slug"] == slug)


def _jpeg() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (300, 500), "white").save(buf, format="JPEG")
    return buf.getvalue()


def _expense(money: TestClient, receipt: bytes | None = None, **overrides) -> dict:
    body = {
        "happened_on": "2026-12-10",
        "paid_with": "cash",
        "category_id": _category(money, "supplies"),
        "counterparty": "Syn Pet Supplies",
        "lines": [{"gross": "11.90", "vat_rate": 19}],
    }
    if receipt is None:
        body["no_receipt_reason"] = "later"
    body.update(overrides)
    files = {"receipt": ("r.jpg", receipt, "image/jpeg")} if receipt is not None else None
    return money.post("/money/expenses", data={"data": json.dumps(body)}, files=files)


# --- VAT ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("gross", "rate", "vat"),
    [("11.90", 19, "1.90"), ("10.70", 7, "0.70"), ("50.00", 0, "0.00"), ("0.99", 19, "0.16")],
)
def test_vat_from_gross(gross: str, rate: int, vat: str) -> None:
    assert vat_from_gross(Decimal(gross), rate) == Decimal(vat)


def test_setup_lists_categories_and_books(money: TestClient) -> None:
    setup = money.get("/money/setup").json()
    assert setup["starts_on"] == "2026-09-01"
    assert setup["bank_enabled"] is False
    assert setup["today"] == "2026-12-14"
    assert [c["slug"] for c in setup["categories"]][:3] == ["rent", "utilities", "supplies"]
    rent = next(c for c in setup["categories"] if c["slug"] == "rent")
    assert (rent["name_en"], rent["name_de"]) == ("Rent & service charges", "Miete & Nebenkosten")


# --- Expenses ----------------------------------------------------------------


def test_expense_with_receipt_gets_a_number(money: TestClient, photo_root: Path) -> None:
    r = _expense(money, receipt=_jpeg())
    assert r.status_code == 201, r.text
    saved = r.json()
    assert saved["document_number"] == "B-2026-0001"
    (entry,) = saved["entries"]
    assert (entry["kind"], entry["account"], entry["direction"]) == ("expense", "cash", "out")
    assert (entry["gross"], entry["vat_amount"], entry["net"]) == ("11.90", "1.90", "10.00")
    assert entry["category_name"] == "Grooming products & supplies"
    assert entry["document"]["number"] == "B-2026-0001"
    assert entry["no_receipt_reason"] is None
    # The file is under receipts/<year>/ and the next one counts on.
    assert list((photo_root / "receipts" / "2026").iterdir())
    assert _expense(money, receipt=_jpeg()).json()["document_number"] == "B-2026-0002"


def test_numbers_count_per_year_of_the_expense(money: TestClient) -> None:
    assert _expense(money, receipt=_jpeg()).json()["document_number"] == "B-2026-0001"
    # Same year again → 0002; a cancelled form never took a number in between.
    bad = _expense(money, receipt=_jpeg(), category_id=999_999)
    assert bad.status_code == 422
    assert _expense(money, receipt=_jpeg()).json()["document_number"] == "B-2026-0002"


def test_no_receipt_needs_a_reason(money: TestClient) -> None:
    body = {
        "happened_on": "2026-12-10",
        "paid_with": "cash",
        "category_id": _category(money, "supplies"),
        "counterparty": "Syn Shop",
        "lines": [{"gross": "5.00", "vat_rate": 19}],
    }
    r = money.post("/money/expenses", data={"data": json.dumps(body)})
    assert r.status_code == 422
    assert "receipt" in r.json()["detail"]
    # "I'll add it later" waits for the receipt: VAT stays, nothing else needed.
    later = money.post(
        "/money/expenses", data={"data": json.dumps({**body, "no_receipt_reason": "later"})}
    )
    assert later.status_code == 201
    assert later.json()["entries"][0]["vat_amount"] == "0.80"


@pytest.mark.parametrize("reason", ["not_given", "lost"])
def test_without_a_receipt_it_is_a_self_made_receipt(money: TestClient, reason: str) -> None:
    """Eigenbeleg: who was paid with full name and address, what for, and no VAT."""
    body = {
        "happened_on": "2026-12-10",
        "paid_with": "cash",
        "category_id": _category(money, "vehicle"),
        "counterparty": "Syn Fuel",
        "no_receipt_reason": reason,
        "lines": [{"gross": "50.00", "vat_rate": 0}],
    }

    def post(**extra) -> object:
        return money.post("/money/expenses", data={"data": json.dumps({**body, **extra})})

    no_address = post(note="Diesel for the van")
    assert no_address.status_code == 422
    assert "address" in no_address.json()["detail"]
    no_what = post(counterparty_address="Syn Fuel GmbH, Example Street 1, 12345 Town")
    assert no_what.status_code == 422
    assert "what it was for" in no_what.json()["detail"]
    with_vat = post(
        counterparty_address="Syn Fuel GmbH, Example Street 1, 12345 Town",
        note="Diesel for the van",
        lines=[{"gross": "50.00", "vat_rate": 19}],
    )
    assert with_vat.status_code == 422
    assert "VAT" in with_vat.json()["detail"]

    ok = post(
        counterparty_address="Syn Fuel GmbH, Example Street 1, 12345 Town",
        note="Diesel for the van",
    )
    assert ok.status_code == 201, ok.text
    entry = ok.json()["entries"][0]
    assert entry["counterparty_address"] == "Syn Fuel GmbH, Example Street 1, 12345 Town"
    assert (entry["vat_amount"], entry["no_receipt_reason"]) == ("0.00", reason)


def test_split_vat_receipt_saves_one_entry_per_rate(money: TestClient) -> None:
    r = _expense(
        money,
        receipt=_jpeg(),
        lines=[{"gross": "23.80", "vat_rate": 19}, {"gross": "10.70", "vat_rate": 7}],
    )
    assert r.status_code == 201, r.text
    entries = r.json()["entries"]
    assert [(e["vat_rate"], e["vat_amount"], e["net"]) for e in entries] == [
        ("19.00", "3.80", "20.00"),
        ("7.00", "0.70", "10.00"),
    ]
    assert len({e["group_key"] for e in entries}) == 1
    # Both lines point at the one receipt.
    assert {e["document"]["number"] for e in entries} == {"B-2026-0001"}


def test_printed_vat_is_accepted_within_rounding(money: TestClient) -> None:
    ok = _expense(money, lines=[{"gross": "11.90", "vat_rate": 19, "vat_amount": "1.92"}])
    assert ok.status_code == 201
    assert ok.json()["entries"][0]["net"] == "9.98"
    off = _expense(money, lines=[{"gross": "11.90", "vat_rate": 19, "vat_amount": "3.00"}])
    assert off.status_code == 422


def test_paid_with_own_money_is_expense_plus_contribution(money: TestClient) -> None:
    r = _expense(
        money,
        paid_with="owner",
        category_id=_category(money, "rent"),
        counterparty="Syn Landlord",
        lines=[{"gross": "900.00", "vat_rate": 0}],
    )
    assert r.status_code == 201, r.text
    entries = r.json()["entries"]
    kinds = [(e["kind"], e["account"], e["direction"], e["gross"]) for e in entries]
    assert kinds == [
        ("expense", "owner", "out", "900.00"),
        ("owner_contribution", "owner", "in", "900.00"),
    ]
    # Nothing touched the cash box.
    assert all(e["account"] != "cash" for e in entries)


def test_dates_before_the_books_or_in_the_future_are_refused(money: TestClient) -> None:
    assert _expense(money, happened_on="2026-08-31").status_code == 422
    assert _expense(money, happened_on="2026-12-15").status_code == 422
    assert _expense(money, happened_on="2026-09-01").status_code == 201


def test_bank_needs_switching_on(money: TestClient, books: BooksSetting, db_session) -> None:
    assert _expense(money, paid_with="bank").status_code == 422
    books.bank_enabled = True
    db_session.flush()
    assert _expense(money, paid_with="bank").status_code == 201


def test_receipt_must_be_a_photo_pdf_or_einvoice(money: TestClient) -> None:
    r = _expense(money, receipt=b"just some text, not a receipt")
    assert r.status_code == 415
    pdf = _expense(money, receipt=b"%PDF-1.7\n%fake but starts right\n")
    assert pdf.status_code == 201
    xml = _expense(money, receipt=b'<?xml version="1.0"?><Invoice/>')
    assert xml.status_code == 201
    xml_id = xml.json()["entries"][0]["document"]["files"][0]["file_id"]
    served = money.get(f"/money/files/{xml_id}")
    assert served.status_code == 200
    assert served.headers["content-disposition"].startswith("attachment")
    assert served.content == b'<?xml version="1.0"?><Invoice/>'  # kept byte for byte


def test_receipt_photo_has_a_thumbnail(money: TestClient) -> None:
    fid = _expense(money, receipt=_jpeg()).json()["entries"][0]["document"]["files"][0]["file_id"]
    full = money.get(f"/money/files/{fid}")
    thumb = money.get(f"/money/files/{fid}", params={"size": "thumb"})
    assert full.status_code == thumb.status_code == 200
    assert len(thumb.content) < len(full.content)


# --- Corrections ---------------------------------------------------------------


def test_reverse_cancels_the_whole_group_once(money: TestClient) -> None:
    saved = _expense(money, paid_with="owner", lines=[{"gross": "20.00", "vat_rate": 19}]).json()
    first = saved["entries"][0]["entry_id"]

    r = money.post(f"/money/entries/{first}/reverse", json={"reason": "Typed the wrong amount"})
    assert r.status_code == 201, r.text
    reversals = r.json()["entries"]
    assert [(e["kind"], e["direction"], e["reverses_id"]) for e in reversals] == [
        ("expense", "in", saved["entries"][0]["entry_id"]),
        ("owner_contribution", "out", saved["entries"][1]["entry_id"]),
    ]
    assert all(e["happened_on"] == "2026-12-10" for e in reversals)

    again = money.post(f"/money/entries/{first}/reverse", json={"reason": "again"})
    assert again.status_code == 409
    of_reversal = money.post(
        f"/money/entries/{reversals[0]['entry_id']}/reverse", json={"reason": "undo"}
    )
    assert of_reversal.status_code == 409

    listed = money.get("/money/entries", params={"month": "2026-12-01"}).json()["entries"]
    original = next(e for e in listed if e["entry_id"] == first)
    assert original["reversed_by"] == reversals[0]["entry_id"]


def test_reverse_needs_a_reason(money: TestClient) -> None:
    entry_id = _expense(money).json()["entries"][0]["entry_id"]
    assert money.post(f"/money/entries/{entry_id}/reverse", json={"reason": ""}).status_code == 422


def test_records_cannot_be_changed_or_deleted(money: TestClient, db_session: Session) -> None:
    entry_id = _expense(money).json()["entries"][0]["entry_id"]
    for sql in (
        "UPDATE ledger_entry SET gross = 1 WHERE entry_id = :id",
        "DELETE FROM ledger_entry WHERE entry_id = :id",
    ):
        with pytest.raises(DBAPIError, match="never changed"), db_session.begin_nested():
            db_session.execute(text(sql), {"id": entry_id})


# --- Attaching later, owner money, lists -------------------------------------


def test_attach_a_receipt_found_later(money: TestClient) -> None:
    saved = _expense(money, no_receipt_reason="later").json()
    # The number exists from the start, to write on the paper when it turns up.
    assert saved["document_number"] == "B-2026-0001"
    assert saved["entries"][0]["document"]["files"] == []
    entry_id = saved["entries"][0]["entry_id"]
    r = money.post(
        f"/money/entries/{entry_id}/receipt", files={"receipt": ("r.jpg", _jpeg(), "image/jpeg")}
    )
    assert r.status_code == 201, r.text
    assert r.json()["document_number"] == "B-2026-0001"  # same number, no new one
    entry = r.json()["entries"][0]
    assert entry["document"]["number"] == "B-2026-0001"
    assert len(entry["document"]["files"]) == 1
    assert entry["no_receipt_reason"] == "later"  # the entry itself is unchanged
    # Owner money has no paper to attach to.
    own = money.post(
        "/money/owner",
        json={"happened_on": "2026-12-01", "direction": "in", "account": "cash", "amount": "20"},
    ).json()["entries"][0]["entry_id"]
    no_doc = money.post(
        f"/money/entries/{own}/receipt", files={"receipt": ("r.jpg", _jpeg(), "image/jpeg")}
    )
    assert no_doc.status_code == 409


def test_owner_money_in_and_out(money: TestClient) -> None:
    put_in = money.post(
        "/money/owner",
        json={"happened_on": "2026-12-01", "direction": "in", "account": "cash", "amount": "200"},
    )
    took_out = money.post(
        "/money/owner",
        json={"happened_on": "2026-12-12", "direction": "out", "account": "cash", "amount": "50"},
    )
    assert put_in.status_code == took_out.status_code == 201
    assert put_in.json()["entries"][0]["kind"] == "owner_contribution"
    assert took_out.json()["entries"][0]["kind"] == "owner_draw"
    assert put_in.json()["entries"][0]["vat_rate"] is None


def test_list_filters(money: TestClient) -> None:
    _expense(
        money, receipt=_jpeg(), counterparty="Syn Clipper Co", category_id=_category(money, "tools")
    )
    _expense(money, counterparty="Syn Corner Shop")
    _expense(money, happened_on="2026-11-20", counterparty="Syn November")

    def ids(**params) -> list[str]:
        rows = money.get("/money/entries", params={"month": "2026-12-01", **params}).json()
        return [e["counterparty"] for e in rows["entries"]]

    assert ids() == ["Syn Corner Shop", "Syn Clipper Co"]  # newest first, December only
    assert ids(category_id=_category(money, "tools")) == ["Syn Clipper Co"]
    assert ids(q="clipper") == ["Syn Clipper Co"]
    assert ids(q="B-2026-0001") == ["Syn Clipper Co"]
    assert ids(to_follow=True) == ["Syn Corner Shop"]


def test_counterparties_suggest_last_booking(money: TestClient) -> None:
    _expense(money, happened_on="2026-11-02", counterparty="Syn Pet Supplies")
    _expense(
        money,
        happened_on="2026-12-05",
        counterparty="syn pet supplies",
        category_id=_category(money, "tools"),
        lines=[{"gross": "10.70", "vat_rate": 7}],
    )
    (row,) = [
        r
        for r in money.get("/money/counterparties").json()
        if r["name"].lower() == "syn pet supplies"
    ]
    assert row["category_id"] == _category(money, "tools")
    assert row["vat_rate"] == "7.00"
    assert row["last_used"] == "2026-12-05"


def test_money_needs_the_api_key(client: TestClient) -> None:
    assert client.get("/money/setup").status_code == 401


def test_correction_keeps_the_receipt_on_file(money: TestClient) -> None:
    saved = _expense(money, receipt=_jpeg()).json()
    original = saved["entries"][0]
    did = original["document"]["document_id"]
    money.post(f"/money/entries/{original['entry_id']}/reverse", json={"reason": "Wrong shop"})
    fixed = _expense(money, counterparty="Syn Right Shop", existing_document_id=did)
    assert fixed.status_code == 201, fixed.text
    assert fixed.json()["document_number"] == "B-2026-0001"  # same paper, same number
    assert fixed.json()["entries"][0]["no_receipt_reason"] is None
    both = _expense(money, receipt=_jpeg(), existing_document_id=did)
    assert both.status_code == 422


def test_month_totals_net_out_corrections(money: TestClient) -> None:
    _expense(money, receipt=_jpeg(), lines=[{"gross": "11.90", "vat_rate": 19}])
    gone = _expense(money, lines=[{"gross": "50.00", "vat_rate": 19}]).json()
    _expense(money, lines=[{"gross": "10.70", "vat_rate": 7}])  # no receipt
    money.post(
        f"/money/entries/{gone['entries'][0]['entry_id']}/reverse", json={"reason": "Duplicate"}
    )
    totals = money.get("/money/entries", params={"month": "2026-12-01"}).json()["totals"]
    mine = ("expenses_gross", "expenses_vat", "receipts_to_follow", "owner_in", "owner_out")
    assert {k: totals[k] for k in mine} == {
        "expenses_gross": "22.60",
        "expenses_vat": "2.60",
        "receipts_to_follow": 1,
        "owner_in": "0.00",
        "owner_out": "0.00",
    }


def test_month_totals_show_owner_money(money: TestClient) -> None:
    _expense(
        money,
        paid_with="owner",
        category_id=_category(money, "rent"),
        lines=[{"gross": "900.00", "vat_rate": 0}],
    )
    money.post(
        "/money/owner",
        json={"happened_on": "2026-12-01", "direction": "in", "account": "cash", "amount": "200"},
    )
    money.post(
        "/money/owner",
        json={"happened_on": "2026-12-02", "direction": "out", "account": "cash", "amount": "50"},
    )
    totals = money.get("/money/entries", params={"month": "2026-12-01"}).json()["totals"]
    assert (totals["owner_in"], totals["owner_out"]) == ("1100.00", "50.00")
    assert totals["expenses_gross"] == "900.00"  # the rent is still a cost


# --- Documents --------------------------------------------------------------


def test_every_expense_gets_a_number_photo_or_not(money: TestClient) -> None:
    later = _expense(money, no_receipt_reason="later").json()
    with_photo = _expense(money, receipt=_jpeg()).json()
    self_made = _expense(
        money,
        no_receipt_reason="lost",
        counterparty_address="Syn Fuel GmbH, Example Street 1, 12345 Town",
        note="Diesel",
        lines=[{"gross": "20.00", "vat_rate": 0}],
    ).json()
    assert [d["document_number"] for d in (later, with_photo, self_made)] == [
        "B-2026-0001",
        "B-2026-0002",
        "B-2026-0003",
    ]
    kinds = [d["entries"][0]["document"]["kind"] for d in (later, with_photo, self_made)]
    assert kinds == ["receipt", "receipt", "self_made"]
    # Owner money has no document and takes no number.
    own = money.post(
        "/money/owner",
        json={"happened_on": "2026-12-01", "direction": "in", "account": "cash", "amount": "5"},
    ).json()
    assert own["document_number"] is None
    assert own["entries"][0]["document"] is None


def test_the_shops_own_number_is_kept_and_searchable(money: TestClient) -> None:
    saved = _expense(money, receipt=_jpeg(), external_number="RE-4711").json()
    assert saved["entries"][0]["document"]["external_number"] == "RE-4711"
    found = money.get("/money/entries", params={"month": "2026-12-01", "q": "4711"}).json()
    assert [e["counterparty"] for e in found["entries"]] == ["Syn Pet Supplies"]


def test_correcting_a_receipt_to_follow_keeps_its_number(money: TestClient) -> None:
    saved = _expense(money, no_receipt_reason="later").json()
    original = saved["entries"][0]
    money.post(f"/money/entries/{original['entry_id']}/reverse", json={"reason": "Wrong amount"})
    fixed = _expense(
        money,
        existing_document_id=original["document"]["document_id"],
        lines=[{"gross": "12.90", "vat_rate": 19}],
    ).json()
    assert fixed["document_number"] == "B-2026-0001"
    # Still waiting for the paper: the new entry counts as a receipt to follow.
    assert fixed["entries"][0]["no_receipt_reason"] == "later"
    totals = money.get("/money/entries", params={"month": "2026-12-01"}).json()["totals"]
    assert totals["receipts_to_follow"] == 1


def test_documents_and_files_cannot_be_changed(money: TestClient, db_session: Session) -> None:
    _expense(money, receipt=_jpeg())
    for sql in (
        "UPDATE document SET external_number = 'x'",
        "DELETE FROM document_file",
        "DELETE FROM entry_document",
    ):
        with pytest.raises(DBAPIError, match="never changed"), db_session.begin_nested():
            db_session.execute(text(sql))
