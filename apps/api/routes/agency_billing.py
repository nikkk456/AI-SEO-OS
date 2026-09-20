"""
Agency billing — plan, usage meters, add-ons and top-ups.

GET    /api/v1/agency/billing                  — everything the screen renders
POST   /api/v1/agency/billing/addons           — buy extra sites / seats (recurring)
POST   /api/v1/agency/billing/addons/verify    — activate after Checkout
DELETE /api/v1/agency/billing/addons/{id}      — stop one at its cycle end
POST   /api/v1/agency/billing/credits          — buy an article / pitch top-up (one-off)
POST   /api/v1/agency/billing/credits/verify   — grant after Checkout

Three rules this module exists to keep:

1. **Only `billing` may spend.** Everything here puts money on the agency's
   card, so every mutation is behind `require_capability(CAP_BILLING)` — owner
   only. Reading the screen needs no such right: a team lead should be able to
   see how much of the month's articles are left without being able to buy.

2. **Capacity is granted by PAYMENT, never by the request.** A row is written
   in `created` and only becomes live once Razorpay confirms — via the client's
   signed verify callback or the webhook, whichever lands first. Both paths are
   idempotent, so a replayed webhook cannot grant a second time.

3. **Nothing here takes an org id.** The server resolves the organization from
   the session, exactly like the rest of `/api/v1/agency/...` — an id in the
   URL is an id someone can change, and this one bills a card.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.access import AccessContext
from apps.api.routes.agency import require_agency, require_capability
from core.config import settings
from core.database import get_db
from core.database.models import (
    ADDON_LIVE_STATES,
    OrgAddon,
    OrgCreditPurchase,
    Subscription,
)
from core.logging import get_logger
from modules.agency import permissions
from modules.billing import addons as addons_svc
from modules.billing import quotas, razorpay_client

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/agency/billing", tags=["agency-billing"])

#: Razorpay states in which a subscription is paid and live.
_LIVE = set(ADDON_LIVE_STATES)


class AddonRequest(BaseModel):
    kind: str            # extra_sites | extra_seats
    quantity: int = 1


class AddonVerifyRequest(BaseModel):
    razorpay_payment_id: str
    razorpay_subscription_id: str
    razorpay_signature: str


class CreditsRequest(BaseModel):
    metric: str          # articles | pitch_audits
    packs: int = 1


class CreditsVerifyRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


@router.get("")
async def get_billing(
    ctx: AccessContext = Depends(require_agency("agency_portfolio")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Plan, renewal date, pooled usage, add-ons, credits and receipts."""
    subscription = (await db.execute(
        select(Subscription)
        .where(Subscription.org_id == ctx.org_id)
        .order_by(Subscription.created_at.desc())
        .limit(1)
    )).scalar_one_or_none()

    return {
        "plan": {
            "tier": ctx.tier,
            "status": ctx.org.subscription_status if ctx.org else None,
            "billing_period": subscription.billing_period if subscription else None,
            "current_period_end": (
                subscription.current_period_end.isoformat()
                if subscription and subscription.current_period_end else None
            ),
            "subscription_id": subscription.razorpay_subscription_id if subscription else None,
        },
        "limits": {
            "websites": await addons_svc.site_limit(db, ctx.org_id, ctx.tier),
            "seats": await addons_svc.seat_limit(db, ctx.org_id, ctx.tier),
        },
        "usage": await quotas.summary(db, ctx.org_id, ctx.tier),
        "addons": await addons_svc.list_addons(db, ctx.org_id),
        "credits": await addons_svc.balances(db, ctx.org_id),
        "purchases": await addons_svc.list_purchases(db, ctx.org_id),
        "catalogue": addons_svc.catalogue(),
        # UI only — the endpoints below enforce it server-side.
        "can_buy": ctx.is_admin or permissions.can(ctx.role, permissions.CAP_BILLING),
        "razorpay_key_id": settings.razorpay_key_id,
    }


