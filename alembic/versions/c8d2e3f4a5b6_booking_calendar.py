"""booking + booking_pet: the groomer's calendar (ADR-005)

Revision ID: c8d2e3f4a5b6
Revises: b7c1d2e3f4a5
Create Date: 2026-12-24

Two new, empty tables. Nothing existing changes: a booking is a plan, and every
number in the app keeps reading ``visit``.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c8d2e3f4a5b6"
down_revision: str | Sequence[str] | None = "b7c1d2e3f4a5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "booking",
        sa.Column("booking_id", sa.Integer(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("away", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("place", sa.Text(), nullable=True),
        sa.Column("status", sa.String(), server_default="booked", nullable=False),
        sa.Column("status_changed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('booked', 'cancelled', 'no_show')", name="ck_booking_status"
        ),
        sa.CheckConstraint("away OR place IS NULL", name="ck_booking_place_only_away"),
        sa.ForeignKeyConstraint(["owner_id"], ["owner.owner_id"]),
        sa.PrimaryKeyConstraint("booking_id"),
    )
    op.create_index("ix_booking_day", "booking", ["day"])
    op.create_index("ix_booking_owner_id", "booking", ["owner_id"])
    op.create_table(
        "booking_pet",
        sa.Column("booking_pet_id", sa.Integer(), nullable=False),
        sa.Column("booking_id", sa.Integer(), nullable=False),
        sa.Column("pet_id", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("service_id", sa.Integer(), nullable=True),
        sa.Column("minutes", sa.Integer(), nullable=False),
        sa.Column("suggested_minutes", sa.Integer(), nullable=True),
        sa.Column("visit_id", sa.Integer(), nullable=True),
        sa.CheckConstraint("minutes > 0 AND minutes <= 720", name="ck_booking_pet_minutes"),
        sa.ForeignKeyConstraint(["booking_id"], ["booking.booking_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["pet_id"], ["pet.pet_id"]),
        sa.ForeignKeyConstraint(["service_id"], ["service.service_id"]),
        sa.ForeignKeyConstraint(["visit_id"], ["visit.visit_id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("booking_pet_id"),
        sa.UniqueConstraint("booking_id", "pet_id", name="uq_booking_pet_booking_id_pet_id"),
        sa.UniqueConstraint("visit_id", name="uq_booking_pet_visit_id"),
    )
    op.create_index("ix_booking_pet_pet_id", "booking_pet", ["pet_id"])


def downgrade() -> None:
    op.drop_table("booking_pet")
    op.drop_table("booking")
