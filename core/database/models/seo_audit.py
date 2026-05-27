import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class PageAuditResult(Base):
    __tablename__ = "page_audit_results"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    page_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("pages.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )

    # Scores 0–100
    seo_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    performance_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    accessibility_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    best_practices_score: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # [{check_id, title, severity, current_value, details}]
    failed_checks: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # [{check_id, title, current_html, fix_html, explanation, impact}]
    ai_fixes: Mapped[list | None] = mapped_column(JSON, nullable=True)

    psi_audited: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    ai_fixes_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending"
    )  # pending | completed | failed

    audited_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", foreign_keys=[website_id])
    page = relationship("Page", foreign_keys=[page_id])


class WebsiteSeoAuditSummary(Base):
    __tablename__ = "website_seo_audit_summaries"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False, unique=True, index=True,
    )

    pages_audited: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    pages_with_issues: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    avg_seo_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    critical_issues_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    high_issues_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    # [{check_id, title, severity, affected_pages}]
    top_issues: Mapped[list | None] = mapped_column(JSON, nullable=True)

    ai_site_summary: Mapped[str | None] = mapped_column(Text, nullable=True)

    computed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", foreign_keys=[website_id])
