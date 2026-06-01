"""ai_readiness_v2 — Phase 2

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-05-28

Phase 2 of the AEO/GEO v2 upgrade. Adds the columns needed for:
  - Zero-Click Risk Map (spec 12.1) — per-page LLM classification
  - Per-page Citability Fix Plan (spec 5.2) — per-page LLM rewrite instructions

The improvement_plan column on eeat_scores already exists (added in Phase 1) and
is filled here by the new gpt-5.4-mini E-E-A-T planner, so no schema change is
needed for that.

Idempotent: column adds are guarded by an inspector check.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "b2c3d4e5f6a7"
down_revision: Union[str, None] = "a1b2c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# (column_name, sqlalchemy type) for the new pages columns
_PAGE_COLUMNS: list[tuple[str, sa.types.TypeEngine]] = [
    # Zero-Click Risk Map (spec 12.1) — Phase 2 LLM classification
    ("zero_click_risk", sa.String(length=8)),
    ("zero_click_query_type", sa.String(length=24)),
    ("zero_click_reasoning", sa.String(length=512)),
    # Per-page citability fix plan (spec 5.2) — Phase 2 LLM-generated
    ("citability_fix_plan", postgresql.JSON(astext_type=sa.Text())),
]


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def _existing_columns(conn, table: str) -> set[str]:
    insp = sa.inspect(conn)
    return {c["name"] for c in insp.get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()

    if _exists(conn, "pages"):
        present = _existing_columns(conn, "pages")
        for name, coltype in _PAGE_COLUMNS:
            if name not in present:
                op.add_column("pages", sa.Column(name, coltype, nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    if _exists(conn, "pages"):
        present = _existing_columns(conn, "pages")
        for name, _ in reversed(_PAGE_COLUMNS):
            if name in present:
                op.drop_column("pages", name)
