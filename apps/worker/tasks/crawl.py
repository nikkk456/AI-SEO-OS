import random

from apps.worker.celery_app import celery_app
from core.logging import get_logger

logger = get_logger(__name__)

#: How long a crawl waits for one of its organization's slots before giving up.
#: Six hours comfortably covers a Network agency draining a 60-site bulk queue
#: at 8 concurrent crawls; past that, something is stuck rather than busy and
#: the job should say so instead of re-queueing itself forever.
MAX_SLOT_WAIT_SECONDS = 6 * 60 * 60

#: Re-check cadence when the org is at its cap. Jittered, so sixty jobs that
#: were refused in the same second do not all come back in the same second.
_RETRY_BASE_SECONDS = 60
_RETRY_JITTER_SECONDS = 30


@celery_app.task(name="apps.worker.tasks.crawl.start_crawl_job", bind=True, max_retries=3)
def start_crawl_job(self, crawl_job_id: str, website_id: str, root_url: str,
                    max_pages: int | None = None, waited_seconds: int = 0) -> dict:
    """
    Main crawl orchestrator task.

    Steps:
    0. Claim one of the organization's crawl slots (or wait for one)
    1. Update crawl job status to IN_PROGRESS
    2. Fetch and parse robots.txt
    3. Discover URLs from sitemap.xml
    4. BFS crawl from root URL
    5. For each page: fetch, extract, classify
    6. Update crawl job status to COMPLETED

    **Step 0 lives here, not at the call sites.** Six places dispatch this task
    (sign-up, agency add-site, manual re-crawl, the nightly sweep, billing
    activation, admin). A cap enforced at each of them is a cap that the seventh
    caller forgets; enforced in the task body it is unconditional, and it also
    paces work that was already sitting in the broker when the cap changed.

    `waited_seconds` accumulates across re-queues so the wait is bounded. It is
    optional, so tasks already queued by an older release still deserialise.
    """
    from apps.worker import org_slots
    from modules.crawling.orchestrator import CrawlOrchestrator

    org_id, limit = org_slots.website_org_and_limit(website_id)

    if not org_slots.acquire(org_id, limit, crawl_job_id):
        delay = _RETRY_BASE_SECONDS + random.randint(0, _RETRY_JITTER_SECONDS)
        if waited_seconds + delay > MAX_SLOT_WAIT_SECONDS:
            logger.error(
                "Crawl abandoned — no slot came free",
                crawl_job_id=crawl_job_id, website_id=website_id,
                org_id=str(org_id), limit=limit, waited_seconds=waited_seconds,
            )
            _fail_crawl_job(
                crawl_job_id,
                "Waited too long for a free crawl slot. Other crawls in this "
                "workspace are still running — try again once they finish.",
            )
            return {"status": "abandoned_no_slot", "waited_seconds": waited_seconds}

        logger.info(
            "Crawl waiting for a free slot",
            crawl_job_id=crawl_job_id, org_id=str(org_id),
            limit=limit, in_flight=org_slots.in_flight(org_id), retry_in=delay,
        )
        # Re-dispatch rather than self.retry(): the retry budget belongs to real
        # crawl failures, and being paced is not a failure. The job row stays
        # `pending`, which the portfolio already renders as "queued".
        #
        # Back into the SAME lane it arrived on. Routing by task name would send
        # it to `crawl`, so a bulk sweep's crawl would promote itself into the
        # interactive lane simply by being made to wait — the precise thing the
        # bulk lane exists to prevent.
        start_crawl_job.apply_async(
            args=[crawl_job_id, website_id, root_url, max_pages,
                  waited_seconds + delay],
            countdown=delay,
            queue=_current_queue(self, default="crawl"),
        )
        return {"status": "waiting_for_slot", "waited_seconds": waited_seconds}

    logger.info(
        "Starting crawl job",
        crawl_job_id=crawl_job_id,
        website_id=website_id,
        root_url=root_url,
        org_id=str(org_id),
    )

    try:
        orchestrator = CrawlOrchestrator(
            crawl_job_id=crawl_job_id,
            website_id=website_id,
            root_url=root_url,
            max_pages=max_pages,
            on_progress=lambda _crawled: org_slots.heartbeat(org_id, crawl_job_id),
        )
        result = orchestrator.run()
        logger.info("Crawl job completed", crawl_job_id=crawl_job_id, result=result)

        # Auto-trigger analysis pipeline after successful crawl. trigger_stage
        # marks pipeline_runs(analysis)=queued first, so API guards (/resume)
        # can see the chain is already moving and won't double-queue it.
        from apps.worker.pipeline_state import trigger_stage
        trigger_stage(None, website_id, "analysis")

        return result
    except Exception as exc:
        logger.error("Crawl job failed", crawl_job_id=crawl_job_id, error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        # Released on the retry path too: a task that is about to sleep for 60s
        # and start over must not sit on a slot the rest of the org is queueing
        # for. It re-acquires when it runs again (the slot is re-entrant by
        # crawl_job_id, so a free slot is never needed twice for the same job).
        org_slots.release(org_id, crawl_job_id)


def _current_queue(task, default: str) -> str:
    """The queue this task instance was delivered on.

    Celery puts it in `delivery_info["routing_key"]` for a direct-exchange
    route, which is how both lanes are configured here. Anything unexpected
    falls back to the interactive lane: being too eager is recoverable, silently
    dropping a re-crawl into a queue nobody consumes is not.
    """
    try:
        return task.request.delivery_info.get("routing_key") or default
    except Exception:
        return default


def _fail_crawl_job(crawl_job_id: str, message: str) -> None:
    """Mark the job failed so the UI stops saying "queued" forever."""
    from sqlalchemy import create_engine, update
    from sqlalchemy.orm import Session

    from core.config import settings
    from core.database.models import CrawlJob
    from core.database.models.crawl_job import CrawlStatus

    try:
        engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
        try:
            with Session(engine) as session:
                session.execute(
                    update(CrawlJob)
                    .where(CrawlJob.id == crawl_job_id)
                    .values(status=CrawlStatus.FAILED, error_message=message[:2048])
                )
                session.commit()
        finally:
            engine.dispose()
    except Exception as exc:  # pragma: no cover — best effort
        logger.warning("Could not mark crawl job failed",
                       crawl_job_id=crawl_job_id, error=str(exc))
