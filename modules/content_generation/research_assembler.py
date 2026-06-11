"""
Research Assembler — Phase 2 of the business-asset article pipeline.

Runs inside generate_and_save(), once, for the single article about to be written.
It is the last enrichment before writing and produces the ONE object the
generator writes from — so the LLM writes from evidence, not pretraining.

Two steps:
  1. Live statistics — Tavily search for current stats/studies for the keyword;
     an LLM pass distils 3-5 specific claims, each kept ONLY if it carries a real
     source URL from the results (no hallucinated citations).
  2. Research-context assembly — pull everything Phase 0 already stored on
     Topic.content_brief (competitor headings, required entities, PAA, FAQ
     candidates, information-gain angles, business context) and fold in the live
     stats into a single `research_context` dict.

Degrades gracefully: a legacy draft with no Phase-0 brief still yields a usable
(sparser) research_context.
"""

from __future__ import annotations

import re
import uuid

from sqlalchemy.orm import Session

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

MAX_SOURCES = 5
MAX_STATS = 5
MAX_ENTITIES = 25
MAX_HEADINGS = 30

_STATS_SYSTEM = """You extract specific, citable facts for an article. From the search
results provided, pull the most useful SPECIFIC claims (statistics, study findings,
concrete facts) for the target keyword.

Rules:
- Each claim must be specific and verifiable (a number, a finding, a dated fact) —
  not a vague generality.
- Each claim MUST carry the EXACT source_url it came from, copied from the results.
- Do NOT invent claims or URLs. If the results have nothing solid, return fewer (or none).

Return STRICT JSON: {"sourced_statistics": [{"claim": "...", "source_url": "..."}]}
with at most %d items.""" % MAX_STATS


