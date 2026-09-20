"""org_brand_logo

Revision ID: b7e4c2a91d05
Revises: 3c7d21a8fe94
Create Date: 2026-09-19

Phase 6 (white-labelling): store the agency's logo on the organization.

`organizations.brand_logo_png` holds a PNG we re-encoded ourselves (never the
uploaded bytes — see modules/agency/branding.py). The other branding columns
(`brand_name`, `brand_logo_url`, `brand_accent_hex`, `brand_enabled`) already
exist from the Phase 1 migration.

Additive and idempotent: the column is nullable and guarded, so re-running is a
no-op — needed because `Base.metadata.create_all` on API startup can add it
first (the known wart recorded in AGENCY_MODE_BUILD_PLAN.md, Phase 1).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision: str = "b7e4c2a91d05"
down_revision: Union[str, None] = "3c7d21a8fe94"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(table: str, column: str) -> bool:
    return column in {c["name"] for c in inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    if not _has_column("organizations", "brand_logo_png"):
        op.add_column(
            "organizations",
            sa.Column("brand_logo_png", sa.LargeBinary(), nullable=True),
        )


def downgrade() -> None:
    if _has_column("organizations", "brand_logo_png"):
        op.drop_column("organizations", "brand_logo_png")
