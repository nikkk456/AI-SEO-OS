"""
Headless-browser renderer for JavaScript-rendered pages.

Many modern sites (React / Vue / Next.js SPAs) ship an almost-empty HTML
shell and build the real content client-side with JavaScript. A plain HTTP
fetch (httpx) never executes that JavaScript, so the page looks empty and
nothing useful can be extracted.

This renderer drives a real Chromium (via Playwright, already installed in the
image) to execute the page's JavaScript and return the fully rendered DOM. It
is used by the crawl orchestrator only as a *fallback* — when the static HTML
yields little or no extractable text — so content-heavy server-rendered sites
pay no rendering cost.

A single browser instance is launched lazily and reused for the whole crawl,
then closed. Any failure degrades gracefully to None so a render problem can
never break the crawl.
"""

from core.logging import get_logger

try:
    from playwright.sync_api import sync_playwright
except ImportError:  # pragma: no cover - playwright is a hard dependency in the image
    sync_playwright = None

logger = get_logger(__name__)

# A realistic desktop User-Agent — some SPAs / CDNs behave differently for
# obvious bot UAs, and we want the same DOM a real visitor would see.
RENDER_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36"
)


class BrowserRenderer:
    """Lazily-launched, reusable headless Chromium renderer."""

    def __init__(self, timeout_ms: int = 45000):
        self.timeout_ms = timeout_ms
        self._pw = None
        self._browser = None
        self._unavailable = sync_playwright is None

    def _ensure_browser(self):
        if self._browser is not None:
            return self._browser
        self._pw = sync_playwright().start()
        self._browser = self._pw.chromium.launch(
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
        )
        return self._browser

    def render(self, url: str) -> str | None:
        """Return the fully rendered HTML for a URL, or None on any failure."""
        if self._unavailable:
            return None

        page = None
        try:
            browser = self._ensure_browser()
            page = browser.new_page(user_agent=RENDER_USER_AGENT)
            # 'networkidle' waits for the JS app to finish its initial data
            # fetches; fall back to 'load' if the site never goes idle.
            try:
                page.goto(url, wait_until="networkidle", timeout=self.timeout_ms)
            except Exception:
                page.goto(url, wait_until="load", timeout=self.timeout_ms)
            # Small settle for any post-load client rendering.
            page.wait_for_timeout(600)
            return page.content()
        except Exception as e:
            logger.warning("Browser render failed", url=url, error=str(e))
            return None
        finally:
            if page is not None:
                try:
                    page.close()
                except Exception:
                    pass

    def close(self) -> None:
        try:
            if self._browser is not None:
                self._browser.close()
            if self._pw is not None:
                self._pw.stop()
        except Exception as e:  # pragma: no cover
            logger.debug("Renderer close failed", error=str(e))
        finally:
            self._browser = None
            self._pw = None
