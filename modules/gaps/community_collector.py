"""
Community Signal Collector — Component 3C of the Signal-Validated Gap Architecture.

The differentiator. Mines real user discussions (Reddit / Quora / forums) for
PAIN and unmet need in the business's niche, then turns "how often is this topic
actually discussed?" into a concrete community demand signal on registry topics.

Why it matters (proven by the Phase 4 slice): structural topics — the business's
ACTUAL needs (tournament scheduling, team community) — have no keyword volume and
no competitor coverage, so they score demand=0 and get held/rejected at the gate.
Community discussion is the signal that demonstrates their latent demand.

Pipeline:
  1. Generate pain-pattern community queries from the business context + canonical
     topic seeds (one LLM call). Targets complaints / "how do I" / frustrations on
     reddit/quora/forums — NOT generic queries.
  2. Run those queries through Tavily (bounded count — cost mandate).
  3. Embed the distinct discussion snippets (one batch).
  4. For each registry topic, count DISTINCT discussions semantically matching it
     (cosine >= MATCH_THRESHOLD). That count is the concrete frequency basis —
     no hand-wavy "discussion frequency".
  5. frequency_score = log-normalised mention count. Register signal="community"
     + {frequency_score, mentions, sample_urls} on each matched topic; the Demand
     Scorer then weighs it at 30%.

Frequency score definition (explicit, per the plan):
    mentions      = # of distinct discussion result URLs with cosine(snippet,topic) >= MATCH_THRESHOLD
    frequency_score = min(1, log(1+mentions) / log(1+MENTIONS_FOR_FULL))
"""

from __future__ import annotations

import math
import uuid

from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import Topic
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient
from modules.registry.topic_registry import VALID_SIGNALS

logger = get_logger(__name__)

# Bounds (cost mandate).
MAX_QUERIES = 8
RESULTS_PER_QUERY = 8
# A discussion snippet "is about" a topic when their embeddings are at least this close.
MATCH_THRESHOLD = 0.45
# Mention count that earns a full (1.0) frequency score.
MENTIONS_FOR_FULL = 5

QUERY_SYSTEM = """You generate community-research search queries that surface REAL user
pain, frustration, and unmet needs for a business — the discussions where latent
demand lives, before people have learned to search for a product.

Rules:
- Target complaint / question / "how do I" / "is there a tool for" discussions on
  Reddit, Quora, and niche forums. Use site:reddit.com OR site:quora.com filters.
- Write queries that find PROBLEMS and FRUSTRATIONS, not generic interest.
    BAD:  "cricket app"
    GOOD: "organizing local cricket tournament problems site:reddit.com OR site:quora.com"
- Each query should target a distinct real pain in this niche.

Return JSON: {"queries": ["...", ...]} with at most %d queries.""" % MAX_QUERIES


class CommunityCollector:
    def __init__(
        self,
        db: Session,
        website_id: uuid.UUID,
        client: OpenAIClient | None = None,
        tavily=None,
    ) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()
        self._tavily = tavily  # injected; lazily created if None

    # ------------------------------------------------------------------
    def _tavily_tool(self):
        if self._tavily is None:
            from tools.web_search.tavily import TavilySearchTool
            self._tavily = TavilySearchTool()
        return self._tavily

    def _generate_queries(self, business_context: str, seed_topics: list[str]) -> list[str]:
        seeds = "\n".join(f"- {s}" for s in seed_topics[:20])
        prompt = (
            f"Business context: {business_context}\n\n"
            f"Canonical topics to research for community pain:\n{seeds}\n\n"
            f"Generate the community-research queries."
        )
        try:
            data = self._client.chat_json(
                prompt, system=QUERY_SYSTEM, model=settings.model_structured
            )
            queries = [q.strip() for q in (data.get("queries") or []) if q and q.strip()]
            return queries[:MAX_QUERIES]
        except Exception as exc:
            logger.warning("community_query_gen_failed", error=str(exc))
            return []

    # ------------------------------------------------------------------
    def collect(
        self,
        business_context: str = "",
        seed_topics: list[str] | None = None,
    ) -> dict:
        # Seeds default to the structural topics (the business's real needs) —
        # exactly the ones that lack demand signal.
        if seed_topics is None:
            structural = (
                self.db.query(Topic)
                .filter(Topic.website_id == self.website_id)
                .all()
            )
            seed_topics = [
                (t.canonical_name or t.name)
                for t in structural
                if (t.signals or {}).get("structural")
            ]
        if not seed_topics:
            logger.info("community_collector_no_seeds", website_id=str(self.website_id))
            return {"queries": 0, "results": 0, "topics_signalled": 0}

        queries = self._generate_queries(business_context, seed_topics)
        if not queries:
            return {"queries": 0, "results": 0, "topics_signalled": 0}

        # Run the searches, collect DISTINCT results by URL.
        tavily = self._tavily_tool()
        results: dict[str, dict] = {}
        for q in queries:
            try:
                resp = tavily.search(q, search_depth="basic", max_results=RESULTS_PER_QUERY)
            except Exception as exc:
                logger.warning("community_search_failed", query=q, error=str(exc))
                continue
            for r in resp.results:
                if r.url and r.url not in results:
                    results[r.url] = {
                        "url": r.url,
                        "title": r.title,
                        "content": r.content or "",
                    }

        if not results:
            logger.info("community_no_results", website_id=str(self.website_id), queries=len(queries))
            return {"queries": len(queries), "results": 0, "topics_signalled": 0}

        result_list = list(results.values())
        snippets = [f"{r['title']} — {r['content']}"[:600] for r in result_list]
        result_vecs = self._client.embed(snippets)

        # Match results to registry topics by cosine similarity.
        topics = (
            self.db.query(Topic)
            .filter(Topic.website_id == self.website_id, Topic.embedding.is_not(None))
            .all()
        )

        signalled = 0
        for topic in topics:
            tvec = [float(x) for x in topic.embedding]
            matched_urls: list[str] = []
            for r, rvec in zip(result_list, result_vecs):
                if _cosine(tvec, rvec) >= MATCH_THRESHOLD:
                    matched_urls.append(r["url"])
            mentions = len(matched_urls)
            if mentions == 0:
                continue
            freq = min(1.0, math.log(1 + mentions) / math.log(1 + MENTIONS_FOR_FULL))
            self._add_community_signal(topic, freq, mentions, matched_urls[:5])
            signalled += 1

        self.db.commit()
        logger.info(
            "community_signals_registered",
            website_id=str(self.website_id),
            queries=len(queries),
            results=len(result_list),
            topics_signalled=signalled,
        )
        return {"queries": len(queries), "results": len(result_list), "topics_signalled": signalled}

    # ------------------------------------------------------------------
    @staticmethod
    def _add_community_signal(topic: Topic, freq: float, mentions: int, urls: list[str]) -> None:
        # Reassign JSON fields so SQLAlchemy detects the change.
        signals = dict(topic.signals or {s: False for s in VALID_SIGNALS})
        signals["community"] = True
        topic.signals = signals

        payload = dict(topic.signal_payload or {})
        payload["community"] = {
            "frequency_score": round(freq, 4),
            "mentions": mentions,
            "sample_urls": urls,
        }
        topic.signal_payload = payload


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(float(x) * float(y) for x, y in zip(a, b))
    na = math.sqrt(sum(float(x) * float(x) for x in a))
    nb = math.sqrt(sum(float(y) * float(y) for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)
