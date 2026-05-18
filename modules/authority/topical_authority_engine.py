"""
Topical Authority Engine — Phase 3 Sprint 1.

For each parent topic on a website this engine computes:
  - coverage_score  : breadth — how many expected subtopics are actually covered
  - depth_score     : quality — average word count + funnel stage balance
  - overall_score   : weighted blend (60 % coverage, 40 % depth)
  - missing_subtopics: gap list produced by one GPT-4o-mini call per topic cluster
  - weak_pages      : pages in the cluster with < 500 words

One LLM call per parent topic cluster.  All embedding data already exists in
content_chunks — we never re-embed here.
"""

import uuid
from dataclasses import dataclass, field

import networkx as nx
from sqlalchemy.orm import Session

from infrastructure.llm.openai_client import OpenAIClient
from core.logging import get_logger

logger = get_logger(__name__)

# Minimum word count for a page to be considered "deep" content
WEAK_PAGE_WORD_THRESHOLD = 500

# Score weights
COVERAGE_WEIGHT = 0.6
DEPTH_WEIGHT = 0.4

# Word count target for a "full-depth" page (used to normalise depth score)
DEPTH_WORDS_TARGET = 1_000


AUTHORITY_SYSTEM = """You are an expert SEO content strategist.
Given a topic cluster and its existing content, identify what SEARCH QUERIES an authoritative website should have dedicated pages for to rank well in this niche.

CRITICAL: Think from the SEARCHER's perspective, not the website's perspective.
Subtopics must be real search queries users type — not product features, not internal terms.

BAD (do NOT suggest these):
  "User-Friendly Interface", "Multi-Device Syncing", "App Value Proposition", "Customer Support Options"

GOOD (suggest these kinds):
  "Best Cricket Scoring App", "Cricket Tournament Bracket Generator", "Free Cricket Scorecard App", "How to Track Cricket Stats"

Respond with JSON only — no markdown, no extra keys:
{
  "expected_subtopics": ["search query A", "search query B", ...],
  "missing_subtopics":  ["search query C", "search query D", ...],
  "assessment": "1–3 sentence summary of the SEO opportunity gaps"
}

Rules:
- expected_subtopics: 5–12 search queries a top-ranking site in this niche would have pages for
- missing_subtopics: expected subtopics NOT covered by the found_subtopics list
- Every name must sound like a real Google search query in this niche
- Consider the business context and the specific industry/audience"""


@dataclass
class TopicClusterData:
    topic_id: uuid.UUID
    topic_name: str
    topic_description: str | None
    found_subtopics: list[str]          # subtopic names that have ≥1 page
    pages: list[dict]                    # {id, url, title, word_count, funnel_stage, intent}
    weak_page_urls: list[str] = field(default_factory=list)


