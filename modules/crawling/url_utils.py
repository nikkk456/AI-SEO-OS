from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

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

    # Sort query params
    query_params = parse_qs(parsed.query, keep_blank_values=True)
    sorted_query = urlencode(sorted(query_params.items()), doseq=True) if query_params else ""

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
