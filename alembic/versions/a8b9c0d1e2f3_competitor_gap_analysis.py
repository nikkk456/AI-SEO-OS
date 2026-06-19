"""competitor gap analysis + per-website location

Revision ID: a8b9c0d1e2f3
Revises: f7a8b9c0d1e2
Create Date: 2026-06-04

Adds:
  - websites.location_code / websites.language_code (per-website target market
    for DataForSEO volume + ranking data).
  - competitor_gap_analysis table (one row per website) storing the DataForSEO
    Domain Intersection result: keywords the #1 competitor ranks for that the
    client doesn't, scored and capped for the client dashboard.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "a8b9c0d1e2f3"
down_revision: Union[str, None] = "f7a8b9c0d1e2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)

    # --- websites: per-website target market ---------------------------------
    web_cols = [c["name"] for c in insp.get_columns("websites")]
    if "location_code" not in web_cols:
        op.add_column(
            "websites",
            sa.Column("location_code", sa.Integer(), nullable=False, server_default="2356"),
        )
    if "language_code" not in web_cols:
        op.add_column(
            "websites",
            sa.Column("language_code", sa.String(length=8), nullable=False, server_default="en"),
        )

    # --- competitor_gap_analysis table ---------------------------------------
    if not insp.has_table("competitor_gap_analysis"):
        op.create_table(
            "competitor_gap_analysis",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                "website_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("websites.id", ondelete="CASCADE"),
                nullable=False,
                unique=True,
            ),
            sa.Column("competitor_domain", sa.Text(), nullable=True),
            sa.Column("competitor_name", sa.Text(), nullable=True),
            sa.Column("gaps", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("total_gaps_found", sa.Integer(), nullable=False, server_default="0"),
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
    insp = sa.inspect(conn)

    if insp.has_table("competitor_gap_analysis"):
        op.drop_table("competitor_gap_analysis")

    web_cols = [c["name"] for c in insp.get_columns("websites")]
    if "language_code" in web_cols:
        op.drop_column("websites", "language_code")
    if "location_code" in web_cols:
        op.drop_column("websites", "location_code")
