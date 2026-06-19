"""
Content Calendar routes.

GET  /api/v1/websites/{id}/content-calendar
    Return the 4-week calendar for this website. Ready immediately after
    strategy generation completes.

POST /api/v1/websites/{id}/content-calendar/rebuild
    Rebuild the calendar from the latest saved strategy (no LLM re-run).

PATCH /api/v1/websites/{id}/content-calendar/{item_id}/status
    Update a calendar item's status (planned → draft_ready → published).
"""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.routes.auth import get_current_user
from core.database import get_db
from core.database.models import User, Website
from core.database.models.content_calendar_item import ContentCalendarItem
from core.logging import get_logger
from modules.billing.entitlements import recommendation_limit

logger = get_logger(__name__)

router = APIRouter(tags=["content-calendar"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

async def _get_website(user: User, db: AsyncSession) -> Website:
    result = await db.execute(select(Website).where(Website.user_id == user.id))
    website = result.scalar_one_or_none()
    if not website:
        raise HTTPException(status_code=404, detail="No website found for this account")
    return website


def _item_to_dict(item: ContentCalendarItem) -> dict:
    return {
        "id": str(item.id),
        "week_number": item.week_number,
        "week_start_date": item.week_start_date.isoformat() if item.week_start_date else None,
        "month_year": item.month_year,
        "source": item.source,
        "source_priority": item.source_priority,
        "title": item.title,
        "content_type": item.content_type,
        "content_format": item.content_format,
        "funnel_stage": item.funnel_stage,
        "target_segment": item.target_segment,
        "target_keyword": item.target_keyword,
        "search_volume": item.search_volume,
        "keyword_difficulty": item.keyword_difficulty,
        "long_tail_variants": item.long_tail_variants or [],
        "zero_click_risk": item.zero_click_risk,
        "schema_to_implement": item.schema_to_implement or [],
        "citation_vs_clicks": item.citation_vs_clicks,
        "content_mix_type": item.content_mix_type,
        "recommended_angle": item.recommended_angle,
        "featured_snippet_viable": item.featured_snippet_viable,
        "featured_snippet_type": item.featured_snippet_type,
        "featured_snippet_approach": item.featured_snippet_approach,
        "urgency": item.urgency,
        "reason": item.reason,
        "news_hook": item.news_hook,
        "event_hook": item.event_hook,
        "estimated_impact": item.estimated_impact,
        "article_draft_id": str(item.article_draft_id) if item.article_draft_id else None,
        "status": item.status,
    }


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/api/v1/websites/{website_id}/content-calendar")
async def get_content_calendar(
    website_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return the 4-week monthly content calendar, grouped by week."""
    website = await _get_website(current_user, db)
    if website.id != website_id:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(ContentCalendarItem)
        .where(ContentCalendarItem.website_id == website_id)
        .order_by(ContentCalendarItem.week_number, ContentCalendarItem.source_priority)
    )
    items = result.scalars().all()

    # Tier cap: the calendar is built from the full generated set (the engine
    # places up to 8 strategy blogs + 3 gaps). Starter (and below) are only
    # entitled to their plan's slice PER SOURCE — keep the top `limit` strategy
    # items and top `limit` gap items (lowest source_priority = highest
    # priority). Enforced here so a lower tier can never see more scheduled
    # content than its plan allows. total_available drives the upsell CTA.
    limit = recommendation_limit(current_user)
    total_available = len(items)
    if limit is not None:
        by_source: dict[str, list] = {}
        for it in sorted(items, key=lambda i: (i.source_priority or 999)):
            by_source.setdefault(it.source, []).append(it)
        items = [it for bucket in by_source.values() for it in bucket[:limit]]
    capped = limit is not None and len(items) < total_available

    today = date.today()
    month_label = today.strftime("%B %Y")

    weeks: dict[int, list] = {1: [], 2: [], 3: [], 4: []}
    for item in items:
        wn = item.week_number
        if wn in weeks:
            weeks[wn].append(_item_to_dict(item))

    return {
        "website_id": str(website_id),
        "month": month_label,
        "total_items": len(items),
        "total_available": total_available,
        "capped": capped,
        "strategy_items": sum(1 for i in items if i.source == "strategy"),
        "gap_items": sum(1 for i in items if i.source == "gap"),
        "weeks": [
            {
                "week_number": wn,
                "items": weeks[wn],
            }
            for wn in [1, 2, 3, 4]
        ],
    }


@router.post("/api/v1/websites/{website_id}/content-calendar/rebuild")
async def rebuild_calendar(
    website_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Rebuild the 4-week calendar from the latest saved SeoRecommendation strategy data.
    Does not re-run the LLM — uses the stored payload.
    """
    from core.database.models import SeoRecommendation
    from core.config import settings
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session as SyncSession
    from modules.content_calendar.calendar_engine import ContentCalendarEngine

    website = await _get_website(current_user, db)
    if website.id != website_id:
        raise HTTPException(status_code=403, detail="Access denied")

    # Load strategy data from saved SeoRecommendation rows
    recs_result = await db.execute(
        select(SeoRecommendation)
        .where(
            SeoRecommendation.website_id == website_id,
            SeoRecommendation.recommendation_type != "strategy_analysis",
        )
        .order_by(SeoRecommendation.created_at)
    )
    recs = recs_result.scalars().all()

    if not recs:
        raise HTTPException(status_code=404, detail="No strategy found — run strategy generation first")

    # Reconstruct priority_actions from saved recommendations
    actions = []
    for rec in recs:
        payload = rec.payload or {}
        action = {
            "blog_number": payload.get("blog_number", len(actions) + 1),
            "action": rec.title,
            "type": rec.recommendation_type,
            "priority": rec.priority,
            "urgency": payload.get("urgency", "this_month"),
            "funnel_stage": payload.get("funnel_stage", "TOFU"),
            "target_segment": payload.get("target_segment"),
            "reason": rec.description,
            "news_hook": payload.get("news_hook"),
            "event_hook": payload.get("event_hook"),
            "estimated_impact": payload.get("estimated_impact"),
            "zero_click_risk": payload.get("zero_click_risk"),
            "schema_to_implement": payload.get("schema_to_implement", []),
            "citation_vs_clicks": payload.get("citation_vs_clicks"),
            "content_format": payload.get("content_format"),
            "recommended_angle": payload.get("recommended_angle"),
            "content_mix_type": payload.get("content_mix_type"),
            "target_keyword": payload.get("target_keyword"),
            "search_volume": payload.get("search_volume"),
            "keyword_difficulty": payload.get("keyword_difficulty"),
            "long_tail_variants": payload.get("long_tail_variants", []),
            "featured_snippet_opportunity": payload.get("featured_snippet_opportunity", {}),
        }
        actions.append(action)

    strategy_data = {"priority_actions": actions}

    # Run synchronously (reads/writes DB only, no LLM)
    engine = create_engine(settings.database_url_sync)
    with SyncSession(engine) as session:
        cal_engine = ContentCalendarEngine()
        items = cal_engine.build(
            db=session,
            website_id=website_id,
            strategy_data=strategy_data,
        )

    return {
        "status": "rebuilt",
        "total_items": len(items),
        "website_id": str(website_id),
    }


class StatusUpdate(BaseModel):
    status: str  # planned | generating | draft_ready | published


@router.patch("/api/v1/websites/{website_id}/content-calendar/{item_id}/status")
async def update_item_status(
    website_id: uuid.UUID,
    item_id: uuid.UUID,
    body: StatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Update the status of a calendar item."""
    website = await _get_website(current_user, db)
    if website.id != website_id:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(ContentCalendarItem).where(
            ContentCalendarItem.id == item_id,
            ContentCalendarItem.website_id == website_id,
        )
    )
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Calendar item not found")

    valid = {"planned", "generating", "draft_ready", "published"}
    if body.status not in valid:
        raise HTTPException(status_code=422, detail=f"Status must be one of: {valid}")

    item.status = body.status
    await db.commit()

    return {"id": str(item_id), "status": item.status}
