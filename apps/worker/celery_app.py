from celery import Celery

from core.config import settings

celery_app = Celery(
    "seo_os_worker",
    broker=settings.redis_url,
    backend=settings.redis_url,
)

from celery.schedules import crontab

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    beat_schedule={
        # Every Sunday at 03:00 UTC — sync GSC data for all connected websites
        "gsc-weekly-sync": {
            "task": "apps.worker.tasks.gsc_sync.sync_all_gsc_websites",
            "schedule": crontab(hour=3, minute=0, day_of_week=0),
        },
        # Daily 04:00 UTC — pull 30/60/90-day GSC performance for published articles
        "article-performance-daily": {
            "task": "apps.worker.tasks.article_performance.sync_all_article_performance",
            "schedule": crontab(hour=4, minute=0),
        },
        # Daily 02:00 UTC — re-crawl every website whose last crawl is >14 days old
        "auto-recrawl-daily": {
            "task": "apps.worker.tasks.recrawl.enqueue_due_recrawls",
            "schedule": crontab(hour=2, minute=0),
        },
        # Every Monday 05:00 UTC — AI-visibility tracking sweep (steady weekly
        # cadence keeps the citation trend comparable run-to-run)
        "ai-visibility-weekly": {
            "task": "apps.worker.tasks.ai_visibility.run_all_ai_visibility",
            "schedule": crontab(hour=5, minute=0, day_of_week=1),
        },
        # Every 10 minutes — retry cancelling any superseded subscription whose
        # cancellation wasn't confirmed at Razorpay (prevents double-billing after
        # an upgrade). Cheap no-op when nothing is flagged.
        "reconcile-cancellations": {
            "task": "apps.worker.tasks.billing_reconcile.reconcile_pending_cancellations",
            "schedule": crontab(minute="*/10"),
        },
    },
    task_routes={
        # Phase 1
        "apps.worker.tasks.crawl.*": {"queue": "crawl"},
        "apps.worker.tasks.recrawl.*": {"queue": "crawl"},
        # Phase 2
        "apps.worker.tasks.extraction.*": {"queue": "extraction"},
        "apps.worker.tasks.classification.*": {"queue": "classification"},
        "apps.worker.tasks.analyze.*": {"queue": "analysis"},
        # Phase 3
        "apps.worker.tasks.authority.*": {"queue": "authority"},
        "apps.worker.tasks.gaps.*": {"queue": "gaps"},
        "apps.worker.tasks.links.*": {"queue": "links"},
        "apps.worker.tasks.strategy.*": {"queue": "strategy"},
        "apps.worker.tasks.planning.*": {"queue": "strategy"},
        "apps.worker.tasks.gsc_sync.*": {"queue": "strategy"},
        "apps.worker.tasks.article_performance.*": {"queue": "strategy"},
        "apps.worker.tasks.draft_generation.*": {"queue": "strategy"},
        "apps.worker.tasks.page_restructure.*": {"queue": "strategy"},
        "apps.worker.tasks.ai_visibility.*": {"queue": "strategy"},
        "apps.worker.tasks.billing_reconcile.*": {"queue": "strategy"},
        # Phase 8 — the low-priority lane. Bulk multi-site actions and the
        # scheduled portfolio sweeps run here so they can never sit in front of
        # work a human is waiting on (AGENCY_MODE_BUILD_PLAN.md §11).
        # Individual dispatches override the queue per call (`queue="bulk"`),
        # which is how a SWEEP's crawl lands in the bulk lane while the same
        # task dispatched by a click stays in `crawl`.
        "apps.worker.tasks.bulk.*": {"queue": "bulk"},
    },
)

celery_app.autodiscover_tasks([
    "apps.worker.tasks",
])

celery_app.conf.include = [
    "apps.worker.tasks.crawl",
    "apps.worker.tasks.recrawl",
    "apps.worker.tasks.analyze",
    # Phase 3
    "apps.worker.tasks.authority",
    "apps.worker.tasks.gaps",
    "apps.worker.tasks.links",
    "apps.worker.tasks.strategy",
    "apps.worker.tasks.planning",
    "apps.worker.tasks.gsc_sync",
    "apps.worker.tasks.article_performance",
    "apps.worker.tasks.draft_generation",
    "apps.worker.tasks.page_restructure",
    "apps.worker.tasks.ai_visibility",
    "apps.worker.tasks.billing_reconcile",
]
