"""
Billing routes — Razorpay Subscriptions activation.

POST /api/v1/billing/verify   — client callback after Checkout; verifies the
                                payment signature, activates the account, starts the crawl
POST /api/v1/billing/webhook  — Razorpay server webhook (source of truth for
                                renewals/failures); idempotent via payment_events
GET  /api/v1/billing/status   — current subscription status (frontend gating)

Activation is idempotent: the crawl is started exactly once, the first time the
account becomes active, whether that comes from /verify or the webhook.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.access import AccessContext, require_context
from apps.api.routes.auth import get_current_user
from modules.agency import permissions
from core.config import settings
from core.database import get_db
from core.database.models import (
    CrawlJob,
    OrgAddon,
    OrgCreditPurchase,
    Organization,
    CrawlStatus,
    PaymentEvent,
    PipelineRun,
    Subscription,
    User,
    Website,
)
from core.logging import get_logger
from core.database.models import KIND_PERSONAL
from modules.accounts import orgs as org_store
from modules.billing import addons as addons_svc
from modules.billing import coupons, razorpay_client
from modules.billing.entitlements import (
    org_tier,
    page_limit_for_tier,
    resolve_tier,
)

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/billing", tags=["billing"])

# Razorpay subscription states that mean the customer has paid/authorised and the
# account should be unlocked.
_ACTIVE_STATES = {"authenticated", "active", "charged"}
_DEAD_STATES = {"halted": "past_due", "cancelled": "cancelled", "completed": "cancelled", "expired": "cancelled"}


# ---------------------------------------------------------------------------
# Shared activation
# ---------------------------------------------------------------------------

async def _start_crawl_if_needed(
    db: AsyncSession, user_id: uuid.UUID, max_pages: int | None = None
) -> str | None:
    """Start the site crawl once, if the user's website has no completed crawl yet.

    `max_pages` caps the crawl for free signups (None = paid default).

    Takes the OLDEST website deterministically rather than
    `scalar_one_or_none()`, which RAISES the moment an account owns two — and
    an agency owner owns every client site their org added. That turned
    activation into a 500 for exactly the customer who had just paid.
    """
    website = (await db.execute(
        select(Website)
        .where(Website.user_id == user_id)
        .order_by(Website.created_at.asc())
        .limit(1)
    )).scalar_one_or_none()
    if website is None:
        return None

    existing = await db.execute(
        select(CrawlJob)
        .where(CrawlJob.website_id == website.id)
        .order_by(CrawlJob.created_at.desc())
        .limit(1)
    )
    last_job = existing.scalar_one_or_none()
    # A crawl is already done or in flight — don't queue another.
    if last_job and last_job.status in (CrawlStatus.COMPLETED, CrawlStatus.PENDING, CrawlStatus.IN_PROGRESS):
        return str(last_job.id)

    crawl_job = CrawlJob(
        website_id=website.id, org_id=website.org_id, status=CrawlStatus.PENDING
    )
    db.add(crawl_job)
    await db.commit()

    from apps.worker.tasks.crawl import start_crawl_job
    start_crawl_job.delay(str(crawl_job.id), str(website.id), website.root_url, max_pages)
    logger.info("Crawl started", website_id=str(website.id), user_id=str(user_id),
                max_pages=max_pages)
    return str(crawl_job.id)


async def _apply_subscription_state(
    db: AsyncSession,
    subscription: Subscription,
    rzp_status: str,
    current_end: int | None = None,
) -> dict:
    """Update the subscription + user from a Razorpay status; start/resume the
    pipeline on first activation and grant the period's AI Visibility run."""
    prior_period_end = subscription.current_period_end
    subscription.status = rzp_status
    if current_end:
        subscription.current_period_end = datetime.fromtimestamp(current_end, tz=timezone.utc)
    is_renewal = (
        prior_period_end is not None
        and subscription.current_period_end is not None
        and subscription.current_period_end > prior_period_end
    )

    user_result = await db.execute(select(User).where(User.id == subscription.user_id))
    user = user_result.scalar_one_or_none()
    if user is None:
        await db.commit()
        return {"activated": False, "crawl_job_id": None}

    crawl_job_id = None
    # "Gaining paid access" — true for a brand-new paid signup AND for a free
    # account upgrading to a paid tier. user.subscription_status alone is not
    # enough: free accounts are already stored as "active"/free.
    was_free = resolve_tier(user.plan_tier, user.subscription_status) == "free"

    if rzp_status in _ACTIVE_STATES:
        # The activated subscription is now the source of truth for the tier —
        # this is what makes a plan upgrade actually take effect. Billing state
        # lives on the ORGANIZATION now; set_plan writes it there and mirrors it
        # onto the user rows for the dual-write window. Never assign
        # user.plan_tier directly or the two copies drift.
        # The organization being paid for. `subscription.org_id` is set at
        # checkout and is the only correct answer on an agency account: the
        # buyer may also own a personal org, and activating the agency plan
        # must not upgrade their personal one (or vice versa).
        org = await _paying_org(db, subscription, user)
        if subscription.org_id is None:
            subscription.org_id = org.id
        await org_store.set_plan(
            db, org,
            plan_tier=subscription.plan_tier,
            subscription_status="active",
        )
        # Credit the coupon redemption exactly once, on first activation (so an
        # abandoned checkout never burns a use, and renewals don't re-count).
        credit_coupon_id = None
        if subscription.coupon_id and subscription.coupon_redeemed_at is None:
            subscription.coupon_redeemed_at = datetime.now(timezone.utc)
            credit_coupon_id = subscription.coupon_id
        await db.commit()
        if credit_coupon_id is not None:
            await coupons.redeem(db, credit_coupon_id)  # commits its own counter bump
        # Retire any *other* still-live subscription so an upgrade doesn't leave
        # the user paying for two plans at once. Idempotent + best-effort.
        await _cancel_other_subscriptions(
            db, user.id, keep_id=subscription.id, org_id=org.id,
        )
        if was_free and org.kind == KIND_PERSONAL:
            # Fresh signup → start the crawl (idempotent), capped to the new tier's
            # page limit. Free→paid upgrade → crawl already ran (idempotent no-op),
            # so resume the now-unlocked downstream stages.
            #
            # PERSONAL orgs only. An agency has no site of its own — it adds
            # client sites afterwards, and each one starts its own crawl when
            # it is added. Crawling "their" website here would either do
            # nothing or, worse, spend a client's crawl on whichever site
            # happened to be first.
            # Page cap from the ORG's plan (this branch is personal-org only,
            # where they agree — but the org stays the source of truth).
            crawl_job_id = await _start_crawl_if_needed(
                db, user.id, max_pages=page_limit_for_tier(org_tier(org))
            )
            await _resume_pipeline_if_analyzed(db, user.id)
        if is_renewal:
            await _grant_period_visibility_run(db, subscription, user.id)
        return {"activated": True, "crawl_job_id": crawl_job_id}

    if rzp_status in _DEAD_STATES:
        org = await _paying_org(db, subscription, user)
        await org_store.set_plan(
            db, org, subscription_status=_DEAD_STATES[rzp_status]
        )

    await db.commit()
    return {"activated": False, "crawl_job_id": None}


