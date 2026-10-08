"""
Manually trigger a full re-crawl of a website — the same job the UI/beat fires.

Free-tier accounts have no re-crawl button in the product, but the underlying
Celery job is tier-agnostic. This script looks a site up by domain, creates a
fresh `crawl_jobs` row, and dispatches `start_crawl_job` — which crawls the site
and then cascades the WHOLE pipeline (analyze → authority → gaps → links →
strategy → planning), exactly like sign-up and the automatic 14-day re-crawl.

The crawl orchestrator clears the site's previous pages at the start, so this
rebuilds a clean snapshot (no duplicate rows). The preserved baseline snapshot
used by "Progress vs Baseline" is NOT touched.

Page cap mirrors the platform: free tier → settings.free_tier_max_pages, paid
tiers → their PAGE_LIMITS value. Override with --max-pages if needed.

Run it inside the API container (shares settings/DB and the Celery broker):

    # See which site(s) match, dispatch nothing:
    docker compose -f docker-compose.prod.yml run --rm api \
        python scripts/trigger_recrawl.py --domain tradeprobe.in --dry-run

    # Actually dispatch the re-crawl:
    docker compose -f docker-compose.prod.yml run --rm api \
        python scripts/trigger_recrawl.py --domain tradeprobe.in

Flags:
    --domain <d>       Website domain to re-crawl (substring, case-insensitive). Required.
    --website-id <id>  Disambiguate when --domain matches more than one site.
    --max-pages <n>    Override the crawl page cap (default: the site owner's tier cap).
    --dry-run          Show the matched site + planned cap; dispatch nothing.
"""

from __future__ import annotations

import argparse
import os
import sys

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

# Ensure repo root on path when run as a file.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.config import settings  # noqa: E402
from core.database.models import CrawlJob, CrawlStatus, User, Website  # noqa: E402
from modules.billing.entitlements import page_limit, resolve_tier  # noqa: E402


def _resolve_max_pages(owner: User | None, override: int | None) -> int | None:
    if override is not None:
        return override
    if owner is None:
        return settings.free_tier_max_pages
    if resolve_tier(owner.plan_tier, owner.subscription_status) == "free":
        return settings.free_tier_max_pages
    return page_limit(owner)


def main() -> int:
    parser = argparse.ArgumentParser(description="Manually trigger a full site re-crawl.")
    parser.add_argument("--domain", required=True, help="Website domain (substring, case-insensitive).")
    parser.add_argument("--website-id", help="Exact website id, to disambiguate a domain match.")
    parser.add_argument("--max-pages", type=int, help="Override the crawl page cap.")
    parser.add_argument("--dry-run", action="store_true", help="Show the match; dispatch nothing.")
    args = parser.parse_args()

    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)

    with Session(engine) as db:
        stmt = select(Website).where(Website.domain.ilike(f"%{args.domain}%"))
        if args.website_id:
            stmt = stmt.where(Website.id == args.website_id)
        sites = db.execute(stmt).scalars().all()

        if not sites:
            print(f"No website matched domain '{args.domain}'"
                  + (f" and id '{args.website_id}'." if args.website_id else "."))
            return 1
        if len(sites) > 1:
            print(f"{len(sites)} websites matched '{args.domain}'. Re-run with --website-id <id>:\n")
            for s in sites:
                print(f"  id={s.id}  domain={s.domain}  root_url={s.root_url}  user_id={s.user_id}")
            return 1

        site = sites[0]
        owner = db.get(User, site.user_id) if site.user_id else None
        tier = resolve_tier(owner.plan_tier, owner.subscription_status) if owner else "free"
        max_pages = _resolve_max_pages(owner, args.max_pages)

        print("Matched website:")
        print(f"  id:        {site.id}")
        print(f"  domain:    {site.domain}")
        print(f"  root_url:  {site.root_url}")
        print(f"  owner:     {owner.email if owner else '—'}  (tier: {tier})")
        print(f"  page cap:  {max_pages if max_pages is not None else 'uncapped'}")

        # Guard: don't stack on top of a crawl that's already queued/running.
        active = db.execute(
            select(CrawlJob.id).where(
                CrawlJob.website_id == site.id,
                CrawlJob.status.in_([CrawlStatus.PENDING, CrawlStatus.IN_PROGRESS]),
            )
        ).first()
        if active:
            print(f"\nA crawl is already PENDING/IN_PROGRESS for this site (job {active[0]}). "
                  "Wait for it to finish before dispatching another.")
            return 1

        if args.dry_run:
            print("\nDRY RUN — no crawl dispatched.")
            return 0

        crawl_job = CrawlJob(website_id=site.id, org_id=site.org_id,
                             status=CrawlStatus.PENDING, trigger="manual")
        db.add(crawl_job)
        db.flush()
        job_id = str(crawl_job.id)
        root_url = site.root_url
        site_id = str(site.id)
        db.commit()

    # Dispatch to the worker AFTER commit so the row is visible when it runs.
    from apps.worker.tasks.crawl import start_crawl_job
    start_crawl_job.delay(job_id, site_id, root_url, max_pages)

    print(f"\nDispatched crawl job {job_id}.")
    print("Watch progress in the worker logs, e.g.:")
    print("  docker compose -f docker-compose.prod.yml logs -f worker")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