class ResearchAssembler:
    def __init__(
        self,
        db: Session,
        website_id: uuid.UUID,
        client: OpenAIClient | None = None,
        tavily=None,
    ) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()
        self._tavily = tavily

    def _tavily_tool(self):
        if self._tavily is None:
            from tools.web_search.tavily import TavilySearchTool
            self._tavily = TavilySearchTool()
        return self._tavily

    def assemble(self, topic, brief: dict, content_brief: dict | None = None) -> dict:
        keyword = (brief.get("target_keyword") or brief.get("content_title") or "").strip()
        # The Phase-0 brief: explicit override (strategy plans store it on the
        # ContentPlan) wins; otherwise fall back to the source Topic's brief.
        cb = content_brief if content_brief is not None else ((topic.content_brief if topic else {}) or {})
        si = cb.get("serp_intelligence") or {}
        ci = cb.get("competitor_intelligence") or {}
        ig = cb.get("information_gain_report") or {}

        # Strategy identity (planned title, angle, audience, named rivals) — set
        # for strategy-driven pieces, empty for gap-originated ones.
        directive = cb.get("strategy_directive") or {}
        named_rivals = [str(r) for r in (directive.get("named_competitors") or []) if str(r).strip()]
        is_comparison = cb.get("content_type") == "3" or bool(named_rivals)

        sourced_statistics = self._live_statistics(keyword)

        # Named head-to-head piece: build a source-backed fact sheet per rival so
        # the comparison is factual, not vibes.
        comparison_competitors: list[dict] = []
        if named_rivals:
            try:
                from modules.content_generation.comparison_researcher import ComparisonResearcher
                comparison_competitors = ComparisonResearcher(client=self._client).research(
                    named_rivals, keyword
                )
            except Exception as exc:
                logger.warning("comparison_research_skipped", keyword=keyword, error=str(exc))

        # Brand voice + the deep target-audience persona (Business Intel + SEO Strategy)
        # — so the writer speaks in the brand's tone TO a real reader, not generically.
        brand_voice = self._brand_and_audience()

        # Keyword-specific business context from the brief (brand, product, brand_angle,
        # and — for briefs generated after the USP fix — usp + offer_is_free).
        bc = dict(cb.get("business_context") or {})
        brand_angle = bc.get("brand_angle") or ""

        # REAL product facts straight from the audited business + crawled homepage —
        # the writer must only reference features that actually exist, only state the
        # business's REAL value proposition (never a hardcoded 'free forever'), and
        # claim 'free' only when THIS keyword's offer is genuinely free.
        product_facts = self._product_facts(keyword=keyword, business_context=bc)
        # Ground relevant_features in the REAL feature list (overrides any LLM guesses).
        if product_facts.get("real_features"):
            bc["relevant_features"] = product_facts["real_features"]

        # required_entities: use ONLY the curated entity_cluster from BriefGenerator.
        # Do NOT merge ci.all_entities here — that pulls in every entity from every
        # competitor page (Wikipedia India team → BCCI officials, sponsors, stadiums)
        # and forces the outline to cover all of them at 85%.
        entity_cluster = brief.get("entity_cluster") or cb.get("entity_cluster") or []

        # paa_questions + faq_candidates: filter BOTH to management-topic questions
        # only. The SERP for competitive keywords (e.g. "cricket team management")
        # is dominated by pro-cricket celebrity content, so both streams carry
        # gossip ("Who is the Chapri player?", "Is Shubman Gill non-veg?") that the
        # embedding relevance score is too weak to catch — a deterministic keyword
        # filter at generation time is the reliable gate (independent of the stored
        # brief, so no gap-pipeline re-run is needed).
        # Drop questions that name a competitor / other brand (e.g. "What features does
        # SportEasy provide…") — a conversion article must never promote a rival.
        # EXCEPTION: in a named head-to-head comparison the planned rivals are the
        # subject — questions naming THEM are kept (everything else stays filtered).
        other_brands = product_facts.get("competitor_names") or []
        raw_paa = si.get("paa_questions") or []
        filtered_paa = _filter_management_questions(raw_paa, keyword, other_brands,
                                                    allowed_brands=named_rivals)
        raw_faq = [f.get("question") for f in (cb.get("faq_candidates") or []) if f.get("question")]
        filtered_faq = _filter_management_questions(raw_faq, keyword, other_brands,
                                                    allowed_brands=named_rivals)
        # Dedupe across the two question streams (the writer prompt concatenates
        # them; duplicates produced repeated FAQ entries in the final article).
        filtered_paa = _dedupe_questions(filtered_paa)
        filtered_faq = _dedupe_questions(filtered_faq, against=filtered_paa)

        # Internal-link candidates — the site's own crawled pages, so the writer
        # can place real contextual internal links (a trust + crawl-equity signal
        # the articles previously never had).
        internal_links = self._internal_link_candidates()

        research = {
            "keyword": keyword,
            "content_type": cb.get("content_type"),
            "search_intent": cb.get("search_intent") or brief.get("target_intent"),
            "competitor_headings": (ci.get("all_headings") or si.get("top_competitor_headings") or [])[:MAX_HEADINGS],
            "required_entities": _dedup_cap(entity_cluster, cap=MAX_ENTITIES),
            "entity_cluster_coverage_instruction": cb.get("entity_cluster_coverage_instruction") or brief.get("entity_cluster_coverage_instruction"),
            "paa_questions": filtered_paa,
            "faq_candidates": filtered_faq,
            "information_gain_opportunities": _dedup_cap(
                ig.get("uncovered_angles"), ig.get("unique_opportunities"), cap=12
            ),
            "sourced_statistics": sourced_statistics,
            "business_context": bc,
            "answer_first_opening": cb.get("answer_first_opening"),
            "average_competitor_word_count": si.get("average_competitor_word_count"),
            "aeo_classification": cb.get("aeo_classification") or {},
            "brand_tone": brand_voice.get("brand_tone"),
            "target_audience": brand_voice.get("target_audience"),
            "audience_persona": brand_voice.get("audience_persona") or {},
            "product_features": product_facts.get("real_features") or [],
            "product_usp": product_facts.get("usp") or "",
            "product_value_propositions": product_facts.get("value_propositions") or [],
            "competitive_positioning": product_facts.get("competitive_positioning") or "",
            "free_offer_signals": product_facts.get("free_offer_signals") or [],
            "offer_is_free": product_facts.get("offer_is_free", False),
            "conversion_goals": product_facts.get("conversion_goals") or [],
            "competitor_names": product_facts.get("competitor_names") or [],
            "strategy_directive": directive,
            "named_competitors": named_rivals,
            "is_comparison": is_comparison,
            "comparison_competitors": comparison_competitors,
            "internal_link_candidates": internal_links,
        }
        logger.info(
            "research_context_assembled",
            website_id=str(self.website_id),
            keyword=keyword,
            entities=len(research["required_entities"]),
            paa=len(research["paa_questions"]),
            info_gain=len(research["information_gain_opportunities"]),
            stats=len(sourced_statistics),
        )
        return research

    # ------------------------------------------------------------------
    def _brand_and_audience(self) -> dict:
        """Brand tone (Business Intel) + the PRIMARY audience persona (SEO Strategy).
        Both are read-only context the writer uses for voice + reader-targeting."""
        from core.database.models import BusinessUnderstanding, SeoRecommendation

        bu = (
            self.db.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == self.website_id)
            .first()
        )
        brand_tone = (bu.brand_tone if bu else "") or ""
        target_audience = (bu.target_audience if bu else "") or ""

        persona: dict = {}
        row = (
            self.db.query(SeoRecommendation)
            .filter(
                SeoRecommendation.website_id == self.website_id,
                SeoRecommendation.recommendation_type == "strategy_analysis",
            )
            .first()
        )
        personas = ((row.payload or {}).get("audience_personas") if row else None) or []
        if personas:
            primary = next((p for p in personas if p.get("segment_size") == "primary"), personas[0])
            persona = {
                "persona_name": primary.get("persona_name"),
                "segment_name": primary.get("segment_name"),
                "real_pain_points": (primary.get("real_pain_points") or [])[:3],
                "emotional_triggers": (primary.get("emotional_triggers") or [])[:5],
                "trust_signals": (primary.get("trust_signals") or [])[:5],
                "aspirations": (primary.get("aspirations") or [])[:3],
                "search_behaviour": primary.get("search_behaviour"),
            }
        return {"brand_tone": brand_tone, "target_audience": target_audience, "audience_persona": persona}

    # ------------------------------------------------------------------
    def _product_facts(self, keyword: str = "", business_context: dict | None = None) -> dict:
        """REAL product facts from the audited business + crawled homepage.

        USP is the business's REAL value proposition / competitive positioning (from
        the audited Business Intelligence), made keyword-relevant — NOT a hardcoded
        'free forever' line. 'free' is claimed only when the SPECIFIC offer this
        keyword maps to is genuinely free (offer-scoped), never business-wide: a
        mixed-model business (paid certifications + a few free tools) must not have
        every article call it free.

        core_offers (Business Intel) can be incomplete, so we ALSO mine the crawled
        homepage's feature headings. The writer is constrained to the real features,
        the real value proposition, the offer-scoped free evidence, and the competitor
        names it must never promote.
        """
        from core.database.models import BusinessUnderstanding, Page, Website

        bu = (
            self.db.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == self.website_id)
            .first()
        )
        core_offers = [str(x) for x in ((bu.core_offers if bu else None) or [])]
        monetization = (bu.monetization_model if bu else "") or ""
        conversion_goals = [str(x) for x in ((bu.conversion_goals if bu else None) or [])]
        competitor_names = [
            str(c.get("name")) for c in ((bu.competitors if bu else None) or []) if c.get("name")
        ]

        # Real value propositions + competitive positioning from the audited Business
        # Intelligence (stored in raw_analysis) — the ground-truth USP material.
        raw = bu.raw_analysis if (bu and isinstance(bu.raw_analysis, dict)) else {}
        value_propositions = [str(v).strip() for v in (raw.get("value_propositions") or []) if str(v).strip()]
        competitive_positioning = (raw.get("competitive_positioning") or "").strip()

        # Mine the crawled homepage for the ground-truth feature headings + free signals.
        website = self.db.query(Website).filter(Website.id == self.website_id).first()
        home_features: list[str] = []
        free_signals: list[str] = []
        if website:
            root = (website.root_url or f"https://{website.domain}").rstrip("/")
            home = (
                self.db.query(Page)
                .filter(Page.website_id == self.website_id, Page.extracted_text.isnot(None))
                .filter((Page.url == root) | (Page.url == root + "/") | (Page.path.in_(("/", ""))))
                .first()
            )
            if home and home.extracted_text:
                home_features, free_signals = _mine_homepage_features(home.extracted_text)

        # Real feature list = homepage feature headings ∪ core_offers (deduped).
        real_features = _dedup_cap(home_features, core_offers, cap=14)

        bc = business_context or {}

        # USP — prefer the brief's keyword-specific usp (briefs generated after the
        # USP fix carry it). Otherwise select the REAL value proposition most relevant
        # to this keyword, then competitive positioning, then the monetization summary.
        # Never a hardcoded free template.
        usp = (bc.get("usp") or "").strip()
        if not usp:
            # competitive_positioning is the single best one-line USP summary; the
            # writer also receives the full value_propositions list and leads with the
            # one relevant to this keyword (semantic match the writer does, not us).
            usp = competitive_positioning or (value_propositions[0] if value_propositions else "") or monetization

        # offer_is_free — offer-scoped. Prefer the brief's explicit flag; otherwise
        # infer ONLY when a homepage free-signal line references THIS keyword's
        # product/offer. A business-wide 'free' mention (or 'freemium' in the
        # monetization text) is NOT enough — that was the bug that stamped every
        # Suraasa article '100% free forever'. Defaults to False for mixed-model safety.
        if isinstance(bc.get("offer_is_free"), bool):
            offer_is_free = bc["offer_is_free"]
        else:
            offer_is_free = _offer_is_free(keyword, bc.get("product") or "", free_signals)

        return {
            "real_features": real_features,
            "usp": usp,
            "value_propositions": value_propositions[:8],
            "competitive_positioning": competitive_positioning,
            "free_offer_signals": free_signals,
            "offer_is_free": offer_is_free,
            "conversion_goals": conversion_goals,
            "competitor_names": competitor_names,
        }

    # ------------------------------------------------------------------
    def _internal_link_candidates(self, cap: int = 12) -> list[dict]:
        """Crawled pages (url + title) the writer may internally link to."""
        from core.database.models import Page

        rows = (
            self.db.query(Page.url, Page.title)
            .filter(Page.website_id == self.website_id, Page.url.isnot(None))
            .limit(60)
            .all()
        )
        out = []
        for r in rows:
            title = (r.title or "").strip()
            if r.url and title:
                out.append({"url": r.url, "title": title})
            if len(out) >= cap:
                break
        return out

    # ------------------------------------------------------------------
    def _live_statistics(self, keyword: str) -> list[dict]:
        if not keyword:
            return []
        try:
            resp = self._tavily_tool().search(
                f"{keyword} statistics data study research",
                search_depth="basic",
                max_results=MAX_SOURCES,
            )
        except Exception as exc:
            logger.warning("research_live_stats_search_failed", keyword=keyword, error=str(exc))
            return []

        results = [r for r in resp.results if (r.content or "").strip()]
        if not results:
            return []

        valid_urls = {r.url for r in results}
        blocks = [f"[{i}] URL: {r.url}\n{r.title}\n{(r.content or '')[:1200]}" for i, r in enumerate(results, 1)]
        prompt = (
            f"Target keyword: {keyword}\n\n"
            f"Search results:\n\n" + "\n\n".join(blocks)
        )
        try:
            data = self._client.chat_json(prompt, system=_STATS_SYSTEM, model=settings.model_structured)
        except Exception as exc:
            logger.warning("research_live_stats_extract_failed", keyword=keyword, error=str(exc))
            return []

        out = []
        for item in (data.get("sourced_statistics") or [])[:MAX_STATS]:
            claim = (item.get("claim") or "").strip()
            url = (item.get("source_url") or "").strip()
            # Keep a claim only if its URL is a REAL result URL (no hallucinations).
            if claim and url in valid_urls:
                out.append({"claim": claim, "source_url": url})
        return out


