"""The note to self for a pet's next groom.

The rule is one line: a pet's note is whatever its LAST groom left behind. Save
a newer groom without a note and there is nothing to show; no "done" flag that
someone has to remember to set. Cancelled visits and no-shows don't count: the
dog wasn't groomed, so the note still stands. A visit backfilled with an older
date doesn't either.
"""

from __future__ import annotations

from sqlalchemy import Subquery, func, select

from muttmetrics.models import Visit
from muttmetrics.services.visit_eligibility import visit_counts_clause


def last_groom_sq() -> Subquery:
    """One row per pet: its last groom and the note on it (NULL when none)."""
    newest_first = func.row_number().over(
        partition_by=Visit.pet_id, order_by=(Visit.visit_date.desc(), Visit.visit_id.desc())
    )
    ranked = (
        select(
            Visit.pet_id,
            Visit.visit_id,
            Visit.visit_date,
            Visit.next_time_note,
            newest_first.label("nth"),
        )
        .where(visit_counts_clause())
        .subquery()
    )
    return select(ranked).where(ranked.c.nth == 1).subquery()
