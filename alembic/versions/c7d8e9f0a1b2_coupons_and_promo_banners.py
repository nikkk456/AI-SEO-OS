"""coupons_and_promo_banners

Revision ID: c7d8e9f0a1b2
Revises: a1c2e3f4b5d6
Create Date: 2026-06-17

Admin-managed promotions:
  - coupons:       discount codes → Razorpay Offer (offer_id) + display values
  - promo_banners: marketing FOMO banner (enable/disable, image, live window)
  - subscriptions: add coupon_id / coupon_code / coupon_redeemed_at
Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "c7d8e9f0a1b2"
down_revision: Union[str, None] = "a1c2e3f4b5d6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _tables(conn) -> set[str]:
    return set(inspect(conn).get_table_names())


def _columns(conn, table: str) -> set[str]:
    return {c["name"] for c in inspect(conn).get_columns(table)}


def upgrade() -> None:
    conn = op.get_bind()
    existing = _tables(conn)

    if "coupons" not in existing:
        op.create_table(
            "coupons",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("code", sa.String(length=32), nullable=False, unique=True, index=True),
            sa.Column("label", sa.String(length=120), nullable=True),
            sa.Column("razorpay_offer_id", sa.String(length=64), nullable=True),
            sa.Column("discount_type", sa.String(length=12), nullable=False, server_default="percent"),
            sa.Column("discount_value", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("applies_to_tiers", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("max_redemptions", sa.Integer(), nullable=True),
            sa.Column("times_redeemed", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("valid_from", sa.DateTime(timezone=True), nullable=True),
            sa.Column("valid_until", sa.DateTime(timezone=True), nullable=True),
            sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )

    if "promo_banners" not in existing:
        op.create_table(
            "promo_banners",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("headline", sa.String(length=160), nullable=False),
            sa.Column("subtext", sa.String(length=240), nullable=True),
            sa.Column("coupon_code", sa.String(length=32), nullable=True),
            sa.Column("image_url", sa.Text(), nullable=True),
            sa.Column("cta_text", sa.String(length=48), nullable=True),
            sa.Column("cta_link", sa.String(length=255), nullable=True),
            sa.Column("starts_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("ends_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )

    if "subscriptions" in existing:
        sub_cols = _columns(conn, "subscriptions")
        if "coupon_id" not in sub_cols:
            op.add_column(
                "subscriptions",
                sa.Column("coupon_id", postgresql.UUID(as_uuid=True),
                          sa.ForeignKey("coupons.id", ondelete="SET NULL"), nullable=True),
            )
        if "coupon_code" not in sub_cols:
            op.add_column("subscriptions", sa.Column("coupon_code", sa.String(length=32), nullable=True))
        if "coupon_redeemed_at" not in sub_cols:
            op.add_column(
                "subscriptions",
                sa.Column("coupon_redeemed_at", sa.DateTime(timezone=True), nullable=True),
            )


def downgrade() -> None:
    conn = op.get_bind()
    existing = _tables(conn)

    if "subscriptions" in existing:
        sub_cols = _columns(conn, "subscriptions")
        for col in ("coupon_redeemed_at", "coupon_code", "coupon_id"):
            if col in sub_cols:
                op.drop_column("subscriptions", col)

    for table in ("promo_banners", "coupons"):
        if table in existing:
            op.drop_table(table)
