import enum
import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import Boolean, DateTime, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import ForeignKey

from core.database.base import Base

# Page-identity embedding dimensionality — mirrors the Topic Registry
# (text-embedding-3-small = 1536). Used by the Validation Gate's existing-page
# coverage check (Rule 3): a candidate gap topic is compared against these.
PAGE_EMBEDDING_DIM = 1536


class PageStatus(str, enum.Enum):
    DISCOVERED = "discovered"
    FETCH_FAILED = "fetch_failed"
    RENDER_FAILED = "render_failed"
    EXTRACT_FAILED = "extract_failed"
    CLASSIFIED = "classified"
    COMPLETED = "completed"


class Page(Base):
    __tablename__ = "pages"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False
    )
    url: Mapped[str] = mapped_column(String(2048), nullable=False, index=True)
    normalized_url: Mapped[str | None] = mapped_column(String(2048), nullable=True, index=True)
    canonical_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    final_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    path: Mapped[str] = mapped_column(String(2048), nullable=False)
    title: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    meta_description: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    status_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    content_type: Mapped[str | None] = mapped_column(String(256), nullable=True)
    processing_status: Mapped[str] = mapped_column(
        String(20), default=PageStatus.COMPLETED.value, nullable=False
    )
    raw_html: Mapped[str | None] = mapped_column(Text, nullable=True)
    extracted_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    page_classification: Mapped[str | None] = mapped_column(String(128), nullable=True)
    intent: Mapped[str | None] = mapped_column(String(32), nullable=True)
    funnel_stage: Mapped[str | None] = mapped_column(String(8), nullable=True)
    word_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    internal_links: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    external_links: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    headings: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    depth: Mapped[int] = mapped_column(Integer, default=0)
    crawled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    # ------------------------------------------------------------------
    # AI Readiness — v2 (spec Modules 1.1, 1.2, 5). All nullable: populated
    # by the rule-based ai_readiness pass after crawl/extract. NULL = not yet
    # computed. Zero API cost — pure HTML/text parsing.
    # ------------------------------------------------------------------

    # Schema markup detection (spec 1.1)
    schema_types_found: Mapped[list | None] = mapped_column(JSON, nullable=True)
    has_faq_schema: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    has_article_schema: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    has_howto_schema: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    has_breadcrumb_schema: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    has_product_schema: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    has_organization_schema: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    schema_errors: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Content structure analysis (spec 1.2)
    first_paragraph_text: Mapped[str | None] = mapped_column(String(512), nullable=True)
    first_paragraph_word_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    question_headings_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    has_answer_first_format: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    has_faq_section: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    has_h1: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    has_table: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    has_numbered_list: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    avg_section_word_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    has_author_byline: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    author_name: Mapped[str | None] = mapped_column(String(256), nullable=True)
    published_date: Mapped[str | None] = mapped_column(String(64), nullable=True)
    last_modified_date: Mapped[str | None] = mapped_column(String(64), nullable=True)
    outbound_authority_links: Mapped[int | None] = mapped_column(Integer, nullable=True)
    has_original_data: Mapped[bool | None] = mapped_column(Boolean, nullable=True)

    # AI Citability Score (spec 5.1) — rule-based 0-100, page-type aware.
    # score/band are NULL for excluded page types (band="not_applicable").
    citability_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    citability_band: Mapped[str | None] = mapped_column(String(24), nullable=True)
    citability_breakdown: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Which scoring rubric was applied (informational/commercial/navigational/
    # transactional/excluded) — drives which signals count and the UI explanation.
    citability_profile: Mapped[str | None] = mapped_column(String(24), nullable=True)

    # Zero-Click Risk (spec 12.1) — Phase 2, batched gpt-4.1-nano classification.
    # Nullable: NULL = not yet classified (e.g. Phase 2 disabled or LLM batch failed).
    zero_click_risk: Mapped[str | None] = mapped_column(String(8), nullable=True)
    zero_click_query_type: Mapped[str | None] = mapped_column(String(24), nullable=True)
    zero_click_reasoning: Mapped[str | None] = mapped_column(String(512), nullable=True)

    # Per-page citability fix plan (spec 5.2) — Phase 2, gpt-4.1-mini.
    # Stored as JSON: {fix_priority, estimated_lift, fixes: [...]}
    citability_fix_plan: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Page outline (Restructure v2 — Stage 1b). Ordered list of sections with a
    # one-sentence summary, built + cached lazily the first time a page is
    # restructured: [{idx, heading, level, summary}]. NULL = not yet built.
    page_outline: Mapped[list | None] = mapped_column(JSON, nullable=True)
    page_outline_generated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Page-identity embedding (Validation Gate Rule 3). Generated from a short
    # identity text (title + first paragraph + headings — NOT full body, per the
    # cost mandate), once at analyze time. NULL = not yet embedded; Rule 3 then
    # cannot run for this page.
    embedding: Mapped[list[float] | None] = mapped_column(Vector(PAGE_EMBEDDING_DIM), nullable=True)

    # Relationships
    website = relationship("Website", back_populates="pages")
    entities = relationship("Entity", back_populates="page", lazy="selectin")
    page_topics = relationship("PageTopic", back_populates="page", lazy="selectin")
    refresh_recommendations = relationship(
        "ContentRefreshRecommendation", back_populates="page", cascade="all, delete-orphan", lazy="noload"
    )
