"""Default new profiles to public visibility.

Revision ID: 0016_profile_public_default
Revises: 0015_room_discovery_mappings
Create Date: 2026-12-05

"""

import sqlalchemy as sa
from alembic import op


revision = "0016_profile_public_default"
down_revision = "0015_room_discovery_mappings"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "profiles",
        "privacy",
        existing_type=sa.String(length=16),
        existing_nullable=False,
        server_default=sa.text("'public'"),
    )


def downgrade() -> None:
    op.alter_column(
        "profiles",
        "privacy",
        existing_type=sa.String(length=16),
        existing_nullable=False,
        server_default=sa.text("'private'"),
    )
