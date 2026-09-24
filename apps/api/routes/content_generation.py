"""
Content generation routes.

POST /api/v1/content-generation/drafts/{plan_id}
    Create (or re-generate) an article draft for a content plan item.
    Dispatches a Celery task and returns the draft ID immediately.

GET  /api/v1/content-generation/drafts/{plan_id}
    Poll draft status. Once status == "ready", returns the full article.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.routes.auth import get_current_user
from apps.api import quota_guard
from modules.billing import quotas
from apps.api.access import AccessContext, require_write_context
from core.database import get_db
from core.database.models import User, Website, Topic
from core.database.models.article_draft import ArticleDraft
from core.database.models.content_plan import ContentPlan
from core.database.models.content_calendar_item import ContentCalendarItem
from core.logging import get_logger
from modules.accounts import orgs as org_store
from modules.billing.entitlements import has_feature_for_tier

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/content-generation", tags=["content-generation"])


def _require_generation(ctx: AccessContext) -> None:
    """Article generation is a starter+ feature — the Audit Unlock tier is
    diagnosis-only, no generation. Raises 403 for free/audit tiers.

    Gates on the ORGANIZATION's tier (`ctx.tier`), never on the user row. An
    agency's plan is deliberately never mirrored onto its members' user rows,
    so `has_feature(user, ...)` reads "free" for every agency and refused
    generation on client sites the agency had already paid for.
    """
    if not has_feature_for_tier(ctx.tier, "generation"):
        raise HTTPException(
            status_code=403,
            detail={"error": "upgrade_required", "feature": "generation",
                    "current_tier": ctx.tier,
                    "message": "Article generation requires a subscription plan."},
        )


async def _get_website(user: User, db: AsyncSession) -> Website:
    """This account's primary website.

    Org-scoped and deterministic. The previous implementation was
    `scalar_one_or_none()` on `Website.user_id`, which RAISES once an account
    owns two websites — immediate on any agency account. See
    modules/accounts/orgs.default_website for why this endpoint should take an
    explicit website_id once the agency site switcher lands.
    """
    website = await org_store.default_website(db, user)
    if not website:
        raise HTTPException(status_code=404, detail="No website found for this account")
    return website


@router.post("/drafts/{plan_id}", status_code=202)
async def create_draft(
    plan_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    ctx: AccessContext = Depends(require_write_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Trigger article draft generation for a content plan item.
    Returns immediately with draft_id and status='generating'.
    Poll GET /drafts/{plan_id} to check progress.
    """
    _require_generation(ctx)
    website = await _get_website(current_user, db)

    # Verify the plan item belongs to this website
    plan_result = await db.execute(
        select(ContentPlan).where(
            ContentPlan.id == plan_id,
            ContentPlan.website_id == website.id,
        )
    )
    plan = plan_result.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Content plan item not found")

    # If a ready draft already exists, return it — no re-generation
    existing = await db.execute(
        select(ArticleDraft).where(ArticleDraft.content_plan_id == plan_id)
    )
    existing_draft = existing.scalar_one_or_none()
    if existing_draft and existing_draft.status == "ready":
        return {
            "draft_id": str(existing_draft.id),
            "plan_id": str(plan_id),
            "status": "ready",
            "message": "Draft already generated — showing cached version.",
        }
    # Phase 1 Check 2 — zombie sweep. A draft still 'generating' and younger than
    # the zombie age is LIVE: return it, don't restart (avoids double-generation).
    # A stale-generating or failed draft is dead: delete it and restart.
    from modules.content_generation.pregeneration_checks import is_zombie
    if existing_draft and existing_draft.status == "generating" and not is_zombie(existing_draft):
        return {
            "draft_id": str(existing_draft.id),
            "plan_id": str(plan_id),
            "status": "generating",
            "message": "Generation already in progress.",
        }
    if existing_draft:
        await db.delete(existing_draft)
        await db.flush()

    # One pooled article credit, taken before the generation is queued. On an
    # agency plan this is the real cap; on other tiers reserve() no-ops.
    reservation = await quota_guard.take(db, ctx, quotas.QUOTA_ARTICLES)

    # Create the draft record in 'generating' state
    draft = ArticleDraft(
        content_plan_id=plan_id,
        website_id=website.id,
        status="generating",
    )
    db.add(draft)
    await db.commit()
    await db.refresh(draft)

    # Dispatch Celery task
    from apps.worker.tasks.draft_generation import generate_article_draft
    try:
        generate_article_draft.delay(str(draft.id))
    except Exception:
        await quota_guard.give_back(db, ctx, reservation)
        raise

    logger.info(
        "Draft generation queued",
        draft_id=str(draft.id),
        plan_id=str(plan_id),
        keyword=plan.target_keyword,
    )

    return {
        "draft_id": str(draft.id),
        "plan_id": str(plan_id),
        "status": "generating",
        "message": "Article generation started. Poll GET /drafts/{plan_id} for the result.",
    }


