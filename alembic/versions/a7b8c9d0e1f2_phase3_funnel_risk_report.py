"""phase3 — Funnel Risk Report (Module 7)

Revision ID: a7b8c9d0e1f2
Revises: f6a7b8c9d0e1
Create Date: 2026-05-28

Phase 3 Module 7 of the AEO/GEO v2 upgrade — Funnel / Authority Pages TOFU Risk.

Creates `funnel_risk_reports` table — one row per website. Stores rule-based
funnel counts + LLM-generated TOFU action plan and MOFU/BOFU protection score.

Idempotent: table creation guarded by inspector check.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "a7b8c9d0e1f2"
down_revision: Union[str, None] = "f6a7b8c9d0e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def upgrade() -> None:
    conn = op.get_bind()
    if _exists(conn, "funnel_risk_reports"):
        return

    op.create_table(
        "funnel_risk_reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "website_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("websites.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("total_tofu_pages", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_mofu_pages", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_bofu_pages", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("high_risk_tofu_pages", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("tofu_citation_ready", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("tofu_neither_citable_nor_click_worthy", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("urgent_message", sa.Text(), nullable=True),
        sa.Column("tofu_action_plan", postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column("mofu_bofu_protection_score", sa.String(length=8), nullable=True),
        sa.Column("mofu_bofu_reasoning", sa.Text(), nullable=True),
        sa.Column(
            "computed_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )


def downgrade() -> None:
    conn = op.get_bind()
    if _exists(conn, "funnel_risk_reports"):
        op.drop_table("funnel_risk_reports")
