"""topic_registry

Revision ID: b1c2d3e4f5a6
Revises: a8b9c0d1e2f3
Create Date: 2026-06-05

Component 1 of the Signal-Validated Gap Architecture: promote the `topics`
table into the Topic Registry. Adds the identity embedding (pgvector), canonical
name, entity cluster, intent, signal flags + payload, market-demand score +
provenance, and the feedback-loop outcome columns.

Idempotent: each column add is guarded with a column-existence check so the
migration is safe on databases where the table was created via create_all.
The HNSW cosine index is created with IF NOT EXISTS. HNSW (not ivfflat) so the
index builds correctly on an empty/tiny table without training data.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from pgvector.sqlalchemy import Vector


revision: str = "b1c2d3e4f5a6"
down_revision: Union[str, None] = "a8b9c0d1e2f3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


EMBEDDING_DIM = 1536


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    # pgvector extension is enabled via init.sql, but guard anyway so the
    # migration is self-contained on a fresh DB.
    conn.execute(sa.text("CREATE EXTENSION IF NOT EXISTS vector"))

    existing = _columns(conn, "topics")

    new_columns = [
        sa.Column("canonical_name", sa.String(256), nullable=True),
        sa.Column("entity_cluster", sa.JSON(), nullable=True),
        sa.Column("intent", sa.String(32), nullable=True),
        sa.Column("embedding", Vector(EMBEDDING_DIM), nullable=True),
        sa.Column("signals", sa.JSON(), nullable=True),
        sa.Column("signal_payload", sa.JSON(), nullable=True),
        sa.Column("market_demand_score", sa.Float(), nullable=True),
        sa.Column("demand_score_provenance", sa.JSON(), nullable=True),
        sa.Column("published_url", sa.String(2048), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("traffic_delta_30", sa.Float(), nullable=True),
        sa.Column("traffic_delta_60", sa.Float(), nullable=True),
        sa.Column("traffic_delta_90", sa.Float(), nullable=True),
        sa.Column("confirmed_valuable", sa.Boolean(), nullable=True),
    ]
    for col in new_columns:
        if col.name not in existing:
            op.add_column("topics", col)

    if "canonical_name" not in existing:
        op.create_index(
            "ix_topics_canonical_name", "topics", ["canonical_name"], unique=False
        )

    # HNSW index for cosine-similarity dedup lookups.
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_topics_embedding_hnsw "
        "ON topics USING hnsw (embedding vector_cosine_ops)"
    )


def downgrade() -> None:
    conn = op.get_bind()
    existing = _columns(conn, "topics")

    op.execute("DROP INDEX IF EXISTS ix_topics_embedding_hnsw")
    op.execute("DROP INDEX IF EXISTS ix_topics_canonical_name")

    for name in [
        "confirmed_valuable",
        "traffic_delta_90",
        "traffic_delta_60",
        "traffic_delta_30",
        "published_at",
        "published_url",
        "demand_score_provenance",
        "market_demand_score",
        "signal_payload",
        "signals",
        "embedding",
        "intent",
        "entity_cluster",
        "canonical_name",
    ]:
        if name in existing:
            op.drop_column("topics", name)
