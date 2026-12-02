"""Persist demonstration subscription offers and account state.

Revision ID: 0013_demo_subscriptions
Revises: 0012_client_action_logs
Create Date: 2026-12-02

"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision = "0013_demo_subscriptions"
down_revision = "0012_client_action_logs"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "subscription_plans",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=48), nullable=False),
        sa.Column("description", sa.String(length=240), nullable=False),
        sa.Column(
            "billing_mode",
            sa.String(length=24),
            server_default=sa.text("'demonstration'"),
            nullable=False,
        ),
        sa.Column("capabilities", sa.JSON(), nullable=False),
        sa.Column(
            "limits",
            sa.JSON(),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
        sa.Column("demo_duration_days", sa.Integer(), nullable=True),
        sa.Column(
            "available",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "billing_mode = 'demonstration'",
            name="ck_subscription_plans_billing_mode",
        ),
        sa.CheckConstraint(
            "demo_duration_days IS NULL OR demo_duration_days > 0",
            name="ck_subscription_plans_demo_duration",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.bulk_insert(
        sa.table(
            "subscription_plans",
            sa.column("id", sa.String()),
            sa.column("name", sa.String()),
            sa.column("description", sa.String()),
            sa.column("billing_mode", sa.String()),
            sa.column("capabilities", sa.JSON()),
            sa.column("limits", sa.JSON()),
            sa.column("demo_duration_days", sa.Integer()),
            sa.column("available", sa.Boolean()),
        ),
        [
            {
                "id": "free",
                "name": "Free",
                "description": "Core Cuevo functionality with no payment required.",
                "billing_mode": "demonstration",
                "capabilities": {"playlist_invited_edit": False},
                "limits": {},
                "demo_duration_days": None,
                "available": True,
            },
            {
                "id": "plus",
                "name": "Plus (Demo)",
                "description": (
                    "Demonstrates optional invited-only playlist editing; "
                    "not a paid activation."
                ),
                "billing_mode": "demonstration",
                "capabilities": {"playlist_invited_edit": True},
                "limits": {},
                "demo_duration_days": 30,
                "available": True,
            },
        ],
    )
    op.add_column(
        "accounts",
        sa.Column(
            "subscription_plan_id",
            sa.String(length=32),
            server_default=sa.text("'free'"),
            nullable=False,
        ),
    )
    op.add_column(
        "accounts",
        sa.Column(
            "subscription_effective_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.add_column(
        "accounts",
        sa.Column("subscription_expires_at", sa.DateTime(timezone=True)),
    )
    op.create_check_constraint(
        "ck_accounts_subscription_expiry",
        "accounts",
        "subscription_expires_at IS NULL OR "
        "subscription_expires_at > subscription_effective_at",
    )
    op.create_table(
        "plan_change_operations",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("account_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("operation_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("request_fingerprint", sa.String(length=64), nullable=False),
        sa.Column("result_plan_id", sa.String(length=32), nullable=False),
        sa.Column(
            "result_effective_at", sa.DateTime(timezone=True), nullable=False
        ),
        sa.Column("result_expires_at", sa.DateTime(timezone=True)),
        sa.Column("result_changed", sa.Boolean(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["account_id"], ["accounts.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "account_id",
            "operation_id",
            name="uq_plan_change_operations_account_operation",
        ),
        sa.CheckConstraint(
            "result_expires_at IS NULL OR "
            "result_expires_at > result_effective_at",
            name="ck_plan_change_operations_expiry",
        ),
    )
    op.create_index(
        "ix_plan_change_operations_account_id",
        "plan_change_operations",
        ["account_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_plan_change_operations_account_id",
        table_name="plan_change_operations",
    )
    op.drop_table("plan_change_operations")
    op.drop_constraint(
        "ck_accounts_subscription_expiry", "accounts", type_="check"
    )
    op.drop_column("accounts", "subscription_expires_at")
    op.drop_column("accounts", "subscription_effective_at")
    op.drop_column("accounts", "subscription_plan_id")
    op.drop_table("subscription_plans")
