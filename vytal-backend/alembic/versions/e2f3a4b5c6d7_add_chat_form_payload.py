"""add chat form payload

Revision ID: e2f3a4b5c6d7
Revises: c9f4a2b1d3e5
Create Date: 2026-11-21 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e2f3a4b5c6d7"
down_revision: Union[str, Sequence[str], None] = "d4e8f1a2b3c4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("chat_messages", sa.Column("form", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("chat_messages", "form")
