"""
Celery task: restructure an existing page for AI citation.

Triggered by POST /api/v1/page-restructure/{page_id}
Writes result back to the page_restructures table.
"""

import uuid

from apps.worker.celery_app import celery_app
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


@celery_app.task(
    name="apps.worker.tasks.page_restructure.restructure_page",
    bind=True,
    max_retries=1,
    time_limit=480,   # 8-minute hard limit — v2 5-stage pipeline: understanding +
                      # competitor fetch + fix-eval + N per-fix generations + 1 retry
)
def restructure_page(self, page_id: str) -> dict:
    """Restructure a page for AI citation and persist the result."""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from modules.content_generation.page_restructure_engine import generate_and_save

    engine = create_engine(settings.database_url_sync)
    with Session(engine) as db:
        try:
            generate_and_save(db, uuid.UUID(page_id))
            return {"status": "ok", "page_id": page_id}
        except Exception as exc:
            logger.error("Page restructure task failed", page_id=page_id, error=str(exc))
            raise self.retry(exc=exc, countdown=5)
