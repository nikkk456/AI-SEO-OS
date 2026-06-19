"""drop SEO audit feature (Module 13) — page_audit_results, website_seo_audit_summary, psi_cache

Revision ID: d0e1f2a3b4c5
Revises: c9d0e1f2a3b4
Create Date: 2026-05-29

The SEO Audit feature (spec Module 13 — Google PSI + HTML check + AI fix
generation + PSI cache) was removed from the product. Drop the three tables
that backed it. Idempotent: every drop is guarded by an existence check so
re-running on a partially-cleaned DB is safe.

Tables dropped:
  - page_audit_results        (per-page audit results from audit pipeline)
  - website_seo_audit_summary (aggregated per-website summary)
  - psi_cache                 (Phase 4 7-day PSI response cache)
"""
from typing import Sequence, Union

from alembic import op


revision: str = "d0e1f2a3b4c5"
down_revision: Union[str, None] = "c9d0e1f2a3b4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_TABLES_TO_DROP = [
    "page_audit_results",
    # Historically the model used the plural form. Try both so fresh installs
    # and any older naming both get cleaned up.
    "website_seo_audit_summaries",
    "website_seo_audit_summary",
    "psi_cache",
]


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def upgrade() -> None:
    conn = op.get_bind()
    for table in _TABLES_TO_DROP:
        if _exists(conn, table):
            op.drop_table(table)


def downgrade() -> None:
    # Intentionally a no-op. Recreating these tables faithfully would require
    # re-importing the original migrations c9d0e1f2a3b4 / a1b2c3d4e5f6 / 3001df18d829
    # column shapes. The feature is permanently removed; restore via earlier
    # migrations if a rollback is truly needed.
    pass
