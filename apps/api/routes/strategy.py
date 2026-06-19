"""
Phase 3 API routes — authority, gaps, links, strategy, content plan, run-phase3.

All routes live under /api/v1/websites/{website_id}/... and are registered
alongside the existing websites router in routes/__init__.py.
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.routes.auth import require_feature
from modules.billing.entitlements import recommendation_limit
from core.database import get_db
from core.database.models import (
    Website,
    Topic,
    TopicalAuthorityScore,
    ContentGap,
    SeoRecommendation,
    InternalLinkSuggestion,
    ContentPlan,
    Page,
    StrategicContentGaps,
    FunnelRiskReport,
    CompetitorGapAnalysis,
    User,
)
from core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter()


# ---------------------------------------------------------------------------
# GET /{website_id}/authority
# ---------------------------------------------------------------------------

@router.get("/{website_id}/authority")
async def get_authority_scores(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("authority")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return topical authority scores for all parent topics."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    scores_r = await db.execute(
        select(TopicalAuthorityScore)
        .where(TopicalAuthorityScore.website_id == website_id)
        .order_by(TopicalAuthorityScore.overall_score.desc())
    )
    scores = scores_r.scalars().all()

    # Tier cap: Starter (and below) see only their plan's slice of topical
    # authority clusters (highest overall_score first); Pro+ see more. Enforced
    # here so the raw list AND the Zone Matrix derived from it can never exceed
    # the plan — the slice is the security boundary, not just a UI cosmetic.
    limit = recommendation_limit(current_user)
    total_available = len(scores)
    capped = limit is not None and total_available > limit
    if limit is not None:
        scores = scores[:limit]

    # Phase 3 Module 4 — Zone Matrix summary (counts per zone for the FE grid).
    # Computed over the capped slice so the grid matches the clusters shown.
    zone_counts = {"A": 0, "B": 0, "C": 0, "D": 0}
    for s in scores:
        if s.zone in zone_counts:
            zone_counts[s.zone] += 1
    zones_computed = any(s.zone for s in scores)

    return {
        "website_id": str(website_id),
        "topics_scored": len(scores),
        "total_available": total_available,
        "capped": capped,
        "zone_matrix": {
            "computed": zones_computed,
            "counts": zone_counts,
        },
        "authority_scores": [
            {
                "topic_id": str(s.topic_id) if s.topic_id else None,
                "topic_name": s.topic_name,
                "coverage_score": s.coverage_score,
                "depth_score": s.depth_score,
                "overall_score": s.overall_score,
                "page_count": s.page_count,
                "avg_word_count": s.avg_word_count,
                "funnel_balance": {
                    "tofu": s.tofu_ratio,
                    "mofu": s.mofu_ratio,
                    "bofu": s.bofu_ratio,
                },
                "expected_subtopics": s.expected_subtopics or [],
                "found_subtopics": s.found_subtopics or [],
                "missing_subtopics": s.missing_subtopics or [],
                "weak_pages": s.weak_pages or [],
                "llm_assessment": s.llm_assessment,
                # Phase 3 Module 4 — Zone Matrix
                "zone": s.zone,
                "zone_reason": s.zone_reason,
                "citability_potential": s.citability_potential,
                "action_priority": s.action_priority,
                "computed_at": s.computed_at.isoformat() if s.computed_at else None,
            }
            for s in scores
        ],
    }


# ---------------------------------------------------------------------------
# GET /{website_id}/content-gaps
# ---------------------------------------------------------------------------

@router.get("/{website_id}/content-gaps")
async def get_content_gaps(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("gaps_view")),
    priority: str | None = Query(None, description="Filter: high | medium | low"),
    funnel_stage: str | None = Query(None, description="Filter: TOFU | MOFU | BOFU"),
    intent: str | None = Query(None, description="Filter: informational | commercial | transactional"),
    gap_type: str | None = Query(None, description="Filter: subtopic | funnel | faq | entity | thin_cluster"),
    include_addressed: bool = Query(False, description="Include gaps already marked as addressed"),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return detected content gaps, optionally filtered."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    query = select(ContentGap).where(ContentGap.website_id == website_id)

    if not include_addressed:
        query = query.where(ContentGap.is_addressed.is_(False))
    if priority:
        query = query.where(ContentGap.priority == priority)
    if funnel_stage:
        query = query.where(ContentGap.funnel_stage == funnel_stage)
    if intent:
        query = query.where(ContentGap.intent == intent)
    if gap_type:
        query = query.where(ContentGap.gap_type == gap_type)

    # Order: high → medium → low, then newest first
    priority_order = {"high": 0, "medium": 1, "low": 2}
    gaps_r = await db.execute(query.order_by(ContentGap.created_at.desc()))
    gaps = gaps_r.scalars().all()
    gaps_sorted = sorted(gaps, key=lambda g: (priority_order.get(g.priority, 9),))

    # Tier cap: lower tiers see only their plan's slice (highest-priority first).
    # `total_available`/`capped` tell the FE how many gaps the cap is hiding so it
    # can show an "upgrade to unlock all" CTA (the slice is the security boundary).
    limit = recommendation_limit(current_user)
    total_available = len(gaps_sorted)
    capped = limit is not None and total_available > limit
    if limit is not None:
        gaps_sorted = gaps_sorted[:limit]

    return {
        "website_id": str(website_id),
        "total_gaps": len(gaps_sorted),
        "total_available": total_available,
        "capped": capped,
        "content_gaps": [
            {
                "id": str(g.id),
                "topic": g.topic,
                "subtopic": g.subtopic,
                "gap_type": g.gap_type,
                "intent": g.intent,
                "funnel_stage": g.funnel_stage,
                "priority": g.priority,
                "reason": g.reason,
                "is_addressed": g.is_addressed,
                "created_at": g.created_at.isoformat(),
            }
            for g in gaps_sorted
        ],
    }


# ---------------------------------------------------------------------------
# GET /{website_id}/strategic-content-gaps  (Phase 3 Module 8)
# ---------------------------------------------------------------------------

@router.get("/{website_id}/strategic-content-gaps")
async def get_strategic_content_gaps(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("gaps_view")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Return the three LLM-generated strategic gap buckets:
      - ai_citation_gaps  : topics to build for AI citation
      - click_worthy_gaps : topics with low zero-click risk
      - quick_win_gaps    : page-level fixes for existing URLs

    Always 200. Returns `computed: false` with empty lists if the LLM pass
    hasn't run yet (FE renders an empty state).
    """
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    row_r = await db.execute(
        select(StrategicContentGaps).where(StrategicContentGaps.website_id == website_id)
    )
    row = row_r.scalar_one_or_none()

    if row is None:
        return {
            "website_id": str(website_id),
            "computed": False,
            "summary": "",
            "ai_citation_gaps": [],
            "click_worthy_gaps": [],
            "quick_win_gaps": [],
            "computed_at": None,
        }

    return {
        "website_id": str(website_id),
        "computed": True,
        "summary": row.summary or "",
        "ai_citation_gaps": row.ai_citation_gaps or [],
        "click_worthy_gaps": row.click_worthy_gaps or [],
        "quick_win_gaps": row.quick_win_gaps or [],
        "computed_at": row.computed_at.isoformat() if row.computed_at else None,
    }


