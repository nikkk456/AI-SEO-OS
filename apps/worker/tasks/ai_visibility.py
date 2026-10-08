"""
Celery tasks: AI Visibility tracking runs.

Triggered:
  - On-demand via POST /api/v1/websites/{id}/ai-visibility/run
  - Weekly via Celery Beat (configured in celery_app.py) for every PAID website
    that has completed business analysis — visibility trends only mean
    something when measured on a steady cadence. Free accounts are excluded from
    the weekly sweep; they get a single one-time snapshot at registration.

Each run asks the live answer engines (Perplexity / OpenAI web search /
Tavily) the website's query panel and stores measured citation results.
"""

import uuid

from apps.worker.celery_app import celery_app
from apps.worker.scheduling import VISIBILITY_WINDOW_MINUTES, stagger_seconds
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

_LOCK_TTL = 1800  # 30 min — a full panel × engines run can take several minutes


@celery_app.task(
    name="apps.worker.tasks.ai_visibility.run_ai_visibility",
    bind=True,
    max_retries=1,
)
def run_ai_visibility(self, website_id: str, rebuild_panel: bool = False) -> dict:
    """Run one AI-visibility tracking pass for a single website."""
    import redis as _redis_lib
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session

    r = _redis_lib.from_url(settings.redis_url)
    lock_key = f"lock:ai_visibility:{website_id}"
    acquired = r.set(lock_key, "1", nx=True, ex=_LOCK_TTL)
    if not acquired:
        logger.info("AI visibility run already in progress — skipping", website_id=website_id)
        return {"status": "skipped", "reason": "already running", "website_id": website_id}

    try:
        from datetime import datetime, timezone

        from sqlalchemy import select

        from core.database.models import AIVisibilityRun
        from modules.ai_visibility import AIVisibilityEngine

        engine = create_engine(settings.database_url_sync)
        with Session(engine) as db:
            # Cooldown (defense in depth — the API enforces it too): engine
            # calls are paid; never run twice inside the window however the
            # task got queued.
            # Only runs that actually CALLED an engine start the cooldown. A
            # run skipped entirely for budget spent nothing and must not lock
            # the site out for 12 hours — that turns "we were busy" into "your
            # AI Visibility is broken until tomorrow".
            last_started = db.execute(
                select(AIVisibilityRun.started_at)
                .where(
                    AIVisibilityRun.website_id == uuid.UUID(website_id),
                    AIVisibilityRun.status != "skipped_budget",
                )
                .order_by(AIVisibilityRun.started_at.desc())
                .limit(1)
            ).scalar_one_or_none()
            if last_started is not None:
                elapsed_h = (
                    datetime.now(timezone.utc) - last_started
                ).total_seconds() / 3600
                if elapsed_h < settings.ai_visibility_min_hours_between_runs:
                    logger.info(
                        "AI visibility run skipped — cooldown",
                        website_id=website_id,
                        elapsed_hours=round(elapsed_h, 1),
                    )
                    return {"status": "skipped", "reason": "cooldown", "website_id": website_id}

            result = AIVisibilityEngine().run(
                db, uuid.UUID(website_id), rebuild_panel=rebuild_panel
            )
        return result
    except Exception as exc:
        logger.error("AI visibility task failed", website_id=website_id, error=str(exc))
        raise self.retry(exc=exc, countdown=120)
    finally:
        r.delete(lock_key)


@celery_app.task(name="apps.worker.tasks.ai_visibility.run_all_ai_visibility")
def run_all_ai_visibility() -> dict:
    """Weekly beat task — track visibility for every analyzed PAID website.

    Free accounts are deliberately excluded: they get a single one-time snapshot
    at registration (see pipeline_state.enqueue_free_visibility_once) and never
    re-run, since the answer-engine calls are the only expensive external cost.
    """
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session

    from core.database.models import BusinessUnderstanding, User, Website
    from modules.billing.entitlements import effective_tier, org_tier

    engine = create_engine(settings.database_url_sync)
    with Session(engine) as db:
        # Business understanding exists ⇒ the pipeline ran ⇒ a query panel can
        # be built. Websites still mid-crawl are skipped until next week. Join the
        # owner so we can resolve tier and skip free accounts (one-time only).
        # Tier comes from the ORGANIZATION that pays for the site, not from
        # whoever added it — on an agency account those are different people,
        # and the user row reads "free".
        from core.database.models import Organization

        rows = db.execute(
            select(BusinessUnderstanding.website_id, Organization)
            .join(Website, Website.id == BusinessUnderstanding.website_id)
            .join(Organization, Organization.id == Website.org_id)
        ).all()

    triggered = 0
    skipped_free = 0
    for wid, org in rows:
        if org_tier(org) == "free":
            skipped_free += 1
            continue
        # Spread by organization (§11, mechanism 3). One run is ~72 paid API
        # calls; an agency's 25 sites arriving together would burn the whole
        # per-org daily ceiling in one minute and record the overflow as
        # "not checked" for every site after it.
        run_ai_visibility.apply_async(
            args=[str(wid)],
            countdown=stagger_seconds(org.id, VISIBILITY_WINDOW_MINUTES),
            queue="bulk",
        )
        triggered += 1

    logger.info("AI visibility weekly sweep triggered",
                count=triggered, skipped_free=skipped_free)
    return {"triggered": triggered, "skipped_free": skipped_free}
