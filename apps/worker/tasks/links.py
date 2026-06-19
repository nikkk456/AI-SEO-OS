"""
Celery task: analyse internal link graph and generate suggestions.

Auto-triggered by detect_content_gaps on completion.
"""

import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from apps.worker.celery_app import celery_app
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


@celery_app.task(
    name="apps.worker.tasks.links.analyze_internal_links",
    bind=True,
    max_retries=2,
)
def analyze_internal_links(self, website_id: str) -> dict:
    """
    Build the link graph, detect orphans and semantic link opportunities,
    persist InternalLinkSuggestion records, then trigger strategy generation.
    """
    from modules.links.internal_link_engine import InternalLinkEngine
    from core.database.models import InternalLinkSuggestion
    from apps.worker.pipeline_state import (
        acquire_stage_lock, release_stage_lock, mark_stage, chain_stage,
    )

    lock_token = acquire_stage_lock(website_id, "links")
    if lock_token is None:
        logger.info("Link analysis already running — skipping duplicate", website_id=website_id)
        return {"status": "skipped_duplicate", "website_id": website_id}

    logger.info("Starting internal link analysis", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    mark_stage(engine, website_id, "links", "in_progress")

    try:
        wid = uuid.UUID(website_id)

        link_engine = InternalLinkEngine()
        with Session(engine) as session:
            suggestions = link_engine.analyze(session=session, website_id=wid)

        logger.info(
            "Link suggestions computed", count=len(suggestions), website_id=website_id
        )

        # Idempotent: clear existing suggestions for this website then insert
        with Session(engine) as session:
            # Delete via page join since InternalLinkSuggestion has no website_id
            from sqlalchemy import text
            session.execute(
                text(
                    """
                    DELETE FROM internal_link_suggestions
                    WHERE source_page_id IN (
                        SELECT id FROM pages WHERE website_id = :wid
                    )
                    """
                ),
                {"wid": str(wid)},
            )
            session.commit()

            for s in suggestions:
                session.add(
                    InternalLinkSuggestion(
                        source_page_id=s["source_page_id"],
                        target_page_id=s["target_page_id"],
                        anchor_text=s["anchor_text"],
                        relevance_score=s["relevance_score"],
                        reason=s["reason"],
                    )
                )
            session.commit()

        logger.info(
            "Link suggestions saved", count=len(suggestions), website_id=website_id
        )

        mark_stage(engine, website_id, "links", "completed")

        # Auto-trigger SEO strategy generation — skip if good recs already exist
        # to prevent duplicate parallel runs from overwriting each other.
        from core.database.models import SeoRecommendation, ContentPlan
        with Session(engine) as session:
            existing_recs = (
                session.query(SeoRecommendation)
                .filter(
                    SeoRecommendation.website_id == wid,
                    SeoRecommendation.recommendation_type != "strategy_analysis",
                )
                .count()
            )
        if existing_recs > 0:
            logger.info(
                "SEO strategy generation skipped — recommendations already exist",
                existing_count=existing_recs,
                website_id=website_id,
            )
            # Strategy is effectively done; make sure the chain still finishes:
            # the content plan must exist before the pipeline counts as complete.
            mark_stage(engine, website_id, "strategy", "skipped")
            with Session(engine) as session:
                plan_count = (
                    session.query(ContentPlan)
                    .filter(ContentPlan.website_id == wid)
                    .count()
                )
            if plan_count > 0:
                mark_stage(engine, website_id, "planning", "skipped")
            else:
                chain_stage(engine, website_id, "planning")
        else:
            chain_stage(engine, website_id, "strategy")

        return {
            "status": "completed",
            "website_id": website_id,
            "suggestions_created": len(suggestions),
        }

    except Exception as exc:
        logger.error("Internal link analysis failed", website_id=website_id, error=str(exc))
        final = self.request.retries >= self.max_retries
        mark_stage(engine, website_id, "links",
                   "failed" if final else "queued", error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        release_stage_lock(website_id, "links", lock_token)
        engine.dispose()
