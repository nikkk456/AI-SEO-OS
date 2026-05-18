"""add dataforseo fields to content_plans

Revision ID: 7b2c3d4e5f6a
Revises: 4a1f9e2d3b5c
Create Date: 2026-05-12

Adds DataForSEO keyword columns to content_plans:
  - search_volume      INTEGER  (monthly searches from Google Ads data)
  - keyword_difficulty INTEGER  (0–100 competition difficulty)
  - cpc                FLOAT    (cost-per-click in USD)
"""

from alembic import op
import sqlalchemy as sa


revision = "7b2c3d4e5f6a"
down_revision = "4a1f9e2d3b5c"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_cols = {c["name"] for c in inspector.get_columns("content_plans")}

    if "search_volume" not in existing_cols:
        op.add_column("content_plans", sa.Column("search_volume", sa.Integer(), nullable=True))

    if "keyword_difficulty" not in existing_cols:
        op.add_column("content_plans", sa.Column("keyword_difficulty", sa.Integer(), nullable=True))

    if "cpc" not in existing_cols:
        op.add_column("content_plans", sa.Column("cpc", sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column("content_plans", "cpc")
    op.drop_column("content_plans", "keyword_difficulty")
    op.drop_column("content_plans", "search_volume")
