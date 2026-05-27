"""
Audit engine — orchestrates all 4 audit phases for one website.

Phase 1: HTML checks on ALL pages (from DB raw_html, zero external calls)
Phase 2: PSI API on top-10 pages (optional, performance/CWV scores)
Phase 3: Batch AI fix generation (1 LLM call total)
Phase 4: Compute site-wide summary
"""

from __future__ import annotations

import uuid
from collections import Counter
from urllib.parse import urlparse

from sqlalchemy.orm import Session

from modules.audit.html_checker import HtmlChecker
from modules.audit.psi_client import PSIClient
from modules.audit.fix_generator import FixGenerator
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

# Page classification priority for PSI (lower = higher priority)
PSI_PRIORITY = {
    "homepage": 0,
    "service": 1, "solution": 1, "pricing": 1,
    "blog": 2, "article": 2,
    "about": 3, "contact": 3,
    "faq": 4,
}
MAX_PSI_PAGES = 10  # kept as a safety cap (one-per-class should stay well under this)


class AuditEngine:
    def __init__(self) -> None:
        self._checker = HtmlChecker()
        self._psi = PSIClient(api_key=settings.google_psi_api_key)
        self._fixer = FixGenerator()

    def run(self, session: Session, website_id: uuid.UUID, domain: str) -> dict:
        """
        Full audit for one website. Returns structured results dict.

        Returns:
            {
                page_results: list[dict],   # one per page
                summary: dict,
            }
        """
        from core.database.models import Page, Website

        website = session.query(Website).filter(Website.id == website_id).first()
        domain = website.domain if website else domain

        # Load all completed pages that have raw HTML
        pages = (
            session.query(Page)
            .filter(
                Page.website_id == website_id,
                Page.raw_html.isnot(None),
                Page.raw_html != "",
            )
            .all()
        )

        # ----------------------------------------------------------------
        # Pre-flight: remove external-domain pages from DB (crawler leftovers)
        # ----------------------------------------------------------------
        external_pages = [
            p for p in pages
            if p.url and urlparse(p.url).netloc and urlparse(p.url).netloc != domain
        ]
        if external_pages:
            external_ids = {p.id for p in external_pages}
            # Expunge from session BEFORE deleting so remaining objects stay valid
            for p in external_pages:
                session.expunge(p)
            from core.database.models import Page as PageModel
            session.query(PageModel).filter(PageModel.id.in_(external_ids)).delete(synchronize_session=False)
            session.commit()
            logger.info("audit_removed_external_pages", count=len(external_pages), domain=domain)
            pages = [p for p in pages if p.id not in external_ids]

        # Skip 404 pages — broken URLs, not real content worth auditing
        pages = [p for p in pages if not _is_404_page(p)]

        if not pages:
            logger.warning("audit_no_pages", website_id=str(website_id))
            return {"page_results": [], "summary": _empty_summary()}

        logger.info("audit_starting", website_id=str(website_id), page_count=len(pages))

        # ----------------------------------------------------------------
        # Phase 1 — HTML checks on ALL pages
        # ----------------------------------------------------------------
        html_results: dict[str, dict] = {}
        for page in pages:
            result = self._checker.check(page)
            html_results[str(page.id)] = {
                "page": page,
                "seo_score": result["seo_score"],
                "failed_checks": result["failed_checks"],
                "html_snippets": result["html_snippets"],
            }

        logger.info("audit_html_complete", website_id=str(website_id), pages=len(html_results))

        # ----------------------------------------------------------------
        # Phase 2 — PSI on top-10 priority pages
        # ----------------------------------------------------------------
        psi_scores: dict[str, dict] = {}
        if settings.google_psi_api_key:
            # One representative page per classification, sorted by priority then word count
            seen_classes: set[str] = set()
            psi_candidates = []
            for p in sorted(
                pages,
                key=lambda p: (PSI_PRIORITY.get(p.page_classification or "", 9), -(p.word_count or 0)),
            ):
                cls = p.page_classification or "other"
                if cls not in seen_classes and p.url and p.url.startswith("http"):
                    seen_classes.add(cls)
                    psi_candidates.append(p)

            psi_input = [{"page_id": str(p.id), "url": p.url} for p in psi_candidates]
            logger.info("audit_psi_pages", website_id=str(website_id), count=len(psi_input), classes=list(seen_classes))
            psi_scores = self._psi.audit_pages(psi_input)
            logger.info("audit_psi_complete", website_id=str(website_id), audited=len(psi_scores))
        else:
            logger.info("audit_psi_skipped", reason="no api key", website_id=str(website_id))

        # ----------------------------------------------------------------
        # Phase 3 — Batch AI fix generation (1 LLM call)
        # ----------------------------------------------------------------
        all_issues: list[dict] = []
        for page_id_str, data in html_results.items():
            page = data["page"]
            for check in data["failed_checks"]:
                # Only send critical/high issues for AI fix (skip medium/low to save tokens)
                if check["severity"] not in ("critical", "high"):
                    continue
                issue_id = f"{page_id_str}:{check['check_id']}"
                all_issues.append({
                    "issue_id": issue_id,
                    "page_id": page_id_str,
                    "page_url": page.url or "",
                    "page_title": page.title or "",
                    "content_snippet": (page.extracted_text or "")[:300],
                    "check_id": check["check_id"],
                    "check_title": check["title"],
                    "severity": check["severity"],
                    "current_html": data["html_snippets"].get(check["check_id"], ""),
                    "fix_instruction": _fix_instruction(check["check_id"], page.url or ""),
                })

        ai_fixes_by_issue = self._fixer.generate(domain=domain, issues=all_issues)

        # ----------------------------------------------------------------
        # Phase 4 — Assemble per-page results
        # ----------------------------------------------------------------
        page_results: list[dict] = []
        for page_id_str, data in html_results.items():
            page = data["page"]
            psi = psi_scores.get(page_id_str, {})

            # Map AI fixes back to checks
            enriched_checks = []
            for check in data["failed_checks"]:
                issue_id = f"{page_id_str}:{check['check_id']}"
                fix_data = ai_fixes_by_issue.get(issue_id)
                enriched_checks.append({
                    **check,
                    "current_html": data["html_snippets"].get(check["check_id"], ""),
                    "fix_html": fix_data["fix_html"] if fix_data else None,
                    "fix_explanation": fix_data["explanation"] if fix_data else None,
                    "fix_impact": fix_data["impact"] if fix_data else None,
                })

            ai_fixes_status = (
                "completed" if any(c.get("fix_html") for c in enriched_checks)
                else ("pending" if all_issues else "completed")
            )

            page_results.append({
                "page_id": page_id_str,
                "url": page.url,
                "title": page.title,
                "page_classification": page.page_classification,
                "word_count": page.word_count or 0,
                "seo_score": data["seo_score"],
                "performance_score": psi.get("performance"),
                "accessibility_score": psi.get("accessibility"),
                "best_practices_score": psi.get("best_practices"),
                "psi_audited": bool(psi),
                "failed_checks": enriched_checks,
                "ai_fixes_status": ai_fixes_status,
            })

        # ----------------------------------------------------------------
        # Compute summary
        # ----------------------------------------------------------------
        summary = _compute_summary(page_results, domain)

        logger.info(
            "audit_complete",
            website_id=str(website_id),
            pages_audited=len(page_results),
            avg_seo_score=summary["avg_seo_score"],
            critical=summary["critical_issues_count"],
        )

        return {"page_results": page_results, "summary": summary}


