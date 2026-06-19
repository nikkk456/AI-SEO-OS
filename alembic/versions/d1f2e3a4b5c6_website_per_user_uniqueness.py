"""websites: per-user domain uniqueness (fix cross-tenant data inheritance)

Revision ID: d1f2e3a4b5c6
Revises: f9e8d7c6b5a4
Create Date: 2026-06-15

The global UNIQUE(domain) constraint forced one website row per domain across
ALL users, so registration "claimed" an existing row by domain — letting a new
account inherit a prior occupant's crawl data, recommendations and GSC tokens.

Swap it for UNIQUE(domain, user_id): each user gets a fully isolated website
row, and two customers may legitimately analyse the same domain. A plain
(non-unique) index on domain is kept for lookups.
"""

from typing import Union

from alembic import op
import sqlalchemy as sa


revision: str = "d1f2e3a4b5c6"
down_revision: Union[str, None] = "f9e8d7c6b5a4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    existing = {c["name"] for c in inspector.get_indexes("websites")}
    uniques = {c["name"] for c in inspector.get_unique_constraints("websites")}

    # Drop the old global-unique on domain (it may exist as a unique index named
    # ix_websites_domain, or as a named unique constraint — handle both).
    if "ix_websites_domain" in existing:
        op.drop_index("ix_websites_domain", table_name="websites")
    if "websites_domain_key" in uniques:
        op.drop_constraint("websites_domain_key", "websites", type_="unique")

    # Add the per-user composite unique constraint (idempotent).
    if "uq_website_domain_user" not in uniques:
        op.create_unique_constraint(
            "uq_website_domain_user", "websites", ["domain", "user_id"]
        )

    # Keep a plain index on domain for domain-based lookups.
    existing = {c["name"] for c in inspector.get_indexes("websites")}
    if "ix_websites_domain" not in existing:
        op.create_index("ix_websites_domain", "websites", ["domain"], unique=False)


def downgrade() -> None:
    op.drop_constraint("uq_website_domain_user", "websites", type_="unique")
    op.drop_index("ix_websites_domain", table_name="websites")
    op.create_index("ix_websites_domain", "websites", ["domain"], unique=True)
