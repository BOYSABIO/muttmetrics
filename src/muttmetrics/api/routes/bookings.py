"""The groomer's calendar (ADR-005)."""

from collections.abc import Generator
from contextlib import contextmanager
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from muttmetrics.api.deps import get_db, require_api_key
from muttmetrics.api.schemas.bookings import (
    BookingIn,
    BookingOut,
    BookingStatusIn,
    BookingSuggestion,
)
from muttmetrics.api.services import bookings

router = APIRouter(tags=["bookings"], dependencies=[Depends(require_api_key)])

DbSession = Annotated[Session, Depends(get_db)]


@contextmanager
def _as_http() -> Generator[None]:
    try:
        yield
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except bookings.BookingConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/bookings")
def get_bookings(
    session: DbSession,
    start: Annotated[date, Query(description="First day, inclusive")],
    end: Annotated[date, Query(description="Last day, inclusive")],
) -> list[BookingOut]:
    """The calendar for a range of days, in order, called-off bookings included."""
    with _as_http():
        return bookings.list_bookings(session, start=start, end=end)


@router.get("/bookings/places")
def get_places(session: DbSession) -> list[str]:
    """Places used before for grooms away from the salon, the latest first."""
    return bookings.list_places(session)


@router.post("/bookings", status_code=201)
def create_booking(body: BookingIn, session: DbSession) -> BookingOut:
    with _as_http():
        return bookings.save_booking(session, body)


@router.put("/bookings/{booking_id}")
def replace_booking(booking_id: int, body: BookingIn, session: DbSession) -> BookingOut:
    with _as_http():
        return bookings.save_booking(session, body, booking_id=booking_id)


@router.patch("/bookings/{booking_id}")
def change_status(booking_id: int, body: BookingStatusIn, session: DbSession) -> BookingOut:
    """Cancelled, didn't show up, or back to booked."""
    with _as_http():
        return bookings.set_status(session, booking_id, body.status)


@router.delete("/bookings/{booking_id}", status_code=204)
def remove_booking(booking_id: int, session: DbSession) -> Response:
    """Only for one typed in by mistake: a cancellation is worth keeping."""
    with _as_http():
        bookings.delete_booking(session, booking_id)
    return Response(status_code=204)


@router.get("/pets/{pet_id}/booking-suggestion")
def get_suggestion(
    pet_id: int,
    session: DbSession,
    service_id: int | None = None,
) -> BookingSuggestion:
    """What to fill in when booking this pet."""
    with _as_http():
        return bookings.suggest(session, pet_id=pet_id, service_id=service_id)
