"""organization_layer

Revision ID: 0a9e5d3c71bf
Revises: e9f0a1b2c3d4
Create Date: 2026-09-16

Phase 1 of AGENCY_MODE_BUILD_PLAN.md — introduce the Organization layer.

This migration is EXPAND + BACKFILL in one step, and every part of it is
additive and idempotent:

  expand    organizations, org_members, clients, org_invitations,
            org_usage_counters; plus nullable org_id/client_id/is_pitch on
            websites, org_id on subscriptions and crawl_jobs.

  backfill  every existing user gets a personal organization with themselves
            as owner, and their websites + subscriptions are pointed at it.

Nothing is dropped and nothing is made NOT NULL here. `websites.user_id`,
`users.plan_tier` and `users.subscription_status` all survive and keep being
dual-written, so this release can be rolled back without data loss. The
contract step (dropping them) is Migration C, a later release — see
AGENCY_MODE_BUILD_PLAN.md §13.

Safe to re-run: the backfill skips any user who already has an organization.
"""
from typing import Sequence, Union

import re
import uuid

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql


revision: str = "0a9e5d3c71bf"
down_revision: Union[str, None] = "e9f0a1b2c3d4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ---------------------------------------------------------------------------
# Introspection helpers — everything below is guarded by these so the migration
# can be run twice without error.
# ---------------------------------------------------------------------------

def _tables(conn) -> set[str]:
    return set(inspect(conn).get_table_names())


def _columns(conn, table: str) -> set[str]:
    if table not in _tables(conn):
        return set()
    return {c["name"] for c in inspect(conn).get_columns(table)}


def _indexes(conn, table: str) -> set[str]:
    if table not in _tables(conn):
        return set()
    return {i["name"] for i in inspect(conn).get_indexes(table)}


