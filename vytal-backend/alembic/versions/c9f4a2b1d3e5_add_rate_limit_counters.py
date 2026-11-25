"""add rate limit counters

Revision ID: c9f4a2b1d3e5
Revises: b7e3c1a9d2f4
Create Date: 2026-11-21 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "c9f4a2b1d3e5"
down_revision: Union[str, Sequence[str], None] = "b7e3c1a9d2f4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "rate_limit_counters",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("bucket_key", sa.String(length=255), nullable=False),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("bucket_key", "window_start", name="uq_rate_limit_bucket_window"),
    )
    op.create_index(op.f("ix_rate_limit_counters_bucket_key"), "rate_limit_counters", ["bucket_key"], unique=False)
    op.create_index(op.f("ix_rate_limit_counters_window_start"), "rate_limit_counters", ["window_start"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_rate_limit_counters_window_start"), table_name="rate_limit_counters")
    op.drop_index(op.f("ix_rate_limit_counters_bucket_key"), table_name="rate_limit_counters")
    op.drop_table("rate_limit_counters")
