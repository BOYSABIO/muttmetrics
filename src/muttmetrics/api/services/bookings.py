"""The groomer's calendar (ADR-005): bookings, and how they become visits."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from statistics import median

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from muttmetrics.api.schemas.bookings import (
    BookingIn,
    BookingOut,
    BookingPetOut,
    BookingStatus,
    BookingSuggestion,
)
from muttmetrics.models import Booking, BookingPet, Owner, Pet, Service, Visit
from muttmetrics.services.next_time import last_groom_sq
from muttmetrics.services.visit_eligibility import visit_counts_clause
from muttmetrics.services.visit_predictions import compute_visit_predictions

HISTORY_VISITS = 5
ROUND_TO_MINUTES = 5
MAX_RANGE_DAYS = 62


class BookingConflict(ValueError):
    """The change would contradict a groom that's already logged (route: 409)."""


def _load(session: Session, *where) -> list[Booking]:
    return list(
        session.scalars(
            select(Booking)
            .options(
                joinedload(Booking.owner),
                selectinload(Booking.pets).joinedload(BookingPet.pet),
                selectinload(Booking.pets).joinedload(BookingPet.service),
            )
            .where(*where)
            .order_by(Booking.day, Booking.start_time, Booking.booking_id)
        ).all()
    )


def _get(session: Session, booking_id: int) -> Booking:
    rows = _load(session, Booking.booking_id == booking_id)
    if not rows:
        raise LookupError(f"Booking {booking_id} not found")
    return rows[0]


def _to_out(session: Session, bookings: list[Booking]) -> list[BookingOut]:
    pet_ids = {row.pet_id for b in bookings for row in b.pets}
    notes: dict[int, str | None] = {}
    if pet_ids:
        last = last_groom_sq()
        notes = {
            pet_id: note
            for pet_id, note in session.execute(
                select(last.c.pet_id, last.c.next_time_note).where(last.c.pet_id.in_(pet_ids))
            )
        }
    out = []
    for b in bookings:
        at = datetime.combine(b.day, b.start_time)
        pets = []
        for row in b.pets:
            service = row.service
            pets.append(
                BookingPetOut(
                    pet_id=row.pet_id,
                    name=row.pet.name,
                    species=row.pet.species,
                    service_id=row.service_id,
                    service_name=(service.name_en or service.slug) if service else None,
                    start_time=at.time(),
                    minutes=row.minutes,
                    suggested_minutes=row.suggested_minutes,
                    visit_id=row.visit_id,
                    next_time_note=notes.get(row.pet_id),
                )
            )
            at += timedelta(minutes=row.minutes)
        out.append(
            BookingOut(
                booking_id=b.booking_id,
                owner_id=b.owner_id,
                owner_name=b.owner.name,
                owner_phone=b.owner.phone,
                day=b.day,
                start_time=b.start_time,
                minutes=sum(row.minutes for row in b.pets),
                away=b.away,
                place=b.place,
                status=b.status,  # type: ignore[arg-type]
                pets=pets,
            )
        )
    return out


def list_bookings(session: Session, *, start: date, end: date) -> list[BookingOut]:
    """Every booking in start..end (inclusive), called-off ones too."""
    if end < start:
        raise ValueError("end is before start")
    if (end - start).days >= MAX_RANGE_DAYS:
        raise ValueError(f"at most {MAX_RANGE_DAYS} days at a time")
    return _to_out(session, _load(session, Booking.day >= start, Booking.day <= end))


def list_places(session: Session, *, limit: int = 12) -> list[str]:
    """Where he has groomed away from the salon, the latest first."""
    rows = session.execute(
        select(Booking.place)
        .where(Booking.place.is_not(None))
        .group_by(Booking.place)
        .order_by(func.max(Booking.day).desc(), Booking.place)
        .limit(limit)
    )
    return [place for (place,) in rows if place is not None]


def save_booking(session: Session, body: BookingIn, *, booking_id: int | None = None) -> BookingOut:
    """Create a booking, or replace one. A pet that's already groomed stays in it."""
    owner = session.get(Owner, body.owner_id)
    if owner is None:
        raise LookupError(f"Owner {body.owner_id} not found")
    for item in body.pets:
        pet = session.get(Pet, item.pet_id)
        if pet is None:
            raise LookupError(f"Pet {item.pet_id} not found")
        if pet.owner_id != body.owner_id:
            raise ValueError(f"Pet {item.pet_id} belongs to another owner")
        if item.service_id is not None and session.get(Service, item.service_id) is None:
            raise LookupError(f"Service {item.service_id} not found")

    if booking_id is None:
        booking = Booking(owner_id=body.owner_id)
        session.add(booking)
    else:
        booking = _get(session, booking_id)
        keep = {item.pet_id for item in body.pets}
        if any(row.visit_id is not None and row.pet_id not in keep for row in booking.pets):
            raise BookingConflict("A pet that's already groomed can't be taken off its booking.")
        booking.owner_id = body.owner_id

    booking.day = body.day
    booking.start_time = body.start_time
    booking.away = body.away
    booking.place = body.place

    existing = {row.pet_id: row for row in booking.pets}
    rows = []
    for position, item in enumerate(body.pets):
        row = existing.get(item.pet_id) or BookingPet(pet_id=item.pet_id)
        row.position = position
        row.service_id = item.service_id
        row.minutes = item.minutes
        row.suggested_minutes = item.suggested_minutes
        rows.append(row)
    booking.pets = rows
    session.flush()
    session.expire(booking)
    return _to_out(session, [_get(session, booking.booking_id)])[0]


