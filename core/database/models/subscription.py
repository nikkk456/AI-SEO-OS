"""
Billing models — Razorpay Subscriptions.

The product is paywalled: registration creates a User in `pending_payment` and a
Razorpay subscription, but the site crawl + dashboard access only unlock once the
subscription activates (verified via POST /billing/verify or the webhook).

Two tables:
  subscriptions  — one row per user's Razorpay subscription (source of billing truth)
  payment_events — raw Razorpay webhook events, deduped by razorpay_event_id so an
                   activation/charge is processed exactly once (idempotency log)
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class Subscription(Base):
    """A user's Razorpay subscription. Mirrors the Razorpay subscription lifecycle."""

    __tablename__ = "subscriptions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    # DEPRECATED in favour of org_id — kept and dual-written through the
    # Phase 1 rollout so the release stays rollback-safe. See
    # AGENCY_MODE_BUILD_PLAN.md §13.
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    # The organization being billed. Nullable until the backfill completes.
    org_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=True, index=True,
    )

    plan_tier: Mapped[str] = mapped_column(String(24), nullable=False)       # starter|pro|agency
    billing_period: Mapped[str] = mapped_column(String(16), nullable=False)  # monthly|annual

    razorpay_customer_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    razorpay_subscription_id: Mapped[str] = mapped_column(
        String(64), nullable=False, unique=True, index=True
    )
    # Razorpay states: created → authenticated → active → (charged renewals) →
    # halted / cancelled / completed. We mirror the raw value here.
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="created")

    # End of the current paid period (from subscription.charged / current_end).
    current_period_end: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Razorpay-hosted short checkout URL (fallback if JS checkout can't open).
    short_url: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Coupon applied at checkout (if any). coupon_id lets activation credit the
    # redemption exactly once; coupon_code is kept for display/audit. The actual
    # discount is applied at Razorpay via the coupon's offer_id.
    coupon_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("coupons.id", ondelete="SET NULL"), nullable=True
    )
    coupon_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # Set once the coupon redemption has been credited (so renewals don't re-count).
    coupon_redeemed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Set when this subscription is being superseded by an upgrade and must be
    # cancelled at Razorpay. It is cleared (and status set to "cancelled") ONLY
    # once Razorpay confirms the subscription is terminal. While non-null it means
    # "cancellation requested but NOT yet confirmed" — the reconciliation sweep
    # (apps/worker/tasks/billing_reconcile.py) keeps retrying so the customer can
    # never be billed for two plans at once.
    cancel_requested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Freemium cost guard: when the AI Visibility run for the CURRENT paid period
    # was last enqueued. The expensive answer-engine sweep is allowed once per
    # billing period for the Audit-Unlock tier — None means "not yet used this
    # period" (set on enqueue, reset to None on renewal). See billing routes +
    # apps/api/routes/ai_visibility.py.
    ai_visibility_last_run_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    user = relationship("User", foreign_keys=[user_id])


class PaymentEvent(Base):
    """One Razorpay webhook event — deduped so each is processed exactly once."""

    __tablename__ = "payment_events"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    # Razorpay's event id (x-razorpay-event-id header / payload). Unique → idempotency.
    razorpay_event_id: Mapped[str] = mapped_column(
        String(64), nullable=False, unique=True, index=True
    )
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)  # e.g. subscription.activated
    payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    processed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
