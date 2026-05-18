"""
Analysis pipeline Celery task.

Auto-triggered after a crawl completes. Runs the full Phase 2 pipeline:
1. Semantic chunking of all pages
2. Embedding generation for all chunks
3. Entity extraction from key pages (via Gemini)
4. Business understanding analysis (via OpenAI GPT)
"""

import uuid

from sqlalchemy import create_engine, update
from sqlalchemy.orm import Session

from apps.worker.celery_app import celery_app
from core.config import settings
from core.database.models import (
    Page,
    PageStatus,
    ContentChunk,
    Entity,
    BusinessUnderstanding,
    Website,
    Topic,
    PageTopic,
)
from core.logging import get_logger

logger = get_logger(__name__)

# Page types most valuable for entity extraction — in priority order
ENTITY_PAGE_TYPES = {
    "homepage", "service", "solution", "about", "pricing",
    "case_study", "portfolio", "blog", "industry", "faq",
}

# Priority ordering for page sampling on large sites
ENTITY_PAGE_PRIORITY = [
    "homepage", "about", "pricing", "service", "solution",
    "industry", "faq", "portfolio", "case_study", "blog",
]

# Limits
MAX_PAGES_FOR_ENTITY_EXTRACTION = 30   # cap for large sites
MAX_ENTITIES_PER_TYPE = 15             # max unique entities per type


