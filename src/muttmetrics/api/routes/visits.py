"""Visit capture routes — create a visit row in Postgres."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from muttmetrics.api.deps import get_db, require_api_key
from muttmetrics.api.schemas.visits import (
    CreateVisitRequest,
    PatchVisitRequest,
    VisitResponse,
)
from muttmetrics.api.services import money
from muttmetrics.api.services.bookings import link_visit
from muttmetrics.api.services.visits import (
    delete_visit,
    load_visit,
    patch_visit,
    set_visit_add_ons,
    visit_to_response,
)
from muttmetrics.models import Owner, Pet, Service, Visit
from muttmetrics.services.visit_predictions import compute_visit_predictions

router = APIRouter(tags=["visits"])

DbSession = Annotated[Session, Depends(get_db)]


@router.post(
    "/visits",
    status_code=201,
    dependencies=[Depends(require_api_key)],
)
def create_visit(body: CreateVisitRequest, session: DbSession) -> VisitResponse:
    """Persist a post-groom visit; pet and owner must already exist."""
    if session.get(Owner, body.owner_id) is None:
        raise HTTPException(status_code=404, detail=f"Owner {body.owner_id} not found")

    pet = session.get(Pet, body.pet_id)
    if pet is None:
        raise HTTPException(status_code=404, detail=f"Pet {body.pet_id} not found")

    # Both rows exist, but do they belong together? A mismatch would credit
    # this groom to the wrong owner's history.
    if pet.owner_id != body.owner_id:
        raise HTTPException(
            status_code=422,
            detail=f"Pet {body.pet_id} belongs to owner {pet.owner_id}, not {body.owner_id}",
        )

    # Same rule as owner/pet/breed: a referenced id that doesn't exist is a 404,
    # caught here instead of as an IntegrityError (500) at flush time.
    for service_id in {body.booked_service_id, body.actual_service_id} - {None}:
        if session.get(Service, service_id) is None:
            raise HTTPException(status_code=404, detail=f"Service {service_id} not found")

    days_since_last, p50, p90 = compute_visit_predictions(
        session, pet=pet, visit_date=body.visit_date
    )

    visit = Visit(
        pet_id=body.pet_id,
        owner_id=body.owner_id,
        visit_date=body.visit_date,
        actual_minutes=body.actual_minutes,
        condition_score=body.condition_score,
        booked_service_id=body.booked_service_id,
        actual_service_id=body.actual_service_id,
        what_surprised_me=body.what_surprised_me,
        next_time_note=body.next_time_note,
        quoted_price=body.quoted_price,
        final_price=body.final_price,
        tip=body.tip,
        shaved_down=body.shaved_down,
        status=body.status,
        paid_with=body.paid_with or "cash",
        days_since_last=days_since_last,
        predicted_min_p50=p50,
        predicted_min_p90=p90,
    )
    session.add(visit)
    session.flush()

    try:
        set_visit_add_ons(session, visit, body.add_on_ids)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    link_visit(session, visit)
    session.flush()
    reloaded = load_visit(session, visit.visit_id)
    assert reloaded is not None
    return _with_income(session, reloaded)


def _with_income(session: Session, visit: Visit) -> VisitResponse:
    """Book the groom's income (or correct it) and say what's in the books."""
    try:
        money.check_paid_with(session, visit.paid_with)
        reason = "Visit cancelled" if visit.status in ("cancelled", "no_show") else "Visit changed"
        money.sync_visit_income(session, visit.visit_id, visit, reason)
    except money.MoneyError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc
    total = money.income_in_books(session, visit.visit_id)
    return visit_to_response(visit).model_copy(
        update={"income_in_books": float(total) if total is not None else None}
    )


@router.get(
    "/visits/{visit_id}",
    dependencies=[Depends(require_api_key)],
)
def read_visit(visit_id: int, session: DbSession) -> VisitResponse:
    """Load one visit for Directory edit (#193)."""
    visit = load_visit(session, visit_id)
    if visit is None:
        raise HTTPException(status_code=404, detail=f"Visit {visit_id} not found")
    return visit_to_response(visit)


@router.patch(
    "/visits/{visit_id}",
    dependencies=[Depends(require_api_key)],
)
def update_visit(
    visit_id: int,
    body: PatchVisitRequest,
    session: DbSession,
) -> VisitResponse:
    """Partial update of event facts; system-computed columns stay server-owned."""
    try:
        patch_visit(session, visit_id=visit_id, body=body)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    visit = load_visit(session, visit_id)
    assert visit is not None
    link_visit(session, visit)
    return _with_income(session, visit)


@router.delete(
    "/visits/{visit_id}",
    status_code=204,
    dependencies=[Depends(require_api_key)],
)
def remove_visit(visit_id: int, session: DbSession) -> Response:
    """Hard-delete a visit + its photos. Mistakes are recovered from backups.
    Its income stays in the books, reversed with the reason."""
    if session.get(Visit, visit_id) is not None:
        money.sync_visit_income(session, visit_id, None, "Visit deleted")
    try:
        delete_visit(session, visit_id=visit_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return Response(status_code=204)
