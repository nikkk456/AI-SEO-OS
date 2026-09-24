"""
AI Visibility engine — the orchestrator.

For one website:
  1. Load (or build) the stable query panel.
  2. Ask every live answer engine every panel question (thread pool — these
     are I/O-bound API calls).
  3. Parse each answer: was OUR domain cited (and at what position)? Was the
     brand at least mentioned? Which domains were cited instead?
  4. Persist per-answer evidence + run-level aggregates the dashboard reads:
     share of voice, citation leaderboard, per-engine and per-category
     breakdowns, brand recognition.
  5. Best-effort LLM action plan derived from the MEASURED results (off-page
     focus — the on-page plan already lives in the AEO Audit tab).

Honesty contract: every number stored here is measured from a real engine
response. Nothing in this module estimates or guesses.
"""

from __future__ import annotations

import re
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse

from sqlalchemy.orm import Session

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient
from modules.ai_visibility.engines import (
    BUDGET_GLOBAL,
    BUDGET_ORG,
)
from modules.ai_visibility.engines import (
    ENGINE_LABELS,
    BudgetGuard,
    EngineAnswer,
    live_engines,
)
from modules.ai_visibility.query_builder import BRAND, QueryPanelBuilder, brand_name_from_domain

logger = get_logger(__name__)

#: Skipped-for-cost reasons — not engine failures.
_BUDGET_REASONS = {BUDGET_GLOBAL, BUDGET_ORG}


def _engine_health(answers, jobs, website_id, run) -> None:
    """Shout when an engine answered NOTHING, and record why on the run.

    This exists because `gpt-4o-mini-search-preview` was deprecated by OpenAI,
    returned 404 to every single query for two months, and nobody noticed: the
    dashboard showed that engine as "failed" beside three working ones, so a
    quarter of the measurement was missing and the citation counts silently
    fell. Per-query warnings were already being logged — thousands of them —
    which is the same as logging nothing.

    A whole engine down is an ERROR about the PRODUCT, not about one query, and
    it is written onto the run so the dashboard can say so in plain words.
    """
    totals: dict[str, dict] = {}
    for (_query, engine), answer in zip(jobs, answers):
        t = totals.setdefault(engine.name, {"total": 0, "failed": 0, "error": None})
        t["total"] += 1
        if not answer.ok:
            t["failed"] += 1
            if t["error"] is None and answer.error not in _BUDGET_REASONS:
                t["error"] = (answer.error or "")[:300]

    broken = {
        name: t for name, t in totals.items()
        if t["total"] and t["failed"] == t["total"] and t["error"]
    }
    if not broken:
        return

    for name, t in broken.items():
        logger.error(
            "ai_visibility_engine_down",
            engine=name,
            website_id=str(website_id),
            queries=t["total"],
            error=t["error"],
        )
    # Kept on the run so the UI can name the broken engine instead of showing
    # a wall of identical "failed" chips.
    run.error = "; ".join(f"{name}: {t['error']}" for name, t in broken.items())[:2000]

_MAX_PARALLEL = 4
_LEADERBOARD_SIZE = 10

# Domains that ground answers but are not "competitors getting your citations".
# Hosts are collapsed to registrable domains before lookup.
_PLATFORM_DOMAINS = {
    "wikipedia.org", "youtube.com", "reddit.com", "quora.com", "facebook.com",
    "x.com", "twitter.com", "instagram.com", "linkedin.com", "medium.com",
    "google.com", "apple.com", "microsoft.com", "github.com", "amazon.com",
}

# App-store hosts stay UN-collapsed: a citation of play.google.com/...id=com.
# cricheroes... is a citation of CRICHEROES' listing, not of "google.com".
# Collapsing these made Google look like it out-cited everyone — wrong story.
_STORE_HOSTS = {"play.google.com", "apps.apple.com"}
_STORE_LABELS = {"play.google.com": "Google Play", "apps.apple.com": "App Store"}

# Generic package-name segments that can't identify an app.
_PKG_JUNK = {
    "com", "net", "org", "io", "co", "in", "www", "app", "apps", "android",
    "mobile", "free", "pro", "lite", "alpha", "beta", "games", "game", "the",
}