@celery_app.task(
    name="apps.worker.tasks.analyze.start_analysis",
    bind=True,
    max_retries=2,
)
def start_analysis(self, website_id: str) -> dict:
    """
    Run the full analysis pipeline for a website after crawl.

    Steps:
    1. Load all completed pages
    2. Chunk each page's raw HTML semantically
    3. Generate embeddings for all chunks
    4. Extract entities from key pages
    5. Build business understanding from key pages
    """
    from modules.semantic_analysis.chunker import chunk_page
    from modules.semantic_analysis.embedding_generator import EmbeddingGenerator
    from modules.semantic_analysis.entity_extractor import EntityExtractor
    from modules.business_understanding.analyzer import BusinessAnalyzer

    logger.info("Starting analysis pipeline", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)

    try:
        # 1. Load all completed pages with content
        with Session(engine) as session:
            pages = (
                session.query(Page)
                .filter(
                    Page.website_id == uuid.UUID(website_id),
                    Page.processing_status == PageStatus.COMPLETED.value,
                    Page.raw_html.isnot(None),
                )
                .all()
            )
            # Detach from session for processing
            page_data = [
                {
                    "id": str(p.id),
                    "url": p.url,
                    "title": p.title,
                    "raw_html": p.raw_html,
                    "extracted_text": p.extracted_text,
                    "page_classification": p.page_classification,
                }
                for p in pages
            ]

        logger.info("Pages loaded for analysis", count=len(page_data))
        if not page_data:
            return {"status": "skipped", "reason": "no pages with content"}

        # 2. Chunk all pages
        all_chunks = []  # list of (page_id, chunk_index, chunk_dict)
        for page in page_data:
            chunks = chunk_page(page["raw_html"], page_title=page.get("title"))
            for i, chunk in enumerate(chunks):
                all_chunks.append((page["id"], i, chunk))

        logger.info("Semantic chunking complete", total_chunks=len(all_chunks))

        # 3. Generate embeddings for all chunks
        embedding_gen = EmbeddingGenerator()
        chunk_dicts = [c[2] for c in all_chunks]
        embeddings = embedding_gen.generate_for_chunks(chunk_dicts)

        # 4. Save chunks + embeddings to DB
        with Session(engine) as session:
            # Clear existing chunks for this website's pages
            page_ids = [uuid.UUID(p["id"]) for p in page_data]
            session.query(ContentChunk).filter(
                ContentChunk.page_id.in_(page_ids)
            ).delete(synchronize_session=False)
            session.commit()

            for idx, (page_id, chunk_index, chunk) in enumerate(all_chunks):
                content = chunk["content"]
                heading = chunk.get("heading")
                embedding = embeddings[idx] if idx < len(embeddings) else None

                db_chunk = ContentChunk(
                    page_id=uuid.UUID(page_id),
                    chunk_index=chunk_index,
                    content=content,
                    heading_context=heading[:512] if heading else None,
                    token_count=len(content.split()),  # rough token count
                    embedding=embedding,
                )
                session.add(db_chunk)

            session.commit()

        logger.info("Chunks and embeddings saved", count=len(all_chunks))

        # 5. Extract entities from key pages, then deduplicate across all pages
        entity_extractor = EntityExtractor()

        # Select pages for extraction: filter by type, sort by priority, cap at limit
        def page_priority(p: dict) -> int:
            cls = p.get("page_classification", "")
            try:
                return ENTITY_PAGE_PRIORITY.index(cls)
            except ValueError:
                return 99

        candidate_pages = [
            p for p in page_data
            if p.get("page_classification", "") in ENTITY_PAGE_TYPES
        ]
        candidate_pages.sort(key=page_priority)
        pages_to_extract = candidate_pages[:MAX_PAGES_FOR_ENTITY_EXTRACTION]

        logger.info(
            "Entity extraction: page sample selected",
            total_pages=len(page_data),
            candidate_pages=len(candidate_pages),
            extracting=len(pages_to_extract),
        )

        # Collect raw entities: key = (entity_type, entity_name_lower)
        # value = {"entity_type", "entity_name", "entity_description", "confidence", "page_count"}
        entity_map: dict[tuple[str, str], dict] = {}

        for page in pages_to_extract:
            page_chunks = [c[2] for c in all_chunks if c[0] == page["id"]]
            if not page_chunks:
                continue

            raw_entities = entity_extractor.extract_from_chunks(
                page_chunks,
                page_title=page.get("title"),
                page_url=page.get("url"),
            )

            for entity in raw_entities:
                key = (entity["entity_type"], entity["entity_name"].lower().strip())
                if key in entity_map:
                    existing = entity_map[key]
                    # Keep highest confidence, accumulate page count
                    existing["confidence"] = max(existing["confidence"], entity["confidence"])
                    existing["page_count"] += 1
                    # Prefer longer description
                    if len(entity.get("entity_description") or "") > len(existing.get("entity_description") or ""):
                        existing["entity_description"] = entity["entity_description"]
                else:
                    entity_map[key] = {
                        "entity_type": entity["entity_type"],
                        "entity_name": entity["entity_name"],
                        "entity_description": entity.get("entity_description"),
                        "confidence": entity["confidence"],
                        "page_count": 1,
                    }

        # Cap per entity type: keep top MAX_ENTITIES_PER_TYPE by (page_count, confidence)
        from collections import defaultdict
        by_type: dict[str, list] = defaultdict(list)
        for entry in entity_map.values():
            by_type[entry["entity_type"]].append(entry)

        deduplicated: list[dict] = []
        for etype, items in by_type.items():
            items.sort(key=lambda x: (x["page_count"], x["confidence"]), reverse=True)
            deduplicated.extend(items[:MAX_ENTITIES_PER_TYPE])

        logger.info(
            "Entity deduplication complete",
            raw_count=len(entity_map),
            deduplicated_count=len(deduplicated),
        )

        # Clear existing entities then save deduplicated set
        with Session(engine) as session:
            session.query(Entity).filter(
                Entity.website_id == uuid.UUID(website_id)
            ).delete(synchronize_session=False)
            session.commit()

            for entity in deduplicated:
                db_entity = Entity(
                    website_id=uuid.UUID(website_id),
                    page_id=None,  # deduplicated — no single page owner
                    entity_type=entity["entity_type"],
                    entity_name=entity["entity_name"],
                    entity_description=entity.get("entity_description"),
                    confidence=entity["confidence"],
                    page_count=entity["page_count"],
                )
                session.add(db_entity)
            session.commit()

        total_entities = len(deduplicated)
        logger.info("Entities saved", count=total_entities)

        # 6. Business understanding analysis
        business_analyzer = BusinessAnalyzer()
        analysis = business_analyzer.analyze(page_data)

        if analysis:
            with Session(engine) as session:
                # Upsert: delete existing then insert
                session.query(BusinessUnderstanding).filter(
                    BusinessUnderstanding.website_id == uuid.UUID(website_id)
                ).delete(synchronize_session=False)
                session.commit()

                bu = BusinessUnderstanding(
                    website_id=uuid.UUID(website_id),
                    business_model=analysis.get("business_model"),
                    target_audience=analysis.get("target_audience"),
                    pain_points=analysis.get("pain_points"),
                    monetization_model=analysis.get("monetization_model"),
                    brand_tone=analysis.get("brand_tone"),
                    conversion_goals=analysis.get("conversion_goals"),
                    core_offers=analysis.get("core_offers"),
                    raw_analysis=analysis.get("raw_analysis"),
                )
                session.add(bu)
                session.commit()

        logger.info("Business understanding analysis complete", website_id=website_id)

        # 7. Intent classification (rule-based, fast, all pages)
        from modules.classification.intent_classifier import IntentClassifier

        intent_clf = IntentClassifier()
        intent_counts: dict[str, int] = {}

        with Session(engine) as session:
            for page in page_data:
                intent = intent_clf.classify(
                    url=page["url"],
                    page_classification=page.get("page_classification"),
                    title=page.get("title"),
                )
                session.execute(
                    update(Page)
                    .where(Page.id == uuid.UUID(page["id"]))
                    .values(intent=intent)
                )
                intent_counts[intent] = intent_counts.get(intent, 0) + 1
            session.commit()

        logger.info("Intent classification complete", counts=intent_counts)

        # 8. Funnel stage detection (TOFU / MOFU / BOFU, rule-based, all pages)
        from modules.classification.funnel_classifier import FunnelClassifier

        funnel_clf = FunnelClassifier()
        funnel_counts: dict[str, int] = {}

        with Session(engine) as session:
            for page in page_data:
                intent_val = intent_counts and None  # intent already written; re-derive from classify
                # Derive intent for this page from classification (same logic as step 7)
                from modules.classification.intent_classifier import IntentClassifier as _IC
                _ic = _IC()
                page_intent = _ic.classify(
                    url=page["url"],
                    page_classification=page.get("page_classification"),
                    title=page.get("title"),
                )
                stage = funnel_clf.classify(
                    url=page["url"],
                    page_classification=page.get("page_classification"),
                    intent=page_intent,
                )
                session.execute(
                    update(Page)
                    .where(Page.id == uuid.UUID(page["id"]))
                    .values(funnel_stage=stage)
                )
                funnel_counts[stage] = funnel_counts.get(stage, 0) + 1
            session.commit()

        logger.info("Funnel stage detection complete", counts=funnel_counts)

        # 9. Topic extraction + page assignment (1 Gemini call for site, keyword match per page)
        from modules.semantic_analysis.topic_extractor import TopicExtractor

        with Session(engine) as session:
            website_obj = session.query(Website).filter(
                Website.id == uuid.UUID(website_id)
            ).first()
            website_domain = website_obj.domain if website_obj else website_id

        topic_extractor = TopicExtractor()
        site_topics = topic_extractor.extract_site_topics(page_data, website_domain)
        page_topic_assignments = topic_extractor.assign_topics_to_pages(page_data, site_topics)

        with Session(engine) as session:
            # Clear existing topics for this website
            session.query(Topic).filter(
                Topic.website_id == uuid.UUID(website_id)
            ).delete(synchronize_session=False)
            session.commit()

            topic_name_to_id: dict[str, uuid.UUID] = {}

            # Insert parent topics first, then subtopics
            for t in site_topics:
                parent = Topic(
                    website_id=uuid.UUID(website_id),
                    name=t["name"],
                    description=t.get("description"),
                    cluster_level=0,
                    page_count=0,
                )
                session.add(parent)
                session.flush()
                topic_name_to_id[t["name"]] = parent.id

                for sub in t.get("subtopics", []):
                    child = Topic(
                        website_id=uuid.UUID(website_id),
                        name=sub["name"],
                        description=sub.get("description"),
                        parent_id=parent.id,
                        cluster_level=1,
                        page_count=0,
                    )
                    session.add(child)
                    session.flush()
                    topic_name_to_id[sub["name"]] = child.id

            session.commit()

            # Assign pages to topics
            page_ids_list = [uuid.UUID(p["id"]) for p in page_data]
            session.query(PageTopic).filter(
                PageTopic.page_id.in_(page_ids_list)
            ).delete(synchronize_session=False)
            session.commit()

            topic_page_counts: dict[uuid.UUID, int] = {}
            for page in page_data:
                for topic_name in page_topic_assignments.get(page["id"], []):
                    tid = topic_name_to_id.get(topic_name)
                    if tid:
                        session.add(PageTopic(
                            page_id=uuid.UUID(page["id"]),
                            topic_id=tid,
                            relevance=1.0,
                        ))
                        topic_page_counts[tid] = topic_page_counts.get(tid, 0) + 1

            session.commit()

            # Update page_count on each topic
            for tid, count in topic_page_counts.items():
                session.execute(
                    update(Topic).where(Topic.id == tid).values(page_count=count)
                )
            session.commit()

        logger.info("Topics saved", topic_count=len(site_topics))

        result = {
            "status": "completed",
            "website_id": website_id,
            "pages_analyzed": len(page_data),
            "chunks_created": len(all_chunks),
            "entities_extracted": total_entities,
            "business_understanding": bool(analysis),
            "intent_counts": intent_counts,
            "funnel_counts": funnel_counts,
            "topics_created": len(site_topics),
        }
        logger.info("Analysis pipeline complete", **result)

        # Auto-trigger Phase 3 authority scoring
        from apps.worker.tasks.authority import compute_authority_scores
        compute_authority_scores.apply_async(args=[website_id], queue="authority")
        logger.info("Phase 3 authority scoring triggered", website_id=website_id)

        return result

    except Exception as exc:
        logger.error(
            "Analysis pipeline failed",
            website_id=website_id,
            error=str(exc),
        )
        raise self.retry(exc=exc, countdown=120)
    finally:
        engine.dispose()
