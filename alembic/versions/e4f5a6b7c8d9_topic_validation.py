"""topic_validation

Revision ID: e4f5a6b7c8d9
Revises: d3e4f5a6b7c8
Create Date: 2026-06-05

Phase 4: store the Validation Gate verdict on topics
(validation_status: validated_gap | enhancement | rejected) plus per-rule detail.
Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision: str = "e4f5a6b7c8d9"
down_revision: Union[str, None] = "d3e4f5a6b7c8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    existing = _columns(conn, "topics")
    if "validation_status" not in existing:
        op.add_column("topics", sa.Column("validation_status", sa.String(24), nullable=True))
        op.create_index("ix_topics_validation_status", "topics", ["validation_status"])
    if "validation_detail" not in existing:
        op.add_column("topics", sa.Column("validation_detail", sa.JSON(), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    existing = _columns(conn, "topics")
    op.execute("DROP INDEX IF EXISTS ix_topics_validation_status")
    if "validation_detail" in existing:
        op.drop_column("topics", "validation_detail")
    if "validation_status" in existing:
        op.drop_column("topics", "validation_status")
