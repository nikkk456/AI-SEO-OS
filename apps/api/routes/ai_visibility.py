"""
AI Visibility API routes.

GET  /{website_id}/ai-visibility      — latest run + per-query evidence + trend.
POST /{website_id}/ai-visibility/run  — queue a tracking run (Celery).

The GET is the single payload the AI Visibility dashboard tab renders. Always
200 once the website exists; `computed: false` until the first run completes.
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.routes.auth import require_feature
from core.config import settings
from core.database import get_db
from core.database.models import (
    AIVisibilityQuery,
    AIVisibilityResult,
    AIVisibilityRun,
    Subscription,
    User,
    Website,
)
from core.logging import get_logger
from modules.ai_visibility.engines import ENGINE_LABELS
from modules.billing.entitlements import effective_tier

logger = get_logger(__name__)

router = APIRouter()

_TREND_RUNS = 12


def _engines_available() -> list[dict]:
    """Which engines will run, given the configured keys — shown in the UI."""
    return [
        {
            "engine": "perplexity",
            "label": ENGINE_LABELS["perplexity"],
            "available": bool(settings.perplexity_api_key),
        },
        {
            "engine": "gemini",
            "label": ENGINE_LABELS["gemini"],
            "available": bool(settings.gemini_api_key),
        },
        {
            "engine": "openai_search",
            "label": ENGINE_LABELS["openai_search"],
            "available": bool(settings.openai_api_key),
        },
        {
            "engine": "tavily",
            "label": ENGINE_LABELS["tavily"],
            "available": bool(settings.tavily_api_key),
        },
    ]


def _run_payload(run: AIVisibilityRun) -> dict:
    return {
        "run_id": str(run.id),
        "status": run.status,
        "engines": run.engines or [],
        "queries_total": run.queries_total,
        "queries_cited": run.queries_cited,
        "share_of_voice": run.share_of_voice,
        "brand_recognized": run.brand_recognized,
        "competitor_leaderboard": [
            e for e in (run.competitor_leaderboard or [])
            if not e.get("is_platform")
        ],
        "engine_breakdown": run.engine_breakdown or {},
        "category_breakdown": run.category_breakdown or {},
        "recommendations": run.recommendations or [],
        "error": run.error,
        "started_at": run.started_at.isoformat() if run.started_at else None,
        "completed_at": run.completed_at.isoformat() if run.completed_at else None,
    }


@router.get("/{website_id}/ai-visibility")
async def get_ai_visibility(
    website_id: uuid.UUID,
    current_user: User = Depends(require_feature("ai_visibility")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Latest visibility run + per-query citation evidence + run trend.

    Gated to Audit-Unlock+ — AI Visibility is the paid measurement; free accounts
    never have data here and the dashboard locks the tab for them.
    """
    exists = await db.execute(select(Website.id).where(Website.id == website_id))
    if exists.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    runs_r = await db.execute(
        select(AIVisibilityRun)
        .where(AIVisibilityRun.website_id == website_id)
        .order_by(AIVisibilityRun.started_at.desc())
        .limit(_TREND_RUNS)
    )
    runs = list(runs_r.scalars().all())

    latest = runs[0] if runs else None
    latest_completed = next((r for r in runs if r.status == "completed"), None)

    # Trend: completed runs oldest → newest, headline numbers only.
    trend = [
        {
            "run_id": str(r.id),
            "completed_at": r.completed_at.isoformat() if r.completed_at else None,
            "share_of_voice": r.share_of_voice,
            "queries_cited": r.queries_cited,
            "queries_total": r.queries_total,
        }
        for r in reversed(runs)
        if r.status == "completed"
    ]

    # Per-query evidence from the latest COMPLETED run.
    queries_payload: list[dict] = []
    if latest_completed:
        queries_r = await db.execute(
            select(AIVisibilityQuery)
            .where(
                AIVisibilityQuery.website_id == website_id,
                AIVisibilityQuery.is_active.is_(True),
            )
            .order_by(AIVisibilityQuery.created_at)
        )
        queries = list(queries_r.scalars().all())

        results_r = await db.execute(
            select(AIVisibilityResult).where(AIVisibilityResult.run_id == latest_completed.id)
        )
        by_query: dict = {}
        for res in results_r.scalars().all():
            by_query.setdefault(res.query_id, []).append(res)

        for q in queries:
            engine_results = [
                {
                    "engine": res.engine,
                    "engine_label": ENGINE_LABELS.get(res.engine, res.engine),
                    "cited": res.our_domain_cited,
                    "cite_position": res.cite_position,
                    "brand_mentioned": res.brand_mentioned,
                    "answer_text": res.answer_text,
                    "citations": res.citations or [],
                    "error": res.error,
                }
                for res in sorted(by_query.get(q.id, []), key=lambda r: r.engine)
            ]
            queries_payload.append({
                "query_id": str(q.id),
                "query": q.query_text,
                "category": q.category,
                "source": q.source,
                "cited_by_any": any(r["cited"] for r in engine_results),
                "results": engine_results,
            })

    return {
        "website_id": str(website_id),
        "computed": latest_completed is not None,
        "running": latest is not None and latest.status == "running",
        "engines_available": _engines_available(),
        "latest_run": _run_payload(latest_completed) if latest_completed else None,
        "queries": queries_payload,
        "trend": trend,
    }


