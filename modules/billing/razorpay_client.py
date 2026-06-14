"""
Razorpay billing client — thin wrapper over the razorpay SDK + signature checks.

All money/plan config comes from core.config.settings (test vs live is decided by
which rzp_* keys are set). Signature verification is implemented with hmac directly
so it does not depend on SDK-version quirks.

Razorpay Subscriptions flow used here:
  1. create_customer(name, email)            -> customer_id
  2. create_subscription(tier, period, cust) -> { id, short_url, status }
  3. (frontend) Checkout authorises the mandate
  4. verify_payment_signature(...)           -> bool   (client callback path)
     verify_webhook_signature(...)           -> bool   (server webhook path)
"""

from __future__ import annotations

import hashlib
import hmac

import razorpay

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

# Number of billing cycles before a subscription auto-completes. Razorpay requires
# a finite total_count; we set a long horizon so it behaves like "until cancelled".
_TOTAL_COUNT = {"monthly": 120, "annual": 10}

# (tier, period) -> settings attribute holding the Razorpay plan id.
_PLAN_SETTING = {
    ("starter", "monthly"): "razorpay_plan_starter_monthly",
    ("starter", "annual"): "razorpay_plan_starter_annual",
    ("pro", "monthly"): "razorpay_plan_pro_monthly",
    ("pro", "annual"): "razorpay_plan_pro_annual",
    ("agency", "monthly"): "razorpay_plan_agency_monthly",
    ("agency", "annual"): "razorpay_plan_agency_annual",
    # Freemium "Audit Unlock" — monthly only.
    ("audit", "monthly"): "razorpay_plan_audit_monthly",
}

VALID_TIERS = {"starter", "pro", "agency", "audit"}
VALID_PERIODS = {"monthly", "annual"}


class BillingConfigError(RuntimeError):
    """Razorpay keys or plan ids are not configured for the requested tier."""


def _client() -> razorpay.Client:
    if not settings.razorpay_key_id or not settings.razorpay_key_secret:
        raise BillingConfigError("Razorpay API keys are not configured")
    return razorpay.Client(auth=(settings.razorpay_key_id, settings.razorpay_key_secret))


def plan_id_for(tier: str, period: str) -> str:
    key = (tier, period)
    if key not in _PLAN_SETTING:
        raise BillingConfigError(f"Unknown plan {tier}/{period}")
    plan_id = getattr(settings, _PLAN_SETTING[key], "")
    if not plan_id:
        raise BillingConfigError(f"No Razorpay plan id configured for {tier}/{period}")
    return plan_id


def create_customer(name: str, email: str) -> str | None:
    """Create (or fetch) a Razorpay customer; returns customer id or None on soft-fail."""
    try:
        cust = _client().customer.create({
            "name": name or email,
            "email": email,
            "fail_existing": 0,  # return the existing customer instead of erroring
        })
        return cust.get("id")
    except Exception as exc:  # non-fatal — subscription can be created without a customer
        logger.warning("razorpay customer.create failed", error=str(exc))
        return None


def create_subscription(tier: str, period: str, customer_id: str | None, notes: dict) -> dict:
    """Create a Razorpay subscription for the chosen plan. Returns the raw subscription."""
    plan_id = plan_id_for(tier, period)
    payload: dict = {
        "plan_id": plan_id,
        "total_count": _TOTAL_COUNT.get(period, 120),
        "customer_notify": 1,
        "notes": notes,
    }
    if customer_id:
        payload["customer_id"] = customer_id
    sub = _client().subscription.create(payload)
    logger.info("razorpay subscription created", subscription_id=sub.get("id"), tier=tier, period=period)
    return sub


def fetch_subscription(subscription_id: str) -> dict:
    return _client().subscription.fetch(subscription_id)


def cancel_subscription(subscription_id: str, cancel_at_cycle_end: bool = False) -> dict:
    return _client().subscription.cancel(
        subscription_id, {"cancel_at_cycle_end": 1 if cancel_at_cycle_end else 0}
    )


def verify_payment_signature(payment_id: str, subscription_id: str, signature: str) -> bool:
    """Client-callback verification. For subscriptions the signed message is
    `payment_id|subscription_id` HMAC-SHA256 with the key secret."""
    if not (payment_id and subscription_id and signature):
        return False
    expected = hmac.new(
        settings.razorpay_key_secret.encode(),
        f"{payment_id}|{subscription_id}".encode(),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature)


def verify_webhook_signature(raw_body: bytes, signature: str) -> bool:
    """Webhook verification: HMAC-SHA256 of the raw request body with the webhook secret."""
    secret = settings.razorpay_webhook_secret
    if not secret or not signature:
        return False
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)
