"""phase3 — Topical Authority Zone Matrix (Module 4)

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-05-28

Phase 3 Module 4 of the AEO/GEO v2 upgrade — Topical Authority Zone Matrix.

Adds 4 columns to `topical_authority_scores`:
  - zone                 — A | B | C | D (single char)
  - zone_reason          — sentence explaining the classification
  - citability_potential — high | medium | low
  - action_priority      — 1 (urgent) .. 5 (lowest)

Populated by a batched gpt-4.1-mini call (10 clusters per call) inside the
authority worker task.

Idempotent: column adds are guarded by an inspector check.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e5f6a7b8c9d0"
down_revision: Union[str, None] = "d4e5f6a7b8c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_NEW_COLUMNS: list[tuple[str, sa.types.TypeEngine]] = [
    ("zone", sa.String(length=1)),
    ("zone_reason", sa.Text()),
    ("citability_potential", sa.String(length=8)),
    ("action_priority", sa.Integer()),
]


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def _existing_columns(conn, table: str) -> set[str]:
    insp = sa.inspect(conn)
    return {c["name"] for c in insp.get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    if not _exists(conn, "topical_authority_scores"):
        return
    present = _existing_columns(conn, "topical_authority_scores")
    for name, coltype in _NEW_COLUMNS:
        if name not in present:
            op.add_column("topical_authority_scores", sa.Column(name, coltype, nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    if not _exists(conn, "topical_authority_scores"):
        return
    present = _existing_columns(conn, "topical_authority_scores")
    for name, _ in reversed(_NEW_COLUMNS):
        if name in present:
            op.drop_column("topical_authority_scores", name)
