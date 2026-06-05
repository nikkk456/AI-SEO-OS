"""
Structural Signal Collector — Component 3A of the Signal-Validated Gap Architecture.

Demoted from the old `ContentGapEngine`: it no longer creates client-facing gaps
or runs an LLM prioritisation pass. Its only job now is to read the site's own
crawled data + authority scores, detect structural weaknesses (missing
subtopics, weak funnel coverage, absent FAQ pages), and register each finding's
TOPIC into the Topic Registry with `signal="structural"`.

Flow per finding:
  raw gap topic -> Canonicaliser ({canonical, intent}) -> Registry.upsert(signal="structural")

A missing subtopic ("offline scoring") usually creates a NEW registry topic.
A funnel/FAQ weakness on an existing topic MERGES the structural signal onto the
existing row. Either way the topic now carries a structural signal that later
collectors (SERP, community) can agree with and the demand scorer can weigh.

Cost mandate: one canonicalisation pass + one embedding batch for all gap topics;
no per-gap LLM calls.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient
from modules.gaps.content_gap_engine import ContentGapEngine
from modules.registry import TopicCanonicaliser, TopicRegistry

logger = get_logger(__name__)


def _gap_topic_text(gap: dict) -> str:
    """The string we register for a gap. Subtopic gaps register the missing
    subtopic; funnel/FAQ gaps register the (existing) parent topic."""
    return (gap.get("subtopic") or gap.get("topic") or "").strip()


class StructuralCollector:
    def __init__(
        self,
        db: Session,
        website_id: uuid.UUID,
        client: OpenAIClient | None = None,
    ) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()

    def collect(self) -> dict:
        """
        Detect structural gaps and register their topics into the registry with a
        structural signal. Returns {"raw_gaps": [...], "registered": int} — the
        raw gaps are handed back so the task can still persist `ContentGap` rows
        (relabeled `coverage_hypothesis`) for the admin trail.
        """
        raw_gaps = ContentGapEngine().detect_raw(self.db, self.website_id)
        if not raw_gaps:
            return {"raw_gaps": [], "registered": 0}

        topics = [_gap_topic_text(g) for g in raw_gaps]

        # One canonicalisation pass + one embedding batch for all gap topics.
        canonicaliser = TopicCanonicaliser(self.db, self.website_id, self._client)
        canon = canonicaliser.canonicalise_batch(topics)
        canon_vecs = self._client.embed(
            [TopicRegistry.identity_text(c.canonical) for c in canon]
        )

        registry = TopicRegistry(self.db, self.website_id, self._client)
        registered = 0
        for gap, c, vec in zip(raw_gaps, canon, canon_vecs):
            raw = _gap_topic_text(gap)
            if not raw:
                continue
            registry.upsert(
                raw,
                signal="structural",
                canonical_name=c.canonical,
                intent=c.intent,
                embedding=vec,
                payload={
                    "detection_type": gap.get("gap_type"),
                    "funnel_stage": gap.get("funnel_stage"),
                    "parent_topic": gap.get("topic"),
                    "reason": gap.get("reason"),
                },
            )
            registered += 1

        self.db.commit()
        logger.info(
            "structural_signals_registered",
            website_id=str(self.website_id),
            raw_gaps=len(raw_gaps),
            registered=registered,
            stage3_llm_items=canonicaliser.stage3_items,
        )
        return {"raw_gaps": raw_gaps, "registered": registered}
