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

        # Phase 3 Module 8 — Strategic content gaps (LLM, 3 buckets). Best-effort.
        try:
            _run_strategic_gaps(engine, wid)
        except Exception as exc:
            logger.warning(
                "Strategic content gaps step failed (non-fatal)",
                website_id=website_id,
                error=str(exc),
            )

        # Phase 3 Module 7 — Funnel/TOFU Risk Report (rule-based counts + LLM
        # action plan). Best-effort, non-fatal.
        try:
            _run_funnel_risk_report(engine, wid)
        except Exception as exc:
            logger.warning(
                "Funnel risk report step failed (non-fatal)",
                website_id=website_id,
                error=str(exc),
            )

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


# ---------------------------------------------------------------------------
# Phase 3 Module 8 — Strategic Content Gaps helper
# ---------------------------------------------------------------------------

def _run_strategic_gaps(engine, wid: uuid.UUID) -> None:
    """
    Generate the three strategic gap buckets (LLM, gpt-5.4-mini) and upsert
    into strategic_content_gaps. Skips silently if Business Understanding or
    Topical Authority data isn't available yet.
    """
    from modules.gaps.strategic_gap_engine import StrategicGapEngine
    from core.database.models import (
        BusinessUnderstanding,
        TopicalAuthorityScore,
        StrategicContentGaps,
        Page,
    )

    with Session(engine) as session:
        bu = (
            session.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == wid)
            .first()
        )
        if bu is None:
            logger.info("Strategic gaps skipped — no BusinessUnderstanding", website_id=str(wid))
            return

        bu_ctx = {
            "business_model": bu.business_model,
            "industry_vertical": (bu.raw_analysis or {}).get("industry_vertical")
                if isinstance(bu.raw_analysis, dict) else None,
            "entity_type": bu.entity_type,
            "ai_search_query_types": list(bu.ai_search_query_types or []),
            "ai_protected_query_types": list(bu.ai_protected_query_types or []),
        }

        zone_rows = (
            session.query(TopicalAuthorityScore)
            .filter(TopicalAuthorityScore.website_id == wid)
            .all()
        )
        topical_zones = [
            {
                "topic_name": z.topic_name,
                "coverage_score": z.coverage_score,
                "zone": z.zone,
                "citability_potential": z.citability_potential,
            }
            for z in zone_rows
        ]

        page_rows = (
            session.query(Page.url, Page.title, Page.page_classification)
            .filter(Page.website_id == wid)
            .all()
        )
        existing_pages = [
            {"url": r.url, "title": r.title, "page_classification": r.page_classification}
            for r in page_rows
        ]

    if not existing_pages:
        logger.info("Strategic gaps skipped — no pages crawled", website_id=str(wid))
        return

    engine_ = StrategicGapEngine()
    result = engine_.generate(
        business_model=bu_ctx["business_model"],
        industry_vertical=bu_ctx["industry_vertical"],
        entity_type=bu_ctx["entity_type"],
        ai_search_query_types=bu_ctx["ai_search_query_types"],
        ai_protected_query_types=bu_ctx["ai_protected_query_types"],
        topical_zones=topical_zones,
        existing_pages=existing_pages,
    )

    # Persist (upsert)
    with Session(engine) as session:
        session.query(StrategicContentGaps).filter(
            StrategicContentGaps.website_id == wid
        ).delete(synchronize_session=False)
        session.commit()
        session.add(StrategicContentGaps(
            website_id=wid,
            ai_citation_gaps=result["ai_citation_gaps"],
            click_worthy_gaps=result["click_worthy_gaps"],
            quick_win_gaps=result["quick_win_gaps"],
            summary=result["summary"],
        ))
        session.commit()

    logger.info(
        "Strategic content gaps saved",
        website_id=str(wid),
        ai_citation=len(result["ai_citation_gaps"]),
        click_worthy=len(result["click_worthy_gaps"]),
        quick_wins=len(result["quick_win_gaps"]),
    )


# ---------------------------------------------------------------------------
# Phase 3 Module 7 — Funnel/TOFU Risk Report helper
# ---------------------------------------------------------------------------

def _run_funnel_risk_report(engine, wid: uuid.UUID) -> None:
    """
    Build the Funnel Risk Report — rule-based counts + LLM action plan.
    Upserts to funnel_risk_reports. Skips if no pages have a funnel_stage.
    """
    from modules.funnel_risk import FunnelRiskAnalyzer
    from core.database.models import (
        BusinessUnderstanding,
        FunnelRiskReport,
        Page,
    )

    with Session(engine) as session:
        bu = (
            session.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == wid)
            .first()
        )
        industry_vertical = None
        business_model = None
        if bu:
            business_model = bu.business_model
            if isinstance(bu.raw_analysis, dict):
                industry_vertical = bu.raw_analysis.get("industry_vertical")

        page_rows = (
            session.query(
                Page.url,
                Page.title,
                Page.funnel_stage,
                Page.page_classification,
                Page.zero_click_risk,
                Page.citability_score,
            )
            .filter(Page.website_id == wid, Page.funnel_stage.isnot(None))
            .all()
        )
        pages = [
            {
                "url": r.url,
                "title": r.title,
                "funnel_stage": r.funnel_stage,
                "page_classification": r.page_classification,
                "zero_click_risk": r.zero_click_risk,
                "citability_score": r.citability_score,
            }
            for r in page_rows
        ]

    if not pages:
        logger.info("Funnel risk report skipped — no pages with funnel_stage", website_id=str(wid))
        return

    analyzer = FunnelRiskAnalyzer()
    report = analyzer.analyze(
        pages=pages,
        business_model=business_model,
        industry_vertical=industry_vertical,
    )

    with Session(engine) as session:
        session.query(FunnelRiskReport).filter(
            FunnelRiskReport.website_id == wid
        ).delete(synchronize_session=False)
        session.commit()
        session.add(FunnelRiskReport(
            website_id=wid,
            total_tofu_pages=report["total_tofu_pages"],
            total_mofu_pages=report["total_mofu_pages"],
            total_bofu_pages=report["total_bofu_pages"],
            high_risk_tofu_pages=report["high_risk_tofu_pages"],
            tofu_citation_ready=report["tofu_citation_ready"],
            tofu_neither_citable_nor_click_worthy=report["tofu_neither_citable_nor_click_worthy"],
            urgent_message=report.get("urgent_message"),
            tofu_action_plan=report.get("tofu_action_plan"),
            mofu_bofu_protection_score=report.get("mofu_bofu_protection_score"),
            mofu_bofu_reasoning=report.get("mofu_bofu_reasoning"),
        ))
        session.commit()

    logger.info(
        "Funnel risk report saved",
        website_id=str(wid),
        tofu=report["total_tofu_pages"],
        mofu=report["total_mofu_pages"],
        bofu=report["total_bofu_pages"],
        high_risk_tofu=report["high_risk_tofu_pages"],
        protection_score=report.get("mofu_bofu_protection_score"),
    )
