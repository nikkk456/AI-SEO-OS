"""
GSC Insights Processor.

Reads cached GscKeywordSnapshot rows and produces three insight types:

  quick_wins        — Pages at positions 5–15 with decent impressions but low CTR.
                      Sorted by leverage score = impressions × (16 - position).
                      These need a content refresh, not a new page.

  bleeding_pages    — Pages with position > 15 but high impressions. Traffic
                      exists but the page can't convert it. Rebuild candidates.

  ctr_vs_citability — Join GSC CTR with AI citability scores from pages table.
                      High citability + low CTR = zero-click confirmed.
                      Low citability + decent CTR = at-risk, optimise now.

  roadmap_enrichment — For each ContentPlan keyword, find its best matching
                       GSC row and attach position/impressions/ctr context.
"""

from __future__ import annotations

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import select
from sqlalchemy.orm import Session

from core.logging import get_logger

if TYPE_CHECKING:
    pass

logger = get_logger(__name__)

# Thresholds — kept low so small sites (< 1000 pages) still see actionable data
_QUICK_WIN_MIN_POSITION = 5.0
_QUICK_WIN_MAX_POSITION = 20.0         # extended to pos 20 so more pages qualify
_QUICK_WIN_MIN_IMPRESSIONS = 2         # as low as 2 impressions in 28 days
_QUICK_WIN_LOW_CTR = 10.0             # below 10% CTR counts as low for ranked pages
_BLEEDING_MIN_IMPRESSIONS = 2
_BLEEDING_MIN_POSITION = 15.0
_HIGH_CITABILITY_THRESHOLD = 55        # "Partially Citable" and above
_DECENT_CTR = 2.0                      # 2% or better is "working"