# ---------------------------------------------------------------------------
# GET /{website_id}/competitor-gaps  (DataForSEO Domain Intersection)
# ---------------------------------------------------------------------------

@router.get("/{website_id}/competitor-gaps")
async def get_competitor_gaps(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("competitor")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Return the competitor keyword-gap: keywords the client's #1 competitor ranks
    for that the client doesn't, scored and capped (≤15) for the dashboard.

    Always 200. Returns `computed: false` with an empty list if the analysis
    hasn't run yet (FE renders an empty state).
    """
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    row_r = await db.execute(
        select(CompetitorGapAnalysis).where(CompetitorGapAnalysis.website_id == website_id)
    )
    row = row_r.scalar_one_or_none()

    if row is None:
        return {
            "website_id": str(website_id),
            "computed": False,
            "competitor_domain": None,
            "competitor_name": None,
            "summary": "",
            "total_gaps_found": 0,
            "gaps": [],
            "computed_at": None,
        }

    return {
        "website_id": str(website_id),
        "computed": True,
        "competitor_domain": row.competitor_domain,
        "competitor_name": row.competitor_name,
        "summary": row.summary or "",
        "total_gaps_found": row.total_gaps_found or 0,
        "gaps": row.gaps or [],
        "computed_at": row.computed_at.isoformat() if row.computed_at else None,
    }


# ---------------------------------------------------------------------------
# GET /{website_id}/validated-gaps  (Signal-Validated Gap Architecture)
# ---------------------------------------------------------------------------

def _brief_view(brief: dict | None) -> dict | None:
    """Project the content brief down to ONLY the fields the dashboard renders.

    The stored `content_brief` carries heavy research blobs (full SERP
    intelligence, competitor headings/entities, information-gain reports, FAQ
    candidate lists, business context). None of it is shown in the UI, so it must
    not be shipped to the client — it bloats the payload and leaks competitor
    research. The article generator reads the brief straight from the DB, so this
    projection does not affect generation. Mirrors the FE `ContentBrief` type.
    """
    if not brief:
        return None
    aeo = brief.get("aeo_classification") or {}
    return {
        "topic": brief.get("topic"),
        "primary_keyword": brief.get("primary_keyword"),
        "entity_cluster": brief.get("entity_cluster") or [],
        "search_volume": brief.get("search_volume"),
        "keyword_difficulty": brief.get("keyword_difficulty"),
        "data_confidence": brief.get("data_confidence"),
        "content_format": brief.get("content_format"),
        "aeo_classification": (
            {"type": aeo.get("type"), "reason": aeo.get("reason")} if aeo else None
        ),
        "answer_first_opening": brief.get("answer_first_opening"),
        "schema_to_implement": brief.get("schema_to_implement"),
        "funnel_stage": brief.get("funnel_stage"),
        "conversion_logic": brief.get("conversion_logic"),
        "entity_cluster_coverage_instruction": brief.get("entity_cluster_coverage_instruction"),
        "rationale": brief.get("rationale"),
    }


def _gap_row(t: Topic) -> dict:
    """Serialise a scored registry topic for the dashboard.

    Only the fields the client Gap Analysis tab renders are returned. The internal
    scoring detail (business_fit, market_demand_score, score_breakdown,
    demand_provenance, raw intent) is used by the scorer/admin tooling, not the
    client UI, so it is intentionally not shipped to the client.
    """
    return {
        "topic_id": str(t.id),
        "rank": t.gap_rank,
        "topic": t.canonical_name or t.name,
        "unified_score": round(t.unified_score, 1) if t.unified_score is not None else None,
        "signals": [k for k, v in (t.signals or {}).items() if v],
        "brief": _brief_view(t.content_brief),
    }


@router.get("/{website_id}/validated-gaps")
async def get_validated_gaps(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("gaps_view")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Signal-Validated Gap Architecture output: a single ranked list of validated
    content gaps, replacing the disconnected gap sections.

      - top_gaps      : rank 1-5, each carrying a full content brief
      - reserve_gaps  : rank 6-15, validated but not this cycle's focus
      - enhancement   : existing pages to strengthen (Validation Gate Rule 3)

    Always 200. `computed: false` if the gap pipeline hasn't produced scored
    topics yet (FE renders an empty state).
    """
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    scored_r = await db.execute(
        select(Topic)
        .where(Topic.website_id == website_id, Topic.gap_tier.in_(("brief", "reserve")))
        .order_by(Topic.gap_rank)
    )
    scored = scored_r.scalars().all()

    enh_r = await db.execute(
        select(Topic)
        .where(Topic.website_id == website_id, Topic.validation_status == "enhancement")
        .order_by(Topic.market_demand_score.desc())
    )
    enhancement = enh_r.scalars().all()

    top_gaps = [_gap_row(t) for t in scored if t.gap_tier == "brief"]
    reserve_gaps = [_gap_row(t) for t in scored if t.gap_tier == "reserve"]

    # Tier cap: Starter (and below) see only their plan's slice of the validated
    # top gaps; Pro+ see the full brief set. Enforced here so the FE can never
    # request more than the plan allows. The reserve pool (ranks beyond the brief
    # set) is suppressed for capped tiers too — it must not leak via the raw API.
    limit = recommendation_limit(current_user)
    # Everything a Pro+ account would unlock here: the full brief set + reserve pool.
    total_available = len(top_gaps) + len(reserve_gaps)
    capped = limit is not None and total_available > limit
    if limit is not None:
        top_gaps = top_gaps[:limit]
        reserve_gaps = []

    return {
        "website_id": str(website_id),
        "computed": bool(scored),
        "capped": capped,
        "total_available": total_available,
        "top_gaps": top_gaps,
        "reserve_gaps": reserve_gaps,
        "enhancement_gaps": [
            {
                "topic": t.canonical_name or t.name,
                "intent": t.intent,
                "max_page_similarity": ((t.validation_detail or {}).get("rule3_coverage") or {}).get("max_similarity"),
                "signals": [k for k, v in (t.signals or {}).items() if v],
            }
            for t in enhancement
        ],
        "counts": {
            "top": len(top_gaps),
            "reserve": len(reserve_gaps),
            "enhancement": len(enhancement),
        },
    }


# ---------------------------------------------------------------------------
# GET /{website_id}/content-roadmap  (validated-gap weekly plan)
# ---------------------------------------------------------------------------

@router.get("/{website_id}/content-roadmap")
async def get_content_roadmap(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("strategy")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Return the validated-gap top-5 as a weekly content roadmap.

    Rank 1 → Week 1, Rank 2 → Week 2, etc. Each item carries the full content
    brief plus a topic_id for the generate-from-topic draft endpoint.

    Returns ContentPlanData-compatible shape so the existing PlanTab/WeekSection
    components work without changes. When this endpoint returns data the
    dashboard uses it instead of the old content_plans table.
    """
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    topics_r = await db.execute(
        select(Topic)
        .where(Topic.website_id == website_id, Topic.gap_tier == "brief")
        .order_by(Topic.gap_rank)
    )
    topics = topics_r.scalars().all()

    # Tier cap: lower tiers get a shorter gap-plan roadmap (top-ranked first).
    # total_available/capped drive the "unlock the full roadmap" CTA on the FE.
    limit = recommendation_limit(current_user)
    total_available = len(topics)
    capped = limit is not None and total_available > limit
    if limit is not None:
        topics = topics[:limit]

    if not topics:
        return {
            "website_id": str(website_id),
            "source": "validated_gaps",
            "total_items": 0,
            "total_available": total_available,
            "capped": capped,
            "weeks": [],
        }

    weeks = []
    for t in topics:
        brief = t.content_brief or {}
        payload = t.signal_payload or {}
        serp = payload.get("serp") or {}
        schema = brief.get("schema_to_implement")

        item = {
            "id": str(t.id),
            "topic_id": str(t.id),
            "content_title": brief.get("primary_keyword") or t.canonical_name or t.name,
            "content_type": brief.get("content_format") or "guide",
            "target_topic": t.canonical_name or t.name,
            "target_funnel_stage": brief.get("funnel_stage") or "TOFU",
            "target_intent": t.intent or "informational",
            "priority": t.gap_rank or 1,
            "rationale": brief.get("rationale"),
            "status": "pending",
            "target_keyword": brief.get("primary_keyword") or t.canonical_name,
            "search_volume": serp.get("search_volume"),
            "keyword_difficulty": serp.get("keyword_difficulty"),
            "cpc": serp.get("cpc"),
            "trend_score": None,
            "related_keywords": brief.get("entity_cluster") or [],
            "keyword_source": "community" if not serp.get("search_volume") else "dataforseo",
            "aeo_content_format": brief.get("content_format") or "guide",
            "zero_click_risk": None,
            "schema_to_implement": [schema] if isinstance(schema, str) else (schema or ["Article"]),
            "answer_first_opening_suggestion": brief.get("answer_first_opening"),
            "faq_questions_to_include": [],
            "author_signal_needed": False,
            "author_signal_reason": None,
            "estimated_citability_score_target": 70,
            "unified_score": round(t.unified_score, 1) if t.unified_score else None,
            "business_fit": round(t.business_fit, 2) if t.business_fit else None,
            "aeo_classification": brief.get("aeo_classification"),
            "conversion_logic": brief.get("conversion_logic"),
            "entity_cluster_coverage_instruction": brief.get("entity_cluster_coverage_instruction"),
        }
        weeks.append({"week_number": t.gap_rank or 1, "items": [item]})

    return {
        "website_id": str(website_id),
        "source": "validated_gaps",
        "total_items": len(topics),
        "total_available": total_available,
        "capped": capped,
        "weeks": weeks,
    }


# ---------------------------------------------------------------------------
# GET /{website_id}/funnel-risk  (Phase 3 Module 7)
# ---------------------------------------------------------------------------

@router.get("/{website_id}/funnel-risk")
async def get_funnel_risk(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("strategy")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Return the Funnel/TOFU Risk Report:
      - rule-based counts of TOFU/MOFU/BOFU pages + risk subsets
      - LLM-generated TOFU action plan (4 URL buckets)
      - MOFU/BOFU protection score + reasoning

    Always 200. `computed: false` with zero counts if the worker hasn't run yet.
    """
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    row_r = await db.execute(
        select(FunnelRiskReport).where(FunnelRiskReport.website_id == website_id)
    )
    row = row_r.scalar_one_or_none()

    if row is None:
        return {
            "website_id": str(website_id),
            "computed": False,
            "stats": {
                "total_tofu_pages": 0,
                "total_mofu_pages": 0,
                "total_bofu_pages": 0,
                "high_risk_tofu_pages": 0,
                "tofu_citation_ready": 0,
                "tofu_neither_citable_nor_click_worthy": 0,
            },
            "urgent_message": "",
            "tofu_action_plan": {
                "optimise_for_citation": [],
                "add_unique_data_to_protect_clicks": [],
                "rebuild_as_comparison": [],
                "consolidate_or_remove": [],
            },
            "mofu_bofu_protection_score": None,
            "mofu_bofu_reasoning": "",
            "computed_at": None,
        }

    return {
        "website_id": str(website_id),
        "computed": True,
        "stats": {
            "total_tofu_pages": row.total_tofu_pages,
            "total_mofu_pages": row.total_mofu_pages,
            "total_bofu_pages": row.total_bofu_pages,
            "high_risk_tofu_pages": row.high_risk_tofu_pages,
            "tofu_citation_ready": row.tofu_citation_ready,
            "tofu_neither_citable_nor_click_worthy": row.tofu_neither_citable_nor_click_worthy,
        },
        "urgent_message": row.urgent_message or "",
        "tofu_action_plan": row.tofu_action_plan or {
            "optimise_for_citation": [],
            "add_unique_data_to_protect_clicks": [],
            "rebuild_as_comparison": [],
            "consolidate_or_remove": [],
        },
        "mofu_bofu_protection_score": row.mofu_bofu_protection_score,
        "mofu_bofu_reasoning": row.mofu_bofu_reasoning or "",
        "computed_at": row.computed_at.isoformat() if row.computed_at else None,
    }


# ---------------------------------------------------------------------------
# GET /{website_id}/link-suggestions
# ---------------------------------------------------------------------------

@router.get("/{website_id}/link-suggestions")
async def get_link_suggestions(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("strategy")),
    min_relevance: float = Query(0.5, description="Minimum cosine relevance score (0–1)"),
    status: str | None = Query(None, description="Filter: pending | applied | dismissed"),
    limit: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return internal link suggestions ordered by relevance."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    # Project only scalar columns to avoid loading Page relationships (content_chunks etc.)
    query = (
        select(
            InternalLinkSuggestion.id,
            InternalLinkSuggestion.source_page_id,
            InternalLinkSuggestion.target_page_id,
            InternalLinkSuggestion.anchor_text,
            InternalLinkSuggestion.relevance_score,
            InternalLinkSuggestion.reason,
            InternalLinkSuggestion.status,
            Page.url.label("source_url"),
            Page.title.label("source_title"),
        )
        .join(Page, InternalLinkSuggestion.source_page_id == Page.id)
        .where(Page.website_id == website_id)
        .where(InternalLinkSuggestion.relevance_score >= min_relevance)
    )
    if status:
        query = query.where(InternalLinkSuggestion.status == status)

    query = query.order_by(InternalLinkSuggestion.relevance_score.desc()).limit(limit)

    rows_r = await db.execute(query)
    rows = rows_r.all()

    # Collect target page url/title in a single column-projection query
    target_ids = list({r.target_page_id for r in rows if r.target_page_id})
    target_pages: dict[uuid.UUID, tuple] = {}
    if target_ids:
        tp_r = await db.execute(
            select(Page.id, Page.url, Page.title).where(Page.id.in_(target_ids))
        )
        for row in tp_r.all():
            target_pages[row.id] = row

    return {
        "website_id": str(website_id),
        "total_suggestions": len(rows),
        "link_suggestions": [
            {
                "id": str(r.id),
                "source_page": {
                    "id": str(r.source_page_id),
                    "url": r.source_url,
                    "title": r.source_title,
                },
                "target_page": {
                    "id": str(r.target_page_id),
                    "url": target_pages[r.target_page_id].url if r.target_page_id in target_pages else None,
                    "title": target_pages[r.target_page_id].title if r.target_page_id in target_pages else None,
                },
                "anchor_text": r.anchor_text,
                "relevance_score": round(r.relevance_score, 4),
                "reason": r.reason,
                "status": r.status,
            }
            for r in rows
        ],
    }


# ---------------------------------------------------------------------------
# GET /{website_id}/seo-strategy
# ---------------------------------------------------------------------------

@router.get("/{website_id}/seo-strategy")
async def get_seo_strategy(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("strategy")),
    status: str | None = Query(None, description="Filter: pending | in_progress | done | dismissed"),
    priority: str | None = Query(None, description="Filter: critical | high | medium | low"),
    recommendation_type: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return SEO recommendations ordered by priority."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    # Fetch the special strategy_analysis row separately for rich frontend rendering
    analysis_r = await db.execute(
        select(SeoRecommendation)
        .where(SeoRecommendation.website_id == website_id)
        .where(SeoRecommendation.recommendation_type == "strategy_analysis")
        .order_by(SeoRecommendation.created_at.desc())
        .limit(1)
    )
    analysis_row = analysis_r.scalar_one_or_none()
    analysis_payload = analysis_row.payload if analysis_row else {}

    # Blog recommendation rows only (exclude the special analysis row)
    query = (
        select(SeoRecommendation)
        .where(SeoRecommendation.website_id == website_id)
        .where(SeoRecommendation.recommendation_type != "strategy_analysis")
    )
    if status:
        query = query.where(SeoRecommendation.status == status)
    if priority:
        query = query.where(SeoRecommendation.priority == priority)
    if recommendation_type:
        query = query.where(SeoRecommendation.recommendation_type == recommendation_type)

    recs_r = await db.execute(query.order_by(SeoRecommendation.created_at.desc()))
    recs = recs_r.scalars().all()

    priority_order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    recs_sorted = sorted(recs, key=lambda r: priority_order.get(r.priority, 9))

    # Tier cap: Starter (and below) see only their plan's number of SEO blog
    # recommendations (highest-priority first); Pro+ see all. The strategy engine
    # always generates 5 — the slice is what each tier is entitled to view.
    limit = recommendation_limit(current_user)
    total_available = len(recs_sorted)
    capped = limit is not None and total_available > limit
    if limit is not None:
        recs_sorted = recs_sorted[:limit]

    return {
        "website_id": str(website_id),
        "total_recommendations": len(recs_sorted),
        "total_available": total_available,
        "capped": capped,
        "strategic_summary": analysis_row.description if analysis_row else None,
        "focus_areas": (analysis_payload or {}).get("focus_areas") or [],
        "business_deep_dive": (analysis_payload or {}).get("business_deep_dive"),
        "audience_personas": (analysis_payload or {}).get("audience_personas") or [],
        "industry_analysis": (analysis_payload or {}).get("industry_analysis"),
        "news_insights": (analysis_payload or {}).get("news_insights") or [],
        "calendar_opportunities": (analysis_payload or {}).get("calendar_opportunities") or [],
        "funnel_distribution": (analysis_payload or {}).get("funnel_distribution"),
        # Phase 3 Module 11 — Monthly Content Mix
        "recommended_monthly_mix": (analysis_payload or {}).get("recommended_monthly_mix"),
        "recommendations": [
            {
                "id": str(r.id),
                "type": r.recommendation_type,
                "priority": r.priority,
                "title": r.title,
                "description": r.description,
                "payload": r.payload,
                "status": r.status,
                "created_at": r.created_at.isoformat(),
                # AEO fields
                "zero_click_risk": (r.payload or {}).get("zero_click_risk"),
                "zero_click_risk_reason": (r.payload or {}).get("zero_click_risk_reason"),
                "recommended_angle": (r.payload or {}).get("recommended_angle"),
                "content_format": (r.payload or {}).get("content_format"),
                "schema_to_implement": (r.payload or {}).get("schema_to_implement") or [],
                "citation_vs_clicks": (r.payload or {}).get("citation_vs_clicks"),
                "urgency": (r.payload or {}).get("urgency"),
                # Keyword intelligence from DataForSEO (new — populated after re-run)
                "content_mix_type": (r.payload or {}).get("content_mix_type"),
                "target_keyword": (r.payload or {}).get("target_keyword"),
                "search_volume": (r.payload or {}).get("search_volume"),
                "keyword_difficulty": (r.payload or {}).get("keyword_difficulty"),
                "long_tail_variants": (r.payload or {}).get("long_tail_variants") or [],
                "featured_snippet_opportunity": (r.payload or {}).get("featured_snippet_opportunity"),
            }
            for r in recs_sorted
        ],
    }


# ---------------------------------------------------------------------------
# GET /{website_id}/content-plan
# ---------------------------------------------------------------------------

@router.get("/{website_id}/content-plan")
async def get_content_plan(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("calendar")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return the content plan grouped by week number."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    plans_r = await db.execute(
        select(ContentPlan)
        .where(ContentPlan.website_id == website_id)
        .order_by(ContentPlan.week_number, ContentPlan.priority)
    )
    plans = plans_r.scalars().all()

    # Group by week
    weeks: dict[int, list] = {}
    for plan in plans:
        weeks.setdefault(plan.week_number, []).append(
            {
                "id": str(plan.id),
                "content_title": plan.content_title,
                "content_type": plan.content_type,
                "target_topic": plan.target_topic,
                "target_funnel_stage": plan.target_funnel_stage,
                "target_intent": plan.target_intent,
                "priority": plan.priority,
                "rationale": plan.rationale,
                "status": plan.status,
                "target_keyword": plan.target_keyword,
                "search_volume": plan.search_volume,
                "keyword_difficulty": plan.keyword_difficulty,
                "cpc": plan.cpc,
                "trend_score": plan.trend_score,
                "related_keywords": plan.related_keywords or [],
                "keyword_source": plan.keyword_source,
                # Phase 3 Module 12 — AEO/GEO fields per content piece
                "aeo_content_format": plan.aeo_content_format,
                "zero_click_risk": plan.zero_click_risk,
                "schema_to_implement": plan.schema_to_implement or [],
                "answer_first_opening_suggestion": plan.answer_first_opening_suggestion,
                "faq_questions_to_include": plan.faq_questions_to_include or [],
                "author_signal_needed": plan.author_signal_needed,
                "author_signal_reason": plan.author_signal_reason,
                "estimated_citability_score_target": plan.estimated_citability_score_target,
            }
        )

    return {
        "website_id": str(website_id),
        "total_items": len(plans),
        "weeks": [
            {"week_number": wk, "items": items}
            for wk, items in sorted(weeks.items())
        ],
    }


# ---------------------------------------------------------------------------
# POST /{website_id}/run-phase3
# ---------------------------------------------------------------------------

@router.post("/{website_id}/run-phase3")
async def run_phase3(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("generation")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    ADMIN-ONLY manual trigger for the Phase 3 pipeline:
    authority → gaps → links → strategy → content plan.

    The client onboarding flow never needs this — Phase 3 auto-chains off the
    analysis task. Guarded so a chain that is already queued/running is never
    double-queued (duplicate parallel chains used to race each other's
    delete+insert writes and corrupt results).
    """
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    # Guard: Phase 2 must be done (topics must exist)
    from core.database.models import Topic
    from sqlalchemy import func as sa_func
    topics_r = await db.execute(
        select(sa_func.count(Topic.id)).where(Topic.website_id == website_id)
    )
    if (topics_r.scalar() or 0) == 0:
        raise HTTPException(
            status_code=422,
            detail="Phase 2 analysis not complete. Run analysis first.",
        )

    # Guard: don't start a second chain while one is queued or running.
    from apps.api.pipeline_status import ACTIVE_STATUSES, compute_pipeline_state
    state = await compute_pipeline_state(db, website_id)
    active = [
        s["stage"] for s in state["stages"]
        if s["stage"] != "analysis" and s["status"] in ACTIVE_STATUSES
    ]
    if active:
        return {
            "status": "already_running",
            "website_id": str(website_id),
            "message": f"Phase 3 already in progress (stage: {active[0]}). Not re-queued.",
        }

    from apps.worker.pipeline_state import trigger_stage
    trigger_stage(None, str(website_id), "authority")

    logger.info("Phase 3 pipeline triggered manually", website_id=str(website_id))

    return {
        "status": "queued",
        "website_id": str(website_id),
        "message": (
            "Phase 3 pipeline started: authority → gaps → links → strategy → content plan. "
            "Poll /authority, /content-gaps, /link-suggestions, /seo-strategy, /content-plan for results."
        ),
    }
