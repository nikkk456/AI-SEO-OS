"""
Portfolio aggregation — every client site in an organization, on one screen.

See AGENCY_MODE_BUILD_PLAN.md §10.1 and §10.2.

Performance is the whole design constraint here. §16 requires 60 sites to render
in under 500ms, and the obvious implementation — loop the websites, fetch each
one's score, crawl, gaps and visibility — is 5 queries per site, so 300 round
trips for a Network-tier agency. Instead every concern is fetched in ONE bulk
query keyed by `website_id IN (...)` and stitched together in Python: a fixed
**five** queries no matter how many sites the org has.

Five readable bulk queries beat one enormous join. The join would need two
lateral subqueries (latest snapshot, previous snapshot) plus three aggregates,
and nobody would be able to change it later without breaking it.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database.models import (
    AIVisibilityRun,
    PIPELINE_STAGES,
    PipelineRun,
    AnalysisSnapshot,
    Client,
    ContentGap,
    CrawlJob,
    CrawlStatus,
    Website,
)

#: A site whose last successful crawl is older than this is "stale" and shows in
#: the attention feed. Slightly longer than the 14-day auto-recrawl cadence so a
#: single skipped cycle does not cry wolf.
STALE_AFTER = timedelta(days=21)

#: A drop of at least this many citability points between the last two snapshots
#: is worth surfacing. Below this is noise from pages being added or removed.
SCORE_DROP_ALERT = 5.0


@dataclass
class SiteRow:
    """One row of the portfolio table."""

    website_id: uuid.UUID
    domain: str
    client_id: uuid.UUID | None = None
    client_name: str | None = None
    is_pitch: bool = False

    aeo_score: float | None = None
    score_delta: float | None = None          # vs the previous snapshot
    eeat_score: int | None = None
    pages_scored: int | None = None
    last_analysed_at: datetime | None = None

    crawl_status: str | None = None
    last_crawled_at: datetime | None = None

    # Live progress, so the agency can see a newly added client being worked on
    # instead of an empty row with no explanation.
    #   queued | crawling | analysing | ready | failed | not_started
    analysis_state: str = "not_started"
    stages_done: int = 0
    stages_total: int = len(PIPELINE_STAGES)
    current_stage: str | None = None

    open_gaps: int = 0

    aiv_cited: int | None = None
    aiv_total: int | None = None
    aiv_share_of_voice: float | None = None

    def as_dict(self) -> dict:
        return {
            "website_id": str(self.website_id),
            "domain": self.domain,
            "client_id": str(self.client_id) if self.client_id else None,
            "client_name": self.client_name,
            "is_pitch": self.is_pitch,
            "aeo_score": self.aeo_score,
            "score_delta": self.score_delta,
            "eeat_score": self.eeat_score,
            "pages_scored": self.pages_scored,
            "last_analysed_at": _iso(self.last_analysed_at),
            "crawl_status": self.crawl_status,
            "last_crawled_at": _iso(self.last_crawled_at),
            "analysis": {
                "state": self.analysis_state,
                "stages_done": self.stages_done,
                "stages_total": self.stages_total,
                "current_stage": self.current_stage,
            },
            "open_gaps": self.open_gaps,
            "ai_visibility": {
                "cited": self.aiv_cited,
                "total": self.aiv_total,
                "share_of_voice": self.aiv_share_of_voice,
            },
        }


@dataclass
class Alert:
    """One entry in the attention feed."""

    website_id: uuid.UUID
    domain: str
    kind: str          # score_drop | crawl_failed | stale | no_citations | never_analysed
    severity: str      # high | medium | low
    message: str
    value: float | None = None

    def as_dict(self) -> dict:
        return {
            "website_id": str(self.website_id),
            "domain": self.domain,
            "kind": self.kind,
            "severity": self.severity,
            "message": self.message,
            "value": self.value,
        }


@dataclass
class Portfolio:
    sites: list[SiteRow] = field(default_factory=list)
    alerts: list[Alert] = field(default_factory=list)

    def totals(self) -> dict:
        """The stat strip: what an agency owner needs in five seconds."""
        live = [s for s in self.sites if not s.is_pitch]
        scored = [s for s in live if s.aeo_score is not None]
        with_delta = [s for s in live if s.score_delta is not None]
        return {
            "total_sites": len(live),
            "pitch_sites": len(self.sites) - len(live),
            "analysed_sites": len(scored),
            "avg_aeo_score": (
                round(sum(s.aeo_score for s in scored) / len(scored), 1)
                if scored else None
            ),
            "improving": sum(1 for s in with_delta if s.score_delta > 0),
            "declining": sum(1 for s in with_delta if s.score_delta < 0),
            "in_progress": sum(
                1 for s in live
                if s.analysis_state in ("queued", "crawling", "analysing")
            ),
            "needs_attention": len({a.website_id for a in self.alerts}),
            "open_gaps": sum(s.open_gaps for s in live),
        }

    def as_dict(self) -> dict:
        return {
            "totals": self.totals(),
            "sites": [s.as_dict() for s in self.sites],
            "alerts": [a.as_dict() for a in self.alerts],
        }


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _num(value) -> float | None:
    """Metrics come out of a JSON column, so a value can be anything."""
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


async def build_portfolio(
    db: AsyncSession,
    org_id: uuid.UUID,
    *,
    client_id: uuid.UUID | None = None,
) -> Portfolio:
    """Every site in `org_id`, with scores, crawl state, gaps and visibility.

    `client_id` narrows to a single client folder — used both by the client
    drill-down screen and by the read-only client portal.
    """
    # ---- 1. the websites (plus their client's name) -----------------------
    stmt = (
        select(
            Website.id, Website.domain, Website.client_id,
            Website.is_pitch, Client.name.label("client_name"),
        )
        .select_from(Website)
        .outerjoin(Client, Client.id == Website.client_id)
        .where(Website.org_id == org_id)
        .order_by(Website.created_at)
    )
    if client_id is not None:
        stmt = stmt.where(Website.client_id == client_id)

    rows = (await db.execute(stmt)).all()
    if not rows:
        return Portfolio()

    sites: dict[uuid.UUID, SiteRow] = {
        r.id: SiteRow(
            website_id=r.id, domain=r.domain, client_id=r.client_id,
            client_name=r.client_name, is_pitch=r.is_pitch,
        )
        for r in rows
    }
    ids = list(sites)

    await _attach_scores(db, sites, ids)
    await _attach_crawls(db, sites, ids)
    await _attach_pipeline(db, sites, ids)
    await _attach_gaps(db, sites, ids)
    await _attach_visibility(db, sites, ids)

    ordered = list(sites.values())
    return Portfolio(sites=ordered, alerts=_build_alerts(ordered))


# ---------------------------------------------------------------------------
# Bulk fetchers — one query each, all sites at once
# ---------------------------------------------------------------------------

async def _attach_scores(db: AsyncSession, sites: dict, ids: list) -> None:
    """Latest snapshot per site, plus the one before it for the delta.

    ROW_NUMBER() over (website, captured_at DESC) gives both in a single pass;
    a correlated subquery per site would be one round trip each.
    """
    ranked = (
        select(
            AnalysisSnapshot.website_id,
            AnalysisSnapshot.metrics,
            AnalysisSnapshot.captured_at,
            func.row_number()
            .over(
                partition_by=AnalysisSnapshot.website_id,
                order_by=AnalysisSnapshot.captured_at.desc(),
            )
            .label("rn"),
        )
        .where(AnalysisSnapshot.website_id.in_(ids))
        .subquery()
    )
    rows = (
        await db.execute(select(ranked).where(ranked.c.rn <= 2))
    ).all()

    latest: dict = {}
    previous: dict = {}
    for r in rows:
        (latest if r.rn == 1 else previous)[r.website_id] = r

    for website_id, row in latest.items():
        site = sites[website_id]
        metrics = row.metrics or {}
        site.aeo_score = _num(metrics.get("avg_citability_score"))
        eeat = _num(metrics.get("eeat_score"))
        site.eeat_score = int(eeat) if eeat is not None else None
        pages = _num(metrics.get("total_pages_scored"))
        site.pages_scored = int(pages) if pages is not None else None
        site.last_analysed_at = row.captured_at

        prev = previous.get(website_id)
        if prev and site.aeo_score is not None:
            before = _num((prev.metrics or {}).get("avg_citability_score"))
            if before is not None:
                site.score_delta = round(site.aeo_score - before, 1)


async def _attach_crawls(db: AsyncSession, sites: dict, ids: list) -> None:
    """Most recent crawl job per site (any status — a failure is the signal)."""
    ranked = (
        select(
            CrawlJob.website_id,
            CrawlJob.status,
            CrawlJob.completed_at,
            CrawlJob.created_at,
            func.row_number()
            .over(
                partition_by=CrawlJob.website_id,
                order_by=CrawlJob.created_at.desc(),
            )
            .label("rn"),
        )
        .where(CrawlJob.website_id.in_(ids))
        .subquery()
    )
    for r in (await db.execute(select(ranked).where(ranked.c.rn == 1))).all():
        site = sites[r.website_id]
        site.crawl_status = r.status.value if hasattr(r.status, "value") else str(r.status)
        site.last_crawled_at = r.completed_at or r.created_at


async def _attach_pipeline(db: AsyncSession, sites: dict, ids: list) -> None:
    """How far each site's analysis has got.

    Without this a freshly added client shows a blank row with no explanation,
    and the agency has no way to tell "we are working on it" from "something
    broke" — the single most common question after adding a site.

    One bulk query, keeping build_portfolio O(1) in the number of sites.
    """
    rows = (await db.execute(
        select(PipelineRun.website_id, PipelineRun.stage, PipelineRun.status)
        .where(PipelineRun.website_id.in_(ids))
    )).all()

    by_site: dict = {}
    for website_id, stage, status in rows:
        by_site.setdefault(website_id, {})[stage] = status

    for website_id, site in sites.items():
        stages = by_site.get(website_id, {})
        # `skipped` counts as done: the tier is not entitled to that stage, so
        # the pipeline is finished as far as this account is concerned.
        site.stages_done = sum(
            1 for st in PIPELINE_STAGES
            if stages.get(st) in ("completed", "skipped")
        )
        running = next(
            (st for st in PIPELINE_STAGES
             if stages.get(st) in ("queued", "in_progress")),
            None,
        )
        site.current_stage = running
        failed = any(v == "failed" for v in stages.values())

        if site.crawl_status in ("pending",):
            site.analysis_state = "queued"
        elif site.crawl_status == "in_progress":
            site.analysis_state = "crawling"
        elif site.crawl_status == "failed" or failed:
            site.analysis_state = "failed"
        elif running is not None:
            site.analysis_state = "analysing"
        elif site.stages_done >= len(PIPELINE_STAGES) and site.aeo_score is not None:
            site.analysis_state = "ready"
        elif not stages:
            site.analysis_state = "not_started"
        else:
            site.analysis_state = "ready" if site.aeo_score is not None else "analysing"


async def _attach_gaps(db: AsyncSession, sites: dict, ids: list) -> None:
    for website_id, count in (
        await db.execute(
            select(ContentGap.website_id, func.count(ContentGap.id))
            .where(ContentGap.website_id.in_(ids))
            .group_by(ContentGap.website_id)
        )
    ).all():
        sites[website_id].open_gaps = int(count or 0)


async def _attach_visibility(db: AsyncSession, sites: dict, ids: list) -> None:
    """Latest COMPLETED visibility run per site — a running one has no numbers."""
    ranked = (
        select(
            AIVisibilityRun.website_id,
            AIVisibilityRun.queries_cited,
            AIVisibilityRun.queries_total,
            AIVisibilityRun.share_of_voice,
            func.row_number()
            .over(
                partition_by=AIVisibilityRun.website_id,
                order_by=AIVisibilityRun.started_at.desc(),
            )
            .label("rn"),
        )
        .where(
            AIVisibilityRun.website_id.in_(ids),
            AIVisibilityRun.status == "completed",
        )
        .subquery()
    )
    for r in (await db.execute(select(ranked).where(ranked.c.rn == 1))).all():
        site = sites[r.website_id]
        site.aiv_cited = r.queries_cited
        site.aiv_total = r.queries_total
        site.aiv_share_of_voice = r.share_of_voice


# ---------------------------------------------------------------------------
# Attention feed
# ---------------------------------------------------------------------------

def _build_alerts(sites: list[SiteRow]) -> list[Alert]:
    """"Things that changed and you should care" — ranked, most severe first.

    This is what turns a dashboard into a daily habit: it answers "where do I
    put my team today?" without the agency having to open 25 tabs.

    Pitch sites are excluded — a prospect audit is a one-off, so a stale or
    unimproving score on one is not something to action.
    """
    now = datetime.now(timezone.utc)
    alerts: list[Alert] = []

    for site in sites:
        if site.is_pitch:
            continue

        if site.crawl_status == CrawlStatus.FAILED.value:
            alerts.append(Alert(
                site.website_id, site.domain, "crawl_failed", "high",
                "Last crawl failed — no fresh data for this client.",
            ))

        if site.score_delta is not None and site.score_delta <= -SCORE_DROP_ALERT:
            alerts.append(Alert(
                site.website_id, site.domain, "score_drop", "high",
                f"AEO score fell {abs(site.score_delta):.1f} points since the last run.",
                value=site.score_delta,
            ))

        if site.analysis_state in ("queued", "crawling", "analysing"):
            # Work in flight is progress, not a problem. Flagging it would
            # train the agency to ignore the attention feed.
            continue

        if site.last_analysed_at is None:
            alerts.append(Alert(
                site.website_id, site.domain, "never_analysed", "medium",
                "No analysis yet — the first crawl has not produced a score.",
            ))
        elif _age(site.last_crawled_at or site.last_analysed_at, now) > STALE_AFTER:
            days = _age(site.last_crawled_at or site.last_analysed_at, now).days
            alerts.append(Alert(
                site.website_id, site.domain, "stale", "medium",
                f"No fresh crawl for {days} days.", value=float(days),
            ))

        if site.aiv_total and site.aiv_cited == 0:
            alerts.append(Alert(
                site.website_id, site.domain, "no_citations", "medium",
                f"Not cited in any of {site.aiv_total} AI answers.",
            ))

    order = {"high": 0, "medium": 1, "low": 2}
    alerts.sort(key=lambda a: (order.get(a.severity, 9), a.domain))
    return alerts


def _age(moment: datetime | None, now: datetime) -> timedelta:
    if moment is None:
        return timedelta(0)
    if moment.tzinfo is None:  # naive rows from older inserts
        moment = moment.replace(tzinfo=timezone.utc)
    return now - moment
