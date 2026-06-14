"""
AI Visibility tracker models.

The tracker asks real AI answer engines (Perplexity Sonar, OpenAI web search,
Tavily retrieval layer) the questions this business's buyers actually ask, and
records who got cited. Unlike the citability score (on-page readiness, an
input), these tables hold MEASURED outcomes — the ground truth of whether AI
engines know and cite this site today.

Three tables:
  ai_visibility_queries — the stable per-website query panel. Kept stable
                          across runs so the trend is comparable run-to-run.
  ai_visibility_runs    — one row per tracking run, with all aggregates the
                          dashboard needs (share of voice, leaderboard, ...).
  ai_visibility_results — one row per (query × engine) answer, with the
                          ordered citation list as evidence.
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class AIVisibilityQuery(Base):
    """One question in the website's visibility panel (asked every run)."""

    __tablename__ = "ai_visibility_queries"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    query_text: Mapped[str] = mapped_column(Text, nullable=False)
    # brand — does AI know this brand? | category — "best X" buyer queries
    # informational — topic questions   | comparison — "X vs Y" queries
    category: Mapped[str] = mapped_column(String(24), nullable=False, default="informational")
    # Where the query came from: brand_probe | business_profile | topic | llm
    source: Mapped[str] = mapped_column(String(24), nullable=False, default="llm")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", foreign_keys=[website_id])


class AIVisibilityRun(Base):
    """One tracking run: aggregates over every (query × engine) answer."""

    __tablename__ = "ai_visibility_runs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="running")

    # Engine names that actually ran (depends on which API keys are configured).
    engines: Mapped[list | None] = mapped_column(JSON, nullable=True)

    queries_total: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Queries where AT LEAST ONE engine cited this site.
    queries_cited: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # % of all (query × engine) answers that cited this site.
    share_of_voice: Mapped[float | None] = mapped_column(Float, nullable=True)
    # Did any engine show it knows the brand (brand-probe queries)?
    brand_recognized: Mapped[bool | None] = mapped_column(Boolean, nullable=True)

    # [{domain, citations, queries, is_competitor, sample_url}] — who AI cites
    # instead, ranked by citation count. The single most actionable artifact.
    competitor_leaderboard: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # {engine: {answers, cited, brand_mentions, failed}}
    engine_breakdown: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # {category: {queries, cited}}
    category_breakdown: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # LLM action plan derived from the MEASURED results (off-page focus).
    recommendations: Mapped[list | None] = mapped_column(JSON, nullable=True)

    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    website = relationship("Website", foreign_keys=[website_id])


class AIVisibilityResult(Base):
    """One engine's answer to one query — the citation evidence."""

    __tablename__ = "ai_visibility_results"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("ai_visibility_runs.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    query_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("ai_visibility_queries.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    # perplexity | openai_search | tavily
    engine: Mapped[str] = mapped_column(String(24), nullable=False)

    answer_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    our_domain_cited: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # 1-based position of our domain in the engine's citation list.
    cite_position: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Brand named in the answer text without a citation — weaker but real signal.
    brand_mentioned: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Ordered [{domain, url}] exactly as the engine returned them.
    citations: Mapped[list | None] = mapped_column(JSON, nullable=True)

    error: Mapped[str | None] = mapped_column(String(512), nullable=True)
    checked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    run = relationship("AIVisibilityRun", foreign_keys=[run_id])
    query = relationship("AIVisibilityQuery", foreign_keys=[query_id])
