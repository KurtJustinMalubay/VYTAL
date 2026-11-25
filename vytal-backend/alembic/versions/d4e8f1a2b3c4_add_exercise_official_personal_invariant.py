"""add exercise official personal invariant

Revision ID: d4e8f1a2b3c4
Revises: c9f4a2b1d3e5
Create Date: 2026-11-21 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "d4e8f1a2b3c4"
down_revision: Union[str, Sequence[str], None] = "c9f4a2b1d3e5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


CONSTRAINT_NAME = "ck_exercise_official_personal_invariant"


def _check_sql(dialect_name: str) -> str:
    if dialect_name == "postgresql":
        return "((is_verified IS TRUE AND user_id IS NULL) OR (is_verified IS FALSE AND user_id IS NOT NULL))"
    # sqlite/other fallback (booleans stored as 0/1)
    return "((is_verified = 1 AND user_id IS NULL) OR (is_verified = 0 AND user_id IS NOT NULL))"


def upgrade() -> None:
    bind = op.get_bind()
    dialect_name = bind.dialect.name

    # Backfill to satisfy invariant (v3 B5):
    # - official/shared rows must have is_verified=true and user_id NULL
    # - personal rows must have is_verified=false and user_id NOT NULL
    # For any legacy ambiguous/unowned non-verified rows, coerce to official (is_verified=true, user_id NULL).
    if dialect_name == "postgresql":
        op.execute(sa.text("UPDATE exercises SET user_id = NULL WHERE is_verified IS TRUE"))
        op.execute(
            sa.text(
                "UPDATE exercises SET is_verified = TRUE, user_id = NULL "
                "WHERE is_verified IS FALSE AND user_id IS NULL"
            )
        )
    else:
        op.execute(sa.text("UPDATE exercises SET user_id = NULL WHERE is_verified = 1"))
        op.execute(
            sa.text(
                "UPDATE exercises SET is_verified = 1, user_id = NULL "
                "WHERE is_verified = 0 AND user_id IS NULL"
            )
        )

    check_sql = _check_sql(dialect_name)
    with op.batch_alter_table("exercises") as batch_op:
        batch_op.create_check_constraint(CONSTRAINT_NAME, sa.text(check_sql))


def downgrade() -> None:
    with op.batch_alter_table("exercises") as batch_op:
        batch_op.drop_constraint(CONSTRAINT_NAME, type_="check")
