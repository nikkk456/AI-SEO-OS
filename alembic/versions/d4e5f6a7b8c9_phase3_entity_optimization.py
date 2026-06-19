"""phase3 — Entity Optimization Plan (Module 3)

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-05-28

Phase 3 Module 3 of the AEO/GEO v2 upgrade — Entity Module.

Creates `entity_optimization_plans` table:
  - One row per website
  - entity_gaps        : JSON  — missing + weakly-defined entities
  - brand_plan         : JSON  — prioritised brand entity strengthening actions
  - homepage_org_schema: JSON  — rule-based Organization JSON-LD

Idempotent: table creation guarded by inspector check.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "d4e5f6a7b8c9"
down_revision: Union[str, None] = "c3d4e5f6a7b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def upgrade() -> None:
    conn = op.get_bind()
    if _exists(conn, "entity_optimization_plans"):
        return

    op.create_table(
        "entity_optimization_plans",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "website_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("websites.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("entity_gaps", postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("brand_plan", postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("homepage_org_schema", postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "computed_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )


def downgrade() -> None:
    conn = op.get_bind()
    if _exists(conn, "entity_optimization_plans"):
        op.drop_table("entity_optimization_plans")
