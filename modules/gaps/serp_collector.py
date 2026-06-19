"""
SERP Signal Collector — Component 3B of the Signal-Validated Gap Architecture.

Takes the raw competitor keyword-gap list from DataForSEO Domain Intersection
(keywords a competitor ranks for that we don't) and registers each into the
Topic Registry with `signal="serp"`, carrying the real volume / difficulty /
position data as the signal payload.

Slice scope: competitor #1 only (the 3-competitor union is a later phase). The
task layer still fetches the raw gaps + writes the legacy `competitor_gap_analysis`
table so the existing dashboard keeps working; this collector adds the registry
signal on top.

Flow per keyword:
  keyword -> Canonicaliser ({canonical, intent}) -> Registry.upsert(signal="serp", payload={volume,...})

Cost mandate: one canonicalisation pass + one embedding batch for all keywords;
no per-keyword LLM calls. Keywords are already real search phrases from
DataForSEO, so canonicalisation mostly normalises + tags intent.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient
from modules.registry import TopicCanonicaliser, TopicRegistry

logger = get_logger(__name__)

# Don't register near-zero-volume noise as SERP signals.
MIN_VOLUME = 50


class SerpCollector:
    def __init__(
        self,
        db: Session,
        website_id: uuid.UUID,
        client: OpenAIClient | None = None,
    ) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()

    def collect(self, raw_gaps: list[dict], competitor_domain: str | None = None) -> dict:
        """
        Register competitor-gap keywords into the registry with a SERP signal.

        Args:
            raw_gaps: output of DataForSEOClient.get_competitor_keyword_gap()
            competitor_domain: recorded in the payload for provenance.

        Returns {"registered": int, "candidates": int}.
        """
        candidates = [
            g for g in raw_gaps
            if (g.get("search_volume") or 0) >= MIN_VOLUME and (g.get("keyword") or "").strip()
        ]
        if not candidates:
            logger.info("serp_collector_no_candidates", website_id=str(self.website_id))
            return {"registered": 0, "candidates": 0}

        keywords = [g["keyword"].strip() for g in candidates]

        canonicaliser = TopicCanonicaliser(self.db, self.website_id, self._client)
        canon = canonicaliser.canonicalise_batch(keywords)
        canon_vecs = self._client.embed(
            [TopicRegistry.identity_text(c.canonical) for c in canon]
        )

        registry = TopicRegistry(self.db, self.website_id, self._client)
        registered = 0
        for gap, c, vec in zip(candidates, canon, canon_vecs):
            registry.upsert(
                gap["keyword"].strip(),
                signal="serp",
                canonical_name=c.canonical,
                intent=c.intent,
                embedding=vec,
                payload={
                    "keyword": gap.get("keyword"),
                    "search_volume": gap.get("search_volume"),
                    "keyword_difficulty": gap.get("keyword_difficulty"),
                    "cpc": gap.get("cpc"),
                    "competitor_position": gap.get("competitor_position"),
                    "our_position": gap.get("our_position"),
                    "competitor_domain": competitor_domain,
                },
            )
            registered += 1

        self.db.commit()
        logger.info(
            "serp_signals_registered",
            website_id=str(self.website_id),
            candidates=len(candidates),
            registered=registered,
            stage3_llm_items=canonicaliser.stage3_items,
        )
        return {"registered": registered, "candidates": len(candidates)}
