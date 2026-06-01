"""phase3 — Content Plan AEO/GEO upgrade (Module 12)

Revision ID: b8c9d0e1f2a3
Revises: a7b8c9d0e1f2
Create Date: 2026-05-28

Phase 3 Module 12 of the AEO/GEO v2 upgrade — Content Plan per-piece AEO fields.

Adds 7 new columns to `content_plans`:
  - aeo_content_format                   — comparison | research | how_to | case_study | opinion | local | etc.
  - zero_click_risk                      — high | medium | low
  - schema_to_implement                  — JSON list (e.g. ["Article", "FAQPage"])
  - answer_first_opening_suggestion      — exact first-paragraph text
  - faq_questions_to_include             — JSON list of {question, answer}
  - author_signal_needed                 — bool
  - author_signal_reason                 — text
  - estimated_citability_score_target    — integer 0-100

All nullable for back-compat with existing plan rows.

Idempotent: column adds are guarded by an inspector check.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "b8c9d0e1f2a3"
down_revision: Union[str, None] = "a7b8c9d0e1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_NEW_COLUMNS: list[tuple[str, sa.types.TypeEngine]] = [
    ("aeo_content_format", sa.String(length=32)),
    ("zero_click_risk", sa.String(length=8)),
    ("schema_to_implement", postgresql.JSON(astext_type=sa.Text())),
    ("answer_first_opening_suggestion", sa.Text()),
    ("faq_questions_to_include", postgresql.JSON(astext_type=sa.Text())),
    ("author_signal_needed", sa.Boolean()),
    ("author_signal_reason", sa.Text()),
    ("estimated_citability_score_target", sa.Integer()),
]


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def _existing_columns(conn, table: str) -> set[str]:
    insp = sa.inspect(conn)
    return {c["name"] for c in insp.get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    if not _exists(conn, "content_plans"):
        return
    present = _existing_columns(conn, "content_plans")
    for name, coltype in _NEW_COLUMNS:
        if name not in present:
            op.add_column("content_plans", sa.Column(name, coltype, nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    if not _exists(conn, "content_plans"):
        return
    present = _existing_columns(conn, "content_plans")
    for name, _ in reversed(_NEW_COLUMNS):
        if name in present:
            op.drop_column("content_plans", name)
