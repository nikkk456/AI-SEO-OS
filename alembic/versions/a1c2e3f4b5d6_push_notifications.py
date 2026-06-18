"""web push: push_subscriptions table + crawl_jobs.notified_at

Revision ID: a1c2e3f4b5d6
Revises: f3b4c5d6e7a8
Create Date: 2026-06-16

Adds the storage for "your analysis is ready" Web Push notifications:

  * push_subscriptions — one row per browser/device a user enabled push on.
    `endpoint` is globally unique (we upsert on it). ON DELETE CASCADE so a
    deleted account drops its subscriptions.
  * crawl_jobs.notified_at — per-run guard so each pipeline run notifies exactly
    once (re-crawls notify again; the per-account welcome guard could not).

Both steps are idempotent (existence-checked) so a partial run can be re-applied.
"""

from typing import Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "a1c2e3f4b5d6"
down_revision: Union[str, None] = "f3b4c5d6e7a8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    if "push_subscriptions" not in inspector.get_table_names():
        op.create_table(
            "push_subscriptions",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                "user_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("endpoint", sa.Text(), nullable=False),
            sa.Column("p256dh", sa.String(length=256), nullable=False),
            sa.Column("auth", sa.String(length=256), nullable=False),
            sa.Column("user_agent", sa.String(length=256), nullable=True),
            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                server_default=sa.func.now(),
                nullable=False,
            ),
            sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
            sa.UniqueConstraint("endpoint", name="uq_push_subscription_endpoint"),
        )
        op.create_index(
            "ix_push_subscriptions_user_id", "push_subscriptions", ["user_id"]
        )

    cols = {c["name"] for c in inspector.get_columns("crawl_jobs")}
    if "notified_at" not in cols:
        op.add_column(
            "crawl_jobs",
            sa.Column("notified_at", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    op.drop_column("crawl_jobs", "notified_at")
    op.drop_index("ix_push_subscriptions_user_id", table_name="push_subscriptions")
    op.drop_table("push_subscriptions")
