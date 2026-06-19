"""phase3 — Business Analysis AEO/GEO upgrade

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-05-28

Phase 3 of the AEO/GEO v2 upgrade — Module 2 (Business Analysis).

Adds 5 new columns to `business_understanding`:
  - entity_type                 — Schema.org type for the business
  - ai_search_query_types       — query patterns that trigger AI Overviews (JSON array)
  - citation_content_types      — content formats AI cites for this industry (JSON array)
  - brand_entity_strength       — weak | medium | strong
  - brand_entity_strength_reason — one sentence rationale
  - ai_protected_query_types    — query patterns AI cannot fully answer (JSON array)

These fields feed prompts in downstream modules (Entity, Topical Authority,
Content Gaps, Strategy, Zero-Click). They are produced by a single gpt-5.4-mini
call inside BusinessAnalyzer.

Idempotent: column adds are guarded by an inspector check.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "c3d4e5f6a7b8"
down_revision: Union[str, None] = "b2c3d4e5f6a7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_BU_COLUMNS: list[tuple[str, sa.types.TypeEngine]] = [
    ("entity_type", sa.Text()),
    ("ai_search_query_types", postgresql.JSON(astext_type=sa.Text())),
    ("citation_content_types", postgresql.JSON(astext_type=sa.Text())),
    ("brand_entity_strength", sa.Text()),
    ("brand_entity_strength_reason", sa.Text()),
    ("ai_protected_query_types", postgresql.JSON(astext_type=sa.Text())),
]


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def _existing_columns(conn, table: str) -> set[str]:
    insp = sa.inspect(conn)
    return {c["name"] for c in insp.get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()

    if _exists(conn, "business_understanding"):
        present = _existing_columns(conn, "business_understanding")
        for name, coltype in _BU_COLUMNS:
            if name not in present:
                op.add_column("business_understanding", sa.Column(name, coltype, nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    if _exists(conn, "business_understanding"):
        present = _existing_columns(conn, "business_understanding")
        for name, _ in reversed(_BU_COLUMNS):
            if name in present:
                op.drop_column("business_understanding", name)
