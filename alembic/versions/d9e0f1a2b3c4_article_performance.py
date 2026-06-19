"""article_performance

Revision ID: d9e0f1a2b3c4
Revises: c8d9e0f1a2b3
Create Date: 2026-06-07

Phase 6 — post-publish intelligence.
  - article_drafts: published_url, published_at, needs_refresh, refresh_reasons
  - article_performance: per-article GSC snapshots at 30/60/90 days
Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "d9e0f1a2b3c4"
down_revision: Union[str, None] = "c8d9e0f1a2b3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def _tables(conn) -> set[str]:
    return set(inspect(conn).get_table_names())


def upgrade() -> None:
    conn = op.get_bind()
    cols = _columns(conn, "article_drafts")
    if "published_url" not in cols:
        op.add_column("article_drafts", sa.Column("published_url", sa.String(length=2048), nullable=True))
    if "published_at" not in cols:
        op.add_column("article_drafts", sa.Column("published_at", sa.DateTime(timezone=True), nullable=True))
    if "needs_refresh" not in cols:
        op.add_column("article_drafts", sa.Column("needs_refresh", sa.Boolean(), nullable=False, server_default=sa.false()))
    if "refresh_reasons" not in cols:
        op.add_column("article_drafts", sa.Column("refresh_reasons", postgresql.JSON(astext_type=sa.Text()), nullable=True))

    if "article_performance" not in _tables(conn):
        op.create_table(
            "article_performance",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("article_draft_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("article_drafts.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("website_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("page_url", sa.String(length=2048), nullable=True),
            sa.Column("interval_days", sa.Integer(), nullable=False),
            sa.Column("impressions", sa.Integer(), nullable=True),
            sa.Column("clicks", sa.Integer(), nullable=True),
            sa.Column("ctr", sa.Float(), nullable=True),
            sa.Column("average_position", sa.Float(), nullable=True),
            sa.Column("captured_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.UniqueConstraint("article_draft_id", "interval_days", name="uq_article_perf_interval"),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if "article_performance" in _tables(conn):
        op.drop_table("article_performance")
    cols = _columns(conn, "article_drafts")
    for name in ("refresh_reasons", "needs_refresh", "published_at", "published_url"):
        if name in cols:
            op.drop_column("article_drafts", name)
