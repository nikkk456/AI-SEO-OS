"""
Seed (or remove) a loginable DEMO agency for trying out agency mode locally.

    docker compose exec api python scripts/seed_demo_agency.py            # create / reset
    docker compose exec api python scripts/seed_demo_agency.py --remove   # delete it

Creates "Brightwave Digital" on the `agency_pro` plan with:
  - an owner login (credentials printed at the end)
  - three client folders, each with one website
  - one Pitch Mode prospect site
  - two analysis snapshots per client site, so the portfolio shows real-looking
    scores, 30-day deltas and a score-drop alert
  - one failed crawl, so the attention feed has a "crawl failed" item

What it does NOT create: crawled pages, gaps, strategy or AI-visibility runs.
The demo sites use reserved `.example` domains that cannot be crawled, so the
portfolio screen is fully populated but opening an individual client site shows
an empty dashboard. That is expected — the per-site dashboard needs a real
crawl. Everything this script creates is removed again by `--remove`.

DEV ONLY. Refuses to run when APP_ENV is production.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import datetime, timedelta, timezone

import bcrypt
from sqlalchemy import delete, select

from core.config import settings
from core.database.models import (
    AnalysisSnapshot,
    Client,
    CrawlJob,
    CrawlStatus,
    KIND_AGENCY,
    OrgInvitation,
    OrgMember,
    Organization,
    ROLE_CLIENT_VIEWER,
    ROLE_OWNER,
    ROLE_STRATEGIST,
    User,
    Website,
)
from core.database.session import async_session_factory

ORG_SLUG = "brightwave-demo"
ORG_NAME = "Brightwave Digital"
OWNER_EMAIL = "owner@brightwave-demo.com"
OWNER_PASSWORD = "Agency@Demo2026"
# A second, lower-privileged login so role differences can be seen without
# running the invitation flow first.
STAFF_EMAIL = "strategist@brightwave-demo.com"
STAFF_PASSWORD = "Staff@Demo2026"
# The agency's CLIENT, to see the white-labelled read-only portal (Phase 6)
# without running the invite flow. Pinned to the first client folder.
VIEWER_EMAIL = "client@brightwave-demo.com"
VIEWER_PASSWORD = "Client@Demo2026"
# Demo white-label, switched on so the portal shows the agency's look at once.
BRAND_NAME = "Brightwave"
BRAND_ACCENT = "#7c3aed"
PLAN = "agency_pro"

# (client name, domain, previous score, latest score, crawl status)
CLIENTS = [
    ("Kapoor Jewellers", "kapoorjewellers.example", 61.0, 72.5, CrawlStatus.COMPLETED),
    ("Nova Fitness", "novafitness.example", 78.0, 69.0, CrawlStatus.COMPLETED),
    ("Greenleaf Organics", "greenleaforganics.example", 44.0, 47.5, CrawlStatus.FAILED),
]
PITCH_DOMAIN = "prospect-hotel.example"


async def remove() -> int:
    """Delete the demo agency and everyone who joined it.

    Deleting only the two seeded logins is not enough: anyone invited while
    testing (they get a random address) would be left as a User row with no
    membership — an orphan the org-integrity test rightly fails on. So every
    member of the org is collected BEFORE the memberships are dropped, and any
    of them with no other organization is removed too.
    """
    async with async_session_factory() as s:
        org = (await s.execute(
            select(Organization).where(Organization.slug == ORG_SLUG)
        )).scalar_one_or_none()

        member_ids: list = []
        if org:
            member_ids = list((await s.execute(
                select(OrgMember.user_id).where(OrgMember.org_id == org.id)
            )).scalars().all())

            site_ids = (await s.execute(
                select(Website.id).where(Website.org_id == org.id)
            )).scalars().all()
            if site_ids:
                await s.execute(delete(AnalysisSnapshot).where(AnalysisSnapshot.website_id.in_(site_ids)))
                await s.execute(delete(CrawlJob).where(CrawlJob.website_id.in_(site_ids)))
                await s.execute(delete(Website).where(Website.id.in_(site_ids)))
            await s.execute(delete(OrgInvitation).where(OrgInvitation.org_id == org.id))
            await s.execute(delete(OrgMember).where(OrgMember.org_id == org.id))
            await s.execute(delete(Client).where(Client.org_id == org.id))
            await s.execute(delete(Organization).where(Organization.id == org.id))
            await s.flush()

        # Former members who now belong to nothing, plus the seeded logins.
        orphans = []
        for user_id in member_ids:
            still_a_member = (await s.execute(
                select(OrgMember.id).where(OrgMember.user_id == user_id).limit(1)
            )).scalar_one_or_none()
            if still_a_member is None:
                orphans.append(user_id)
        if orphans:
            await s.execute(delete(Website).where(Website.user_id.in_(orphans)))
            await s.execute(delete(User).where(User.id.in_(orphans)))
        await s.execute(delete(User).where(User.email.in_([OWNER_EMAIL, STAFF_EMAIL, VIEWER_EMAIL])))
        await s.commit()
    return 1 if org else 0


async def seed() -> None:
    await remove()  # always start clean so re-running resets the demo
    now = datetime.now(timezone.utc)

    async with async_session_factory() as s:
        org = Organization(
            name=ORG_NAME, slug=ORG_SLUG, kind=KIND_AGENCY,
            plan_tier=PLAN, subscription_status="active",
            brand_name=BRAND_NAME, brand_accent_hex=BRAND_ACCENT, brand_enabled=True,
        )
        s.add(org)
        await s.flush()

        owner = User(
            email=OWNER_EMAIL,
            password_hash=bcrypt.hashpw(OWNER_PASSWORD.encode(), bcrypt.gensalt()).decode(),
            company_name=ORG_NAME,
            # Dual-written copy of the org's plan (see modules/accounts/orgs.set_plan).
            plan_tier=PLAN,
            subscription_status="active",
        )
        s.add(owner)
        await s.flush()
        s.add(OrgMember(org_id=org.id, user_id=owner.id, role=ROLE_OWNER, status="active"))

        staff = User(
            email=STAFF_EMAIL,
            password_hash=bcrypt.hashpw(STAFF_PASSWORD.encode(), bcrypt.gensalt()).decode(),
            company_name=ORG_NAME,
            plan_tier=PLAN,
            subscription_status="active",
        )
        s.add(staff)
        await s.flush()
        s.add(OrgMember(org_id=org.id, user_id=staff.id,
                        role=ROLE_STRATEGIST, status="active"))

        first_client_id = None
        for name, domain, before, after, crawl_status in CLIENTS:
            client = Client(org_id=org.id, name=name, contact_email=f"marketing@{domain}")
            s.add(client)
            await s.flush()
            first_client_id = first_client_id or client.id

            site = Website(
                domain=domain, root_url=f"https://{domain}",
                org_id=org.id, client_id=client.id, user_id=owner.id,
            )
            s.add(site)
            await s.flush()

            for when, score in ((now - timedelta(days=30), before), (now - timedelta(days=2), after)):
                s.add(AnalysisSnapshot(
                    website_id=site.id,
                    snapshot_type="baseline" if score == before else "update",
                    captured_at=when,
                    metrics={
                        "avg_citability_score": score,
                        "eeat_score": int(score) - 5,
                        "total_pages_scored": 40,
                    },
                ))

            s.add(CrawlJob(
                website_id=site.id, org_id=org.id, status=crawl_status,
                trigger="auto", total_pages_found=40,
                total_pages_crawled=40 if crawl_status == CrawlStatus.COMPLETED else 0,
                completed_at=now - timedelta(days=2),
                error_message="Demo: site unreachable" if crawl_status == CrawlStatus.FAILED else None,
            ))

        viewer = User(
            email=VIEWER_EMAIL,
            password_hash=bcrypt.hashpw(VIEWER_PASSWORD.encode(), bcrypt.gensalt()).decode(),
            company_name=CLIENTS[0][0],
            # A client viewer has no plan of their own — the org's governs.
            subscription_status="active",
        )
        s.add(viewer)
        await s.flush()
        s.add(OrgMember(org_id=org.id, user_id=viewer.id, role=ROLE_CLIENT_VIEWER,
                        client_id=first_client_id, status="active"))

        s.add(Website(
            domain=PITCH_DOMAIN, root_url=f"https://{PITCH_DOMAIN}",
            org_id=org.id, user_id=owner.id, is_pitch=True,
        ))
        await s.commit()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    parser.add_argument("--remove", action="store_true", help="delete the demo agency")
    args = parser.parse_args()

    if (settings.app_env or "").lower() in {"prod", "production"}:
        sys.exit("Refusing to seed demo data in production.")

    if args.remove:
        found = asyncio.run(remove())
        print("Demo agency removed." if found else "No demo agency to remove.")
        return

    asyncio.run(seed())
    print()
    print("Demo agency ready")
    print("-----------------")
    print(f"  Organization : {ORG_NAME}  (plan: {PLAN})")
    print()
    print("  OWNER  (full access: invite, change roles, billing)")
    print(f"    email    : {OWNER_EMAIL}")
    print(f"    password : {OWNER_PASSWORD}")
    print()
    print("  STRATEGIST  (does the work; cannot manage people)")
    print(f"    email    : {STAFF_EMAIL}")
    print(f"    password : {STAFF_PASSWORD}")
    print()
    print(f"  CLIENT VIEWER  (read-only portal for {CLIENTS[0][0]}, white-labelled)")
    print(f"    email    : {VIEWER_EMAIL}")
    print(f"    password : {VIEWER_PASSWORD}")
    print()
    print("  Sign in at   : http://localhost:5173/auth  -> lands on /agency")
    print()
    print("  Remove with  : docker compose exec api python scripts/seed_demo_agency.py --remove")


if __name__ == "__main__":
    main()
