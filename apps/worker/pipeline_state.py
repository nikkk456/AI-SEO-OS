"""
Pipeline stage state helpers for the post-crawl auto-chain.

Single source of truth for "what stage is this website's pipeline at":
    analysis → authority → gaps → links → strategy → planning

Two mechanisms work together:
  1. pipeline_runs rows  — durable per-(website, stage) status the API reads
     (pipeline-status endpoint, /resume dedupe guards).
  2. Redis stage locks   — runtime guarantee that even if a stage gets queued
     twice (e.g. a stale /resume call racing the auto-chain), only ONE task
     body executes; the duplicate exits without running or chaining further.

Every chain task follows the same shape:

    token = acquire_stage_lock(website_id, "authority")
    if token is None:
        return {"status": "skipped_duplicate"}
    mark_stage(engine, website_id, "authority", "in_progress")
    try:
        ...work...
        mark_stage(engine, website_id, "authority", "completed")
        trigger_stage(engine, website_id, "gaps")
    except Exception as exc:
        mark_stage(engine, website_id, "authority", "failed", error=str(exc))
        raise
    finally:
        release_stage_lock(website_id, "authority", token)
"""

import uuid as _uuid
from datetime import datetime, timezone

import redis as _redis_lib
from sqlalchemy import create_engine
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import PipelineRun
from core.logging import get_logger

logger = get_logger(__name__)

# Per-stage lock TTLs (seconds) — abandoned-lock expiry if a worker dies hard.
_LOCK_TTLS: dict[str, int] = {
    "analysis": 3600,   # chunking + LLM calls can run long on big sites
    "authority": 1800,
    "gaps": 1800,
    "links": 1800,
    "strategy": 1800,
    "planning": 1800,
}
_DEFAULT_TTL = 1800

# stage -> (dotted task name, queue). Dispatched via send_task so this module
# never imports the task modules (avoids circular imports).
STAGE_TASKS: dict[str, tuple[str, str]] = {
    "analysis":  ("apps.worker.tasks.analyze.start_analysis", "analysis"),
    "authority": ("apps.worker.tasks.authority.compute_authority_scores", "authority"),
    "gaps":      ("apps.worker.tasks.gaps.detect_content_gaps", "gaps"),
    "links":     ("apps.worker.tasks.links.analyze_internal_links", "links"),
    "strategy":  ("apps.worker.tasks.strategy.generate_seo_strategy", "strategy"),
    "planning":  ("apps.worker.tasks.planning.generate_content_plan", "strategy"),
}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def mark_stage(
    engine,
    website_id: str,
    stage: str,
    status: str,
    error: str | None = None,
) -> None:
    """Upsert the (website, stage) row. Never raises — state tracking must not
    take down the pipeline itself."""
    try:
        now = _now()
        values: dict = {
            "id": _uuid.uuid4(),
            "website_id": _uuid.UUID(website_id),
            "stage": stage,
            "status": status,
            "error_message": (error or "")[:2000] if error else None,
            "updated_at": now,
        }
        if status == "in_progress":
            values["started_at"] = now
            values["finished_at"] = None
        elif status in ("completed", "failed", "skipped"):
            values["finished_at"] = now
        elif status == "queued":
            values["started_at"] = None
            values["finished_at"] = None

        update_cols = {k: v for k, v in values.items() if k not in ("id", "website_id", "stage")}

        own_engine = engine is None
        if own_engine:
            engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
        try:
            with Session(engine) as session:
                stmt = pg_insert(PipelineRun).values(**values).on_conflict_do_update(
                    constraint="uq_pipeline_run_website_stage",
                    set_=update_cols,
                )
                session.execute(stmt)
                session.commit()
        finally:
            if own_engine:
                engine.dispose()
    except Exception as exc:  # pragma: no cover — best-effort tracking
        logger.warning(
            "mark_stage failed (non-fatal)",
            website_id=website_id, stage=stage, status=status, error=str(exc),
        )


def acquire_stage_lock(website_id: str, stage: str) -> str | None:
    """Try to take the per-(website, stage) execution lock. Returns a token to
    pass to release_stage_lock, or None if another run holds it."""
    try:
        r = _redis_lib.from_url(settings.redis_url)
        token = _uuid.uuid4().hex
        ttl = _LOCK_TTLS.get(stage, _DEFAULT_TTL)
        if r.set(f"lock:pipeline:{stage}:{website_id}", token, nx=True, ex=ttl):
            return token
        return None
    except Exception as exc:  # Redis down → fail open (run the task)
        logger.warning("stage lock acquire failed — proceeding unlocked", error=str(exc))
        return "unlocked"


