from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

from core.logging import get_logger

logger = get_logger(__name__)

# Use a realistic desktop-Chrome User-Agent. Many sites and CDNs (Cloudflare,
# WAFs) return 403 to obvious bot User-Agents like "python-httpx" or a custom
# "SEO-OS/1.0" token, which silently breaks crawls of legitimate customer sites.
# A browser UA gets us the same response a real visitor would receive.
BROWSER_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36"
)

DEFAULT_HEADERS = {
    "User-Agent": BROWSER_USER_AGENT,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}


class PageFetcher:
    """Fetch and parse individual web pages."""

    def __init__(self, timeout: int = 30):
        self.timeout = timeout
        self.client = httpx.Client(
            headers=DEFAULT_HEADERS,
            timeout=timeout,
            follow_redirects=True,
            max_redirects=5,
        )

    def fetch(self, url: str) -> dict | None:
        """
        Fetch a page and extract basic metadata.

        Returns a dict with page data or None on failure.
        Sets _error_type and _error_message on failure for error pipeline tracking.
        """
        try:
            response = self.client.get(url)
        except httpx.TimeoutException as e:
            logger.warning("Request timed out", url=url, error=str(e))
            return {"_error": True, "_error_type": "Timeout", "_error_message": str(e)[:500]}
        except httpx.RequestError as e:
            logger.warning("Request failed", url=url, error=str(e))
            return {"_error": True, "_error_type": "ConnectionError", "_error_message": str(e)[:500]}

        content_type = response.headers.get("content-type", "")
        if "text/html" not in content_type:
            return None

        if response.status_code >= 400:
            logger.debug("Non-success status", url=url, status=response.status_code)
            return {
                "_error": True,
                "_error_type": f"HTTP{response.status_code}",
                "_error_message": f"HTTP status {response.status_code}",
            }

        raw_html = response.text
        data = self.parse_html(raw_html, final_url=str(response.url), requested_url=url)
        data["status_code"] = response.status_code
        data["content_type"] = content_type
        return data

    def parse_html(self, raw_html: str, final_url: str, requested_url: str | None = None) -> dict:
        """Parse metadata, headings and links out of an HTML string.

        Split out from fetch() so the same parsing can be applied to HTML that
        was rendered by a headless browser (for JavaScript/SPA pages) rather
        than only the raw server response.
        """
        soup = BeautifulSoup(raw_html, "lxml")

        title = self._extract_title(soup)
        meta_description = self._extract_meta_description(soup)
        canonical_url = self._extract_canonical(soup)
        headings = self._extract_headings(soup)
        internal_links, external_links = self._extract_links(soup, final_url)

        return {
            "url": final_url,  # final URL after redirects
            "requested_url": requested_url or final_url,  # original URL before redirects
            "canonical_url": canonical_url,
            "raw_html": raw_html,
            "title": title,
            "meta_description": meta_description,
            "headings": headings,
            "internal_links": internal_links,
            "external_links": external_links,
        }

    def _extract_title(self, soup: BeautifulSoup) -> str | None:
        tag = soup.find("title")
        return tag.get_text(strip=True) if tag else None

    def _extract_meta_description(self, soup: BeautifulSoup) -> str | None:
        tag = soup.find("meta", attrs={"name": "description"})
        if tag and tag.get("content"):
            return tag["content"][:2000]
        return None

    def _extract_canonical(self, soup: BeautifulSoup) -> str | None:
        """Extract <link rel="canonical"> href from the page."""
        tag = soup.find("link", attrs={"rel": "canonical"})
        if tag and tag.get("href"):
            return tag["href"].strip()[:2048]
        return None

    def _extract_headings(self, soup: BeautifulSoup) -> dict:
        headings: dict[str, list[str]] = {}
        for level in range(1, 7):
            tag_name = f"h{level}"
            tags = soup.find_all(tag_name)
            if tags:
                headings[tag_name] = [t.get_text(strip=True) for t in tags[:20]]
        return headings

    def _extract_links(self, soup: BeautifulSoup, base_url: str) -> tuple[list[str], list[str]]:
        """Extract and categorize links as internal or external."""
        base_netloc = urlparse(base_url).netloc.lower()
        base_bare = base_netloc[4:] if base_netloc.startswith("www.") else base_netloc
        internal: list[str] = []
        external: list[str] = []

        for anchor in soup.find_all("a", href=True):
            href = anchor["href"].strip()
            if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
                continue

            absolute = urljoin(base_url, href)
            parsed = urlparse(absolute)

            if parsed.scheme not in ("http", "https"):
                continue

            link_bare = parsed.netloc.lower()
            link_bare = link_bare[4:] if link_bare.startswith("www.") else link_bare
            if link_bare == base_bare:
                internal.append(absolute)
            else:
                external.append(absolute)

        return internal[:500], external[:200]

    def close(self) -> None:
        self.client.close()

    def __del__(self) -> None:
        self.close()
