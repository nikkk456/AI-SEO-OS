import asyncio
import uuid
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.schema.website import (
    CrawlJobResponse,
    WebsiteResponse,
    WebsiteSubmitRequest,
    WebsiteSubmitResponse,
)
from sqlalchemy import func as sa_func

from apps.api.access import WebsiteScope, resolve_website
from modules.accounts import orgs as org_store
from modules.agency import clients as clients_svc
from apps.api.routes.auth import get_current_user
from core.config import settings
from core.database import get_db
from core.database.models import CrawlJob, CrawlStatus, Page, PageStatus, Website, BusinessUnderstanding, Entity, Topic, User
from core.logging import get_logger
from apps.api import quota_guard
from modules.billing import addons, quotas
from modules.billing.entitlements import (
    org_tier,
    page_limit_for_tier,
    recrawl_limit_for_tier,
    website_limit_for_tier,
)
from modules.classification.classifier import PageClassifier
from modules.extraction.content_extractor import ContentExtractor

logger = get_logger(__name__)

router = APIRouter()


@router.post("/submit", response_model=WebsiteSubmitResponse, status_code=201)
async def submit_website(
    request: WebsiteSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WebsiteSubmitResponse:
    """Submit a website URL for crawling and analysis.

    Scoped to the authenticated user: we only ever find/create a website row
    owned by THIS user. We never create ownerless rows or reuse another
    account's row by domain — that was the cross-tenant data-inheritance bug.
    """
    url_str = str(request.url)
    parsed = urlparse(url_str)
    domain = parsed.netloc
    root_url = f"{parsed.scheme}://{parsed.netloc}"

    # The site belongs to the caller's ORGANIZATION, not to them personally —
    # so a colleague on the same agency account finds the same row rather than
    # creating a duplicate. ensure_personal_org is the safety net for an
    # account that predates the org layer.
    org = await org_store.ensure_personal_org(db, current_user)

    # Only this org's own website for this domain — never another account's.
    result = await db.execute(
        select(Website).where(
            Website.domain == domain, Website.org_id == org.id
        )
    )
    website = result.scalar_one_or_none()

    if website is None:
        # Enforce the per-tier website cap BEFORE creating a new row. Re-submitting
        # an already-owned domain (website is not None) is always allowed; only a
        # genuinely new website counts against the cap.
        tier = org_tier(org)
        cap = await addons.site_limit(db, org.id, tier)
        # Counted per ORG (the billing unit) over LIVE sites only: pitch audits
        # are prospects rather than paid slots (§10.5), and an archived client's
        # sites release their slot (§6). The count comes from the same helper the
        # Clients screen displays, because a cap and the number shown next to it
        # must never disagree — "9 / 10" plus a refusal is a support ticket.
        owned = await clients_svc.live_site_count(db, org.id)
        if cap is not None and owned >= cap:
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "upgrade_required",
                    "feature": "additional_website",
                    "current_tier": tier,
                    "limit": cap,
                    "message": (
                        f"Your plan includes {cap} website{'s' if cap != 1 else ''}. "
                        "Upgrade to track more."
                    ),
                },
            )
        website = Website(
            domain=domain, root_url=root_url,
            user_id=current_user.id, org_id=org.id,
        )
        db.add(website)
        await db.flush()
        logger.info("Created new website", domain=domain, website_id=str(website.id),
                    user_id=str(current_user.id), org_id=str(org.id))
    else:
        logger.info("Website already exists", domain=domain, website_id=str(website.id),
                    user_id=str(current_user.id))

    # Check for existing in-progress or pending crawl jobs
    active_job_result = await db.execute(
        select(CrawlJob).where(
            CrawlJob.website_id == website.id,
            CrawlJob.status.in_([CrawlStatus.PENDING, CrawlStatus.IN_PROGRESS]),
        )
    )
    active_job = active_job_result.scalar_one_or_none()

    if active_job:
        logger.info("Returning existing active crawl job", crawl_job_id=str(active_job.id))
        return WebsiteSubmitResponse(
            website=WebsiteResponse.model_validate(website),
            crawl_job=CrawlJobResponse(
                id=active_job.id,
                website_id=active_job.website_id,
                status=active_job.status.value,
                total_pages_found=active_job.total_pages_found or 0,
                total_pages_crawled=active_job.total_pages_crawled or 0,
                created_at=active_job.created_at,
            ),
            message="A crawl job is already in progress for this website.",
        )

    # Create a new crawl job (the first/sign-up crawl for this website).
    crawl_job = CrawlJob(
        website_id=website.id, org_id=website.org_id,
        status=CrawlStatus.PENDING, trigger="initial",
    )
    db.add(crawl_job)
    await db.flush()

    # Dispatch Celery task, capped to the user's tier page limit. Free uses the
    # small teaser cap; paid tiers use their PAGE_LIMITS value.
    from apps.worker.tasks.crawl import start_crawl_job

    if org_tier(org) == "free":
        max_pages = settings.free_tier_max_pages
    else:
        max_pages = page_limit_for_tier(org_tier(org))
    start_crawl_job.delay(str(crawl_job.id), str(website.id), root_url, max_pages)

    logger.info("Crawl job created", crawl_job_id=str(crawl_job.id), max_pages=max_pages)

    return WebsiteSubmitResponse(
        website=WebsiteResponse.model_validate(website),
        crawl_job=CrawlJobResponse(
            id=crawl_job.id,
            website_id=crawl_job.website_id,
            status=crawl_job.status.value,
            total_pages_found=crawl_job.total_pages_found,
            total_pages_crawled=crawl_job.total_pages_crawled,
            created_at=crawl_job.created_at,
        ),
        message="Website submitted for crawling. Use the crawl job ID to track progress.",
    )


