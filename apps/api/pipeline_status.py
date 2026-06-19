"""
Pipeline state computation shared by the websites + strategy routes.

Builds a per-stage view of the post-crawl auto-chain
(analysis → authority → gaps → links → strategy → planning) from:
  1. pipeline_runs rows (authoritative for new runs), with staleness detection
     so a queued/in_progress row from a dead worker reads as "stalled";
  2. data-presence fallback for legacy websites analysed before pipeline_runs
     existed (rows absent → stage counts as completed if its output exists).

The onboarding loader polls GET /{website_id}/pipeline-status until
`all_complete`; /resume and /run-phase3 use the same view to avoid
double-queueing a stage that is already queued or running.
"""

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func as sa_func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from core.database.models import (
    BusinessUnderstanding,
    ContentGap,
    ContentPlan,
    CrawlJob,
    DONE_STATUSES,
    PIPELINE_STAGES,
    PipelineRun,
    SeoRecommendation,
    TopicalAuthorityScore,
)

# A "queued" task should start within minutes; an "in_progress" stage may
# legitimately run long (analysis on a big site). Beyond these windows the
# stage reads as stalled and /resume is allowed to re-dispatch it.
_QUEUED_STALE = timedelta(minutes=15)
_RUNNING_STALE = timedelta(minutes=60)

ACTIVE_STATUSES = ("queued", "in_progress")


async def compute_pipeline_state(db: AsyncSession, website_id: uuid.UUID) -> dict:
    """Return the full pipeline view for a website. See module docstring."""
    # ── Crawl (tracked by crawl_jobs, not pipeline_runs) ──────────────────
    cj_r = await db.execute(
        select(CrawlJob)
        .where(CrawlJob.website_id == website_id)
        .order_by(CrawlJob.created_at.desc())
        .limit(1)
    )
    crawl_job = cj_r.scalar_one_or_none()
    crawl = {
        "job_id": str(crawl_job.id) if crawl_job else None,
        "status": crawl_job.status.value if crawl_job else "pending",
        "pages_crawled": crawl_job.total_pages_crawled if crawl_job else 0,
        "pages_found": crawl_job.total_pages_found if crawl_job else 0,
    }

    # ── pipeline_runs rows ────────────────────────────────────────────────
    runs_r = await db.execute(
        select(PipelineRun).where(PipelineRun.website_id == website_id)
    )
    rows = {r.stage: r for r in runs_r.scalars().all()}

    # ── Data-presence fallback (legacy sites with no rows) ────────────────
    async def _count(stmt) -> int:
        return (await db.execute(stmt)).scalar() or 0

    presence = {
        "analysis": await _count(
            select(sa_func.count(BusinessUnderstanding.id)).where(
                BusinessUnderstanding.website_id == website_id
            )
        ) > 0,
        "authority": await _count(
            select(sa_func.count(TopicalAuthorityScore.id)).where(
                TopicalAuthorityScore.website_id == website_id
            )
        ) > 0,
        "gaps": await _count(
            select(sa_func.count(ContentGap.id)).where(
                ContentGap.website_id == website_id
            )
        ) > 0,
        # links has no website_id column; join through pages
        "links": (
            (await db.execute(text(
                """
                SELECT COUNT(*) FROM internal_link_suggestions
                WHERE source_page_id IN (
                    SELECT id FROM pages WHERE website_id = :wid
                )
                """
            ), {"wid": str(website_id)})).scalar() or 0
        ) > 0,
        "strategy": await _count(
            select(sa_func.count(SeoRecommendation.id)).where(
                SeoRecommendation.website_id == website_id
            )
        ) > 0,
        "planning": await _count(
            select(sa_func.count(ContentPlan.id)).where(
                ContentPlan.website_id == website_id
            )
        ) > 0,
    }

    now = datetime.now(timezone.utc)

    def _stage_status(stage: str) -> tuple[str, str | None]:
        row = rows.get(stage)
        if row is not None:
            status = row.status
            if status in ACTIVE_STATUSES:
                updated = row.updated_at
                if updated is not None and updated.tzinfo is None:
                    updated = updated.replace(tzinfo=timezone.utc)
                window = _QUEUED_STALE if status == "queued" else _RUNNING_STALE
                if updated is not None and (now - updated) > window:
                    return "stalled", row.error_message
            return status, row.error_message
        # No row — legacy fallback on output presence
        return ("completed" if presence[stage] else "pending"), None

    stages: list[dict] = []
    for stage in PIPELINE_STAGES:
        status, error = _stage_status(stage)
        stages.append({"stage": stage, "status": status, "error_message": error})

    # Downstream-implies-upstream sweep: if a later stage is done, earlier
    # non-failed/non-active stages must have run (legacy data has no rows).
    done_idx = -1
    for i, s in enumerate(stages):
        if s["status"] in DONE_STATUSES:
            done_idx = i
    for i in range(done_idx):
        if stages[i]["status"] == "pending":
            stages[i]["status"] = "completed"

    crawl_done = crawl["status"] == "completed"
    all_stages_done = all(s["status"] in DONE_STATUSES for s in stages)
    failed = next((s["stage"] for s in stages if s["status"] == "failed"), None)
    current = None
    if not crawl_done:
        current = "crawl"
    else:
        current = next(
            (s["stage"] for s in stages if s["status"] not in DONE_STATUSES), None
        )

    return {
        "website_id": str(website_id),
        "crawl": crawl,
        "stages": stages,
        "current_stage": current,
        "all_complete": crawl_done and all_stages_done,
        "failed_stage": failed,
        # True until the FIRST full pipeline has produced a content plan.
        # The onboarding loader blocks only on first runs; re-crawls keep the
        # dashboard usable with a background indicator instead.
        "first_run": not presence["planning"],
    }


def first_incomplete_stage(state: dict) -> dict | None:
    """First chain stage (post-crawl) that is not completed/skipped, or None."""
    for s in state["stages"]:
        if s["status"] not in DONE_STATUSES:
            return s
    return None