class GscInsightsProcessor:

    def __init__(self, db: Session, website_id: uuid.UUID) -> None:
        self._db = db
        self._website_id = website_id

    # ------------------------------------------------------------------
    # Public entry point
    # ------------------------------------------------------------------

    def compute(self) -> dict:
        from core.database.models.gsc_keyword_snapshot import GscKeywordSnapshot
        from core.database.models.page import Page

        snapshots = self._db.execute(
            select(GscKeywordSnapshot).where(
                GscKeywordSnapshot.website_id == self._website_id
            )
        ).scalars().all()

        if not snapshots:
            return {
                "connected": False,
                "quick_wins": [],
                "bleeding_pages": [],
                "ctr_vs_citability": [],
                "roadmap_enrichment": {},
                "summary": {
                    "total_keywords": 0,
                    "total_pages_tracked": 0,
                    "quick_win_count": 0,
                    "bleeding_count": 0,
                },
            }

        pages = self._db.execute(
            select(Page.url, Page.citability_score).where(
                Page.website_id == self._website_id,
                Page.citability_score.isnot(None),
            )
        ).all()
        citability_by_url: dict[str, int] = {row.url: row.citability_score for row in pages}

        quick_wins = self._compute_quick_wins(snapshots)
        bleeding_pages = self._compute_bleeding_pages(snapshots)
        ctr_vs_citability = self._compute_ctr_vs_citability(snapshots, citability_by_url)
        roadmap_enrichment = self._compute_roadmap_enrichment(snapshots)

        unique_pages = len({s.page_url for s in snapshots})

        return {
            "connected": True,
            "quick_wins": quick_wins,
            "bleeding_pages": bleeding_pages,
            "ctr_vs_citability": ctr_vs_citability,
            "roadmap_enrichment": roadmap_enrichment,
            "summary": {
                "total_keywords": len(snapshots),
                "total_pages_tracked": unique_pages,
                "quick_win_count": len(quick_wins),
                "bleeding_count": len(bleeding_pages),
            },
        }

    # ------------------------------------------------------------------
    # Quick wins — positions 5–15, low CTR despite impressions
    # ------------------------------------------------------------------

    def _compute_quick_wins(self, snapshots) -> list[dict]:
        candidates = [
            s for s in snapshots
            if _QUICK_WIN_MIN_POSITION <= s.position <= _QUICK_WIN_MAX_POSITION
            and s.impressions >= _QUICK_WIN_MIN_IMPRESSIONS
            and s.ctr < _QUICK_WIN_LOW_CTR
        ]

        # Sort by leverage: more impressions and closer to page 1 = higher priority
        candidates.sort(key=lambda s: s.impressions * (21 - s.position), reverse=True)

        return [
            {
                "page_url": s.page_url,
                "keyword": s.keyword,
                "position": s.position,
                "impressions": s.impressions,
                "clicks": s.clicks,
                "ctr": s.ctr,
                "leverage_score": round(s.impressions * (21 - s.position), 0),
                "recommended_action": _quick_win_action(s.position),
            }
            for s in candidates[:20]  # cap at 20
        ]

    # ------------------------------------------------------------------
    # Bleeding pages — ranking but not converting
    # ------------------------------------------------------------------

    def _compute_bleeding_pages(self, snapshots) -> list[dict]:
        # Group by page, keep highest-impression keyword per page
        page_best: dict[str, object] = {}
        for s in snapshots:
            if s.position > _BLEEDING_MIN_POSITION and s.impressions >= _BLEEDING_MIN_IMPRESSIONS:
                existing = page_best.get(s.page_url)
                if existing is None or s.impressions > existing.impressions:
                    page_best[s.page_url] = s

        results = sorted(page_best.values(), key=lambda s: s.impressions, reverse=True)

        return [
            {
                "page_url": s.page_url,
                "top_keyword": s.keyword,
                "position": s.position,
                "impressions": s.impressions,
                "clicks": s.clicks,
                "ctr": s.ctr,
                "recommended_action": "Rebuild or consolidate — page is visible but not converting",
            }
            for s in results[:15]
        ]

    # ------------------------------------------------------------------
    # CTR vs citability cross-analysis
    # ------------------------------------------------------------------

    def _compute_ctr_vs_citability(
        self,
        snapshots,
        citability_by_url: dict[str, int],
    ) -> list[dict]:
        # Aggregate CTR per page (average across all keywords)
        page_ctr: dict[str, list[float]] = {}
        page_impressions: dict[str, int] = {}
        for s in snapshots:
            page_ctr.setdefault(s.page_url, []).append(s.ctr)
            page_impressions[s.page_url] = page_impressions.get(s.page_url, 0) + s.impressions

        results = []
        for url, ctr_list in page_ctr.items():
            citability = citability_by_url.get(url)
            if citability is None:
                continue
            avg_ctr = round(sum(ctr_list) / len(ctr_list), 2)
            impressions = page_impressions.get(url, 0)

            high_citability = citability >= _HIGH_CITABILITY_THRESHOLD
            decent_ctr = avg_ctr >= _DECENT_CTR

            if high_citability and not decent_ctr and impressions > 30:
                label = "zero_click_confirmed"
                note = "Page scores well for AI citation but clicks are suppressed — AI is answering this query"
            elif not high_citability and decent_ctr:
                label = "at_risk"
                note = "Page is getting clicks now but low citability makes it vulnerable to AI Overview displacement"
            elif high_citability and decent_ctr:
                label = "performing"
                note = "Both citation-ready and driving clicks — maintain and monitor"
            else:
                label = "needs_work"
                note = "Low citability and low CTR — full optimisation needed"

            results.append({
                "page_url": url,
                "citability_score": citability,
                "avg_ctr": avg_ctr,
                "total_impressions": impressions,
                "label": label,
                "note": note,
            })

        # Sort: at_risk first, then zero_click_confirmed, then needs_work
        order = {"at_risk": 0, "zero_click_confirmed": 1, "needs_work": 2, "performing": 3}
        results.sort(key=lambda r: (order.get(r["label"], 9), -r["total_impressions"]))
        return results[:30]

    # ------------------------------------------------------------------
    # Roadmap enrichment — match content plan keywords to GSC data
    # ------------------------------------------------------------------

    def _compute_roadmap_enrichment(self, snapshots) -> dict[str, dict]:
        """
        Returns {target_keyword: {position, impressions, ctr, page_url, urgency_boost}}
        The API layer joins this with content plan rows by target_keyword.
        """
        from core.database.models.content_plan import ContentPlan

        plans = self._db.execute(
            select(ContentPlan.target_keyword).where(
                ContentPlan.website_id == self._website_id,
                ContentPlan.target_keyword.isnot(None),
            )
        ).scalars().all()

        if not plans:
            return {}

        # Build keyword → best snapshot lookup (best = most impressions)
        kw_index: dict[str, object] = {}
        for s in snapshots:
            kw_lower = s.keyword.lower()
            existing = kw_index.get(kw_lower)
            if existing is None or s.impressions > existing.impressions:
                kw_index[kw_lower] = s

        enrichment: dict[str, dict] = {}
        for plan_kw in plans:
            if not plan_kw:
                continue
            match = kw_index.get(plan_kw.lower())
            if match:
                urgency = "quick_win" if _QUICK_WIN_MIN_POSITION <= match.position <= _QUICK_WIN_MAX_POSITION else "tracking"
                enrichment[plan_kw] = {
                    "position": match.position,
                    "impressions": match.impressions,
                    "ctr": match.ctr,
                    "page_url": match.page_url,
                    "urgency_boost": urgency,
                }

        return enrichment


# ------------------------------------------------------------------
# Helpers
# ------------------------------------------------------------------

def _quick_win_action(position: float) -> str:
    if position <= 7:
        return "Optimise title tag and meta description for higher CTR"
    if position <= 11:
        return "Strengthen answer-first opening and add FAQ schema to improve click signals"
    return "Add comparison table or unique data to justify the click over AI Overview"