class TopicalAuthorityEngine:
    """Compute topical authority scores for every parent topic on a website."""

    def __init__(self):
        self.llm = OpenAIClient()

    # ------------------------------------------------------------------
    # Public entry point
    # ------------------------------------------------------------------

    def compute(
        self,
        session: Session,
        website_id: uuid.UUID,
        business_context: str,
    ) -> list[dict]:
        """
        Compute authority scores for all parent topics of a website.

        Args:
            session: Synchronous SQLAlchemy session (Celery-compatible).
            website_id: Target website UUID.
            business_context: Short string describing the business
                (built from BusinessUnderstanding — used in LLM prompt).

        Returns:
            List of dicts ready to insert as TopicalAuthorityScore rows.
        """
        from core.database.models import Topic, PageTopic, Page

        # 1. Load topic graph
        parent_topics = (
            session.query(Topic)
            .filter(Topic.website_id == website_id, Topic.parent_id.is_(None))
            .all()
        )

        if not parent_topics:
            logger.warning("No topics found for website", website_id=str(website_id))
            return []

        # Build NetworkX DiGraph: parent → subtopic edges
        graph = nx.DiGraph()
        topic_map: dict[uuid.UUID, Topic] = {}

        for pt in parent_topics:
            graph.add_node(pt.id, name=pt.name, level=0)
            topic_map[pt.id] = pt
            for sub in pt.subtopics:
                graph.add_node(sub.id, name=sub.name, level=1)
                graph.add_edge(pt.id, sub.id)
                topic_map[sub.id] = sub

        logger.info(
            "Topic graph built",
            parent_topics=len(parent_topics),
            total_nodes=graph.number_of_nodes(),
            website_id=str(website_id),
        )

        # 2. Load page assignments for every topic node — select only scalar columns
        # to avoid selectin-loading content_chunks/entities embeddings (OOM risk)
        all_topic_ids = list(topic_map.keys())
        rows = (
            session.query(
                PageTopic.topic_id,
                Page.id,
                Page.url,
                Page.title,
                Page.word_count,
                Page.funnel_stage,
                Page.intent,
            )
            .join(Page, PageTopic.page_id == Page.id)
            .filter(PageTopic.topic_id.in_(all_topic_ids))
            .all()
        )

        # topic_id → list of page dicts
        topic_pages: dict[uuid.UUID, list[dict]] = {tid: [] for tid in all_topic_ids}
        for topic_id, page_id, url, title, word_count, funnel_stage, intent in rows:
            topic_pages[topic_id].append(
                {
                    "id": str(page_id),
                    "url": url,
                    "title": title or "",
                    "word_count": word_count or 0,
                    "funnel_stage": funnel_stage or "TOFU",
                    "intent": intent or "informational",
                }
            )

        # 3. Score each parent topic cluster
        results: list[dict] = []

        for parent in parent_topics:
            cluster = self._build_cluster(parent, graph, topic_map, topic_pages)
            score_row = self._score_cluster(cluster, business_context)
            results.append(score_row)
            logger.info(
                "Topic scored",
                topic=parent.name,
                coverage=score_row["coverage_score"],
                depth=score_row["depth_score"],
                overall=score_row["overall_score"],
                missing=len(score_row["missing_subtopics"] or []),
            )

        return results

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _build_cluster(
        self,
        parent: object,  # Topic ORM object
        graph: nx.DiGraph,
        topic_map: dict,
        topic_pages: dict,
    ) -> TopicClusterData:
        """Aggregate all pages for a parent topic and its subtopics."""
        # Subtopics that have ≥1 page
        found_subtopics: list[str] = []
        for sub_id in graph.successors(parent.id):
            if topic_pages.get(sub_id):
                found_subtopics.append(topic_map[sub_id].name)

        # Collect all pages: parent-level + every subtopic
        all_pages: list[dict] = []
        seen_page_ids: set[str] = set()

        for pid in [parent.id] + list(graph.successors(parent.id)):
            for p in topic_pages.get(pid, []):
                if p["id"] not in seen_page_ids:
                    all_pages.append(p)
                    seen_page_ids.add(p["id"])

        weak_urls = [
            p["url"] for p in all_pages if p["word_count"] < WEAK_PAGE_WORD_THRESHOLD
        ]

        return TopicClusterData(
            topic_id=parent.id,
            topic_name=parent.name,
            topic_description=getattr(parent, "description", None),
            found_subtopics=found_subtopics,
            pages=all_pages,
            weak_page_urls=weak_urls,
        )

    def _score_cluster(self, cluster: TopicClusterData, business_context: str) -> dict:
        """Call LLM for expected/missing subtopics, then compute scores."""
        llm_result = self._call_llm(cluster, business_context)

        expected = llm_result.get("expected_subtopics") or []
        missing = llm_result.get("missing_subtopics") or []
        assessment = llm_result.get("assessment", "")

        # Coverage score: found subtopics with pages / expected subtopics
        expected_count = max(len(expected), 1)
        found_count = len(cluster.found_subtopics)
        coverage_score = min((found_count / expected_count) * 100, 100.0)

        # Depth score: word count quality + funnel balance
        pages = cluster.pages
        if pages:
            avg_words = sum(p["word_count"] for p in pages) / len(pages)
            depth_words = min(avg_words / DEPTH_WORDS_TARGET, 1.0) * 60

            mofu_bofu = sum(1 for p in pages if p["funnel_stage"] in ("MOFU", "BOFU"))
            funnel_ratio = mofu_bofu / len(pages)
            depth_funnel = funnel_ratio * 40

            depth_score = depth_words + depth_funnel
            avg_word_count = int(avg_words)
        else:
            depth_score = 0.0
            avg_word_count = 0

        overall_score = (coverage_score * COVERAGE_WEIGHT) + (depth_score * DEPTH_WEIGHT)

        # Funnel ratios
        total = len(pages) or 1
        tofu = sum(1 for p in pages if p["funnel_stage"] == "TOFU") / total
        mofu = sum(1 for p in pages if p["funnel_stage"] == "MOFU") / total
        bofu = sum(1 for p in pages if p["funnel_stage"] == "BOFU") / total

        return {
            "topic_id": cluster.topic_id,
            "topic_name": cluster.topic_name,
            "coverage_score": round(coverage_score, 2),
            "depth_score": round(depth_score, 2),
            "overall_score": round(overall_score, 2),
            "page_count": len(pages),
            "avg_word_count": avg_word_count,
            "tofu_ratio": round(tofu, 3),
            "mofu_ratio": round(mofu, 3),
            "bofu_ratio": round(bofu, 3),
            "expected_subtopics": expected,
            "found_subtopics": cluster.found_subtopics,
            "missing_subtopics": missing,
            "weak_pages": cluster.weak_page_urls[:20],  # cap at 20 URLs
            "llm_assessment": assessment,
        }

    def _call_llm(self, cluster: TopicClusterData, business_context: str) -> dict:
        """One GPT-4o-mini call to identify expected and missing subtopics."""
        page_titles = [p["title"] for p in cluster.pages if p["title"]][:15]

        prompt = f"""Topic cluster: "{cluster.topic_name}"
Description: {cluster.topic_description or "N/A"}
Business context: {business_context}

Existing subtopics with content ({len(cluster.found_subtopics)}):
{', '.join(cluster.found_subtopics) if cluster.found_subtopics else 'None yet'}

Sample page titles in this cluster ({len(page_titles)}):
{chr(10).join(f'- {t}' for t in page_titles) if page_titles else 'No pages yet'}

Total pages covering this topic: {len(cluster.pages)}

Identify what subtopics an authoritative site should have for this topic cluster,
and which ones are missing from the existing content."""

        try:
            return self.llm.chat_json(prompt, system=AUTHORITY_SYSTEM)
        except Exception as exc:
            logger.warning(
                "LLM call failed for topic cluster — using empty result",
                topic=cluster.topic_name,
                error=str(exc),
            )
            return {"expected_subtopics": [], "missing_subtopics": [], "assessment": ""}
