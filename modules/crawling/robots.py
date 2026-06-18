from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

import httpx

from core.logging import get_logger
from modules.crawling.fetcher import DEFAULT_HEADERS

logger = get_logger(__name__)


class RobotsParser:
    """Parse and respect robots.txt rules."""

    def __init__(self, root_url: str):
        self.root_url = root_url
        self.robots_url = f"{root_url.rstrip('/')}/robots.txt"
        self._parser = RobotFileParser()
        self._fetched = False

    def fetch(self) -> None:
        """Fetch and parse the robots.txt file."""
        try:
            response = httpx.get(
                self.robots_url, timeout=10, follow_redirects=True, headers=DEFAULT_HEADERS
            )
            if response.status_code == 200:
                self._parser.parse(response.text.splitlines())
                self._fetched = True
                logger.info("Parsed robots.txt", url=self.robots_url)
            else:
                logger.info("No robots.txt found", status_code=response.status_code)
        except httpx.RequestError as e:
            logger.warning("Failed to fetch robots.txt", error=str(e))

    def can_fetch(self, url: str, user_agent: str = "*") -> bool:
        """Check if a URL is allowed by robots.txt."""
        if not self._fetched:
            return True
        return self._parser.can_fetch(user_agent, url)

    @property
    def sitemaps(self) -> list[str]:
        """Get sitemap URLs from robots.txt."""
        if not self._fetched:
            return []
        sitemaps = self._parser.site_maps()
        return sitemaps if sitemaps else []
