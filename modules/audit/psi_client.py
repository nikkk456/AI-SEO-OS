"""
Google PageSpeed Insights API client.

Runs on top 10 priority pages only. Returns performance/accessibility/SEO scores.
Gracefully skips if API key not configured or on any error.
"""

from __future__ import annotations

import time

import httpx

from core.logging import get_logger

logger = get_logger(__name__)

PSI_URL = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed"
CATEGORIES = ["performance", "accessibility", "best-practices", "seo"]
REQUEST_DELAY = 1.0  # seconds between calls (PSI rate limit: 60/min with key)
MAX_CONSECUTIVE_FAILURES = 2  # abort PSI if this many calls fail in a row (network unreachable)


class PSIClient:
    def __init__(self, api_key: str = "") -> None:
        self.api_key = api_key or ""

    def audit(self, url: str, strategy: str = "mobile") -> dict | None:
        """
        Call PSI for one URL. Returns score dict or None on any failure.
        Scores are integers 0-100.
        """
        params: dict = {
            "url": url,
            "strategy": strategy,
            "category": CATEGORIES,
        }
        if self.api_key:
            params["key"] = self.api_key

        try:
            resp = httpx.get(PSI_URL, params=params, timeout=15.0)
            resp.raise_for_status()
            data = resp.json()
        except Exception as exc:
            logger.warning("psi_audit_failed", url=url, error=str(exc))
            return None

        cats = data.get("lighthouseResult", {}).get("categories", {})
        scores = {}
        for cat in CATEGORIES:
            val = cats.get(cat, {}).get("score")
            scores[cat.replace("-", "_")] = int(val * 100) if val is not None else None

        logger.info("psi_audit_complete", url=url, strategy=strategy, seo=scores.get("seo"))
        return scores

    def audit_pages(self, pages: list[dict]) -> dict[str, dict]:
        """
        Audit a list of {page_id, url} dicts. Returns {page_id: scores}.
        Aborts early if consecutive failures suggest network is unreachable.
        """
        results: dict[str, dict] = {}
        consecutive_failures = 0
        for i, p in enumerate(pages):
            if i > 0:
                time.sleep(REQUEST_DELAY)
            scores = self.audit(p["url"])
            if scores:
                results[p["page_id"]] = scores
                consecutive_failures = 0
            else:
                consecutive_failures += 1
                if consecutive_failures >= MAX_CONSECUTIVE_FAILURES:
                    logger.warning(
                        "psi_aborting_early",
                        reason="too many consecutive failures — PSI likely unreachable from this environment",
                        processed=i + 1,
                        total=len(pages),
                    )
                    break
        return results