# Words that mark a heading/bullet as a real CAPABILITY (not a section/segment label).
_FEATURE_KW = ("scor", "chat", "challeng", "tournament", "points table", "stat",
               "profile", "scorecard", "rank", "leaderboard", "lineup", "availab",
               "squad", "match", "live", "schedul", "roster")
# Segment/section labels to exclude even if they contain a feature word.
_SEGMENT_LABELS = {"players", "team captains", "captains", "tournament organizers",
                   "organizers", "cricketers", "why cricketers", "made for every role"}


def _mine_homepage_features(text: str) -> tuple[list[str], list[str]]:
    """Pull real feature names (### headings + '- ' bullets that describe a capability)
    and free-forever USP lines from the crawled homepage markdown. Segment labels
    ("Players", "Tournament Organizers") are excluded; the cap is applied only AFTER
    collecting all candidates so later headings (e.g. Team Chat) are never dropped."""
    import re

    heading_feats: list[str] = []   # canonical feature names (### Team Chat) — prioritised
    bullet_feats: list[str] = []    # supporting capability bullets
    usp: list[str] = []
    seen: set[str] = set()

    def _add(cand: str, bucket: list[str]) -> None:
        cl = cand.lower()
        is_feature = any(k in cl for k in _FEATURE_KW)
        is_label = cl in _SEGMENT_LABELS or cl.startswith(("why ", "made for", "for "))
        if is_feature and not is_label and cl not in seen and len(cand.split()) <= 8:
            seen.add(cl)
            bucket.append(cand)

    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        low = line.lower()

        h = re.match(r"^#{2,4}\s+(.{3,50})$", line)
        b = re.match(r"^[-*]\s+(.{3,60})$", line)
        if h:
            _add(h.group(1).strip(), heading_feats)
        elif b:
            _add(b.group(1).strip(), bullet_feats)

        # USP / free signals — explicit free-forever lines AND offer-specific "Free X"
        # marketing lines (e.g. "Free AI Tools for Teachers"). Capturing the offer name
        # lets the offer-scoped free check tell WHICH offer is free, instead of treating
        # a bare "free" anywhere on the site as free-for-everything.
        stripped = low.lstrip("# ").strip()
        if ("100% free" in low or "really free" in low or "forever" in low
                or "no annoying ads" in low or "no hidden cost" in low
                or stripped.startswith("free ")):
            clean = line.lstrip("# ").strip(' "“”')
            if clean and clean.lower() not in {u.lower() for u in usp} and len(clean) <= 120:
                usp.append(clean)

    # Headings first (canonical), then bullets fill the rest — so Team Chat etc. survive.
    return (heading_feats + bullet_feats)[:14], usp[:6]


