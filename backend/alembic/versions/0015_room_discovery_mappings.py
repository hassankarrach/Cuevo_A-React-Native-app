"""Persist revocable opaque room discovery identifiers.

Revision ID: 0015_room_discovery_mappings
Revises: 0014_playlist_operation_responses
Create Date: 2026-12-02

"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision = "0015_room_discovery_mappings"
down_revision = "0014_playlist_operation_responses"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "room_discovery_mappings",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("identifier", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["room_id"], ["rooms.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("room_id", name="uq_room_discovery_mappings_room"),
        sa.UniqueConstraint(
            "identifier", name="uq_room_discovery_mappings_identifier"
        ),
    )
    op.create_index(
        "ix_room_discovery_mappings_active",
        "room_discovery_mappings",
        ["identifier", "revoked_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_room_discovery_mappings_active",
        table_name="room_discovery_mappings",
    )
    op.drop_table("room_discovery_mappings")
