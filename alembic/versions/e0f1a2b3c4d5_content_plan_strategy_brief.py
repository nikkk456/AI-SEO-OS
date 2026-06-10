"""content_plan_strategy_brief

Revision ID: e0f1a2b3c4d5
Revises: d9e0f1a2b3c4
Create Date: 2026-06-09

Give content_plans a home for a strategy-originated Phase-0 content_brief, plus a
link back to the Content Schedule item it was generated from. Mirrors the existing
source_topic_id pattern. Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "e0f1a2b3c4d5"
down_revision: Union[str, None] = "d9e0f1a2b3c4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    cols = _columns(conn, "content_plans")

    if "content_brief" not in cols:
        op.add_column("content_plans", sa.Column("content_brief", sa.JSON(), nullable=True))

    if "source_calendar_item_id" not in cols:
        op.add_column(
            "content_plans",
            sa.Column("source_calendar_item_id", postgresql.UUID(as_uuid=True), nullable=True),
        )
        op.create_foreign_key(
            "fk_content_plans_source_calendar_item",
            "content_plans", "content_calendar_items",
            ["source_calendar_item_id"], ["id"],
            ondelete="SET NULL",
        )
        op.create_index(
            "ix_content_plans_source_calendar_item_id",
            "content_plans", ["source_calendar_item_id"],
        )


def downgrade() -> None:
    conn = op.get_bind()
    cols = _columns(conn, "content_plans")

    if "source_calendar_item_id" in cols:
        op.drop_constraint("fk_content_plans_source_calendar_item", "content_plans", type_="foreignkey")
        op.drop_index("ix_content_plans_source_calendar_item_id", table_name="content_plans")
        op.drop_column("content_plans", "source_calendar_item_id")

    if "content_brief" in cols:
        op.drop_column("content_plans", "content_brief")
