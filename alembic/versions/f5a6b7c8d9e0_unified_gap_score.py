"""unified_gap_score

Revision ID: f5a6b7c8d9e0
Revises: e4f5a6b7c8d9
Create Date: 2026-06-05

Component 6: store the Unified Gap Scorer output on topics — business_fit,
unified_score, gap_rank, gap_tier (brief|reserve|dropped), and the component
breakdown. Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision: str = "f5a6b7c8d9e0"
down_revision: Union[str, None] = "e4f5a6b7c8d9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    existing = _columns(conn, "topics")
    cols = [
        ("business_fit", sa.Column("business_fit", sa.Float(), nullable=True)),
        ("unified_score", sa.Column("unified_score", sa.Float(), nullable=True)),
        ("gap_rank", sa.Column("gap_rank", sa.Integer(), nullable=True)),
        ("gap_tier", sa.Column("gap_tier", sa.String(16), nullable=True)),
        ("gap_score_detail", sa.Column("gap_score_detail", sa.JSON(), nullable=True)),
    ]
    for name, col in cols:
        if name not in existing:
            op.add_column("topics", col)
    op.execute("CREATE INDEX IF NOT EXISTS ix_topics_gap_rank ON topics (gap_rank)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_topics_gap_tier ON topics (gap_tier)")


def downgrade() -> None:
    conn = op.get_bind()
    existing = _columns(conn, "topics")
    op.execute("DROP INDEX IF EXISTS ix_topics_gap_rank")
    op.execute("DROP INDEX IF EXISTS ix_topics_gap_tier")
    for name in ["gap_score_detail", "gap_tier", "gap_rank", "unified_score", "business_fit"]:
        if name in existing:
            op.drop_column("topics", name)
