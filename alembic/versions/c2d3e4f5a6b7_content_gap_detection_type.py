"""content_gap_detection_type

Revision ID: c2d3e4f5a6b7
Revises: b1c2d3e4f5a6
Create Date: 2026-06-05

Phase 3: `gap_type` on content_gaps now carries validation status
(coverage_hypothesis | validated_gap). Add a nullable `detection_type` column to
preserve how the gap was detected (subtopic | funnel | faq). Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision: str = "c2d3e4f5a6b7"
down_revision: Union[str, None] = "b1c2d3e4f5a6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    if "detection_type" not in _columns(conn, "content_gaps"):
        op.add_column(
            "content_gaps",
            sa.Column("detection_type", sa.String(32), nullable=True),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if "detection_type" in _columns(conn, "content_gaps"):
        op.drop_column("content_gaps", "detection_type")
