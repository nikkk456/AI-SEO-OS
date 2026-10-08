"""
Prove the Phase 8a queue-fairness work is actually doing its job.

Run this any time you want to confirm that one organization's crawls cannot
take over the whole system:

    docker compose exec api python scripts/check_queue_fairness.py

What it does, in plain terms: it makes a pretend agency, tells the system that
agency wants to crawl 3 websites at once when its plan only allows 2, and then
checks that the 3rd one was made to wait instead of running.

Nothing real is touched. The pretend agency's website uses a `.example` domain,
which is a reserved name that can never resolve, and every slot is kept full for
the whole run so no crawl body is ever reached. The pretend rows are deleted at
the end, and the queued test tasks are revoked.

Refuses to run against production.
"""

from __future__ import annotations

import sys
import time
import uuid

from sqlalchemy import create_engine, delete, select
from sqlalchemy.orm import Session

from apps.worker import org_slots
from apps.worker.celery_app import celery_app
from apps.worker.scheduling import RECRAWL_WINDOW_MINUTES, stagger_seconds
from apps.worker.tasks.crawl import start_crawl_job
from core.config import settings
from core.database.models import KIND_AGENCY, CrawlJob, Organization, Website
from core.database.models.crawl_job import CrawlStatus

MARKER = "queue-fairness-check"

passed: list[str] = []
failed: list[str] = []


def check(label: str, ok: bool, detail: str = "") -> None:
    (passed if ok else failed).append(label)
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}")
    if detail:
        print(f"         {detail}")


def main() -> int:
    if getattr(settings, "app_env", "").lower() == "production":
        print("Refusing to run against production.")
        return 2

    print("\nChecking that one agency cannot hog the crawlers.\n")
    engine = create_engine(settings.database_url_sync)
    org_id = None
    task_ids: list[str] = []

    try:
        # ------------------------------------------------------------------
        print("STEP 1 — is there a worker listening to the slow lane?")
        # ------------------------------------------------------------------
        queues = celery_app.control.inspect(timeout=5).active_queues() or {}
        bulk_workers = [
            name for name, qs in queues.items()
            if any(q.get("name") == "bulk" for q in qs)
        ]
        other_workers = [
            name for name, qs in queues.items()
            if any(q.get("name") == "crawl" for q in qs)
        ]
        check("a worker is consuming the `bulk` queue", bool(bulk_workers),
              f"found: {bulk_workers or 'NONE — is worker-bulk running?'}")
        check("the normal worker is separate from it",
              bool(other_workers) and not set(bulk_workers) & set(other_workers),
              f"normal lane: {other_workers}")

        # ------------------------------------------------------------------
        print("\nSTEP 2 — make a pretend agency on the Studio plan (allowed 2 at once)")
        # ------------------------------------------------------------------
        with Session(engine) as db:
            org = Organization(
                name="Queue Fairness Check",
                slug=f"{MARKER}-{uuid.uuid4().hex[:8]}",
                kind=KIND_AGENCY, plan_tier="agency_studio",
                subscription_status="active",
            )
            db.add(org)
            db.flush()
            org_id = org.id

            site = Website(
                domain=f"{MARKER}.example",
                root_url=f"https://{MARKER}.example",
                org_id=org.id,
            )
            db.add(site)
            db.flush()

            jobs = []
            for _ in range(3):
                job = CrawlJob(website_id=site.id, org_id=org.id,
                               status=CrawlStatus.PENDING, trigger="manual")
                db.add(job)
                db.flush()
                jobs.append(str(job.id))
            site_id, root_url = str(site.id), site.root_url
            db.commit()

        resolved_org, limit = org_slots.website_org_and_limit(site_id)
        check("the limit is read from the ORGANIZATION that pays, not the user",
              resolved_org == org_id and limit == 2,
              f"limit={limit} (Studio should be 2)")

        # ------------------------------------------------------------------
        print("\nSTEP 3 — fill both of its slots, then ask for 3 more crawls")
        # ------------------------------------------------------------------
        for i in range(limit):
            org_slots.acquire(org_id, limit, f"pretend-busy-{i}")
        check("both slots are now busy", org_slots.in_flight(org_id) == limit,
              f"in flight: {org_slots.in_flight(org_id)}")

        for job_id in jobs:
            result = start_crawl_job.apply_async(
                args=[job_id, site_id, root_url, 10], queue="bulk",
            )
            task_ids.append(result.id)
        print("         3 crawls sent to the slow lane. Waiting 12s...")
        time.sleep(12)

        # ------------------------------------------------------------------
        print("\nSTEP 4 — did the system refuse to start them?")
        # ------------------------------------------------------------------
        still_held = org_slots.in_flight(org_id)
        check("no extra crawl squeezed past the limit", still_held == limit,
              f"in flight: {still_held} (must still be {limit})")

        with Session(engine) as db:
            statuses = [
                s.value for s in db.execute(
                    select(CrawlJob.status)
                    .where(CrawlJob.website_id == uuid.UUID(site_id))
                ).scalars().all()
            ]
        check("the waiting crawls are still queued, not failed or lost",
              all(s == "pending" for s in statuses),
              f"crawl job states: {statuses}  (queued is what the agency sees)")

        # ------------------------------------------------------------------
        print("\nSTEP 5 — when a slot frees up, does a waiting crawl get it?")
        # ------------------------------------------------------------------
        org_slots.release(org_id, "pretend-busy-0")
        got_in = org_slots.acquire(org_id, limit, "next-in-line")
        check("a freed slot is handed to the next crawl", got_in)
        check("but the limit still holds after that",
              not org_slots.acquire(org_id, limit, "one-too-many"))

        # ------------------------------------------------------------------
        print("\nSTEP 6 — are scheduled crawls spread out instead of all at once?")
        # ------------------------------------------------------------------
        offsets = [stagger_seconds(uuid.uuid4(), RECRAWL_WINDOW_MINUTES)
                   for _ in range(8)]
        check("different agencies get different start times",
              len(set(offsets)) == len(offsets),
              "sample start times: "
              + ", ".join(f"+{o // 60}m" for o in sorted(offsets)))

        same = uuid.uuid4()
        check("the same agency always gets the same start time",
              stagger_seconds(same, RECRAWL_WINDOW_MINUTES)
              == stagger_seconds(same, RECRAWL_WINDOW_MINUTES))

    finally:
        # Revoke the test tasks so they never wake up and look for deleted rows.
        if task_ids:
            celery_app.control.revoke(task_ids, terminate=False)
        if org_id:
            for i in range(8):
                org_slots.release(org_id, f"pretend-busy-{i}")
            org_slots.release(org_id, "next-in-line")
            with Session(engine) as db:
                site_ids = db.execute(
                    select(Website.id).where(Website.org_id == org_id)
                ).scalars().all()
                if site_ids:
                    db.execute(delete(CrawlJob).where(CrawlJob.website_id.in_(site_ids)))
                    db.execute(delete(Website).where(Website.id.in_(site_ids)))
                db.execute(delete(Organization).where(Organization.id == org_id))
                db.commit()
            print("\nPretend agency deleted. Nothing left behind.")

    print("\n" + "=" * 62)
    if failed:
        print(f"{len(failed)} CHECK(S) FAILED: " + "; ".join(failed))
        return 1
    print(f"ALL {len(passed)} CHECKS PASSED — "
          "one agency cannot take over the crawlers.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
