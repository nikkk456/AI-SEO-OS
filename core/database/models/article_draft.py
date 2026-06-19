import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class ArticleDraft(Base):
    __tablename__ = "article_drafts"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    content_plan_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("content_plans.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,   # one draft per brief
        index=True,
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Generation state
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="generating"
    )  # generating | ready | failed
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    # SEO meta
    title_tag: Mapped[str | None] = mapped_column(String(512), nullable=True)
    meta_description: Mapped[str | None] = mapped_column(String(512), nullable=True)
    slug: Mapped[str | None] = mapped_column(String(256), nullable=True)
    estimated_word_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    estimated_citability_score: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Full article content as structured JSON
    # { h1, introduction, sections: [{heading, content}], faq: [{question,answer}],
    #   conclusion, author_note }
    article_content: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Ready-to-paste JSON-LD schema
    schema_jsonld: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Business-asset pipeline (Phases 2-5)
    # Phase 3 Call 1 — the audited outline the article was written from.
    outline: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Phase 2 — the assembled evidence (research_context) the LLM wrote from.
    research_context: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Phase 4 — deterministic post-generation audits (entity/question/structural/business).
    audit_report: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Phase 5 — composite publish gate + recommendation (publish | review | regenerate).
    publish_score: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    publish_recommendation: Mapped[str | None] = mapped_column(String(16), nullable=True)

    # Phase 6 — post-publish feedback loop.
    published_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    needs_refresh: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    refresh_reasons: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Audit trail
    model_used: Mapped[str | None] = mapped_column(String(64), nullable=True)
    generated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website")
