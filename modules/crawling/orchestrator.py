import heapq
import time
from urllib.parse import urljoin, urlparse

from sqlalchemy import create_engine, func, update
from sqlalchemy.orm import Session

from core.config import settings
from core.database.base import Base
from core.database.models import CrawlJob, CrawlStatus, Page, PageStatus, CrawlError
from core.logging import get_logger
from modules.crawling.robots import RobotsParser
from modules.crawling.sitemap import SitemapParser
from modules.crawling.fetcher import PageFetcher
from modules.crawling.renderer import BrowserRenderer
from modules.crawling.url_utils import normalize_url, should_skip_url
from modules.classification.classifier import PageClassifier
from modules.extraction.content_extractor import ContentExtractor

logger = get_logger(__name__)


# Priority weights (lower = higher priority)
PRIORITY_ROOT = 0
PRIORITY_SITEMAP = 10
PRIORITY_NAV_LINK = 20
PRIORITY_DEPTH_BASE = 30  # + depth * 10

# When static (non-JS) extraction yields fewer than this many words, the page
# is likely a JavaScript-rendered shell (SPA). We re-fetch it with a headless
# browser so its real, client-rendered content can be extracted.
THIN_TEXT_WORD_THRESHOLD = 25

# How often `on_progress` fires, in pages. Matches the crawl-slot heartbeat
# cadence in apps/worker/org_slots.py — far more frequent than the slot TTL, so
# a live crawl can never have its slot swept out from under it.
_PROGRESS_EVERY = 25


def compute_url_priority(url: str, depth: int, from_sitemap: bool = False) -> int:
    """
    Compute crawl priority for a URL.
    Lower number = higher priority.
    
    Factors:
    - Root page: highest priority
    - Sitemap URLs: high priority
    - Shallow depth: higher priority than deep pages
    - Key paths (/about, /services, /pricing): boosted
    """
    if depth == 0:
        return PRIORITY_ROOT

    if from_sitemap:
        base = PRIORITY_SITEMAP
    else:
        base = PRIORITY_DEPTH_BASE + (depth * 10)

    # Boost important page types
    path = urlparse(url).path.lower()
    important_patterns = [
        "/about", "/services", "/pricing", "/contact",
        "/product", "/solution", "/case-stud", "/portfolio",
    ]
    for pattern in important_patterns:
        if pattern in path:
            base = max(base - 15, 1)
            break

    # Penalize very long URLs (often low-value pages)
    if len(path) > 100:
        base += 20

    return base


