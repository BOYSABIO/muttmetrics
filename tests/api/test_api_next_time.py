"""The note to self for a pet's next groom: shown until a newer groom is saved."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from muttmetrics.models import Owner, Pet

HEADERS = dict[str, str]


@pytest.fixture
def pet(db_session: Session) -> Pet:
    owner = Owner(name="Note Owner")
    db_session.add(owner)
    db_session.flush()
    row = Pet(owner_id=owner.owner_id, name="Zz Note Dog")
    db_session.add(row)
    db_session.flush()
    return row


def groom(client: TestClient, headers: HEADERS, pet: Pet, day: str, **extra: Any) -> dict:
    body = {
        "pet_id": pet.pet_id,
        "owner_id": pet.owner_id,
        "visit_date": day,
        "actual_minutes": 60,
        "status": "completed",
        **extra,
    }
    response = client.post("/visits", json=body, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def shown(client: TestClient, headers: HEADERS, pet: Pet) -> str | None:
    """The note on the profile; the list must always agree with it."""
    profile = client.get(f"/pets/{pet.pet_id}", headers=headers).json()
    note = profile["next_time"]["note"] if profile["next_time"] else None
    rows = client.get("/pets", params={"q": pet.name}, headers=headers).json()
    assert [r["next_time_note"] for r in rows] == [note]
    return note


def test_note_shows_until_the_next_groom(
    client: TestClient, pet: Pet, auth_headers: HEADERS
) -> None:
    assert shown(client, auth_headers, pet) is None

    first = groom(client, auth_headers, pet, "2026-10-05", next_time_note="  Sore left ear  ")
    assert first["next_time_note"] == "Sore left ear"
    assert shown(client, auth_headers, pet) == "Sore left ear"

    groom(client, auth_headers, pet, "2026-11-05")
    assert shown(client, auth_headers, pet) is None

    # Retired, not lost: it stays on the groom it was written after.
    profile = client.get(f"/pets/{pet.pet_id}", headers=auth_headers).json()
    assert [v["next_time_note"] for v in profile["recent_visits"]] == [None, "Sore left ear"]


def test_a_newer_note_replaces_the_old_one_also_on_the_same_day(
    client: TestClient, pet: Pet, auth_headers: HEADERS
) -> None:
    groom(client, auth_headers, pet, "2026-10-05", next_time_note="Old")
    groom(client, auth_headers, pet, "2026-10-05", next_time_note="New")
    assert shown(client, auth_headers, pet) == "New"


@pytest.mark.parametrize("status", ["cancelled", "no_show"])
def test_a_visit_that_did_not_happen_keeps_the_note(
    client: TestClient, pet: Pet, auth_headers: HEADERS, status: str
) -> None:
    groom(client, auth_headers, pet, "2026-10-05", next_time_note="Sore left ear")
    groom(client, auth_headers, pet, "2026-11-05", status=status)
    assert shown(client, auth_headers, pet) == "Sore left ear"


def test_a_backfilled_older_groom_keeps_the_note(
    client: TestClient, pet: Pet, auth_headers: HEADERS
) -> None:
    groom(client, auth_headers, pet, "2026-10-05", next_time_note="Sore left ear")
    groom(client, auth_headers, pet, "2026-09-12")
    assert shown(client, auth_headers, pet) == "Sore left ear"


def test_note_can_be_changed_and_cleared_later(
    client: TestClient, pet: Pet, auth_headers: HEADERS
) -> None:
    visit = groom(client, auth_headers, pet, "2026-10-05")
    url = f"/visits/{visit['visit_id']}"

    client.patch(url, json={"next_time_note": "Forgot this"}, headers=auth_headers)
    assert shown(client, auth_headers, pet) == "Forgot this"

    # Another field saved on its own leaves the note alone.
    client.patch(url, json={"actual_minutes": 70}, headers=auth_headers)
    assert shown(client, auth_headers, pet) == "Forgot this"

    client.patch(url, json={"next_time_note": "   "}, headers=auth_headers)
    assert shown(client, auth_headers, pet) is None