@router.post("/{website_id}/ai-visibility/run", status_code=202)
async def trigger_ai_visibility_run(
    website_id: uuid.UUID,
    body: dict | None = None,
    current_user: User = Depends(require_feature("ai_visibility")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Queue an AI-visibility tracking run. The dashboard polls the GET.

    Cost guards, in order: the Audit-Unlock tier gets exactly ONE run per billing
    period (the answer engines are the only expensive external call); higher tiers
    fall back to the 12h cooldown. Free accounts are blocked by require_feature.
    """
    website = (
        await db.execute(select(Website).where(Website.id == website_id))
    ).scalar_one_or_none()
    if website is None:
        raise HTTPException(status_code=404, detail="Website not found")
    # current_user is None for admin tokens (full access, no ownership constraint).
    if current_user is not None and website.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not your website")

    if not any(e["available"] for e in _engines_available()):
        raise HTTPException(
            status_code=409,
            detail="No answer engines configured (set PERPLEXITY_API_KEY, OPENAI_API_KEY or TAVILY_API_KEY)",
        )

    running_r = await db.execute(
        select(AIVisibilityRun.id)
        .where(
            AIVisibilityRun.website_id == website_id,
            AIVisibilityRun.status == "running",
        )
        .limit(1)
    )
    if running_r.scalar_one_or_none() is not None:
        return {"status": "already_running", "website_id": str(website_id)}

    from datetime import datetime, timezone

    # Admin (current_user is None) is treated as top tier — no cost guard.
    tier = effective_tier(current_user) if current_user is not None else "agency"
    subscription = (
        await db.execute(
            select(Subscription)
            .where(Subscription.user_id == current_user.id)
            .order_by(Subscription.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none() if current_user is not None else None

    if tier == "audit":
        # Once per paid period. The stamp is reset on renewal (see billing.py) and
        # set whenever a run is granted (here or the post-audit auto-run).
        if subscription is not None and subscription.ai_visibility_last_run_at is not None:
            raise HTTPException(
                status_code=429,
                detail=(
                    "Your Audit Unlock includes one AI Visibility check per period — "
                    "it has already run. Upgrade for continuous monitoring or wait "
                    "for your next billing cycle."
                ),
            )
        if subscription is not None:
            subscription.ai_visibility_last_run_at = datetime.now(timezone.utc)
            await db.commit()
    else:
        # starter+ : 12h cooldown (engine calls are paid APIs).
        cooldown_h = settings.ai_visibility_min_hours_between_runs
        last_started = (
            await db.execute(
                select(AIVisibilityRun.started_at)
                .where(AIVisibilityRun.website_id == website_id)
                .order_by(AIVisibilityRun.started_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if last_started is not None:
            elapsed_h = (datetime.now(timezone.utc) - last_started).total_seconds() / 3600
            if elapsed_h < cooldown_h:
                raise HTTPException(
                    status_code=429,
                    detail=(
                        f"Last check ran {elapsed_h:.1f}h ago. To control engine costs, "
                        f"re-checks are limited to once every {cooldown_h}h "
                        f"(next allowed in {cooldown_h - elapsed_h:.1f}h)."
                    ),
                )

    from apps.worker.tasks.ai_visibility import run_ai_visibility

    rebuild_panel = bool((body or {}).get("rebuild_panel"))
    run_ai_visibility.delay(str(website_id), rebuild_panel=rebuild_panel)
    logger.info("ai_visibility_run_queued", website_id=str(website_id),
                tier=tier, rebuild_panel=rebuild_panel)
    return {"status": "queued", "website_id": str(website_id)}
