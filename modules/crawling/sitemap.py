import gzip
import xml.etree.ElementTree as ET

import httpx

from core.logging import get_logger
from modules.crawling.fetcher import DEFAULT_HEADERS

logger = get_logger(__name__)

SITEMAP_NAMESPACE = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}

# Max child sitemaps to follow from a single sitemap index.
# Prevents infinite loops on sites like cricheroes that have 500+ sub-sitemaps
# (e.g. tournaments1.xml.gz … tournaments545.xml.gz) where every sub-sitemap
# is UGC data, not crawlable content pages.
MAX_CHILD_SITEMAPS = 30


class SitemapParser:
    """Recursively parse sitemap.xml to discover URLs."""

    def __init__(self, root_url: str, max_urls: int = 5000):
        self.root_url = root_url.rstrip("/")
        self.max_urls = max_urls
        self._urls: set[str] = set()

    def discover(self) -> set[str]:
        """Discover URLs from sitemap.xml (recursive for sitemap indexes)."""
        sitemap_url = f"{self.root_url}/sitemap.xml"
        self._parse_sitemap(sitemap_url)
        logger.info("Sitemap parsing complete", total_urls=len(self._urls))
        return self._urls

    def _parse_sitemap(self, url: str, depth: int = 0) -> None:
        """Parse a single sitemap or sitemap index."""
        if depth > 3 or len(self._urls) >= self.max_urls:
            return

        try:
            response = httpx.get(url, timeout=15, follow_redirects=True, headers=DEFAULT_HEADERS)
            if response.status_code != 200:
                logger.debug("Sitemap not found", url=url, status=response.status_code)
                return

            content = response.content
            # Decompress gzip-encoded sitemaps (.xml.gz or Content-Encoding: gzip
            # that httpx didn't auto-decode because it's a raw .gz file).
            if url.endswith(".gz") or content[:2] == b"\x1f\x8b":
                try:
                    content = gzip.decompress(content)
                except Exception as gz_err:
                    logger.warning("Failed to decompress sitemap", url=url, error=str(gz_err))
                    return

            root = ET.fromstring(content)
        except (httpx.RequestError, ET.ParseError) as e:
            logger.warning("Failed to parse sitemap", url=url, error=str(e))
            return

        # Check if it's a sitemap index
        sitemaps = root.findall("sm:sitemap", SITEMAP_NAMESPACE)
        if sitemaps:
            followed = 0
            for sitemap in sitemaps:
                if len(self._urls) >= self.max_urls or followed >= MAX_CHILD_SITEMAPS:
                    break
                loc = sitemap.find("sm:loc", SITEMAP_NAMESPACE)
                if loc is not None and loc.text:
                    self._parse_sitemap(loc.text.strip(), depth + 1)
                    followed += 1
            if len(sitemaps) > MAX_CHILD_SITEMAPS:
                logger.info(
                    "Sitemap index capped",
                    url=url,
                    total_children=len(sitemaps),
                    followed=followed,
                )
            return

        # Regular sitemap - extract URLs
        urls = root.findall("sm:url", SITEMAP_NAMESPACE)
        for url_elem in urls:
            if len(self._urls) >= self.max_urls:
                break
            loc = url_elem.find("sm:loc", SITEMAP_NAMESPACE)
            if loc is not None and loc.text:
                self._urls.add(loc.text.strip())