def release_stage_lock(website_id: str, stage: str, token: str | None) -> None:
    """Release the lock only if we still own it (token match)."""
    if not token or token == "unlocked":
        return
    try:
        r = _redis_lib.from_url(settings.redis_url)
        key = f"lock:pipeline:{stage}:{website_id}"
        # Compare-and-delete; tiny race window is acceptable (TTL backstops).
        current = r.get(key)
        if current is not None and current.decode() == token:
            r.delete(key)
    except Exception:
        pass  # TTL will expire it


def trigger_stage(engine, website_id: str, stage: str) -> None:
    """Mark the stage queued and dispatch its Celery task."""
    from apps.worker.celery_app import celery_app

    task_name, queue = STAGE_TASKS[stage]
    mark_stage(engine, website_id, stage, "queued")
    celery_app.send_task(task_name, args=[website_id], queue=queue)
    logger.info("Pipeline stage queued", website_id=website_id, stage=stage)


# ---------------------------------------------------------------------------
# Tier-gated chaining (freemium)
# ---------------------------------------------------------------------------

# Ordered pipeline + the minimum tier each stage requires. The chain stops (and
# remaining stages are marked "skipped") at the first stage the account's tier
# can't reach — so a free account ends after `analysis`, and an Audit-Unlock
# account ends after `gaps`. Keep in sync with FEATURE_MIN_TIER in
# modules/billing/entitlements.py.
PIPELINE_ORDER: tuple[str, ...] = (
    "analysis", "authority", "gaps", "links", "strategy", "planning",
)
STAGE_MIN_TIER: dict[str, str] = {
    "analysis": "free",
    "authority": "audit",
    "gaps": "audit",
    "links": "starter",
    "strategy": "starter",
    "planning": "starter",
}


def _website_effective_tier(website_id: str) -> str:
    """Resolve a website owner's effective tier (sync). Defaults to `free` on any
    lookup failure — fail closed, never over-grant paid work."""
    from modules.billing.entitlements import resolve_tier

    try:
        engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
        try:
            with Session(engine) as session:
                row = session.execute(
                    select_user_for_website(website_id)
                ).first()
                if not row:
                    return "free"
                plan_tier, sub_status = row
                return resolve_tier(plan_tier, sub_status)
        finally:
            engine.dispose()
    except Exception as exc:  # pragma: no cover — fail closed
        logger.warning("tier lookup failed — defaulting to free",
                       website_id=website_id, error=str(exc))
        return "free"


def select_user_for_website(website_id: str):
    """SELECT (plan_tier, subscription_status) governing this website.

    Read from the website's ORGANIZATION, which is what is billed. Joining
    through `websites.user_id` instead would be wrong on an agency account —
    that column records whoever happened to add the site, not the payer, and it
    is dropped entirely in Migration C.

    The name is kept because callers and tests reference it; it now returns the
    org's plan rather than a user's.
    """
    from sqlalchemy import select as _select
    from core.database.models import Organization, Website

    return (
        _select(Organization.plan_tier, Organization.subscription_status)
        .join(Website, Website.org_id == Organization.id)
        .where(Website.id == _uuid.UUID(website_id))
        .limit(1)
    )


def website_tier(session, website_id: str) -> str:
    """Effective plan tier governing this website, read from its ORGANIZATION.

    The one definition for the worker. Joining through `websites.user_id` to a
    User row instead is wrong on any agency account: that column records who
    ADDED the site, not who pays, and an agency's plan is deliberately never
    mirrored onto member user rows — so the row reads "free" and the site gets
    the free treatment the agency already paid not to have.

    Fails closed to "free" when nothing can be resolved: over-granting paid work
    costs money, under-granting is visible and fixable.
    """
    from modules.billing.entitlements import resolve_tier

    row = session.execute(select_user_for_website(website_id)).first()
    if not row:
        return "free"
    return resolve_tier(row[0], row[1])


