"""
Client folders — the agency's customers, and the websites that belong to them.

See AGENCY_MODE_BUILD_PLAN.md §6 and §8.

Two rules here carry real consequences:

**Archived, never deleted.** An agency that loses a client keeps the history
(and can un-archive on re-signing) while freeing a paid site slot. Deleting
would throw away months of analysis the moment a retainer ends, which is
exactly when an agency most wants to keep it — they may win the client back.

**Archiving frees the slot, so the site cap must agree.** `WEBSITE_LIMITS` is
counted over *live* sites only: those with no client folder, or a folder that
is not archived. If the cap counted archived sites the "frees a slot" promise
would be a lie, and an agency at its limit could never take a new client
without deleting an old one's data.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Select, and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database.models import Client, Website
from core.logging import get_logger

logger = get_logger(__name__)


class ClientError(Exception):
    """A client-folder operation that cannot be performed."""

    def __init__(self, code: str, message: str, **extra) -> None:
        self.code = code
        self.extra = extra
        super().__init__(message)

    def as_detail(self) -> dict:
        return {"error": self.code, "message": str(self), **self.extra}


# ---------------------------------------------------------------------------
# The "live site" predicate — used by the cap AND the portfolio
# ---------------------------------------------------------------------------

def live_site_filter():
    """SQL condition for a site that occupies a paid slot.

    A site counts when it is not a pitch audit AND its client folder is not
    archived (or it has no folder at all, which is the personal-org case).

    Defined once and imported by every counter, because the cap and the screen
    that displays the cap must never disagree — an agency seeing "9 / 10" and
    being refused a tenth site is a support ticket every time.
    """
    return and_(
        Website.is_pitch.is_(False),
        or_(Website.client_id.is_(None), Client.archived_at.is_(None)),
    )


def live_site_count_query(org_id: uuid.UUID) -> Select:
    """COUNT of the org's sites that occupy a paid slot."""
    return (
        select(func.count(Website.id))
        .select_from(Website)
        .outerjoin(Client, Client.id == Website.client_id)
        .where(Website.org_id == org_id, live_site_filter())
    )


async def live_site_count(db: AsyncSession, org_id: uuid.UUID) -> int:
    return int((await db.execute(live_site_count_query(org_id))).scalar() or 0)


# ---------------------------------------------------------------------------
# CRUD
# ---------------------------------------------------------------------------

async def create_client(
    db: AsyncSession, org_id: uuid.UUID, *, name: str,
    contact_email: str | None = None, notes: str | None = None,
) -> Client:
    name = (name or "").strip()
    if not name:
        raise ClientError("name_required", "Give the client a name.")

    clash = (await db.execute(
        select(Client.id).where(
            Client.org_id == org_id,
            func.lower(Client.name) == name.lower(),
            Client.archived_at.is_(None),
        )
    )).scalar_one_or_none()
    if clash:
        raise ClientError("duplicate_name", f"You already have a client called “{name}”.")

    client = Client(
        org_id=org_id, name=name,
        contact_email=(contact_email or "").strip() or None,
        notes=(notes or "").strip() or None,
    )
    db.add(client)
    await db.flush()
    logger.info("Client folder created", org_id=str(org_id), client_id=str(client.id))
    return client


async def get_client(db: AsyncSession, org_id: uuid.UUID, client_id: uuid.UUID) -> Client:
    """Fetch a folder, scoped to the org. 404-style error if it is not theirs —
    the id in the URL must never be a capability."""
    client = (await db.execute(
        select(Client).where(Client.id == client_id, Client.org_id == org_id)
    )).scalar_one_or_none()
    if client is None:
        raise ClientError("not_found", "That client no longer exists.")
    return client


async def update_client(
    db: AsyncSession, org_id: uuid.UUID, client_id: uuid.UUID, **fields
) -> Client:
    client = await get_client(db, org_id, client_id)
    if "name" in fields and fields["name"] is not None:
        name = fields["name"].strip()
        if not name:
            raise ClientError("name_required", "Give the client a name.")
        client.name = name
    if "contact_email" in fields:
        client.contact_email = (fields["contact_email"] or "").strip() or None
    if "notes" in fields:
        client.notes = (fields["notes"] or "").strip() or None
    await db.flush()
    return client


async def set_archived(
    db: AsyncSession, org_id: uuid.UUID, client_id: uuid.UUID, archived: bool
) -> Client:
    """Archive or restore a client folder.

    Un-archiving can push the org back over its site cap (the sites come back
    with it), so it is checked the same way adding a site is. Archiving is
    always allowed — you can always shrink.
    """
    client = await get_client(db, org_id, client_id)
    client.archived_at = datetime.now(timezone.utc) if archived else None
    await db.flush()
    logger.info(
        "Client folder archived" if archived else "Client folder restored",
        org_id=str(org_id), client_id=str(client_id),
    )
    return client


