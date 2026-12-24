"""An appointment in the groomer's calendar (ADR-005): what's planned, not what happened.

One booking = one owner coming in at one time, with one or more pets groomed
back to back, in ``position`` order. A pet's own start is the booking's start
plus the minutes before it, so moving the booking moves everybody.

A booking never counts as a groom: hours, money and metrics read ``visit``. Once
the groom is saved, ``booking_pet.visit_id`` says which visit it became.
"""

from __future__ import annotations

from datetime import date, datetime, time
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Time,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from muttmetrics.db.base import Base

if TYPE_CHECKING:
    from muttmetrics.models.owner import Owner
    from muttmetrics.models.pet import Pet
    from muttmetrics.models.service import Service
    from muttmetrics.models.visit import Visit

BOOKING_STATUSES = ("booked", "cancelled", "no_show")


class Booking(Base):
    __tablename__ = "booking"
    __table_args__ = (
        CheckConstraint("status IN ('booked', 'cancelled', 'no_show')", name="ck_booking_status"),
        CheckConstraint("away OR place IS NULL", name="ck_booking_place_only_away"),
        Index("ix_booking_day", "day"),
        Index("ix_booking_owner_id", "owner_id"),
    )

    booking_id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("owner.owner_id"), nullable=False)
    # The clock on the salon's wall, like visit_date: no time zone to get wrong.
    day: Mapped[date] = mapped_column(Date, nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    # Not at the salon; `place` says where, when he wrote it down.
    away: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=false())
    place: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String, nullable=False, server_default="booked")
    # When it was called off: how much notice a client gave.
    status_changed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # When it was written down: how far ahead clients book.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    owner: Mapped[Owner] = relationship(back_populates="bookings")
    pets: Mapped[list[BookingPet]] = relationship(
        back_populates="booking",
        cascade="all, delete-orphan",
        order_by="BookingPet.position",
    )


class BookingPet(Base):
    __tablename__ = "booking_pet"
    __table_args__ = (
        CheckConstraint("minutes > 0 AND minutes <= 720", name="ck_booking_pet_minutes"),
        UniqueConstraint("booking_id", "pet_id", name="uq_booking_pet_booking_id_pet_id"),
        UniqueConstraint("visit_id", name="uq_booking_pet_visit_id"),
        Index("ix_booking_pet_pet_id", "pet_id"),
    )

    booking_pet_id: Mapped[int] = mapped_column(primary_key=True)
    booking_id: Mapped[int] = mapped_column(
        ForeignKey("booking.booking_id", ondelete="CASCADE"), nullable=False
    )
    pet_id: Mapped[int] = mapped_column(ForeignKey("pet.pet_id"), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    service_id: Mapped[int | None] = mapped_column(ForeignKey("service.service_id"), nullable=True)
    # What he planned, next to what the app suggested at the time (NULL = nothing).
    minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    suggested_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # The groom it became. Deleting that visit opens the booking again.
    visit_id: Mapped[int | None] = mapped_column(
        ForeignKey("visit.visit_id", ondelete="SET NULL"), nullable=True
    )

    booking: Mapped[Booking] = relationship(back_populates="pets")
    pet: Mapped[Pet] = relationship()
    service: Mapped[Service | None] = relationship()
    visit: Mapped[Visit | None] = relationship()
