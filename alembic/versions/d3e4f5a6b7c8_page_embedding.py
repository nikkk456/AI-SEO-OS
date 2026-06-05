"""page_embedding

Revision ID: d3e4f5a6b7c8
Revises: c2d3e4f5a6b7
Create Date: 2026-06-05

Phase 4: add a page-identity embedding to `pages` for the Validation Gate's
existing-page coverage check (Rule 3). Idempotent; HNSW cosine index.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from pgvector.sqlalchemy import Vector


revision: str = "d3e4f5a6b7c8"
down_revision: Union[str, None] = "c2d3e4f5a6b7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

EMBEDDING_DIM = 1536


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    if "embedding" not in _columns(conn, "pages"):
        op.add_column("pages", sa.Column("embedding", Vector(EMBEDDING_DIM), nullable=True))
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_pages_embedding_hnsw "
        "ON pages USING hnsw (embedding vector_cosine_ops)"
    )


def downgrade() -> None:
    conn = op.get_bind()
    op.execute("DROP INDEX IF EXISTS ix_pages_embedding_hnsw")
    if "embedding" in _columns(conn, "pages"):
        op.drop_column("pages", "embedding")