async def _paying_org(
    db: AsyncSession, subscription: Subscription, user: User
):
    """The organization this subscription pays for.

    Falls back to the buyer's personal org only for rows created before
    checkout carried an org (and for the plain single-site path, where they are
    the same thing).
    """
    if subscription.org_id is not None:
        org = await db.get(Organization, subscription.org_id)
        if org is not None:
            return org
    return await org_store.ensure_personal_org(db, user)


async def _resume_pipeline_if_analyzed(db: AsyncSession, user_id: uuid.UUID) -> None:
    """After a free→paid upgrade, re-run the FULL analysis.

    The free account ran a LITE analysis (rule-based scoring + business
    understanding only — see apps/worker/tasks/analyze.py), so the paid in-depth
    data (entities, topics, embeddings, readiness Phase 2) was never produced —
    and Phase 3 depends on it. We therefore re-trigger the `analysis` stage,
    which now runs in 'full' mode (the tier is paid) and auto-chains forward to
    authority → gaps → the AI-Visibility run. For a brand-new paid signup the
    crawl was just started and will trigger analysis itself, so we no-op."""
    # Oldest first, never scalar_one_or_none() — see _start_crawl_if_needed.
    website = (await db.execute(
        select(Website)
        .where(Website.user_id == user_id)
        .order_by(Website.created_at.asc())
        .limit(1)
    )).scalar_one_or_none()
    if website is None:
        return

    last_crawl = (
        await db.execute(
            select(CrawlJob)
            .where(CrawlJob.website_id == website.id)
            .order_by(CrawlJob.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if last_crawl is None or last_crawl.status != CrawlStatus.COMPLETED:
        return  # fresh signup — crawl→analysis chain handles the full run

    analysis = (
        await db.execute(
            select(PipelineRun).where(
                PipelineRun.website_id == website.id, PipelineRun.stage == "analysis"
            )
        )
    ).scalar_one_or_none()
    if analysis is not None and analysis.status in ("queued", "in_progress"):
        return  # already running — don't double-queue

    from apps.worker.pipeline_state import trigger_stage
    trigger_stage(None, str(website.id), "analysis")
    logger.info("Full analysis re-triggered after upgrade",
                website_id=str(website.id), user_id=str(user_id))


async def _grant_period_visibility_run(
    db: AsyncSession, subscription: Subscription, user_id: uuid.UUID
) -> None:
    """On renewal of an Audit-Unlock subscription, grant a fresh single AI
    Visibility run for the new billing period (reset the once-per-period stamp
    and enqueue one run)."""
    if subscription.plan_tier != "audit":
        return
    website_id = (
        await db.execute(select(Website.id).where(Website.user_id == user_id))
    ).scalar_one_or_none()
    if website_id is None:
        return
    subscription.ai_visibility_last_run_at = datetime.now(timezone.utc)
    await db.commit()
    from apps.worker.tasks.ai_visibility import run_ai_visibility
    run_ai_visibility.delay(str(website_id))
    logger.info("Renewal AI Visibility run granted", website_id=str(website_id))


async def _cancel_other_subscriptions(
    db: AsyncSession, user_id: uuid.UUID, keep_id: uuid.UUID,
    org_id: uuid.UUID | None = None,
) -> None:
    """Cancel every other live subscription for the user except `keep_id`.

    Scoped to ONE organization when `org_id` is given. An agency owner can
    legitimately pay for two things at once — their own single-site account and
    the agency — and cancelling across orgs would silently kill the plan they
    did not touch.

    Called after an upgrade activates the new plan so the previous plan stops
    billing. This is payment-critical: we must NOT leave a superseded plan
    charging the customer alongside the new one. So we:

      1. Stamp `cancel_requested_at` FIRST (durable intent), then commit — if the
         process dies mid-cancel, the reconciliation sweep still picks it up.
      2. Only set status="cancelled" once Razorpay CONFIRMS the subscription is
         terminal. If cancellation can't be confirmed, we leave the flag set and
         log an error; `reconcile_pending_cancellations` keeps retrying.
    """
    conditions = [
        Subscription.user_id == user_id,
        Subscription.id != keep_id,
        Subscription.status.in_(_ACTIVE_STATES | {"created"}),
    ]
    if org_id is not None:
        conditions.append(Subscription.org_id == org_id)
    others = await db.execute(select(Subscription).where(*conditions))
    for sub in others.scalars().all():
        if sub.cancel_requested_at is None:
            sub.cancel_requested_at = datetime.now(timezone.utc)
        await db.commit()  # persist intent before the external call

        if razorpay_client.cancel_subscription_confirmed(sub.razorpay_subscription_id):
            sub.status = "cancelled"
            sub.cancel_requested_at = None
            logger.info("Superseded subscription cancelled",
                        subscription_id=sub.razorpay_subscription_id, user_id=str(user_id))
        else:
            # NOT confirmed dead at Razorpay — do NOT mark it cancelled (that would
            # hide a still-billing plan). Leave the flag; the sweep will retry.
            logger.error(
                "Superseded subscription NOT confirmed cancelled — flagged for reconciliation",
                subscription_id=sub.razorpay_subscription_id, user_id=str(user_id),
            )
        await db.commit()


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class VerifyRequest(BaseModel):
    razorpay_payment_id: str
    razorpay_subscription_id: str
    razorpay_signature: str


class SubscribeRequest(BaseModel):
    plan_tier: str        # starter | pro | agency
    billing_period: str   # monthly | annual
    coupon_code: str | None = None  # optional discount code → Razorpay offer


class ValidateCouponRequest(BaseModel):
    code: str
    plan_tier: str
    billing_period: str


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/subscribe")
async def subscribe(
    body: SubscribeRequest,
    current_user: User = Depends(get_current_user),
    ctx: AccessContext = Depends(require_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Create a new Razorpay subscription for an existing, logged-in user.

    This powers in-dashboard plan upgrades/changes. It mirrors the subscription
    half of /auth/register (no new account, no new crawl): the frontend then
    runs Razorpay Checkout and calls /billing/verify, which activates the new
    plan, syncs the org's tier, and cancels the previous subscription.

    The purchase is attached to the organization the caller is ACTING IN, and
    only a role holding `billing` may make it. Both matter once one login can
    reach several workspaces: without the org, an agency owner upgrading the
    agency would silently upgrade whichever org happened to be resolved; without
    the role check, any member could put a plan change on the agency's card.
    """
    if ctx.org is not None and not ctx.is_admin:
        if not permissions.can(ctx.role, permissions.CAP_BILLING):
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "insufficient_role",
                    "required": permissions.CAP_BILLING,
                    "your_role": ctx.role,
                    "message": "Only the workspace owner can change the plan.",
                },
            )
    tier = body.plan_tier.strip().lower()
    period = body.billing_period.strip().lower()
    if tier not in razorpay_client.VALID_TIERS:
        raise HTTPException(status_code=422, detail="Invalid plan tier")
    if period not in razorpay_client.VALID_PERIODS:
        raise HTTPException(status_code=422, detail="Invalid billing period")

    # Reuse the existing Razorpay customer id (from the latest subscription) so we
    # don't create a duplicate customer on every plan change. Scoped to the org
    # being paid for, so the "already on this plan" check below compares like
    # with like on an account that holds more than one workspace.
    latest_conditions = [Subscription.user_id == current_user.id]
    if ctx.org_id is not None:
        latest_conditions.append(Subscription.org_id == ctx.org_id)
    latest_result = await db.execute(
        select(Subscription)
        .where(*latest_conditions)
        .order_by(Subscription.created_at.desc())
        .limit(1)
    )
    latest = latest_result.scalar_one_or_none()

    # Nothing to do if they're already active on this exact plan. Gate on the
    # user's EFFECTIVE tier (what actually governs their access), not just the
    # latest subscription row — that row can be stale (an abandoned/cancelled
    # upgrade, or a downgrade to free) and would otherwise wrongly block a free
    # user from subscribing while a leftover paid row lingers.
    # The ORG's tier — what actually governs access — not the buyer's own row.
    current_effective = ctx.tier if ctx.org is not None else resolve_tier(
        current_user.plan_tier, current_user.subscription_status
    )
    if (
        current_effective == tier
        and latest is not None
        and latest.status in _ACTIVE_STATES
        and latest.plan_tier == tier
        and latest.billing_period == period
    ):
        raise HTTPException(status_code=409, detail="You are already on this plan")

    # Resolve an optional coupon → Razorpay offer (invalid code → 422 before any
    # Razorpay call).
    coupon = None
    if body.coupon_code:
        try:
            coupon = await coupons.validate_coupon(db, body.coupon_code, tier, period)
        except coupons.CouponError as exc:
            raise HTTPException(status_code=422, detail=str(exc))

    customer_id = latest.razorpay_customer_id if latest else None
    try:
        if not customer_id:
            customer_id = razorpay_client.create_customer(
                current_user.company_name, current_user.email
            )
        rzp_sub = razorpay_client.create_subscription(
            tier, period, customer_id,
            notes={"email": current_user.email, "company": current_user.company_name,
                   "upgrade": "true"},
            offer_id=coupon.offer_id if coupon else None,
        )
    except razorpay_client.BillingConfigError as exc:
        logger.error("Razorpay not configured for subscribe", error=str(exc))
        raise HTTPException(status_code=503, detail="Payments are not available right now")
    except Exception as exc:  # network / Razorpay API error
        # If the attached coupon/offer is what Razorpay rejected, say so clearly
        # so the user can remove it or pick an eligible plan (instead of a dead
        # "could not start checkout").
        reason = coupons.offer_rejection_message(exc) if coupon else None
        if reason:
            logger.warning("Coupon not applicable at checkout", code=coupon.code, tier=tier, reason=reason)
            raise HTTPException(
                status_code=422,
                detail=f'Coupon "{coupon.code}" can\'t be applied to the {tier.capitalize()} plan ({reason}). '
                       f'Remove the coupon or choose an eligible plan.',
            )
        logger.error("Razorpay subscription create failed (subscribe)", error=str(exc))
        raise HTTPException(status_code=502, detail="Could not start checkout. Please try again.")

    subscription = Subscription(
        user_id=current_user.id,
        org_id=ctx.org_id,
        plan_tier=tier,
        billing_period=period,
        razorpay_customer_id=customer_id,
        razorpay_subscription_id=rzp_sub["id"],
        status=rzp_sub.get("status", "created"),
        short_url=rzp_sub.get("short_url"),
        coupon_id=coupon.id if coupon else None,
        coupon_code=coupon.code if coupon else None,
    )
    db.add(subscription)
    await db.commit()

    logger.info(
        "Subscription created for upgrade",
        user_id=str(current_user.id), org_id=str(ctx.org_id or ""),
        subscription_id=rzp_sub["id"], tier=tier, period=period,
    )

    return {
        "subscription_id": rzp_sub["id"],
        "razorpay_key_id": settings.razorpay_key_id,
    }


@router.post("/validate-coupon")
async def validate_coupon_endpoint(
    body: ValidateCouponRequest,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Check a coupon code for a plan and return display info (no auth — used on
    the pre-auth signup form and the in-dashboard upgrade modal). The Razorpay
    offer id is never returned to the client."""
    tier = body.plan_tier.strip().lower()
    period = body.billing_period.strip().lower()
    try:
        view = await coupons.validate_coupon(db, body.code, tier, period)
    except coupons.CouponError as exc:
        return {"valid": False, "message": str(exc)}
    return view.display()


@router.post("/verify")
async def verify_payment(
    body: VerifyRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Client callback after Razorpay Checkout succeeds. Verifies signature locally
    (no public webhook needed) and unlocks the account."""
    if not razorpay_client.verify_payment_signature(
        body.razorpay_payment_id, body.razorpay_subscription_id, body.razorpay_signature
    ):
        raise HTTPException(status_code=400, detail="Payment verification failed")

    sub_result = await db.execute(
        select(Subscription).where(
            Subscription.razorpay_subscription_id == body.razorpay_subscription_id,
            Subscription.user_id == current_user.id,
        )
    )
    subscription = sub_result.scalar_one_or_none()
    if subscription is None:
        raise HTTPException(status_code=404, detail="Subscription not found")

    result = await _apply_subscription_state(db, subscription, "active")
    return {
        "status": "active",
        "subscription_status": "active",
        "crawl_job_id": result["crawl_job_id"],
        "message": "Payment verified. Your account is now active.",
    }


@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str = Header(default=""),
    x_razorpay_event_id: str = Header(default=""),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Razorpay server webhook — the source of truth for activations + renewals.

    Verifies the HMAC over the raw body, dedupes on the event id, and applies the
    subscription state. Always returns 200 for handled/duplicate events so Razorpay
    does not retry needlessly.
    """
    raw = await request.body()
    if not razorpay_client.verify_webhook_signature(raw, x_razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")

    import json
    try:
        event = json.loads(raw.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Malformed payload")

    event_type = event.get("event", "")
    event_id = x_razorpay_event_id or f"{event_type}:{event.get('created_at','')}"

    # Idempotency — record the event id first; if it already exists, we're done.
    existing = await db.execute(
        select(PaymentEvent).where(PaymentEvent.razorpay_event_id == event_id)
    )
    if existing.scalar_one_or_none():
        return {"status": "duplicate"}

    db.add(PaymentEvent(razorpay_event_id=event_id, event_type=event_type, payload=event))
    await db.commit()

    # One-off payments (credit top-ups) come through as order/payment events.
    if event_type in ("order.paid", "payment.captured"):
        return await _handle_one_off_payment(db, event, event_type)

    # Only subscription.* events matter beyond this point.
    sub_entity = (
        event.get("payload", {}).get("subscription", {}).get("entity", {})
    )
    rzp_sub_id = sub_entity.get("id")
    if not event_type.startswith("subscription.") or not rzp_sub_id:
        return {"status": "ignored"}

    sub_result = await db.execute(
        select(Subscription).where(Subscription.razorpay_subscription_id == rzp_sub_id)
    )
    subscription = sub_result.scalar_one_or_none()
    if subscription is None:
        # It may be an ADD-ON subscription (extra sites / seats), which lives in
        # its own table — the webhook is the reliable path for its renewals and
        # its eventual expiry, and capacity must follow that state.
        handled = await _apply_addon_state(db, rzp_sub_id, sub_entity)
        if handled:
            return {"status": "ok", "kind": "addon"}
        logger.warning("Webhook for unknown subscription", subscription_id=rzp_sub_id)
        return {"status": "unknown_subscription"}

    rzp_status = sub_entity.get("status", "")
    current_end = sub_entity.get("current_end")
    result = await _apply_subscription_state(db, subscription, rzp_status, current_end)
    logger.info(
        "Webhook processed", razorpay_event=event_type, subscription_id=rzp_sub_id,
        rzp_status=rzp_status, activated=result["activated"],
    )
    return {"status": "ok"}


async def _apply_addon_state(
    db: AsyncSession, rzp_sub_id: str, entity: dict
) -> bool:
    """Track an add-on subscription's Razorpay state. True if it was ours.

    Capacity is derived from `status` (see ADDON_LIVE_STATES), so an expired or
    halted add-on stops granting sites/seats the moment Razorpay says so —
    without us having to run a clock of our own.
    """
    addon = (await db.execute(
        select(OrgAddon).where(OrgAddon.razorpay_subscription_id == rzp_sub_id)
    )).scalar_one_or_none()
    if addon is None:
        return False

    addon.status = entity.get("status", addon.status)
    current_end = entity.get("current_end")
    if current_end:
        addon.current_period_end = datetime.fromtimestamp(current_end, tz=timezone.utc)
    await db.commit()
    logger.info("Add-on state applied", addon_id=str(addon.id),
                kind=addon.kind, status=addon.status)
    return True


async def _handle_one_off_payment(
    db: AsyncSession, event: dict, event_type: str
) -> dict:
    """Grant credits for a paid top-up order.

    The client's /credits/verify normally gets here first; this is the safety
    net for a closed tab or a failed callback. `grant_purchase` is idempotent,
    so whichever arrives second changes nothing.
    """
    payload = event.get("payload", {})
    order_id = (
        payload.get("order", {}).get("entity", {}).get("id")
        or payload.get("payment", {}).get("entity", {}).get("order_id")
    )
    if not order_id:
        return {"status": "ignored"}

    purchase = (await db.execute(
        select(OrgCreditPurchase).where(OrgCreditPurchase.razorpay_order_id == order_id)
    )).scalar_one_or_none()
    if purchase is None:
        return {"status": "unknown_order"}

    payment_id = payload.get("payment", {}).get("entity", {}).get("id")
    if payment_id and not purchase.razorpay_payment_id:
        purchase.razorpay_payment_id = payment_id
    granted = await addons_svc.grant_purchase(db, purchase)
    await db.commit()
    # NB: `event` is structlog's own message key — passing it as a field raises
    # TypeError and would 500 the webhook back to Razorpay.
    logger.info("One-off payment handled", razorpay_event=event_type,
                order_id=order_id, granted=granted)
    return {"status": "ok", "granted": granted}


@router.get("/status")
async def billing_status(
    current_user: User = Depends(get_current_user),
    ctx: AccessContext = Depends(require_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Current billing state for the session — used to gate the dashboard.

    Reports the ORGANIZATION's state, because that is what is billed. An
    agency's plan is deliberately never mirrored onto its members' user rows
    (orgs.set_plan), so reading the user row told a paid agency it had not paid.

    It also RECONCILES: if we think the plan is unpaid but Razorpay says the
    subscription is live, we apply that here. Two ordinary situations leave us
    behind otherwise — the payer closed the tab before the browser callback
    ran, and the webhook is not configured (RAZORPAY_WEBHOOK_SECRET unset means
    every webhook is rejected). Both end with money taken and the customer
    staring at "Activate your account", which is the worst screen we own.
    """
    conditions = [Subscription.user_id == current_user.id]
    if ctx.org_id is not None:
        conditions.append(Subscription.org_id == ctx.org_id)
    subscription = (await db.execute(
        select(Subscription).where(*conditions)
        .order_by(Subscription.created_at.desc()).limit(1)
    )).scalar_one_or_none()

    org = ctx.org
    status = org.subscription_status if org else current_user.subscription_status
    plan_tier = org.plan_tier if org else current_user.plan_tier

    if (
        status != "active"
        and subscription is not None
        and subscription.razorpay_subscription_id
        and subscription.status not in _ACTIVE_STATES
    ):
        reconciled = await _reconcile_with_razorpay(db, subscription, current_user)
        if reconciled:
            await db.refresh(current_user)
            if org is not None:
                await db.refresh(org)
            status = org.subscription_status if org else current_user.subscription_status
            plan_tier = org.plan_tier if org else current_user.plan_tier

    return {
        "subscription_status": status,
        "plan_tier": plan_tier,
        "billing_period": subscription.billing_period if subscription else None,
        "current_period_end": (
            subscription.current_period_end.isoformat()
            if subscription and subscription.current_period_end else None
        ),
        "subscription_id": subscription.razorpay_subscription_id if subscription else None,
        "razorpay_key_id": settings.razorpay_key_id,
    }


async def _reconcile_with_razorpay(
    db: AsyncSession, subscription: Subscription, user: User
) -> bool:
    """Ask Razorpay what really happened to this subscription, and apply it.

    Best-effort: a payment provider being unreachable must not break the
    status endpoint (the caller simply sees the state we already had).
    """
    try:
        remote = razorpay_client.fetch_subscription(subscription.razorpay_subscription_id)
    except Exception as exc:  # noqa: BLE001 — network / config / unknown id
        logger.warning("Could not reconcile subscription with Razorpay",
                       subscription_id=subscription.razorpay_subscription_id,
                       error=str(exc))
        return False

    remote_status = remote.get("status", "")
    if remote_status == subscription.status:
        return False

    logger.info("Reconciled subscription from Razorpay",
                subscription_id=subscription.razorpay_subscription_id,
                was=subscription.status, now=remote_status, user_id=str(user.id))
    await _apply_subscription_state(
        db, subscription, remote_status, remote.get("current_end")
    )
    return remote_status in _ACTIVE_STATES
