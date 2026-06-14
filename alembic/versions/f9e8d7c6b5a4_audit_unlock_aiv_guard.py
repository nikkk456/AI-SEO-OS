"""audit unlock: ai_visibility once-per-period guard

Revision ID: f9e8d7c6b5a4
Revises: c5d6e7f8a9b0
Create Date: 2026-06-14

Adds subscriptions.ai_visibility_last_run_at — the freemium cost guard that lets
the expensive AI Visibility answer-engine sweep run at most once per paid billing
period for the Audit-Unlock tier. NULL = not yet used this period.
"""

from typing import Union

from alembic import op
import sqlalchemy as sa


revision: str = "f9e8d7c6b5a4"
down_revision: Union[str, None] = "c5d6e7f8a9b0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    cols = {c["name"] for c in inspector.get_columns("subscriptions")}
    if "ai_visibility_last_run_at" not in cols:
        op.add_column(
            "subscriptions",
            sa.Column("ai_visibility_last_run_at", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    op.drop_column("subscriptions", "ai_visibility_last_run_at")
