"""
Celery task: compute topical authority scores for a website.

Auto-triggered by start_analysis on completion. Can also be run
manually via POST /{website_id}/run-phase3.
"""

import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from apps.worker.celery_app import celery_app
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


@celery_app.task(
    name="apps.worker.tasks.authority.compute_authority_scores",
    bind=True,
    max_retries=2,
)
def compute_authority_scores(self, website_id: str) -> dict:
    """
    Compute TopicalAuthorityScore records for every parent topic.

    Steps:
    1. Load business context from BusinessUnderstanding
    2. Run TopicalAuthorityEngine.compute()
    3. Delete stale scores, insert new ones
    4. Auto-trigger detect_content_gaps
    """
    from modules.authority.topical_authority_engine import TopicalAuthorityEngine
    from core.database.models import (
        BusinessUnderstanding,
        TopicalAuthorityScore,
        Website,
    )

    logger.info("Starting authority scoring", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)

    try:
        wid = uuid.UUID(website_id)

        # 1. Build a short business context string from Phase 2 data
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
                    f"Industry: {bu.raw_analysis.get('industry_vertical', '') if bu.raw_analysis else ''}",
                ]
                business_context = "; ".join(p for p in parts if p)
            else:
                business_context = f"Website: {domain}"

        # 2. Compute scores
        authority_engine = TopicalAuthorityEngine()
        with Session(engine) as session:
            score_rows = authority_engine.compute(
                session=session,
                website_id=wid,
                business_context=business_context,
            )

        logger.info("Authority scores computed", count=len(score_rows), website_id=website_id)

        if not score_rows:
            logger.warning("No scores produced — topics may be missing", website_id=website_id)
            return {"status": "skipped", "reason": "no topics found"}

        # 3. Persist: idempotent delete + insert
        with Session(engine) as session:
            session.query(TopicalAuthorityScore).filter(
                TopicalAuthorityScore.website_id == wid
            ).delete(synchronize_session=False)
            session.commit()

            for row in score_rows:
                score = TopicalAuthorityScore(
                    website_id=wid,
                    topic_id=row["topic_id"],
                    topic_name=row["topic_name"],
                    coverage_score=row["coverage_score"],
                    depth_score=row["depth_score"],
                    overall_score=row["overall_score"],
                    page_count=row["page_count"],
                    avg_word_count=row["avg_word_count"],
                    tofu_ratio=row["tofu_ratio"],
                    mofu_ratio=row["mofu_ratio"],
                    bofu_ratio=row["bofu_ratio"],
                    expected_subtopics=row["expected_subtopics"],
                    found_subtopics=row["found_subtopics"],
                    missing_subtopics=row["missing_subtopics"],
                    weak_pages=row["weak_pages"],
                    llm_assessment=row["llm_assessment"],
                )
                session.add(score)

            session.commit()

        logger.info("Authority scores saved", count=len(score_rows), website_id=website_id)

        # 4. Auto-trigger content gap detection
        from apps.worker.tasks.gaps import detect_content_gaps
        detect_content_gaps.apply_async(args=[website_id], queue="gaps")
        logger.info("Content gap detection triggered", website_id=website_id)

        return {
            "status": "completed",
            "website_id": website_id,
            "topics_scored": len(score_rows),
        }

    except Exception as exc:
        logger.error("Authority scoring failed", website_id=website_id, error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        engine.dispose()