# Generic domain/marketing words that must NOT, on their own, link a free-signal
# line to a specific offer (otherwise "Free ... for teachers" would mark every
# teacher-related offer free).
_GENERIC_TERMS = {
    "free", "best", "your", "yours", "with", "from", "this", "that", "the",
    "online", "platform", "service", "services", "solution", "solutions",
    "teacher", "teachers", "teaching", "school", "schools", "student", "students",
    "course", "courses", "every", "week", "hours", "save",
}
# Markers that an offer is a self-serve free-tier "tool" (generator/maker/etc.).
_TOOL_MARKERS = ("generator", "maker", "calculator", "tool", "tools", "app")


def _offer_is_free(keyword: str, product: str, free_signals: list[str]) -> bool:
    """Offer-scoped free check: True only when a homepage free-signal line actually
    references THIS keyword's product/offer. A blanket free mention elsewhere on the
    site (or 'freemium' in the monetization summary) is NOT enough — that was the bug
    that stamped every Suraasa article '100% free forever'. Conservative by design:
    returns False when there is no positive offer-level evidence.
    """
    if not free_signals:
        return False
    hay = f"{keyword} {product}".lower()
    text = " ".join(free_signals).lower()

    # AI tools / generators / calculators are the common free-tier category; if THIS
    # offer is one and a free line markets that category, treat the offer as free.
    hay_tokens = re.findall(r"[a-z]+", hay)
    offer_is_tool = "ai" in hay_tokens or any(m in hay for m in _TOOL_MARKERS)
    if offer_is_tool and any(m in text for m in _TOOL_MARKERS):
        return True

    # Otherwise require a distinctive (non-generic) offer term to appear in a free line.
    terms = {w for w in re.findall(r"[a-z0-9]{4,}", hay)} - _GENERIC_TERMS
    return any(t in text for t in terms)


