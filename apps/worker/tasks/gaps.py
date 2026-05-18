"""
Celery task: detect content gaps for a website.

Auto-triggered by compute_authority_scores on completion.
"""

import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from apps.worker.celery_app import celery_app
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


@celery_app.task(
    name="apps.worker.tasks.gaps.detect_content_gaps",
    bind=True,
    max_retries=2,
)
def detect_content_gaps(self, website_id: str) -> dict:
    """
    Detect strategic content gaps across four dimensions and persist results.

    Steps:
    1. Build business context from Phase 2 data
    2. Run ContentGapEngine.detect()
    3. Delete stale gaps, insert new ones
    4. Auto-trigger internal link analysis
    """
    from modules.gaps.content_gap_engine import ContentGapEngine
    from core.database.models import (
        BusinessUnderstanding,
        ContentGap,
        Website,
    )

    logger.info("Starting content gap detection", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)

    try:
        wid = uuid.UUID(website_id)

        with Session(engine) as session:
            bu = (
                session.query(BusinessUnderstanding)
                .filter(BusinessUnderstanding.website_id == wid)
                .first()
            )
            website = session.query(Website).filter(Website.id == wid).first()
            domain = website.domain if website else website_id

            if bu:
                parts = [
                    f"Business: {bu.business_model or 'unknown'}",
                    f"Audience: {bu.target_audience or 'unknown'}",
                    f"Core offers: {', '.join((bu.core_offers or [])[:3])}",
                ]
                business_context = "; ".join(p for p in parts if p)
            else:
                business_context = f"Website: {domain}"

        gap_engine = ContentGapEngine()
        with Session(engine) as session:
            gaps = gap_engine.detect(
                session=session,
                website_id=wid,
                business_context=business_context,
            )

        logger.info("Content gaps detected", count=len(gaps), website_id=website_id)

        # Idempotent: clear existing then insert
        with Session(engine) as session:
            session.query(ContentGap).filter(
                ContentGap.website_id == wid
            ).delete(synchronize_session=False)
            session.commit()

            for gap in gaps:
                session.add(
                    ContentGap(
                        website_id=wid,
                        topic=gap["topic"],
                        subtopic=gap.get("subtopic"),
                        gap_type=gap["gap_type"],
                        intent=gap["intent"],
                        funnel_stage=gap["funnel_stage"],
                        priority=gap["priority"],
                        reason=gap.get("reason"),
                        is_addressed=False,
                    )
                )
            session.commit()

        logger.info("Content gaps saved", count=len(gaps), website_id=website_id)

        # Auto-trigger internal link analysis
        from apps.worker.tasks.links import analyze_internal_links
        analyze_internal_links.apply_async(args=[website_id], queue="links")
        logger.info("Internal link analysis triggered", website_id=website_id)

        return {
            "status": "completed",
            "website_id": website_id,
            "gaps_detected": len(gaps),
        }

    except Exception as exc:
        logger.error("Content gap detection failed", website_id=website_id, error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        engine.dispose()
