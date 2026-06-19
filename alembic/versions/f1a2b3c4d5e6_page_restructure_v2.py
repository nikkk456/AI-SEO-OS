"""page_restructure_v2

Revision ID: f1a2b3c4d5e6
Revises: e0f1a2b3c4d5
Create Date: 2026-06-10

Restructure v2 (5-stage pipeline) data-model support on `pages`:
  - has_h1                     : deterministic audit fact (shared by crawl-time
                                 readiness pass and Stage 5 re-audit).
  - page_outline               : cached ordered section outline [{idx, heading,
                                 level, summary}], built lazily at restructure time.
  - page_outline_generated_at  : freshness stamp for the cached outline.

Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision: str = "f1a2b3c4d5e6"
down_revision: Union[str, None] = "e0f1a2b3c4d5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    cols = _columns(conn, "pages")

    if "has_h1" not in cols:
        op.add_column("pages", sa.Column("has_h1", sa.Boolean(), nullable=True))

    if "page_outline" not in cols:
        op.add_column("pages", sa.Column("page_outline", sa.JSON(), nullable=True))

    if "page_outline_generated_at" not in cols:
        op.add_column(
            "pages",
            sa.Column("page_outline_generated_at", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    conn = op.get_bind()
    cols = _columns(conn, "pages")

    if "page_outline_generated_at" in cols:
        op.drop_column("pages", "page_outline_generated_at")

    if "page_outline" in cols:
        op.drop_column("pages", "page_outline")

    if "has_h1" in cols:
        op.drop_column("pages", "has_h1")
