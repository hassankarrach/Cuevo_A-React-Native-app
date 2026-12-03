"""Persist validated, authenticated client-action records.

Revision ID: 0012_client_action_logs
Revises: 0011_host_playback_state
Create Date: 2026-12-01

"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision = "0012_client_action_logs"
down_revision = "0011_host_playback_state"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "client_action_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("actor_account_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("request_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("action_name", sa.String(length=64), nullable=False),
        sa.Column("client_platform", sa.String(length=16), nullable=False),
        sa.Column("client_device", sa.String(length=64), nullable=False),
        sa.Column("client_app_version", sa.String(length=48), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_account_id"], ["accounts.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("request_id", name="uq_client_action_logs_request_id"),
    )
    op.create_index(
        "ix_client_action_logs_actor_created",
        "client_action_logs",
        ["actor_account_id", "created_at"],
    )
    op.create_index(
        "ix_client_action_logs_action_created",
        "client_action_logs",
        ["action_name", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_client_action_logs_action_created", table_name="client_action_logs")
    op.drop_index("ix_client_action_logs_actor_created", table_name="client_action_logs")
    op.drop_table("client_action_logs")
