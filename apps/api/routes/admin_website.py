"""
Admin website inspector — read-only, full-fidelity dump of everything the
platform has stored about a single website, plus an uncapped admin re-crawl.

Every route here is mounted under the hardened admin router's auth: they require
a valid admin session cookie (`_require_admin`), never a client bearer token, and
mutating routes (re-crawl) carry the double-submit CSRF token. This is a separate
control plane from the client API — it deliberately bypasses all entitlement
shaping / tier caps so an admin sees the raw rows, regardless of what the client
dashboard would surface.

All payloads exclude vector/embedding columns (not human-readable) and keep the
huge text blobs (`raw_html`, full `extracted_text`) out of list responses — those
are only returned by the per-page detail route.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from enum import Enum

from fastapi import APIRouter, Depends, HTTPException, Query
from pgvector.sqlalchemy import Vector
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.routes.admin import _require_admin
from core.config import settings
from core.database import get_db
from core.database.models import (
    AIVisibilityQuery,
    AIVisibilityResult,
    AIVisibilityRun,
    AnalysisSnapshot,
    ArticleDraft,
    ArticlePerformance,
    BusinessUnderstanding,
    CompetitorGapAnalysis,
    ContentCalendarItem,
    ContentGap,
    ContentPlan,
    ContentRefreshRecommendation,
    CrawlError,
    CrawlJob,
    CrawlStatus,
    EEATScore,
    Entity,
    EntityOptimizationPlan,
    FunnelRiskReport,
    GscKeywordSnapshot,
    InternalLinkSuggestion,
    Page,
    PageRestructure,
    PageTopic,
    PipelineRun,
    SeoRecommendation,
    StrategicContentGaps,
    Topic,
    TopicalAuthorityScore,
    User,
    Website,
)
from core.logging import get_logger
from modules.billing.entitlements import page_limit, resolve_tier

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/admin/websites", tags=["admin-website"])

# Heavy text columns kept out of list payloads (returned only on page detail).
_HEAVY_PAGE_COLS = {"raw_html", "extracted_text"}


# ---------------------------------------------------------------------------
# Generic ORM-row serializer
# ---------------------------------------------------------------------------

def _coerce(value):
    """JSON-safe scalar coercion for the values dedicated serializers can't pass
    straight through (datetimes, uuids, enums)."""
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, Enum):
        return value.value
    return value


def _row_to_dict(obj, *, exclude: set[str] = frozenset()) -> dict:
    """Dump every mapped column of an ORM row to a JSON-safe dict.

    Skips pgvector/embedding columns (not human-readable) and any name in
    `exclude`. JSON/dict/list columns pass through unchanged."""
    out: dict = {}
    for col in obj.__table__.columns:
        name = col.name
        if name in exclude:
            continue
        if name == "embedding" or isinstance(col.type, Vector):
            continue
        out[name] = _coerce(getattr(obj, name))
    return out


async def _get_website_or_404(website_id: uuid.UUID, db: AsyncSession) -> Website:
    website = (
        await db.execute(select(Website).where(Website.id == website_id))
    ).scalar_one_or_none()
    if website is None:
        raise HTTPException(status_code=404, detail="Website not found")
    return website


async def _dump(db: AsyncSession, model, website_id: uuid.UUID, order_col=None,
                *, exclude: set[str] = frozenset()) -> list[dict]:
    """Fetch + serialize every row of `model` for this website (FK = website_id)."""
    stmt = select(model).where(model.website_id == website_id)
    if order_col is not None:
        stmt = stmt.order_by(order_col)
    rows = (await db.execute(stmt)).scalars().all()
    return [_row_to_dict(r, exclude=exclude) for r in rows]


# ---------------------------------------------------------------------------
# Overview — website row, owner, crawl jobs, pipeline runs, snapshots, counts
# ---------------------------------------------------------------------------

@router.get("/{website_id}/overview")
async def admin_website_overview(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    website = await _get_website_or_404(website_id, db)

    owner = (
        await db.execute(select(User).where(User.id == website.user_id))
    ).scalar_one_or_none() if website.user_id else None

    crawl_jobs = (
        await db.execute(
            select(CrawlJob).where(CrawlJob.website_id == website_id)
            .order_by(CrawlJob.created_at.desc())
        )
    ).scalars().all()

    pipeline_runs = (
        await db.execute(
            select(PipelineRun).where(PipelineRun.website_id == website_id)
            .order_by(PipelineRun.created_at.desc())
        )
    ).scalars().all()

    snapshots = (
        await db.execute(
            select(AnalysisSnapshot).where(AnalysisSnapshot.website_id == website_id)
            .order_by(AnalysisSnapshot.captured_at.desc())
        )
    ).scalars().all()

    # CrawlError is scoped by crawl_job_id — join up to this website's jobs.
    crawl_errors = (
        await db.execute(
            select(CrawlError)
            .join(CrawlJob, CrawlError.crawl_job_id == CrawlJob.id)
            .where(CrawlJob.website_id == website_id)
            .order_by(CrawlError.created_at.desc())
            .limit(500)
        )
    ).scalars().all()

    business = (
        await db.execute(
            select(BusinessUnderstanding)
            .where(BusinessUnderstanding.website_id == website_id)
            .order_by(BusinessUnderstanding.created_at.desc())
        )
    ).scalars().first()

    # Row counts across every related table — the "what do we have" map.
    counts = await _section_counts(db, website_id)

    owner_out = None
    if owner is not None:
        owner_out = {
            **_row_to_dict(owner, exclude={"password_hash"}),
            "tier": resolve_tier(owner.plan_tier, owner.subscription_status),
        }

    return {
        "website": _row_to_dict(website),
        "owner": owner_out,
        "counts": counts,
        "crawl_jobs": [_row_to_dict(j) for j in crawl_jobs],
        "crawl_errors": [_row_to_dict(e) for e in crawl_errors],
        "pipeline_runs": [_row_to_dict(r) for r in pipeline_runs],
        "analysis_snapshots": [_row_to_dict(s) for s in snapshots],
        "business_understanding": _row_to_dict(business) if business else None,
    }


async def _count(db: AsyncSession, model, website_id: uuid.UUID) -> int:
    return (
        await db.execute(
            select(func.count()).select_from(model)
            .where(model.website_id == website_id)
        )
    ).scalar() or 0


async def _section_counts(db: AsyncSession, website_id: uuid.UUID) -> dict:
    # Tables with a direct website_id FK.
    models = {
        "pages": Page,
        "entities": Entity,
        "topics": Topic,
        "authority_scores": TopicalAuthorityScore,
        "content_gaps": ContentGap,
        "strategic_content_gaps": StrategicContentGaps,
        "competitor_gap_analyses": CompetitorGapAnalysis,
        "seo_recommendations": SeoRecommendation,
        "funnel_risk_reports": FunnelRiskReport,
        "content_plans": ContentPlan,
        "article_drafts": ArticleDraft,
        "content_calendar_items": ContentCalendarItem,
        "page_restructures": PageRestructure,
        "eeat_scores": EEATScore,
        "entity_optimization_plans": EntityOptimizationPlan,
        "gsc_keyword_snapshots": GscKeywordSnapshot,
        "ai_visibility_runs": AIVisibilityRun,
        "ai_visibility_queries": AIVisibilityQuery,
        "analysis_snapshots": AnalysisSnapshot,
    }
    out: dict[str, int] = {}
    for key, model in models.items():
        out[key] = await _count(db, model, website_id)

    # Tables scoped through a join (no direct website_id).
    out["crawl_errors"] = (
        await db.execute(
            select(func.count()).select_from(CrawlError)
            .join(CrawlJob, CrawlError.crawl_job_id == CrawlJob.id)
            .where(CrawlJob.website_id == website_id)
        )
    ).scalar() or 0
    out["internal_link_suggestions"] = (
        await db.execute(
            select(func.count()).select_from(InternalLinkSuggestion)
            .join(Page, InternalLinkSuggestion.source_page_id == Page.id)
            .where(Page.website_id == website_id)
        )
    ).scalar() or 0
    out["content_refresh_recommendations"] = (
        await db.execute(
            select(func.count()).select_from(ContentRefreshRecommendation)
            .join(Page, ContentRefreshRecommendation.page_id == Page.id)
            .where(Page.website_id == website_id)
        )
    ).scalar() or 0
    return out


# ---------------------------------------------------------------------------
# Raw crawled pages — light list + per-page full detail
# ---------------------------------------------------------------------------

@router.get("/{website_id}/pages")
async def admin_website_pages(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
    limit: int = Query(500, ge=1, le=5000),
    offset: int = Query(0, ge=0),
) -> dict:
    await _get_website_or_404(website_id, db)
    total = await _count(db, Page, website_id)
    rows = (
        await db.execute(
            select(Page).where(Page.website_id == website_id)
            .order_by(Page.depth, Page.url)
            .limit(limit).offset(offset)
        )
    ).scalars().all()
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "pages": [_row_to_dict(p, exclude=_HEAVY_PAGE_COLS) for p in rows],
    }


@router.get("/{website_id}/pages/{page_id}")
async def admin_website_page_detail(
    website_id: uuid.UUID,
    page_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    page = (
        await db.execute(
            select(Page).where(Page.id == page_id, Page.website_id == website_id)
        )
    ).scalar_one_or_none()
    if page is None:
        raise HTTPException(status_code=404, detail="Page not found")

    restructure = (
        await db.execute(select(PageRestructure).where(PageRestructure.page_id == page_id))
    ).scalar_one_or_none()

    return {
        "page": _row_to_dict(page),  # full — includes raw_html + extracted_text
        "restructure": _row_to_dict(restructure) if restructure else None,
    }


# ---------------------------------------------------------------------------
# Entities + topics
# ---------------------------------------------------------------------------

@router.get("/{website_id}/entities")
async def admin_website_entities(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    entities = await _dump(db, Entity, website_id)
    return {"total": len(entities), "entities": entities}


@router.get("/{website_id}/topics")
async def admin_website_topics(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    topics = await _dump(db, Topic, website_id)
    # page↔topic links, scoped to this website's topics
    pt_rows = (
        await db.execute(
            select(PageTopic)
            .join(Topic, PageTopic.topic_id == Topic.id)
            .where(Topic.website_id == website_id)
        )
    ).scalars().all()
    return {
        "total": len(topics),
        "topics": topics,
        "page_topics": [_row_to_dict(pt) for pt in pt_rows],
    }


# ---------------------------------------------------------------------------
# Authority / gaps / strategy / links
# ---------------------------------------------------------------------------

@router.get("/{website_id}/authority")
async def admin_website_authority(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    scores = await _dump(db, TopicalAuthorityScore, website_id)
    return {"total": len(scores), "authority_scores": scores}


@router.get("/{website_id}/gaps")
async def admin_website_gaps(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    return {
        "content_gaps": await _dump(db, ContentGap, website_id),
        "strategic_content_gaps": await _dump(db, StrategicContentGaps, website_id),
        "competitor_gap_analyses": await _dump(db, CompetitorGapAnalysis, website_id),
    }


@router.get("/{website_id}/strategy")
async def admin_website_strategy(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    # ContentRefreshRecommendation is page-scoped — join up to the website.
    refresh_rows = (
        await db.execute(
            select(ContentRefreshRecommendation, Page.url, Page.title)
            .join(Page, ContentRefreshRecommendation.page_id == Page.id)
            .where(Page.website_id == website_id)
            .order_by(ContentRefreshRecommendation.created_at.desc())
        )
    ).all()
    refresh = [
        {**_row_to_dict(r), "page_url": url, "page_title": title}
        for r, url, title in refresh_rows
    ]
    return {
        "seo_recommendations": await _dump(db, SeoRecommendation, website_id),
        "content_refresh_recommendations": refresh,
        "funnel_risk_reports": await _dump(db, FunnelRiskReport, website_id),
    }


@router.get("/{website_id}/links")
async def admin_website_links(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    # InternalLinkSuggestion is page-scoped (source/target page) — join via source.
    rows = (
        await db.execute(
            select(InternalLinkSuggestion)
            .join(Page, InternalLinkSuggestion.source_page_id == Page.id)
            .where(Page.website_id == website_id)
            .order_by(InternalLinkSuggestion.relevance_score.desc())
        )
    ).scalars().all()
    # Resolve referenced page URLs so the UI can render readable anchors.
    page_ids = {r.source_page_id for r in rows} | {r.target_page_id for r in rows}
    url_map: dict[str, dict] = {}
    if page_ids:
        for pid, url, title in (
            await db.execute(
                select(Page.id, Page.url, Page.title).where(Page.id.in_(page_ids))
            )
        ).all():
            url_map[str(pid)] = {"url": url, "title": title}
    links = [_row_to_dict(r) for r in rows]
    return {"total": len(links), "internal_link_suggestions": links, "page_urls": url_map}


# ---------------------------------------------------------------------------
# AI Readiness (AEO audit) — EEAT, snapshots, entity optimization, page aggregates
# ---------------------------------------------------------------------------

@router.get("/{website_id}/ai-readiness")
async def admin_website_ai_readiness(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)

    # Per-page citability aggregates (the on-page AEO audit lives on Page columns).
    page_audit = (
        await db.execute(
            select(
                Page.id, Page.url, Page.title, Page.page_classification,
                Page.citability_score, Page.citability_band, Page.citability_profile,
                Page.citability_breakdown, Page.citability_fix_plan,
                Page.zero_click_risk, Page.zero_click_query_type, Page.zero_click_reasoning,
                Page.schema_types_found, Page.has_faq_schema, Page.has_article_schema,
                Page.has_breadcrumb_schema, Page.has_organization_schema,
                Page.has_answer_first_format, Page.has_faq_section, Page.has_author_byline,
                Page.author_name, Page.has_original_data, Page.outbound_authority_links,
            )
            .where(Page.website_id == website_id)
            .order_by(Page.citability_score.desc().nullslast())
        )
    ).all()
    pages = [
        {
            "id": str(r.id), "url": r.url, "title": r.title,
            "page_classification": r.page_classification,
            "citability_score": r.citability_score, "citability_band": r.citability_band,
            "citability_profile": r.citability_profile,
            "citability_breakdown": r.citability_breakdown,
            "citability_fix_plan": r.citability_fix_plan,
            "zero_click_risk": r.zero_click_risk,
            "zero_click_query_type": r.zero_click_query_type,
            "zero_click_reasoning": r.zero_click_reasoning,
            "schema_types_found": r.schema_types_found,
            "has_faq_schema": r.has_faq_schema, "has_article_schema": r.has_article_schema,
            "has_breadcrumb_schema": r.has_breadcrumb_schema,
            "has_organization_schema": r.has_organization_schema,
            "has_answer_first_format": r.has_answer_first_format,
            "has_faq_section": r.has_faq_section, "has_author_byline": r.has_author_byline,
            "author_name": r.author_name, "has_original_data": r.has_original_data,
            "outbound_authority_links": r.outbound_authority_links,
        }
        for r in page_audit
    ]

    return {
        "eeat_scores": await _dump(db, EEATScore, website_id),
        "entity_optimization_plans": await _dump(db, EntityOptimizationPlan, website_id),
        "analysis_snapshots": await _dump(db, AnalysisSnapshot, website_id),
        "page_audit": pages,
    }


# ---------------------------------------------------------------------------
# AI Visibility — runs + per-(query×engine) results + query panel
# ---------------------------------------------------------------------------

@router.get("/{website_id}/ai-visibility")
async def admin_website_ai_visibility(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    runs = (
        await db.execute(
            select(AIVisibilityRun).where(AIVisibilityRun.website_id == website_id)
            .order_by(AIVisibilityRun.started_at.desc())
        )
    ).scalars().all()
    queries = await _dump(db, AIVisibilityQuery, website_id)
    results = (
        await db.execute(
            select(AIVisibilityResult).where(AIVisibilityResult.website_id == website_id)
            .order_by(AIVisibilityResult.checked_at.desc())
        )
    ).scalars().all()
    return {
        "runs": [_row_to_dict(r) for r in runs],
        "queries": queries,
        "results": [_row_to_dict(r) for r in results],
    }


# ---------------------------------------------------------------------------
# Generated articles — content plans + full drafts + performance
# ---------------------------------------------------------------------------

@router.get("/{website_id}/articles")
async def admin_website_articles(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    plans = (
        await db.execute(
            select(ContentPlan).where(ContentPlan.website_id == website_id)
            .order_by(ContentPlan.created_at.desc())
        )
    ).scalars().all()
    drafts = (
        await db.execute(
            select(ArticleDraft).where(ArticleDraft.website_id == website_id)
            .order_by(ArticleDraft.created_at.desc())
        )
    ).scalars().all()
    # ArticlePerformance is linked via the draft, not website — gather by draft ids.
    draft_ids = [d.id for d in drafts]
    performance: list[dict] = []
    if draft_ids:
        perf_rows = (
            await db.execute(
                select(ArticlePerformance).where(
                    ArticlePerformance.article_draft_id.in_(draft_ids)
                )
            )
        ).scalars().all()
        performance = [_row_to_dict(p) for p in perf_rows]

    return {
        "content_plans": [_row_to_dict(p) for p in plans],
        "article_drafts": [_row_to_dict(d) for d in drafts],  # full body, outline, research, audits
        "article_performance": performance,
    }


# ---------------------------------------------------------------------------
# Content calendar / unified schedule
# ---------------------------------------------------------------------------

@router.get("/{website_id}/calendar")
async def admin_website_calendar(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    items = (
        await db.execute(
            select(ContentCalendarItem).where(ContentCalendarItem.website_id == website_id)
            .order_by(ContentCalendarItem.week_number, ContentCalendarItem.source_priority)
        )
    ).scalars().all()
    return {"total": len(items), "calendar_items": [_row_to_dict(i) for i in items]}


# ---------------------------------------------------------------------------
# Page restructures
# ---------------------------------------------------------------------------

@router.get("/{website_id}/restructures")
async def admin_website_restructures(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    rows = (
        await db.execute(
            select(PageRestructure).where(PageRestructure.website_id == website_id)
            .order_by(PageRestructure.created_at.desc())
        )
    ).scalars().all()
    return {"total": len(rows), "restructures": [_row_to_dict(r) for r in rows]}


# ---------------------------------------------------------------------------
# GSC keyword snapshots
# ---------------------------------------------------------------------------

@router.get("/{website_id}/gsc")
async def admin_website_gsc(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await _get_website_or_404(website_id, db)
    rows = await _dump(db, GscKeywordSnapshot, website_id)
    return {"total": len(rows), "gsc_snapshots": rows}


# ---------------------------------------------------------------------------
# Uncapped admin re-crawl — CSRF-protected (POST under _require_admin)
# ---------------------------------------------------------------------------

@router.post("/{website_id}/recrawl", status_code=202)
async def admin_recrawl(
    website_id: uuid.UUID,
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Re-crawl + re-run the full pipeline for any website, with no tier/usage
    caps (admins are uncapped on the number of manual re-crawls). Crawl scope
    mirrors the owner's plan page cap so the produced snapshot matches what the
    owner's account would generate."""
    website = await _get_website_or_404(website_id, db)

    # Don't double-dispatch if a crawl is already running/queued.
    active = (
        await db.execute(
            select(CrawlJob).where(
                CrawlJob.website_id == website.id,
                CrawlJob.status.in_([CrawlStatus.PENDING, CrawlStatus.IN_PROGRESS]),
            )
        )
    ).scalar_one_or_none()
    if active:
        return {
            "crawl_job_id": str(active.id),
            "status": active.status.value,
            "message": "A crawl is already in progress for this website.",
        }

    crawl_job = CrawlJob(
        website_id=website.id, org_id=website.org_id,
        status=CrawlStatus.PENDING, trigger="manual"
    )
    db.add(crawl_job)
    await db.flush()

    owner = (
        await db.execute(select(User).where(User.id == website.user_id))
    ).scalar_one_or_none() if website.user_id else None
    if owner and resolve_tier(owner.plan_tier, owner.subscription_status) == "free":
        max_pages = settings.free_tier_max_pages
    else:
        max_pages = page_limit(owner)  # None for ownerless → uncapped

    # Commit before dispatch so the worker can find the job row immediately.
    await db.commit()

    from apps.worker.tasks.crawl import start_crawl_job

    start_crawl_job.delay(str(crawl_job.id), str(website.id), website.root_url, max_pages)
    logger.info("admin_recrawl_dispatched", website_id=str(website.id),
                crawl_job_id=str(crawl_job.id), max_pages=max_pages)

    return {
        "crawl_job_id": str(crawl_job.id),
        "status": crawl_job.status.value,
        "message": "Re-crawl dispatched.",
    }
