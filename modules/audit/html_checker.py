"""
HTML-based SEO checker — parses Page.raw_html from DB (no live HTTP calls).

Returns per-page check results and the minimal HTML snippets needed for AI fixes.
"""

from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING

from bs4 import BeautifulSoup

if TYPE_CHECKING:
    from core.database.models import Page

# Severity weights for score calculation
SEVERITY_WEIGHTS = {"critical": 25, "high": 10, "medium": 5, "low": 2}


class HtmlChecker:
    def check(self, page: "Page") -> dict:
        """
        Parse page.raw_html and run all SEO checks.

        Returns:
            {
                seo_score: int (0-100),
                failed_checks: list[dict],
                html_snippets: dict  # {check_id: str} for AI fix generation
            }
        """
        raw_html = page.raw_html or ""
        if not raw_html.strip():
            return {
                "seo_score": 0,
                "failed_checks": [
                    {
                        "check_id": "no_html",
                        "title": "No HTML content stored",
                        "severity": "critical",
                        "current_value": None,
                        "details": "Page has no stored HTML — may not have been crawled successfully.",
                    }
                ],
                "html_snippets": {},
            }

        soup = BeautifulSoup(raw_html, "lxml")
        failed: list[dict] = []
        snippets: dict[str, str] = {}

        # --- TITLE checks ---
        title_tag = soup.find("title")
        title_text = title_tag.get_text(strip=True) if title_tag else ""

        if not title_tag or not title_text:
            failed.append({
                "check_id": "title_missing",
                "title": "Title tag missing",
                "severity": "critical",
                "current_value": None,
                "details": "Page has no <title> tag. This is the most important on-page SEO element.",
            })
            snippets["title_missing"] = "<title> tag not found in <head>"
        elif len(title_text) < 30:
            failed.append({
                "check_id": "title_length",
                "title": "Title too short",
                "severity": "high",
                "current_value": f"{len(title_text)} chars: \"{title_text}\"",
                "details": "Title should be 30–60 characters. Short titles miss keyword opportunities.",
            })
            snippets["title_length"] = str(title_tag)
        elif len(title_text) > 60:
            failed.append({
                "check_id": "title_length",
                "title": "Title too long",
                "severity": "high",
                "current_value": f"{len(title_text)} chars: \"{title_text[:60]}...\"",
                "details": "Title exceeds 60 characters — Google will truncate it in search results.",
            })
            snippets["title_length"] = str(title_tag)

        # --- META DESCRIPTION checks ---
        meta_desc_tag = soup.find("meta", attrs={"name": re.compile(r"^description$", re.I)})
        meta_desc = meta_desc_tag.get("content", "").strip() if meta_desc_tag else ""

        if not meta_desc_tag or not meta_desc:
            failed.append({
                "check_id": "meta_desc_missing",
                "title": "Meta description missing",
                "severity": "critical",
                "current_value": None,
                "details": "No meta description found. Google uses this for search snippet text, affecting CTR.",
            })
            head_tag = soup.find("head")
            snippets["meta_desc_missing"] = str(head_tag)[:800] if head_tag else "<head> not found"
        elif len(meta_desc) > 160:
            failed.append({
                "check_id": "meta_desc_length",
                "title": "Meta description too long",
                "severity": "high",
                "current_value": f"{len(meta_desc)} chars",
                "details": "Meta description exceeds 160 characters and will be truncated in search results.",
            })
            snippets["meta_desc_length"] = str(meta_desc_tag)

        # --- H1 checks ---
        h1_tags = soup.find_all("h1")
        if not h1_tags:
            failed.append({
                "check_id": "h1_missing",
                "title": "H1 heading missing",
                "severity": "critical",
                "current_value": None,
                "details": "No <h1> tag found. The H1 is a primary signal for page topic.",
            })
            snippets["h1_missing"] = f"Title: {title_text}" if title_text else "No title or H1"
        elif len(h1_tags) > 1:
            h1_texts = [h.get_text(strip=True)[:80] for h in h1_tags]
            failed.append({
                "check_id": "h1_multiple",
                "title": f"Multiple H1 tags ({len(h1_tags)} found)",
                "severity": "high",
                "current_value": " | ".join(h1_texts),
                "details": "Multiple H1 tags confuse search engines about the primary topic.",
            })
            snippets["h1_multiple"] = "\n".join(str(h) for h in h1_tags)
        else:
            h1_text = h1_tags[0].get_text(strip=True)
            # H1 vs title mismatch check
            if title_text and h1_text and _text_similarity(title_text, h1_text) < 0.2:
                failed.append({
                    "check_id": "h1_keyword_mismatch",
                    "title": "H1 and title have very different keywords",
                    "severity": "medium",
                    "current_value": f"Title: \"{title_text[:50]}\" | H1: \"{h1_text[:50]}\"",
                    "details": "H1 and title share few keywords. They should reinforce the same topic.",
                })
                snippets["h1_keyword_mismatch"] = f"{str(title_tag)}\n{str(h1_tags[0])}"

        # --- CANONICAL check ---
        canonical = soup.find("link", attrs={"rel": "canonical"})
        if not canonical:
            failed.append({
                "check_id": "canonical_missing",
                "title": "Canonical tag missing",
                "severity": "high",
                "current_value": None,
                "details": "No <link rel='canonical'> found. Without it, duplicate content issues can arise.",
            })
            head_tag = soup.find("head")
            snippets["canonical_missing"] = str(head_tag)[:600] if head_tag else ""

        # --- VIEWPORT check ---
        viewport = soup.find("meta", attrs={"name": re.compile(r"^viewport$", re.I)})
        if not viewport:
            failed.append({
                "check_id": "viewport_missing",
                "title": "Viewport meta tag missing",
                "severity": "critical",
                "current_value": None,
                "details": "Missing viewport meta tag. Page will not render correctly on mobile devices.",
            })
            snippets["viewport_missing"] = '<meta name="viewport" content="width=device-width, initial-scale=1"> — add this inside <head>'

        # --- NOINDEX check ---
        robots_meta = soup.find("meta", attrs={"name": re.compile(r"^robots$", re.I)})
        if robots_meta:
            content = robots_meta.get("content", "").lower()
            if "noindex" in content:
                failed.append({
                    "check_id": "noindex_set",
                    "title": "Page is set to noindex",
                    "severity": "critical",
                    "current_value": robots_meta.get("content"),
                    "details": "noindex directive prevents this page from appearing in search results.",
                })
                snippets["noindex_set"] = str(robots_meta)

        # --- IMAGE ALT check ---
        imgs_without_alt = [
            img for img in soup.find_all("img")
            if not img.get("alt") and img.get("src", "").strip()
        ]
        if imgs_without_alt:
            failed.append({
                "check_id": "images_missing_alt",
                "title": f"Images missing alt text ({len(imgs_without_alt)} found)",
                "severity": "high",
                "current_value": f"{len(imgs_without_alt)} image(s) without alt attribute",
                "details": "Alt text helps search engines understand images and improves accessibility.",
            })
            snippets["images_missing_alt"] = "\n".join(str(img) for img in imgs_without_alt[:5])

        # --- STRUCTURED DATA check ---
        ld_scripts = soup.find_all("script", attrs={"type": "application/ld+json"})
        if ld_scripts:
            for script in ld_scripts:
                try:
                    json.loads(script.string or "{}")
                except (json.JSONDecodeError, TypeError):
                    failed.append({
                        "check_id": "structured_data_invalid",
                        "title": "Invalid structured data (JSON-LD parse error)",
                        "severity": "high",
                        "current_value": (script.string or "")[:200],
                        "details": "Malformed JSON-LD structured data is ignored by search engines.",
                    })
                    snippets["structured_data_invalid"] = (script.string or "")[:500]
                    break

        # --- OPEN GRAPH check ---
        og_title = soup.find("meta", attrs={"property": "og:title"})
        og_desc = soup.find("meta", attrs={"property": "og:description"})
        if not og_title or not og_desc:
            missing = []
            if not og_title:
                missing.append("og:title")
            if not og_desc:
                missing.append("og:description")
            failed.append({
                "check_id": "og_tags_missing",
                "title": f"Open Graph tags missing ({', '.join(missing)})",
                "severity": "medium",
                "current_value": None,
                "details": "Open Graph tags control how content appears when shared on social media.",
            })
            head_tag = soup.find("head")
            snippets["og_tags_missing"] = str(head_tag)[:600] if head_tag else ""

        # --- THIN CONTENT check ---
        word_count = page.word_count or 0
        if word_count < 300 and page.page_classification not in ("contact", "homepage"):
            failed.append({
                "check_id": "thin_content",
                "title": f"Thin content ({word_count} words)",
                "severity": "medium",
                "current_value": f"{word_count} words",
                "details": "Pages with fewer than 300 words are considered thin content by Google.",
            })
            snippets["thin_content"] = f"Word count: {word_count}. Page classification: {page.page_classification}"

        # --- INTERNAL LINKS check ---
        internal_links = page.internal_links or []
        if not internal_links:
            failed.append({
                "check_id": "internal_links_missing",
                "title": "No internal links",
                "severity": "low",
                "current_value": "0 internal links",
                "details": "Internal links distribute page authority and help search engines discover content.",
            })
            snippets["internal_links_missing"] = "No internal links found on this page"

        # --- Calculate score ---
        deduction = sum(SEVERITY_WEIGHTS[c["severity"]] for c in failed)
        seo_score = max(0, 100 - deduction)

        return {
            "seo_score": seo_score,
            "failed_checks": failed,
            "html_snippets": snippets,
        }


def _text_similarity(a: str, b: str) -> float:
    """Simple word-overlap Jaccard similarity."""
    words_a = set(re.findall(r"\w+", a.lower()))
    words_b = set(re.findall(r"\w+", b.lower()))
    if not words_a or not words_b:
        return 0.0
    return len(words_a & words_b) / len(words_a | words_b)