def chain_stage(engine, website_id: str, next_stage: str) -> None:
    """Trigger `next_stage` only if the account's tier reaches it; otherwise mark
    it and every later stage `skipped` so the pipeline ends cleanly (the loader
    won't hang waiting on stages that will never run)."""
    from modules.billing.entitlements import tier_rank

    from modules.billing.entitlements import TIER_RANK

    tier = _website_effective_tier(website_id)

    # An unknown tier silently resolves to rank 0 — i.e. "free" — and quietly
    # skips every paid stage. That is exactly how a stale worker process (one
    # started before a new tier was added to TIER_RANK) degraded every agency
    # client to a free-tier analysis with no error anywhere. Fail LOUD instead:
    # the pipeline still proceeds on the safe side, but the cause is in the log
    # rather than invisible.
    if tier not in TIER_RANK:
        logger.error(
            "UNKNOWN TIER — treating as free. This usually means the worker is "
            "running older code than the database (restart the worker).",
            website_id=website_id, tier=tier, known_tiers=sorted(TIER_RANK),
        )

    required = STAGE_MIN_TIER.get(next_stage, "free")
    if tier_rank(tier) >= tier_rank(required):
        trigger_stage(engine, website_id, next_stage)
        return

    idx = PIPELINE_ORDER.index(next_stage) if next_stage in PIPELINE_ORDER else 0
    for st in PIPELINE_ORDER[idx:]:
        mark_stage(engine, website_id, st, "skipped")
    logger.info(
        "Pipeline gated by tier", website_id=website_id,
        stopped_before=next_stage, tier=tier,
    )
    # The tier just hit its terminal stage — the analysis the account is entitled
    # to is complete, so this is the moment to notify the user.
    notify_pipeline_complete(engine, website_id)

    # Free accounts never reach the `gaps` stage (where audit/paid tiers get their
    # visibility run) and are excluded from the weekly sweep — so this terminal
    # point is their ONE and ONLY shot at an AI Visibility snapshot. Fire it now,
    # exactly once, at registration-time analysis.
    if tier == "free":
        enqueue_free_visibility_once(website_id)


