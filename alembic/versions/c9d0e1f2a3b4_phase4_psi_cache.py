"""phase4 — PSI cache table

Revision ID: c9d0e1f2a3b4
Revises: b8c9d0e1f2a3
Create Date: 2026-05-29

Phase 4 of the AEO/GEO v2 upgrade — PSI caching.

Creates `psi_cache` table that stores Google PageSpeed Insights responses
keyed by (url, strategy) with a 7-day TTL applied in the application layer.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "c9d0e1f2a3b4"
down_revision: Union[str, None] = "b8c9d0e1f2a3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def upgrade() -> None:
    conn = op.get_bind()
    if _exists(conn, "psi_cache"):
        return

    op.create_table(
        "psi_cache",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("url", sa.String(length=2048), nullable=False),
        sa.Column("strategy", sa.String(length=8), nullable=False, server_default="mobile"),
        sa.Column("scores", postgresql.JSON(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "fetched_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.UniqueConstraint("url", "strategy", name="uq_psi_cache_url_strategy"),
    )
    op.create_index("ix_psi_cache_url", "psi_cache", ["url"])


def downgrade() -> None:
    conn = op.get_bind()
    if _exists(conn, "psi_cache"):
        op.drop_index("ix_psi_cache_url", table_name="psi_cache")
        op.drop_table("psi_cache")
