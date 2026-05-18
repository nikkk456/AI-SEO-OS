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

    logger.info("Starting internal link analysis", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)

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

        # Auto-trigger SEO strategy generation
        from apps.worker.tasks.strategy import generate_seo_strategy
        generate_seo_strategy.apply_async(args=[website_id], queue="strategy")
        logger.info("SEO strategy generation triggered", website_id=website_id)

        return {
            "status": "completed",
            "website_id": website_id,
            "suggestions_created": len(suggestions),
        }

    except Exception as exc:
        logger.error("Internal link analysis failed", website_id=website_id, error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        engine.dispose()
