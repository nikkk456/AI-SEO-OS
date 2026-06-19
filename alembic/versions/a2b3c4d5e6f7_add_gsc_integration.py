"""add GSC integration — website columns + gsc_keyword_snapshots table

Revision ID: a2b3c4d5e6f7
Revises: f6a7b8c9d0e1
Create Date: 2026-06-03

Adds Google Search Console integration:
  - 4 columns to `websites`: gsc_refresh_token, gsc_property_url,
    gsc_connected_at, gsc_last_synced_at
  - New table `gsc_keyword_snapshots`: cached GSC search analytics per
    (website, page_url, keyword). Used by the GSC insights processor.

Idempotent — guarded by inspector checks.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "a2b3c4d5e6f7"
down_revision: Union[str, None] = "d0e1f2a3b4c5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _col_exists(conn, table: str, column: str) -> bool:
    insp = sa.inspect(conn)
    return any(c["name"] == column for c in insp.get_columns(table))


def _table_exists(conn, table: str) -> bool:
    insp = sa.inspect(conn)
    return insp.has_table(table)


def upgrade() -> None:
    conn = op.get_bind()

    # --- websites columns ---------------------------------------------------
    for col_name, col_def in [
        ("gsc_refresh_token", sa.Column("gsc_refresh_token", sa.String(2048), nullable=True)),
        ("gsc_property_url",  sa.Column("gsc_property_url",  sa.String(512),  nullable=True)),
        ("gsc_connected_at",  sa.Column("gsc_connected_at",  sa.DateTime(timezone=True), nullable=True)),
        ("gsc_last_synced_at",sa.Column("gsc_last_synced_at",sa.DateTime(timezone=True), nullable=True)),
    ]:
        if not _col_exists(conn, "websites", col_name):
            op.add_column("websites", col_def)

    # --- gsc_keyword_snapshots table ----------------------------------------
    if not _table_exists(conn, "gsc_keyword_snapshots"):
        op.create_table(
            "gsc_keyword_snapshots",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                "website_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("websites.id", ondelete="CASCADE"),
                nullable=False,
                index=True,
            ),
            sa.Column("page_url",         sa.String(2048), nullable=False),
            sa.Column("keyword",          sa.String(512),  nullable=False),
            sa.Column("clicks",           sa.Integer(),    nullable=False, server_default="0"),
            sa.Column("impressions",      sa.Integer(),    nullable=False, server_default="0"),
            sa.Column("ctr",              sa.Float(),      nullable=False, server_default="0"),
            sa.Column("position",         sa.Float(),      nullable=False, server_default="0"),
            sa.Column("date_range_days",  sa.Integer(),    nullable=False, server_default="28"),
            sa.Column(
                "fetched_at",
                sa.DateTime(timezone=True),
                server_default=sa.func.now(),
                nullable=False,
            ),
        )
        op.create_index("ix_gsc_snapshots_website_page", "gsc_keyword_snapshots", ["website_id", "page_url"])


def downgrade() -> None:
    conn = op.get_bind()

    if _table_exists(conn, "gsc_keyword_snapshots"):
        op.drop_table("gsc_keyword_snapshots")

    for col_name in ["gsc_refresh_token", "gsc_property_url", "gsc_connected_at", "gsc_last_synced_at"]:
        if _col_exists(conn, "websites", col_name):
            op.drop_column("websites", col_name)