async def _customer_id(db: AsyncSession, ctx: AccessContext) -> str | None:
    """Reuse the org's existing Razorpay customer so purchases group together."""
    row = (await db.execute(
        select(Subscription.razorpay_customer_id)
        .where(Subscription.org_id == ctx.org_id,
               Subscription.razorpay_customer_id.isnot(None))
        .order_by(Subscription.created_at.desc())
        .limit(1)
    )).scalar_one_or_none()
    if row:
        return row
    if ctx.user is None:
        return None
    return razorpay_client.create_customer(
        ctx.org.name if ctx.org else ctx.user.company_name, ctx.user.email
    )


@router.post("/addons", status_code=201)
async def buy_addon(
    body: AddonRequest,
    ctx: AccessContext = Depends(
        require_capability(permissions.CAP_BILLING, "agency_portfolio")
    ),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Start checkout for extra sites or seats. Capacity arrives on payment."""
    try:
        spec = addons_svc.validate_recurring(body.kind, body.quantity)
    except addons_svc.AddonError as exc:
        raise HTTPException(status_code=422, detail=exc.as_detail())

    customer_id = await _customer_id(db, ctx)
    try:
        rzp = razorpay_client.create_addon_subscription(
            body.kind, body.quantity, customer_id,
            notes={"org_id": str(ctx.org_id), "addon": body.kind,
                   "quantity": str(body.quantity)},
        )
    except razorpay_client.BillingConfigError as exc:
        logger.error("Add-on plan not configured", kind=body.kind, error=str(exc))
        raise HTTPException(status_code=503, detail="Add-ons are not available right now")
    except Exception as exc:  # noqa: BLE001 — network / Razorpay API error
        logger.error("Add-on subscription create failed", kind=body.kind, error=str(exc))
        raise HTTPException(status_code=502, detail="Could not start checkout. Please try again.")

    addon = OrgAddon(
        org_id=ctx.org_id,
        kind=body.kind,
        quantity=body.quantity,
        razorpay_customer_id=customer_id,
        razorpay_subscription_id=rzp["id"],
        # NOT live yet: capacity is granted by payment, never by asking.
        status=rzp.get("status", "created"),
    )
    db.add(addon)
    await db.commit()

    return {
        "addon_id": str(addon.id),
        "subscription_id": rzp["id"],
        "razorpay_key_id": settings.razorpay_key_id,
        "monthly_gross": addons_svc.gross_rupees(spec["price_ex_gst"]) * body.quantity,
    }


@router.post("/addons/verify")
async def verify_addon(
    body: AddonVerifyRequest,
    ctx: AccessContext = Depends(
        require_capability(permissions.CAP_BILLING, "agency_portfolio")
    ),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Client callback after Checkout — signature-verified, then capacity is live."""
    if not razorpay_client.verify_payment_signature(
        body.razorpay_payment_id, body.razorpay_subscription_id, body.razorpay_signature
    ):
        raise HTTPException(status_code=400, detail="Payment verification failed")

    addon = (await db.execute(
        select(OrgAddon).where(
            OrgAddon.razorpay_subscription_id == body.razorpay_subscription_id,
            OrgAddon.org_id == ctx.org_id,
        )
    )).scalar_one_or_none()
    if addon is None:
        raise HTTPException(status_code=404, detail="Add-on not found")

    addon.status = "active"
    await db.commit()
    logger.info("Add-on activated", org_id=str(ctx.org_id), kind=addon.kind,
                quantity=addon.quantity)

    return {
        "status": "active",
        "kind": addon.kind,
        "quantity": addon.quantity,
        "limits": {
            "websites": await addons_svc.site_limit(db, ctx.org_id, ctx.tier),
            "seats": await addons_svc.seat_limit(db, ctx.org_id, ctx.tier),
        },
    }


@router.delete("/addons/{addon_id}")
async def cancel_addon(
    addon_id: uuid.UUID,
    ctx: AccessContext = Depends(
        require_capability(permissions.CAP_BILLING, "agency_portfolio")
    ),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Stop an add-on renewing. The capacity stays until the cycle ends —
    it is paid for, and taking it away early would strand sites over the cap."""
    addon = (await db.execute(
        select(OrgAddon).where(OrgAddon.id == addon_id, OrgAddon.org_id == ctx.org_id)
    )).scalar_one_or_none()
    if addon is None:
        raise HTTPException(status_code=404, detail="Add-on not found")
    if addon.cancel_requested_at is not None:
        return {"status": "already_cancelling",
                "current_period_end": addon.current_period_end.isoformat()
                if addon.current_period_end else None}

    # Durable intent BEFORE the external call: if this dies mid-cancel, the row
    # still says "stop this" rather than quietly renewing forever.
    addon.cancel_requested_at = datetime.now(timezone.utc)
    await db.commit()

    if addon.razorpay_subscription_id:
        try:
            razorpay_client.cancel_subscription(
                addon.razorpay_subscription_id, cancel_at_cycle_end=True
            )
        except Exception as exc:  # noqa: BLE001
            logger.error("Add-on cancel failed at Razorpay — intent recorded",
                         addon_id=str(addon.id), error=str(exc))
            raise HTTPException(
                status_code=502,
                detail="We recorded the cancellation but couldn't reach the payment "
                       "provider. It will be retried — check back shortly.",
            )
    await db.commit()
    return {
        "status": "cancelling",
        "current_period_end": addon.current_period_end.isoformat()
        if addon.current_period_end else None,
    }


@router.post("/credits", status_code=201)
async def buy_credits(
    body: CreditsRequest,
    ctx: AccessContext = Depends(
        require_capability(permissions.CAP_BILLING, "agency_portfolio")
    ),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Start checkout for a one-off top-up pack (articles / pitch audits)."""
    try:
        spec = addons_svc.validate_pack(body.metric, body.packs)
    except addons_svc.AddonError as exc:
        raise HTTPException(status_code=422, detail=exc.as_detail())

    units = spec["units_per_pack"] * body.packs
    amount_paise = addons_svc.gross_rupees(spec["price_ex_gst"]) * body.packs * 100

    purchase = OrgCreditPurchase(
        org_id=ctx.org_id, metric=body.metric, packs=body.packs, units=units,
        amount_paise=amount_paise, purchased_by=ctx.user_id,
    )
    db.add(purchase)
    await db.flush()

    try:
        order = razorpay_client.create_order(
            amount_paise,
            receipt=f"credits-{purchase.id.hex[:20]}",
            notes={"org_id": str(ctx.org_id), "metric": body.metric,
                   "units": str(units)},
        )
    except razorpay_client.BillingConfigError as exc:
        logger.error("Razorpay not configured for credits", error=str(exc))
        raise HTTPException(status_code=503, detail="Top-ups are not available right now")
    except Exception as exc:  # noqa: BLE001
        logger.error("Credit order create failed", metric=body.metric, error=str(exc))
        raise HTTPException(status_code=502, detail="Could not start checkout. Please try again.")

    purchase.razorpay_order_id = order["id"]
    await db.commit()

    return {
        "purchase_id": str(purchase.id),
        "order_id": order["id"],
        "amount": amount_paise,
        "units": units,
        "razorpay_key_id": settings.razorpay_key_id,
    }


@router.post("/credits/verify")
async def verify_credits(
    body: CreditsVerifyRequest,
    ctx: AccessContext = Depends(
        require_capability(permissions.CAP_BILLING, "agency_portfolio")
    ),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Client callback after a one-off payment — credits land on the wallet.

    A one-off payment signs `order_id|payment_id`, the reverse of the
    subscription message. Granting is idempotent, so the webhook arriving later
    for the same payment adds nothing a second time.
    """
    if not razorpay_client.verify_order_signature(
        body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature
    ):
        raise HTTPException(status_code=400, detail="Payment verification failed")

    purchase = (await db.execute(
        select(OrgCreditPurchase).where(
            OrgCreditPurchase.razorpay_order_id == body.razorpay_order_id,
            OrgCreditPurchase.org_id == ctx.org_id,
        )
    )).scalar_one_or_none()
    if purchase is None:
        raise HTTPException(status_code=404, detail="Purchase not found")

    purchase.razorpay_payment_id = body.razorpay_payment_id
    granted = await addons_svc.grant_purchase(db, purchase)
    await db.commit()

    return {
        "status": "paid",
        "granted": granted,          # False if the webhook got here first
        "metric": purchase.metric,
        "units": purchase.units,
        "balance": await addons_svc.balance(db, ctx.org_id, purchase.metric),
    }
