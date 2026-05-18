from celery import Celery

from core.config import settings

celery_app = Celery(
    "seo_os_worker",
    broker=settings.redis_url,
    backend=settings.redis_url,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_routes={
        # Phase 1
        "apps.worker.tasks.crawl.*": {"queue": "crawl"},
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
    },
)

celery_app.autodiscover_tasks([
    "apps.worker.tasks",
])

celery_app.conf.include = [
    "apps.worker.tasks.crawl",
    "apps.worker.tasks.analyze",
    # Phase 3
    "apps.worker.tasks.authority",
    "apps.worker.tasks.gaps",
    "apps.worker.tasks.links",
    "apps.worker.tasks.strategy",
    "apps.worker.tasks.planning",
]
