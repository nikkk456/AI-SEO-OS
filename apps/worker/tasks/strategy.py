"""
Celery task: generate SEO strategy recommendations.

Auto-triggered by analyze_internal_links on completion.
"""

import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from apps.worker.celery_app import celery_app
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


@celery_app.task(
    name="apps.worker.tasks.strategy.generate_seo_strategy",
    bind=True,
    max_retries=2,
)
def generate_seo_strategy(self, website_id: str) -> dict:
    """
    Synthesise Phase 3 signals into SEO recommendations and trigger
    content planning on completion.
    """
    from modules.strategy.seo_strategy_engine import SeoStrategyEngine
    from core.database.models import (
        BusinessUnderstanding,
        SeoRecommendation,
        Website,
    )
    from apps.worker.pipeline_state import (
        acquire_stage_lock, release_stage_lock, mark_stage, chain_stage,
    )

    lock_token = acquire_stage_lock(website_id, "strategy")
    if lock_token is None:
        logger.info("Strategy generation already running — skipping duplicate", website_id=website_id)
        return {"status": "skipped_duplicate", "website_id": website_id}

    logger.info("Starting SEO strategy generation", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    mark_stage(engine, website_id, "strategy", "in_progress")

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
                    f"Business model: {bu.business_model or 'unknown'}",
                    f"Target audience: {bu.target_audience or 'unknown'}",
                    f"Brand tone: {bu.brand_tone or 'unknown'}",
                    f"Core offers: {', '.join((bu.core_offers or [])[:3])}",
                    f"Conversion goals: {', '.join((bu.conversion_goals or [])[:2])}",
                ]
                business_context = " | ".join(p for p in parts if p)
            else:
                business_context = f"Website: {domain}"

        strategy_engine = SeoStrategyEngine()
        with Session(engine) as session:
            result = strategy_engine.generate(
                session=session,
                website_id=wid,
                business_context=business_context,
                domain=domain,
            )

        actions = result.get("priority_actions", [])
        logger.info(
            "Strategy generated",
            actions=len(actions),
            website_id=website_id,
        )

        # Only replace existing recommendations if we have new ones to save.
        # An empty actions list means the LLM failed — don't wipe good data.
        if not actions:
            logger.warning(
                "Strategy produced 0 actions — skipping DB write to preserve existing recommendations",
                website_id=website_id,
            )
            return {
                "status": "skipped",
                "website_id": website_id,
                "recommendations_created": 0,
                "strategic_summary": result.get("strategic_summary", ""),
                "focus_areas": result.get("focus_areas", []),
            }

        # Idempotent: delete existing recommendations then insert
        with Session(engine) as session:
            session.query(SeoRecommendation).filter(
                SeoRecommendation.website_id == wid
            ).delete(synchronize_session=False)
            session.commit()

            for action in actions:
                rec_type = action.get("type", "authority")
                # Guard against unknown types
                valid_types = {
                    "content_gap", "internal_link", "authority",
                    "refresh", "funnel", "news_driven", "event_driven",
                }
                if rec_type not in valid_types:
                    rec_type = "authority"

                # Phase 3 Module 11 — AEO fields per action (defensive normalisation)
                zc = (action.get("zero_click_risk") or "").lower()
                if zc not in {"high", "medium", "low"}:
                    zc = None
                cvc = (action.get("citation_vs_clicks") or "").lower()
                if cvc not in {"optimise_for_citation", "optimise_for_clicks", "both"}:
                    cvc = None
                schemas = action.get("schema_to_implement") or []
                if not isinstance(schemas, list):
                    schemas = []
                schemas = [str(s)[:32] for s in schemas if s][:3]

                # Validate and clean content_mix_type
                cmt = (action.get("content_mix_type") or "").lower()
                if cmt not in {"trending", "long_tail", "aeo_driven", "authority"}:
                    cmt = None

                # Validate urgency
                urg = (action.get("urgency") or "").lower()
                if urg not in {"publish_now", "this_month", "evergreen"}:
                    urg = "this_month"

                # Featured snippet — normalize to dict
                fs = action.get("featured_snippet_opportunity") or {}
                if not isinstance(fs, dict):
                    fs = {}

                session.add(
                    SeoRecommendation(
                        website_id=wid,
                        recommendation_type=rec_type,
                        priority=action.get("priority", "medium"),
                        title=action.get("action", "")[:512],
                        description=action.get("reason"),
                        payload={
                            **(action.get("payload") or {}),
                            "funnel_stage": action.get("funnel_stage"),
                            "news_hook": action.get("news_hook"),
                            "event_hook": action.get("event_hook"),
                            "target_audience_fit": action.get("target_audience_fit"),
                            "estimated_impact": action.get("estimated_impact"),
                            "blog_number": action.get("blog_number"),
                            "target_segment": action.get("target_segment"),
                            "urgency": urg,
                            # AEO fields
                            "zero_click_risk": zc,
                            "zero_click_risk_reason": action.get("zero_click_risk_reason"),
                            "recommended_angle": action.get("recommended_angle"),
                            "content_format": action.get("content_format"),
                            "schema_to_implement": schemas,
                            "citation_vs_clicks": cvc,
                            # New — keyword intelligence from DataForSEO
                            "content_mix_type": cmt,
                            "target_keyword": action.get("target_keyword"),
                            "search_volume": action.get("search_volume"),
                            "keyword_difficulty": action.get("keyword_difficulty"),
                            "long_tail_variants": action.get("long_tail_variants") or [],
                            "featured_snippet_opportunity": fs,
                        },
                        status="pending",
                    )
                )

            # Save full strategy analysis as a special row so the frontend
            # can render the rich business/audience/industry/news sections.
            session.add(
                SeoRecommendation(
                    website_id=wid,
                    recommendation_type="strategy_analysis",
                    priority="high",
                    title="Full Strategy Analysis",
                    description=result.get("strategic_summary", ""),
                    payload={
                        "business_deep_dive": result.get("business_deep_dive"),
                        "audience_personas": result.get("audience_personas") or [],
                        "industry_analysis": result.get("industry_analysis"),
                        "news_insights": result.get("news_insights") or [],
                        "calendar_opportunities": result.get("calendar_opportunities") or [],
                        "funnel_distribution": result.get("funnel_distribution"),
                        "focus_areas": result.get("focus_areas") or [],
                        # Phase 3 Module 11 — monthly content mix
                        "recommended_monthly_mix": result.get("recommended_monthly_mix"),
                    },
                    status="pending",
                )
            )
            session.commit()

        logger.info(
            "SEO recommendations saved",
            count=len(actions),
            website_id=website_id,
        )

        # Build 4-week content calendar from strategy recommendations
        try:
            from modules.content_calendar.calendar_engine import ContentCalendarEngine
            with Session(engine) as session:
                cal_engine = ContentCalendarEngine()
                cal_items = cal_engine.build(
                    db=session,
                    website_id=wid,
                    strategy_data=result,
                )
            logger.info(
                "Content calendar built from strategy",
                items=len(cal_items),
                website_id=website_id,
            )
        except Exception as cal_exc:
            logger.warning(
                "Content calendar build failed (non-fatal)",
                error=str(cal_exc),
                website_id=website_id,
            )

        # Mark done, then auto-trigger content plan generation (12-week plan)
        mark_stage(engine, website_id, "strategy", "completed")
        chain_stage(engine, website_id, "planning")

        return {
            "status": "completed",
            "website_id": website_id,
            "recommendations_created": len(actions),
            "strategic_summary": result.get("strategic_summary", ""),
            "focus_areas": result.get("focus_areas", []),
        }

    except Exception as exc:
        logger.error(
            "SEO strategy generation failed", website_id=website_id, error=str(exc)
        )
        final = self.request.retries >= self.max_retries
        mark_stage(engine, website_id, "strategy",
                   "failed" if final else "queued", error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        release_stage_lock(website_id, "strategy", lock_token)
        engine.dispose()
