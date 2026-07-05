"""
AI Readiness API routes (spec Modules 5, 10, 12, 13).

GET /{website_id}/ai-readiness  — AI Citability report + schema audit + E-E-A-T
                                  score + before/after progress. Read-only; data is
                                  produced by the rule-based pass during analysis.
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.routes.auth import get_current_user
from core.database import get_db
from core.database.models import (
    Website,
    Page,
    EEATScore,
    AnalysisSnapshot,
    SnapshotType,
    User,
)
from core.database.models.page_restructure import PageRestructure
from core.logging import get_logger
from modules.billing.entitlements import has_feature, page_restructure_limit
from modules.ai_readiness.citability import weighted_site_average
from modules.ai_readiness.schema_audit import (
    generate_schema_audit_report,
    recommend_schema_for_page,
)
from modules.ai_readiness.schema_generator import generate_schema_for_page

logger = get_logger(__name__)

router = APIRouter()

_BANDS = ["highly_citable", "partially_citable", "needs_work", "not_ai_ready"]


@router.get("/{website_id}/ai-readiness")
async def get_ai_readiness(
    website_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """AI-readiness report. Always 200 (empty if not computed).

    Free accounts get the TEASER subset (scores + 5 worst pages); the Audit-Unlock
    tier gets the full payload (page-level breakdown, schema fix plans, progress).
    """
    website = (
        await db.execute(select(Website).where(Website.id == website_id))
    ).scalar_one_or_none()
    if website is None:
        raise HTTPException(status_code=404, detail="Website not found")
    if website.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not your website")

    # Per-page AI-readiness fields (only the columns we need)
    pages_r = await db.execute(
        select(
            Page.id, Page.url, Page.title, Page.page_classification, Page.word_count,
            Page.meta_description, Page.first_paragraph_text,
            Page.author_name, Page.published_date, Page.last_modified_date,
            Page.headings,
            Page.citability_score, Page.citability_band, Page.citability_breakdown,
            Page.citability_profile,
            Page.schema_types_found, Page.schema_errors,
            Page.has_faq_schema, Page.has_article_schema, Page.has_faq_section,
            Page.has_answer_first_format, Page.question_headings_count,
            Page.has_author_byline, Page.outbound_authority_links,
            Page.has_organization_schema, Page.has_numbered_list,
            # Phase 2
            Page.zero_click_risk, Page.zero_click_query_type, Page.zero_click_reasoning,
            Page.citability_fix_plan,
        )
        .where(Page.website_id == website_id)
    )
    rows = pages_r.all()

    scored = [r for r in rows if r.citability_score is not None]
    computed = len(scored) > 0

    # Pages deliberately left out of scoring, with the reason (hygiene bands set
    # by the readiness engine + page types that are not citation targets).
    _EXCLUSION_LABELS = {
        "duplicate_url": "duplicates of another page (tracking-parameter URLs)",
        "external_url": "external pages (redirects off this site)",
        "not_measurable": "unreadable (content is JavaScript-rendered)",
        "listing_index": "listing/index pages (e.g. /blog) — not citation targets",
        "not_applicable": "utility pages (legal, contact, login)",
    }
    excluded_counts: dict[str, int] = {}
    for r in rows:
        if r.citability_score is None and r.citability_band in _EXCLUSION_LABELS:
            excluded_counts[r.citability_band] = excluded_counts.get(r.citability_band, 0) + 1
    excluded_summary = {
        "total": sum(excluded_counts.values()),
        "counts": excluded_counts,
        "labels": {k: _EXCLUSION_LABELS[k] for k in excluded_counts},
    }

    # --- Citability summary ---
    cit_scores = [r.citability_score for r in scored]
    band_counts = {b: 0 for b in _BANDS}
    for r in scored:
        if r.citability_band in band_counts:
            band_counts[r.citability_band] += 1

    citability_summary = {
        "computed": computed,
        "pages_scored": len(scored),
        # Profile-weighted: informational/commercial pages (the real citation
        # targets) drive the site score; navigational pages count for half.
        "avg_score": weighted_site_average(
            (r.citability_score, r.citability_profile) for r in scored
        ),
        "band_counts": band_counts,
        "pages_above_80": sum(1 for s in cit_scores if s >= 80),
        "pages_below_30": sum(1 for s in cit_scores if s < 30),
    }

    # --- Free-tier teaser ---
    # Free accounts see only the headline scores + the 5 worst pages. Everything
    # below (schema fix plans, zero-click detail, full per-page breakdown,
    # progress) is the paid Audit-Unlock surface — so we don't even compute it.
    if not has_feature(current_user, "audit_full"):
        et = (
            await db.execute(
                select(EEATScore.score, EEATScore.band).where(
                    EEATScore.website_id == website_id
                )
            )
        ).first()
        # A page's <title> is often NOT distinctive: many SPAs hard-code one
        # <title> for every route (e.g. the homepage title on all pages), so the
        # audit list would show the same label repeated. When a title is shared
        # by more than one scored page, fall back to that page's H1 — the real
        # per-page heading — so each row is readable and distinct.
        from collections import Counter

        title_counts = Counter((r.title or "").strip() for r in scored)

        def _first_h1(headings) -> str | None:
            if isinstance(headings, dict):
                h1s = headings.get("h1") or []
                if h1s:
                    return (h1s[0] or "").strip() or None
            return None

        def _display_title(r) -> str | None:
            t = (r.title or "").strip()
            # Distinctive title (unique across scored pages) — keep it.
            if t and title_counts[t] == 1:
                return r.title
            # Duplicated/blank title — prefer the page's own H1 if we have one.
            return _first_h1(r.headings) or r.title

        top_issues = sorted(
            (
                {
                    "url": r.url,
                    "title": _display_title(r),
                    "citability_score": r.citability_score,
                    "citability_band": r.citability_band,
                }
                for r in scored
            ),
            key=lambda p: p["citability_score"],
        )[:5]
        # Heavy blocks are returned as empty stubs so the response shape matches
        # the paid payload (the free-visible Overview tab reads these fields). The
        # real data behind them is the paid Audit-Unlock surface.
        return {
            "website_id": str(website_id),
            "computed": computed,
            "locked": True,
            "citability_summary": citability_summary,
            "excluded_summary": excluded_summary,
            "eeat": (
                {"score": et.score, "band": et.band, "breakdown": {}, "signals": {},
                 "improvement_plan": None, "computed_at": None}
                if et else None
            ),
            "top_issues": top_issues,
            "zero_click_summary": {
                "computed": False,
                "counts": {"high": 0, "medium": 0, "low": 0},
                "high_risk_pages": [],
            },
            "schema_audit": {
                "summary": {
                    "total_pages": 0, "pages_with_valid_schema": 0,
                    "pages_needing_faq_schema": 0, "pages_needing_article_schema": 0,
                    "schema_coverage_percent": 0,
                },
                "pages_with_schema_errors": [],
                "priority_pages_to_fix": [],
            },
            "progress": None,
            "pages": [],
        }

    # --- Zero-Click Risk summary (Phase 2) ---
    zc_counts = {"high": 0, "medium": 0, "low": 0}
    for r in rows:
        risk = (r.zero_click_risk or "").lower()
        if risk in zc_counts:
            zc_counts[risk] += 1
    zero_click_summary = {
        "computed": any(r.zero_click_risk for r in rows),
        "counts": zc_counts,
        "high_risk_pages": [
            {
                "page_id": str(r.id),
                "url": r.url,
                "title": r.title,
                "query_type": r.zero_click_query_type,
                "reasoning": r.zero_click_reasoning,
            }
            for r in rows
            if (r.zero_click_risk or "").lower() == "high"
        ][:20],
    }

    # --- Schema audit report (rule-based) ---
    # Scored pages only: duplicates/external/unreadable pages must not dilute
    # schema-coverage percentages.
    page_dicts = [
        {
            "url": r.url,
            "page_classification": r.page_classification,
            "word_count": r.word_count,
            "schema_types_found": r.schema_types_found,
            "schema_errors": r.schema_errors,
            "has_faq_schema": r.has_faq_schema,
            "has_faq_section": r.has_faq_section,
            "has_article_schema": r.has_article_schema,
            "has_organization_schema": r.has_organization_schema,
            "has_numbered_list": r.has_numbered_list,
            "citability_score": r.citability_score,
        }
        for r in scored
    ]
    schema_audit = generate_schema_audit_report(page_dicts)

    # Attach generated JSON-LD code to each priority_pages_to_fix entry (Phase 2, free)
    pages_by_url = {r.url: r for r in rows}
    for entry in schema_audit.get("priority_pages_to_fix", []):
        page_row = pages_by_url.get(entry.get("url"))
        if not page_row:
            continue
        page_meta = {
            "url": page_row.url,
            "title": page_row.title,
            "page_classification": page_row.page_classification,
            "meta_description": page_row.meta_description,
            "first_paragraph_text": page_row.first_paragraph_text,
            "author_name": page_row.author_name,
            "published_date": page_row.published_date,
            "last_modified_date": page_row.last_modified_date,
            "headings": page_row.headings,
        }
        entry["generated_schema"] = generate_schema_for_page(
            page_meta, entry.get("recommended_schema", [])
        )

    # --- E-E-A-T score ---
    eeat_r = await db.execute(
        select(EEATScore).where(EEATScore.website_id == website_id)
    )
    eeat = eeat_r.scalar_one_or_none()
    eeat_out = (
        {
            "score": eeat.score,
            "band": eeat.band,
            "breakdown": eeat.breakdown or {},
            "signals": eeat.signals or {},
            "improvement_plan": eeat.improvement_plan,  # Phase 2 (may be None)
            "computed_at": eeat.computed_at.isoformat() if eeat.computed_at else None,
        }
        if eeat else None
    )

    # --- Before/After progress ---
    progress = await _build_progress(db, website_id)

    # --- Restructure quota (per-tier cap on AI page restructures) ---
    restructured_r = await db.execute(
        select(PageRestructure.page_id).where(PageRestructure.website_id == website_id)
    )
    restructured_ids = [str(pid) for (pid,) in restructured_r.all()]
    restructure_quota = {
        "limit": page_restructure_limit(current_user),  # None = unlimited
        "used": len(restructured_ids),
        "page_ids": restructured_ids,
    }

    # --- Per-page list (worst citability first — most actionable) ---
    pages_out = sorted(
        (
            {
                "page_id": str(r.id),
                "url": r.url,
                "title": r.title,
                "page_classification": r.page_classification,
                "word_count": r.word_count,
                "citability_score": r.citability_score,
                "citability_band": r.citability_band,
                "citability_breakdown": r.citability_breakdown or {},
                "citability_profile": r.citability_profile,
                "schema_types_found": r.schema_types_found or [],
                "has_faq_schema": bool(r.has_faq_schema),
                "has_article_schema": bool(r.has_article_schema),
                "has_answer_first_format": bool(r.has_answer_first_format),
                "question_headings_count": r.question_headings_count or 0,
                "has_author_byline": bool(r.has_author_byline),
                "outbound_authority_links": r.outbound_authority_links or 0,
                # Phase 2
                "zero_click_risk": r.zero_click_risk,
                "zero_click_query_type": r.zero_click_query_type,
                "zero_click_reasoning": r.zero_click_reasoning,
                "citability_fix_plan": r.citability_fix_plan,
            }
            for r in scored
        ),
        key=lambda p: p["citability_score"],
    )

    return {
        "website_id": str(website_id),
        "computed": computed,
        "locked": False,
        "citability_summary": citability_summary,
        "excluded_summary": excluded_summary,
        "zero_click_summary": zero_click_summary,
        "eeat": eeat_out,
        "schema_audit": schema_audit,
        "progress": progress,
        "restructure_quota": restructure_quota,
        "pages": pages_out,
    }


async def _build_progress(db: AsyncSession, website_id: uuid.UUID) -> dict | None:
    """Compare baseline snapshot to the latest snapshot (spec getProgress)."""
    baseline_r = await db.execute(
        select(AnalysisSnapshot)
        .where(
            AnalysisSnapshot.website_id == website_id,
            AnalysisSnapshot.snapshot_type == SnapshotType.BASELINE.value,
        )
        .order_by(AnalysisSnapshot.captured_at.asc())
        .limit(1)
    )
    baseline = baseline_r.scalar_one_or_none()

    latest_r = await db.execute(
        select(AnalysisSnapshot)
        .where(AnalysisSnapshot.website_id == website_id)
        .order_by(AnalysisSnapshot.captured_at.desc())
        .limit(1)
    )
    latest = latest_r.scalar_one_or_none()

    if not baseline or not latest or baseline.id == latest.id:
        return None

    base_m = baseline.metrics or {}
    latest_m = latest.metrics or {}
    improvements: dict[str, dict] = {}
    for key in base_m:
        before = base_m.get(key)
        after = latest_m.get(key)
        change = None
        if isinstance(before, (int, float)) and isinstance(after, (int, float)):
            delta = round(after - before, 1)
            change = f"+{delta}" if delta >= 0 else f"{delta}"
        improvements[key] = {"before": before, "after": after, "change": change or "N/A"}

    return {
        "baseline_date": baseline.captured_at.isoformat() if baseline.captured_at else None,
        "current_date": latest.captured_at.isoformat() if latest.captured_at else None,
        "improvements": improvements,
    }