def _latest_crawl_job(session, website_id: str):
    """Most recent crawl_job row for the website (the run that just finished)."""
    from sqlalchemy import select as _select
    from core.database.models import CrawlJob

    return session.execute(
        _select(CrawlJob)
        .where(CrawlJob.website_id == _uuid.UUID(website_id))
        .order_by(CrawlJob.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()


def notify_pipeline_complete(engine, website_id: str) -> bool:
    """Notify the user that their analysis is done — email always, plus Web Push
    to every browser they enabled. Best-effort; never raises.

    Called at every pipeline terminal point (tier-gated stop in `chain_stage`,
    and natural completion in the planning task). The notification body is chosen
    by how the run was triggered — `initial` (first sign-up), `manual` (requested
    re-crawl) or `auto` (scheduled re-crawl) — read off the latest crawl_job.

    Idempotency is per-run via ``crawl_jobs.notified_at`` (NOT per-account) so a
    re-crawl notifies again, while the planning end + tier-gated stop can't both
    fire for one run. ``users.welcome_email_sent_at`` is still stamped on the
    first run for back-compat.
    """
    from datetime import datetime, timezone
    from sqlalchemy import select as _select

    from core.database.models import PushSubscription, User, Website

    try:
        own_engine = engine is None
        if own_engine:
            engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
        try:
            with Session(engine) as session:
                row = session.execute(
                    _select(User, Website.domain)
                    .join(Website, Website.user_id == User.id)
                    .where(Website.id == _uuid.UUID(website_id))
                    .limit(1)
                ).first()
                if row is None:
                    return False
                user, domain = row

                crawl_job = _latest_crawl_job(session, website_id)
                if crawl_job is not None and crawl_job.notified_at is not None:
                    return False  # this run was already notified
                run_type = (crawl_job.trigger if crawl_job is not None else "initial") or "initial"

                from modules.notifications import (
                    EmailError, send_email, send_web_push, templates,
                )

                dashboard_url = f"{settings.public_origin}/dashboard"
                now = datetime.now(timezone.utc)

                # 1) Email — always, regardless of push opt-in (decision: email + push).
                subject, html, text = templates.completion_email(
                    run_type, user.company_name, domain, dashboard_url
                )
                try:
                    send_email(user.email, subject, html, text=text, to_name=user.company_name)
                except EmailError as exc:
                    logger.warning("Completion email send failed (non-fatal)",
                                   website_id=website_id, error=str(exc))

                # 2) Web Push — to every browser the user opted in on. Prune dead subs.
                push_payload = templates.completion_push(run_type, domain, dashboard_url)
                subs = session.execute(
                    _select(PushSubscription).where(PushSubscription.user_id == user.id)
                ).scalars().all()
                pushed = 0
                for sub in subs:
                    result = send_web_push(
                        endpoint=sub.endpoint, p256dh=sub.p256dh, auth=sub.auth,
                        payload=push_payload,
                    )
                    if result == "ok":
                        sub.last_used_at = now
                        pushed += 1
                    elif result == "gone":
                        session.delete(sub)  # expired/unsubscribed at the browser

                # 3) Stamp the per-run guard (and the legacy per-account guard on first run).
                if crawl_job is not None:
                    crawl_job.notified_at = now
                if run_type == "initial" and user.welcome_email_sent_at is None:
                    user.welcome_email_sent_at = now
                session.commit()

                logger.info("Pipeline-complete notification sent",
                            website_id=website_id, run_type=run_type,
                            email=user.email, push_count=pushed, subs=len(subs))
                return True
        finally:
            if own_engine:
                engine.dispose()
    except Exception as exc:  # pragma: no cover — best-effort; never block pipeline
        logger.warning("notify_pipeline_complete failed (non-fatal)",
                       website_id=website_id, error=str(exc))
        return False


# Back-compat alias — older call sites / imports used this name.
def maybe_send_welcome_email(engine, website_id: str) -> bool:
    return notify_pipeline_complete(engine, website_id)


# Razorpay states that count as a live (paying) subscription. Mirrors
# billing.py:_ACTIVE_STATES — kept inline to avoid the worker importing the API.
_LIVE_SUB_STATES = ("authenticated", "active", "charged")


def enqueue_audit_visibility_if_due(website_id: str) -> bool:
    """Fire ONE AI Visibility run for an Audit-Unlock account, at most once per
    billing period (subscriptions.ai_visibility_last_run_at is the guard).

    The answer-engine sweep is the only expensive external call in the product,
    so it is delivered exactly once per paid period — never for free accounts.
    No-op for non-`audit` tiers (starter+ get visibility via the weekly beat).
    Returns True if a run was enqueued.
    """
    from datetime import datetime, timezone
    from sqlalchemy import select as _select

    from core.database.models import User, Website, Subscription

    try:
        engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
        try:
            with Session(engine) as s:
                # Tier from the ORGANIZATION (see website_tier); the user row
                # is only used to find the subscription that carries the guard.
                if website_tier(s, website_id) != "audit":
                    return False
                user = s.execute(
                    _select(User).join(Website, Website.user_id == User.id)
                    .where(Website.id == _uuid.UUID(website_id)).limit(1)
                ).scalar_one_or_none()
                if user is None:
                    return False
                sub = s.execute(
                    _select(Subscription)
                    .where(Subscription.user_id == user.id,
                           Subscription.status.in_(_LIVE_SUB_STATES))
                    .order_by(Subscription.created_at.desc()).limit(1)
                ).scalar_one_or_none()
                if sub is None or sub.ai_visibility_last_run_at is not None:
                    return False  # already used this period
                sub.ai_visibility_last_run_at = datetime.now(timezone.utc)
                s.commit()
        finally:
            engine.dispose()
    except Exception as exc:  # pragma: no cover — best-effort; never block the pipeline
        logger.warning("enqueue_audit_visibility_if_due failed",
                       website_id=website_id, error=str(exc))
        return False

    from apps.worker.tasks.ai_visibility import run_ai_visibility
    run_ai_visibility.delay(website_id)
    logger.info("Audit-tier AI Visibility run enqueued (once per period)", website_id=website_id)
    return True


def enqueue_free_visibility_once(website_id: str) -> bool:
    """Fire ONE AI Visibility run for a FREE account, exactly once — ever.

    Free accounts get a single visibility snapshot at registration-time analysis
    (this is their terminal stage) and are deliberately excluded from the weekly
    re-run sweep — engine calls are the only expensive external cost, so a free
    account never re-runs. The guard is the existence of any prior run for the
    website (free accounts have no Subscription row to stamp), which also stops a
    14-day auto re-crawl from re-triggering it. Returns True if a run was enqueued.
    """
    from sqlalchemy import select as _select

    from core.database.models import AIVisibilityRun, User, Website

    try:
        engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
        try:
            with Session(engine) as s:
                if website_tier(s, website_id) != "free":
                    return False  # only free accounts get the one-time run here
                existing = s.execute(
                    _select(AIVisibilityRun.id)
                    .where(AIVisibilityRun.website_id == _uuid.UUID(website_id))
                    .limit(1)
                ).scalar_one_or_none()
                if existing is not None:
                    return False  # already ran once — never again for free
        finally:
            engine.dispose()
    except Exception as exc:  # pragma: no cover — best-effort; never block the pipeline
        logger.warning("enqueue_free_visibility_once failed",
                       website_id=website_id, error=str(exc))
        return False

    from apps.worker.tasks.ai_visibility import run_ai_visibility
    run_ai_visibility.delay(website_id)
    logger.info("Free-tier AI Visibility run enqueued (one-time, at registration)",
                website_id=website_id)
    return True
