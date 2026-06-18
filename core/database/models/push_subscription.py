import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class PushSubscription(Base):
    """A browser Web Push subscription for a user.

    One row per (browser, device) the user enabled notifications on — a single
    account can have several (laptop Chrome, phone, etc.). `endpoint` is the push
    service URL the browser handed us and is globally unique, so we upsert on it:
    re-subscribing from the same browser refreshes the keys instead of stacking
    duplicates. Dead subscriptions (push service returns 404/410) are pruned by
    the sender, so this table self-heals.
    """

    __tablename__ = "push_subscriptions"
    __table_args__ = (
        UniqueConstraint("endpoint", name="uq_push_subscription_endpoint"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    # The push service endpoint URL (browser-supplied, globally unique — see
    # the named UniqueConstraint above, which the subscribe upsert targets).
    endpoint: Mapped[str] = mapped_column(Text, nullable=False)
    # Encryption keys from the browser's PushSubscription (base64url).
    p256dh: Mapped[str] = mapped_column(String(256), nullable=False)
    auth: Mapped[str] = mapped_column(String(256), nullable=False)
    user_agent: Mapped[str | None] = mapped_column(String(256), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    last_used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    user = relationship("User")