def set_status(session: Session, booking_id: int, status: BookingStatus) -> BookingOut:
    """Call a booking off, or bring it back."""
    booking = _get(session, booking_id)
    if status != "booked" and any(row.visit_id is not None for row in booking.pets):
        raise BookingConflict("This booking already has a groom logged.")
    if booking.status != status:
        booking.status = status
        booking.status_changed_at = func.now()
    session.flush()
    return _to_out(session, [booking])[0]


def delete_booking(session: Session, booking_id: int) -> None:
    """For one typed in by mistake; a client who cancels is a status."""
    booking = _get(session, booking_id)
    if any(row.visit_id is not None for row in booking.pets):
        raise BookingConflict("This booking already has a groom logged.")
    session.delete(booking)
    session.flush()


def link_visit(session: Session, visit: Visit) -> None:
    """Tie a groom to the booking it came from: same pet, same day, still open.

    So it doesn't matter where the visit was started, and nobody has to close a
    booking by hand. The visit then keeps what was booked, and `pivoted` says
    whether something else was done (#188).
    """
    row = session.scalar(select(BookingPet).where(BookingPet.visit_id == visit.visit_id))
    if visit.status not in (None, "completed"):
        if row is not None:  # turned into a no-show afterwards: not groomed after all
            row.visit_id = None
            session.flush()
        return
    if row is None:
        row = session.scalar(
            select(BookingPet)
            .join(Booking)
            .where(
                BookingPet.pet_id == visit.pet_id,
                BookingPet.visit_id.is_(None),
                Booking.day == visit.visit_date,
                Booking.status == "booked",
            )
            .order_by(Booking.start_time, BookingPet.position)
            .limit(1)
        )
        if row is None:
            return
        row.visit_id = visit.visit_id
    if row.service_id is not None:
        visit.booked_service_id = row.service_id
        if visit.actual_service_id is not None:
            visit.pivoted = visit.actual_service_id != row.service_id
    session.flush()


def suggest(session: Session, *, pet_id: int, service_id: int | None = None) -> BookingSuggestion:
    """The last service, and a length for it: this pet's own grooms first, then
    its breed (a full groom only), then the service's usual time."""
    pet = session.get(Pet, pet_id)
    if pet is None:
        raise LookupError(f"Pet {pet_id} not found")
    grooms = (
        select(Visit)
        .where(Visit.pet_id == pet_id, visit_counts_clause())
        .order_by(Visit.visit_date.desc(), Visit.visit_id.desc())
    )
    if service_id is None:
        service_id = session.scalar(
            grooms.with_only_columns(Visit.actual_service_id)
            .where(Visit.actual_service_id.is_not(None))
            .limit(1)
        )
    if service_id is None:
        return BookingSuggestion()
    service = session.get(Service, service_id)
    if service is None:
        raise LookupError(f"Service {service_id} not found")

    past = session.scalars(
        grooms.with_only_columns(Visit.actual_minutes)
        .where(Visit.actual_service_id == service_id)
        .limit(HISTORY_VISITS)
    ).all()
    if past:
        return BookingSuggestion(
            service_id=service_id,
            minutes=_round_up(median(past)),
            basis="history",
            visits=len(past),
        )
    if service.slug == "full_groom":
        _, typical, _ = compute_visit_predictions(session, pet=pet, visit_date=date.today())
        if typical is not None:
            return BookingSuggestion(
                service_id=service_id, minutes=_round_up(typical), basis="breed"
            )
    if service.base_minutes:
        return BookingSuggestion(
            service_id=service_id, minutes=_round_up(service.base_minutes), basis="service"
        )
    return BookingSuggestion(service_id=service_id)


def _round_up(minutes: float) -> int:
    """Up to the next five, and never past what a booking may hold."""
    return min(720, max(ROUND_TO_MINUTES, -int(-minutes // ROUND_TO_MINUTES) * ROUND_TO_MINUTES))
