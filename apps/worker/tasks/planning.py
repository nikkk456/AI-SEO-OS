"""
Celery task: generate the content publishing plan.

Auto-triggered by generate_seo_strategy on completion.
This is the final step in the Phase 3 pipeline chain.
"""

import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from apps.worker.celery_app import celery_app
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


@celery_app.task(
    name="apps.worker.tasks.planning.generate_content_plan",
    bind=True,
    max_retries=2,
)
def generate_content_plan(self, website_id: str) -> dict:
    """
    Generate a sequenced weekly content publishing plan from detected gaps.
    Final step in the Phase 3 auto-chain.
    """
    from apps.worker.pipeline_state import (
        acquire_stage_lock, release_stage_lock, mark_stage,
    )

    # Distributed lock — only one planning run per website at a time.
    # Prevents concurrent Phase 3 chains from overwriting each other's results.
    lock_token = acquire_stage_lock(website_id, "planning")
    if lock_token is None:
        logger.info(
            "Content plan already being generated — skipping duplicate",
            website_id=website_id,
        )
        return {"status": "skipped", "website_id": website_id, "plan_items_created": 0}

    from modules.planning.content_plan_engine import ContentPlanEngine
    from core.database.models import (
        BusinessUnderstanding,
        ContentPlan,
        Website,
    )

    logger.info("Starting content plan generation", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    mark_stage(engine, website_id, "planning", "in_progress")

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
                    f"Tone: {bu.brand_tone or 'professional'}",
                    f"Conversion goals: {', '.join((bu.conversion_goals or [])[:2])}",
                ]
                business_context = " | ".join(p for p in parts if p)
            else:
                business_context = f"Website: {domain}"

        plan_engine = ContentPlanEngine()
        with Session(engine) as session:
            plan_items = plan_engine.plan(
                session=session,
                website_id=wid,
                business_context=business_context,
            )

        logger.info(
            "Content plan generated",
            items=len(plan_items),
            website_id=website_id,
        )

        # Idempotent: clear then insert
        with Session(engine) as session:
            session.query(ContentPlan).filter(
                ContentPlan.website_id == wid
            ).delete(synchronize_session=False)
            session.commit()

            for item in plan_items:
                session.add(
                    ContentPlan(
                        website_id=wid,
                        week_number=item["week_number"],
                        content_title=item["content_title"],
                        content_type=item["content_type"],
                        target_topic=item["target_topic"],
                        target_funnel_stage=item["target_funnel_stage"],
                        target_intent=item["target_intent"],
                        priority=item["priority"],
                        rationale=item.get("rationale"),
                        target_keyword=item.get("target_keyword"),
                        search_volume=item.get("search_volume"),
                        keyword_difficulty=item.get("keyword_difficulty"),
                        cpc=item.get("cpc"),
                        trend_score=item.get("trend_score"),
                        related_keywords=item.get("related_keywords") or [],
                        keyword_source=item.get("keyword_source"),
                        # Phase 3 Module 12 — AEO/GEO content plan fields
                        aeo_content_format=item.get("aeo_content_format"),
                        zero_click_risk=item.get("zero_click_risk"),
                        schema_to_implement=item.get("schema_to_implement") or [],
                        answer_first_opening_suggestion=item.get("answer_first_opening_suggestion"),
                        faq_questions_to_include=item.get("faq_questions_to_include") or [],
                        author_signal_needed=item.get("author_signal_needed"),
                        author_signal_reason=item.get("author_signal_reason"),
                        estimated_citability_score_target=item.get("estimated_citability_score_target"),
                        status="planned",
                    )
                )
            session.commit()

        logger.info(
            "Content plan saved",
            items=len(plan_items),
            website_id=website_id,
        )

        mark_stage(engine, website_id, "planning", "completed")
        logger.info(
            "Phase 3 pipeline complete",
            website_id=website_id,
            plan_items=len(plan_items),
        )

        # Natural pipeline end (paid tiers) — notify the user (email + Web Push).
        from apps.worker.pipeline_state import notify_pipeline_complete
        notify_pipeline_complete(engine, website_id)

        return {
            "status": "completed",
            "website_id": website_id,
            "plan_items_created": len(plan_items),
        }

    except Exception as exc:
        logger.error(
            "Content plan generation failed", website_id=website_id, error=str(exc)
        )
        final = self.request.retries >= self.max_retries
        mark_stage(engine, website_id, "planning",
                   "failed" if final else "queued", error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        release_stage_lock(website_id, "planning", lock_token)
        engine.dispose()