class CrawlOrchestrator:
    """
    Priority-based crawl orchestrator.

    Workflow:
    1. Parse robots.txt
    2. Discover URLs from sitemap.xml
    3. Priority-based crawl from root URL
    4. Normalize and deduplicate URLs (including canonical)
    5. Respect crawl delay and max page limits
    6. Track errors in crawl_errors table
    """

    def __init__(self, crawl_job_id: str, website_id: str, root_url: str,
                 max_pages: int | None = None, on_progress=None):
        self.crawl_job_id = crawl_job_id
        self.website_id = website_id
        self.root_url = root_url
        self.domain = urlparse(root_url).netloc
        # Free-tier crawls pass a smaller cap; paid crawls use the site default.
        self.max_pages = max_pages or settings.max_pages_per_site
        self.crawl_delay = settings.crawl_delay_seconds
        # Called with the running page count every `_PROGRESS_EVERY` pages. The
        # worker uses it to heartbeat its organization's crawl slot, which is
        # what lets a 5,000-page crawl hold a slot for hours without the slot
        # having to be given a TTL long enough to hide a dead worker.
        self.on_progress = on_progress

        # Sync engine for Celery tasks
        self.engine = create_engine(settings.database_url_sync, pool_pre_ping=True)

    @staticmethod
    def _bare_domain(netloc: str) -> str:
        """Strip www. prefix for www/non-www-agnostic comparison."""
        return netloc.lower()[4:] if netloc.lower().startswith("www.") else netloc.lower()

    def _is_same_domain(self, url: str) -> bool:
        """Return True if url belongs to this site, regardless of www prefix."""
        return self._bare_domain(urlparse(url).netloc) == self._bare_domain(self.domain)

    @staticmethod
    def _mark_visited(normalized: str, visited: set) -> None:
        """Mark a URL visited along with its www/non-www counterpart.

        This prevents the same page from being crawled twice when a site
        serves identical content on both https://example.com and
        https://www.example.com (a very common configuration).
        """
        visited.add(normalized)
        parsed = urlparse(normalized)
        netloc = parsed.netloc.lower()
        alt_netloc = netloc[4:] if netloc.startswith("www.") else "www." + netloc
        alt = normalize_url(normalized.replace(f"://{parsed.netloc}", f"://{alt_netloc}", 1))
        if alt:
            visited.add(alt)

    def run(self) -> dict:
        """Execute the crawl pipeline."""
        with Session(self.engine) as session:
            session.execute(
                update(CrawlJob)
                .where(CrawlJob.id == self.crawl_job_id)
                .values(status=CrawlStatus.IN_PROGRESS, started_at=func.now())
            )
            session.commit()

            # Clear any pages from a previous crawl of this website so a re-crawl
            # rebuilds a fresh snapshot instead of duplicating rows. On the very
            # first crawl this is a no-op. Page children (entities, page_topics,
            # link suggestions, etc.) are removed by DB-level ON DELETE CASCADE.
            # NOTE: analysis_snapshots are intentionally NOT touched here — the
            # baseline snapshot must survive across re-crawls so the dashboard's
            # Progress vs Baseline comparison keeps working.
            deleted = (
                session.query(Page)
                .filter(Page.website_id == self.website_id)
                .delete(synchronize_session=False)
            )
            session.commit()
            if deleted:
                logger.info(
                    "Cleared stale pages before re-crawl",
                    website_id=self.website_id,
                    deleted_pages=deleted,
                )

        try:
            result = self._crawl()

            with Session(self.engine) as session:
                session.execute(
                    update(CrawlJob)
                    .where(CrawlJob.id == self.crawl_job_id)
                    .values(
                        status=CrawlStatus.COMPLETED,
                        total_pages_found=result["total_found"],
                        total_pages_crawled=result["total_crawled"],
                        completed_at=func.now(),
                    )
                )
                session.commit()

            return result

        except Exception as e:
            with Session(self.engine) as session:
                session.execute(
                    update(CrawlJob)
                    .where(CrawlJob.id == self.crawl_job_id)
                    .values(
                        status=CrawlStatus.FAILED,
                        error_message=str(e)[:2000],
                        completed_at=func.now(),
                    )
                )
                session.commit()
            raise

    def _crawl(self) -> dict:
        """Priority-based crawl implementation."""
        # Step 1: Parse robots.txt
        robots = RobotsParser(self.root_url)
        robots.fetch()

        # Step 2: Discover sitemap URLs — default path + Sitemap: entries from robots.txt
        sitemap_parser = SitemapParser(self.root_url)
        sitemap_urls = sitemap_parser.discover()
        for extra_sitemap in robots.sitemaps:
            sitemap_parser._parse_sitemap(extra_sitemap)
        sitemap_urls = sitemap_parser._urls
        logger.info("Sitemap discovery complete", url_count=len(sitemap_urls))

        # Step 3: Initialize priority queue
        # Two distinct sets, deliberately:
        #   visited — "don't ENQUEUE/fetch this URL again" (both www + non-www
        #             variants are marked so the same page is never queued twice).
        #   crawled — "we've actually SAVED a page at this final URL". Only this
        #             set decides whether a post-redirect page is a duplicate.
        # Conflating the two skipped the homepage of redirecting sites (a root
        # like cricfight.in that 301s to www.cricfight.in was pre-marked visited
        # at seed time, so its own redirect looked 'already crawled').
        visited: set[str] = set()
        crawled: set[str] = set()
        # Priority queue: (priority, counter, url, depth, from_sitemap)
        pq: list[tuple[int, int, str, int, bool]] = []
        counter = 0  # Tiebreaker for equal priorities

        # Seed with root URL — mark both www and non-www as visited immediately
        # so the sitemap's alternate-prefix root doesn't get crawled as a second page.
        root_normalized = normalize_url(self.root_url)
        if root_normalized:
            self._mark_visited(root_normalized, visited)
            heapq.heappush(pq, (PRIORITY_ROOT, counter, root_normalized, 0, False))
            counter += 1

        # Add sitemap URLs — same domain only (www/non-www agnostic)
        for url in sitemap_urls:
            normalized = normalize_url(url)
            if normalized and normalized not in visited and self._is_same_domain(normalized):
                self._mark_visited(normalized, visited)
                priority = compute_url_priority(normalized, 1, from_sitemap=True)
                heapq.heappush(pq, (priority, counter, normalized, 1, True))
                counter += 1

        fetcher = PageFetcher(timeout=settings.request_timeout_seconds)
        classifier = PageClassifier()
        extractor = ContentExtractor()
        renderer = BrowserRenderer(timeout_ms=settings.request_timeout_seconds * 1000)
        crawled_count = 0
        error_count = 0

        try:
            crawled_count, error_count = self._crawl_loop(
                pq, visited, crawled, counter, fetcher, classifier,
                extractor, renderer, robots,
            )
        finally:
            fetcher.close()
            renderer.close()

        return {
            "total_found": len(visited),
            "total_crawled": crawled_count,
            "total_errors": error_count,
        }

    def _crawl_loop(self, pq, visited, crawled, counter, fetcher, classifier,
                    extractor, renderer, robots) -> None:
        crawled_count = 0
        error_count = 0

        # Step 4: Priority-based crawl
        while pq and crawled_count < self.max_pages:
            priority, _, url, depth, from_sitemap = heapq.heappop(pq)

            # Skip any URL not on this website's domain (www/non-www agnostic)
            if not self._is_same_domain(url):
                logger.debug("Skipping external domain", url=url, expected=self.domain)
                continue

            # Already saved this page (e.g. reached earlier via another URL's
            # redirect) — don't crawl/store it a second time.
            if url in crawled:
                continue

            # Check robots.txt
            if not robots.can_fetch(url):
                logger.debug("Blocked by robots.txt", url=url)
                continue

            # Skip unwanted URL patterns (media, wp-admin, etc.)
            if should_skip_url(url):
                continue

            # Fetch page
            page_data = fetcher.fetch(url)
            if page_data is None:
                # Non-HTML content, skip silently
                continue
            if page_data.get("_error"):
                self._record_error(
                    url, "fetch",
                    page_data.get("_error_type", "Unknown"),
                    page_data.get("_error_message", "Fetch failed"),
                )
                error_count += 1
                continue

            # Check if the final URL after redirects is already visited
            final_url = page_data["url"]
            final_normalized = normalize_url(final_url)
            # A redirect may land off-site (e.g. a /video link 302ing to YouTube).
            # Those pages must never be stored as this website's pages.
            if not self._is_same_domain(final_normalized or final_url):
                logger.debug("Skipping external redirect", requested=url, final=final_url)
                continue
            # Duplicate only if we've actually SAVED a page at this final URL —
            # not merely pre-marked it visited at seed time. This is what lets a
            # root that redirects www<->non-www still be crawled (its links get
            # harvested below) instead of being dropped as a phantom duplicate.
            if final_normalized and final_normalized != url and final_normalized in crawled:
                logger.debug("Skipping redirect duplicate", requested=url, final=final_url)
                continue
            # Mark both www/non-www of the final URL so we don't revisit via alternate prefix
            self._mark_visited(final_normalized, visited)

            # NOTE: We intentionally do NOT deduplicate by canonical URL.
            # Canonical tags are metadata for search engines, not navigation signals.
            # Sites that set every page's canonical to the root (a common misconfiguration)
            # would cause all pages to be skipped if we deduped on canonical here.

            # Store URL variants
            page_data["normalized_url"] = url
            page_data["final_url"] = final_url  # After redirects

            # Classify page
            try:
                page_data["page_classification"] = classifier.classify_page_data(page_data)
            except Exception as e:
                logger.warning("Classification failed", url=url, error=str(e))
                page_data["page_classification"] = None

            # Extract clean content
            try:
                page_data["extracted_text"] = extractor.extract(
                    page_data.get("raw_html", ""), url=url
                )
                if page_data["extracted_text"]:
                    page_data["word_count"] = len(page_data["extracted_text"].split())
                else:
                    page_data["word_count"] = 0
            except Exception as e:
                self._record_error(url, "extraction", type(e).__name__, str(e)[:2000])
                page_data["extracted_text"] = None
                page_data["word_count"] = 0
                page_data["_extract_failed"] = True
                error_count += 1

            # JS/SPA fallback: if static extraction produced little or no text,
            # the page is almost certainly client-rendered (React/Vue/Next shell).
            # Re-fetch it through a headless browser so the JavaScript runs, then
            # re-parse links/headings and re-extract the real content.
            if (
                not page_data.get("_extract_failed")
                and page_data.get("word_count", 0) < THIN_TEXT_WORD_THRESHOLD
            ):
                rendered_html = renderer.render(final_url)
                if rendered_html:
                    try:
                        reparsed = fetcher.parse_html(
                            rendered_html, final_url=final_url, requested_url=url
                        )
                        rendered_text = extractor.extract(rendered_html, url=final_url)
                    except Exception as e:
                        logger.warning("Render re-extract failed", url=final_url, error=str(e))
                        reparsed, rendered_text = None, None

                    rendered_words = len(rendered_text.split()) if rendered_text else 0
                    if rendered_words > page_data.get("word_count", 0):
                        page_data["raw_html"] = rendered_html
                        page_data["extracted_text"] = rendered_text
                        page_data["word_count"] = rendered_words
                        page_data["was_rendered"] = True
                        # The rendered DOM exposes JS-injected title/links/headings.
                        # For SPAs the static shell serves ONE identical <title>/
                        # meta for every route (e.g. the homepage title); the real
                        # per-page values are only set client-side (react-helmet et
                        # al.) and appear after render. So once we've decided the
                        # rendered content is better, the rendered DOM is the source
                        # of truth for title/meta too — prefer it, but never let an
                        # empty rendered value wipe a good static one.
                        if reparsed:
                            if reparsed.get("title"):
                                page_data["title"] = reparsed["title"]
                            if reparsed.get("meta_description"):
                                page_data["meta_description"] = reparsed["meta_description"]
                            if reparsed.get("headings"):
                                page_data["headings"] = reparsed["headings"]
                            if reparsed.get("internal_links"):
                                page_data["internal_links"] = reparsed["internal_links"]
                            if reparsed.get("external_links"):
                                page_data["external_links"] = reparsed["external_links"]
                        # Re-classify now that real content is available.
                        try:
                            page_data["page_classification"] = classifier.classify_page_data(page_data)
                        except Exception:
                            pass
                        logger.info(
                            "Rendered JS page", url=final_url, word_count=rendered_words
                        )

            # Determine processing status
            if page_data.get("_extract_failed"):
                page_data["processing_status"] = PageStatus.EXTRACT_FAILED.value
            elif page_data.get("page_classification"):
                page_data["processing_status"] = PageStatus.COMPLETED.value
            else:
                page_data["processing_status"] = PageStatus.CLASSIFIED.value

            # Persist page
            self._save_page(page_data, depth)
            crawled_count += 1
            # Record both variants of the saved final URL so a later URL that
            # redirects here is correctly recognised as a duplicate (Job B).
            self._mark_visited(final_normalized, crawled)

            if crawled_count % 10 == 0:
                logger.info("Crawl progress", crawled=crawled_count, queue_size=len(pq), errors=error_count)
                with Session(self.engine) as session:
                    session.execute(
                        update(CrawlJob)
                        .where(CrawlJob.id == self.crawl_job_id)
                        .values(
                            total_pages_found=len(visited),
                            total_pages_crawled=crawled_count,
                        )
                    )
                    session.commit()

            if self.on_progress is not None and crawled_count % _PROGRESS_EVERY == 0:
                try:
                    self.on_progress(crawled_count)
                except Exception as exc:  # noqa: BLE001 — never lose a crawl to it
                    logger.warning("Crawl progress callback failed", error=str(exc))

            # Extract internal links and add to priority queue
            for link in page_data.get("internal_links", []):
                absolute_url = urljoin(url, link)
                normalized = normalize_url(absolute_url)
                if (
                    normalized
                    and normalized not in visited
                    and self._is_same_domain(normalized)
                ):

                    self._mark_visited(normalized, visited)
                    new_depth = depth + 1
                    link_priority = compute_url_priority(normalized, new_depth, from_sitemap=False)
                    heapq.heappush(pq, (link_priority, counter, normalized, new_depth, False))
                    counter += 1

            # Respect crawl delay
            time.sleep(self.crawl_delay)

        return crawled_count, error_count

    def _save_page(self, page_data: dict, depth: int) -> None:
        """Persist a crawled page to the database."""
        with Session(self.engine) as session:
            page = Page(
                website_id=self.website_id,
                url=page_data.get("final_url") or page_data["url"],
                normalized_url=page_data.get("normalized_url"),
                canonical_url=page_data.get("canonical_url"),
                final_url=page_data.get("final_url"),
                path=urlparse(page_data["url"]).path or "/",
                title=page_data.get("title"),
                meta_description=page_data.get("meta_description"),
                status_code=page_data.get("status_code"),
                content_type=page_data.get("content_type"),
                processing_status=page_data.get("processing_status", PageStatus.COMPLETED.value),
                raw_html=page_data.get("raw_html"),
                extracted_text=page_data.get("extracted_text"),
                word_count=page_data.get("word_count"),
                page_classification=page_data.get("page_classification"),
                internal_links=page_data.get("internal_links"),
                external_links=page_data.get("external_links"),
                headings=page_data.get("headings"),
                depth=depth,
            )
            session.add(page)
            session.commit()

    def _record_error(self, url: str, stage: str, error_type: str, error_message: str) -> None:
        """Record a crawl error to the crawl_errors table."""
        try:
            with Session(self.engine) as session:
                error = CrawlError(
                    crawl_job_id=self.crawl_job_id,
                    url=url,
                    stage=stage,
                    error_type=error_type,
                    error_message=error_message[:2000] if error_message else None,
                    retry_count=0,
                )
                session.add(error)
                session.commit()
        except Exception as e:
            logger.warning("Failed to record crawl error", url=url, error=str(e))
