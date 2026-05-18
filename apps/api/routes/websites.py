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
from fastapi import Query
from sqlalchemy import func as sa_func, text

from core.config import settings
from core.database import get_db
from core.database.models import CrawlJob, CrawlStatus, Page, PageStatus, Website, BusinessUnderstanding, Entity, Topic, PageTopic
from core.logging import get_logger
from modules.classification.classifier import PageClassifier
from modules.extraction.content_extractor import ContentExtractor
from infrastructure.storage.vector_store import embed_query, embedding_to_pg

logger = get_logger(__name__)

router = APIRouter()


@router.post("/submit", response_model=WebsiteSubmitResponse, status_code=201)
async def submit_website(
    request: WebsiteSubmitRequest,
    db: AsyncSession = Depends(get_db),
) -> WebsiteSubmitResponse:
    """Submit a website URL for crawling and analysis."""
    url_str = str(request.url)
    parsed = urlparse(url_str)
    domain = parsed.netloc
    root_url = f"{parsed.scheme}://{parsed.netloc}"

    # Check if website already exists
    result = await db.execute(select(Website).where(Website.domain == domain))
    website = result.scalar_one_or_none()

    if website is None:
        website = Website(domain=domain, root_url=root_url)
        db.add(website)
        await db.flush()
        logger.info("Created new website", domain=domain, website_id=str(website.id))
    else:
        logger.info("Website already exists", domain=domain, website_id=str(website.id))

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

    # Create a new crawl job
    crawl_job = CrawlJob(website_id=website.id, status=CrawlStatus.PENDING)
    db.add(crawl_job)
    await db.flush()

    # Dispatch Celery task
    from apps.worker.tasks.crawl import start_crawl_job

    start_crawl_job.delay(str(crawl_job.id), str(website.id), root_url)

    logger.info("Crawl job created", crawl_job_id=str(crawl_job.id))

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