def _slugify(name: str, taken: set[str]) -> str:
    """A URL-safe, unique handle for an organization.

    Uniqueness matters more than beauty here: two customers called "Acme" must
    not collide, so a short random suffix is appended whenever the base slug is
    already taken.
    """
    base = re.sub(r"[^a-z0-9]+", "-", (name or "org").lower()).strip("-")[:40]
    if not base:
        base = "org"
    slug = base
    while slug in taken:
        slug = f"{base}-{uuid.uuid4().hex[:6]}"
    taken.add(slug)
    return slug


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    conn = op.get_bind()
    existing = _tables(conn)

    # ---- 1. New tables ----------------------------------------------------
    if "organizations" not in existing:
        op.create_table(
            "organizations",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("name", sa.String(length=256), nullable=False),
            sa.Column("slug", sa.String(length=64), nullable=False, unique=True),
            sa.Column("kind", sa.String(length=16), nullable=False,
                      server_default="personal"),
            sa.Column("plan_tier", sa.String(length=24), nullable=True),
            sa.Column("subscription_status", sa.String(length=24), nullable=False,
                      server_default="pending_payment"),
            sa.Column("brand_name", sa.String(length=128), nullable=True),
            sa.Column("brand_logo_url", sa.String(length=1024), nullable=True),
            sa.Column("brand_accent_hex", sa.String(length=9), nullable=True),
            sa.Column("brand_enabled", sa.Boolean(), nullable=False,
                      server_default=sa.text("false")),
            sa.Column("created_at", sa.DateTime(timezone=True),
                      server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True),
                      server_default=sa.func.now()),
        )
        op.create_index("ix_organizations_slug", "organizations", ["slug"])

    # clients must exist before org_members (which FKs to it).
    if "clients" not in existing:
        op.create_table(
            "clients",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("org_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("organizations.id", ondelete="CASCADE"),
                      nullable=False),
            sa.Column("name", sa.String(length=256), nullable=False),
            sa.Column("contact_email", sa.String(length=256), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True),
                      server_default=sa.func.now()),
        )
        op.create_index("ix_clients_org_id", "clients", ["org_id"])

    if "org_members" not in existing:
        op.create_table(
            "org_members",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("org_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("organizations.id", ondelete="CASCADE"),
                      nullable=False),
            sa.Column("user_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("role", sa.String(length=24), nullable=False),
            sa.Column("client_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("clients.id", ondelete="CASCADE"), nullable=True),
            sa.Column("status", sa.String(length=16), nullable=False,
                      server_default="active"),
            sa.Column("created_at", sa.DateTime(timezone=True),
                      server_default=sa.func.now()),
            sa.UniqueConstraint("org_id", "user_id", name="uq_org_member"),
        )
        op.create_index("ix_org_members_org_id", "org_members", ["org_id"])
        op.create_index("ix_org_members_user_id", "org_members", ["user_id"])
        op.create_index("ix_org_members_client_id", "org_members", ["client_id"])

    if "org_invitations" not in existing:
        op.create_table(
            "org_invitations",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("org_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("organizations.id", ondelete="CASCADE"),
                      nullable=False),
            sa.Column("email", sa.String(length=256), nullable=False),
            sa.Column("role", sa.String(length=24), nullable=False),
            sa.Column("client_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("clients.id", ondelete="CASCADE"), nullable=True),
            sa.Column("token_hash", sa.String(length=128), nullable=False, unique=True),
            sa.Column("invited_by", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True),
                      server_default=sa.func.now()),
        )
        op.create_index("ix_org_invitations_org_id", "org_invitations", ["org_id"])
        op.create_index("ix_org_invitations_email", "org_invitations", ["email"])
        op.create_index("ix_org_invitations_token_hash", "org_invitations", ["token_hash"])

    if "org_usage_counters" not in existing:
        op.create_table(
            "org_usage_counters",
            sa.Column("org_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("organizations.id", ondelete="CASCADE"),
                      primary_key=True),
            sa.Column("period_start", sa.Date(), primary_key=True),
            sa.Column("metric", sa.String(length=32), primary_key=True),
            sa.Column("used", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("updated_at", sa.DateTime(timezone=True),
                      server_default=sa.func.now()),
        )

    # ---- 2. New columns on existing tables --------------------------------
    website_cols = _columns(conn, "websites")
    if "org_id" not in website_cols:
        op.add_column("websites", sa.Column(
            "org_id", postgresql.UUID(as_uuid=True),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True,
        ))
    if "client_id" not in website_cols:
        op.add_column("websites", sa.Column(
            "client_id", postgresql.UUID(as_uuid=True),
            sa.ForeignKey("clients.id", ondelete="SET NULL"), nullable=True,
        ))
    if "is_pitch" not in website_cols:
        op.add_column("websites", sa.Column(
            "is_pitch", sa.Boolean(), nullable=False, server_default=sa.text("false"),
        ))
    if "ix_websites_org_id" not in _indexes(conn, "websites"):
        op.create_index("ix_websites_org_id", "websites", ["org_id"])
    if "ix_websites_client_id" not in _indexes(conn, "websites"):
        op.create_index("ix_websites_client_id", "websites", ["client_id"])

    if "org_id" not in _columns(conn, "subscriptions"):
        op.add_column("subscriptions", sa.Column(
            "org_id", postgresql.UUID(as_uuid=True),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True,
        ))
        op.create_index("ix_subscriptions_org_id", "subscriptions", ["org_id"])

    if "org_id" not in _columns(conn, "crawl_jobs"):
        # Intentionally NOT a foreign key: this is a denormalised copy used for
        # queue-fairness counting, and we never want a crawl-job insert to fail
        # on a referential check in that hot path.
        op.add_column("crawl_jobs", sa.Column(
            "org_id", postgresql.UUID(as_uuid=True), nullable=True,
        ))
        op.create_index("ix_crawl_jobs_org_id", "crawl_jobs", ["org_id"])

    # ---- 3. Backfill ------------------------------------------------------
    _backfill(conn)


def _backfill(conn) -> None:
    """Give every existing user a personal organization and move their data in.

    Idempotent: users who already have a membership are skipped, so a partial
    run can simply be repeated.
    """
    taken = {
        row[0] for row in conn.execute(sa.text("SELECT slug FROM organizations"))
    }

    users = conn.execute(sa.text("""
        SELECT u.id, u.company_name, u.email, u.plan_tier, u.subscription_status
        FROM users u
        WHERE NOT EXISTS (SELECT 1 FROM org_members m WHERE m.user_id = u.id)
        ORDER BY u.created_at
    """)).fetchall()

    created = 0
    for user_id, company_name, email, plan_tier, sub_status in users:
        org_id = uuid.uuid4()
        name = (company_name or email or "My workspace").strip()
        slug = _slugify(name, taken)

        conn.execute(
            sa.text("""
                INSERT INTO organizations
                    (id, name, slug, kind, plan_tier, subscription_status,
                     brand_enabled, created_at, updated_at)
                VALUES
                    (:id, :name, :slug, 'personal', :plan_tier, :sub_status,
                     false, now(), now())
            """),
            {"id": org_id, "name": name, "slug": slug,
             "plan_tier": plan_tier, "sub_status": sub_status or "pending_payment"},
        )
        conn.execute(
            sa.text("""
                INSERT INTO org_members (id, org_id, user_id, role, status, created_at)
                VALUES (:id, :org_id, :user_id, 'owner', 'active', now())
            """),
            {"id": uuid.uuid4(), "org_id": org_id, "user_id": user_id},
        )
        conn.execute(
            sa.text("UPDATE websites SET org_id = :org_id WHERE user_id = :user_id"),
            {"org_id": org_id, "user_id": user_id},
        )
        conn.execute(
            sa.text("UPDATE subscriptions SET org_id = :org_id WHERE user_id = :user_id"),
            {"org_id": org_id, "user_id": user_id},
        )
        created += 1

    # Stamp crawl_jobs with their website's org for the fairness counters.
    conn.execute(sa.text("""
        UPDATE crawl_jobs c
        SET org_id = w.org_id
        FROM websites w
        WHERE c.website_id = w.id AND c.org_id IS NULL AND w.org_id IS NOT NULL
    """))

    orphans = conn.execute(
        sa.text("SELECT count(*) FROM websites WHERE org_id IS NULL")
    ).scalar()

    print(f"[organization_layer] created {created} personal organizations")
    print(f"[organization_layer] websites still without an org: {orphans}")
    if orphans:
        # Websites whose owning user row was deleted (user_id was ON DELETE SET
        # NULL). They are unreachable by any customer and are left alone rather
        # than being invented an owner — flagged here so it is visible, not silent.
        print("[organization_layer] NOTE: those rows have no user_id — "
              "pre-existing orphans, not created by this migration.")


# ---------------------------------------------------------------------------
# Downgrade
# ---------------------------------------------------------------------------

def downgrade() -> None:
    """Fully reversible: nothing was dropped on the way up.

    Existing accounts keep working after a downgrade because websites.user_id,
    users.plan_tier and users.subscription_status were never removed.
    """
    conn = op.get_bind()

    for table, col, index in (
        ("crawl_jobs", "org_id", "ix_crawl_jobs_org_id"),
        ("subscriptions", "org_id", "ix_subscriptions_org_id"),
    ):
        if col in _columns(conn, table):
            if index in _indexes(conn, table):
                op.drop_index(index, table_name=table)
            op.drop_column(table, col)

    for index in ("ix_websites_org_id", "ix_websites_client_id"):
        if index in _indexes(conn, "websites"):
            op.drop_index(index, table_name="websites")
    for col in ("is_pitch", "client_id", "org_id"):
        if col in _columns(conn, "websites"):
            op.drop_column("websites", col)

    existing = _tables(conn)
    for table in ("org_usage_counters", "org_invitations", "org_members",
                  "clients", "organizations"):
        if table in existing:
            op.drop_table(table)
