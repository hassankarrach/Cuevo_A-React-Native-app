"""Persist original add/remove playlist operation responses.

Revision ID: 0014_playlist_operation_responses
Revises: 0013_demo_subscriptions
Create Date: 2026-12-02

"""

import sqlalchemy as sa
from alembic import op


revision = "0014_playlist_operation_responses"
down_revision = "0013_demo_subscriptions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # This descriptive revision exceeds Alembic's default version column width.
    op.alter_column(
        "alembic_version",
        "version_num",
        existing_type=sa.String(length=32),
        type_=sa.String(length=64),
    )
    op.add_column(
        "playlist_operations",
        sa.Column("result_response", sa.JSON(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("playlist_operations", "result_response")
