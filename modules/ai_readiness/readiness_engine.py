"""
AI Readiness engine (spec Modules 1, 5, 10, 12 — full orchestration).

Given a website, this engine performs the full AI-readiness pass over already-crawled
pages (operates on stored raw_html — no re-crawl):

Phase 1 (rule-based, zero API cost):
  1. Per page: detect schema, analyze content structure, score citability.
  2. Site-wide: aggregate E-E-A-T signals and score them.
  3. Save a before/after snapshot of the key metrics.

Phase 2 (AI-powered, tiered models — best-effort, non-fatal on failure):
  4. Per-page zero-click risk classification (gpt-4.1-nano, batched).
  5. E-E-A-T improvement plan (gpt-5.4-mini).
  6. Per-page citability fix instructions for lowest-scoring pages (gpt-4.1-mini).

All writes are idempotent (recomputes overwrite prior values). If Phase 2 is
disabled (e.g. `enable_phase2=False`) or any LLM call fails, the engine still
returns successfully with Phase 1 data.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from urllib.parse import urlparse

from sqlalchemy import update
from sqlalchemy.orm import Session

from core.logging import get_logger
from modules.crawling.sitemap import SitemapParser
from modules.crawling.url_utils import canonical_page_url
from modules.ai_readiness.schema_extractor import extract_schema_data
from modules.ai_readiness.content_structure import extract_content_structure
from modules.ai_readiness.citability import (
    calculate_citability_score,
    weighted_site_average,
)
from modules.ai_readiness.citability_profiles import is_listing_url, resolve_profile
from modules.ai_readiness.eeat_signals import (
    extract_page_eeat_signals,
    aggregate_site_eeat,
    calculate_eeat_score,
)
from modules.ai_readiness.zero_click import ZeroClickClassifier
from modules.ai_readiness.eeat_planner import EEATPlanner
from modules.ai_readiness.citability_fixes import CitabilityFixer

logger = get_logger(__name__)

# Render-blocked guard: lots of HTML but almost no extracted words means the
# content is client-rendered and the crawler only saw the template shell.
# Scoring the shell (it always lands ~10/100) corrupts the site average.
_RENDER_SUSPECT_MAX_WORDS = 150
_RENDER_SUSPECT_MIN_HTML = 40_000


def _avg(values: list[float]) -> float:
    return round(sum(values) / len(values), 1) if values else 0.0


def _bare_host(url: str) -> str:
    host = (urlparse(url or "").netloc or "").lower()
    return host[4:] if host.startswith("www.") else host


class AIReadinessEngine:
    """Runs the AI-readiness pass for one website (Phase 1 rule-based + Phase 2 LLM)."""

    def run(
        self,
        session: Session,
        website_id: uuid.UUID,
        enable_phase2: bool = True,
    ) -> dict:
        from core.database.models import (
            Page,
            PageStatus,
            Website,
            EEATScore,
            AnalysisSnapshot,
            SnapshotType,
        )

        website = session.query(Website).filter(Website.id == website_id).first()
        root_url = website.root_url if website else ""
        domain = website.domain if website else ""
        homepage_normalized = (urlparse(root_url).path or "/").rstrip("/") or "/"

        pages = (
            session.query(Page)
            .filter(
                Page.website_id == website_id,
                Page.raw_html.isnot(None),
                Page.raw_html != "",
            )
            .all()
        )
        if not pages:
            logger.warning("ai_readiness_no_pages", website_id=str(website_id))
            return {"status": "skipped", "reason": "no pages with html"}

        page_eeat_signals: list[dict] = []
        total_authority_links = 0
        org_schema_on_homepage = False
        is_https = root_url.startswith("https") if root_url else True
        site_host = _bare_host(root_url)

        # ── Hygiene partition ────────────────────────────────────────────────
        # 1) external_url: redirects that landed off-site are not this website's pages.
        # 2) duplicate_url: the same canonical page crawled under tracking/pagination
        #    params — scored once (shortest URL wins).
        # 3) not_measurable: client-rendered shells the crawler couldn't read.
        # Scoring any of these corrupts the site average; they get a NULL score
        # and a reason band instead.
        excluded: list[tuple] = []  # (page, reason_band)
        keepers: list = []
        canonical_seen: set[str] = set()

        for page in sorted(pages, key=lambda p: (len(p.url or ""), p.url or "")):
            url = page.url or ""
            if site_host and _bare_host(url) != site_host:
                excluded.append((page, "external_url"))
                continue
            canon = canonical_page_url(url)
            if canon in canonical_seen:
                excluded.append((page, "duplicate_url"))
                continue
            canonical_seen.add(canon)
            wc = page.word_count or 0
            if wc < 30 or (
                wc < _RENDER_SUSPECT_MAX_WORDS
                and len(page.raw_html or "") > _RENDER_SUSPECT_MIN_HTML
            ):
                # Under 30 extracted words there is nothing to assess at all,
                # whatever the HTML size.
                excluded.append((page, "not_measurable"))
                continue
            keepers.append(page)

        excluded_counts: dict[str, int] = {}
        for page, reason in excluded:
            excluded_counts[reason] = excluded_counts.get(reason, 0) + 1
            session.execute(
                update(Page).where(Page.id == page.id).values(
                    citability_score=None,
                    citability_band=reason,
                    citability_breakdown={},
                    citability_profile="excluded",
                    # Stale Phase-2 output must not survive on excluded pages.
                    zero_click_risk=None,
                    zero_click_query_type=None,
                    zero_click_reasoning=None,
                    citability_fix_plan=None,
                )
            )
        if excluded_counts:
            logger.info(
                "ai_readiness_pages_excluded",
                website_id=str(website_id),
                **excluded_counts,
            )

        # ── Pass 1: extract signals for every kept page ──────────────────────
        analyzed: list[tuple] = []  # (page, schema, structure, profile)
        freshness_detectable = False
        for page in keepers:
            html = page.raw_html or ""
            extracted = page.extracted_text or ""

            schema = extract_schema_data(html)
            structure = extract_content_structure(
                html, extracted_text=extracted, headings=page.headings
            )
            profile = resolve_profile(
                page.page_classification, page.intent, page.url or "", page.title
            )
            # Freshness can live in meta tags OR JSON-LD — coalesce both sources.
            structure["published_date"] = (
                structure["published_date"] or schema.get("schema_date_published")
            )
            structure["last_modified_date"] = (
                structure["last_modified_date"] or schema.get("schema_date_modified")
            )
            if structure["last_modified_date"] or structure["published_date"]:
                freshness_detectable = True
            analyzed.append((page, schema, structure, profile))

        # ── Pass 2: score. If no page on the whole site exposes any date, the
        # freshness weight is redistributed — an unwinnable signal is not a signal.
        scored = 0
        scored_pages: list = []
        for page, schema, structure, profile in analyzed:
            html = page.raw_html or ""
            extracted = page.extracted_text or ""
            meta_len = len(page.meta_description or "")
            citability = calculate_citability_score({
                **schema,
                **structure,
                "word_count": page.word_count or 0,
                "meta_description_length": meta_len,
            }, profile=profile, freshness_detectable=freshness_detectable)

            # Listing indexes (/blog, /resources, ...) get a distinct band so the
            # UI can say WHY they aren't scored.
            band = citability["band"]
            if citability["score"] is None and is_listing_url(page.url or ""):
                band = "listing_index"

            # Persist per-page fields (schema_raw intentionally not stored)
            session.execute(
                update(Page).where(Page.id == page.id).values(
                    schema_types_found=schema["schema_types_found"],
                    has_faq_schema=schema["has_faq_schema"],
                    has_article_schema=schema["has_article_schema"],
                    has_howto_schema=schema["has_howto_schema"],
                    has_breadcrumb_schema=schema["has_breadcrumb_schema"],
                    has_product_schema=schema["has_product_schema"],
                    has_organization_schema=schema["has_organization_schema"],
                    schema_errors=schema["schema_errors"],
                    first_paragraph_text=structure["first_paragraph_text"],
                    first_paragraph_word_count=structure["first_paragraph_word_count"],
                    question_headings_count=structure["question_headings_count"],
                    has_answer_first_format=structure["has_answer_first_format"],
                    has_faq_section=structure["has_faq_section"],
                    has_h1=structure["has_h1"],
                    has_table=structure["has_table"],
                    has_numbered_list=structure["has_numbered_list"],
                    avg_section_word_count=structure["avg_section_word_count"],
                    has_author_byline=structure["has_author_byline"],
                    author_name=structure["author_name"],
                    published_date=structure["published_date"],
                    last_modified_date=structure["last_modified_date"],
                    outbound_authority_links=structure["outbound_authority_links"],
                    has_original_data=structure["has_original_data"],
                    citability_score=citability["score"],
                    citability_band=band,
                    citability_breakdown=citability["breakdown"],
                    citability_profile=citability["profile"],
                )
            )
            if citability["score"] is not None:
                scored += 1
                scored_pages.append(page)

            # Collect site-wide E-E-A-T inputs (kept pages only — duplicates
            # must not multiply byline/authority-link counts)
            total_authority_links += structure["outbound_authority_links"]
            page_eeat_signals.append(
                extract_page_eeat_signals(
                    classification=page.page_classification,
                    url=page.url or "",
                    title=page.title,
                    extracted_text=extracted,
                    has_author_byline=structure["has_author_byline"],
                    raw_html=html,
                )
            )

            # Homepage org-schema check
            page_path = (urlparse(page.url or "").path or "/").rstrip("/") or "/"
            if page_path == homepage_normalized and schema["has_organization_schema"]:
                org_schema_on_homepage = True

        session.commit()
        logger.info(
            "ai_readiness_pages_scored",
            website_id=str(website_id),
            pages=scored,
            excluded=len(excluded),
            freshness_detectable=freshness_detectable,
        )

        # --- Build all_known_urls: internal links seen across crawled pages
        # union sitemap. Used as fallback to detect trust pages (privacy, terms,
        # about, contact) that were skipped during crawl.
        all_known_urls: set[str] = set()

        # Layer 1: aggregate internal links already stored on every crawled page
        for page in pages:
            for link in (page.internal_links or []):
                if isinstance(link, str):
                    all_known_urls.add(link)

        # Layer 2: sitemap URLs (catches pages not linked from crawled content)
        try:
            sitemap_urls = SitemapParser(root_url).discover()
            all_known_urls |= sitemap_urls
            logger.info(
                "trust_url_pool",
                website_id=str(website_id),
                internal_links=len(all_known_urls) - len(sitemap_urls),
                sitemap_urls=len(sitemap_urls),
                total=len(all_known_urls),
            )
        except Exception as exc:
            logger.warning("sitemap_fetch_failed_in_readiness", website_id=str(website_id), error=str(exc))

        # --- Site-wide E-E-A-T ---
        site_signals = aggregate_site_eeat(
            page_eeat_signals,
            is_https=is_https,
            organization_schema_on_homepage=org_schema_on_homepage,
            total_outbound_authority_links=total_authority_links,
            broken_links_count=0,  # broken-link detection not part of Phase 1
            all_known_urls=all_known_urls,
        )
        eeat = calculate_eeat_score(site_signals)

        now = datetime.now(timezone.utc)

        # --- Phase 2 (best-effort, non-fatal): E-E-A-T improvement plan -----
        eeat_plan: dict | None = None
        if enable_phase2:
            try:
                eeat_plan = EEATPlanner().generate_plan(
                    score=eeat["score"],
                    band=eeat["band"],
                    breakdown=eeat["breakdown"],
                    signals=site_signals,
                    domain=domain,
                )
                logger.info(
                    "eeat_plan_generated",
                    website_id=str(website_id),
                    critical=len(eeat_plan["critical_fixes"]) if eeat_plan else 0,
                    quick_wins=len(eeat_plan["quick_wins"]) if eeat_plan else 0,
                )
            except Exception as exc:
                logger.warning("eeat_plan_error", website_id=str(website_id), error=str(exc))
                eeat_plan = None

        # Carry the previous improvement plan forward when this run didn't
        # produce one (phase 2 disabled or LLM failure) — a rescore must not
        # silently wipe the client's existing plan.
        if eeat_plan is None:
            prev = (
                session.query(EEATScore.improvement_plan)
                .filter(EEATScore.website_id == website_id)
                .first()
            )
            eeat_plan = prev.improvement_plan if prev else None

        session.query(EEATScore).filter(
            EEATScore.website_id == website_id
        ).delete(synchronize_session=False)
        session.add(EEATScore(
            website_id=website_id,
            score=eeat["score"],
            band=eeat["band"],
            breakdown=eeat["breakdown"],
            signals=site_signals,
            improvement_plan=eeat_plan,
            computed_at=now,
        ))
        session.commit()

        # --- Phase 2 (best-effort, non-fatal): Zero-Click Risk Map ----------
        zero_click_map: dict[str, dict] = {}
        if enable_phase2:
            try:
                zc_input = [
                    {
                        "page_id": str(p.id),
                        "url": p.url,
                        "title": p.title,
                        "page_classification": p.page_classification,
                        "meta_description": p.meta_description,
                        "first_paragraph_text": p.first_paragraph_text,
                        "word_count": p.word_count,
                    }
                    # Only pages that earned a score — classifying duplicates,
                    # external URLs, or unreadable shells wastes LLM tokens.
                    for p in scored_pages
                ]
                zero_click_map = ZeroClickClassifier().classify_pages(zc_input)
                logger.info(
                    "zero_click_classified",
                    website_id=str(website_id),
                    classified=len(zero_click_map),
                )
                for pid_str, zc in zero_click_map.items():
                    session.execute(
                        update(Page).where(Page.id == uuid.UUID(pid_str)).values(
                            zero_click_risk=zc["zero_click_risk"],
                            zero_click_query_type=zc["zero_click_query_type"],
                            zero_click_reasoning=zc["zero_click_reasoning"],
                        )
                    )
                session.commit()
            except Exception as exc:
                logger.warning("zero_click_error", website_id=str(website_id), error=str(exc))
                zero_click_map = {}

        # --- Phase 2 (best-effort, non-fatal): Citability fix instructions --
        citability_fixes_map: dict[str, dict] = {}
        if enable_phase2:
            try:
                pages_refresh = session.query(Page).filter(
                    Page.website_id == website_id,
                    Page.citability_score.isnot(None),
                ).all()
                fix_input = [
                    {
                        "page_id": str(p.id),
                        "url": p.url,
                        "title": p.title,
                        "page_classification": p.page_classification,
                        "citability_profile": p.citability_profile,
                        "word_count": p.word_count,
                        "citability_score": p.citability_score,
                        "citability_breakdown": p.citability_breakdown,
                        "first_paragraph_text": p.first_paragraph_text,
                        "meta_description": p.meta_description,
                        "has_faq_schema": p.has_faq_schema,
                        "has_article_schema": p.has_article_schema,
                        "has_author_byline": p.has_author_byline,
                        "question_headings_count": p.question_headings_count,
                        "outbound_authority_links": p.outbound_authority_links,
                    }
                    for p in pages_refresh
                ]
                citability_fixes_map = CitabilityFixer().generate_fixes(fix_input)
                logger.info(
                    "citability_fixes_generated",
                    website_id=str(website_id),
                    pages_fixed=len(citability_fixes_map),
                )
                for pid_str, plan in citability_fixes_map.items():
                    session.execute(
                        update(Page).where(Page.id == uuid.UUID(pid_str)).values(
                            citability_fix_plan=plan,
                        )
                    )
                session.commit()
            except Exception as exc:
                logger.warning(
                    "citability_fixes_error", website_id=str(website_id), error=str(exc),
                )
                citability_fixes_map = {}

        # --- Before/After snapshot ------------------------------------------
        # Re-read freshly scored citability values for accurate aggregates.
        # Scored pages only — excluded pages (duplicates/external/unreadable)
        # carry stale flags and must not inflate the counts.
        rows = (
            session.query(Page.citability_score, Page.has_faq_schema,
                          Page.has_article_schema, Page.has_answer_first_format,
                          Page.schema_types_found, Page.zero_click_risk,
                          Page.citability_profile)
            .filter(
                Page.website_id == website_id,
                Page.citability_score.isnot(None),
            )
            .all()
        )
        cit_scores = [r.citability_score for r in rows if r.citability_score is not None]
        high_zc = sum(1 for r in rows if (r.zero_click_risk or "") == "high")
        metrics = {
            "total_pages_scored": scored,
            "pages_with_any_schema": sum(1 for r in rows if r.schema_types_found),
            "pages_with_faq_schema": sum(1 for r in rows if r.has_faq_schema),
            "pages_with_article_schema": sum(1 for r in rows if r.has_article_schema),
            "pages_with_answer_first": sum(1 for r in rows if r.has_answer_first_format),
            # Profile-weighted: informational/commercial pages (the real citation
            # targets) drive the site score; navigational pages count for half.
            "avg_citability_score": weighted_site_average(
                (r.citability_score, r.citability_profile) for r in rows
            ),
            "pages_above_80": sum(1 for s in cit_scores if s >= 80),
            "pages_below_30": sum(1 for s in cit_scores if s < 30),
            "eeat_score": eeat["score"],
            "high_zero_click_risk_pages": high_zc,
            "pages_excluded_duplicate": excluded_counts.get("duplicate_url", 0),
            "pages_excluded_external": excluded_counts.get("external_url", 0),
            "pages_excluded_unreadable": excluded_counts.get("not_measurable", 0),
        }

        existing_baseline = (
            session.query(AnalysisSnapshot)
            .filter(
                AnalysisSnapshot.website_id == website_id,
                AnalysisSnapshot.snapshot_type == SnapshotType.BASELINE.value,
            )
            .first()
        )
        snapshot_type = (
            SnapshotType.UPDATE.value if existing_baseline else SnapshotType.BASELINE.value
        )
        session.add(AnalysisSnapshot(
            website_id=website_id,
            snapshot_type=snapshot_type,
            metrics=metrics,
            captured_at=now,
        ))
        session.commit()

        logger.info(
            "ai_readiness_complete",
            website_id=str(website_id),
            pages_scored=scored,
            avg_citability=metrics["avg_citability_score"],
            eeat_score=eeat["score"],
            eeat_band=eeat["band"],
            snapshot=snapshot_type,
            domain=domain,
        )

        return {
            "status": "completed",
            "pages_scored": scored,
            "pages_excluded": excluded_counts,
            "avg_citability_score": metrics["avg_citability_score"],
            "eeat_score": eeat["score"],
            "eeat_band": eeat["band"],
            "snapshot_type": snapshot_type,
            "metrics": metrics,
            "phase2": {
                "eeat_plan_generated": eeat_plan is not None,
                "zero_click_pages_classified": len(zero_click_map),
                "citability_fixes_generated": len(citability_fixes_map),
            },
        }