def _dedup_cap(*lists, cap: int) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for lst in lists:
        for x in (lst or []):
            s = str(x).strip()
            k = s.lower()
            if s and k not in seen:
                seen.add(k)
                out.append(s)
    return out[:cap]


# Strong management-action stems — a word STARTING WITH one of these means the
# question is about DOING management (manage/manages/managing/management all match
# "manage"). Prefix matching makes the filter morphology-robust.
_STRONG_PREFIXES = (
    "manage", "organi", "schedul", "coordinat", "track", "select",
    "avail", "lineup", "roster", "tactic", "strateg", "train",
    "fixtur", "tournament", "softwar", "platform", "featur", "workflow",
)
# Short words too risky as prefixes (app->apple) — matched exactly.
_STRONG_EXACT = {"app", "apps", "tool", "tools", "line-up", "role", "roles"}

# Generic domain nouns that alone do NOT make a question on-topic.
_WEAK_ONLY = {"player", "players", "team", "teams", "squad", "squads", "captain",
              "coach", "match", "matches", "club", "season", "competition",
              "cricket", "academy", "stats", "statistics", "performance", "formation"}

# Patterns that flag celebrity / personal-life trivia regardless of any match.
_CELEB_STARTS = ("who is the", "who is india", "who is india's", "is shubman",
                 "is ms ", "is virat", "is rohit", "who is the best", "which cricketer is",
                 "who is the most", "who is the handsome", "who is the richest")

