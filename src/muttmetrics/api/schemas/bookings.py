"""The groomer's calendar: bookings in, a range of days out (ADR-005)."""

from __future__ import annotations

from datetime import date, time
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, PlainSerializer, model_validator

BookingStatus = Literal["booked", "cancelled", "no_show"]


def _naive_minute(value: time) -> time:
    if value.tzinfo is not None:
        raise ValueError("a wall-clock time like 10:30, without a time zone")
    return value.replace(second=0, microsecond=0)


# "10:30" both ways.
WallTime = Annotated[
    time,
    AfterValidator(_naive_minute),
    PlainSerializer(lambda t: t.strftime("%H:%M"), return_type=str),
]


class BookingPetIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pet_id: int
    service_id: int | None = None
    minutes: int = Field(..., gt=0, le=720, description="Planned length")
    suggested_minutes: int | None = Field(
        default=None, gt=0, description="What the app suggested, for comparing later"
    )


class BookingIn(BaseModel):
    """Create or replace. Pets are groomed in the order given, back to back."""

    model_config = ConfigDict(extra="forbid")

    owner_id: int
    day: date
    start_time: WallTime
    away: bool = Field(default=False, description="Not at the salon")
    place: str | None = Field(default=None, max_length=200, description="Where, when away")
    pets: list[BookingPetIn] = Field(..., min_length=1, max_length=10)

    @model_validator(mode="after")
    def _tidy(self) -> BookingIn:
        self.place = ((self.place or "").strip() or None) if self.away else None
        ids = [p.pet_id for p in self.pets]
        if len(set(ids)) != len(ids):
            raise ValueError("a pet can be in a booking only once")
        planned = sum(p.minutes for p in self.pets)
        if self.start_time.hour * 60 + self.start_time.minute + planned > 24 * 60:
            raise ValueError("the booking runs past midnight")
        return self


class BookingStatusIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: BookingStatus


class BookingPetOut(BaseModel):
    pet_id: int
    name: str
    species: str
    service_id: int | None = None
    service_name: str | None = None
    start_time: WallTime
    minutes: int
    suggested_minutes: int | None = None
    visit_id: int | None = Field(default=None, description="The groom it became; set = done")
    next_time_note: str | None = Field(
        default=None, description="The note left after the pet's last groom"
    )


class BookingOut(BaseModel):
    booking_id: int
    owner_id: int
    owner_name: str
    owner_phone: str | None = None
    day: date
    start_time: WallTime
    minutes: int = Field(..., description="All pets together")
    away: bool
    place: str | None = None
    status: BookingStatus
    pets: list[BookingPetOut]


class BookingSuggestion(BaseModel):
    """What to fill in for a pet: its last service, and how long that takes."""

    service_id: int | None = None
    minutes: int | None = None
    basis: Literal["history", "breed", "service"] | None = None
    visits: int = Field(default=0, description="How many grooms the history is from")
