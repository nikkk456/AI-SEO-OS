"""
FAQ Intelligence — Phase 0, Step 5 of the business-asset article pipeline.

Merges FAQ candidates for the top-5 brief topics from the three sources already
collected on the brief, deduplicates near-identical questions, ranks by relevance
to the primary keyword, and stores the top N as `content_brief.faq_candidates`.
This replaces the hard-coded empty `faq_questions_to_include: []` — the FAQ
section is no longer invented at draft time; it is sourced from real demand.

Sources (all present after Steps 1-4, no new external calls):
  - PAA questions            (serp_intelligence.paa_questions)        — real Google PAA
  - competitor questions     (competitor_intelligence.all_questions_answered)
  - autocomplete/related     (serp_intelligence.autocomplete_queries) — question-form only

Merge + dedup + rank is DETERMINISTIC (embeddings + cosine, one batch per topic),
no LLM — cheap and stable. Source priority breaks ties (real PAA > competitor >
autocomplete).
"""

from __future__ import annotations

import math
import uuid

from sqlalchemy.orm import Session

from core.database.models import Topic
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

MAX_CANDIDATES = 10
# Two questions this close in embedding space are treated as the same question.
DEDUP_THRESHOLD = 0.88
# Questions below this raw cosine similarity to the keyword are off-topic and
# excluded regardless of source. Prevents SERP trivia ("Who is India's no.1
# handsome cricketer?") from entering the FAQ section.
MIN_RELEVANCE = 0.35
# Tie-break nudge by source trust (added to the relevance score).
SOURCE_BOOST = {"paa": 0.05, "competitor": 0.02, "autocomplete": 0.0}
_QUESTION_STARTS = (
    "what", "how", "why", "when", "where", "who", "which", "whose",
    "can", "is", "are", "do", "does", "should", "will", "would", "could",
)


class FaqIntelligence:
    def __init__(self, db: Session, website_id: uuid.UUID, client: OpenAIClient | None = None) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()

    def enrich_top5(self) -> dict:
        topics = (
            self.db.query(Topic)
            .filter(Topic.website_id == self.website_id, Topic.gap_tier == "brief")
            .order_by(Topic.gap_rank)
            .all()
        )
        if not topics:
            logger.info("faq_intelligence_no_top5", website_id=str(self.website_id))
            return {"topics": 0, "with_faqs": 0}

        with_faqs = 0
        for topic in topics:
            try:
                if self._enrich_topic(topic):
                    with_faqs += 1
            except Exception as exc:
                logger.warning(
                    "faq_intelligence_topic_failed",
                    topic=topic.canonical_name or topic.name,
                    error=str(exc),
                )

        self.db.commit()
        logger.info(
            "faq_intelligence_complete",
            website_id=str(self.website_id),
            topics=len(topics),
            with_faqs=with_faqs,
        )
        return {"topics": len(topics), "with_faqs": with_faqs}

    # ------------------------------------------------------------------
    def _enrich_topic(self, topic: Topic) -> bool:
        keyword = (
            (topic.content_brief or {}).get("primary_keyword")
            or topic.canonical_name or topic.name or ""
        ).strip()
        brief, changed = self.enrich_one(dict(topic.content_brief or {}), keyword)
        if changed:
            topic.content_brief = brief
        return changed

    def enrich_one(self, brief: dict, keyword: str) -> tuple[dict, bool]:
        """Single-item core: rank FAQ candidates from the SERP/competitor questions
        already on the brief. Returns (brief, changed). No DB access — the caller
        owns persistence. Shared by the gap loop and StrategyBriefBuilder."""
        si = brief.get("serp_intelligence") or {}
        ci = brief.get("competitor_intelligence") or {}

        candidates = self._gather(si, ci)
        if not candidates:
            return brief, False

        ranked = self._dedup_and_rank((keyword or "").strip(), candidates)
        brief["faq_candidates"] = ranked[:MAX_CANDIDATES]
        return brief, bool(ranked)

    @staticmethod
    def _gather(si: dict, ci: dict) -> list[dict]:
        out: dict[str, dict] = {}

        def add(q: str, source: str) -> None:
            q = (q or "").strip()
            if not q:
                return
            key = q.lower()
            if key not in out:
                out[key] = {"question": q, "source": source}

        for q in (si.get("paa_questions") or []):
            add(q, "paa")
        for q in (ci.get("all_questions_answered") or []):
            add(q, "competitor")
        for q in (si.get("autocomplete_queries") or []):
            if _is_question(q):
                add(q, "autocomplete")

        return list(out.values())

    def _dedup_and_rank(self, keyword: str, candidates: list[dict]) -> list[dict]:
        texts = [c["question"] for c in candidates]
        vecs = self._client.embed([keyword] + texts)
        kvec, qvecs = vecs[0], vecs[1:]

        scored = []
        for c, v in zip(candidates, qvecs):
            raw_sim = _cosine(kvec, v)
            if raw_sim < MIN_RELEVANCE:
                continue  # off-topic — skip before even deduplicating
            rel = raw_sim + SOURCE_BOOST.get(c["source"], 0.0)
            scored.append((c, v, rel))
        scored.sort(key=lambda x: x[2], reverse=True)

        kept: list[dict] = []
        kept_vecs: list[list[float]] = []
        for c, v, score in scored:
            if any(_cosine(v, kv) >= DEDUP_THRESHOLD for kv in kept_vecs):
                continue
            kept.append({
                "question": c["question"],
                "source": c["source"],
                "relevance": round(float(score), 4),
            })
            kept_vecs.append(v)
        return kept


def _is_question(text: str) -> bool:
    t = (text or "").strip().lower()
    if not t:
        return False
    return t.endswith("?") or t.split()[0] in _QUESTION_STARTS


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(float(x) * float(y) for x, y in zip(a, b))
    na = math.sqrt(sum(float(x) * float(x) for x in a))
    nb = math.sqrt(sum(float(y) * float(y) for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)
