"""citability_profile

Revision ID: 9f3a7c1b2d40
Revises: f1a2b3c4d5e6
Create Date: 2026-06-10

Page-type-aware citability audit: stores which scoring rubric (profile) was applied
to each page so the score, the "why this scores low" list, and the UI explanation are
page-type appropriate. Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision: str = "9f3a7c1b2d40"
down_revision: Union[str, None] = "f1a2b3c4d5e6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    if "citability_profile" not in _columns(conn, "pages"):
        op.add_column("pages", sa.Column("citability_profile", sa.String(length=24), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    if "citability_profile" in _columns(conn, "pages"):
        op.drop_column("pages", "citability_profile")
