"""admin_security

Revision ID: e9f0a1b2c3d4
Revises: d8e9f0a1b2c3
Create Date: 2026-06-18

Hardened admin panel:
  - admin_users:      email + bcrypt password + Fernet-encrypted TOTP secret +
                      hashed backup codes + last-login telemetry.
  - admin_login_logs: append-only audit trail of every login attempt.
Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "e9f0a1b2c3d4"
down_revision: Union[str, None] = "d8e9f0a1b2c3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _tables(conn) -> set[str]:
    return set(inspect(conn).get_table_names())


def upgrade() -> None:
    conn = op.get_bind()
    existing = _tables(conn)

    if "admin_users" not in existing:
        op.create_table(
            "admin_users",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("email", sa.String(length=256), nullable=False, unique=True, index=True),
            sa.Column("password_hash", sa.String(length=256), nullable=False),
            sa.Column("totp_secret", sa.Text(), nullable=True),
            sa.Column("totp_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("backup_codes", postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_login_ip", sa.String(length=64), nullable=True),
            sa.Column("last_login_ua", sa.String(length=512), nullable=True),
            sa.Column("disabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )

    if "admin_login_logs" not in existing:
        op.create_table(
            "admin_login_logs",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("email", sa.String(length=256), nullable=False, index=True),
            sa.Column(
                "admin_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("admin_users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("ip", sa.String(length=64), nullable=True),
            sa.Column("user_agent", sa.String(length=512), nullable=True),
            sa.Column("outcome", sa.String(length=24), nullable=False, index=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), index=True),
        )


def downgrade() -> None:
    conn = op.get_bind()
    existing = _tables(conn)
    for table in ("admin_login_logs", "admin_users"):
        if table in existing:
            op.drop_table(table)
