"""phase3 — Strategic Content Gaps (Module 8)

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-05-28

Phase 3 Module 8 of the AEO/GEO v2 upgrade — Content Gaps split.

Creates `strategic_content_gaps` table:
  - One row per website
  - ai_citation_gaps   : JSON list (LLM-generated)
  - click_worthy_gaps  : JSON list
  - quick_win_gaps     : JSON list (page-level fixes)
  - summary            : sentence narrative

Additive — does NOT touch the existing `content_gaps` table (rule-based gaps).

Idempotent: table creation guarded by inspector check.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "f6a7b8c9d0e1"
down_revision: Union[str, None] = "e5f6a7b8c9d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def upgrade() -> None:
    conn = op.get_bind()
    if _exists(conn, "strategic_content_gaps"):
        return

    op.create_table(
        "strategic_content_gaps",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "website_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("websites.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("ai_citation_gaps", postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("click_worthy_gaps", postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("quick_win_gaps", postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column(
            "computed_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )


def downgrade() -> None:
    conn = op.get_bind()
    if _exists(conn, "strategic_content_gaps"):
        op.drop_table("strategic_content_gaps")
