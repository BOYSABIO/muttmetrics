"""Money (#268, #269): income, expenses, owner money, the cash box, corrections,
receipts.

Thin wrappers over ``services.money``, which holds every rule. All writes are
new rows: there is no PATCH or DELETE here on purpose (docs/runbooks/money.md).
"""

from datetime import date, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from muttmetrics.api.deps import get_db, require_api_key
from muttmetrics.api.schemas.money import (
    CashCountIn,
    CashCountOut,
    CategoryOut,
    CounterpartyOut,
    EntriesOut,
    ExpenseIn,
    MoneySetupOut,
    OpeningIn,
    OwnerMoneyIn,
    PeriodMoneyOut,
    ReverseIn,
    SavedOut,
    SettingsIn,
)
from muttmetrics.api.services import money
from muttmetrics.media import images, receipts, storage
from muttmetrics.models import Document, DocumentFile, LedgerCategory

router = APIRouter(prefix="/money", tags=["money"], dependencies=[Depends(require_api_key)])

DbSession = Annotated[Session, Depends(get_db)]


def _today() -> date:
    return date.today()


Today = Annotated[date, Depends(_today)]


def _fail(exc: money.MoneyError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=str(exc))


def _saved(session: Session, saved: money.Saved) -> SavedOut:
    return SavedOut(
        group_key=saved.group_key,
        entries=money.to_out(session, saved.entries),
        document_number=saved.document.number if saved.document is not None else None,
    )


def _read_upload(file: UploadFile | None) -> bytes | None:
    if file is None:
        return None
    data = file.file.read(receipts.MAX_UPLOAD_BYTES + 1)
    return data or None


@router.get("/setup")
def get_setup(session: DbSession, today: Today) -> MoneySetupOut:
    setting = money.books_setting(session)
    categories = session.scalars(
        select(LedgerCategory)
        .where(LedgerCategory.active.is_(True), LedgerCategory.kind == "expense")
        .order_by(LedgerCategory.sort_order)
    ).all()
    return MoneySetupOut(
        starts_on=setting.starts_on,
        bank_enabled=setting.bank_enabled,
        today=today,
        categories=[CategoryOut.model_validate(c) for c in categories],
        income_vat_rate=int(setting.income_vat_rate),
        opening_set=money.opening_set(session),
        last_count=money.last_count(session),
    )


@router.put("/settings")
def put_settings(session: DbSession, today: Today, body: SettingsIn) -> MoneySetupOut:
    """The VAT inside groom prices; applies to grooms booked from now on."""
    money.update_settings(session, body.income_vat_rate)
    return get_setup(session, today)


@router.post("/opening", status_code=201)
def post_opening(session: DbSession, body: OpeningIn) -> SavedOut:
    """Cash in the box on the day the books start (once)."""
    try:
        saved = money.set_opening(session, body.amount)
    except money.MoneyError as exc:
        raise _fail(exc) from exc
    return _saved(session, saved)


@router.post("/cash-count", status_code=201)
def post_cash_count(session: DbSession, today: Today, body: CashCountIn) -> CashCountOut:
    """Count the cash box; a difference is explained and booked."""
    try:
        return money.count_cash(session, body, today)
    except money.MoneyError as exc:
        raise _fail(exc) from exc


@router.get("/cash-expected")
def get_cash_expected(
    session: DbSession, today: Today, on: Annotated[date | None, Query()] = None
) -> CashCountOut:
    """What the books expect in the box on a day (nothing saved)."""
    day = on or today
    expected = money.cash_balance(session, day)
    return CashCountOut(
        count_id=0, counted_on=day, counted=expected, expected=expected, difference=0, note=None
    )


@router.get("/entries")
def get_entries(
    session: DbSession,
    today: Today,
    month: Annotated[
        date | None, Query(description="Any day in the month; default this month")
    ] = None,
    start: Annotated[date | None, Query(description="First day (with end)")] = None,
    end: Annotated[date | None, Query(description="Last day (inclusive)")] = None,
    kind: Annotated[Literal["income", "expense", "owner", "cash"] | None, Query()] = None,
    category_id: Annotated[int | None, Query()] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    to_follow: Annotated[bool, Query(description="Only expenses waiting for a receipt")] = False,
    limit: Annotated[
        int | None, Query(ge=1, le=1000, description="At most this many groups, newest first")
    ] = None,
) -> EntriesOut:
    """A month's entries, or any range's (Week · Month · All on Money)."""
    if start is not None or end is not None:
        if start is None or end is None:
            raise HTTPException(status_code=422, detail="start and end go together")
        if end < start:
            raise HTTPException(status_code=422, detail="end is before start")
        first, after = start, end + timedelta(days=1)
    else:
        first, after = money.month_bounds(month or today)
    entries, more = money.list_entries(
        session,
        first,
        after,
        kind=kind,
        category_id=category_id,
        q=q,
        to_follow=to_follow,
        limit=limit,
    )
    return EntriesOut(
        month=first,
        start=first,
        end=after - timedelta(days=1),
        totals=money.period_totals(session, first, after, today),
        entries=entries,
        has_more=more,
    )


