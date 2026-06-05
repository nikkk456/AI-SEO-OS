"""
Google Search Console OAuth 2.0 client.

Handles the full OAuth flow (auth URL → code exchange → token refresh)
and data fetching from the Search Analytics API.

Scopes used:
  - https://www.googleapis.com/auth/webmasters.readonly

All data methods return empty lists/dicts on failure so callers degrade gracefully.
"""

from __future__ import annotations

import urllib.parse
from datetime import date, timedelta

import httpx

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

_SCOPES = "https://www.googleapis.com/auth/webmasters.readonly"
_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
_TOKEN_URL = "https://oauth2.googleapis.com/token"
_SC_BASE = "https://www.googleapis.com/webmasters/v3"
_TIMEOUT = 30


class GSCClient:
    """Google Search Console OAuth + data client."""

    def __init__(self) -> None:
        if not settings.google_client_id or not settings.google_client_secret:
            raise RuntimeError("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not configured")

    # ------------------------------------------------------------------
    # OAuth flow
    # ------------------------------------------------------------------

    def get_auth_url(self, state: str = "") -> str:
        """Return the Google OAuth consent screen URL to redirect the user to."""
        params = {
            "client_id": settings.google_client_id,
            "redirect_uri": settings.google_redirect_uri,
            "response_type": "code",
            "scope": _SCOPES,
            "access_type": "offline",   # request refresh token
            "prompt": "consent",        # force consent so refresh token is always returned
            "state": state,
        }
        return f"{_AUTH_URL}?{urllib.parse.urlencode(params)}"

    def exchange_code(self, code: str) -> dict:
        """
        Exchange the one-time authorization code for tokens.
        Returns: {access_token, refresh_token, expires_in, token_type}
        Raises on failure.
        """
        resp = httpx.post(
            _TOKEN_URL,
            data={
                "code": code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "redirect_uri": settings.google_redirect_uri,
                "grant_type": "authorization_code",
            },
            timeout=_TIMEOUT,
        )
        resp.raise_for_status()
        data = resp.json()
        if "error" in data:
            raise RuntimeError(f"GSC token exchange error: {data['error']} — {data.get('error_description')}")
        return data

    def refresh_access_token(self, refresh_token: str) -> str:
        """Get a fresh short-lived access token from a stored refresh token."""
        resp = httpx.post(
            _TOKEN_URL,
            data={
                "refresh_token": refresh_token,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "grant_type": "refresh_token",
            },
            timeout=_TIMEOUT,
        )
        resp.raise_for_status()
        data = resp.json()
        if "error" in data:
            raise RuntimeError(f"GSC token refresh error: {data['error']}")
        return data["access_token"]

    # ------------------------------------------------------------------
    # Property listing
    # ------------------------------------------------------------------

    def list_properties(self, refresh_token: str) -> list[str]:
        """
        Return all GSC-verified properties for the authenticated user.
        Each item is a property URL string (e.g. "sc-domain:example.com").
        """
        try:
            access_token = self.refresh_access_token(refresh_token)
            resp = httpx.get(
                f"{_SC_BASE}/sites",
                headers={"Authorization": f"Bearer {access_token}"},
                timeout=_TIMEOUT,
            )
            resp.raise_for_status()
            sites = resp.json().get("siteEntry") or []
            return [s["siteUrl"] for s in sites if s.get("siteUrl")]
        except Exception as exc:
            logger.warning("GSC list_properties failed", error=str(exc))
            return []

    # ------------------------------------------------------------------
    # Search Analytics
    # ------------------------------------------------------------------

    def get_search_analytics(
        self,
        refresh_token: str,
        property_url: str,
        days: int = 28,
        row_limit: int = 1000,
    ) -> list[dict]:
        """
        Fetch clicks, impressions, CTR, and average position per (page, query).

        Returns a list of dicts:
          {page_url, keyword, clicks, impressions, ctr, position}

        Capped at row_limit rows (GSC max is 25000; 1000 is enough for our use).
        """
        try:
            access_token = self.refresh_access_token(refresh_token)
            end_date = date.today() - timedelta(days=3)   # GSC has ~3 day lag
            start_date = end_date - timedelta(days=days - 1)

            payload = {
                "startDate": start_date.isoformat(),
                "endDate": end_date.isoformat(),
                "dimensions": ["page", "query"],
                "rowLimit": row_limit,
                "startRow": 0,
            }

            encoded_property = urllib.parse.quote(property_url, safe="")
            resp = httpx.post(
                f"{_SC_BASE}/sites/{encoded_property}/searchAnalytics/query",
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Content-Type": "application/json",
                },
                json=payload,
                timeout=_TIMEOUT,
            )
            resp.raise_for_status()

            rows = resp.json().get("rows") or []
            results: list[dict] = []
            for row in rows:
                keys = row.get("keys") or []
                if len(keys) < 2:
                    continue
                results.append({
                    "page_url": keys[0],
                    "keyword": keys[1],
                    "clicks": int(row.get("clicks") or 0),
                    "impressions": int(row.get("impressions") or 0),
                    "ctr": round(float(row.get("ctr") or 0) * 100, 2),       # stored as 0–100 %
                    "position": round(float(row.get("position") or 0), 1),
                })

            logger.info(
                "GSC search analytics fetched",
                property=property_url,
                rows=len(results),
                days=days,
            )
            return results

        except Exception as exc:
            logger.warning(
                "GSC get_search_analytics failed",
                property=property_url,
                error=str(exc),
            )
            return []
