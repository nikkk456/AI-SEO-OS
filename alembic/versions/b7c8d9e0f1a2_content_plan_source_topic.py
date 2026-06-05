"""content_plan_source_topic

Revision ID: b7c8d9e0f1a2
Revises: a6b7c8d9e0f1
Create Date: 2026-06-05

Link a content_plan row back to the validated-gap topic it was created from.
Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "b7c8d9e0f1a2"
down_revision: Union[str, None] = "a6b7c8d9e0f1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    if "source_topic_id" not in _columns(conn, "content_plans"):
        op.add_column(
            "content_plans",
            sa.Column("source_topic_id", postgresql.UUID(as_uuid=True), nullable=True),
        )
        op.create_foreign_key(
            "fk_content_plans_source_topic",
            "content_plans", "topics",
            ["source_topic_id"], ["id"],
            ondelete="SET NULL",
        )
        op.create_index("ix_content_plans_source_topic_id", "content_plans", ["source_topic_id"])


def downgrade() -> None:
    conn = op.get_bind()
    if "source_topic_id" in _columns(conn, "content_plans"):
        op.drop_constraint("fk_content_plans_source_topic", "content_plans", type_="foreignkey")
        op.drop_index("ix_content_plans_source_topic_id", table_name="content_plans")
        op.drop_column("content_plans", "source_topic_id")
