"""subscription_cancel_requested_at

Revision ID: d8e9f0a1b2c3
Revises: c7d8e9f0a1b2
Create Date: 2026-06-18

Adds subscriptions.cancel_requested_at — a durable "must be cancelled at Razorpay
but not yet confirmed" marker used by the upgrade flow + reconciliation sweep so a
superseded plan can never keep billing alongside the new one.
Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision: str = "d8e9f0a1b2c3"
down_revision: Union[str, None] = "c7d8e9f0a1b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    if "subscriptions" in set(inspect(conn).get_table_names()):
        if "cancel_requested_at" not in _columns(conn, "subscriptions"):
            op.add_column(
                "subscriptions",
                sa.Column("cancel_requested_at", sa.DateTime(timezone=True), nullable=True),
            )


def downgrade() -> None:
    conn = op.get_bind()
    if "subscriptions" in set(inspect(conn).get_table_names()):
        if "cancel_requested_at" in _columns(conn, "subscriptions"):
            op.drop_column("subscriptions", "cancel_requested_at")
