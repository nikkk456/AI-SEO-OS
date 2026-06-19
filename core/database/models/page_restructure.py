import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class PageRestructure(Base):
    __tablename__ = "page_restructures"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    page_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("pages.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,   # one restructure record per page; re-generate overwrites
        index=True,
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )

    # Generation state
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="generating")
    # generating | ready | failed

    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Structured sections with fix annotations
    # List of:
    # {
    #   type: "introduction" | "heading_section" | "faq" | "conclusion" | "schema_note"
    #   heading: str | null
    #   content: str | null          # prose / markdown
    #   items: [{question, answer}]  # only for type=faq
    #   fix_applied: str | null      # e.g. "answer_first_opening", "faq_schema", "question_headings"
    #   fix_label: str | null        # e.g. "Answer-First Opening Added"
    #   fix_description: str | null
    # }
    restructured_sections: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Copy-paste JSON-LD for the page
    schema_jsonld: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Summary meta
    estimated_citability_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    estimated_word_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fixes_applied: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Page-type classification + intent from the LLM
    # {"page_type": str, "primary_intent": str, "skipped_fixes": [...], "estimated_citability_impact": str}
    restructure_meta: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Original page title for display
    page_title: Mapped[str | None] = mapped_column(String(512), nullable=True)
    page_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)

    model_used: Mapped[str | None] = mapped_column(String(64), nullable=True)
    generated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website")
