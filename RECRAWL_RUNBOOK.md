# Re-crawl & Title-Fix Runbook

Operational guide for re-crawling any website (incl. free-tier accounts that have
no re-crawl button) and repairing per-page titles in production.

> **You do NOT create a new script per website.** The two scripts below are
> permanent, reusable tools. Push them **once**. After that, for any website you
> just run one command with a different `--domain`. That's it.

All commands run **inside the API container** so they share the app's settings,
database, and Celery broker. Replace `tradeprobe.in` with any site's domain.

---

## One-time setup (only after code changes)

Do this **once per deployment**, not per website.

```bash
# 1. Deploy the latest code on the VPS (pull + build)
git pull
docker compose -f docker-compose.prod.yml build

# 2. Restart the worker — the crawler does NOT hot-reload its code
docker compose -f docker-compose.prod.yml restart worker
```

---

## Choose your path

| You want…                                                        | Use                | Re-crawl? |
|------------------------------------------------------------------|--------------------|-----------|
| Just fix the wrong/duplicate **titles** on already-crawled pages | **Path A** (backfill) | No — fast |
| Rebuild the **whole analysis** (scores, gaps, strategy) fresh    | **Path B** (recrawl)  | Yes       |

Most of the time, after the title bug fix, **Path A is enough** and instant.
Use Path B when you want everything recomputed, or if Path A leaves a few pages
still showing the same title (those pages had no rendered HTML stored).

---

## Path A — Fix titles without re-crawling (fast)

Re-extracts the correct title from each page's already-stored rendered HTML and
updates the DB. No crawl, no pipeline, no waiting.

```bash
# A1. Preview — shows exactly what would change, writes NOTHING
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/backfill_page_titles.py --domain tradeprobe.in --dry-run

# A2. Apply the fix
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/backfill_page_titles.py --domain tradeprobe.in
```

Refresh the dashboard → titles are corrected. Done.

To fix **every** site at once, drop `--domain`:

```bash
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/backfill_page_titles.py --dry-run   # preview all
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/backfill_page_titles.py             # apply all
```

---

## Path B — Full re-crawl (rebuilds the whole pipeline)

Dispatches the same job as sign-up: crawl → analyze → authority → gaps → links →
strategy → planning. Page cap is applied automatically from the site owner's tier
(free = 30 pages). Previous pages are cleared for a clean snapshot; the baseline
snapshot is preserved.

```bash
# B1. Dry run — confirm it matched the RIGHT site (prints id, owner, tier, cap)
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/trigger_recrawl.py --domain tradeprobe.in --dry-run

# B2. Dispatch the re-crawl
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/trigger_recrawl.py --domain tradeprobe.in

# B3. Watch it run (Ctrl-C to stop watching — it does NOT stop the crawl)
docker compose -f docker-compose.prod.yml logs -f worker
```

After the crawl finishes, analysis cascades automatically. Wait a few minutes,
then refresh the dashboard.

### If the dry run matches more than one site

Two customers can own the same domain, so the script will list them and ask you
to disambiguate:

```bash
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/trigger_recrawl.py --domain tradeprobe.in \
    --website-id <the-id-from-the-list>
```

### Crawl more than the free cap (optional)

```bash
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/trigger_recrawl.py --domain tradeprobe.in --max-pages 200
```

---

## Guard rails (already built in — nothing to remember)

- **No double crawls:** if a crawl is already PENDING/IN_PROGRESS for the site,
  `trigger_recrawl.py` refuses to dispatch another.
- **Baseline safe:** re-crawl never touches the baseline snapshot used by
  "Progress vs Baseline".
- **Backfill never destroys data:** it only overwrites a title/meta when the
  re-parsed value is non-empty AND different — it never blanks a good value.

---

## Quick reference (TradeProbe, copy-paste)

```bash
# Fix titles only (fast):
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/backfill_page_titles.py --domain tradeprobe.in --dry-run
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/backfill_page_titles.py --domain tradeprobe.in

# OR full re-crawl:
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/trigger_recrawl.py --domain tradeprobe.in --dry-run
docker compose -f docker-compose.prod.yml run --rm api \
    python scripts/trigger_recrawl.py --domain tradeprobe.in
docker compose -f docker-compose.prod.yml logs -f worker
```
