"""
Topic Canonicaliser — Component 2 of the Signal-Validated Gap Architecture.

Converts ANY raw topic string (from any engine: topic extractor, SERP keywords,
community phrases) into a clean, intent-preserving canonical form BEFORE it
touches the registry or any keyword API.

Three stages, cheapest first (cost mandate):
  Stage 1 — in-run cache. Same raw string seen this run? Return instantly, $0.
  Stage 2 — embedding match vs the registry. If the raw input is close enough
            to an existing canonical topic, ADOPT that canonical form + intent.
            No LLM. Handles the bulk of calls once the registry matures.
  Stage 3 — constrained LLM call. Fires only for genuinely novel topics. A
            FORMATTING task, not strategy: 2-5 word canonical form + intent tag.

Output is always TWO things: a canonical string AND an intent tag
(informational / commercial / transactional / navigational). Intent travels
with the topic downstream because it decides content format and schema. This is
why the canonicaliser is NOT the same as `_shorten_seed`: it preserves the words
that distinguish "net run rate calculator" (transactional) from "calculate net
run rate" (informational), rather than stripping them.

Stage-3 fire rate is tracked. Target < 15% in a mature registry; > 30% after a
month of operation means the adopt threshold is too high.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import Topic
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

# At/above this cosine similarity to an existing registry topic, adopt that
# topic's canonical form instead of calling the LLM. Mirrors the registry's
# SAME threshold — a calibration constant.
ADOPT_THRESHOLD = 0.82

VALID_INTENTS = {"informational", "commercial", "transactional", "navigational"}
DEFAULT_INTENT = "informational"

CANON_SYSTEM = """You normalise raw topic strings into clean canonical search topics.

This is a FORMATTING task, NOT strategy. Do not invent, expand, or editorialise.

For each input, return:
  - "canonical": a 2-5 word lowercase canonical topic that preserves SEARCH INTENT.
       * Keep the words that distinguish intent. "net run rate calculator" and
         "how to calculate net run rate" are DIFFERENT canonical topics.
       * Strip marketing fluff, years, brand-fluff, and filler ("ultimate",
         "2024", "for beginners") UNLESS removing it changes the search intent.
       * Do NOT over-compress. "cricket" alone is too broad; keep the specific concept.
  - "intent": exactly one of: informational, commercial, transactional, navigational.
       * informational  = learning / how-to / what-is
       * commercial     = comparing / researching before buying ("best", "vs", "review")
       * transactional  = ready to act / use a tool ("calculator", "download", "sign up")
       * navigational   = looking for a specific brand/site/page ("<brand> login")

Examples:
  "Best free cricket scoring app for android 2024" -> {"canonical": "cricket scoring app", "intent": "commercial"}
  "how to calculate net run rate in cricket"       -> {"canonical": "calculate net run rate", "intent": "informational"}
  "net run rate calculator online"                 -> {"canonical": "net run rate calculator", "intent": "transactional"}
  "cricheroes app login"                           -> {"canonical": "cricheroes login", "intent": "navigational"}
  "Cricket Tournament Organization"                -> {"canonical": "cricket tournament organization", "intent": "informational"}

