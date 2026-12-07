"""Add profile badges, notification details, and room genres.

Revision ID: 0017_handoff_features
Revises: 0016_profile_public_default
Create Date: 2026-12-06

"""

import sqlalchemy as sa
from alembic import op


revision = "0017_handoff_features"
down_revision = "0016_profile_public_default"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "profiles",
        sa.Column(
            "is_verified",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
    )
    op.add_column("notifications", sa.Column("details", sa.JSON(), nullable=True))
    op.add_column("rooms", sa.Column("genre", sa.String(length=80), nullable=True))
    op.create_check_constraint(
        "ck_rooms_genre",
        "rooms",
        "genre IS NULL OR (length(genre) BETWEEN 1 AND 80 AND genre = btrim(genre))",
    )
    op.alter_column("profiles", "is_verified", server_default=None)


def downgrade() -> None:
    op.drop_constraint("ck_rooms_genre", "rooms", type_="check")
    op.drop_column("rooms", "genre")
    op.drop_column("notifications", "details")
    op.drop_column("profiles", "is_verified")
