"""
Link Sanitizer — deterministic post-generation URL hygiene.

Runs on every generated article, after the writer and before the audit:

  1. TRACKING PARAMS: strips utm_* / fbclid / gclid / … from every URL. The
     writer is told never to add them, but the guarantee is enforced here, not
     in the prompt.
  2. HALLUCINATION GUARD: a markdown link whose URL is not in the article's
     evidence set (cta_url, internal candidates, sourced statistics, competitor
     fact-sheet sources, own domain) is DE-LINKED — the anchor text stays, the
     fabricated URL goes. Bare URLs outside the evidence set are removed.

Pure functions, no LLM, no DB.
"""

from __future__ import annotations

import re
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

from core.logging import get_logger

logger = get_logger(__name__)

_TRACKING_EXACT = {
    "fbclid", "gclid", "gclsrc", "dclid", "msclkid", "yclid", "twclid", "igshid",
    "mc_eid", "mc_cid", "_hsenc", "_hsmi", "vero_id", "wickedid", "oly_enc_id",
    "oly_anon_id", "s_kwcid", "srsltid", "ref_src", "spm",
}
_TRACKING_PREFIXES = ("utm_", "pk_", "mtm_", "matomo_", "hsa_")

_MD_LINK_RE = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+)\)")
_BARE_URL_RE = re.compile(r"(?<!\()(?<!\]\()https?://[^\s)\]}>\"',]+")


def sanitize_url(url: str) -> str:
    """Strip tracking parameters; leave everything else exactly as it was."""
    try:
        parts = urlsplit(url)
        if not parts.query:
            return url
        kept = [
            (k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
            if not (k.lower() in _TRACKING_EXACT or k.lower().startswith(_TRACKING_PREFIXES))
        ]
        return urlunsplit((parts.scheme, parts.netloc, parts.path,
                           urlencode(kept, doseq=True), parts.fragment))
    except Exception:
        return url


def _normalize(url: str) -> str:
    return sanitize_url(url).rstrip("/").lower()


def _allowed(url: str, allowed_norm: set[str], own_domains: set[str]) -> bool:
    n = _normalize(url)
    if n in allowed_norm:
        return True
    try:
        host = urlsplit(url).netloc.lower().removeprefix("www.")
    except Exception:
        return False
    return host in own_domains


def collect_evidence_urls(research: dict) -> set[str]:
    """Every URL the writer was legitimately given."""
    urls: set[str] = set()
    bc = research.get("business_context") or {}
    if bc.get("cta_url"):
        urls.add(bc["cta_url"])
    for cand in research.get("internal_link_candidates") or []:
        if cand.get("url"):
            urls.add(cand["url"])
    for st in research.get("sourced_statistics") or []:
        if st.get("source_url"):
            urls.add(st["source_url"])
    for sheet in research.get("comparison_competitors") or []:
        for u in sheet.get("source_urls") or []:
            urls.add(u)
    return urls


def sanitize_article(article: dict, research: dict) -> tuple[dict, dict]:
    """Sanitize every text field in place. Returns (article, report)."""
    evidence = collect_evidence_urls(research)
    allowed_norm = {_normalize(u) for u in evidence}
    own_domains: set[str] = set()
    bc = research.get("business_context") or {}
    if bc.get("cta_url"):
        try:
            own_domains.add(urlsplit(bc["cta_url"]).netloc.lower().removeprefix("www."))
        except Exception:
            pass

    report = {"tracking_stripped": 0, "links_removed": 0}

    def clean_text(text: str) -> str:
        if not text or "http" not in text:
            return text

        def md_repl(m: re.Match) -> str:
            anchor, url = m.group(1), m.group(2)
            cleaned = sanitize_url(url)
            if cleaned != url:
                report["tracking_stripped"] += 1
            if not _allowed(cleaned, allowed_norm, own_domains):
                report["links_removed"] += 1
                return anchor  # keep the prose, drop the fabricated URL
            return f"[{anchor}]({cleaned})"

        text = _MD_LINK_RE.sub(md_repl, text)

        def bare_repl(m: re.Match) -> str:
            url = m.group(0).rstrip(".,;:!?")
            tail = m.group(0)[len(url):]
            cleaned = sanitize_url(url)
            if cleaned != url:
                report["tracking_stripped"] += 1
            if not _allowed(cleaned, allowed_norm, own_domains):
                report["links_removed"] += 1
                return tail
            return cleaned + tail

        return _BARE_URL_RE.sub(bare_repl, text)

    article["introduction"] = clean_text(article.get("introduction") or "")
    article["conclusion"] = clean_text(article.get("conclusion") or "")
    for s in article.get("sections") or []:
        s["content"] = clean_text(s.get("content") or "")
    for f in article.get("faq") or []:
        f["answer"] = clean_text(f.get("answer") or "")

    if report["tracking_stripped"] or report["links_removed"]:
        logger.info("article_links_sanitized", **report)
    return article, report
