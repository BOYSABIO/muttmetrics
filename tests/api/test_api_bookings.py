"""The groomer's calendar (ADR-005): plans in, and how a groom closes one."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from muttmetrics.models import BookingPet, Breed, Owner, Pet, Service, Visit

HEADERS = dict[str, str]
DAY = "2027-01-12"


@pytest.fixture
def pair(db_session: Session) -> tuple[Pet, Pet]:
    """One owner with two dogs."""
    owner = Owner(name="Booking Owner")
    db_session.add(owner)
    db_session.flush()
    pets = Pet(owner_id=owner.owner_id, name="Zz One"), Pet(owner_id=owner.owner_id, name="Zz Two")
    db_session.add_all(pets)
    db_session.flush()
    return pets


def service(session: Session, slug: str) -> int:
    found = session.scalar(select(Service.service_id).where(Service.slug == slug))
    assert found is not None
    return found


def body(*pets: Pet, start: str = "10:00", minutes: int = 90, **extra: Any) -> dict[str, Any]:
    return {
        "owner_id": pets[0].owner_id,
        "day": DAY,
        "start_time": start,
        "pets": [{"pet_id": p.pet_id, "minutes": minutes} for p in pets],
        **extra,
    }


def book(client: TestClient, headers: HEADERS, payload: dict[str, Any]) -> dict[str, Any]:
    response = client.post("/bookings", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def groom(client: TestClient, headers: HEADERS, pet: Pet, day: str = DAY, **extra: Any) -> dict:
    payload = {
        "pet_id": pet.pet_id,
        "owner_id": pet.owner_id,
        "visit_date": day,
        "actual_minutes": 80,
        "status": "completed",
        **extra,
    }
    response = client.post("/visits", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def week(client: TestClient, headers: HEADERS) -> list[dict[str, Any]]:
    response = client.get(
        "/bookings", params={"start": "2027-01-11", "end": "2027-01-17"}, headers=headers
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_calendar_needs_the_key(client: TestClient) -> None:
    params = {"start": DAY, "end": DAY}
    assert client.get("/bookings", params=params).status_code == 401


def test_two_dogs_are_back_to_back(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS
) -> None:
    saved = book(client, auth_headers, body(*pair, start="09:30", minutes=75))
    assert saved["start_time"] == "09:30"
    assert saved["minutes"] == 150
    assert [(p["name"], p["start_time"]) for p in saved["pets"]] == [
        ("Zz One", "09:30"),
        ("Zz Two", "10:45"),
    ]
    assert week(client, auth_headers) == [saved]


def test_week_is_in_order_and_ends_where_asked(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS
) -> None:
    one, two = pair
    book(client, auth_headers, body(one, start="14:00"))
    book(client, auth_headers, body(two, start="08:15"))
    book(client, auth_headers, {**body(one), "day": "2027-01-18"})
    assert [b["start_time"] for b in week(client, auth_headers)] == ["08:15", "14:00"]


def test_place_only_counts_away_from_the_salon(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS
) -> None:
    one, two = pair
    away = book(client, auth_headers, body(one, away=True, place="  Partner salon "))
    assert (away["away"], away["place"]) == (True, "Partner salon")
    unnamed = book(client, auth_headers, body(two, away=True))
    assert (unnamed["away"], unnamed["place"]) == (True, None)
    home = book(client, auth_headers, body(two, start="15:00", place="left over"))
    assert (home["away"], home["place"]) == (False, None)
    assert "Partner salon" in client.get("/bookings/places", headers=auth_headers).json()


def test_bad_bookings_are_refused(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS, db_session: Session
) -> None:
    one, two = pair
    stranger = Owner(name="Someone Else")
    db_session.add(stranger)
    db_session.flush()
    bad = [
        body(one, one),
        {**body(one), "pets": []},
        {**body(one), "owner_id": stranger.owner_id},
        body(one, minutes=0),
        body(one, two, start="22:00", minutes=90),
        body(one, start="10:00+02:00"),
    ]
    for payload in bad:
        response = client.post("/bookings", json=payload, headers=auth_headers)
        assert response.status_code == 422, payload
    missing = {**body(one), "pets": [{"pet_id": 999999, "minutes": 60}]}
    assert client.post("/bookings", json=missing, headers=auth_headers).status_code == 404


def test_saving_the_groom_closes_the_booking(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS, db_session: Session
) -> None:
    one, two = pair
    full, bath = service(db_session, "full_groom"), service(db_session, "bath")
    payload = body(one, two)
    payload["pets"][0]["service_id"] = full
    payload["pets"][1]["service_id"] = full
    book(client, auth_headers, payload)

    # As capture sends it: booked = what was done. The booking knows better.
    done = groom(client, auth_headers, one, actual_service_id=bath, booked_service_id=bath)
    assert done["booked_service_id"] == full
    [booking] = week(client, auth_headers)
    assert [p["visit_id"] for p in booking["pets"]] == [done["visit_id"], None]

    visit = db_session.get(Visit, done["visit_id"])
    assert visit is not None
    assert visit.pivoted is True
    client.patch(
        f"/visits/{done['visit_id']}", json={"actual_service_id": full}, headers=auth_headers
    )
    db_session.refresh(visit)
    assert visit.pivoted is False

    as_planned = groom(client, auth_headers, two, actual_service_id=full)
    second = db_session.get(Visit, as_planned["visit_id"])
    assert second is not None
    assert second.pivoted is False


def test_only_that_pet_on_that_day_while_open(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS
) -> None:
    one, _ = pair
    booking = book(client, auth_headers, body(one))
    url = f"/bookings/{booking['booking_id']}"

    groom(client, auth_headers, one, day="2027-01-11")
    assert week(client, auth_headers)[0]["pets"][0]["visit_id"] is None

    client.patch(url, json={"status": "cancelled"}, headers=auth_headers)
    groom(client, auth_headers, one)
    [row] = week(client, auth_headers)
    assert (row["status"], row["pets"][0]["visit_id"]) == ("cancelled", None)


def test_deleting_the_visit_opens_the_booking_again(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS, db_session: Session
) -> None:
    one, _ = pair
    book(client, auth_headers, body(one))
    visit = groom(client, auth_headers, one)
    url = f"/visits/{visit['visit_id']}"
    assert client.delete(url, headers=auth_headers).status_code == 204
    db_session.expire_all()
    [booking] = week(client, auth_headers)
    assert (booking["status"], booking["pets"][0]["visit_id"]) == ("booked", None)


def test_a_logged_groom_cannot_be_planned_away(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS
) -> None:
    one, two = pair
    booking = book(client, auth_headers, body(one, two))
    url = f"/bookings/{booking['booking_id']}"
    visit = groom(client, auth_headers, one)

    assert client.put(url, json=body(two), headers=auth_headers).status_code == 409
    assert client.patch(url, json={"status": "no_show"}, headers=auth_headers).status_code == 409
    assert client.delete(url, headers=auth_headers).status_code == 409

    # The dog that didn't come can go, the rest can move.
    changed = client.put(url, json=body(one, start="11:00"), headers=auth_headers)
    assert changed.status_code == 200, changed.text
    assert [(p["start_time"], p["visit_id"]) for p in changed.json()["pets"]] == [
        ("11:00", visit["visit_id"])
    ]


def test_edit_swaps_the_order_and_delete_removes_it(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS, db_session: Session
) -> None:
    one, two = pair
    booking = book(client, auth_headers, body(one, two, minutes=60))
    url = f"/bookings/{booking['booking_id']}"
    swapped = client.put(url, json=body(two, one, minutes=60), headers=auth_headers).json()
    assert [(p["name"], p["start_time"]) for p in swapped["pets"]] == [
        ("Zz Two", "10:00"),
        ("Zz One", "11:00"),
    ]
    assert client.delete(url, headers=auth_headers).status_code == 204
    assert week(client, auth_headers) == []
    assert db_session.scalars(select(BookingPet)).all() == []


def test_suggestion_prefers_the_pets_own_history(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS, db_session: Session
) -> None:
    one, _ = pair
    full, nails = service(db_session, "full_groom"), service(db_session, "nails")

    def ask(**params: int) -> dict[str, Any]:
        url = f"/pets/{one.pet_id}/booking-suggestion"
        return client.get(url, params=params, headers=auth_headers).json()

    assert ask() == {"service_id": None, "minutes": None, "basis": None, "visits": 0}
    assert ask(service_id=full)["basis"] == "service"

    breed = db_session.scalar(select(Breed).where(Breed.base_groom_minutes.is_not(None)))
    assert breed is not None
    one.breed_id = breed.breed_id
    db_session.flush()
    assert ask(service_id=full)["basis"] == "breed"
    assert ask(service_id=nails) == {
        "service_id": nails,
        "minutes": 15,
        "basis": "service",
        "visits": 0,
    }

    for day, minutes in (("2026-10-01", 80), ("2026-11-01", 91), ("2026-12-01", 200)):
        groom(client, auth_headers, one, day, actual_service_id=full, actual_minutes=minutes)
    groom(client, auth_headers, one, "2026-12-10", actual_service_id=nails, actual_minutes=12)
    # The middle one, rounded up to five; the bad day doesn't pull it up.
    assert ask(service_id=full) == {
        "service_id": full,
        "minutes": 95,
        "basis": "history",
        "visits": 3,
    }
    # Asked nothing in particular: what was done last.
    assert ask() == {"service_id": nails, "minutes": 15, "basis": "history", "visits": 1}


def test_bookings_are_not_grooms(
    client: TestClient, pair: tuple[Pet, Pet], auth_headers: HEADERS
) -> None:
    params = {"start": "2027-01-11", "end": "2027-01-17"}
    before = client.get("/metrics/period", params=params, headers=auth_headers).json()
    book(client, auth_headers, body(*pair))
    after = client.get("/metrics/period", params=params, headers=auth_headers).json()
    assert after == before


def test_the_client_list_has_no_fifty_pet_limit(
    client: TestClient, auth_headers: HEADERS, db_session: Session
) -> None:
    owner = Owner(name="Kennel")
    db_session.add(owner)
    db_session.flush()
    db_session.add_all(Pet(owner_id=owner.owner_id, name=f"Zz Many {i:02}") for i in range(60))
    db_session.flush()
    names = {row["name"] for row in client.get("/pets", headers=auth_headers).json()}
    assert "Zz Many 59" in names
