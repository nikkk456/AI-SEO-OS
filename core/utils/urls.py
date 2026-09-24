"""
URL normalisation shared by every path that registers a website.

Lived in apps/api/routes/auth.py as a private helper until the agency
"add a client site" flow needed the same behaviour. Two callers storing domains
differently is how a site ends up crawled twice under www and non-www, so it
belongs in one place.
"""

from __future__ import annotations

from urllib.parse import urlparse

import httpx

from core.logging import get_logger

logger = get_logger(__name__)


async def resolve_canonical_root(raw: str) -> tuple[str, str]:
    """Return (root_url, domain) for an entered site.

    Follows the homepage redirect once, so `cricfight.in` is stored as its
    canonical host `www.cricfight.in`. Storing the canonical host avoids the
    www ↔ non-www crawl divergence at the source.

    Best-effort: on any network failure or timeout we fall back to the entered
    host. The crawler also handles redirects, so this is normalisation rather
    than correctness — adding a site must never hang on a slow server, hence
    the short timeout.

    Returns ("", "") when the input cannot be parsed as a host at all, which
    the caller should treat as a validation error.
    """
    raw = (raw or "").strip()
    if not raw:
        return "", ""
    if not raw.startswith(("http://", "https://")):
        raw = "https://" + raw

    parsed = urlparse(raw)
    if not parsed.netloc:
        return "", ""

    fallback = (f"{parsed.scheme}://{parsed.netloc}", parsed.netloc)
    try:
        async with httpx.AsyncClient(
            follow_redirects=True, timeout=5.0,
            headers={"User-Agent": "Mozilla/5.0 (compatible; SEO-OS/1.0)"},
        ) as client:
            resp = await client.get(fallback[0])
            final = urlparse(str(resp.url))
            if final.netloc:
                return f"{final.scheme}://{final.netloc}", final.netloc
    except Exception as exc:  # noqa: BLE001 — best-effort; keep the entered host
        logger.debug("canonical resolve failed; using entered host",
                     url=fallback[0], error=str(exc))
    return fallback
