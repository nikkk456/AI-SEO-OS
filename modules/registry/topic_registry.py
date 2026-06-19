"""
Topic Registry writer — Component 1 of the Signal-Validated Gap Architecture.

Every engine (structural / SERP / community collectors, strategy, content plan)
writes topics through `TopicRegistry.upsert()` instead of inserting Topic rows
directly. The writer:

  1. Embeds the raw topic's identity text (once, at creation).
  2. Finds the nearest existing topic for this website by cosine similarity.
  3. Decides:
        similarity >= 0.82  -> SAME    : update the existing record (merge signal)
        0.65 <= sim < 0.82  -> RELATED : create new, but flag for human review
        similarity <  0.65  -> NEW     : create a genuinely new record

The 0.82 / 0.65 thresholds are CALIBRATION CONSTANTS, not facts. They start from
general embedding behaviour and must be tuned against the first ~50 real topic
pairs per niche (see ARCHITECTURE_BUILD_PLAN.md §"never rush"). RELATED rows are
flagged precisely so that calibration review is possible.

Cost mandate: callers that process many topics should pre-embed them all in ONE
`OpenAIClient.embed([...])` batch and pass the vector via `embedding=`. When no
vector is supplied, upsert() embeds the single topic itself.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from core.database.models import Topic
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

# --- Calibration constants (tune against real niche data, do NOT treat as fixed) ---
SAME_TOPIC_THRESHOLD = 0.82     # >= this cosine similarity -> same topic, update
RELATED_TOPIC_THRESHOLD = 0.65  # in [this, SAME) -> related but distinct, flag

# Valid signal sources a collector can assert on a topic.
VALID_SIGNALS = {"structural", "serp", "community"}


@dataclass
class RegistryDecision:
    """Outcome of a single upsert call."""
    topic: Topic
    decision: str            # "same" | "related" | "new"
    similarity: float | None  # cosine similarity to nearest existing topic (None if registry empty)
    nearest_id: uuid.UUID | None


class TopicRegistry:
    def __init__(
        self,
        db: Session,
        website_id: uuid.UUID,
        client: OpenAIClient | None = None,
    ) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()

    # ------------------------------------------------------------------
    # Embedding helpers
    # ------------------------------------------------------------------
    @staticmethod
    def identity_text(raw_topic: str, entity_cluster: list[str] | None = None) -> str:
        """
        Build the short string we embed for a topic's identity. Keep it small
        (cost mandate): the canonical name plus its entity cluster is enough
        signal for dedup, and pulls surface-form variants ("NRR" / "net run
        rate") closer together.
        """
        parts = [raw_topic.strip()]
        if entity_cluster:
            parts.append(", ".join(str(e) for e in entity_cluster if e))
        return " — ".join(p for p in parts if p)

    def embed_one(self, raw_topic: str, entity_cluster: list[str] | None = None) -> list[float]:
        return self._client.embed([self.identity_text(raw_topic, entity_cluster)])[0]

    # ------------------------------------------------------------------
    # Nearest-neighbour lookup
    # ------------------------------------------------------------------
    def _nearest(self, embedding: list[float]) -> tuple[Topic | None, float | None]:
        """Return (nearest_topic, cosine_similarity) within this website, or (None, None)."""
        dist = Topic.embedding.cosine_distance(embedding).label("dist")
        row = self.db.execute(
            select(Topic, dist)
            .where(
                Topic.website_id == self.website_id,
                Topic.embedding.is_not(None),
            )
            .order_by(dist)
            .limit(1)
        ).first()
        if row is None:
            return None, None
        topic, distance = row[0], row[1]
        # pgvector cosine_distance = 1 - cosine_similarity
        similarity = 1.0 - float(distance)
        return topic, similarity

    # ------------------------------------------------------------------
    # The one entry point every engine uses
    # ------------------------------------------------------------------
    def upsert(
        self,
        raw_topic: str,
        *,
        signal: str,
        payload: dict | None = None,
        intent: str | None = None,
        entity_cluster: list[str] | None = None,
        description: str | None = None,
        parent_id: uuid.UUID | None = None,
        cluster_level: int = 0,
        embedding: list[float] | None = None,
        canonical_name: str | None = None,
        flush: bool = True,
    ) -> RegistryDecision:
        """
        Register `raw_topic` under the given signal. See module docstring for the
        decision rules. Returns a RegistryDecision; the row is added to the
        session (and flushed by default so its id is available).

        `canonical_name` is the Canonicaliser's cleaned form (Component 2). When
        supplied it is stored as the topic's canonical_name and SHOULD be what
        `embedding` represents, so dedup compares canonical-vs-canonical. When
        omitted, the canonical_name defaults to the raw topic.
        """
        raw_topic = (raw_topic or "").strip()
        if not raw_topic:
            raise ValueError("raw_topic must be a non-empty string")
        if signal not in VALID_SIGNALS:
            raise ValueError(f"signal must be one of {VALID_SIGNALS}, got {signal!r}")

        vec = embedding if embedding is not None else self.embed_one(raw_topic, entity_cluster)
        nearest, similarity = self._nearest(vec)

        if nearest is not None and similarity is not None and similarity >= SAME_TOPIC_THRESHOLD:
            self._merge_signal(nearest, signal, payload, intent, entity_cluster, description)
            # Backfill canonical_name on the matched row only if it lacks one.
            if canonical_name and not nearest.canonical_name:
                nearest.canonical_name = canonical_name
            if flush:
                self.db.flush()
            logger.info(
                "registry_same", topic=raw_topic, matched=nearest.name,
                similarity=round(similarity, 4), signal=signal,
            )
            return RegistryDecision(nearest, "same", similarity, nearest.id)

        # NEW or RELATED both create a record. RELATED is additionally flagged.
        is_related = (
            nearest is not None
            and similarity is not None
            and similarity >= RELATED_TOPIC_THRESHOLD
        )
        topic = self._create(
            raw_topic, vec, signal, payload, intent, entity_cluster,
            description, parent_id, cluster_level, canonical_name,
        )
        if is_related:
            self._flag_for_review(topic, nearest, similarity)
        if flush:
            self.db.flush()

        decision = "related" if is_related else "new"
        logger.info(
            "registry_%s" % decision, topic=raw_topic,
            nearest=(nearest.name if nearest else None),
            similarity=(round(similarity, 4) if similarity is not None else None),
            signal=signal,
        )
        return RegistryDecision(
            topic, decision, similarity, (nearest.id if nearest else None)
        )

    # ------------------------------------------------------------------
    # Internals
    # ------------------------------------------------------------------
    def _create(
        self, raw_topic, vec, signal, payload, intent, entity_cluster,
        description, parent_id, cluster_level, canonical_name=None,
    ) -> Topic:
        topic = Topic(
            website_id=self.website_id,
            name=raw_topic,
            canonical_name=canonical_name or raw_topic,
            description=description,
            parent_id=parent_id,
            cluster_level=cluster_level,
            intent=intent,
            entity_cluster=list(entity_cluster) if entity_cluster else None,
            embedding=vec,
            signals={s: (s == signal) for s in VALID_SIGNALS},
            signal_payload=({signal: payload} if payload is not None else {}),
        )
        self.db.add(topic)
        return topic

    @staticmethod
    def _merge_signal(
        topic: Topic, signal, payload, intent, entity_cluster, description,
    ) -> None:
        # Reassign (not mutate) JSON fields so SQLAlchemy detects the change.
        signals = dict(topic.signals or {s: False for s in VALID_SIGNALS})
        signals[signal] = True
        topic.signals = signals

        if payload is not None:
            merged = dict(topic.signal_payload or {})
            merged[signal] = payload
            topic.signal_payload = merged

        # Backfill identity fields only when missing — never overwrite good data.
        if intent and not topic.intent:
            topic.intent = intent
        if description and not topic.description:
            topic.description = description
        if entity_cluster:
            existing = list(topic.entity_cluster or [])
            for e in entity_cluster:
                if e and e not in existing:
                    existing.append(e)
            topic.entity_cluster = existing

    @staticmethod
    def _flag_for_review(topic: Topic, nearest: Topic, similarity: float) -> None:
        """Record that this row landed in the 0.65-0.82 band so a human can
        review during threshold calibration."""
        payload = dict(topic.signal_payload or {})
        payload["_review"] = {
            "reason": "related_but_distinct",
            "nearest_topic": nearest.name,
            "nearest_id": str(nearest.id),
            "similarity": round(similarity, 4),
        }
        topic.signal_payload = payload
