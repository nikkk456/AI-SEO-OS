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
    time_limit=600,   # multi-stage pipeline (research + outline+audit + draft + quality revision + metadata)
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


@celery_app.task(
    name="apps.worker.tasks.draft_generation.generate_calendar_article",
    bind=True,
    max_retries=1,
    time_limit=900,   # full Phase-0 enrichment (live SERP + competitor crawl + rival fact sheets) + generation + quality revision
)
def generate_calendar_article(self, draft_id: str) -> dict:
    """Generate a strategy-driven article: build the Phase-0 content_brief on the
    plan (StrategyBriefBuilder), then run the same generate_and_save pipeline."""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from core.database.models.article_draft import ArticleDraft
    from core.database.models.content_plan import ContentPlan
    from modules.content_generation.article_draft_generator import generate_and_save
    from modules.content_generation.strategy_brief_builder import StrategyBriefBuilder

    engine = create_engine(settings.database_url_sync)
    with Session(engine) as db:
        try:
            draft = db.get(ArticleDraft, uuid.UUID(draft_id))
            if not draft:
                logger.warning("Calendar draft not found", draft_id=draft_id)
                return {"status": "missing", "draft_id": draft_id}
            plan = db.get(ContentPlan, draft.content_plan_id)
            if plan is not None:
                StrategyBriefBuilder(db, draft.website_id).build(plan)
            generate_and_save(db, uuid.UUID(draft_id))
            return {"status": "ok", "draft_id": draft_id}
        except Exception as exc:
            logger.error("Calendar article generation failed", draft_id=draft_id, error=str(exc))
            raise self.retry(exc=exc, countdown=5)


@celery_app.task(
    name="apps.worker.tasks.draft_generation.refresh_article_draft",
    bind=True,
    max_retries=1,
    time_limit=600,
)
def refresh_article_draft(self, draft_id: str) -> dict:
    """Phase 6 — re-run the pipeline in refresh mode for a flagged article."""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from modules.content_generation.article_draft_generator import refresh_article

    engine = create_engine(settings.database_url_sync)
    with Session(engine) as db:
        try:
            refresh_article(db, uuid.UUID(draft_id))
            return {"status": "ok", "draft_id": draft_id}
        except Exception as exc:
            logger.error("Draft refresh task failed", draft_id=draft_id, error=str(exc))
            raise self.retry(exc=exc, countdown=5)
