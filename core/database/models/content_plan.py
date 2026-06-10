import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class ContentPlan(Base):
    __tablename__ = "content_plans"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # When this plan row was created from a validated gap topic, this links back.
    # NULL for old plan-engine rows. Used by /drafts/by-topic/{topic_id}.
    source_topic_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True
    )

    # When this plan row was created from a strategy-driven Content Schedule item,
    # this links back. NULL for gap/plan-engine rows. Used by /drafts/from-calendar.
    source_calendar_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("content_calendar_items.id", ondelete="SET NULL"),
        nullable=True, index=True,
    )

    # Phase-0 content brief for strategy-originated articles. Gap-originated plans
    # read their brief from the source Topic; strategy plans have no Topic, so the
    # brief built by StrategyBriefBuilder is stored here. Same shape as
    # Topic.content_brief — generate_and_save() reads from whichever is present.
    content_brief: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    week_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    content_title: Mapped[str] = mapped_column(String(512), nullable=False)
    content_type: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # pillar/supporting/faq/comparison/case_study
    target_topic: Mapped[str] = mapped_column(String(256), nullable=False)
    target_funnel_stage: Mapped[str] = mapped_column(String(8), nullable=False)   # TOFU/MOFU/BOFU
    target_intent: Mapped[str] = mapped_column(String(32), nullable=False)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    rationale: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Keyword research data (populated by KeywordResearchEngine)
    target_keyword: Mapped[str | None] = mapped_column(String(512), nullable=True)
    search_volume: Mapped[int | None] = mapped_column(Integer, nullable=True)       # monthly searches (Google Ads)
    keyword_difficulty: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 0–100
    cpc: Mapped[float | None] = mapped_column(nullable=True)                        # USD cost-per-click
    trend_score: Mapped[int | None] = mapped_column(Integer, nullable=True)         # legacy, kept for compat
    related_keywords: Mapped[list | None] = mapped_column(JSON, nullable=True)
    keyword_source: Mapped[str | None] = mapped_column(String(32), nullable=True)

    # ----------------------------------------------------------------------
    # Phase 3 Module 12 — AEO/GEO content plan fields. All nullable for back-
    # compat (older plan rows simply won't have them populated).
    # ----------------------------------------------------------------------
    # AEO format category — distinct from structural `content_type` above.
    # Values: comparison | research | how_to | case_study | opinion | local | data_driven | news | guide | faq
    aeo_content_format: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # Zero-click risk for the page if published as planned (high|medium|low).
    zero_click_risk: Mapped[str | None] = mapped_column(String(8), nullable=True)
    # Schema.org types to ship with the article — e.g. ["Article", "FAQPage"]
    schema_to_implement: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Exact suggested first paragraph (answer-first format for AI citation)
    answer_first_opening_suggestion: Mapped[str | None] = mapped_column(Text, nullable=True)
    # 2-3 ready-written FAQ questions: list of {question, answer} dicts
    faq_questions_to_include: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Whether the page needs a strong author byline + reason
    author_signal_needed: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    author_signal_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Target citability score after publication (LLM forecast 0-100)
    estimated_citability_score_target: Mapped[int | None] = mapped_column(Integer, nullable=True)

    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="planned"
    )  # planned/in_progress/published/cancelled

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", back_populates="content_plans")
