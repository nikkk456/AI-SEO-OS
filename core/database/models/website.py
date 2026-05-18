import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class Website(Base):
    __tablename__ = "websites"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    domain: Mapped[str] = mapped_column(String(512), unique=True, nullable=False, index=True)
    root_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Relationships — Phase 1 & 2
    crawl_jobs = relationship("CrawlJob", back_populates="website", lazy="selectin")
    pages = relationship("Page", back_populates="website", lazy="selectin")
    business_understanding = relationship(
        "BusinessUnderstanding", back_populates="website", uselist=False, lazy="selectin"
    )
    entities = relationship("Entity", back_populates="website", lazy="selectin")
    topics = relationship("Topic", back_populates="website", cascade="all, delete-orphan", lazy="selectin")

    # Relationships — Phase 3
    topical_authority_scores = relationship(
        "TopicalAuthorityScore", back_populates="website", cascade="all, delete-orphan", lazy="noload"
    )
    content_gaps = relationship(
        "ContentGap", back_populates="website", cascade="all, delete-orphan", lazy="noload"
    )
    seo_recommendations = relationship(
        "SeoRecommendation", back_populates="website", cascade="all, delete-orphan", lazy="noload"
    )
    content_plans = relationship(
        "ContentPlan", back_populates="website", cascade="all, delete-orphan", lazy="noload"
    )
