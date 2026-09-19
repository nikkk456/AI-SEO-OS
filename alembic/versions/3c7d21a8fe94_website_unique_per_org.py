"""website_unique_per_org

Revision ID: 3c7d21a8fe94
Revises: 0a9e5d3c71bf
Create Date: 2026-09-18

Move the website uniqueness rule from (domain, user_id) to (domain, org_id).

The old constraint predates organizations and is now wrong in both directions:

  * **Too strict.** A person can belong to several organizations — their own
    account plus any agency that invited them. With the old rule, the same
    person adding `example.com` in two different organizations hit a unique
    violation (a 500), even though those are two separate customers' data.

  * **About to vanish.** `websites.user_id` is deprecated and dropped in
    Migration C, which would take the only uniqueness guarantee with it.

The rule the product actually wants: two different accounts may each analyse
the same website — agencies routinely audit a domain a previous agency already
tracked — but one account must not hold it twice.

Rows with a NULL org_id are unaffected: Postgres treats NULLs as distinct in a
unique index, so pre-backfill leftovers cannot collide. Idempotent.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision: str = "3c7d21a8fe94"
down_revision: Union[str, None] = "0a9e5d3c71bf"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_OLD = "uq_website_domain_user"
_NEW = "uq_website_domain_org"


def _constraints(conn) -> set[str]:
    return {c["name"] for c in inspect(conn).get_unique_constraints("websites")}


def upgrade() -> None:
    conn = op.get_bind()

    # Refuse rather than silently dropping rows if the new rule is already
    # violated — that would mean two sites in one org share a domain, and only
    # a human can decide which one's analysis to keep.
    dupes = conn.execute(sa.text("""
        SELECT domain, org_id, count(*) AS n
        FROM websites
        WHERE org_id IS NOT NULL
        GROUP BY domain, org_id
        HAVING count(*) > 1
    """)).fetchall()
    if dupes:
        raise RuntimeError(
            "Cannot add uq_website_domain_org — these (domain, org) pairs are "
            f"duplicated and must be merged first: {[(d, str(o), n) for d, o, n in dupes]}"
        )

    existing = _constraints(conn)
    if _OLD in existing:
        op.drop_constraint(_OLD, "websites", type_="unique")
    if _NEW not in existing:
        op.create_unique_constraint(_NEW, "websites", ["domain", "org_id"])


def downgrade() -> None:
    conn = op.get_bind()
    existing = _constraints(conn)
    if _NEW in existing:
        op.drop_constraint(_NEW, "websites", type_="unique")
    if _OLD not in existing:
        op.create_unique_constraint(_OLD, "websites", ["domain", "user_id"])
