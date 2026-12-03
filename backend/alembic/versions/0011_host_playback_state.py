"""Add host-authoritative playback coordination state.

Revision ID: 0011_host_playback_state
Revises: 0010_music_track_vote
Create Date: 2026-12-01

"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision = "0011_host_playback_state"
down_revision = "0010_music_track_vote"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "rooms",
        sa.Column(
            "playback_status",
            sa.String(length=16),
            server_default=sa.text("'idle'"),
            nullable=False,
        ),
    )
    op.add_column(
        "rooms",
        sa.Column(
            "playback_position_ms",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
    )
    op.add_column(
        "rooms",
        sa.Column(
            "playback_updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.add_column(
        "rooms",
        sa.Column("playback_transition_id", postgresql.UUID(as_uuid=True)),
    )
    op.add_column(
        "rooms", sa.Column("playback_error_code", sa.String(length=80))
    )
    op.create_check_constraint(
        "ck_rooms_playback_status",
        "rooms",
        "playback_status IN ('idle', 'starting', 'playing', 'paused', 'error', 'ended')",
    )
    op.create_check_constraint(
        "ck_rooms_playback_position",
        "rooms",
        "playback_position_ms >= 0",
    )
    op.create_table(
        "room_playback_operations",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("operation_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("actor_account_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("request_fingerprint", sa.String(length=64), nullable=False),
        sa.Column("result_revision", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["room_id"], ["rooms.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["actor_account_id"], ["accounts.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "room_id",
            "operation_id",
            name="uq_room_playback_operations_operation",
        ),
    )
    op.create_index(
        "ix_room_playback_operations_created_at",
        "room_playback_operations",
        ["created_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_room_playback_operations_created_at",
        table_name="room_playback_operations",
    )
    op.drop_table("room_playback_operations")
    op.drop_constraint("ck_rooms_playback_position", "rooms", type_="check")
    op.drop_constraint("ck_rooms_playback_status", "rooms", type_="check")
    op.drop_column("rooms", "playback_error_code")
    op.drop_column("rooms", "playback_transition_id")
    op.drop_column("rooms", "playback_updated_at")
    op.drop_column("rooms", "playback_position_ms")
    op.drop_column("rooms", "playback_status")
