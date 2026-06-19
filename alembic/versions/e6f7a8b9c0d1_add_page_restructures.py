"""add page_restructures table

Revision ID: e6f7a8b9c0d1
Revises: d5e6f7a8b9c0
Create Date: 2026-06-03

Stores AI-generated restructured versions of existing website pages,
annotated with which AEO fixes were applied to each section.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "e6f7a8b9c0d1"
down_revision: Union[str, None] = "d5e6f7a8b9c0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    if insp.has_table("page_restructures"):
        return

    op.create_table(
        "page_restructures",
        sa.Column("id",                           postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("page_id",                      postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("pages.id", ondelete="CASCADE"), nullable=False),
        sa.Column("website_id",                   postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("websites.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status",                       sa.String(16), nullable=False, server_default="generating"),
        sa.Column("error_message",                sa.Text(), nullable=True),
        sa.Column("restructured_sections",        postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("schema_jsonld",                postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("estimated_citability_score",   sa.Integer(), nullable=True),
        sa.Column("estimated_word_count",         sa.Integer(), nullable=True),
        sa.Column("fixes_applied",                postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("page_title",                   sa.String(512), nullable=True),
        sa.Column("page_url",                     sa.String(2048), nullable=True),
        sa.Column("model_used",                   sa.String(64), nullable=True),
        sa.Column("generated_at",                 sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at",                   sa.DateTime(timezone=True),
                  server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_page_restructures_page",    "page_restructures", ["page_id"],    unique=True)
    op.create_index("ix_page_restructures_website", "page_restructures", ["website_id"], unique=False)


def downgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    if insp.has_table("page_restructures"):
        op.drop_table("page_restructures")