def _is_404_page(page) -> bool:
    """True if this page is a 404 error page — not real content, skip from audit."""
    title = (page.title or "").lower()
    if "404" in title or "page not found" in title or "not found" in title:
        return True
    if page.status_code and page.status_code == 404:
        return True
    return False


def _fix_instruction(check_id: str, url: str) -> str:
    instructions = {
        "title_missing": "Add a <title> tag inside <head> with a keyword-rich, 30–60 char title",
        "title_length": "Rewrite the <title> tag to be 30–60 characters while keeping the primary keyword",
        "meta_desc_missing": "Add a <meta name='description' content='...'> inside <head>, 120–155 chars",
        "meta_desc_length": "Shorten the meta description content to 120–155 characters",
        "h1_missing": "Add a single <h1> tag with the page's primary topic as its text",
        "h1_multiple": "Consolidate multiple <h1> tags into a single, most descriptive one",
        "canonical_missing": f"Add <link rel='canonical' href='{url}'> inside <head>",
        "viewport_missing": "Add <meta name='viewport' content='width=device-width, initial-scale=1'> inside <head>",
        "noindex_set": "Remove 'noindex' from the robots meta tag or change to 'index, follow'",
        "images_missing_alt": "Add descriptive alt attributes to all <img> tags shown",
        "structured_data_invalid": "Fix the JSON syntax in the <script type='application/ld+json'> block",
        "og_tags_missing": "Add missing Open Graph <meta property='og:title'> and <meta property='og:description'> tags",
        "h1_keyword_mismatch": "Align the H1 heading with the title tag so they reinforce the same primary keyword",
    }
    return instructions.get(check_id, f"Fix the {check_id} issue")


def _compute_summary(page_results: list[dict], domain: str) -> dict:
    if not page_results:
        return _empty_summary()

    scores = [p["seo_score"] for p in page_results]
    avg_seo = round(sum(scores) / len(scores), 1)
    pages_with_issues = sum(1 for p in page_results if p["failed_checks"])

    # Count severities across site
    issue_counter: Counter = Counter()
    check_page_counts: Counter = Counter()

    for page in page_results:
        for check in page["failed_checks"]:
            issue_counter[check["severity"]] += 1
            check_page_counts[check["check_id"]] += 1

    # Top issues (by affected page count)
    top_issues_raw: dict[str, dict] = {}
    for page in page_results:
        for check in page["failed_checks"]:
            cid = check["check_id"]
            if cid not in top_issues_raw:
                top_issues_raw[cid] = {
                    "check_id": cid,
                    "title": check["title"],
                    "severity": check["severity"],
                    "affected_pages": 0,
                }
            top_issues_raw[cid]["affected_pages"] += 1

    severity_order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    top_issues = sorted(
        top_issues_raw.values(),
        key=lambda x: (severity_order.get(x["severity"], 9), -x["affected_pages"]),
    )[:10]

    return {
        "pages_audited": len(page_results),
        "pages_with_issues": pages_with_issues,
        "avg_seo_score": avg_seo,
        "critical_issues_count": issue_counter.get("critical", 0),
        "high_issues_count": issue_counter.get("high", 0),
        "top_issues": top_issues,
        "ai_site_summary": None,  # populated post-save if needed
    }


def _empty_summary() -> dict:
    return {
        "pages_audited": 0,
        "pages_with_issues": 0,
        "avg_seo_score": 0.0,
        "critical_issues_count": 0,
        "high_issues_count": 0,
        "top_issues": [],
        "ai_site_summary": None,
    }
