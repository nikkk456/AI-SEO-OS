"""
DataForSEO HTTP client.

Uses HTTP Basic Auth (login:password).
All methods return empty/None on failure so callers can degrade gracefully.

Endpoints used:
  - /v3/keywords_data/google_ads/search_volume/live  (~$0.0075 / 1000 keywords)
  - /v3/dataforseo_labs/google/keyword_suggestions/live  (~$0.025 / task)
  - /v3/dataforseo_labs/google/domain_intersection/live  (~$0.02 / task) — competitor gap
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
        location_code: int = 2356,   # 2356 = India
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
                        "cpc": _safe_float(item.get("cpc"), 2),
                        "competition": _safe_float(item.get("competition"), 4),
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
        location_code: int = 2356,   # 2356 = India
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
                        "cpc": _safe_float(kw_info.get("cpc"), 2),
                        "competition": _safe_float(kw_info.get("competition"), 4),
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
    # DataForSEO Labs — Domain Intersection (competitor keyword gap)
    # ------------------------------------------------------------------

    def get_competitor_keyword_gap(
        self,
        our_domain: str,
        competitor_domain: str,
        location_code: int = 2356,   # 2356 = India
        language_code: str = "en",
        limit: int = 200,
    ) -> list[dict]:
        """
        Keywords the competitor ranks for that WE do not — the content gap.

        Uses Domain Intersection with intersections=False, which returns keywords
        where target1 (competitor) ranks but target2 (our domain) does not.

        Each item:
            {keyword, search_volume, keyword_difficulty, cpc,
             competitor_position, our_position}
        Only returns keywords with search_volume > 0. Sorted by volume desc.
        """
        our = _clean_domain(our_domain)
        comp = _clean_domain(competitor_domain)
        if not our or not comp:
            return []

        payload = [{
            # target1 = competitor (the one ranking), target2 = us.
            "target1": comp,
            "target2": our,
            "intersections": False,   # keywords target1 ranks for, target2 doesn't
            "location_code": location_code,
            "language_code": language_code,
            "limit": min(limit, 1000),
            "order_by": ["keyword_data.keyword_info.search_volume,desc"],
        }]

        try:
            results = self._post(
                "/v3/dataforseo_labs/google/domain_intersection/live", payload
            )
            gaps: list[dict] = []
            for result in results:
                for item in result.get("items") or []:
                    kw_data = item.get("keyword_data") or {}
                    kw_info = kw_data.get("keyword_info") or {}
                    kw_props = kw_data.get("keyword_properties") or {}
                    vol = kw_info.get("search_volume") or 0
                    if vol <= 0:
                        continue

                    comp_el = item.get("first_domain_serp_element") or {}
                    our_el = item.get("second_domain_serp_element") or {}

                    gaps.append({
                        "keyword": kw_data.get("keyword", ""),
                        "search_volume": vol,
                        "keyword_difficulty": kw_props.get("keyword_difficulty"),
                        "cpc": _safe_float(kw_info.get("cpc"), 2),
                        "competitor_position": comp_el.get("rank_absolute")
                            or comp_el.get("rank_group"),
                        "our_position": our_el.get("rank_absolute")
                            or our_el.get("rank_group"),
                    })

            gaps.sort(key=lambda g: g["search_volume"], reverse=True)
            logger.info(
                "DataForSEO competitor gap fetched",
                competitor=comp,
                our_domain=our,
                count=len(gaps),
            )
            return gaps
        except Exception as exc:
            logger.warning(
                "DataForSEO competitor gap failed",
                competitor=competitor_domain,
                our_domain=our_domain,
                error=str(exc),
            )
            return []

    # ------------------------------------------------------------------
    # SERP — live Google organic SERP (organic + PAA + related + features)
    # ------------------------------------------------------------------

    def get_serp(
        self,
        keyword: str,
        location_code: int = 2356,   # 2356 = India
        language_code: str = "en",
        depth: int = 10,
    ) -> dict:
        """
        Live Google SERP for one keyword. Powers Phase-0 content-type
        classification + SERP-intelligence storage (article-generation pipeline).

        Endpoint: /v3/serp/google/organic/live/advanced (one task per keyword —
        cost mandate: call only for the top-5 brief topics, never in bulk).

        Returns a structured dict (degrades to an empty shape on any failure):
          {
            "keyword": str,
            "organic": [{"rank", "title", "url", "domain", "description"}],
            "paa_questions": [str],          # People-Also-Ask
            "related_searches": [str],       # autocomplete/related proxy
            "serp_features": [str],          # distinct item types present in SERP
            "featured_snippet": {"title","url"} | None,
          }
        """
        payload = [{
            "keyword": keyword,
            "location_code": location_code,
            "language_code": language_code,
            "depth": depth,
            "people_also_ask_click_depth": 1,
        }]

        try:
            results = self._post("/v3/serp/google/organic/live/advanced", payload)
            if not results:
                return _empty_serp(keyword)

            res = results[0]
            items = res.get("items") or []

            organic: list[dict] = []
            paa: list[str] = []
            related: list[str] = []
            features: list[str] = []
            featured: dict | None = None

            for it in items:
                itype = it.get("type")
                if itype:
                    features.append(itype)

                if itype == "organic":
                    organic.append({
                        "rank": it.get("rank_absolute") or it.get("rank_group"),
                        "title": it.get("title") or "",
                        "url": it.get("url") or "",
                        "domain": it.get("domain") or "",
                        "description": it.get("description") or "",
                    })
                elif itype == "people_also_ask":
                    for sub in it.get("items") or []:
                        q = sub.get("title")
                        if q:
                            paa.append(q)
                elif itype == "related_searches":
                    for s in it.get("items") or []:
                        if isinstance(s, str):
                            related.append(s)
                elif itype == "featured_snippet" and featured is None:
                    featured = {"title": it.get("title") or "", "url": it.get("url") or ""}

            out = {
                "keyword": keyword,
                "organic": organic[:depth],
                "paa_questions": _dedup_keep_order(paa),
                "related_searches": _dedup_keep_order(related),
                "serp_features": sorted(set(features)),
                "featured_snippet": featured,
            }
            logger.info(
                "DataForSEO SERP fetched",
                keyword=keyword,
                organic=len(out["organic"]),
                paa=len(out["paa_questions"]),
                features=len(out["serp_features"]),
            )
            return out
        except Exception as exc:
            logger.warning("DataForSEO SERP failed", keyword=keyword, error=str(exc))
            return _empty_serp(keyword)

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


def _empty_serp(keyword: str) -> dict:
    """Empty SERP shape so callers degrade gracefully on failure."""
    return {
        "keyword": keyword,
        "organic": [],
        "paa_questions": [],
        "related_searches": [],
        "serp_features": [],
        "featured_snippet": None,
    }


def _dedup_keep_order(items: list[str]) -> list[str]:
    """De-duplicate a list of strings while preserving first-seen order."""
    seen: set[str] = set()
    out: list[str] = []
    for s in items:
        key = (s or "").strip().lower()
        if key and key not in seen:
            seen.add(key)
            out.append(s.strip())
    return out


def _clean_domain(domain: str | None) -> str:
    """Strip scheme, www, path and trailing slash — DataForSEO wants bare domains."""
    if not domain:
        return ""
    d = domain.strip().lower()
    for prefix in ("https://", "http://"):
        if d.startswith(prefix):
            d = d[len(prefix):]
    if d.startswith("www."):
        d = d[4:]
    d = d.split("/")[0].strip()
    return d


def _safe_float(value, ndigits: int = 2) -> float:
    """
    Convert a DataForSEO numeric field to float safely.
    DataForSEO sometimes returns strings like "LOW" or "HIGH" for
    competition/CPC fields instead of a numeric value.
    """
    try:
        return round(float(value or 0), ndigits)
    except (TypeError, ValueError):
        return 0.0