# ---------------------------------------------------------------------------
# TEMPORARY: manual re-crawl trigger for the pre-production fallback. Remove
# this ENDPOINT before production launch — the permanent path is the automatic
# 14-day re-crawl driven by the Celery beat task
# `apps.worker.tasks.recrawl.enqueue_due_recrawls`. The crawl it dispatches
# behaves identically to the automatic one (same task, same pipeline cascade).
# ---------------------------------------------------------------------------
@router.post("/{website_id}/recrawl", response_model=CrawlJobResponse, status_code=202)
async def recrawl_website(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website(feature="manual_recrawl", write=True)),
    db: AsyncSession = Depends(get_db),
) -> CrawlJobResponse:
    """Re-crawl an already-registered website and re-run the full pipeline.

    The crawl orchestrator clears the website's previous pages before crawling,
    and every downstream stage (analysis → authority → gaps → strategy →
    planning) is clear-and-rebuild, so this produces a fresh `update` snapshot
    while preserving the original baseline.

    Gated on `manual_recrawl` (Pro+): lower tiers (incl. Starter) get the
    automatic background re-crawl cadence only, never the on-demand trigger.
    `current_user` is None for admin tokens (full access). Non-admin callers may
    only re-crawl a website they own.
    """
    website = scope.website

    # Don't double-dispatch if a crawl is already running/queued.
    active_job_result = await db.execute(
        select(CrawlJob).where(
            CrawlJob.website_id == website.id,
            CrawlJob.status.in_([CrawlStatus.PENDING, CrawlStatus.IN_PROGRESS]),
        )
    )
    active_job = active_job_result.scalar_one_or_none()
    if active_job:
        return CrawlJobResponse(
            id=active_job.id,
            website_id=active_job.website_id,
            status=active_job.status.value,
            total_pages_found=active_job.total_pages_found or 0,
            total_pages_crawled=active_job.total_pages_crawled or 0,
            created_at=active_job.created_at,
        )

    # Enforce the per-tier lifetime manual re-crawl cap (Pro = 1, Agency = none).
    # Admin callers (current_user None) are uncapped. Only `manual` jobs count —
    # the initial sign-up crawl and the automatic 14-day re-crawl are excluded.
    cap = recrawl_limit_for_tier(scope.tier)
    if cap is not None:
        used = (
            await db.execute(
                select(sa_func.count(CrawlJob.id)).where(
                    CrawlJob.website_id == website.id,
                    CrawlJob.trigger == "manual",
                )
            )
        ).scalar() or 0
        if used >= cap:
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "upgrade_required",
                    "feature": "manual_recrawl",
                    "current_tier": scope.tier,
                    "limit": cap,
                    "message": (
                        f"Your plan includes {cap} manual re-crawl"
                        f"{'s' if cap != 1 else ''} per site. "
                        "Upgrade for more on-demand re-crawls."
                    ),
                },
            )

    # Pooled monthly re-crawls (agency plans). Non-agency tiers have no pooled
    # quota — reserve() no-ops for them and the per-site cap above still rules.
    reservation = await quota_guard.take(db, scope, quotas.QUOTA_MANUAL_RECRAWLS)

    crawl_job = CrawlJob(
        website_id=website.id, org_id=website.org_id,
        status=CrawlStatus.PENDING, trigger="manual",
    )
    db.add(crawl_job)
    await db.flush()

    # Apply the organization's per-tier page cap on re-crawls. Free uses the
    # small teaser cap (the tier gate in analyze.py also stops free accounts
    # after analysis); paid tiers use their PAGE_LIMITS value.
    #
    # Taken from scope.tier rather than by looking up websites.user_id: on an
    # agency account the caller is frequently NOT the row's user_id, and the
    # plan belongs to the org anyway. Admin resolves to "admin" → uncapped.
    if scope.tier == "free":
        max_pages = settings.free_tier_max_pages
    else:
        max_pages = page_limit_for_tier(scope.tier)

    from apps.worker.tasks.crawl import start_crawl_job

    try:
        start_crawl_job.delay(str(crawl_job.id), str(website.id), website.root_url, max_pages)
    except Exception:
        # The crawl never started, so give the pooled unit back. Only for an
        # enqueue that raised — a crawl that fails after starting has spent it.
        await quota_guard.give_back(db, scope, reservation)
        raise
    logger.info("Re-crawl dispatched", website_id=str(website.id),
                crawl_job_id=str(crawl_job.id), max_pages=max_pages)

    return CrawlJobResponse(
        id=crawl_job.id,
        website_id=crawl_job.website_id,
        status=crawl_job.status.value,
        total_pages_found=crawl_job.total_pages_found,
        total_pages_crawled=crawl_job.total_pages_crawled,
        created_at=crawl_job.created_at,
    )


