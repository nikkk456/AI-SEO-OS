"""
Automatic website re-crawl scheduling.

A registered website is crawled once at sign-up. Sites change over time, so
their AEO/citability scores go stale. This beat task re-runs the FULL pipeline
on a fixed cadence by dispatching a fresh crawl job — `start_crawl_job` then
cascades crawl → analyze → authority → gaps → links → strategy → planning, and
the analysis stage appends a new `update` snapshot that the dashboard's
"Progress vs Baseline" card compares against the preserved baseline.

The orchestrator clears the website's previous pages at crawl start, so a
re-crawl rebuilds a clean snapshot rather than duplicating rows.

This task is the PERMANENT auto path. The manual `POST /{id}/recrawl` endpoint
is a temporary pre-production fallback and dispatches the exact same crawl.
"""

from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine, func as sa_func, select
from sqlalchemy.orm import Session

from apps.worker.celery_app import celery_app
from apps.worker.scheduling import RECRAWL_WINDOW_MINUTES, stagger_seconds
from core.config import settings
from core.database.models import CrawlJob, CrawlStatus, Website
from core.logging import get_logger

logger = get_logger(__name__)

# How long after the last completed crawl a website becomes due for re-crawl.
RECRAWL_INTERVAL_DAYS = 14


@celery_app.task(name="apps.worker.tasks.recrawl.enqueue_due_recrawls")
def enqueue_due_recrawls() -> dict:
    """Daily beat task — dispatch a re-crawl for every website that is due.

    A website is due when its most recent COMPLETED crawl finished more than
    RECRAWL_INTERVAL_DAYS ago AND it has no crawl currently pending/in-progress
    (so we never stack re-crawls or fight a manual one).
    """
    from apps.worker.tasks.crawl import start_crawl_job

    cutoff = datetime.now(timezone.utc) - timedelta(days=RECRAWL_INTERVAL_DAYS)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)

    triggered = 0
    try:
        with Session(engine) as db:
            # Websites with a crawl already queued/running — skip these.
            active_subq = (
                select(CrawlJob.website_id)
                .where(CrawlJob.status.in_([CrawlStatus.PENDING, CrawlStatus.IN_PROGRESS]))
                .distinct()
            )

            # Latest completed crawl per website.
            last_completed_subq = (
                select(
                    CrawlJob.website_id.label("website_id"),
                    sa_func.max(CrawlJob.completed_at).label("last_completed"),
                )
                .where(
                    CrawlJob.status == CrawlStatus.COMPLETED,
                    CrawlJob.completed_at.isnot(None),
                )
                .group_by(CrawlJob.website_id)
                .subquery()
            )

            due = db.execute(
                select(Website.id, Website.root_url, Website.org_id)
                .join(last_completed_subq, last_completed_subq.c.website_id == Website.id)
                .where(
                    last_completed_subq.c.last_completed < cutoff,
                    Website.id.notin_(active_subq),
                )
            ).all()

            for website_id, root_url, org_id in due:
                crawl_job = CrawlJob(
                    website_id=website_id, org_id=org_id,
                    status=CrawlStatus.PENDING, trigger="auto",
                )
                db.add(crawl_job)
                db.flush()
                # Staggered by organization so one beat tick cannot enqueue an
                # agency's whole book in the same second (§11, mechanism 3).
                # Same org, same offset every night — its crawls stay comparable
                # run to run.
                start_crawl_job.apply_async(
                    args=[str(crawl_job.id), str(website_id), root_url],
                    countdown=stagger_seconds(org_id, RECRAWL_WINDOW_MINUTES),
                    queue="bulk",
                )
                triggered += 1
            db.commit()

        logger.info(
            "Auto re-crawl sweep complete",
            triggered=triggered,
            interval_days=RECRAWL_INTERVAL_DAYS,
        )
        return {"triggered": triggered}
    finally:
        engine.dispose()
