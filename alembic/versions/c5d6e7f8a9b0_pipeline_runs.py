"""pipeline_runs

Revision ID: c5d6e7f8a9b0
Revises: b4c5d6e7f8a9
Create Date: 2026-06-13

Per-website, per-stage pipeline state tracking (onboarding loader + auto-chain
dedupe). One row per (website, stage) for the post-crawl chain:
analysis → authority → gaps → links → strategy → planning.
Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "c5d6e7f8a9b0"
down_revision: Union[str, None] = "b4c5d6e7f8a9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    existing = set(inspect(conn).get_table_names())

    if "pipeline_runs" not in existing:
        op.create_table(
            "pipeline_runs",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                "website_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("websites.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("stage", sa.String(32), nullable=False),
            sa.Column("status", sa.String(32), nullable=False, server_default="queued"),
            sa.Column("error_message", sa.String(2048), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column(
                "updated_at",
                sa.DateTime(timezone=True),
                server_default=sa.text("now()"),
                nullable=False,
            ),
            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                server_default=sa.text("now()"),
                nullable=False,
            ),
            sa.UniqueConstraint(
                "website_id", "stage", name="uq_pipeline_run_website_stage"
            ),
        )
        op.create_index(
            "ix_pipeline_runs_website_id", "pipeline_runs", ["website_id"]
        )


def downgrade() -> None:
    conn = op.get_bind()
    if "pipeline_runs" in set(inspect(conn).get_table_names()):
        op.drop_table("pipeline_runs")