def _brief_to_plan_fields(brief: dict, topic: Topic) -> dict:
    """Map a validated-gap content_brief to ContentPlan column values."""
    schema = brief.get("schema_to_implement")
    return {
        "content_title":   brief.get("primary_keyword") or topic.canonical_name or topic.name,
        "content_type":    brief.get("content_format") or "guide",
        "target_topic":    topic.canonical_name or topic.name,
        "target_funnel_stage": brief.get("funnel_stage") or "TOFU",
        "target_intent":   topic.intent or "informational",
        "priority":        1,
        "rationale":       brief.get("rationale"),
        "target_keyword":  brief.get("primary_keyword") or topic.canonical_name or topic.name,
        "aeo_content_format": brief.get("content_format") or "guide",
        "zero_click_risk": "medium",
        "schema_to_implement": [schema] if isinstance(schema, str) else (schema or ["Article"]),
        "answer_first_opening_suggestion": brief.get("answer_first_opening"),
        "faq_questions_to_include": [],
        "estimated_citability_score_target": 70,
        "source_topic_id": topic.id,
        "week_number": topic.gap_rank or 1,
    }


@router.post("/drafts/from-topic/{topic_id}", status_code=202)
async def create_draft_from_topic(
    topic_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    ctx: AccessContext = Depends(require_write_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Generate an article draft from a validated-gap topic (gap_tier='brief').
    Creates a slim ContentPlan row from the topic's content_brief, then
    dispatches the same draft-generation task used by the Content Roadmap.
    Returns immediately with draft_id + status='generating'.
    Poll GET /drafts/by-topic/{topic_id} for the result.
    """
    _require_generation(ctx)
    website = await _get_website(current_user, db)

    topic_r = await db.execute(
        select(Topic).where(Topic.id == topic_id, Topic.website_id == website.id)
    )
    topic = topic_r.scalar_one_or_none()
    if not topic:
        raise HTTPException(status_code=404, detail="Topic not found")
    if not topic.content_brief:
        raise HTTPException(status_code=422, detail="Topic has no content brief yet — run the gap pipeline first")

    # Reuse an existing plan row for this topic if one was already created.
    # Use first() — retries may have left duplicate rows; we take the oldest.
    existing_plan_r = await db.execute(
        select(ContentPlan)
        .where(
            ContentPlan.source_topic_id == topic_id,
            ContentPlan.website_id == website.id,
        )
        .order_by(ContentPlan.created_at)
        .limit(1)
    )
    plan = existing_plan_r.scalar_one_or_none()
    if plan is None:
        fields = _brief_to_plan_fields(topic.content_brief, topic)
        plan = ContentPlan(website_id=website.id, **fields)
        db.add(plan)
        await db.flush()

    # Return existing ready draft immediately
    existing_draft_r = await db.execute(
        select(ArticleDraft).where(ArticleDraft.content_plan_id == plan.id)
    )
    existing_draft = existing_draft_r.scalar_one_or_none()
    if existing_draft and existing_draft.status == "ready":
        await db.commit()
        return {
            "draft_id": str(existing_draft.id),
            "topic_id": str(topic_id),
            "plan_id": str(plan.id),
            "status": "ready",
            "message": "Draft already generated.",
        }
    # Phase 1 Check 2 — zombie sweep (see create_draft for the rationale).
    from modules.content_generation.pregeneration_checks import is_zombie
    if existing_draft and existing_draft.status == "generating" and not is_zombie(existing_draft):
        await db.commit()
        return {
            "draft_id": str(existing_draft.id),
            "topic_id": str(topic_id),
            "plan_id": str(plan.id),
            "status": "generating",
            "message": "Generation already in progress.",
        }
    if existing_draft:
        await db.delete(existing_draft)
        await db.flush()

    # One pooled article credit, taken before the generation is queued (see
    # create_draft). Placed after the already-generated / already-running early
    # returns, so re-opening an existing draft never costs a second credit.
    reservation = await quota_guard.take(db, ctx, quotas.QUOTA_ARTICLES)

    draft = ArticleDraft(content_plan_id=plan.id, website_id=website.id, status="generating")
    db.add(draft)
    await db.commit()
    await db.refresh(draft)

    from apps.worker.tasks.draft_generation import generate_article_draft
    try:
        generate_article_draft.delay(str(draft.id))
    except Exception:
        await quota_guard.give_back(db, ctx, reservation)
        raise

    logger.info("Gap-topic draft queued", draft_id=str(draft.id), topic=topic.canonical_name)
    return {
        "draft_id": str(draft.id),
        "topic_id": str(topic_id),
        "plan_id": str(plan.id),
        "status": "generating",
        "message": "Article generation started. Poll GET /drafts/by-topic/{topic_id}.",
    }


def _intent_from_strategy(item: ContentCalendarItem) -> str:
    """Derive the search intent the STRATEGY implied, instead of hardcoding
    'informational' (which silently demoted BOFU comparison pieces)."""
    fmt = (item.content_format or "").lower()
    funnel = (item.funnel_stage or "").upper()
    if fmt in ("comparison", "listicle", "case_study", "review", "landing"):
        return "commercial"
    if fmt in ("how_to", "tool", "template"):
        return "instructional"
    if funnel == "BOFU":
        return "commercial"
    return "informational"


def _calendar_item_to_plan_fields(item: ContentCalendarItem) -> dict:
    """Map a strategy-driven Content Schedule item to ContentPlan column values.
    The rich Phase-0 brief (content_type, business_context, …) is built later by
    StrategyBriefBuilder; these are only the seeds the builder + pipeline start from.

    The strategy_directive seeded into content_brief is the piece's IDENTITY —
    the planned title, angle, audience, and rationale the strategy already decided.
    Every downstream stage (brief builder, outline, writer, metadata, audit) reads
    it; losing it was the root cause of generic off-plan articles."""
    keyword = item.target_keyword or item.title
    return {
        "content_title":   item.title,
        "content_type":    item.content_type or "blog",
        "target_topic":    item.target_keyword or item.title,
        "target_funnel_stage": item.funnel_stage or "TOFU",
        "target_intent":   _intent_from_strategy(item),
        "priority":        item.source_priority or 1,
        "rationale":       item.recommended_angle or item.reason,
        "target_keyword":  keyword,
        "search_volume":   item.search_volume,
        "keyword_difficulty": item.keyword_difficulty,
        "related_keywords": item.long_tail_variants or [],
        "aeo_content_format": item.content_format or "guide",
        "zero_click_risk": item.zero_click_risk or "medium",
        "schema_to_implement": item.schema_to_implement or ["Article"],
        "faq_questions_to_include": [],
        "estimated_citability_score_target": 70,
        "source_calendar_item_id": item.id,
        "week_number": item.week_number or 1,
        "content_brief": {
            "strategy_directive": {
                "planned_title": item.title,
                "recommended_angle": item.recommended_angle,
                "target_segment": item.target_segment,
                "reason": item.reason,
                "estimated_impact": item.estimated_impact,
                "citation_vs_clicks": item.citation_vs_clicks,
                "long_tail_variants": item.long_tail_variants or [],
                "content_format": item.content_format,
                "funnel_stage": item.funnel_stage,
            }
        },
    }


@router.post("/drafts/from-calendar/{item_id}", status_code=202)
async def create_draft_from_calendar(
    item_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    ctx: AccessContext = Depends(require_write_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Generate an article draft from a strategy-driven Content Schedule item.
    Creates a ContentPlan row from the calendar item, then dispatches a task that
    runs full Phase-0 enrichment (StrategyBriefBuilder) before the same multi-stage
    generation gap topics use. Returns immediately with plan_id + status='generating'.
    Poll GET /drafts/{plan_id} for the result (the plan is the polling key).
    """
    _require_generation(ctx)
    website = await _get_website(current_user, db)

    item_r = await db.execute(
        select(ContentCalendarItem).where(
            ContentCalendarItem.id == item_id,
            ContentCalendarItem.website_id == website.id,
        )
    )
    item = item_r.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Calendar item not found")

    # Reuse the plan already created for this calendar item (idempotency).
    existing_plan_r = await db.execute(
        select(ContentPlan)
        .where(
            ContentPlan.source_calendar_item_id == item_id,
            ContentPlan.website_id == website.id,
        )
        .order_by(ContentPlan.created_at)
        .limit(1)
    )
    plan = existing_plan_r.scalar_one_or_none()
    if plan is None:
        plan = ContentPlan(website_id=website.id, **_calendar_item_to_plan_fields(item))
        db.add(plan)
        await db.flush()

    # Return existing ready/generating draft immediately (no re-generation).
    existing_draft_r = await db.execute(
        select(ArticleDraft).where(ArticleDraft.content_plan_id == plan.id)
    )
    existing_draft = existing_draft_r.scalar_one_or_none()
    if existing_draft and existing_draft.status == "ready":
        await db.commit()
        return {
            "draft_id": str(existing_draft.id), "item_id": str(item_id),
            "plan_id": str(plan.id), "status": "ready",
            "message": "Draft already generated.",
        }
    from modules.content_generation.pregeneration_checks import is_zombie
    if existing_draft and existing_draft.status == "generating" and not is_zombie(existing_draft):
        await db.commit()
        return {
            "draft_id": str(existing_draft.id), "item_id": str(item_id),
            "plan_id": str(plan.id), "status": "generating",
            "message": "Generation already in progress.",
        }
    if existing_draft:
        await db.delete(existing_draft)
        await db.flush()

    # One pooled article credit, taken before the generation is queued (see
    # create_draft). Placed after the already-generated / already-running early
    # returns, so re-opening an existing draft never costs a second credit.
    reservation = await quota_guard.take(db, ctx, quotas.QUOTA_ARTICLES)

    draft = ArticleDraft(content_plan_id=plan.id, website_id=website.id, status="generating")
    db.add(draft)
    await db.flush()

    # Link the calendar item to the draft + mark it generating.
    item.article_draft_id = draft.id
    item.status = "generating"
    await db.commit()
    await db.refresh(draft)

    from apps.worker.tasks.draft_generation import generate_calendar_article
    try:
        generate_calendar_article.delay(str(draft.id))
    except Exception:
        await quota_guard.give_back(db, ctx, reservation)
        raise

    logger.info("Calendar draft queued", draft_id=str(draft.id), item=item.title, plan_id=str(plan.id))
    return {
        "draft_id": str(draft.id), "item_id": str(item_id),
        "plan_id": str(plan.id), "status": "generating",
        "message": "Article generation started. Poll GET /drafts/{plan_id}.",
    }


@router.get("/drafts/by-topic/{topic_id}")
async def get_draft_by_topic(
    topic_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Poll draft status for a gap-originated draft. Same shape as GET /drafts/{plan_id}."""
    website = await _get_website(current_user, db)

    plan_r = await db.execute(
        select(ContentPlan).where(
            ContentPlan.source_topic_id == topic_id,
            ContentPlan.website_id == website.id,
        )
    )
    plan = plan_r.scalar_one_or_none()
    if not plan:
        return {"status": "not_started", "topic_id": str(topic_id)}

    draft_r = await db.execute(
        select(ArticleDraft).where(
            ArticleDraft.content_plan_id == plan.id,
            ArticleDraft.website_id == website.id,
        )
    )
    draft = draft_r.scalar_one_or_none()
    if not draft:
        return {"status": "not_started", "topic_id": str(topic_id), "plan_id": str(plan.id)}

    response: dict = {
        "draft_id": str(draft.id),
        "topic_id": str(topic_id),
        "plan_id": str(plan.id),
        "status": draft.status,
        "model_used": draft.model_used,
        "generated_at": draft.generated_at.isoformat() if draft.generated_at else None,
    }
    if draft.status == "ready":
        response.update({
            "meta": {
                "title_tag": draft.title_tag,
                "meta_description": draft.meta_description,
                "slug": draft.slug,
                "estimated_word_count": draft.estimated_word_count,
                "estimated_citability_score": draft.estimated_citability_score,
            },
            "article": draft.article_content or {},
            "schema_jsonld": draft.schema_jsonld or {},
            "publish_score": draft.publish_score,
            "publish_recommendation": draft.publish_recommendation,
            "audit_report": draft.audit_report,
        })
    elif draft.status == "failed":
        response["error"] = draft.error_message
    return response


@router.post("/drafts/{plan_id}/publish", status_code=200)
async def mark_published(
    plan_id: uuid.UUID,
    body: dict,
    current_user: User = Depends(get_current_user),
    ctx: AccessContext = Depends(require_write_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Phase 6 — record that this draft was published at a live URL. Starts the
    30/60/90-day GSC feedback clock; mirrors onto the gap Topic."""
    from datetime import datetime, timezone

    website = await _get_website(current_user, db)
    published_url = (body or {}).get("published_url")
    if not published_url:
        raise HTTPException(status_code=422, detail="published_url is required")

    r = await db.execute(
        select(ArticleDraft).where(
            ArticleDraft.content_plan_id == plan_id,
            ArticleDraft.website_id == website.id,
        )
    )
    draft = r.scalar_one_or_none()
    if not draft or draft.status != "ready":
        raise HTTPException(status_code=404, detail="No ready draft to publish for this plan")

    draft.published_url = published_url
    draft.published_at = datetime.now(timezone.utc)

    plan = (await db.execute(select(ContentPlan).where(ContentPlan.id == plan_id))).scalar_one_or_none()
    if plan and plan.source_topic_id:
        topic = (await db.execute(select(Topic).where(Topic.id == plan.source_topic_id))).scalar_one_or_none()
        if topic:
            topic.published_url = published_url
            topic.published_at = draft.published_at
    await db.commit()
    return {"status": "published", "plan_id": str(plan_id), "published_url": published_url,
            "published_at": draft.published_at.isoformat()}


@router.post("/drafts/{plan_id}/refresh", status_code=202)
async def trigger_refresh(
    plan_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    ctx: AccessContext = Depends(require_write_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Phase 6 — re-run the pipeline in refresh mode for this article."""
    _require_generation(ctx)
    website = await _get_website(current_user, db)
    r = await db.execute(
        select(ArticleDraft).where(
            ArticleDraft.content_plan_id == plan_id,
            ArticleDraft.website_id == website.id,
        )
    )
    draft = r.scalar_one_or_none()
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")

    # A refresh re-runs the whole generation pipeline, so it costs a credit
    # exactly like a new article does.
    reservation = await quota_guard.take(db, ctx, quotas.QUOTA_ARTICLES)
    from apps.worker.tasks.draft_generation import refresh_article_draft
    try:
        refresh_article_draft.delay(str(draft.id))
    except Exception:
        await quota_guard.give_back(db, ctx, reservation)
        raise
    return {"status": "refreshing", "plan_id": str(plan_id), "draft_id": str(draft.id)}


@router.get("/drafts/{plan_id}/performance")
async def get_performance(
    plan_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Phase 6 — return the article's GSC performance snapshots + refresh status."""
    from core.database.models import ArticlePerformance

    website = await _get_website(current_user, db)
    dr = await db.execute(
        select(ArticleDraft).where(
            ArticleDraft.content_plan_id == plan_id,
            ArticleDraft.website_id == website.id,
        )
    )
    draft = dr.scalar_one_or_none()
    if not draft:
        return {"status": "not_started", "plan_id": str(plan_id)}

    pr = await db.execute(
        select(ArticlePerformance)
        .where(ArticlePerformance.article_draft_id == draft.id)
        .order_by(ArticlePerformance.interval_days)
    )
    snaps = pr.scalars().all()
    return {
        "plan_id": str(plan_id),
        "published_url": draft.published_url,
        "published_at": draft.published_at.isoformat() if draft.published_at else None,
        "needs_refresh": draft.needs_refresh,
        "refresh_reasons": draft.refresh_reasons or [],
        "performance": [
            {"interval_days": s.interval_days, "impressions": s.impressions, "clicks": s.clicks,
             "ctr": s.ctr, "average_position": s.average_position,
             "captured_at": s.captured_at.isoformat() if s.captured_at else None}
            for s in snaps
        ],
    }


@router.get("/drafts/{plan_id}")
async def get_draft(
    plan_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Return the draft for a content plan item.
    status: 'generating' | 'ready' | 'failed' | 'not_started'
    """
    website = await _get_website(current_user, db)

    result = await db.execute(
        select(ArticleDraft).where(
            ArticleDraft.content_plan_id == plan_id,
            ArticleDraft.website_id == website.id,
        )
    )
    draft = result.scalar_one_or_none()

    if not draft:
        return {"status": "not_started", "plan_id": str(plan_id)}

    response: dict = {
        "draft_id": str(draft.id),
        "plan_id": str(plan_id),
        "status": draft.status,
        "model_used": draft.model_used,
        "generated_at": draft.generated_at.isoformat() if draft.generated_at else None,
    }

    if draft.status == "ready":
        response.update({
            "meta": {
                "title_tag": draft.title_tag,
                "meta_description": draft.meta_description,
                "slug": draft.slug,
                "estimated_word_count": draft.estimated_word_count,
                "estimated_citability_score": draft.estimated_citability_score,
            },
            "article": draft.article_content or {},
            "schema_jsonld": draft.schema_jsonld or {},
            "publish_score": draft.publish_score,
            "publish_recommendation": draft.publish_recommendation,
            "audit_report": draft.audit_report,
        })
    elif draft.status == "failed":
        response["error"] = draft.error_message

    return response
