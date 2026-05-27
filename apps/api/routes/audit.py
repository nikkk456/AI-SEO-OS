"""
SEO Audit API routes.

POST /{website_id}/run-audit  — trigger audit task
GET  /{website_id}/audit      — summary + per-page results
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.database.models import Website, PageAuditResult, WebsiteSeoAuditSummary, Page
from core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter()


# ---------------------------------------------------------------------------
# POST /{website_id}/run-audit
# ---------------------------------------------------------------------------

@router.post("/{website_id}/run-audit")
async def run_audit(
    website_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Trigger the SEO audit pipeline for a website."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    from apps.worker.tasks.audit import run_seo_audit
    run_seo_audit.apply_async(args=[str(website_id)], queue="audit")

    logger.info("audit_queued", website_id=str(website_id))

    return {
        "status": "queued",
        "website_id": str(website_id),
        "message": (
            "SEO audit started. Running HTML checks on all pages and PSI performance "
            "scores on top pages. Poll GET /audit for results."
        ),
    }


# ---------------------------------------------------------------------------
# GET /{website_id}/audit
# ---------------------------------------------------------------------------

@router.get("/{website_id}/audit")
async def get_audit(
    website_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return audit summary and per-page results. 404 if no audit has been run."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    # Summary
    summary_r = await db.execute(
        select(WebsiteSeoAuditSummary)
        .where(WebsiteSeoAuditSummary.website_id == website_id)
    )
    summary = summary_r.scalar_one_or_none()

    if summary is None:
        raise HTTPException(
            status_code=404,
            detail="No audit results found. Run POST /run-audit first.",
        )

    # Per-page results with page URL and title from Page table
    pages_r = await db.execute(
        select(
            PageAuditResult,
            Page.url.label("page_url"),
            Page.title.label("page_title"),
            Page.page_classification,
        )
        .join(Page, PageAuditResult.page_id == Page.id)
        .where(PageAuditResult.website_id == website_id)
        .order_by(PageAuditResult.seo_score.asc())  # worst first
    )
    rows = pages_r.all()

    pages_out = []
    for row in rows:
        audit = row[0]
        failed = audit.failed_checks or []
        severity_counts = _count_severities(failed)

        # Build the AI fixes list (extracted from failed_checks where fix_html exists)
        ai_fixes = [
            {
                "check_id": c["check_id"],
                "title": c["title"],
                "severity": c["severity"],
                "current_html": c.get("current_html", ""),
                "fix_html": c.get("fix_html"),
                "explanation": c.get("fix_explanation"),
                "impact": c.get("fix_impact"),
            }
            for c in failed
            if c.get("fix_html")
        ]

        pages_out.append({
            "id": str(audit.id),
            "page_id": str(audit.page_id),
            "url": row.page_url,
            "title": row.page_title,
            "page_classification": row.page_classification,
            "seo_score": audit.seo_score,
            "performance_score": audit.performance_score,
            "accessibility_score": audit.accessibility_score,
            "best_practices_score": audit.best_practices_score,
            "psi_audited": audit.psi_audited,
            "ai_fixes_status": audit.ai_fixes_status,
            "critical_count": severity_counts["critical"],
            "high_count": severity_counts["high"],
            "medium_count": severity_counts["medium"],
            "low_count": severity_counts["low"],
            "failed_checks": failed,
            "ai_fixes": ai_fixes,
            "audited_at": audit.audited_at.isoformat() if audit.audited_at else None,
        })

    return {
        "website_id": str(website_id),
        "pages_audited": summary.pages_audited,
        "pages_with_issues": summary.pages_with_issues,
        "avg_seo_score": summary.avg_seo_score,
        "critical_issues_count": summary.critical_issues_count,
        "high_issues_count": summary.high_issues_count,
        "top_issues": summary.top_issues or [],
        "ai_site_summary": summary.ai_site_summary,
        "computed_at": summary.computed_at.isoformat() if summary.computed_at else None,
        "pages": pages_out,
    }


def _count_severities(checks: list[dict]) -> dict:
    counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for c in checks:
        sev = c.get("severity", "low")
        if sev in counts:
            counts[sev] += 1
    return counts