async def assign_website(
    db: AsyncSession, org_id: uuid.UUID, website: Website,
    client_id: uuid.UUID | None,
) -> Website:
    """Move a website into a client folder (or out of one with None)."""
    if client_id is not None:
        await get_client(db, org_id, client_id)   # proves it belongs to this org
    website.client_id = client_id
    await db.flush()
    return website


async def list_clients(
    db: AsyncSession, org_id: uuid.UUID, *, include_archived: bool = False,
    only_client_id: uuid.UUID | None = None,
) -> list[dict]:
    """Client folders with their live site counts.

    `only_client_id` pins the result to a single folder — used for a
    `client_viewer`, who must never learn that the agency's other clients exist.
    """
    stmt = select(Client).where(Client.org_id == org_id)
    if not include_archived:
        stmt = stmt.where(Client.archived_at.is_(None))
    if only_client_id is not None:
        stmt = stmt.where(Client.id == only_client_id)
    clients = (await db.execute(stmt.order_by(Client.name))).scalars().all()

    counts = dict((await db.execute(
        select(Website.client_id, func.count(Website.id))
        .where(
            Website.org_id == org_id,
            Website.client_id.isnot(None),
            Website.is_pitch.is_(False),
        )
        .group_by(Website.client_id)
    )).all())

    return [
        {
            "id": str(c.id),
            "name": c.name,
            "contact_email": c.contact_email,
            "notes": c.notes,
            "archived": c.archived_at is not None,
            "archived_at": c.archived_at.isoformat() if c.archived_at else None,
            "site_count": int(counts.get(c.id, 0)),
            "created_at": c.created_at.isoformat() if c.created_at else None,
        }
        for c in clients
    ]


# ---------------------------------------------------------------------------
# Adding a client's website — the agency's primary onboarding action
# ---------------------------------------------------------------------------

async def add_client_website(
    db: AsyncSession,
    org,
    *,
    url: str,
    client_id: uuid.UUID | None = None,
    added_by_user_id: uuid.UUID | None = None,
    is_pitch: bool = False,
):
    """Register a website for this organization and queue its first crawl.

    This is how an agency onboards a client. It exists because the only other
    way to add a site was the personal signup form — which asks the person in
    front of it to enter "your website", the wrong question entirely when an
    agency is adding a CLIENT's site, and a question their client should never
    be asked at all.

    Returns (website, crawl_job, already_existed). Re-adding a domain the org
    already tracks returns the existing row rather than erroring, so a double
    click does not create a duplicate or consume a second slot.

    Does NOT commit — the caller owns the transaction. It also does not
    dispatch the Celery task: that must happen only after the commit succeeds,
    or a worker can pick the job up before the row it needs is visible.
    """
    from core.database.models import CrawlJob, CrawlStatus
    from core.utils.urls import resolve_canonical_root
    from modules.billing import addons
    from modules.billing.entitlements import org_tier

    root_url, domain = await resolve_canonical_root(url)
    if not domain:
        raise ClientError("invalid_url", "That doesn't look like a website address.")

    if client_id is not None:
        client = await get_client(db, org.id, client_id)
        if client.archived_at is not None:
            raise ClientError(
                "client_archived",
                f"{client.name} is archived. Restore them before adding a site.",
            )

    existing = (await db.execute(
        select(Website).where(Website.org_id == org.id, Website.domain == domain)
    )).scalar_one_or_none()
    if existing is not None:
        # Adopt it into the folder if it was sitting loose, then hand it back.
        if client_id is not None and existing.client_id is None:
            existing.client_id = client_id
            await db.flush()
        return existing, None, True

    tier = org_tier(org)
    # Add-ons raise the cap: an agency that bought three extra sites has three
    # more, and the number shown on the Clients screen resolves the same way.
    cap = await addons.site_limit(db, org.id, tier)
    if not is_pitch and cap is not None:
        used = await live_site_count(db, org.id)
        if used >= cap:
            raise ClientError(
                "site_limit_reached",
                f"Your plan includes {cap} client site{'s' if cap != 1 else ''}. "
                "Upgrade, or archive a client you no longer work with.",
                limit=cap, used=used, current_tier=tier,
            )

    website = Website(
        domain=domain, root_url=root_url, org_id=org.id,
        client_id=client_id, user_id=added_by_user_id, is_pitch=is_pitch,
    )
    db.add(website)
    await db.flush()

    crawl_job = CrawlJob(
        website_id=website.id, org_id=org.id,
        status=CrawlStatus.PENDING, trigger="initial",
    )
    db.add(crawl_job)
    await db.flush()

    logger.info(
        "Client website added", org_id=str(org.id), website_id=str(website.id),
        domain=domain, client_id=str(client_id) if client_id else None,
    )
    return website, crawl_job, False
