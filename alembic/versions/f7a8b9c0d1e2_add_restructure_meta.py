"""add restructure_meta to page_restructures

Revision ID: f7a8b9c0d1e2
Revises: e6f7a8b9c0d1
Create Date: 2026-06-04

Stores page_type, primary_intent, skipped_fixes, and estimated_citability_impact
from the updated page restructure LLM response.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "f7a8b9c0d1e2"
down_revision: Union[str, None] = "e6f7a8b9c0d1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    cols = [c["name"] for c in insp.get_columns("page_restructures")]
    if "restructure_meta" not in cols:
        op.add_column(
            "page_restructures",
            sa.Column(
                "restructure_meta",
                postgresql.JSON(astext_type=sa.Text()),
                nullable=True,
            ),
        )


def downgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    cols = [c["name"] for c in insp.get_columns("page_restructures")]
    if "restructure_meta" in cols:
        op.drop_column("page_restructures", "restructure_meta")
