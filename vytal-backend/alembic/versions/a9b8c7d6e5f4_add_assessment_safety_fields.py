"""add assessment safety fields

Revision ID: a9b8c7d6e5f4
Revises: f3a4b5c6d7e8
Create Date: 2026-11-22 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a9b8c7d6e5f4"
down_revision: Union[str, Sequence[str], None] = "f3a4b5c6d7e8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("assessments", sa.Column("safety_has_red_flags", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("assessments", sa.Column("safety_acknowledged", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("assessments", sa.Column("safety_notes", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("assessments", "safety_notes")
    op.drop_column("assessments", "safety_acknowledged")
    op.drop_column("assessments", "safety_has_red_flags")
