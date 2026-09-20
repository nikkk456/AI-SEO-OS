"""org_addons

Revision ID: c3f1a7d92e64
Revises: b7e4c2a91d05
Create Date: 2026-09-20

Phase 7 (billing): paid add-ons on top of an organization's plan.

  org_addons             — recurring extra sites / seats, one row per purchase
  org_credit_wallets     — the spendable one-time credit balance per (org, metric)
  org_credit_purchases   — the ledger of top-up packs bought

Additive and idempotent (guarded on table existence), because
`Base.metadata.create_all` on API startup can create them first — the known
wart recorded in AGENCY_MODE_BUILD_PLAN.md, Phase 1.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "c3f1a7d92e64"
down_revision: Union[str, None] = "b7e4c2a91d05"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _tables() -> set[str]:
    return set(inspect(op.get_bind()).get_table_names())


def upgrade() -> None:
    have = _tables()

    if "org_addons" not in have:
        op.create_table(
            "org_addons",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("org_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
            sa.Column("kind", sa.String(24), nullable=False),
            sa.Column("quantity", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("razorpay_subscription_id", sa.String(64), nullable=True, unique=True),
            sa.Column("razorpay_customer_id", sa.String(64), nullable=True),
            sa.Column("status", sa.String(24), nullable=False, server_default="created"),
            sa.Column("cancel_requested_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("current_period_end", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )
        op.create_index("ix_org_addons_org", "org_addons", ["org_id"])

    if "org_credit_wallets" not in have:
        op.create_table(
            "org_credit_wallets",
            sa.Column("org_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("organizations.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("metric", sa.String(32), primary_key=True),
            sa.Column("granted", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("consumed", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.UniqueConstraint("org_id", "metric", name="uq_org_credit_wallet"),
        )

    if "org_credit_purchases" not in have:
        op.create_table(
            "org_credit_purchases",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("org_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
            sa.Column("metric", sa.String(32), nullable=False),
            sa.Column("packs", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("units", sa.Integer(), nullable=False),
            sa.Column("amount_paise", sa.Integer(), nullable=False),
            sa.Column("razorpay_order_id", sa.String(64), nullable=True, unique=True),
            sa.Column("razorpay_payment_id", sa.String(64), nullable=True),
            sa.Column("status", sa.String(16), nullable=False, server_default="created"),
            sa.Column("granted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("purchased_by", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )
        op.create_index("ix_org_credit_purchases_org", "org_credit_purchases", ["org_id"])


def downgrade() -> None:
    have = _tables()
    for table in ("org_credit_purchases", "org_credit_wallets", "org_addons"):
        if table in have:
            op.drop_table(table)
