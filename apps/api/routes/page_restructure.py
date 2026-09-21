"""
Page restructure routes.

POST /api/v1/page-restructure/{page_id}
    Trigger AI restructure for an existing page. Returns immediately with status.

GET  /api/v1/page-restructure/{page_id}
    Poll restructure status. Returns full structured result when ready.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func as sa_func, select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.routes.auth import get_current_user
from apps.api import quota_guard
from modules.billing import quotas
from apps.api.access import (
    AccessContext,
    authorise_website,
    require_context,
    require_write_context,
)
from core.database import get_db
from core.database.models import User, Website
from core.database.models.page import Page
from core.database.models.page_restructure import PageRestructure
from core.logging import get_logger
from modules.billing.entitlements import (
    has_feature_for_tier,
    page_restructure_limit_for_tier,
)

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/page-restructure", tags=["page-restructure"])


async def _verify_page_ownership(
    page_id: uuid.UUID,
    ctx: AccessContext,
    db: AsyncSession,
) -> tuple[Page, Website]:
    """Confirm the caller may touch this page, via the site it belongs to.

    Derives the site FROM THE PAGE and authorises that, instead of assuming the
    caller has exactly one website. The old version asked for
    `Website.user_id == user.id` and called `scalar_one_or_none()`, which on an
    agency account picked the wrong site — or raised once the agency had two.
    """
    page = (await db.execute(select(Page).where(Page.id == page_id))).scalar_one_or_none()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")

    website = await authorise_website(page.website_id, ctx, db)
    return page, website


@router.post("/{page_id}", status_code=202)
async def trigger_restructure(
    page_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    ctx: AccessContext = Depends(require_write_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Trigger AI restructure for a page.
    Creates or resets the page_restructures record, dispatches the Celery task.
    """
    # ORG tier, not the user row — see content_generation._require_generation.
    if not has_feature_for_tier(ctx.tier, "generation"):
        raise HTTPException(
            status_code=403,
            detail={"error": "upgrade_required", "feature": "generation",
                    "message": "Page restructure requires a subscription plan."},
        )
    page, website = await _verify_page_ownership(page_id, ctx, db)

    # Upsert a restructure record in 'generating' state
    existing_r = await db.execute(
        select(PageRestructure).where(PageRestructure.page_id == page_id)
    )
    existing = existing_r.scalar_one_or_none()

    # Tier cap: a starter account may restructure at most N distinct pages; every
    # other page stays read-only. Re-restructuring an already-restructured page
    # (existing record) never counts against the cap. Enforced here so the limit
    # holds even if the UI is bypassed.
    limit = page_restructure_limit_for_tier(ctx.tier)
    if existing is None and limit is not None:
        used = (
            await db.execute(
                select(sa_func.count(PageRestructure.id)).where(
                    PageRestructure.website_id == website.id
                )
            )
        ).scalar() or 0
        if used >= limit:
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "upgrade_required",
                    "feature": "page_restructure_limit",
                    "limit": limit,
                    "used": used,
                    "message": (
                        f"Your plan allows restructuring {limit} "
                        f"page{'s' if limit != 1 else ''}. Upgrade to restructure more."
                    ),
                },
            )

    if existing:
        existing.status = "generating"
        existing.error_message = None
        existing.restructured_sections = None
        existing.schema_jsonld = None
        existing.estimated_citability_score = None
        existing.fixes_applied = None
        existing.restructure_meta = None
        existing.page_title = page.title
        existing.page_url = page.url
        record = existing
    else:
        record = PageRestructure(
            page_id=page_id,
            website_id=website.id,
            status="generating",
            page_title=page.title,
            page_url=page.url,
        )
        db.add(record)

    # Pooled monthly restructures (agency plans). Reserved before the work is
    # queued; no-op for tiers whose cap is the per-site one checked above.
    reservation = await quota_guard.take(db, ctx, quotas.QUOTA_PAGE_RESTRUCTURES)

    await db.commit()
    await db.refresh(record)

    # Dispatch Celery task
    from apps.worker.tasks.page_restructure import restructure_page
    try:
        restructure_page.delay(str(page_id))
    except Exception:
        await quota_guard.give_back(db, ctx, reservation)
        raise

    logger.info("page_restructure_triggered", page_id=str(page_id), website_id=str(website.id))

    return {
        "page_id": str(page_id),
        "status": "generating",
        "message": "Restructure started. Poll GET /api/v1/page-restructure/{page_id} for status.",
    }


@router.get("/{page_id}")
async def get_restructure(
    page_id: uuid.UUID,
    ctx: AccessContext = Depends(require_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Poll restructure status and retrieve result.
    Also returns the page's original extracted_text for the side-by-side view.
    """
    page, _ = await _verify_page_ownership(page_id, ctx, db)

    result_r = await db.execute(
        select(PageRestructure).where(PageRestructure.page_id == page_id)
    )
    record = result_r.scalar_one_or_none()

    if not record:
        raise HTTPException(status_code=404, detail="No restructure found for this page. POST first.")

    return _serialize(record, page)


def _serialize(r: PageRestructure, page: Page | None = None) -> dict:
    meta = r.restructure_meta or {}
    return {
        "page_id":               str(r.page_id),
        "status":                r.status,
        "error":                 r.error_message,
        "page_title":            r.page_title,
        "page_url":              r.page_url,
        "original_text":         (page.extracted_text or "") if page else "",
        "current_citability_score": (page.citability_score or 0) if page else 0,
        # Strategist analysis
        "page_analysis":         meta.get("page_analysis") or {},
        "recommended_changes":   meta.get("recommended_changes") or [],
        "changes_to_skip":       meta.get("changes_to_skip") or [],
        "estimated_impact":      meta.get("estimated_impact") or {},
        # Restructure v2 — evidence + competitive grounding (additive)
        "fix_decisions":         meta.get("fix_decisions") or [],
        "competitor_gaps":       meta.get("competitor_gaps") or [],
        "competitor_context":    meta.get("competitor_context"),
        "validation":            meta.get("validation") or {},
        # The deterministic re-audit score of the assembled page (same rubric as
        # the user-facing citability score) + the generated meta description.
        "estimated_citability_score": r.estimated_citability_score,
        "meta_description":      meta.get("meta_description"),
        # Full page, each section tagged preserved/modified/new/reordered
        "restructured_sections": r.restructured_sections or [],
        "schema_jsonld":         r.schema_jsonld,
        "estimated_word_count":  r.estimated_word_count,
        "fixes_applied":         r.fixes_applied or [],
        "model_used":            r.model_used,
        "generated_at":          r.generated_at.isoformat() if r.generated_at else None,
    }
