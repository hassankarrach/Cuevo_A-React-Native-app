"""Add room queue suggestions and votes.

Revision ID: 0010_music_track_vote
Revises: 0009_rooms
Create Date: 2026-12-01

"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision = "0010_music_track_vote"
down_revision = "0009_rooms"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "rooms",
        sa.Column(
            "queue_next_order",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
    )
    op.create_check_constraint(
        "ck_rooms_queue_next_order", "rooms", "queue_next_order >= 0"
    )
    op.create_table(
        "room_queue_entries",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("song_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("added_by_account_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("insertion_order", sa.Integer(), nullable=False),
        sa.Column(
            "status",
            sa.String(length=16),
            server_default=sa.text("'upcoming'"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('upcoming', 'current', 'played', 'removed')",
            name="ck_room_queue_entries_status",
        ),
        sa.CheckConstraint(
            "insertion_order >= 0", name="ck_room_queue_entries_order"
        ),
        sa.ForeignKeyConstraint(["room_id"], ["rooms.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["song_id"], ["songs.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["added_by_account_id"], ["accounts.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "room_id", "insertion_order", name="uq_room_queue_entries_order"
        ),
    )
    op.create_index(
        "uq_room_queue_entries_active_song",
        "room_queue_entries",
        ["room_id", "song_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('upcoming', 'current')"),
    )
    op.create_index(
        "uq_room_queue_entries_current",
        "room_queue_entries",
        ["room_id"],
        unique=True,
        postgresql_where=sa.text("status = 'current'"),
    )
    op.create_index(
        "ix_room_queue_entries_ranking",
        "room_queue_entries",
        ["room_id", "status", "insertion_order"],
    )
    op.create_table(
        "room_queue_votes",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("queue_entry_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("account_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("value", sa.Integer(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("value IN (-1, 0, 1)", name="ck_room_queue_votes_value"),
        sa.ForeignKeyConstraint(
            ["queue_entry_id"], ["room_queue_entries.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "queue_entry_id",
            "account_id",
            name="uq_room_queue_votes_entry_account",
        ),
    )
    op.create_index(
        "ix_room_queue_votes_entry_value",
        "room_queue_votes",
        ["queue_entry_id", "value"],
    )
    op.create_table(
        "room_queue_operations",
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
            "room_id", "operation_id", name="uq_room_queue_operations_operation"
        ),
    )
    op.create_index(
        "ix_room_queue_operations_created_at",
        "room_queue_operations",
        ["created_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_room_queue_operations_created_at", table_name="room_queue_operations"
    )
    op.drop_table("room_queue_operations")
    op.drop_index("ix_room_queue_votes_entry_value", table_name="room_queue_votes")
    op.drop_table("room_queue_votes")
    op.drop_index(
        "ix_room_queue_entries_ranking", table_name="room_queue_entries"
    )
    op.drop_index(
        "uq_room_queue_entries_current", table_name="room_queue_entries"
    )
    op.drop_index(
        "uq_room_queue_entries_active_song", table_name="room_queue_entries"
    )
    op.drop_table("room_queue_entries")
    op.drop_constraint("ck_rooms_queue_next_order", "rooms", type_="check")
    op.drop_column("rooms", "queue_next_order")
