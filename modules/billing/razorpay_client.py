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
    # Legacy agency id — kept so an existing subscription can still be read.
    ("agency", "monthly"): "razorpay_plan_agency_monthly",
    ("agency", "annual"): "razorpay_plan_agency_annual",
    # Agency slabs (AGENCY_MODE_BUILD_PLAN.md §12).
    ("agency_studio", "monthly"): "razorpay_plan_agency_studio_monthly",
    ("agency_studio", "annual"): "razorpay_plan_agency_studio_annual",
    ("agency_pro", "monthly"): "razorpay_plan_agency_pro_monthly",
    ("agency_pro", "annual"): "razorpay_plan_agency_pro_annual",
    ("agency_network", "monthly"): "razorpay_plan_agency_network_monthly",
    ("agency_network", "annual"): "razorpay_plan_agency_network_annual",
    # Freemium "Audit Unlock" — monthly only.
    ("audit", "monthly"): "razorpay_plan_audit_monthly",
}

VALID_TIERS = {
    "starter", "pro", "audit",
    "agency",  # legacy
    "agency_studio", "agency_pro", "agency_network",
}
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


def create_subscription(
    tier: str,
    period: str,
    customer_id: str | None,
    notes: dict,
    offer_id: str | None = None,
) -> dict:
    """Create a Razorpay subscription for the chosen plan. Returns the raw subscription.

    `offer_id` (a Razorpay Offer id, offer_xxx) attaches a coupon discount — the
    offer is what actually reduces the charge on Razorpay's side.
    """
    plan_id = plan_id_for(tier, period)
    payload: dict = {
        "plan_id": plan_id,
        "total_count": _TOTAL_COUNT.get(period, 120),
        "customer_notify": 1,
        "notes": notes,
    }
    if customer_id:
        payload["customer_id"] = customer_id
    if offer_id:
        payload["offer_id"] = offer_id
    sub = _client().subscription.create(payload)
    logger.info("razorpay subscription created", subscription_id=sub.get("id"),
                tier=tier, period=period, offer_id=offer_id or None)
    return sub


def addon_plan_id(kind: str) -> str:
    """Razorpay plan id for a recurring add-on kind (extra_sites / extra_seats)."""
    from modules.billing.addons import RECURRING

    spec = RECURRING.get(kind)
    if spec is None:
        raise BillingConfigError(f"Unknown add-on {kind}")
    plan_id = getattr(settings, spec["setting"], "")
    if not plan_id:
        raise BillingConfigError(f"No Razorpay plan id configured for add-on {kind}")
    return plan_id


def create_addon_subscription(
    kind: str, quantity: int, customer_id: str | None, notes: dict,
) -> dict:
    """Subscribe to a per-unit add-on plan with `quantity` units.

    Quantity rather than one subscription per unit: Razorpay multiplies the
    plan amount by it, so five extra sites is one ₹11,795 line on the invoice
    instead of five identical ₹2,359 ones.
    """
    payload: dict = {
        "plan_id": addon_plan_id(kind),
        "total_count": _TOTAL_COUNT.get("monthly", 120),
        "quantity": quantity,
        "customer_notify": 1,
        "notes": notes,
    }
    if customer_id:
        payload["customer_id"] = customer_id
    sub = _client().subscription.create(payload)
    logger.info("razorpay addon subscription created", subscription_id=sub.get("id"),
                kind=kind, quantity=quantity)
    return sub


def create_order(amount_paise: int, receipt: str, notes: dict) -> dict:
    """A one-off charge (credit top-ups). Orders, not subscriptions: a pack is
    bought once and never renews, and a subscription that auto-charged for
    credits nobody asked for again would be a chargeback waiting to happen."""
    order = _client().order.create({
        "amount": amount_paise,
        "currency": "INR",
        "receipt": receipt[:40],      # Razorpay caps the receipt at 40 chars
        "payment_capture": 1,
        "notes": notes,
    })
    logger.info("razorpay order created", order_id=order.get("id"), amount=amount_paise)
    return order


def verify_order_signature(order_id: str, payment_id: str, signature: str) -> bool:
    """One-off payment verification. NOTE the message order is the reverse of
    the subscription one: `order_id|payment_id` here, `payment_id|subscription_id`
    there. Razorpay really does differ between the two, and getting it wrong
    fails every legitimate payment."""
    if not (order_id and payment_id and signature):
        return False
    expected = hmac.new(
        settings.razorpay_key_secret.encode(),
        f"{order_id}|{payment_id}".encode(),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature)


def fetch_order(order_id: str) -> dict:
    return _client().order.fetch(order_id)


def fetch_subscription(subscription_id: str) -> dict:
    return _client().subscription.fetch(subscription_id)


def cancel_subscription(subscription_id: str, cancel_at_cycle_end: bool = False) -> dict:
    return _client().subscription.cancel(
        subscription_id, {"cancel_at_cycle_end": 1 if cancel_at_cycle_end else 0}
    )


# Razorpay subscription states in which the subscription will NOT bill again.
TERMINAL_STATES = {"cancelled", "completed", "expired"}


def cancel_subscription_confirmed(subscription_id: str) -> bool:
    """Cancel a subscription and CONFIRM it can no longer bill.

    Returns True only when Razorpay reports a terminal state (cancelled/completed/
    expired) — either because the cancel succeeded or because the subscription was
    already terminal. Returns False on any unconfirmed outcome (network error,
    unexpected state) so the caller does NOT assume billing stopped and can flag
    the row for a later reconciliation retry. This is the safety-critical guard
    against a superseded plan continuing to charge after an upgrade.
    """
    if not subscription_id:
        return False
    try:
        res = cancel_subscription(subscription_id)  # immediate (not at cycle end)
        if isinstance(res, dict) and res.get("status") in TERMINAL_STATES:
            return True
    except Exception as exc:  # noqa: BLE001 — verify the real state below before giving up
        logger.warning("razorpay cancel raised; verifying current state",
                       subscription_id=subscription_id, error=str(exc))
    # Verify by fetching — covers 'already cancelled' (cancel raises) and the rare
    # case where the cancel response body wasn't terminal.
    try:
        cur = fetch_subscription(subscription_id)
        return isinstance(cur, dict) and cur.get("status") in TERMINAL_STATES
    except Exception as exc:  # noqa: BLE001 — unconfirmed; caller will retry later
        logger.warning("razorpay fetch-after-cancel failed",
                       subscription_id=subscription_id, error=str(exc))
        return False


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
