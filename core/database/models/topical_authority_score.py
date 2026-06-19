import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class TopicalAuthorityScore(Base):
    __tablename__ = "topical_authority_scores"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True
    )
    topic_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("topics.id", ondelete="CASCADE"), nullable=True, index=True
    )
    topic_name: Mapped[str] = mapped_column(String(256), nullable=False)

    # Scores (all 0–100)
    coverage_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    depth_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    overall_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)

    # Page inventory for this topic
    page_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    avg_word_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    # Content balance
    tofu_ratio: Mapped[float] = mapped_column(Float, nullable=True)   # 0.0–1.0
    mofu_ratio: Mapped[float] = mapped_column(Float, nullable=True)
    bofu_ratio: Mapped[float] = mapped_column(Float, nullable=True)

    # Gap analysis (LLM-generated)
    expected_subtopics: Mapped[list | None] = mapped_column(JSON, nullable=True)   # ["AI Overviews", ...]
    found_subtopics: Mapped[list | None] = mapped_column(JSON, nullable=True)      # ["entity SEO", ...]
    missing_subtopics: Mapped[list | None] = mapped_column(JSON, nullable=True)    # ["AI Overviews", ...]
    weak_pages: Mapped[list | None] = mapped_column(JSON, nullable=True)           # list of page URLs

    # Raw LLM reasoning for transparency
    llm_assessment: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Phase 3 — AEO/GEO Zone Matrix (spec Module 4)
    # Zone classification of this cluster's relationship to AI search:
    #   A — high coverage, AI cites this site  → optimise for citation
    #   B — high coverage, AI answers itself   → add unique data to protect clicks
    #   C — low coverage, AI answers itself    → skip or rebuild with unique angle
    #   D — low coverage, AI cannot fully answer → build content — high opportunity
    zone: Mapped[str | None] = mapped_column(String(1), nullable=True)
    zone_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    # high | medium | low — likelihood AI engines will cite content in this cluster
    citability_potential: Mapped[str | None] = mapped_column(String(8), nullable=True)
    # 1 (most urgent) .. 5 (least)
    action_priority: Mapped[int | None] = mapped_column(Integer, nullable=True)

    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    # Relationships
    website = relationship("Website", back_populates="topical_authority_scores")
    topic = relationship("Topic", back_populates="authority_score")
