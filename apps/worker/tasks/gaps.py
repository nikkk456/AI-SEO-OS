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
    from modules.gaps.structural_collector import StructuralCollector
    from core.database.models import ContentGap
    from apps.worker.pipeline_state import (
        acquire_stage_lock, release_stage_lock, mark_stage, chain_stage,
    )

    lock_token = acquire_stage_lock(website_id, "gaps")
    if lock_token is None:
        logger.info("Gap detection already running — skipping duplicate", website_id=website_id)
        return {"status": "skipped_duplicate", "website_id": website_id}

    logger.info("Starting content gap detection", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    mark_stage(engine, website_id, "gaps", "in_progress")

    try:
        wid = uuid.UUID(website_id)

        # Structural signal collection (Component 3A): detect missing-subtopic /
        # funnel / FAQ gaps, register each gap-topic into the Topic Registry with
        # signal="structural". No LLM prioritisation call (dropped — cost mandate).
        with Session(engine) as session:
            structural = StructuralCollector(session, wid).collect()
            raw_gaps = structural["raw_gaps"]

        logger.info(
            "Structural signals collected",
            raw_gaps=len(raw_gaps),
            registered=structural["registered"],
            website_id=website_id,
        )

        # Persist the raw gaps as `coverage_hypothesis` ContentGap rows — an
        # admin/debug trail, NOT client-facing. They are promoted to
        # `validated_gap` only after passing the Validation Gate (Phase 4).
        # detection_type preserves how each was found (subtopic|funnel|faq).
        with Session(engine) as session:
            session.query(ContentGap).filter(
                ContentGap.website_id == wid
            ).delete(synchronize_session=False)
            session.commit()

            for gap in raw_gaps:
                session.add(
                    ContentGap(
                        website_id=wid,
                        topic=gap["topic"],
                        subtopic=gap.get("subtopic"),
                        gap_type="coverage_hypothesis",
                        detection_type=gap["gap_type"],
                        intent=gap["intent"],
                        funnel_stage=gap["funnel_stage"],
                        priority=gap["priority"],
                        reason=gap.get("reason"),
                        is_addressed=False,
                    )
                )
            session.commit()

        logger.info("Coverage hypotheses saved", count=len(raw_gaps), website_id=website_id)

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

        # Competitor keyword-gap (DataForSEO Domain Intersection vs #1 competitor).
        # Best-effort, non-fatal — degrades to no competitor gaps on any failure.
        try:
            _run_competitor_gap_analysis(engine, wid)
        except Exception as exc:
            logger.warning(
                "Competitor gap analysis step failed (non-fatal)",
                website_id=website_id,
                error=str(exc),
            )

        # Community signal collection (Component 3C). Mines Reddit/Quora/forums
        # for pain-pattern discussions and gives the business's REAL topics a
        # demand signal they otherwise lack. Runs before demand scoring so its
        # frequency scores are weighed. Best-effort, non-fatal.
        try:
            _run_community_collector(engine, wid)
        except Exception as exc:
            logger.warning(
                "Community signal collection failed (non-fatal)",
                website_id=website_id,
                error=str(exc),
            )

        # Market Demand Scorer (Component 4) + Validation Gate (Component 5).
        # Runs AFTER all collectors have registered their signals, so every
        # registry topic gets a demand score + a gate verdict
        # (validated_gap | enhancement | rejected | pending_demand). Best-effort.
        try:
            _run_demand_and_gate(engine, wid)
        except Exception as exc:
            logger.warning(
                "Demand scoring / validation gate failed (non-fatal)",
                website_id=website_id,
                error=str(exc),
            )

        # Mark done, then auto-trigger internal link analysis. For Audit-Unlock
        # accounts the chain stops here (links is starter+); deliver their one
        # paid AI Visibility run now that the query panel exists.
        mark_stage(engine, website_id, "gaps", "completed")
        chain_stage(engine, website_id, "links")
        from apps.worker.pipeline_state import enqueue_audit_visibility_if_due
        enqueue_audit_visibility_if_due(website_id)

        return {
            "status": "completed",
            "website_id": website_id,
            "coverage_hypotheses": len(raw_gaps),
        }

    except Exception as exc:
        logger.error("Content gap detection failed", website_id=website_id, error=str(exc))
        final = self.request.retries >= self.max_retries
        mark_stage(engine, website_id, "gaps",
                   "failed" if final else "queued", error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        release_stage_lock(website_id, "gaps", lock_token)
        engine.dispose()


# ---------------------------------------------------------------------------
# Community signal collector (Component 3C)
# ---------------------------------------------------------------------------

def _run_community_collector(engine, wid: uuid.UUID) -> None:
    """Mine community discussions for pain-pattern demand and register
    signal="community" + frequency scores on matching registry topics."""
    from modules.gaps.community_collector import CommunityCollector
    from core.database.models import BusinessUnderstanding

    with Session(engine) as session:
        bu = (
            session.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == wid)
            .first()
        )
        if bu:
            parts = [
                f"Business: {bu.business_model or 'unknown'}",
                f"Audience: {bu.target_audience or 'unknown'}",
                f"Core offers: {', '.join((bu.core_offers or [])[:3])}",
            ]
            business_context = "; ".join(p for p in parts if p)
        else:
            business_context = ""

        result = CommunityCollector(session, wid).collect(business_context=business_context)

    logger.info(
        "Community signals collected",
        website_id=str(wid),
        queries=result["queries"],
        results=result["results"],
        topics_signalled=result["topics_signalled"],
    )


# ---------------------------------------------------------------------------
# Phase 4 — Market Demand Scorer + Validation Gate
# ---------------------------------------------------------------------------

def _run_demand_and_gate(engine, wid: uuid.UUID) -> None:
    """Score market demand for every registry topic, run the Validation Gate to
    classify each, then run the Unified Gap Scorer to rank the validated gaps."""
    from modules.registry import DemandScorer, ValidationGate, UnifiedGapScorer, embed_pages

    with Session(engine) as session:
        # Guarantee page-identity embeddings exist BEFORE the gate runs. Rule 3
        # (existing-page coverage) is what stops topics the site ALREADY covers
        # (e.g. a hero product with its own page) from being promoted as gaps. If
        # gap detection runs before embeddings are computed, Rule 3 silently fails
        # open and floods the gap list. embed_pages is idempotent (only_missing) and
        # cheap — one batched call — so it's safe to always run here.
        embedded = embed_pages(session, wid, only_missing=True)
        if embedded:
            logger.info("Page embeddings backfilled before gate", website_id=str(wid), embedded=embedded)
        DemandScorer(session, wid).score_all()
        result = ValidationGate(session, wid).run()

    logger.info(
        "Demand + gate complete",
        website_id=str(wid),
        validated=result["counts"].get("validated_gap"),
        enhancement=result["counts"].get("enhancement"),
        rejected=result["counts"].get("rejected"),
        pending=result["counts"].get("pending_demand"),
    )

    # Unified Gap Scorer (Component 6) — rank validated gaps, cut to top 15.
    with Session(engine) as session:
        scored = UnifiedGapScorer(session, wid).score_all()
    logger.info(
        "Unified gap scoring complete",
        website_id=str(wid),
        brief=scored.get("brief"),
        reserve=scored.get("reserve"),
        dropped=scored.get("dropped"),
    )

    # Article-gen Phase 0, Steps 1-2 — for the top-5 brief topics only, pull the
    # live SERP, store a serp_intelligence block, and classify each into one of
    # the content-type rulebooks. Runs BEFORE the brief LLM so the brief is built
    # on top of (and preserves) this intelligence. Best-effort, non-fatal: an
    # unclassified topic is held by Phase-1 Check 3 rather than defaulting to blog.
    try:
        from modules.content_generation.serp_intelligence import SerpIntelligence
        with Session(engine) as session:
            si = SerpIntelligence(session, wid).enrich_top5()
        logger.info(
            "SERP intelligence enriched",
            website_id=str(wid),
            topics=si.get("topics"),
            enriched=si.get("enriched"),
            classified=si.get("classified"),
        )
    except Exception as exc:
        logger.warning("SERP intelligence step failed (non-fatal)", website_id=str(wid), error=str(exc))

    # Article-gen Phase 0, Steps 3-4 — competitor content extraction (Tavily) +
    # information-gain analysis for the same top-5. Reads the competitor URLs the
    # SERP step stored, extracts structured competitor intelligence, and finds the
    # uncovered angles the new article should own. Best-effort, non-fatal.
    try:
        from modules.content_generation.competitor_extractor import CompetitorExtractor
        with Session(engine) as session:
            ce = CompetitorExtractor(session, wid).enrich_top5()
        logger.info(
            "Competitor intelligence extracted",
            website_id=str(wid),
            topics=ce.get("topics"),
            extracted=ce.get("extracted"),
            info_gain=ce.get("info_gain"),
        )
    except Exception as exc:
        logger.warning("Competitor extraction step failed (non-fatal)", website_id=str(wid), error=str(exc))

    # Article-gen Phase 0, Step 5 — FAQ intelligence: merge PAA + autocomplete +
    # competitor questions into ranked, deduped faq_candidates on each top-5 brief.
    # Deterministic (embeddings), no LLM. Best-effort, non-fatal.
    try:
        from modules.content_generation.faq_intelligence import FaqIntelligence
        with Session(engine) as session:
            fq = FaqIntelligence(session, wid).enrich_top5()
        logger.info(
            "FAQ candidates merged",
            website_id=str(wid),
            topics=fq.get("topics"),
            with_faqs=fq.get("with_faqs"),
        )
    except Exception as exc:
        logger.warning("FAQ intelligence step failed (non-fatal)", website_id=str(wid), error=str(exc))

    # Content Brief Generator (Component 7) — top-5 only, premium model, one call.
    # Phase 0 Step 6: now also writes the keyword-specific business_context block
    # (brand/product/features/conversion_goal/cta_url/workflow_example/brand_angle).
    from modules.content_generation.brief_generator import BriefGenerator
    with Session(engine) as session:
        briefs = BriefGenerator(session, wid).generate()
    logger.info("Content briefs generated", website_id=str(wid), briefs=briefs.get("briefs"))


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
# Competitor keyword-gap helper (DataForSEO Domain Intersection)
# ---------------------------------------------------------------------------

def _run_competitor_gap_analysis(engine, wid: uuid.UUID) -> None:
    """
    Compare the client's domain against their #1 competitor
    (BusinessUnderstanding.competitors[0]) via the DataForSEO Domain Intersection
    endpoint, score + cap the result, and upsert into competitor_gap_analysis.

    Skips silently if there's no competitor on record or DataForSEO returns
    nothing. Uses the website's own location_code / language_code.
    """
    from core.database.models import (
        BusinessUnderstanding,
        CompetitorGapAnalysis,
        Website,
    )
    from infrastructure.dataforseo.client import DataForSEOClient
    from modules.gaps.competitor_gap_engine import build_competitor_gaps

    if not settings.dataforseo_login or not settings.dataforseo_password:
        logger.info("Competitor gap skipped — DataForSEO not configured", website_id=str(wid))
        return

    with Session(engine) as session:
        website = session.query(Website).filter(Website.id == wid).first()
        bu = (
            session.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == wid)
            .first()
        )
        if website is None:
            return

        our_domain = website.domain
        location_code = website.location_code
        language_code = website.language_code

        competitors = (bu.competitors if bu else None) or []
        top_competitor = competitors[0] if competitors else None

    if not top_competitor or not top_competitor.get("url"):
        logger.info("Competitor gap skipped — no competitor on record", website_id=str(wid))
        return

    competitor_domain = top_competitor["url"]
    competitor_name = top_competitor.get("name") or competitor_domain

    client = DataForSEOClient()
    raw_gaps = client.get_competitor_keyword_gap(
        our_domain=our_domain,
        competitor_domain=competitor_domain,
        location_code=location_code,
        language_code=language_code,
    )

    scored = build_competitor_gaps(raw_gaps)

    with Session(engine) as session:
        session.query(CompetitorGapAnalysis).filter(
            CompetitorGapAnalysis.website_id == wid
        ).delete(synchronize_session=False)
        session.commit()
        session.add(CompetitorGapAnalysis(
            website_id=wid,
            competitor_domain=competitor_domain,
            competitor_name=competitor_name,
            gaps=scored["gaps"],
            total_gaps_found=scored["total_gaps_found"],
            summary=scored["summary"],
        ))
        session.commit()

    logger.info(
        "Competitor gap analysis saved",
        website_id=str(wid),
        competitor=competitor_domain,
        shown=len(scored["gaps"]),
        total_found=scored["total_gaps_found"],
    )

    # SERP signal collection (Component 3B): register the competitor-gap keywords
    # into the Topic Registry with signal="serp" + real volume/KD payload. The
    # legacy competitor_gap_analysis table above keeps the existing dashboard
    # working; this adds the registry signal the demand scorer will weigh.
    from modules.gaps.serp_collector import SerpCollector

    with Session(engine) as session:
        serp = SerpCollector(session, wid).collect(raw_gaps, competitor_domain=competitor_domain)
    logger.info(
        "SERP signals registered",
        website_id=str(wid),
        registered=serp["registered"],
        candidates=serp["candidates"],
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