@router.get("/{website_id}", response_model=WebsiteResponse)
async def get_website(
    website_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> WebsiteResponse:
    """Get website details by ID."""
    result = await db.execute(select(Website).where(Website.id == website_id))
    website = result.scalar_one_or_none()
    if website is None:
        raise HTTPException(status_code=404, detail="Website not found")
    return WebsiteResponse.model_validate(website)


@router.get("/{website_id}/crawl-jobs", response_model=list[CrawlJobResponse])
async def get_crawl_jobs(
    website_id: uuid.UUID,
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
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Classify all crawled pages for a website using rule-based classifier."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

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
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Extract clean content from all crawled pages, removing boilerplate (footer, nav, etc.)."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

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
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Get a full summary of a website: crawl status, classification breakdown, word stats."""
    # Project only needed scalar columns — avoids selectin-loading pages/entities/topics
    website_r = await db.execute(
        select(Website.id, Website.domain, Website.root_url).where(Website.id == website_id)
    )
    website = website_r.one_or_none()
    if website is None:
        raise HTTPException(status_code=404, detail="Website not found")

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
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Get Phase 2 intelligence: business understanding, entities, chunk stats."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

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

    # Chunk stats
    from core.database.models import ContentChunk
    chunk_result = await db.execute(
        select(
            sa_func.count(ContentChunk.id).label("total_chunks"),
            sa_func.sum(ContentChunk.token_count).label("total_tokens"),
            sa_func.count(ContentChunk.embedding).label("chunks_with_embeddings"),
        ).where(ContentChunk.page_id.in_(
            select(Page.id).where(Page.website_id == website_id)
        ))
    )
    chunk_stats = chunk_result.one()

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
            "raw_analysis": bu.raw_analysis if bu else {},
        } if bu else None,
        "entities": entity_groups,
        "entity_count": len(entities),
        "chunks": {
            "total": chunk_stats.total_chunks or 0,
            "with_embeddings": chunk_stats.chunks_with_embeddings or 0,
            "total_tokens": chunk_stats.total_tokens or 0,
        },
        "intent_distribution": intent_distribution,
        "funnel_distribution": funnel_distribution,
    }


@router.get("/{website_id}/topics")
async def get_topics(
    website_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Get the topic hierarchy extracted for a website."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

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


@router.get("/{website_id}/search")
async def search_content(
    website_id: uuid.UUID,
    q: str = Query(..., min_length=2, max_length=500, description="Search query"),
    limit: int = Query(default=5, ge=1, le=20),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Semantic vector search over page chunks for a website."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    embedding = await embed_query(q)
    embedding_str = embedding_to_pg(embedding)

    # Embed the vector directly in SQL (it's our own computed floats — no injection risk).
    # asyncpg does not support ::type casts adjacent to :named params.
    rows = (await db.execute(
        text(f"""
            SELECT
                cc.content,
                cc.heading_context,
                p.url,
                p.title,
                p.page_classification,
                p.intent,
                p.funnel_stage,
                1 - (cc.embedding <=> '{embedding_str}'::vector) AS similarity
            FROM content_chunks cc
            JOIN pages p ON p.id = cc.page_id
            WHERE p.website_id = :wid
              AND cc.embedding IS NOT NULL
            ORDER BY cc.embedding <=> '{embedding_str}'::vector
            LIMIT :lim
        """),
        {"wid": str(website_id), "lim": limit},
    )).fetchall()

    return {
        "query": q,
        "results": [
            {
                "content": row.content,
                "heading": row.heading_context,
                "url": row.url,
                "title": row.title,
                "classification": row.page_classification,
                "intent": row.intent,
                "funnel_stage": row.funnel_stage,
                "similarity": round(float(row.similarity), 3),
            }
            for row in rows
        ],
    }


@router.get("/{website_id}/pipeline-status")
async def get_pipeline_status(
    website_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return the completion status of each pipeline step for resume logic."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    # Latest crawl job
    cj_result = await db.execute(
        select(CrawlJob)
        .where(CrawlJob.website_id == website_id)
        .order_by(CrawlJob.created_at.desc())
        .limit(1)
    )
    crawl_job = cj_result.scalar_one_or_none()

    crawl_done = crawl_job is not None and crawl_job.status == CrawlStatus.COMPLETED

    # Page counts
    total_pages_r = await db.execute(
        select(sa_func.count(Page.id)).where(Page.website_id == website_id)
    )
    total_pages = total_pages_r.scalar() or 0

    classified_r = await db.execute(
        select(sa_func.count(Page.id))
        .where(Page.website_id == website_id, Page.page_classification.isnot(None))
    )
    classified = classified_r.scalar() or 0

    extracted_r = await db.execute(
        select(sa_func.count(Page.id))
        .where(Page.website_id == website_id, Page.processing_status == PageStatus.COMPLETED.value)
    )
    extracted = extracted_r.scalar() or 0

    from core.database.models import ContentChunk
    chunks_r = await db.execute(
        select(sa_func.count(ContentChunk.id)).where(
            ContentChunk.page_id.in_(
                select(Page.id).where(Page.website_id == website_id)
            )
        )
    )
    chunks = chunks_r.scalar() or 0

    bu_r = await db.execute(
        select(sa_func.count(BusinessUnderstanding.id))
        .where(BusinessUnderstanding.website_id == website_id)
    )
    analysis_done = (bu_r.scalar() or 0) > 0

    intent_r = await db.execute(
        select(sa_func.count(Page.id))
        .where(Page.website_id == website_id, Page.intent.isnot(None))
    )
    intent_done = (intent_r.scalar() or 0) > 0

    return {
        "website_id": str(website_id),
        "crawl_job_id": str(crawl_job.id) if crawl_job else None,
        "crawl_job_status": crawl_job.status.value if crawl_job else None,
        "steps": {
            "crawl": crawl_done,
            "classify": classified > 0 and classified >= total_pages,
            "extract": extracted > 0 and extracted >= total_pages,
            "analyze": analysis_done,
            "intent": intent_done,
        },
        "counts": {
            "total_pages": total_pages,
            "classified": classified,
            "extracted": extracted,
            "chunks": chunks,
        },
    }


@router.post("/{website_id}/resume")
async def resume_pipeline(
    website_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Resume the pipeline from the first incomplete step after crawl."""
    result = await db.execute(select(Website).where(Website.id == website_id))
    website = result.scalar_one_or_none()
    if website is None:
        raise HTTPException(status_code=404, detail="Website not found")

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

    # --- Step: Analyze (Celery) ---
    from core.database.models import ContentChunk
    chunks_r = await db.execute(
        select(sa_func.count(ContentChunk.id)).where(
            ContentChunk.page_id.in_(
                select(Page.id).where(Page.website_id == website_id)
            )
        )
    )
    chunks_exist = (chunks_r.scalar() or 0) > 0

    intent_r = await db.execute(
        select(sa_func.count(Page.id))
        .where(Page.website_id == website_id, Page.intent.isnot(None))
    )
    intent_done = (intent_r.scalar() or 0) > 0

    analysis_queued = False
    if not chunks_exist or not intent_done:
        from apps.worker.tasks.analyze import start_analysis
        start_analysis.delay(str(website_id))
        analysis_queued = True
        steps_run.append("analyze")

    return {
        "resumed_from": steps_run[0] if steps_run else "complete",
        "steps_run": steps_run,
        "analysis_queued": analysis_queued,
        "message": (
            f"Resumed from: {', '.join(steps_run)}" if steps_run
            else "Pipeline already complete. No steps needed."
        ),
    }
