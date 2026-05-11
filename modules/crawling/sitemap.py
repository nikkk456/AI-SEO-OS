import xml.etree.ElementTree as ET

import httpx

from core.logging import get_logger

logger = get_logger(__name__)

SITEMAP_NAMESPACE = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}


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
            response = httpx.get(url, timeout=15, follow_redirects=True)
            if response.status_code != 200:
                logger.debug("Sitemap not found", url=url, status=response.status_code)
                return

            root = ET.fromstring(response.content)
        except (httpx.RequestError, ET.ParseError) as e:
            logger.warning("Failed to parse sitemap", url=url, error=str(e))
            return

        # Check if it's a sitemap index
        sitemaps = root.findall("sm:sitemap", SITEMAP_NAMESPACE)
        if sitemaps:
            for sitemap in sitemaps:
                loc = sitemap.find("sm:loc", SITEMAP_NAMESPACE)
                if loc is not None and loc.text:
                    self._parse_sitemap(loc.text.strip(), depth + 1)
            return

        # Regular sitemap - extract URLs
        urls = root.findall("sm:url", SITEMAP_NAMESPACE)
        for url_elem in urls:
            if len(self._urls) >= self.max_urls:
                break
            loc = url_elem.find("sm:loc", SITEMAP_NAMESPACE)
            if loc is not None and loc.text:
                self._urls.add(loc.text.strip())
