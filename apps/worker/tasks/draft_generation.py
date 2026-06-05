"""
Celery task: generate an article draft for a single content plan item.

Triggered by POST /api/v1/content-generation/drafts/{plan_id}.
Writes result back to the article_drafts table.
"""

import uuid

from apps.worker.celery_app import celery_app
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


@celery_app.task(
    name="apps.worker.tasks.draft_generation.generate_article_draft",
    bind=True,
    max_retries=1,
    time_limit=120,   # 2-minute hard limit per draft
)
def generate_article_draft(self, draft_id: str) -> dict:
    """Generate and persist an article draft."""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from modules.content_generation.article_draft_generator import generate_and_save

    engine = create_engine(settings.database_url_sync)
    with Session(engine) as db:
        try:
            generate_and_save(db, uuid.UUID(draft_id))
            return {"status": "ok", "draft_id": draft_id}
        except Exception as exc:
            logger.error("Draft generation task failed", draft_id=draft_id, error=str(exc))
            raise self.retry(exc=exc, countdown=5)
