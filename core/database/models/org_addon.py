"""
Paid add-ons on top of an organization's plan — AGENCY_MODE_BUILD_PLAN.md §12.

Two shapes, because they are billed differently and must not be conflated:

  **Recurring** (`OrgAddon`) — extra client sites and extra staff seats, billed
  monthly per unit. Each PURCHASE is its own row with its own Razorpay
  subscription, rather than one row whose quantity is edited. That is
  deliberate: editing a live subscription's quantity means proration, a mid-
  cycle invoice and a "what am I being charged today?" support conversation.
  Buying two sites now and three later is simply two rows; dropping some is
  cancelling one row at its cycle end, and the capacity stays until then —
  which is what the agency already paid for.

  **One-time** (`OrgCreditWallet` + `OrgCreditPurchase`) — article and pitch-
  audit top-ups, bought as a pack and consumed whenever the monthly pooled
  quota runs out. The WALLET is the thing spent against: one row per
  (org, metric) with `granted`/`consumed` counters, so spending a credit is a
  single conditional UPDATE, exactly like `org_usage_counters`. The purchase
  rows are the ledger behind it — what was bought, when, and which Razorpay
  payment paid for it — kept separately so the audit trail can never be
  damaged by a spend.

Credits do NOT expire. An agency that bought 25 articles in March and used 10
still has 15 in June. Expiring them would be a quiet way of taking money for
nothing, and would make the balance shown on the billing screen a lie.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database.base import Base

# Recurring add-on kinds.
ADDON_EXTRA_SITES = "extra_sites"
ADDON_EXTRA_SEATS = "extra_seats"
ALL_ADDON_KINDS = (ADDON_EXTRA_SITES, ADDON_EXTRA_SEATS)

#: Razorpay subscription states in which an add-on is paid for and counts.
#: Mirrors `_ACTIVE_STATES` in apps/api/routes/billing.py — `cancelled` is
#: absent on purpose: capacity is kept until the cycle actually ends, at which
#: point Razorpay moves the subscription to `completed`/`expired`.
ADDON_LIVE_STATES = ("active", "authenticated", "pending")


class OrgAddon(Base):
    """One purchase of a recurring add-on (extra sites / extra seats)."""

    __tablename__ = "org_addons"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    #: extra_sites | extra_seats
    kind: Mapped[str] = mapped_column(String(24), nullable=False)
    #: How many units this purchase adds while it is live.
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, server_default="1")

    razorpay_subscription_id: Mapped[str | None] = mapped_column(
        String(64), nullable=True, unique=True
    )
    razorpay_customer_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    #: Razorpay's own subscription status; only ADDON_LIVE_STATES grant capacity.
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="created")
    #: Set when the agency asks to drop it — capacity remains until the cycle end.
    cancel_requested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    current_period_end: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class OrgCreditWallet(Base):
    """The spendable balance of one-time credits for one (org, metric).

    `granted` only ever rises (a paid purchase adds to it) and `consumed` only
    ever rises (a spend adds to it); the balance is the difference. Keeping two
    counters rather than one balance means a spend is a single atomic UPDATE
    with `consumed + n <= granted` as its guard — the same shape that makes
    `quotas.reserve()` race-proof — and the history stays legible.
    """

    __tablename__ = "org_credit_wallets"
    __table_args__ = (
        UniqueConstraint("org_id", "metric", name="uq_org_credit_wallet"),
    )

    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
        primary_key=True,
    )
    #: The pooled quota metric these credits top up (articles | pitch_audits | …).
    metric: Mapped[str] = mapped_column(String(32), primary_key=True)
    granted: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    consumed: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class OrgCreditPurchase(Base):
    """Ledger: one top-up pack bought (or attempted) by an organization."""

    __tablename__ = "org_credit_purchases"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    metric: Mapped[str] = mapped_column(String(32), nullable=False)
    #: Packs bought × units per pack = units credited on payment.
    packs: Mapped[int] = mapped_column(Integer, nullable=False, server_default="1")
    units: Mapped[int] = mapped_column(Integer, nullable=False)
    #: Gross paise actually charged (base + GST), kept for the invoice list.
    amount_paise: Mapped[int] = mapped_column(Integer, nullable=False)

    razorpay_order_id: Mapped[str | None] = mapped_column(
        String(64), nullable=True, unique=True
    )
    razorpay_payment_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    #: created → paid. Credits are granted exactly once, when it becomes paid.
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="created")
    granted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    purchased_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
