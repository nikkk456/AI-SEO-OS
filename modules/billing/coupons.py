"""
Coupon validation + redemption.

A coupon maps a user-typed code to a Razorpay Offer (razorpay_offer_id). The
offer is what discounts the subscription at Razorpay; the discount_type /
discount_value stored on the coupon are display-only.

`validate_coupon` is called both pre-auth (during registration) and authed
(in-dashboard upgrade) — it never touches the user, only the coupon.
`redeem` is called once, on the subscription's first activation, so abandoned
checkouts never burn a redemption.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from core.database.models import Coupon
from core.logging import get_logger

logger = get_logger(__name__)


class CouponError(ValueError):
    """A coupon code is unknown, inactive, expired, exhausted, or out of scope."""


@dataclass
class CouponView:
    """Validated coupon — `offer_id` stays server-side; the rest is display-safe."""

    id: uuid.UUID
    code: str
    label: str | None
    discount_type: str
    discount_value: int
    offer_id: str

    def display(self) -> dict:
        """Client-safe payload (no offer_id)."""
        return {
            "valid": True,
            "code": self.code,
            "label": self.label,
            "discount_type": self.discount_type,
            "discount_value": self.discount_value,
        }


async def validate_coupon(
    db: AsyncSession, code: str, tier: str, period: str
) -> CouponView:
    """Resolve and validate a coupon code for the given plan. Raises CouponError."""
    norm = (code or "").strip().upper()
    if not norm:
        raise CouponError("Enter a coupon code")

    coupon = (
        await db.execute(select(Coupon).where(func.upper(Coupon.code) == norm))
    ).scalar_one_or_none()
    if coupon is None:
        raise CouponError("That coupon code is not valid")
    if not coupon.active:
        raise CouponError("This coupon is no longer active")
    if not coupon.razorpay_offer_id:
        # Misconfigured — admin created the code but never linked a Razorpay offer.
        raise CouponError("This coupon is not available right now")

    now = datetime.now(timezone.utc)
    if coupon.valid_from and now < coupon.valid_from:
        raise CouponError("This coupon is not active yet")
    if coupon.valid_until and now > coupon.valid_until:
        raise CouponError("This coupon has expired")

    if coupon.max_redemptions is not None and coupon.times_redeemed >= coupon.max_redemptions:
        raise CouponError("This coupon has reached its usage limit")

    if coupon.applies_to_tiers and tier not in coupon.applies_to_tiers:
        raise CouponError("This coupon does not apply to the selected plan")

    return CouponView(
        id=coupon.id,
        code=coupon.code,
        label=coupon.label,
        discount_type=coupon.discount_type,
        discount_value=coupon.discount_value,
        offer_id=coupon.razorpay_offer_id,
    )


def offer_rejection_message(exc: Exception) -> str | None:
    """If a Razorpay subscription error was caused by the attached coupon/offer
    (e.g. the offer's minimum-amount / eligibility rules), return Razorpay's
    reason; otherwise None (caller treats it as a generic checkout failure).

    Razorpay phrases these as e.g. 'Order Amount is less than Offer Minimum
    amount' or messages mentioning the offer — so we key off those tokens."""
    low = (str(exc) or "").lower()
    if "offer" in low or "order amount" in low:
        return str(exc)
    return None


async def redeem(db: AsyncSession, coupon_id: uuid.UUID) -> None:
    """Atomically credit one redemption against the coupon. Best-effort."""
    try:
        await db.execute(
            update(Coupon)
            .where(Coupon.id == coupon_id)
            .values(times_redeemed=Coupon.times_redeemed + 1)
        )
        await db.commit()
    except Exception as exc:  # noqa: BLE001 — redemption accounting must not block activation
        logger.warning("coupon redeem failed", coupon_id=str(coupon_id), error=str(exc))
