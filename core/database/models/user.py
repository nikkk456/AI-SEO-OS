import uuid
from datetime import datetime

from sqlalchemy import DateTime, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database.base import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    email: Mapped[str] = mapped_column(String(256), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    company_name: Mapped[str] = mapped_column(String(256), nullable=False)

    # Billing gate — an account is unusable (no crawl, no dashboard) until a
    # Razorpay subscription activates. See core/database/models/subscription.py.
    #   pending_payment — registered but mandate not yet authorised (default)
    #   active          — subscription live; dashboard + crawl unlocked
    #   past_due        — a renewal charge failed (subscription halted)
    #   cancelled       — subscription cancelled/expired
    subscription_status: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default="pending_payment"
    )
    # Chosen tier: starter | pro | agency (nullable until first checkout).
    plan_tier: Mapped[str | None] = mapped_column(String(24), nullable=True)

    # Set once the post-analysis welcome/congrats email has been sent, so the
    # pipeline never emails the same account twice (it can finish more than once
    # on re-crawls). NULL = not yet sent.
    welcome_email_sent_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