# Off-intent ENTITY questions: a club/grassroots management article must not answer
# questions about the NATIONAL team or governing bodies — different audience, different
# intent ("Who manages the Indian cricket team?" is about BCCI/the national setup, not
# about a captain running their own club). Any question naming one of these is dropped,
# even if it contains a management word like "manages"/"management".
# NOTE: cricket-specific for the current single-niche slice; generalise (derive from the
# brand's audience / excluded competitor entities) when more niches come online.
_OFFTOPIC_ENTITIES = (
    "indian cricket team", "india national", "national cricket team", "team india",
    "bcci", "board of control", "international cricket council", " icc ", "icc ranking",
    "asian cricket council", "ipl", "world cup",
)

_STOPWORDS = {"the", "a", "an", "of", "in", "for", "to", "and", "or", "is", "are",
              "how", "what", "who", "which", "when", "where", "why", "do", "does"}


def _is_strong(word: str) -> bool:
    return word in _STRONG_EXACT or word.startswith(_STRONG_PREFIXES)


# Other team/sports brands that surface in the SERP but must never be promoted in a
# conversion article's FAQ, even when they are not in the audited competitor list.
_OTHER_BRANDS = ("sporteasy", "teamsnap", "spond", "heja", "stack team", "playo",
                 "khelo", "cricheroes", "cricclubs", "crichq", "pitchvision", "cricbuzz")


def _dedupe_questions(questions: list[str], against: list[str] | None = None) -> list[str]:
    """Drop duplicate questions (normalised: lowercase, alphanumerics only) —
    duplicates in the prompt produced literally repeated FAQ entries."""
    def norm(q: str) -> str:
        return re.sub(r"[^a-z0-9]+", " ", q.lower()).strip()

    seen = {norm(q) for q in (against or [])}
    out = []
    for q in questions:
        k = norm(q)
        if k and k not in seen:
            seen.add(k)
            out.append(q)
    return out


def _filter_management_questions(questions: list[str], keyword: str,
                                 competitor_names: list[str] | None = None,
                                 allowed_brands: list[str] | None = None) -> list[str]:
    """Keep only questions substantively about the management TOPIC, for OUR brand.

    A question qualifies if it contains a strong management-action word
    (manage/schedule/track/lineup/...) OR the keyword's distinctive term — the
    keyword words that are NOT generic domain nouns. Dropped: encyclopedia questions
    ("What is the history of the India national cricket team?"), celebrity trivia
    ("Who is the Chapri player?"), and questions naming a COMPETITOR/other brand
    ("What features does SportEasy provide…") — a conversion article never promotes a
    rival. `allowed_brands` (the named rivals of a head-to-head comparison piece)
    are exempt from the brand drop — they ARE the subject of that article.
    """
    keyword_words = set(keyword.lower().split()) - _STOPWORDS
    # Distinctive = the part of the keyword that makes it THIS topic, not generic.
    distinctive = keyword_words - _WEAK_ONLY
    allowed = {a.lower() for a in (allowed_brands or [])}
    brands = tuple(
        b for b in (tuple(c.lower() for c in (competitor_names or [])) + _OTHER_BRANDS)
        if b not in allowed and not any(a in b or b in a for a in allowed)
    )

    out = []
    for q in questions:
        ql = q.lower().strip()

        # Drop obvious celebrity / personal trivia outright.
        if any(ql.startswith(pat) for pat in _CELEB_STARTS):
            continue

        # Drop off-intent entity questions (national team / governing bodies).
        padded = f" {ql} "
        if any(ent in padded for ent in _OFFTOPIC_ENTITIES):
            continue

        # Drop questions naming a competitor / other brand — never promote a rival.
        if any(b in ql for b in brands):
            continue

        # A question naming one of the piece's own named rivals is on-topic by
        # definition (decision-stage comparison questions).
        if any(a in ql for a in allowed):
            out.append(q)
            continue

        words = [w.strip("?.,!'\"") for w in ql.split()]
        has_strong = any(_is_strong(w) for w in words)
        has_distinctive = any(
            w == d or w.startswith(d) or d.startswith(w)
            for w in words for d in distinctive if len(w) >= 4
        )

        if has_strong or has_distinctive:
            out.append(q)

    return out
