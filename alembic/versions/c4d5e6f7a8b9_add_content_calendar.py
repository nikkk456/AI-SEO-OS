"""add content_calendar_items table

Revision ID: c4d5e6f7a8b9
Revises: b3c4d5e6f7a8
Create Date: 2026-06-03

4-week monthly content calendar driven by strategy recommendations.
Separate from the 12-week gap-driven content_plans table.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "c4d5e6f7a8b9"
down_revision: Union[str, None] = "b3c4d5e6f7a8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    if insp.has_table("content_calendar_items"):
        return

    op.create_table(
        "content_calendar_items",
        sa.Column("id",                       postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("website_id",               postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("websites.id", ondelete="CASCADE"), nullable=False),
        sa.Column("week_number",              sa.Integer(), nullable=False),
        sa.Column("week_start_date",          sa.Date(), nullable=True),
        sa.Column("month_year",               sa.String(7), nullable=True),
        sa.Column("source",                   sa.String(16), nullable=False, server_default="strategy"),
        sa.Column("source_priority",          sa.Integer(), nullable=False, server_default="1"),
        sa.Column("title",                    sa.String(512), nullable=False),
        sa.Column("content_type",             sa.String(32), nullable=True),
        sa.Column("content_format",           sa.String(32), nullable=True),
        sa.Column("funnel_stage",             sa.String(8), nullable=False, server_default="TOFU"),
        sa.Column("target_segment",           sa.String(256), nullable=True),
        sa.Column("target_keyword",           sa.String(512), nullable=True),
        sa.Column("search_volume",            sa.Integer(), nullable=True),
        sa.Column("keyword_difficulty",       sa.Integer(), nullable=True),
        sa.Column("long_tail_variants",       postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("zero_click_risk",          sa.String(8), nullable=True),
        sa.Column("schema_to_implement",      postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("citation_vs_clicks",       sa.String(32), nullable=True),
        sa.Column("content_mix_type",         sa.String(16), nullable=True),
        sa.Column("recommended_angle",        sa.Text(), nullable=True),
        sa.Column("featured_snippet_viable",  sa.Boolean(), nullable=True),
        sa.Column("featured_snippet_type",    sa.String(32), nullable=True),
        sa.Column("featured_snippet_approach",sa.Text(), nullable=True),
        sa.Column("urgency",                  sa.String(16), nullable=True),
        sa.Column("reason",                   sa.Text(), nullable=True),
        sa.Column("news_hook",                sa.Text(), nullable=True),
        sa.Column("event_hook",               sa.Text(), nullable=True),
        sa.Column("estimated_impact",         sa.Text(), nullable=True),
        sa.Column("article_draft_id",         postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("status",                   sa.String(16), nullable=False, server_default="planned"),
        sa.Column("created_at",               sa.DateTime(timezone=True),
                  server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_content_calendar_website", "content_calendar_items", ["website_id"])
    op.create_index("ix_content_calendar_week",    "content_calendar_items", ["website_id", "week_number"])


def downgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    if insp.has_table("content_calendar_items"):
        op.drop_table("content_calendar_items")
