"""crawl_jobs: add trigger column (initial/manual/auto)

Revision ID: e2a3b4c5d6e7
Revises: d1f2e3a4b5c6
Create Date: 2026-06-15

The manual on-demand re-crawl is a Pro+ benefit capped at one use per website
(RECRAWL_LIMITS). To count manual re-crawls without counting the initial sign-up
crawl or the automatic 14-day background re-crawl, every crawl job records how it
was dispatched. Existing rows are backfilled to "initial".
"""

from typing import Union

from alembic import op
import sqlalchemy as sa


revision: str = "e2a3b4c5d6e7"
down_revision: Union[str, None] = "d1f2e3a4b5c6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    cols = {c["name"] for c in inspector.get_columns("crawl_jobs")}
    if "trigger" not in cols:
        op.add_column(
            "crawl_jobs",
            sa.Column(
                "trigger",
                sa.String(length=16),
                nullable=False,
                server_default="initial",
            ),
        )


def downgrade() -> None:
    op.drop_column("crawl_jobs", "trigger")
