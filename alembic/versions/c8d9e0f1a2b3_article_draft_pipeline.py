"""article_draft_pipeline

Revision ID: c8d9e0f1a2b3
Revises: b7c8d9e0f1a2
Create Date: 2026-06-07

Add the business-asset article-pipeline columns to article_drafts:
  - outline               (Phase 3 Call 1 — the audited outline)
  - research_context      (Phase 2 — the assembled evidence the LLM wrote from)
  - audit_report          (Phase 4 — deterministic post-generation audits)
  - publish_score         (Phase 5 — composite publish gate)
  - publish_recommendation(Phase 5 — publish | review | regenerate)
All nullable. Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "c8d9e0f1a2b3"
down_revision: Union[str, None] = "b7c8d9e0f1a2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    cols = _columns(conn, "article_drafts")
    if "outline" not in cols:
        op.add_column("article_drafts", sa.Column("outline", postgresql.JSON(astext_type=sa.Text()), nullable=True))
    if "research_context" not in cols:
        op.add_column("article_drafts", sa.Column("research_context", postgresql.JSON(astext_type=sa.Text()), nullable=True))
    if "audit_report" not in cols:
        op.add_column("article_drafts", sa.Column("audit_report", postgresql.JSON(astext_type=sa.Text()), nullable=True))
    if "publish_score" not in cols:
        op.add_column("article_drafts", sa.Column("publish_score", postgresql.JSON(astext_type=sa.Text()), nullable=True))
    if "publish_recommendation" not in cols:
        op.add_column("article_drafts", sa.Column("publish_recommendation", sa.String(length=16), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    cols = _columns(conn, "article_drafts")
    for name in ("publish_recommendation", "publish_score", "audit_report", "research_context", "outline"):
        if name in cols:
            op.drop_column("article_drafts", name)
