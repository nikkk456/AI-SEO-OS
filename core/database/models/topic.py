import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class Topic(Base):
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