_RECO_SYSTEM = """You are an AEO/GEO strategist. You receive MEASURED AI-visibility
results: how often AI answer engines cited a website across its buyers' real
queries, and which domains got cited instead.

Produce 3-5 prioritized actions to win citations. Rules:
- These must be OFF-PAGE / distribution actions (getting cited by the sources
  AI engines already trust, brand-presence building, digital PR, communities).
  On-page fixes live elsewhere in the product — do not repeat them.
- Reference the ACTUAL cited domains from the data ("get listed in the
  roundups on <domain>", "answer threads on reddit where ...").
- Be specific to this business; no generic advice ("create great content").

Return ONLY this JSON shape:
{
  "actions": [
    {
      "title": "max 10 words",
      "why": "1-2 sentences citing the measured data",
      "how": "2-3 concrete steps",
      "priority": "high | medium | low",
      "effort": "low | medium | high"
    }
  ]
}"""


def _bare_host(url: str) -> str:
    host = (urlparse(url or "").netloc or "").lower()
    return host[4:] if host.startswith("www.") else host


# Common two-label public suffixes — "example.co.uk" must not collapse to "co.uk".
_TWO_LABEL_SUFFIXES = {
    "co.uk", "org.uk", "ac.uk", "gov.uk",
    "co.in", "net.in", "org.in", "ac.in", "gov.in",
    "com.au", "net.au", "org.au",
    "co.nz", "co.za", "com.br", "com.mx", "co.jp", "com.sg", "com.pk", "com.bd",
}


def _registrable(host: str) -> str:
    """Collapse subdomains so blog.example.com counts as example.com."""
    if host in _STORE_HOSTS:
        return host  # store listings are attributed to the listed app, not the store
    parts = host.split(".")
    if len(parts) < 2:
        return host
    take = 3 if ".".join(parts[-2:]) in _TWO_LABEL_SUFFIXES and len(parts) >= 3 else 2
    return ".".join(parts[-take:])


def _app_identity(host: str, url: str) -> tuple[str, str] | None:
    """For an app-store URL, return (app_token, display_label) — else None.

    play.google.com/store/apps/details?id=com.cricheroes.cricheroes
        → ("cricheroes", "cricheroes · Google Play")
    apps.apple.com/us/app/cricfy-tv-live-score/id...
        → ("cricfy", "cricfy tv live score · App Store")
    """
    if host == "play.google.com":
        pkg = (parse_qs(urlparse(url).query).get("id") or [""])[0].lower()
        for seg in reversed(pkg.split(".")):
            if seg and seg not in _PKG_JUNK and len(seg) >= 3:
                return seg, f"{seg} · {_STORE_LABELS[host]}"
    elif host == "apps.apple.com":
        m = re.search(r"/app/([a-z0-9-]+)/", urlparse(url).path.lower())
        if m:
            slug = m.group(1)
            words = [w for w in slug.split("-") if w]
            token = next((w for w in words if w not in _PKG_JUNK and len(w) >= 3), words[0] if words else "")
            if token:
                return token, f"{' '.join(words)} · {_STORE_LABELS[host]}"
    return None


