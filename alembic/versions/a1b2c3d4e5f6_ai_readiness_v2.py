"""ai_readiness_v2

Revision ID: a1b2c3d4e5f6
Revises: 9d4e5f6a7b8c
Create Date: 2026-05-27

Phase 1 of the AEO/GEO v2 upgrade:
  - New AI-readiness columns on `pages` (schema flags, content-structure metrics,
    citability score) — spec Modules 1.1, 1.2, 5.1.
  - New `eeat_scores` table (site-wide E-E-A-T) — spec Module 10.
  - New `analysis_snapshots` table (before/after progress) — spec Module 12.

Idempotent: column adds are guarded by an inspector check and table creates by
has_table, so this is safe on databases where create_all() already produced the
new tables on API startup.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, None] = "9d4e5f6a7b8c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# (column_name, sqlalchemy type) for the new pages columns
_PAGE_COLUMNS: list[tuple[str, sa.types.TypeEngine]] = [
    # Schema markup detection (spec 1.1)
    ("schema_types_found", postgresql.JSON(astext_type=sa.Text())),
    ("has_faq_schema", sa.Boolean()),
    ("has_article_schema", sa.Boolean()),
    ("has_howto_schema", sa.Boolean()),
    ("has_breadcrumb_schema", sa.Boolean()),
    ("has_product_schema", sa.Boolean()),
    ("has_organization_schema", sa.Boolean()),
    ("schema_errors", postgresql.JSON(astext_type=sa.Text())),
    # Content structure analysis (spec 1.2)
    ("first_paragraph_text", sa.String(length=512)),
    ("first_paragraph_word_count", sa.Integer()),
    ("question_headings_count", sa.Integer()),
    ("has_answer_first_format", sa.Boolean()),
    ("has_faq_section", sa.Boolean()),
    ("has_table", sa.Boolean()),
    ("has_numbered_list", sa.Boolean()),
    ("avg_section_word_count", sa.Integer()),
    ("has_author_byline", sa.Boolean()),
    ("author_name", sa.String(length=256)),
    ("published_date", sa.String(length=64)),
    ("last_modified_date", sa.String(length=64)),
    ("outbound_authority_links", sa.Integer()),
    ("has_original_data", sa.Boolean()),
    # Citability (spec 5.1)
    ("citability_score", sa.Integer()),
    ("citability_band", sa.String(length=24)),
    ("citability_breakdown", postgresql.JSON(astext_type=sa.Text())),
]


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def _existing_columns(conn, table: str) -> set[str]:
    insp = sa.inspect(conn)
    return {c["name"] for c in insp.get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()

    # --- pages: add AI-readiness columns (only those not already present) ---
    if _exists(conn, "pages"):
        present = _existing_columns(conn, "pages")
        for name, coltype in _PAGE_COLUMNS:
            if name not in present:
                op.add_column("pages", sa.Column(name, coltype, nullable=True))

    # --- eeat_scores ---
    if not _exists(conn, "eeat_scores"):
        op.create_table(
            "eeat_scores",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                "website_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("websites.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("score", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("band", sa.String(16), nullable=False, server_default="critical"),
            sa.Column("breakdown", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("signals", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("improvement_plan", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("computed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        )
        op.create_index("ix_eeat_scores_website_id", "eeat_scores", ["website_id"], unique=True)

    # --- analysis_snapshots ---
    if not _exists(conn, "analysis_snapshots"):
        op.create_table(
            "analysis_snapshots",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                "website_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("websites.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("snapshot_type", sa.String(16), nullable=False, server_default="update"),
            sa.Column("metrics", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("captured_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        )
        op.create_index("ix_analysis_snapshots_website_id", "analysis_snapshots", ["website_id"])
        op.create_index("ix_analysis_snapshots_captured_at", "analysis_snapshots", ["captured_at"])


def downgrade() -> None:
    conn = op.get_bind()

    if _exists(conn, "analysis_snapshots"):
        op.drop_table("analysis_snapshots")
    if _exists(conn, "eeat_scores"):
        op.drop_table("eeat_scores")

    if _exists(conn, "pages"):
        present = _existing_columns(conn, "pages")
        for name, _ in reversed(_PAGE_COLUMNS):
            if name in present:
                op.drop_column("pages", name)
