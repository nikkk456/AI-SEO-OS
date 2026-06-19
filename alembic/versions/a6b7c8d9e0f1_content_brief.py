"""content_brief

Revision ID: a6b7c8d9e0f1
Revises: f5a6b7c8d9e0
Create Date: 2026-06-05

Component 7: store the generated content brief (top-5 gaps only) on the topic.
Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision: str = "a6b7c8d9e0f1"
down_revision: Union[str, None] = "f5a6b7c8d9e0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    if "content_brief" not in _columns(conn, "topics"):
        op.add_column("topics", sa.Column("content_brief", sa.JSON(), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    if "content_brief" in _columns(conn, "topics"):
        op.drop_column("topics", "content_brief")
