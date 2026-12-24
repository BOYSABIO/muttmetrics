"""Visit fact table - one row per groom; training labels and event capture."""

from __future__ import annotations

from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    ARRAY,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from muttmetrics.db.base import Base

if TYPE_CHECKING:
    from muttmetrics.models.owner import Owner
    from muttmetrics.models.pet import Pet
    from muttmetrics.models.photo import Photo
    from muttmetrics.models.service import Service
    from muttmetrics.models.visit_add_on import VisitAddOn


class Visit(Base):
    """
    One groom event. List fields use Postgres ARRAY(Text), non JSON.

    System-computed columns (days_since_last, etc.) follow ADR-001:
    written at create/score time, not by the owner/dog recompute job.
    """

    __tablename__ = "visit"
    __table_args__ = (
        CheckConstraint(
            "condition_score IS NULL OR (condition_score >= 0 AND condition_score <= 5)",
            name="ck_visit_condition_score",
        ),
        CheckConstraint(
            "behaviour_this_visit IS NULL OR "
            "(behaviour_this_visit >= 1 AND behaviour_this_visit <= 5)",
            name="ck_visit_behaviour_this_visit",
        ),
        CheckConstraint(
            "status IS NULL OR status IN ('completed', 'cancelled', 'no_show')",
            name="ck_visit_status",
        ),
        CheckConstraint(
            "paid_with IS NULL OR paid_with IN ('cash', 'card')",
            name="ck_visit_paid_with",
        ),
        Index("ix_visit_pet_id", "pet_id"),
        Index("ix_visit_owner_id", "owner_id"),
        Index("ix_visit_visit_date", "visit_date"),
        Index("ix_visit_booked_service_id", "booked_service_id"),
        Index("ix_visit_actual_service_id", "actual_service_id"),
    )

    # Identity
    visit_id: Mapped[int] = mapped_column(primary_key=True)
    pet_id: Mapped[int] = mapped_column(ForeignKey("pet.pet_id"), nullable=False)
    owner_id: Mapped[int] = mapped_column(ForeignKey("owner.owner_id"), nullable=False)
    visit_date: Mapped[date] = mapped_column(Date, nullable=False)

    # Booking (expected)
    booked_service_id: Mapped[int | None] = mapped_column(
        ForeignKey("service.service_id"), nullable=True
    )
    booking_channel: Mapped[str | None] = mapped_column(String, nullable=True)
    is_emergency: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    days_since_last: Mapped[int | None] = mapped_column(Integer, nullable=True)
    predicted_min_p50: Mapped[int | None] = mapped_column(Integer, nullable=True)
    predicted_min_p90: Mapped[int | None] = mapped_column(Integer, nullable=True)
    quoted_price: Mapped[float | None] = mapped_column(Numeric, nullable=True)

    # Intake (what showed up)
    condition_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    matting_locations: Mapped[list[str] | None] = mapped_column(ARRAY(Text), nullable=True)
    fleas_or_parasites: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    arrived_wet_dirty: Mapped[bool | None] = mapped_column(Boolean, nullable=True)

    # Outcome (what happened)
    actual_service_id: Mapped[int | None] = mapped_column(
        ForeignKey("service.service_id"), nullable=True
    )
    pivoted: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    pivot_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    shaved_down: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    actual_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    final_price: Mapped[float | None] = mapped_column(Numeric, nullable=True)
    tip: Mapped[float | None] = mapped_column(Numeric, nullable=True)
    # Techniques live in visit_add_on (#192); unused visit.add_ons[] was dropped.

    # Qualitative
    what_surprised_me: Mapped[str | None] = mapped_column(Text, nullable=True)
    behaviour_this_visit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # A note to self for this pet's NEXT groom, written after this one. Shown until
    # the next groom is saved (services/next_time.py); never copied onto the pet.
    next_time_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Status
    status: Mapped[str | None] = mapped_column(String, nullable=True)
    cancelled_hours_before: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # How the customer paid (#269): cash, or card once the card reader is in use.
    paid_with: Mapped[str | None] = mapped_column(String, nullable=True)

    # When the row was saved (system, set by Postgres): tells a visit logged on the
    # day from one backfilled weeks later (#224). NULL = saved before this column
    # existed, so unknown. Never written by the API.
    created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, server_default=func.now()
    )

    # Relationships
    pet: Mapped[Pet] = relationship(back_populates="visits")
    owner: Mapped[Owner] = relationship(back_populates="visits")
    photos: Mapped[list[Photo]] = relationship(back_populates="visit")
    booked_service: Mapped[Service | None] = relationship(foreign_keys=[booked_service_id])
    actual_service: Mapped[Service | None] = relationship(foreign_keys=[actual_service_id])
    visit_add_ons: Mapped[list[VisitAddOn]] = relationship(
        back_populates="visit",
        cascade="all, delete-orphan",
    )
