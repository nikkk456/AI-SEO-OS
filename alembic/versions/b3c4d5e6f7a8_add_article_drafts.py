"""add article_drafts table

Revision ID: b3c4d5e6f7a8
Revises: a2b3c4d5e6f7
Create Date: 2026-06-03

Stores AI-generated article drafts linked to content plan items.
One draft per content plan item (unique constraint on content_plan_id).
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "b3c4d5e6f7a8"
down_revision: Union[str, None] = "a2b3c4d5e6f7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    if insp.has_table("article_drafts"):
        return

    op.create_table(
        "article_drafts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "content_plan_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("content_plans.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column(
            "website_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("websites.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("status",                    sa.String(16),  nullable=False, server_default="generating"),
        sa.Column("error_message",             sa.Text(),      nullable=True),
        sa.Column("title_tag",                 sa.String(512), nullable=True),
        sa.Column("meta_description",          sa.String(512), nullable=True),
        sa.Column("slug",                      sa.String(256), nullable=True),
        sa.Column("estimated_word_count",      sa.Integer(),   nullable=True),
        sa.Column("estimated_citability_score",sa.Integer(),   nullable=True),
        sa.Column("article_content",           postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("schema_jsonld",             postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("model_used",                sa.String(64),  nullable=True),
        sa.Column("generated_at",              sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at",                sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_article_drafts_website_id", "article_drafts", ["website_id"])
    op.create_index("ix_article_drafts_content_plan_id", "article_drafts", ["content_plan_id"])


def downgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    if insp.has_table("article_drafts"):
        op.drop_table("article_drafts")