@router.get("/summary")
def get_summary(
    session: DbSession,
    today: Today,
    start: Annotated[date | None, Query(description="First day; default: the books' start")] = None,
    end: Annotated[date | None, Query(description="Last day (inclusive); default: today")] = None,
) -> PeriodMoneyOut:
    """Revenue, expenses, profit, VAT and the cash box for any range."""
    setting = money.books_setting(session)
    first = start or setting.starts_on
    last = end or today
    if last < first:
        raise HTTPException(status_code=422, detail="end is before start")
    return PeriodMoneyOut(
        start=first,
        end=last,
        books_start=setting.starts_on,
        income_vat_rate=int(setting.income_vat_rate),
        totals=money.period_totals(session, first, last + timedelta(days=1), today),
    )


@router.get("/counterparties")
def get_counterparties(session: DbSession) -> list[CounterpartyOut]:
    return money.counterparties(session)


@router.post("/expenses", status_code=201)
def post_expense(
    session: DbSession,
    today: Today,
    data: Annotated[str, Form(description="The expense as JSON (ExpenseIn)")],
    receipt: Annotated[UploadFile | None, File()] = None,
) -> SavedOut:
    """Save an expense, with its receipt file if there is one, in one go."""
    try:
        body = ExpenseIn.model_validate_json(data)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors(include_url=False)) from exc
    try:
        saved = money.create_expense(session, body, _read_upload(receipt), today)
    except money.MoneyError as exc:
        raise _fail(exc) from exc
    return _saved(session, saved)


@router.post("/owner", status_code=201)
def post_owner_money(session: DbSession, today: Today, body: OwnerMoneyIn) -> SavedOut:
    """Owner money in (contribution) or out (draw), not tied to an expense."""
    try:
        saved = money.create_owner_money(session, body, today)
    except money.MoneyError as exc:
        raise _fail(exc) from exc
    return _saved(session, saved)


@router.post("/entries/{entry_id}/reverse", status_code=201)
def post_reverse(entry_id: int, session: DbSession, body: ReverseIn) -> SavedOut:
    """Cancel an entry and everything saved with it, with a reason."""
    try:
        saved = money.reverse_group(session, entry_id, body.reason)
    except money.MoneyError as exc:
        raise _fail(exc) from exc
    return _saved(session, saved)


@router.post("/entries/{entry_id}/receipt", status_code=201)
def post_receipt(
    entry_id: int, session: DbSession, receipt: Annotated[UploadFile, File()]
) -> SavedOut:
    """Add the photo or PDF of a receipt found later, under its existing number.
    The entry itself doesn't change."""
    raw = _read_upload(receipt)
    if raw is None:
        raise HTTPException(status_code=422, detail="Empty upload")
    try:
        saved = money.attach_receipt(session, entry_id, raw)
    except money.MoneyError as exc:
        raise _fail(exc) from exc
    return _saved(session, saved)


@router.get("/files/{file_id}")
def get_file(
    file_id: int,
    session: DbSession,
    size: Annotated[Literal["full", "thumb"], Query()] = "full",
) -> Response:
    """A document's file. A photo can come as a small copy for lists; a PDF is
    shown in the browser; an e-invoice (XML) is always downloaded, never shown."""
    row = session.get(DocumentFile, file_id)
    if row is None:
        raise HTTPException(status_code=404, detail=f"File {file_id} not found")
    document = session.get(Document, row.document_id)
    name = (document.number if document and document.number else None) or f"file-{file_id}"
    try:
        data = storage.read_bytes(row.storage_key)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=f"The file for {name} is missing") from exc

    headers = {"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"}
    if row.content_type == "image/jpeg" and size == "thumb":
        data = images.thumbnail(data)
    elif row.content_type == "application/xml":
        headers["Content-Disposition"] = f'attachment; filename="{name}.xml"'
    elif row.content_type == "application/pdf":
        headers["Content-Disposition"] = f'inline; filename="{name}.pdf"'
    return Response(content=data, media_type=row.content_type, headers=headers)
