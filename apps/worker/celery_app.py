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
        "apps.worker.tasks.crawl.*": {"queue": "crawl"},
        "apps.worker.tasks.extraction.*": {"queue": "extraction"},
        "apps.worker.tasks.classification.*": {"queue": "classification"},
        "apps.worker.tasks.analyze.*": {"queue": "analysis"},
    },
)

celery_app.autodiscover_tasks([
    "apps.worker.tasks",
])

# Explicit includes as fallback for autodiscovery
celery_app.conf.include = [
    "apps.worker.tasks.crawl",
]
