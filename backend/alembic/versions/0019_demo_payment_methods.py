"""Store safe summaries of demo payment methods.

Revision ID: 0019_demo_payment_methods
Revises: 0018_account_realtime
"""

from alembic import op
import sqlalchemy as sa


revision = "0019_demo_payment_methods"
down_revision = "0018_account_realtime"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "demo_payment_methods",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("last_four", sa.String(length=4), nullable=False),
        sa.Column("is_default", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("length(last_four) = 4", name="ck_demo_payment_methods_last_four"),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "uq_demo_payment_methods_default_per_account",
        "demo_payment_methods",
        ["account_id"],
        unique=True,
        postgresql_where=sa.text("is_default"),
    )
    op.create_index(
        "ix_demo_payment_methods_account_created",
        "demo_payment_methods",
        ["account_id", "created_at"],
    )
    op.execute(
        "UPDATE subscription_plans SET description = "
        "'30-day Plus demo; a saved demo payment method is required. "
        "The first month is free; 99 DH/month afterward is informational. "
        "No charge or automatic renewal follows.' WHERE id = 'plus'"
    )


def downgrade() -> None:
    op.execute(
        "UPDATE subscription_plans SET description = "
        "'Demonstrates the optional invited-only playlist editing policy; "
        "this is not a paid activation.' WHERE id = 'plus'"
    )
    op.drop_index(
        "ix_demo_payment_methods_account_created", table_name="demo_payment_methods"
    )
    op.drop_index(
        "uq_demo_payment_methods_default_per_account", table_name="demo_payment_methods"
    )
    op.drop_table("demo_payment_methods")
