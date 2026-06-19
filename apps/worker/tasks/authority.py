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
    from apps.worker.pipeline_state import (
        acquire_stage_lock, release_stage_lock, mark_stage, chain_stage,
    )

    lock_token = acquire_stage_lock(website_id, "authority")
    if lock_token is None:
        logger.info("Authority scoring already running — skipping duplicate", website_id=website_id)
        return {"status": "skipped_duplicate", "website_id": website_id}

    logger.info("Starting authority scoring", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    mark_stage(engine, website_id, "authority", "in_progress")

    try:
        wid = uuid.UUID(website_id)

        # 1. Build a short business context string from Phase 2 data + capture
        #    Phase 3 AEO fields for the zone classifier (must read inside session).
        bu_ctx: dict = {}
        with Session(engine) as session:
            bu = (
                session.query(BusinessUnderstanding)
                .filter(BusinessUnderstanding.website_id == wid)
                .first()
            )
            website = session.query(Website).filter(Website.id == wid).first()
            domain = website.domain if website else website_id

            if bu:
                bu_ctx = {
                    "business_model": bu.business_model,
                    "target_audience": bu.target_audience,
                    "industry_vertical": (bu.raw_analysis or {}).get("industry_vertical")
                        if isinstance(bu.raw_analysis, dict) else None,
                    "entity_type": bu.entity_type,
                    "ai_search_query_types": list(bu.ai_search_query_types or []),
                    "ai_protected_query_types": list(bu.ai_protected_query_types or []),
                }
                parts = [
                    f"Business: {bu_ctx['business_model'] or 'unknown'}",
                    f"Audience: {bu_ctx['target_audience'] or 'unknown'}",
                    f"Industry: {bu_ctx['industry_vertical'] or ''}",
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
            # Still counts as done — continue the chain so the rest of the
            # pipeline (gaps → links → strategy → plan) completes.
            mark_stage(engine, website_id, "authority", "completed")
            chain_stage(engine, website_id, "gaps")
            return {"status": "skipped", "reason": "no topics found"}

        # 2.5 — Phase 3 Module 4: Zone Matrix classification (best-effort).
        # Adds zone/zone_reason/citability_potential/action_priority/recommended_format
        # to each score_row. Falls back to leaving those NULL if the LLM batch fails.
        zone_map = _classify_zones(score_rows, bu_ctx)
        for row in score_rows:
            z = zone_map.get(row["topic_name"]) or {}
            row["zone"] = z.get("zone")
            row["zone_reason"] = z.get("zone_reason")
            row["citability_potential"] = z.get("citability_potential")
            row["action_priority"] = z.get("action_priority")
            row["recommended_format"] = z.get("recommended_format")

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
                    # Phase 3 Module 4 — Zone Matrix
                    zone=row.get("zone"),
                    zone_reason=row.get("zone_reason"),
                    citability_potential=row.get("citability_potential"),
                    action_priority=row.get("action_priority"),
                )
                session.add(score)

            session.commit()

        logger.info(
            "Authority scores saved",
            count=len(score_rows),
            zoned=sum(1 for r in score_rows if r.get("zone")),
            website_id=website_id,
        )

        # 4. Mark done, then auto-trigger content gap detection
        mark_stage(engine, website_id, "authority", "completed")
        chain_stage(engine, website_id, "gaps")

        return {
            "status": "completed",
            "website_id": website_id,
            "topics_scored": len(score_rows),
        }

    except Exception as exc:
        logger.error("Authority scoring failed", website_id=website_id, error=str(exc))
        final = self.request.retries >= self.max_retries
        mark_stage(engine, website_id, "authority",
                   "failed" if final else "queued", error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        release_stage_lock(website_id, "authority", lock_token)
        engine.dispose()


# ---------------------------------------------------------------------------
# Phase 3 Module 4 — Zone Matrix helper
# ---------------------------------------------------------------------------

def _classify_zones(score_rows: list[dict], bu_ctx: dict) -> dict[str, dict]:
    """
    Run ZoneClassifier over all score_rows. Non-fatal — returns {} on any failure.

    Picks the top 5 page titles per cluster as evidence for the LLM.
    """
    try:
        from modules.authority.zone_classifier import ZoneClassifier
    except Exception as exc:
        logger.warning("Zone classifier import failed", error=str(exc))
        return {}

    clusters = []
    for row in score_rows:
        # Sample page titles for prompt context. weak_pages contains URLs we already
        # captured — but here we just need a few titles. Fall back to found_subtopics.
        sample_titles = (row.get("found_subtopics") or [])[:5]
        clusters.append({
            "topic_name": row["topic_name"],
            "coverage_score": row["coverage_score"],
            "page_count": row["page_count"],
            "sample_page_titles": sample_titles,
        })

    try:
        classifier = ZoneClassifier()
        return classifier.classify(
            clusters,
            business_model=bu_ctx.get("business_model"),
            industry_vertical=bu_ctx.get("industry_vertical"),
            entity_type=bu_ctx.get("entity_type"),
            ai_search_query_types=bu_ctx.get("ai_search_query_types"),
            ai_protected_query_types=bu_ctx.get("ai_protected_query_types"),
        )
    except Exception as exc:
        logger.warning("Zone classification failed (non-fatal)", error=str(exc))
        return {}
