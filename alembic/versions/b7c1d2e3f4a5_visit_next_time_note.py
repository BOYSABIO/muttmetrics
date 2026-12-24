"""visit.next_time_note: a note to self for this pet's next groom

Revision ID: b7c1d2e3f4a5
Revises: f2a3b4c5d6e7
Create Date: 2026-12-24

Written after a groom ("used the medicated conditioner", "sore spot behind the
left ear") and shown until that pet's next groom is saved. It belongs to the
groom it was written after, so old notes stay readable on their own visit and
nothing has to be ticked off. Empty column, no existing row changes.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b7c1d2e3f4a5"
down_revision: str | Sequence[str] | None = "f2a3b4c5d6e7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("visit", sa.Column("next_time_note", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("visit", "next_time_note")