class AIVisibilityEngine:
    """Runs one visibility-tracking pass for one website."""

    def __init__(self, client: OpenAIClient | None = None):
        self._client = client or OpenAIClient()

    def run(self, session: Session, website_id: uuid.UUID, rebuild_panel: bool = False) -> dict:
        from core.database.models import (
            AIVisibilityResult,
            AIVisibilityRun,
            BusinessUnderstanding,
            Website,
        )

        website = session.get(Website, website_id)
        if not website:
            return {"status": "error", "reason": "website not found"}

        our_host = _registrable(_bare_host(website.root_url) or (website.domain or "").lower())
        brand = brand_name_from_domain(website.domain or "")

        engines = live_engines()
        if not engines:
            logger.warning("ai_visibility_no_engines", website_id=str(website_id))
            return {"status": "skipped", "reason": "no answer engines configured"}

        queries = QueryPanelBuilder(session, website_id, self._client).get_or_build(
            rebuild=rebuild_panel
        )
        if not queries:
            return {"status": "skipped", "reason": "no queries could be built"}

        bu = (
            session.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == website_id)
            .first()
        )
        competitor_hosts, competitor_tokens = self._competitor_identity(bu)

        run = AIVisibilityRun(
            website_id=website_id,
            status="running",
            engines=[e.name for e in engines],
            queries_total=len(queries),
        )
        session.add(run)
        session.commit()  # visible to the dashboard as "running" immediately

        logger.info(
            "ai_visibility_run_started",
            website_id=str(website_id),
            run_id=str(run.id),
            queries=len(queries),
            engines=[e.name for e in engines],
        )

        try:
            # ── Fan out (query × engine). I/O-bound → thread pool. ──────────
            # Every call passes the global daily BudgetGuard first; once the
            # day's budget is spent, remaining calls are recorded as skipped
            # instead of billed.
            guard = BudgetGuard(org_id=getattr(website, "org_id", None))
            jobs = [(q, e) for q in queries for e in engines]

            def _guarded_ask(je):
                query, engine = je
                skipped = guard.spend()
                if skipped:
                    # Recorded, never billed — and reported to the customer as
                    # "not checked", not as an engine failure.
                    return EngineAnswer(engine=engine.name, ok=False, error=skipped)
                return engine.ask(query.query_text)

            with ThreadPoolExecutor(max_workers=_MAX_PARALLEL) as pool:
                answers = list(pool.map(_guarded_ask, jobs))

            skipped = sum(1 for a in answers if a.error in _BUDGET_REASONS)
            if skipped:
                logger.warning(
                    "ai_visibility_budget_exhausted",
                    website_id=str(website_id),
                    skipped_calls=skipped,
                    daily_budget=settings.ai_visibility_daily_call_budget,
                    org_daily_budget=settings.ai_visibility_org_daily_call_budget,
                    reasons=sorted({a.error for a in answers if a.error in _BUDGET_REASONS}),
                )

            # ── Parse + persist per-answer evidence ──────────────────────────
            max_chars = settings.ai_visibility_answer_max_chars
            parsed_rows: list[dict] = []
            for (query, engine), answer in zip(jobs, answers):
                row = self._parse_answer(answer, our_host, brand)
                session.add(AIVisibilityResult(
                    run_id=run.id,
                    website_id=website_id,
                    query_id=query.id,
                    engine=engine.name,
                    answer_text=(answer.answer_text or "")[:max_chars] or None,
                    our_domain_cited=row["cited"],
                    cite_position=row["position"],
                    brand_mentioned=row["brand_mentioned"],
                    citations=row["citations"],
                    error=answer.error,
                ))
                parsed_rows.append({
                    **row,
                    "ok": answer.ok,
                    "engine": engine.name,
                    "category": query.category,
                    "query_id": str(query.id),
                    "answer_lower": (answer.answer_text or "").lower()[:4000],
                })
            session.commit()

            # ── Aggregates ───────────────────────────────────────────────────
            agg = self._aggregate(parsed_rows, queries, competitor_hosts, competitor_tokens)

            # A run where EVERY call was skipped for cost never touched an
            # engine. Calling that "completed" starts the 12-hour cooldown on
            # work that never happened, so the customer sees "failed" engines
            # and cannot retry until tomorrow. Mark it apart, and let them
            # straight back in once budget frees up.
            run.status = "skipped_budget" if skipped == len(jobs) and jobs else "completed"
            run.queries_cited = agg["queries_cited"]
            run.share_of_voice = agg["share_of_voice"]
            run.brand_recognized = agg["brand_recognized"]
            run.competitor_leaderboard = agg["leaderboard"]
            run.engine_breakdown = agg["engine_breakdown"]
            _engine_health(answers, jobs, website_id, run)
            run.category_breakdown = agg["category_breakdown"]
            run.completed_at = datetime.now(timezone.utc)
            session.commit()

            # ── Best-effort action plan from the measured data ───────────────
            try:
                run.recommendations = self._recommendations(bu, brand, our_host, agg)
                session.commit()
            except Exception as exc:
                logger.warning(
                    "ai_visibility_recommendations_failed",
                    website_id=str(website_id), error=str(exc),
                )

            logger.info(
                "ai_visibility_run_complete",
                website_id=str(website_id),
                run_id=str(run.id),
                queries_cited=run.queries_cited,
                queries_total=run.queries_total,
                share_of_voice=run.share_of_voice,
                brand_recognized=run.brand_recognized,
            )
            return {
                "status": "completed",
                "run_id": str(run.id),
                "queries_total": run.queries_total,
                "queries_cited": run.queries_cited,
                "share_of_voice": run.share_of_voice,
                "brand_recognized": run.brand_recognized,
                "engines": run.engines,
            }

        except Exception as exc:
            session.rollback()
            run.status = "failed"
            run.error = str(exc)[:2000]
            run.completed_at = datetime.now(timezone.utc)
            session.commit()
            logger.error(
                "ai_visibility_run_failed",
                website_id=str(website_id), run_id=str(run.id), error=str(exc),
            )
            raise

    # ------------------------------------------------------------------

    @staticmethod
    def _parse_answer(answer: EngineAnswer, our_host: str, brand: str) -> dict:
        citations: list[dict] = []
        position: int | None = None
        brand_l = (brand or "").lower()
        for i, c in enumerate(answer.citations, start=1):
            # Engines may report the true source host themselves (Gemini's
            # grounding metadata) — trust that over the (possibly redirect)
            # URL, EXCEPT when the URL itself is an app-store listing: there
            # the URL identifies which app was cited, the metadata doesn't.
            url_host = _bare_host(c.url)
            raw_host = url_host if url_host in _STORE_HOSTS else (
                (c.domain or "").strip().lower() or url_host
            )
            if raw_host.startswith("www."):
                raw_host = raw_host[4:]
            host = _registrable(raw_host)
            if not host:
                continue

            entry: dict = {"domain": host, "url": c.url}
            ours = bool(our_host) and host == our_host
            if host in _STORE_HOSTS:
                # Attribute the listing to the listed app, not the store.
                app = _app_identity(host, c.url)
                if app:
                    entry["app"] = app[0]
                    entry["label"] = app[1]
                    # OUR app's store listing being cited IS our visibility.
                    if brand_l and brand_l in app[0]:
                        ours = True
            citations.append(entry)
            if position is None and ours:
                position = i

        text = (answer.answer_text or "").lower()
        brand_mentioned = bool(brand_l) and brand_l in text

        return {
            "cited": position is not None,
            "position": position,
            "brand_mentioned": brand_mentioned,
            "citations": citations,
        }

    @staticmethod
    def _competitor_identity(bu) -> tuple[set[str], set[str]]:
        """Known-competitor hosts + name tokens ("cricheroes") for app matching."""
        hosts: set[str] = set()
        tokens: set[str] = set()
        for c in (getattr(bu, "competitors", None) or []):
            if not isinstance(c, dict):
                continue
            if c.get("url"):
                host = _registrable(_bare_host(str(c["url"])))
                if host:
                    hosts.add(host)
                    stem = host.split(".")[0]
                    if len(stem) >= 4:
                        tokens.add(stem)
            if c.get("name"):
                tok = re.sub(r"[^a-z0-9]", "", str(c["name"]).lower())
                if len(tok) >= 4:
                    tokens.add(tok)
        return hosts, tokens

    @staticmethod
    def _aggregate(
        rows: list[dict],
        queries: list,
        competitor_hosts: set[str],
        competitor_tokens: set[str],
    ) -> dict:
        ok_rows = [r for r in rows if r["ok"]]
        cited_rows = [r for r in ok_rows if r["cited"]]

        cited_query_ids = {r["query_id"] for r in cited_rows}
        share = round(100.0 * len(cited_rows) / len(ok_rows), 1) if ok_rows else 0.0

        # Brand recognition requires a CITATION on a brand probe — the engine
        # actually found and used our site. A mere name echo doesn't count
        # (the query contains the brand, so engines repeat it while describing
        # some other product entirely).
        brand_rows = [r for r in ok_rows if r["category"] == BRAND]
        brand_recognized = (
            any(r["cited"] for r in brand_rows) if brand_rows else None
        )

        # Leaderboard keyed by ATTRIBUTION: app-store listings count for the
        # listed app ("cricheroes · Google Play"), everything else by domain.
        lb: dict[str, dict] = {}
        for r in ok_rows:
            for c in r["citations"]:
                key = c.get("label") or c["domain"]
                entry = lb.setdefault(key, {
                    "domain": c["domain"],
                    "label": c.get("label") or c["domain"],
                    # mention token: the app name, or the domain stem
                    "_token": c.get("app") or c["domain"].split(".")[0],
                    "citations": 0,
                    "_queries": set(),
                    "sample_url": c["url"],
                })
                entry["citations"] += 1
                entry["_queries"].add(r["query_id"])

        # How often each cited source is NAMED in answer text — "CricHeroes is
        # the best app for..." counts even when the citation is its store page.
        answers_lower = [r.get("answer_lower", "") for r in ok_rows]
        leaderboard = []
        for key in sorted(lb, key=lambda k: -lb[k]["citations"]):
            e = lb[key]
            token = e.pop("_token")
            is_app = "·" in e["label"]
            is_platform = not is_app and e["domain"] in _PLATFORM_DOMAINS
            # Platforms (Reddit, YouTube, Facebook…) are citation *sources* —
            # the AI drew on content hosted there, but they are not rivals the
            # client needs to outrank. Exclude them so the leaderboard shows
            # only real competitor/authoritative content sites.
            if is_platform:
                e.pop("_queries")
                continue
            mentions = (
                sum(1 for t in answers_lower if token in t)
                if len(token) >= 4
                else 0
            )
            leaderboard.append({
                "domain": e["domain"],
                "label": e["label"],
                "citations": e["citations"],
                "queries": len(e.pop("_queries")),
                "is_competitor": e["domain"] in competitor_hosts
                                 or any(t in token or token in t for t in competitor_tokens),
                "is_platform": False,
                "mentioned_in_answers": mentions,
                "sample_url": e["sample_url"],
            })
        leaderboard = leaderboard[:_LEADERBOARD_SIZE]

        engine_breakdown: dict[str, dict] = {}
        for r in rows:
            eb = engine_breakdown.setdefault(
                r["engine"],
                {"label": ENGINE_LABELS.get(r["engine"], r["engine"]),
                 "answers": 0, "cited": 0, "brand_mentions": 0, "failed": 0},
            )
            if not r["ok"]:
                eb["failed"] += 1
                continue
            eb["answers"] += 1
            if r["cited"]:
                eb["cited"] += 1
            if r["brand_mentioned"]:
                eb["brand_mentions"] += 1

        category_breakdown: dict[str, dict] = {}
        query_category = {str(q.id): q.category for q in queries}
        for qid, category in query_category.items():
            cb = category_breakdown.setdefault(category, {"queries": 0, "cited": 0})
            cb["queries"] += 1
            if qid in cited_query_ids:
                cb["cited"] += 1

        return {
            "queries_cited": len(cited_query_ids),
            "share_of_voice": share,
            "brand_recognized": brand_recognized,
            "leaderboard": leaderboard,
            "engine_breakdown": engine_breakdown,
            "category_breakdown": category_breakdown,
        }

    def _recommendations(self, bu, brand: str, our_host: str, agg: dict) -> list[dict]:
        lb_lines = [
            f"- {e.get('label') or e['domain']}: cited {e['citations']}x across {e['queries']} queries"
            + (f", named in {e['mentioned_in_answers']} answers" if e.get("mentioned_in_answers") else "")
            + (" (KNOWN COMPETITOR)" if e["is_competitor"] else "")
            for e in agg["leaderboard"][:8]
        ]
        prompt = (
            f"Website: {our_host} (brand: {brand or 'unknown'})\n"
            f"Business model: {getattr(bu, 'business_model', None) or 'unknown'}\n"
            f"Target audience: {getattr(bu, 'target_audience', None) or 'unknown'}\n\n"
            "MEASURED RESULTS:\n"
            f"- Cited in {agg['queries_cited']} of the panel's queries; "
            f"share of voice {agg['share_of_voice']}% of all engine answers.\n"
            f"- Brand recognized by engines: {agg['brand_recognized']}\n"
            f"- Per-category citation rates: {agg['category_breakdown']}\n"
            "Domains AI engines cite instead (the trust holders):\n"
            + ("\n".join(lb_lines) or "- (none captured)") + "\n\n"
            "Produce the action JSON from the system prompt."
        )
        # Premium model first; on failure (most often a RateLimitError when the
        # nightly batch fans many sites at the same model at once) fall back to
        # the structured model — a separate quota pool — so a transient rate
        # limit doesn't leave the run with no action plan.
        try:
            parsed = self._client.chat_json(
                prompt,
                system=_RECO_SYSTEM,
                model=settings.model_premium,
                temperature=0.4,
                max_tokens=1500,
            )
        except Exception as exc:
            logger.warning(
                "ai_visibility_recommendations_premium_failed_fallback",
                error=str(exc), fallback_model=settings.model_structured,
            )
            parsed = self._client.chat_json(
                prompt,
                system=_RECO_SYSTEM,
                model=settings.model_structured,
                temperature=0.4,
                max_tokens=1500,
            )
        actions = []
        for a in parsed.get("actions") or []:
            if not isinstance(a, dict) or not a.get("title"):
                continue
            actions.append({
                "title": str(a.get("title", ""))[:120],
                "why": str(a.get("why", ""))[:600],
                "how": str(a.get("how", ""))[:800],
                "priority": str(a.get("priority", "medium")).lower(),
                "effort": str(a.get("effort", "medium")).lower(),
            })
        return actions[:5]
