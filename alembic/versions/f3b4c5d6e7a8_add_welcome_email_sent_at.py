"""users: add welcome_email_sent_at (post-analysis welcome mail guard)

Revision ID: f3b4c5d6e7a8
Revises: e2a3b4c5d6e7
Create Date: 2026-06-16

One nullable timestamp guarding the "congratulations, your analysis is ready"
email so it's sent at most once per account even though the pipeline can finish
again on re-crawls. NULL = not yet sent.
"""

from typing import Union

from alembic import op
import sqlalchemy as sa


revision: str = "f3b4c5d6e7a8"
down_revision: Union[str, None] = "e2a3b4c5d6e7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    cols = {c["name"] for c in inspector.get_columns("users")}
    if "welcome_email_sent_at" not in cols:
        op.add_column(
            "users",
            sa.Column("welcome_email_sent_at", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    op.drop_column("users", "welcome_email_sent_at")
