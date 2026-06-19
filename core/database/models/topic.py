import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base

# Embedding dimensionality for the Topic Registry. Mirrors
# settings.embedding_dimensions (text-embedding-3-small = 1536). Kept as a
# literal here so the model and the Alembic migration agree without importing
# settings into the model layer.
EMBEDDING_DIM = 1536


class Topic(Base):
    """
    Topic Registry — the single source of truth for every topic in the system
    (Signal-Validated Gap Architecture, Component 1).

    Legacy columns (name, parent_id, page_count, cluster_level) keep the existing
    topic-hierarchy behaviour working. The Registry columns below are added by the
    rebuild: every engine writes topics through the registry writer, which embeds
    the raw topic, finds the nearest existing entry by cosine similarity, and
    either updates it or creates a new one. Nothing creates a topic outside this
    table.
    """

    __tablename__ = "topics"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(256), nullable=False)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("topics.id", ondelete="SET NULL"), nullable=True
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    page_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    cluster_level: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    # ------------------------------------------------------------------
    # Registry columns (Component 1). All nullable so existing rows and the
    # legacy topic-extraction path remain valid until the registry writer
    # backfills them.
    # ------------------------------------------------------------------

    # Canonical, cleaned 2-5 word form produced by the Canonicaliser (Component
    # 2). Until that exists, the registry writer seeds it from `name`.
    canonical_name: Mapped[str | None] = mapped_column(String(256), nullable=True, index=True)

    # Related sub-concepts / surface forms that belong to this topic — the
    # safety net for "NRR" vs "net run rate" embedding apart. JSON list of strings.
    entity_cluster: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Search intent that travels with the topic: informational / commercial /
    # transactional / navigational. Determines content format + schema downstream.
    intent: Mapped[str | None] = mapped_column(String(32), nullable=True)

    # Identity embedding (cosine search for dedup). Generated ONCE at creation.
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIM), nullable=True)

    # Which collectors have confirmed this topic. JSON dict, e.g.
    # {"structural": true, "serp": false, "community": true}.
    signals: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Raw signal data carried alongside the flags (volume, KD, competitor ranks,
    # community discussion frequency, PAA/autocomplete counts, etc.).
    signal_payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Composite 0-100 market demand (Component 4). Computed + stored, not
    # recalculated on read.
    market_demand_score: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Provenance of the demand score — which of the 5 inputs were present and
    # what each contributed. Lets a 30-from-2-signals read differently than
    # a 30-from-5-signals.
    demand_score_provenance: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Validation Gate verdict (Component 5): validated_gap | enhancement |
    # rejected | pending_demand. NULL = gate not run yet. `validation_detail`
    # records the per-rule outcomes.
    validation_status: Mapped[str | None] = mapped_column(String(24), nullable=True, index=True)
    validation_detail: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Unified Gap Scorer verdict (Component 6). Only validated_gap topics are
    # scored. business_fit 0-1 (rule cosine + LLM escalation); unified_score
    # 0-100; gap_rank = 1-based rank among scored gaps; gap_tier in
    # {brief, reserve, dropped}. gap_score_detail holds the component breakdown.
    business_fit: Mapped[float | None] = mapped_column(Float, nullable=True)
    unified_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    gap_rank: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    gap_tier: Mapped[str | None] = mapped_column(String(16), nullable=True, index=True)
    gap_score_detail: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Content Brief (Component 7) — generated only for the top-5 (gap_tier="brief").
    # Structured JSON: entity cluster, primary keyword + data confidence, intent +
    # content format, AEO citation-vs-click classification, answer-first opening,
    # schema, funnel/conversion logic, entity-cluster coverage instruction, rationale.
    content_brief: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # ------------------------------------------------------------------
    # Feedback loop (data model now, weight-adjustment logic later). Populated
    # when content ships; traffic deltas backfilled from GSC at 30/60/90 days.
    # confirmed_valuable stays NULL until measured, then true/false.
    # ------------------------------------------------------------------
    published_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    traffic_delta_30: Mapped[float | None] = mapped_column(Float, nullable=True)
    traffic_delta_60: Mapped[float | None] = mapped_column(Float, nullable=True)
    traffic_delta_90: Mapped[float | None] = mapped_column(Float, nullable=True)
    confirmed_valuable: Mapped[bool | None] = mapped_column(Boolean, nullable=True)

    website = relationship("Website", back_populates="topics")
    subtopics = relationship(
        "Topic",
        back_populates="parent",
        foreign_keys="[Topic.parent_id]",
    )
    parent = relationship(
        "Topic",
        back_populates="subtopics",
        remote_side="[Topic.id]",
        foreign_keys="[Topic.parent_id]",
    )
    page_topics = relationship("PageTopic", back_populates="topic", cascade="all, delete-orphan")
    authority_score = relationship(
        "TopicalAuthorityScore", back_populates="topic", uselist=False, cascade="all, delete-orphan", lazy="noload"
    )
