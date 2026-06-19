"""add competitors column to business_understanding

Revision ID: d5e6f7a8b9c0
Revises: c4d5e6f7a8b9
Create Date: 2026-06-03

Adds a JSON column storing competitor websites detected during business analysis.
Schema: [{name, url, why_competitor}]
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "d5e6f7a8b9c0"
down_revision: Union[str, None] = "c4d5e6f7a8b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    cols = [c["name"] for c in insp.get_columns("business_understanding")]
    if "competitors" not in cols:
        op.add_column(
            "business_understanding",
            sa.Column("competitors", postgresql.JSON(astext_type=sa.Text()), nullable=True),
        )


def downgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    cols = [c["name"] for c in insp.get_columns("business_understanding")]
    if "competitors" in cols:
        op.drop_column("business_understanding", "competitors")
