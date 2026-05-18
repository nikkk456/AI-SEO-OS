"""
DataForSEO HTTP client.

Uses HTTP Basic Auth (login:password).
All methods return empty/None on failure so callers can degrade gracefully.

Endpoints used:
  - /v3/keywords_data/google_ads/search_volume/live  (~$0.0075 / 1000 keywords)
  - /v3/dataforseo_labs/google/keyword_suggestions/live  (~$0.025 / task)
"""

from __future__ import annotations

import httpx

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

_BASE = "https://api.dataforseo.com"
_TIMEOUT = 30


class DataForSEOClient:
    def __init__(self) -> None:
        if not settings.dataforseo_login or not settings.dataforseo_password:
            raise RuntimeError("DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD not configured")
        self._auth = (settings.dataforseo_login, settings.dataforseo_password)

    # ------------------------------------------------------------------
    # Keywords Data — Google Ads search volume
    # ------------------------------------------------------------------

    def get_search_volumes(
        self,
        keywords: list[str],
        location_code: int = 2840,   # 2840 = United States
        language_code: str = "en",
    ) -> dict[str, dict]:
        """
        Return search volume, CPC, competition for a batch of keywords.
        Result: {keyword: {search_volume, cpc, competition, monthly_searches}}
        Monthly_searches is a list of {year, month, search_volume} dicts.
        """
        if not keywords:
            return {}

        payload = [{
            "keywords": keywords[:1000],
            "location_code": location_code,
            "language_code": language_code,
        }]

        try:
            items = self._post("/v3/keywords_data/google_ads/search_volume/live", payload)
            out: dict[str, dict] = {}
            for item in items:
                kw = item.get("keyword")
                if kw:
                    out[kw] = {
                        "search_volume": item.get("search_volume") or 0,
                        "cpc": round(float(item.get("cpc") or 0), 2),
                        "competition": round(float(item.get("competition") or 0), 4),
                        "monthly_searches": item.get("monthly_searches") or [],
                    }
            logger.info("DataForSEO volumes fetched", keywords=len(out))
            return out
        except Exception as exc:
            logger.warning("DataForSEO search volume failed", error=str(exc))
            return {}

    # ------------------------------------------------------------------
    # DataForSEO Labs — keyword suggestions with difficulty
    # ------------------------------------------------------------------

    def get_keyword_suggestions(
        self,
        keyword: str,
        limit: int = 20,
        location_code: int = 2840,
        language_code: str = "en",
    ) -> list[dict]:
        """
        Return keyword suggestions for a seed with volume + difficulty.
        Each item: {keyword, search_volume, keyword_difficulty, cpc, competition}
        Only returns keywords with search_volume > 0.
        """
        payload = [{
            "keyword": keyword,
            "location_code": location_code,
            "language_code": language_code,
            "limit": limit,
        }]

        try:
            results = self._post(
                "/v3/dataforseo_labs/google/keyword_suggestions/live", payload
            )
            suggestions: list[dict] = []
            for result in results:
                for item in result.get("items") or []:
                    kw_info = item.get("keyword_info") or {}
                    kw_props = item.get("keyword_properties") or {}
                    vol = kw_info.get("search_volume") or 0
                    if vol <= 0:
                        continue
                    suggestions.append({
                        "keyword": item.get("keyword", ""),
                        "search_volume": vol,
                        "keyword_difficulty": kw_props.get("keyword_difficulty"),
                        "cpc": round(float(kw_info.get("cpc") or 0), 2),
                        "competition": round(float(kw_info.get("competition") or 0), 4),
                    })
            logger.info(
                "DataForSEO suggestions fetched",
                seed=keyword,
                count=len(suggestions),
            )
            return suggestions
        except Exception as exc:
            logger.warning(
                "DataForSEO keyword suggestions failed",
                keyword=keyword,
                error=str(exc),
            )
            return []

    # ------------------------------------------------------------------
    # Internal
    # ------------------------------------------------------------------

    def _post(self, endpoint: str, payload: list[dict]) -> list[dict]:
        resp = httpx.post(
            f"{_BASE}{endpoint}",
            auth=self._auth,
            json=payload,
            timeout=_TIMEOUT,
        )
        resp.raise_for_status()
        data = resp.json()

        status = data.get("status_code")
        if status not in (20000, 20100):
            raise RuntimeError(
                f"DataForSEO API error {status}: {data.get('status_message')}"
            )

        # Flatten all task results into a single list
        items: list[dict] = []
        for task in data.get("tasks") or []:
            task_status = task.get("status_code")
            if task_status not in (20000, 20100):
                logger.warning(
                    "DataForSEO task error",
                    code=task_status,
                    msg=task.get("status_message"),
                )
                continue
            for result in task.get("result") or []:
                items.append(result)
        return items
