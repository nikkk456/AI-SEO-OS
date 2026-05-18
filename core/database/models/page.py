import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import ForeignKey

from core.database.base import Base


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

    # Relationships
    website = relationship("Website", back_populates="pages")
    content_chunks = relationship("ContentChunk", back_populates="page", lazy="selectin")
    entities = relationship("Entity", back_populates="page", lazy="selectin")
    page_topics = relationship("PageTopic", back_populates="page", lazy="selectin")
    refresh_recommendations = relationship(
        "ContentRefreshRecommendation", back_populates="page", cascade="all, delete-orphan", lazy="noload"
    )
