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
from core.database import get_db
from core.database.models import User, Website, Topic
from core.database.models.article_draft import ArticleDraft
from core.database.models.content_plan import ContentPlan
from core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/content-generation", tags=["content-generation"])


async def _get_website(user: User, db: AsyncSession) -> Website:
    result = await db.execute(select(Website).where(Website.user_id == user.id))
    website = result.scalar_one_or_none()
    if not website:
        raise HTTPException(status_code=404, detail="No website found for this account")
    return website


@router.post("/drafts/{plan_id}", status_code=202)
async def create_draft(
    plan_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Trigger article draft generation for a content plan item.
    Returns immediately with draft_id and status='generating'.
    Poll GET /drafts/{plan_id} to check progress.
    """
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
    # Delete failed or stuck drafts so we can restart
    if existing_draft:
        await db.delete(existing_draft)
        await db.flush()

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
    generate_article_draft.delay(str(draft.id))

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
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Generate an article draft from a validated-gap topic (gap_tier='brief').
    Creates a slim ContentPlan row from the topic's content_brief, then
    dispatches the same draft-generation task used by the Content Roadmap.
    Returns immediately with draft_id + status='generating'.
    Poll GET /drafts/by-topic/{topic_id} for the result.
    """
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
    if existing_draft:
        await db.delete(existing_draft)
        await db.flush()

    draft = ArticleDraft(content_plan_id=plan.id, website_id=website.id, status="generating")
    db.add(draft)
    await db.commit()
    await db.refresh(draft)

    from apps.worker.tasks.draft_generation import generate_article_draft
    generate_article_draft.delay(str(draft.id))

    logger.info("Gap-topic draft queued", draft_id=str(draft.id), topic=topic.canonical_name)
    return {
        "draft_id": str(draft.id),
        "topic_id": str(topic_id),
        "plan_id": str(plan.id),
        "status": "generating",
        "message": "Article generation started. Poll GET /drafts/by-topic/{topic_id}.",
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
        })
    elif draft.status == "failed":
        response["error"] = draft.error_message
    return response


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
        })
    elif draft.status == "failed":
        response["error"] = draft.error_message

    return response
