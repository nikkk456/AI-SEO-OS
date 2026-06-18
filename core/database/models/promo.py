"""
Promotion models — coupon codes + the marketing FOMO banner.

  coupons       — admin-managed discount codes. Each maps a typed code (e.g.
                  LAUNCH50) to a Razorpay *Offer* (razorpay_offer_id); the offer
                  is what actually discounts the subscription at Razorpay. The
                  discount_type/discount_value here are display-only (what we
                  show the user) — Razorpay is the source of truth for the money.
  promo_banners — admin-managed promotional banners shown on the public funnel.
                  The currently-"live" banner (enabled AND now within
                  [starts_at, ends_at]) is surfaced via GET /api/v1/active-offer
                  and drives the countdown / FOMO strip on the site.

Both are fully CRUD-managed from the admin panel (/admin/promotions).
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database.base import Base


class Coupon(Base):
    """An admin-defined discount code mapped to a Razorpay Offer."""

    __tablename__ = "coupons"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    # Stored UPPERCASE; what the user types at checkout.
    code: Mapped[str] = mapped_column(String(32), nullable=False, unique=True, index=True)
    # Human label shown to the user when applied, e.g. "Launch offer — 50% off".
    label: Mapped[str | None] = mapped_column(String(120), nullable=True)

    # The Razorpay Offer id (offer_xxx) attached to the subscription on create.
    # Required for the coupon to actually discount anything.
    razorpay_offer_id: Mapped[str | None] = mapped_column(String(64), nullable=True)

    # Display only — the real discount is governed by the Razorpay Offer.
    discount_type: Mapped[str] = mapped_column(String(12), nullable=False, server_default="percent")  # percent|flat
    discount_value: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")

    # null = valid for every tier; otherwise a list of allowed tiers e.g. ["pro","agency"].
    applies_to_tiers: Mapped[list | None] = mapped_column(JSON, nullable=True)

    max_redemptions: Mapped[int | None] = mapped_column(Integer, nullable=True)  # null = unlimited
    times_redeemed: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")

    valid_from: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    valid_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class PromoBanner(Base):
    """A promotional banner shown on the public funnel. The live one drives FOMO."""

    __tablename__ = "promo_banners"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")

    headline: Mapped[str] = mapped_column(String(160), nullable=False)
    subtext: Mapped[str | None] = mapped_column(String(240), nullable=True)
    # Code to display / suggest to the user (e.g. LAUNCH50).
    coupon_code: Mapped[str | None] = mapped_column(String(32), nullable=True)

    # Either an https URL or a base64 data: URL (small uploaded image).
    image_url: Mapped[str | None] = mapped_column(Text, nullable=True)

    cta_text: Mapped[str | None] = mapped_column(String(48), nullable=True)
    cta_link: Mapped[str | None] = mapped_column(String(255), nullable=True)

    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # countdown target

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
