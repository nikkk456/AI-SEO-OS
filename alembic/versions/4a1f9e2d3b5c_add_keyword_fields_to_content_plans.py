"""add keyword fields to content_plans

Revision ID: 4a1f9e2d3b5c
Revises: 3001df18d829
Create Date: 2026-05-11

Adds keyword research columns to content_plans:
  - target_keyword  VARCHAR(512)
  - trend_score     INTEGER
  - related_keywords JSON
  - keyword_source  VARCHAR(32)
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSON


revision = "4a1f9e2d3b5c"
down_revision = "3001df18d829"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()

    # Check if columns already exist before adding (idempotent)
    inspector = sa.inspect(conn)
    existing_cols = {c["name"] for c in inspector.get_columns("content_plans")}

    if "target_keyword" not in existing_cols:
        op.add_column("content_plans", sa.Column("target_keyword", sa.String(512), nullable=True))

    if "trend_score" not in existing_cols:
        op.add_column("content_plans", sa.Column("trend_score", sa.Integer(), nullable=True))

    if "related_keywords" not in existing_cols:
        op.add_column("content_plans", sa.Column("related_keywords", JSON, nullable=True))

    if "keyword_source" not in existing_cols:
        op.add_column("content_plans", sa.Column("keyword_source", sa.String(32), nullable=True))


def downgrade() -> None:
    op.drop_column("content_plans", "keyword_source")
    op.drop_column("content_plans", "related_keywords")
    op.drop_column("content_plans", "trend_score")
    op.drop_column("content_plans", "target_keyword")