Return JSON: {"results": [{"canonical": "...", "intent": "..."}, ...]} with EXACTLY
one result per input, in the same order."""


@dataclass
class CanonResult:
    canonical: str
    intent: str
    stage: str  # "cache" | "embedding" | "llm"
    adopted_topic_id: uuid.UUID | None = None  # set when Stage 2 adopts an existing topic


class TopicCanonicaliser:
    def __init__(
        self,
        db: Session,
        website_id: uuid.UUID,
        client: OpenAIClient | None = None,
    ) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()
        self._cache: dict[str, CanonResult] = {}
        self.stage3_calls = 0          # number of LLM round-trips
        self.stage3_items = 0          # number of topics that needed the LLM
        self.total_items = 0

    # ------------------------------------------------------------------
    @staticmethod
    def _key(raw: str) -> str:
        return " ".join((raw or "").lower().split())

    def _nearest(self, embedding: list[float]) -> tuple[Topic | None, float | None]:
        dist = Topic.embedding.cosine_distance(embedding).label("dist")
        row = self.db.execute(
            select(Topic, dist)
            .where(Topic.website_id == self.website_id, Topic.embedding.is_not(None))
            .order_by(dist)
            .limit(1)
        ).first()
        if row is None:
            return None, None
        return row[0], 1.0 - float(row[1])

    @staticmethod
    def _clean_intent(value: str | None) -> str:
        v = (value or "").strip().lower()
        return v if v in VALID_INTENTS else DEFAULT_INTENT

    # ------------------------------------------------------------------
    # Batch entry point (preferred — one LLM call for all novel topics).
    # ------------------------------------------------------------------
    def canonicalise_batch(
        self,
        raws: list[str],
        embeddings: list[list[float]] | None = None,
    ) -> list[CanonResult]:
        self.total_items += len(raws)

        # Embed any topics we'll need for Stage 2 (one batch). Reuse provided
        # vectors when the caller already embedded them (cost mandate).
        if embeddings is None:
            embeddings = self._client.embed([self._key(r) for r in raws]) if raws else []

        results: list[CanonResult | None] = [None] * len(raws)
        novel_idx: list[int] = []

        for i, raw in enumerate(raws):
            key = self._key(raw)
            # Stage 1 — cache
            if key in self._cache:
                results[i] = self._cache[key]
                continue
            # Stage 2 — embedding adopt
            nearest, sim = self._nearest(embeddings[i]) if embeddings else (None, None)
            if nearest is not None and sim is not None and sim >= ADOPT_THRESHOLD and nearest.canonical_name:
                res = CanonResult(
                    canonical=nearest.canonical_name,
                    intent=nearest.intent or DEFAULT_INTENT,
                    stage="embedding",
                    adopted_topic_id=nearest.id,
                )
                results[i] = self._cache[key] = res
                continue
            # Stage 3 — defer to LLM
            novel_idx.append(i)

        if novel_idx:
            llm_results = self._llm([raws[i] for i in novel_idx])
            for slot, res in zip(novel_idx, llm_results):
                key = self._key(raws[slot])
                results[slot] = self._cache[key] = res

        logger.info(
            "canonicalise_batch",
            total=len(raws),
            from_cache=sum(1 for r in results if r and r.stage == "cache"),
            from_embedding=sum(1 for r in results if r and r.stage == "embedding"),
            from_llm=len(novel_idx),
            stage3_rate=round(self.stage3_items / max(self.total_items, 1), 3),
        )
        return [r for r in results if r is not None]

    def canonicalise(self, raw: str, embedding: list[float] | None = None) -> CanonResult:
        embeds = [embedding] if embedding is not None else None
        return self.canonicalise_batch([raw], embeds)[0]

    # ------------------------------------------------------------------
    def _llm(self, raws: list[str]) -> list[CanonResult]:
        self.stage3_calls += 1
        self.stage3_items += len(raws)
        numbered = "\n".join(f"{i+1}. {r}" for i, r in enumerate(raws))
        prompt = f"Normalise these {len(raws)} raw topics:\n{numbered}"
        try:
            data = self._client.chat_json(
                prompt, system=CANON_SYSTEM, model=settings.model_structured
            )
            items = data.get("results") or []
        except Exception as exc:
            logger.warning("canonicalise_llm_failed", error=str(exc), count=len(raws))
            items = []

        out: list[CanonResult] = []
        for i, raw in enumerate(raws):
            item = items[i] if i < len(items) and isinstance(items[i], dict) else {}
            canonical = (item.get("canonical") or "").strip().lower()
            if not canonical:
                # Defensive fallback — never drop a topic. Use a trimmed raw form.
                canonical = " ".join(self._key(raw).split()[:5])
            out.append(
                CanonResult(
                    canonical=canonical,
                    intent=self._clean_intent(item.get("intent")),
                    stage="llm",
                )
            )
        return out
