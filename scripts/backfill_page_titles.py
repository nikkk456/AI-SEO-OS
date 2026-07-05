"""
Backfill per-page titles (and meta descriptions) for already-crawled pages.

Why this exists
---------------
For JavaScript/SPA sites (React/Vue/Next) the server ships ONE static HTML shell
whose <title> is identical for every route (e.g. the homepage title). The real
per-page title is only set client-side after JS runs. The crawler renders those
pages with a headless browser and STORES that rendered DOM in `pages.raw_html` —
but a bug in the render fallback kept the stale static <title> instead of the
rendered one, so every page was saved with the same title.

That bug is now fixed for future crawls. This script repairs EXISTING rows
without a full re-crawl: because the correct, JS-rendered title already lives in
each page's stored `raw_html`, we just re-parse it and update the `title`
(and `meta_description`) column when it differs.

Usage (run inside the API container so it shares settings/DB):

    # Preview every change across all sites, touch nothing:
    docker compose -f docker-compose.prod.yml run --rm api \
        python scripts/backfill_page_titles.py --dry-run

    # Fix a single site by domain:
    docker compose -f docker-compose.prod.yml run --rm api \
        python scripts/backfill_page_titles.py --domain tradeprobe.in

    # Fix everything:
    docker compose -f docker-compose.prod.yml run --rm api \
        python scripts/backfill_page_titles.py

Flags:
    --domain <d>   Limit to one website domain (substring match, case-insensitive).
    --dry-run      Show what WOULD change; write nothing.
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
from core.database.models import Page, Website  # noqa: E402
from modules.crawling.fetcher import PageFetcher  # noqa: E402


def _shorten(text: str | None, width: int = 70) -> str:
    if not text:
        return "—"
    text = " ".join(text.split())
    return text if len(text) <= width else text[: width - 1] + "…"


def main() -> int:
    parser = argparse.ArgumentParser(description="Backfill page titles from stored rendered HTML.")
    parser.add_argument("--domain", help="Limit to one website domain (substring, case-insensitive).")
    parser.add_argument("--dry-run", action="store_true", help="Show changes without writing.")
    args = parser.parse_args()

    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    fetcher = PageFetcher()

    scanned = 0
    title_changes = 0
    meta_changes = 0

    with Session(engine) as session:
        stmt = select(Page.id, Page.url, Page.title, Page.meta_description, Page.raw_html).where(
            Page.raw_html.isnot(None), Page.raw_html != ""
        )
        if args.domain:
            site_ids = session.execute(
                select(Website.id).where(Website.domain.ilike(f"%{args.domain}%"))
            ).scalars().all()
            if not site_ids:
                print(f"No website matched domain '{args.domain}'.")
                return 1
            stmt = stmt.where(Page.website_id.in_(site_ids))

        rows = session.execute(stmt).all()
        print(f"Scanning {len(rows)} page(s) with stored HTML...\n")

        for row in rows:
            scanned += 1
            try:
                parsed = fetcher.parse_html(row.raw_html, final_url=row.url)
            except Exception as e:  # never let one bad row abort the run
                print(f"  ! parse failed for {row.url}: {e}")
                continue

            new_title = parsed.get("title")
            new_meta = parsed.get("meta_description")

            updates: dict[str, str] = {}
            # Only overwrite with a NON-empty re-parsed value that actually differs
            # — never wipe an existing good value with a blank.
            if new_title and new_title != row.title:
                updates["title"] = new_title[:1024]
                title_changes += 1
                print(f"TITLE  {row.url}")
                print(f"        old: {_shorten(row.title)}")
                print(f"        new: {_shorten(new_title)}")
            if new_meta and new_meta != row.meta_description:
                updates["meta_description"] = new_meta[:2048]
                meta_changes += 1

            if updates and not args.dry_run:
                session.execute(
                    Page.__table__.update().where(Page.id == row.id).values(**updates)
                )

        if not args.dry_run:
            session.commit()

    fetcher.close()

    print("\n" + "=" * 60)
    mode = "DRY RUN — nothing written" if args.dry_run else "Committed"
    print(f"{mode}")
    print(f"  Pages scanned:        {scanned}")
    print(f"  Titles updated:       {title_changes}")
    print(f"  Meta descs updated:   {meta_changes}")
    print("=" * 60)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
