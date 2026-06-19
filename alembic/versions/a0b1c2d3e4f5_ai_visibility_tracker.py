"""ai_visibility_tracker

Revision ID: a0b1c2d3e4f5
Revises: 9f3a7c1b2d40
Create Date: 2026-06-12

AI Visibility tracker — measured AI-engine citations (Perplexity / OpenAI web
search / Tavily retrieval layer), replacing the LLM-guessed "AI cites you"
signal with ground truth.
  - ai_visibility_queries — stable per-website query panel
  - ai_visibility_runs    — one row per run with dashboard aggregates
  - ai_visibility_results — one row per (query × engine) answer
Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "a0b1c2d3e4f5"
down_revision: Union[str, None] = "9f3a7c1b2d40"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _tables(conn) -> set[str]:
    return set(inspect(conn).get_table_names())


def upgrade() -> None:
    conn = op.get_bind()
    existing = _tables(conn)

    if "ai_visibility_queries" not in existing:
        op.create_table(
            "ai_visibility_queries",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("website_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("query_text", sa.Text(), nullable=False),
            sa.Column("category", sa.String(length=24), nullable=False, server_default="informational"),
            sa.Column("source", sa.String(length=24), nullable=False, server_default="llm"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )

    if "ai_visibility_runs" not in existing:
        op.create_table(
            "ai_visibility_runs",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("website_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("status", sa.String(length=16), nullable=False, server_default="running"),
            sa.Column("engines", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("queries_total", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("queries_cited", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("share_of_voice", sa.Float(), nullable=True),
            sa.Column("brand_recognized", sa.Boolean(), nullable=True),
            sa.Column("competitor_leaderboard", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("engine_breakdown", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("category_breakdown", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("recommendations", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("error", sa.Text(), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), index=True),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        )

    if "ai_visibility_results" not in existing:
        op.create_table(
            "ai_visibility_results",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("run_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("ai_visibility_runs.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("website_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("query_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("ai_visibility_queries.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("engine", sa.String(length=24), nullable=False),
            sa.Column("answer_text", sa.Text(), nullable=True),
            sa.Column("our_domain_cited", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("cite_position", sa.Integer(), nullable=True),
            sa.Column("brand_mentioned", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("citations", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("error", sa.String(length=512), nullable=True),
            sa.Column("checked_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )


def downgrade() -> None:
    conn = op.get_bind()
    existing = _tables(conn)
    for table in ("ai_visibility_results", "ai_visibility_runs", "ai_visibility_queries"):
        if table in existing:
            op.drop_table(table)
