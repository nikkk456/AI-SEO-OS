"""
Admin panel security models.

  admin_users      — the privileged operators who can sign into /admin. Each row
                     holds a bcrypt password hash, a Fernet-encrypted TOTP secret
                     (2FA via Authenticator apps), hashed one-time backup codes,
                     and last-login telemetry. Credentials never appear in plain
                     text and the TOTP secret is decryptable only with
                     settings.admin_totp_enc_key (kept out of the DB).
  admin_login_logs — an append-only audit trail of every login attempt (success
                     or failure), with IP + user-agent, for forensics.

Admins are bootstrapped with scripts/seed_admin.py (no public enrolment route).
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database.base import Base


class AdminUser(Base):
    """A privileged operator with email + password + TOTP 2FA."""

    __tablename__ = "admin_users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    email: Mapped[str] = mapped_column(
        String(256), unique=True, nullable=False, index=True
    )
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)

    # Fernet-encrypted TOTP shared secret (base32 plaintext, encrypted at rest).
    # NULL until the admin completes enrolment.
    totp_secret: Mapped[str | None] = mapped_column(Text, nullable=True)
    totp_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default="false"
    )
    # One-time recovery codes, stored as a JSON list of bcrypt hashes. Each is
    # removed from the list once consumed. Used when the authenticator is lost.
    backup_codes: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Last successful login telemetry (shown in the admin UI).
    last_login_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_login_ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    last_login_ua: Mapped[str | None] = mapped_column(String(512), nullable=True)

    # Soft-disable an admin without deleting the audit trail / history.
    disabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default="false"
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AdminLoginLog(Base):
    """Append-only record of a single admin login attempt."""

    __tablename__ = "admin_login_logs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    # The email the attempt was made with (stored even when no admin matches, so
    # failed probes against unknown addresses are still recorded).
    email: Mapped[str] = mapped_column(String(256), nullable=False, index=True)
    # Resolved admin id when the email matched a real admin (else NULL).
    admin_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("admin_users.id", ondelete="SET NULL"),
        nullable=True,
    )
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(512), nullable=True)
    # success | bad_email | bad_password | bad_totp | locked | disabled
    outcome: Mapped[str] = mapped_column(String(24), nullable=False, index=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