@router.get("/{website_id}/recrawl-status")
async def get_recrawl_status(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Manual re-crawl entitlement + usage for this website (for the owner).

    Lets the dashboard show the Re-crawl button with an accurate "X left" state
    and surface the upgrade CTA once the cap is hit, rather than only learning
    about the cap from a 403 after the user clicks. `limit`/`remaining` are null
    when unlimited (Agency). A user who can't manually re-crawl at all (below Pro)
    gets allowed=false with limit 0.
    """
    website = scope.website

    cap = recrawl_limit_for_tier(scope.tier)  # int | None (None = unlimited)
    used = (
        await db.execute(
            select(sa_func.count(CrawlJob.id)).where(
                CrawlJob.website_id == website.id,
                CrawlJob.trigger == "manual",
            )
        )
    ).scalar() or 0

    remaining = None if cap is None else max(cap - used, 0)
    allowed = cap is None or cap > 0
    return {
        "allowed": allowed,
        "limit": cap,
        "used": used,
        "remaining": remaining,
    }


@router.get("/{website_id}", response_model=WebsiteResponse)
async def get_website(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website()),
) -> WebsiteResponse:
    """Get website details by ID."""
    return WebsiteResponse.model_validate(scope.website)


@router.get("/{website_id}/crawl-jobs", response_model=list[CrawlJobResponse])
async def get_crawl_jobs(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website()),
    db: AsyncSession = Depends(get_db),
) -> list[CrawlJobResponse]:
    """Get all crawl jobs for a website."""
    result = await db.execute(select(CrawlJob).where(CrawlJob.website_id == website_id))
    jobs = result.scalars().all()
    return [
        CrawlJobResponse(
            id=job.id,
            website_id=job.website_id,
            status=job.status.value,
            total_pages_found=job.total_pages_found,
            total_pages_crawled=job.total_pages_crawled,
            created_at=job.created_at,
        )
        for job in jobs
    ]


@router.post("/{website_id}/classify")
async def classify_pages(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website(write=True)),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Classify all crawled pages for a website using rule-based classifier."""

    # Only fetch columns needed for classification — NOT raw_html
    result = await db.execute(
        select(Page.id, Page.url, Page.title, Page.headings)
        .where(Page.website_id == website_id)
    )
    rows = result.all()

    if not rows:
        raise HTTPException(status_code=404, detail="No pages found for this website")

    classifier = PageClassifier()
    classified_count = 0
    category_counts: dict[str, int] = {}
    BATCH_SIZE = 100

    for i in range(0, len(rows), BATCH_SIZE):
        batch = rows[i : i + BATCH_SIZE]
        for row in batch:
            category = classifier.classify(
                url=row.url,
                title=row.title,
                headings=row.headings,
            )
            await db.execute(
                update(Page)
                .where(Page.id == row.id)
                .values(page_classification=category)
            )
            classified_count += 1
            category_counts[category] = category_counts.get(category, 0) + 1

        await db.commit()
        # Yield event loop between batches so other requests aren't blocked
        await asyncio.sleep(0)

    logger.info(
        "Pages classified",
        website_id=str(website_id),
        total=classified_count,
        categories=category_counts,
    )

    return {
        "website_id": str(website_id),
        "total_classified": classified_count,
        "categories": category_counts,
    }


@router.post("/{website_id}/extract")
async def extract_content(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website(write=True)),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Extract clean content from all crawled pages, removing boilerplate (footer, nav, etc.)."""

    # Fetch pages with raw_html in batches to avoid loading 500 pages × 100KB into memory at once
    result = await db.execute(
        select(Page.id, Page.url, Page.raw_html)
        .where(Page.website_id == website_id, Page.raw_html.isnot(None))
    )
    rows = result.all()

    if not rows:
        raise HTTPException(status_code=404, detail="No pages found for this website")

    extractor = ContentExtractor()

    # Step 1: Build common block hashes from a sample (first 50 pages)
    sample_htmls = [row.raw_html for row in rows[:50] if row.raw_html]
    common_hashes = extractor.build_common_block_hashes(sample_htmls)

    # Step 2: Extract content in batches of 50, commit each batch
    extracted_count = 0
    total_words = 0
    BATCH_SIZE = 50

    for i in range(0, len(rows), BATCH_SIZE):
        batch = rows[i : i + BATCH_SIZE]
        for row in batch:
            clean_text = extractor.extract_without_common_blocks(
                row.raw_html, url=row.url, common_hashes=common_hashes
            )
            if clean_text:
                word_count = len(clean_text.split())
                await db.execute(
                    update(Page)
                    .where(Page.id == row.id)
                    .values(
                        extracted_text=clean_text,
                        word_count=word_count,
                        processing_status=PageStatus.COMPLETED.value,
                    )
                )
                extracted_count += 1
                total_words += word_count

        await db.commit()
        await asyncio.sleep(0)

    logger.info(
        "Content extracted",
        website_id=str(website_id),
        total_extracted=extracted_count,
        total_words=total_words,
    )

    return {
        "website_id": str(website_id),
        "total_pages": len(rows),
        "extracted_count": extracted_count,
        "total_words": total_words,
        "avg_words_per_page": total_words // max(extracted_count, 1),
        "common_blocks_removed": len(common_hashes),
    }


@router.get("/{website_id}/summary")
async def get_website_summary(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Get a full summary of a website: crawl status, classification breakdown, word stats."""
    website = scope.website

    # Get latest crawl job
    result = await db.execute(
        select(CrawlJob)
        .where(CrawlJob.website_id == website_id)
        .order_by(CrawlJob.created_at.desc())
        .limit(1)
    )
    crawl_job = result.scalar_one_or_none()

    # Project only needed columns — avoids selectin-loading content_chunks/entities per page
    page_rows_r = await db.execute(
        select(Page.page_classification, Page.word_count).where(Page.website_id == website_id)
    )
    page_rows = page_rows_r.all()

    # Build classification breakdown
    classification_counts: dict[str, int] = {}
    total_words = 0
    pages_with_content = 0

    for row in page_rows:
        cat = row.page_classification or "unclassified"
        classification_counts[cat] = classification_counts.get(cat, 0) + 1
        if row.word_count:
            total_words += row.word_count
            pages_with_content += 1

    return {
        "website": {
            "id": str(website.id),
            "domain": website.domain,
            "root_url": website.root_url,
        },
        "crawl_job": {
            "id": str(crawl_job.id) if crawl_job else None,
            "status": crawl_job.status.value if crawl_job else None,
            "total_pages_found": crawl_job.total_pages_found if crawl_job else 0,
            "total_pages_crawled": crawl_job.total_pages_crawled if crawl_job else 0,
        },
        "summary": {
            "total_pages": len(page_rows),
            "total_words": total_words,
            "avg_words_per_page": total_words // max(pages_with_content, 1),
            "pages_with_content": pages_with_content,
            "classifications": classification_counts,
        },
    }


@router.get("/{website_id}/intelligence")
async def get_intelligence(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Get Phase 2 intelligence: business understanding, entities, chunk stats."""

    # Business understanding
    bu_result = await db.execute(
        select(BusinessUnderstanding).where(BusinessUnderstanding.website_id == website_id)
    )
    bu = bu_result.scalar_one_or_none()

    # Entities - group by type
    entity_result = await db.execute(
        select(Entity).where(Entity.website_id == website_id).order_by(Entity.confidence.desc())
    )
    entities = entity_result.scalars().all()

    entity_groups: dict[str, list[dict]] = {}
    for e in entities:
        etype = e.entity_type
        if etype not in entity_groups:
            entity_groups[etype] = []
        entity_groups[etype].append({
            "name": e.entity_name,
            "description": e.entity_description,
            "confidence": round(e.confidence or 0, 2),
            "page_count": e.page_count if hasattr(e, "page_count") else 1,
        })

    # Sort each group by (page_count desc, confidence desc)
    for etype in entity_groups:
        entity_groups[etype].sort(
            key=lambda x: (x["page_count"], x["confidence"]), reverse=True
        )

    # Intent distribution
    from sqlalchemy import func as sa_func
    intent_result = await db.execute(
        select(Page.intent, sa_func.count(Page.id).label("cnt"))
        .where(Page.website_id == website_id, Page.intent.isnot(None))
        .group_by(Page.intent)
    )
    intent_distribution = {row.intent: row.cnt for row in intent_result.all()}

    # Funnel stage distribution
    funnel_result = await db.execute(
        select(Page.funnel_stage, sa_func.count(Page.id).label("cnt"))
        .where(Page.website_id == website_id, Page.funnel_stage.isnot(None))
        .group_by(Page.funnel_stage)
    )
    funnel_distribution = {row.funnel_stage: row.cnt for row in funnel_result.all()}

    return {
        "website_id": str(website_id),
        "analysis_ready": bu is not None,
        "business_understanding": {
            "business_model": bu.business_model if bu else None,
            "target_audience": bu.target_audience if bu else None,
            "pain_points": bu.pain_points if bu else [],
            "monetization_model": bu.monetization_model if bu else None,
            "brand_tone": bu.brand_tone if bu else None,
            "conversion_goals": bu.conversion_goals if bu else [],
            "core_offers": bu.core_offers if bu else [],
            # Phase 3 — AEO/GEO fields (spec Module 2)
            "entity_type": bu.entity_type if bu else None,
            "ai_search_query_types": bu.ai_search_query_types if bu else [],
            "citation_content_types": bu.citation_content_types if bu else [],
            "brand_entity_strength": bu.brand_entity_strength if bu else None,
            "brand_entity_strength_reason": bu.brand_entity_strength_reason if bu else None,
            "ai_protected_query_types": bu.ai_protected_query_types if bu else [],
            "competitors": bu.competitors if bu else [],
            # raw_analysis is the full LLM business-analysis blob; the UI only reads
            # these three keys (client BusinessIntel + admin), so we ship only those
            # and keep the rest of the blob out of the response.
            "raw_analysis": {
                k: (bu.raw_analysis or {}).get(k)
                for k in ("industry_vertical", "competitive_positioning", "value_propositions")
            } if bu else {},
        } if bu else None,
        "entities": entity_groups,
        "entity_count": len(entities),
        "intent_distribution": intent_distribution,
        "funnel_distribution": funnel_distribution,
    }


@router.get("/{website_id}/topics")
async def get_topics(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Get the topic hierarchy extracted for a website."""

    topics_result = await db.execute(
        select(Topic)
        .where(Topic.website_id == website_id)
        .order_by(Topic.cluster_level, Topic.page_count.desc())
    )
    topics = topics_result.scalars().all()

    parents = [t for t in topics if t.cluster_level == 0]
    children_by_parent: dict[uuid.UUID, list] = {}
    for t in topics:
        if t.parent_id:
            children_by_parent.setdefault(t.parent_id, []).append(t)

    tree = []
    for parent in sorted(parents, key=lambda t: t.page_count, reverse=True):
        subtopics = sorted(
            children_by_parent.get(parent.id, []),
            key=lambda t: t.page_count,
            reverse=True,
        )
        tree.append({
            "id": str(parent.id),
            "name": parent.name,
            "description": parent.description,
            "page_count": parent.page_count,
            "subtopics": [
                {
                    "id": str(s.id),
                    "name": s.name,
                    "description": s.description,
                    "page_count": s.page_count,
                }
                for s in subtopics
            ],
        })

    return {
        "website_id": str(website_id),
        "total_topics": len(topics),
        "topics": tree,
    }



@router.get("/{website_id}/pipeline-status")
async def get_pipeline_status(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Full pipeline progress for the onboarding loader.

    Reports the crawl plus every auto-chain stage
    (analysis → authority → gaps → links → strategy → planning) with
    per-stage status: pending | queued | in_progress | completed | skipped |
    failed | stalled. The frontend keeps the user on the loading screen until
    `all_complete` is true, so the dashboard never renders empty.
    """

    from apps.api.pipeline_status import compute_pipeline_state
    return await compute_pipeline_state(db, website_id)


@router.post("/{website_id}/resume")
async def resume_pipeline(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website(write=True)),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Idempotent pipeline recovery: re-runs any synchronous repair steps
    (classify/extract) and kicks the FIRST incomplete chain stage — but only
    if that stage is not already queued or running. Safe to call repeatedly;
    a healthy in-flight pipeline is never double-queued.
    """
    _ = scope.website   # access proven by the gate

    # Need a completed crawl to resume
    cj_result = await db.execute(
        select(CrawlJob)
        .where(CrawlJob.website_id == website_id)
        .order_by(CrawlJob.created_at.desc())
        .limit(1)
    )
    crawl_job = cj_result.scalar_one_or_none()
    if not crawl_job or crawl_job.status != CrawlStatus.COMPLETED:
        return {
            "resumed_from": "none",
            "message": "Crawl not yet complete — cannot resume.",
            "analysis_queued": False,
        }

    steps_run: list[str] = []

    # --- Step: Classify ---
    unclassified_r = await db.execute(
        select(sa_func.count(Page.id))
        .where(Page.website_id == website_id, Page.page_classification.is_(None))
    )
    if (unclassified_r.scalar() or 0) > 0:
        rows_r = await db.execute(
            select(Page.id, Page.url, Page.title, Page.headings)
            .where(Page.website_id == website_id)
        )
        rows = rows_r.all()
        classifier = PageClassifier()
        for row in rows:
            category = classifier.classify(url=row.url, title=row.title, headings=row.headings)
            await db.execute(
                update(Page).where(Page.id == row.id).values(page_classification=category)
            )
        await db.commit()
        steps_run.append("classify")

    # --- Step: Extract ---
    unextracted_r = await db.execute(
        select(sa_func.count(Page.id))
        .where(
            Page.website_id == website_id,
            Page.processing_status != PageStatus.COMPLETED.value,
            Page.raw_html.isnot(None),
        )
    )
    if (unextracted_r.scalar() or 0) > 0:
        rows_r = await db.execute(
            select(Page.id, Page.url, Page.raw_html)
            .where(Page.website_id == website_id, Page.raw_html.isnot(None))
        )
        rows = rows_r.all()
        extractor = ContentExtractor()
        sample_htmls = [r.raw_html for r in rows[:50] if r.raw_html]
        common_hashes = extractor.build_common_block_hashes(sample_htmls)
        BATCH_SIZE = 50
        for i in range(0, len(rows), BATCH_SIZE):
            for row in rows[i: i + BATCH_SIZE]:
                clean = extractor.extract_without_common_blocks(
                    row.raw_html, url=row.url, common_hashes=common_hashes
                )
                if clean:
                    await db.execute(
                        update(Page).where(Page.id == row.id).values(
                            extracted_text=clean,
                            word_count=len(clean.split()),
                            processing_status=PageStatus.COMPLETED.value,
                        )
                    )
            await db.commit()
            await asyncio.sleep(0)
        steps_run.append("extract")

    # --- Chain stages (Celery) ---
    # Find the first incomplete stage. Only (re)dispatch it when it is NOT
    # already queued or running — this is what used to double-queue analysis
    # (the old check used Page.intent, which the analyze task only writes near
    # the end, so a mid-flight analysis looked "not started" and got queued a
    # second time, spawning two parallel Phase-3 chains).
    from apps.api.pipeline_status import (
        ACTIVE_STATUSES,
        compute_pipeline_state,
        first_incomplete_stage,
    )
    from apps.worker.pipeline_state import trigger_stage

    state = await compute_pipeline_state(db, website_id)
    stage = first_incomplete_stage(state)

    analysis_queued = False
    if stage is None:
        message = "Pipeline already complete. No steps needed."
    elif stage["status"] in ACTIVE_STATUSES:
        message = f"Stage '{stage['stage']}' is already {stage['status']} — nothing queued."
    else:
        # pending / failed / stalled → (re)dispatch; the stage's own auto-chain
        # then carries the pipeline through to the content plan.
        trigger_stage(None, str(website_id), stage["stage"])
        steps_run.append(stage["stage"])
        analysis_queued = stage["stage"] == "analysis"
        message = f"Resumed from: {', '.join(steps_run)}"

    return {
        "resumed_from": steps_run[0] if steps_run else "complete",
        "steps_run": steps_run,
        "analysis_queued": analysis_queued,
        "current_stage": stage["stage"] if stage else None,
        "message": message,
    }
