import re
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

# Query params that never change page content — analytics/attribution noise.
# Keeping them creates duplicate Page rows for the same real page (e.g. the same
# /blog crawled as ?utm_source=X, ?utm_medium=Y, ...), which corrupts every
# site-level average downstream.
TRACKING_PARAMS = {
    "gclid", "fbclid", "msclkid", "dclid", "twclid", "yclid", "igshid",
    "mc_cid", "mc_eid", "_hsenc", "_hsmi", "s_kwcid", "mkt_tok",
    "ref", "ref_src", "source", "audience", "utm_source_url",
    "var", "variant",  # A/B-test variant markers (?var=f) — same page
}
_TRACKING_PREFIXES = ("utm_", "hsa_", "pk_", "mtm_")
# Webflow-style collection pagination params look like "fcc3f6d8_page=2".
_PAGINATION_PARAM = re.compile(r"(^|_)page$", re.IGNORECASE)


def _is_tracking_param(key: str) -> bool:
    # Malformed real-world queries produce keys like "?utm_source" or
    # " Components of X" — normalise before matching.
    k = key.lower().strip("?& +")
    return (
        k in TRACKING_PARAMS
        or k.startswith(_TRACKING_PREFIXES)
        or bool(_PAGINATION_PARAM.search(k))
    )


def strip_tracking_params(query: str) -> str:
    """Drop tracking/pagination params (and empty-valued params) from a query string."""
    if not query:
        return ""
    params = parse_qs(query, keep_blank_values=True)
    kept = {
        k: [v for v in vals if v != ""]
        for k, vals in params.items()
        if not _is_tracking_param(k)
    }
    kept = {k: vals for k, vals in kept.items() if vals}
    return urlencode(sorted(kept.items()), doseq=True) if kept else ""


def canonical_page_url(url: str) -> str:
    """
    Canonical identity of a page for deduplication — www/non-www agnostic,
    fragment-free, tracking-param-free. Two URLs with the same canonical form
    are the same page and must be scored once.
    """
    parsed = urlparse(url or "")
    host = parsed.netloc.lower()
    if host.startswith("www."):
        host = host[4:]
    path = parsed.path.rstrip("/") or "/"
    query = strip_tracking_params(parsed.query)
    return urlunparse((parsed.scheme.lower() or "https", host, path, "", query, ""))


# URL path patterns to skip (login, cart, privacy, tags, etc.)
SKIP_PATTERNS = [
    "/login", "/signin", "/signup", "/register",
    "/cart", "/checkout", "/account",
    "/privacy", "/terms", "/cookie",
    "/tag/", "/tags/",
    "/author/", "/page/",
    "/wp-admin", "/wp-login",
    "/feed", "/rss",
    "/.well-known",
    "/cdn-cgi/",
]

# File extensions to skip
SKIP_EXTENSIONS = {
    ".pdf", ".jpg", ".jpeg", ".png", ".gif", ".svg", ".webp",
    ".mp3", ".mp4", ".avi", ".mov",
    ".zip", ".tar", ".gz", ".rar",
    ".css", ".js", ".xml", ".json",
    ".woff", ".woff2", ".ttf", ".eot",
}


def normalize_url(url: str) -> str | None:
    """
    Normalize a URL to avoid duplication.

    - Strip fragments
    - Strip trailing slashes
    - Sort query params
    - Lowercase scheme and host
    """
    if not url:
        return None

    parsed = urlparse(url)

    # Only http/https
    if parsed.scheme not in ("http", "https"):
        return None

    # Lowercase scheme and netloc
    scheme = parsed.scheme.lower()
    netloc = parsed.netloc.lower()

    if not netloc:
        return None

    # Normalize path
    path = parsed.path.rstrip("/") or "/"

    # Drop tracking/pagination params, sort the rest
    sorted_query = strip_tracking_params(parsed.query)

    # Reconstruct without fragment
    normalized = urlunparse((scheme, netloc, path, parsed.params, sorted_query, ""))
    return normalized


def should_skip_url(url: str) -> bool:
    """Determine if a URL should be skipped based on patterns and extensions."""
    parsed = urlparse(url)
    path_lower = parsed.path.lower()

    # Check file extensions
    for ext in SKIP_EXTENSIONS:
        if path_lower.endswith(ext):
            return True

    # Check path patterns
    for pattern in SKIP_PATTERNS:
        if pattern in path_lower:
            return True

    return False
