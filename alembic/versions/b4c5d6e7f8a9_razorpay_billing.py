"""razorpay_billing

Revision ID: b4c5d6e7f8a9
Revises: a0b1c2d3e4f5
Create Date: 2026-06-12

Paywalled signup via Razorpay Subscriptions.
  - users: add subscription_status (default pending_payment) + plan_tier
  - subscriptions:  one row per user's Razorpay subscription
  - payment_events: deduped webhook events (idempotency log)
Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "b4c5d6e7f8a9"
down_revision: Union[str, None] = "a0b1c2d3e4f5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _tables(conn) -> set[str]:
    return set(inspect(conn).get_table_names())


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    existing = _tables(conn)

    user_cols = _columns(conn, "users")
    if "subscription_status" not in user_cols:
        op.add_column(
            "users",
            sa.Column("subscription_status", sa.String(length=24),
                      nullable=False, server_default="pending_payment"),
        )
    if "plan_tier" not in user_cols:
        op.add_column("users", sa.Column("plan_tier", sa.String(length=24), nullable=True))

    if "subscriptions" not in existing:
        op.create_table(
            "subscriptions",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("user_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("plan_tier", sa.String(length=24), nullable=False),
            sa.Column("billing_period", sa.String(length=16), nullable=False),
            sa.Column("razorpay_customer_id", sa.String(length=64), nullable=True),
            sa.Column("razorpay_subscription_id", sa.String(length=64),
                      nullable=False, unique=True, index=True),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="created"),
            sa.Column("current_period_end", sa.DateTime(timezone=True), nullable=True),
            sa.Column("short_url", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )

    if "payment_events" not in existing:
        op.create_table(
            "payment_events",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("razorpay_event_id", sa.String(length=64),
                      nullable=False, unique=True, index=True),
            sa.Column("event_type", sa.String(length=64), nullable=False),
            sa.Column("payload", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("processed_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )


def downgrade() -> None:
    conn = op.get_bind()
    existing = _tables(conn)
    for table in ("payment_events", "subscriptions"):
        if table in existing:
            op.drop_table(table)

    user_cols = _columns(conn, "users")
    if "plan_tier" in user_cols:
        op.drop_column("users", "plan_tier")
    if "subscription_status" in user_cols:
        op.drop_column("users", "subscription_status")
