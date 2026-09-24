"""
Analysis pipeline Celery task.

Auto-triggered after a crawl completes. Runs the full Phase 2 pipeline:
1. Semantic chunking of all pages
2. Entity extraction from key pages (via Gemini)
3. Business understanding analysis (via OpenAI GPT)
4. Intent + funnel classification
5. Topic extraction
"""

import uuid

from sqlalchemy import create_engine, update
from sqlalchemy.orm import Session

from apps.worker.celery_app import celery_app
from core.config import settings
from core.database.models import (
    Page,
    PageStatus,
    Entity,
    BusinessUnderstanding,
    Website,
    Topic,
    PageTopic,
    EntityOptimizationPlan,
    User,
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
    from modules.semantic_analysis.entity_extractor import EntityExtractor
    from modules.business_understanding.analyzer import BusinessAnalyzer
    from apps.worker.pipeline_state import (
        acquire_stage_lock, release_stage_lock, mark_stage, chain_stage,
    )

    # Dedupe guard — if another analysis run for this website is already
    # executing (e.g. crawl auto-trigger raced a /resume call), exit without
    # doing anything. The running instance owns the chain.
    lock_token = acquire_stage_lock(website_id, "analysis")
    if lock_token is None:
        logger.info("Analysis already running — skipping duplicate", website_id=website_id)
        return {"status": "skipped_duplicate", "website_id": website_id}

    logger.info("Starting analysis pipeline", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    mark_stage(engine, website_id, "analysis", "in_progress")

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
            mark_stage(engine, website_id, "analysis", "failed",
                       error="No crawled pages with content — crawl may have failed")
            return {"status": "skipped", "reason": "no pages with content"}

        # --- Tier gate: FREE accounts get a LITE analysis ---------------------
        # Free runs only rule-based scoring + the one BusinessAnalyzer call (for
        # the business-model headline + brand-entity judgment). Everything else
        # here is LLM-heavy and is the PAID in-depth analysis — entity extraction,
        # entity-optimization, topic clustering, embeddings, and readiness Phase 2
        # (zero-click, E-E-A-T plan, citability fixes). It all runs when the user
        # upgrades (billing re-triggers a full analysis). This keeps free ≈ $0.
        # Tier from the website's ORGANIZATION. This used to join through
        # `websites.user_id` to a User row, which reads "free" for every agency
        # (an agency's plan is never mirrored onto member users) — so an
        # agency's client sites were analysed in LITE mode: no entities, no
        # topics, no embeddings, and therefore empty Topical Authority and Gap
        # Analysis, for work the agency had already paid for.
        from apps.worker.pipeline_state import website_tier
        with Session(engine) as session:
            is_free = website_tier(session, website_id) == "free"
        logger.info("Analysis tier resolved", website_id=website_id,
                    is_free=is_free, mode="lite" if is_free else "full")

        # 2. Chunk all pages
        all_chunks = []  # list of (page_id, chunk_index, chunk_dict)
        for page in page_data:
            chunks = chunk_page(page["raw_html"], page_title=page.get("title"))
            for i, chunk in enumerate(chunks):
                all_chunks.append((page["id"], i, chunk))

        logger.info("Semantic chunking complete", total_chunks=len(all_chunks))

        # 3. Extract entities from key pages, then deduplicate across all pages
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
        # Free tier: no entity extraction (LLM). Empty sample → the per-page
        # extract_from_chunks loop below makes zero LLM calls.
        pages_to_extract = [] if is_free else candidate_pages[:MAX_PAGES_FOR_ENTITY_EXTRACTION]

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
                    # Phase 3 — AEO/GEO fields
                    entity_type=analysis.get("entity_type"),
                    ai_search_query_types=analysis.get("ai_search_query_types"),
                    citation_content_types=analysis.get("citation_content_types"),
                    brand_entity_strength=analysis.get("brand_entity_strength"),
                    brand_entity_strength_reason=analysis.get("brand_entity_strength_reason"),
                    ai_protected_query_types=analysis.get("ai_protected_query_types"),
                    competitors=analysis.get("competitors"),
                )
                session.add(bu)
                session.commit()

        logger.info("Business understanding analysis complete", website_id=website_id)

        # 6.5 Entity Optimization Plan (spec Module 3) — Phase 3 AEO/GEO.
        # Runs entity gap analysis (LLM), brand entity plan (LLM), and homepage
        # Organization JSON-LD (rule-based). Best-effort; non-fatal on failure.
        try:
            if not is_free:  # entity optimization is LLM + needs entities — paid only
                _run_entity_optimization(engine, website_id)
        except Exception as exc:
            logger.warning(
                "Entity optimization step failed (non-fatal)",
                website_id=website_id,
                error=str(exc),
            )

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
        # Free tier: skip topic extraction/clustering (LLM call + embedding batch).
        # Empty topics → the canonicalisation + embedding steps below are no-ops.
        site_topics = [] if is_free else topic_extractor.extract_site_topics(page_data, website_domain)
        page_topic_assignments = {} if is_free else topic_extractor.assign_topics_to_pages(page_data, site_topics)

        with Session(engine) as session:
            # Clear existing topics for this website
            session.query(Topic).filter(
                Topic.website_id == uuid.UUID(website_id)
            ).delete(synchronize_session=False)
            session.commit()

            topic_name_to_id: dict[str, uuid.UUID] = {}

            # Topic creation goes through the Canonicaliser (Component 2) then the
            # Topic Registry (Component 1):
            #   1. Canonicalise every raw topic name -> {canonical, intent}. The
            #      topic extractor is the STRUCTURAL view, so on this first pass
            #      the registry is empty and canonicalisation falls to one batched
            #      LLM call that assigns each topic an intent tag (previously null).
            #   2. Embed the CANONICAL identity texts (one batch) so the registry
            #      dedups canonical-vs-canonical.
            #   3. Upsert with signal="structural", carrying canonical_name + intent.
            #
            # Cost mandate: one canonicalisation LLM call for all topics, one
            # embedding batch for all canonical forms.
            #
            # Phase 1 note: we keep the clear-and-rebuild semantics above — a full
            # re-analysis legitimately rebuilds the structural topic view. Signal
            # accumulation across collectors happens within a pipeline run
            # (analyze -> gaps). Cross-run persistence of collector/feedback data
            # is a later-phase concern.
            from modules.registry import TopicRegistry, TopicCanonicaliser
            from infrastructure.llm.openai_client import OpenAIClient

            flat_names: list[str] = []
            for t in site_topics:
                flat_names.append(t["name"])
                for sub in t.get("subtopics", []):
                    flat_names.append(sub["name"])

            llm_client = OpenAIClient()
            wid = uuid.UUID(website_id)

            # Stage: canonicalise (registry empty here -> one batched LLM call).
            canon_map = {}
            embed_map: dict[str, list[float]] = {}
            if flat_names:
                canonicaliser = TopicCanonicaliser(session, wid, llm_client)
                canon_results = canonicaliser.canonicalise_batch(flat_names)
                canon_map = {n: r for n, r in zip(flat_names, canon_results)}

                # Embed canonical forms (with their entity context) for dedup/storage.
                canon_vectors = llm_client.embed(
                    [TopicRegistry.identity_text(canon_map[n].canonical) for n in flat_names]
                )
                embed_map = {n: v for n, v in zip(flat_names, canon_vectors)}

            registry = TopicRegistry(session, wid, llm_client)

            def _upsert(name: str, *, parent_id=None, cluster_level=0, description=None):
                c = canon_map.get(name)
                return registry.upsert(
                    name,
                    signal="structural",
                    description=description,
                    parent_id=parent_id,
                    cluster_level=cluster_level,
                    embedding=embed_map.get(name),
                    canonical_name=(c.canonical if c else None),
                    intent=(c.intent if c else None),
                )

            for t in site_topics:
                parent_dec = _upsert(
                    t["name"], cluster_level=0, description=t.get("description")
                )
                topic_name_to_id[t["name"]] = parent_dec.topic.id

                for sub in t.get("subtopics", []):
                    sub_dec = _upsert(
                        sub["name"],
                        parent_id=parent_dec.topic.id,
                        cluster_level=1,
                        description=sub.get("description"),
                    )
                    topic_name_to_id[sub["name"]] = sub_dec.topic.id

            session.commit()

            # Assign pages to topics
            page_ids_list = [uuid.UUID(p["id"]) for p in page_data]
            session.query(PageTopic).filter(
                PageTopic.page_id.in_(page_ids_list)
            ).delete(synchronize_session=False)
            session.commit()

            topic_page_counts: dict[uuid.UUID, int] = {}
            for page in page_data:
                page_uuid = uuid.UUID(page["id"])
                # The registry dedups topics, so several matched topic NAMES can
                # resolve to the SAME topic id. Dedupe (page_id, topic_id) per page
                # to avoid violating the uq_page_topic unique constraint.
                seen_tids: set[uuid.UUID] = set()
                for topic_name in page_topic_assignments.get(page["id"], []):
                    tid = topic_name_to_id.get(topic_name)
                    if tid and tid not in seen_tids:
                        seen_tids.add(tid)
                        session.add(PageTopic(
                            page_id=page_uuid,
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

        # 10. AI Readiness pass (rule-based, zero API cost) — spec Modules 1, 5, 10, 12.
        #     Schema detection, content-structure metrics, per-page citability score,
        #     site-wide E-E-A-T score, and a before/after progress snapshot.
        from modules.ai_readiness.readiness_engine import AIReadinessEngine

        ai_readiness_result: dict = {}
        try:
            with Session(engine) as session:
                ai_readiness_result = AIReadinessEngine().run(
                    session=session, website_id=uuid.UUID(website_id),
                    # Free tier: Phase 1 only (rule-based citability + E-E-A-T +
                    # schema). Phase 2 (zero-click, E-E-A-T plan, citability fixes)
                    # is LLM and runs only on the paid in-depth analysis.
                    enable_phase2=not is_free,
                )
            logger.info(
                "AI readiness pass complete",
                website_id=website_id,
                **{k: v for k, v in ai_readiness_result.items() if k != "metrics"},
            )
        except Exception as exc:
            # Non-fatal: rule-based readiness shouldn't block the rest of the pipeline.
            logger.error("AI readiness pass failed", website_id=website_id, error=str(exc))

        # Page-identity embeddings (Validation Gate Rule 3 dependency). Runs after
        # AI readiness so title/first-paragraph/headings are populated. One batched
        # call; non-fatal. Without this, Rule 3 can't check existing-page coverage.
        if not is_free:  # embeddings power gap analysis (paid) — skip for free
            try:
                from modules.registry.page_embedder import embed_pages
                with Session(engine) as session:
                    embedded = embed_pages(session, uuid.UUID(website_id), only_missing=False)
                logger.info("Page embeddings computed", website_id=website_id, embedded=embedded)
            except Exception as exc:
                logger.error("Page embedding failed (non-fatal)", website_id=website_id, error=str(exc))

        result = {
            "status": "completed",
            "website_id": website_id,
            "pages_analyzed": len(page_data),
            "entities_extracted": total_entities,
            "business_understanding": bool(analysis),
            "intent_counts": intent_counts,
            "funnel_counts": funnel_counts,
            "topics_created": len(site_topics),
            "ai_readiness": {
                k: v for k, v in ai_readiness_result.items() if k != "metrics"
            },
        }
        logger.info("Analysis pipeline complete", **result)

        # Mark done, then chain to Phase 3 authority scoring — but only if the
        # account's tier reaches it. Free accounts stop here (the teaser audit);
        # chain_stage marks the remaining stages skipped.
        mark_stage(engine, website_id, "analysis", "completed")
        chain_stage(engine, website_id, "authority")

        return result

    except Exception as exc:
        logger.error(
            "Analysis pipeline failed",
            website_id=website_id,
            error=str(exc),
        )
        # "failed" is terminal (frontend shows the error screen); while Celery
        # retries remain, report "queued" so the loader keeps waiting.
        final = self.request.retries >= self.max_retries
        mark_stage(engine, website_id, "analysis",
                   "failed" if final else "queued", error=str(exc))
        raise self.retry(exc=exc, countdown=120)
    finally:
        release_stage_lock(website_id, "analysis", lock_token)
        engine.dispose()


# ---------------------------------------------------------------------------
# Entity Optimization (spec Module 3) — Phase 3 helper
# ---------------------------------------------------------------------------

def _run_entity_optimization(engine, website_id: str) -> None:
    """
    Build the Entity Optimization Plan for a website:
      - Entity gap analysis (LLM, gpt-4.1-mini)
      - Brand entity strengthening plan (LLM, gpt-4.1-mini)
      - Homepage Organization JSON-LD (rule-based, zero cost)

    Persists one row to entity_optimization_plans (upsert).
    """
    from modules.entity_optimization import (
        EntityGapAnalyzer,
        BrandEntityPlanner,
        build_homepage_org_schema,
    )

    wid = uuid.UUID(website_id)

    with Session(engine) as session:
        bu = session.query(BusinessUnderstanding).filter(
            BusinessUnderstanding.website_id == wid
        ).one_or_none()
        website = session.query(Website).filter(Website.id == wid).one_or_none()
        homepage = (
            session.query(Page)
            .filter(Page.website_id == wid, Page.page_classification == "homepage")
            .order_by(Page.depth.asc(), Page.created_at.asc())
            .first()
        )
        # Fallback — use root_url page if no classified homepage
        if homepage is None and website is not None:
            homepage = (
                session.query(Page)
                .filter(Page.website_id == wid)
                .order_by(Page.depth.asc(), Page.created_at.asc())
                .first()
            )

        existing_entities = [
            {"entity_name": e.entity_name, "entity_type": e.entity_type}
            for e in session.query(Entity).filter(Entity.website_id == wid).all()
        ]

        # Aggregate signals — same approach as eeat_signals
        all_pages = session.query(Page).filter(Page.website_id == wid).all()
        from modules.ai_readiness.eeat_signals import extract_page_eeat_signals

        page_signals = [
            extract_page_eeat_signals(
                classification=p.page_classification,
                url=p.url,
                title=p.title,
                extracted_text=p.extracted_text,
                has_author_byline=bool(p.has_author_byline),
                raw_html=p.raw_html,
            )
            for p in all_pages
        ]
        has_about = any(s.get("is_about_page") for s in page_signals)
        about_word_count = max(
            (s.get("word_count", 0) for s in page_signals if s.get("is_about_page")),
            default=0,
        )
        has_team = any(s.get("is_team_page") for s in page_signals)
        has_contact = any(s.get("is_contact_page") for s in page_signals)
        contact_page_url = next(
            (p.url for p, s in zip(all_pages, page_signals) if s.get("is_contact_page")),
            None,
        )
        has_org_schema_on_homepage = bool(homepage and homepage.has_organization_schema)

    if bu is None or homepage is None:
        logger.info(
            "Entity optimization skipped — missing business_understanding or homepage",
            website_id=website_id,
        )
        return

    raw = bu.raw_analysis or {}
    industry_vertical = raw.get("industry_vertical") if isinstance(raw, dict) else None
    brand_name = (
        (raw.get("brand_name") if isinstance(raw, dict) else None)
        or (homepage.title or "").split("|")[0].split("-")[0].strip()
        or website.domain if website else "Site"
    )
    description = (
        homepage.meta_description
        or homepage.first_paragraph_text
        or bu.target_audience
        or ""
    )

    # 1) Entity gap analysis (LLM)
    gap_analyzer = EntityGapAnalyzer()
    entity_gaps = gap_analyzer.analyze(
        business_model=bu.business_model,
        industry_vertical=industry_vertical,
        entity_type=bu.entity_type,
        core_offers=bu.core_offers or [],
        existing_entities=existing_entities,
    )

    # 2) Brand entity plan (LLM)
    brand_planner = BrandEntityPlanner()
    brand_plan = brand_planner.plan(
        brand_entity_strength=bu.brand_entity_strength,
        brand_entity_strength_reason=bu.brand_entity_strength_reason,
        entity_type=bu.entity_type,
        business_model=bu.business_model,
        industry_vertical=industry_vertical,
        has_about_page=has_about,
        about_page_word_count=about_word_count,
        has_team_page=has_team,
        has_contact_page=has_contact,
        has_organization_schema_on_homepage=has_org_schema_on_homepage,
    )

    # 3) Homepage Organization JSON-LD (rule-based, zero cost)
    homepage_schema = build_homepage_org_schema(
        entity_type=bu.entity_type,
        brand_name=brand_name,
        homepage_url=homepage.url,
        description=description,
        contact_page_url=contact_page_url,
    )

    # Persist (upsert)
    with Session(engine) as session:
        session.query(EntityOptimizationPlan).filter(
            EntityOptimizationPlan.website_id == wid
        ).delete(synchronize_session=False)
        session.commit()
        session.add(EntityOptimizationPlan(
            website_id=wid,
            entity_gaps=entity_gaps,
            brand_plan=brand_plan,
            homepage_org_schema=homepage_schema,
        ))
        session.commit()

    logger.info(
        "Entity optimization plan saved",
        website_id=website_id,
        missing_entities=len(entity_gaps.get("missing_entities", [])),
        weak_entities=len(entity_gaps.get("weakly_defined_entities", [])),
        brand_recommendations=len(brand_plan.get("recommendations", [])),
        homepage_schema_type=homepage_schema.get("schema_type"),
    )
