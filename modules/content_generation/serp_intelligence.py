"""
SERP Intelligence — Phase 0, Steps 1-2 of the business-asset article pipeline.

Runs at "topic validation time" (the gap pipeline), on the top-5 brief topics
ONLY (gap_tier="brief") — cost mandate: a live SERP is one DataForSEO task per
keyword. For each top-5 topic it:

  Step 2  — pulls the live Google SERP (organic results, People-Also-Ask,
            related searches, SERP features) and stores a `serp_intelligence`
            block on `Topic.content_brief`. Collected once, owned by the topic.
  Step 1  — classifies the keyword into ONE of the 12 rulebooks in
            `content_type_rulebook.py` (the hard gate that every downstream
            step branches on), reading the SERP signals — never assuming. The
            four foundation fields (content_type + search/business intent +
            primary/secondary conversion) are written onto the brief.

Implementation note: although the architecture lists "classify" as Step 1 and
"store SERP" as Step 2, you must FETCH the SERP to classify from it. So this
module fetches once, stores the block, then classifies from the stored block —
no double DataForSEO call.

What is deferred to Step 3 (competitor_extractor): `top_competitor_headings`
and `average_competitor_word_count` need the competitor PAGES fetched (Tavily),
not just the SERP. They are left absent here and filled in by Step 3.

Everything is best-effort: on any failure the topic simply keeps whatever brief
it already had, and Phase-1 Check 3 will route an un-classified topic to review
rather than defaulting to a blog.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import Topic, Website
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient
from modules.content_generation.content_type_rulebook import (
    RULEBOOK,
    DISAMBIGUATION,
    get_rule,
    is_valid_type,
)

logger = get_logger(__name__)

# Controlled vocabulary for search_intent — the LLM occasionally returns a
# synonym ("browsing"); anything outside this set falls back to the rule default.
ALLOWED_INTENTS = {
    "informational", "instructional", "commercial",
    "transactional", "navigational", "do",
}


# ---------------------------------------------------------------------------
# Classifier prompt — a compact menu of the 12 rulebooks built from the rulebook
# itself, so the prompt never drifts from the code.
# ---------------------------------------------------------------------------

def _rulebook_menu() -> str:
    lines: list[str] = []
    for tid, rule in RULEBOOK.items():
        serp = ", ".join(rule.serp_signals)
        not_when = rule.disqualifiers[0] if rule.disqualifiers else ""
        lines.append(
            f"- {tid} ({rule.name}): use when {rule.when_to_use} "
            f"SERP signals: {serp}. NOT when: {not_when}"
        )
    return "\n".join(lines)


def _disambiguation_block() -> str:
    return "\n".join(
        f"- {d['pair'][0]} vs {d['pair'][1]} ({d['axis']}): {d['decide']}"
        for d in DISAMBIGUATION
    )


_CLASSIFY_SYSTEM = (
    "You are a search-intent + content-format classifier. Given a keyword and "
    "real SERP signals, you assign the ONE content type whose rulebook the article "
    "must follow. Decide from the SERP evidence, never from assumption. The wrong "
    "type makes every downstream step irrelevant, so when two types are close, use "
    "the disambiguation rules.\n\n"
    "CONTENT TYPES:\n{menu}\n\n"
    "DISAMBIGUATION (close pairs):\n{disambig}\n\n"
    "Read the SERP composition carefully:\n"
    "- App-store listings (apps.apple.com / play.google.com) or product apps dominating "
    "the SERP signal Tool (5) or Landing (4) intent, NOT How-To (2). Pick How-To only when "
    "results are predominantly step-by-step tutorials.\n"
    "- Interactive maker/generator/calculator pages = Tool (5). Downloadable files "
    "(PDF/Doc/spreadsheet/printable template) = Template (11). Do not confuse the two.\n\n"
    "Return STRICT JSON: {{\"content_type\": \"<id from the list, e.g. 2 or 1A>\", "
    "\"search_intent\": \"informational|instructional|commercial|transactional|navigational|do\", "
    "\"business_intent\": \"traffic|authority|lead_gen|signup|demo_booking\", "
    "\"reasoning\": \"one sentence citing the SERP signals that decided it\"}}."
)


class SerpIntelligence:
    def __init__(
        self,
        db: Session,
        website_id: uuid.UUID,
        client: OpenAIClient | None = None,
        dfs_client=None,
    ) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()
        self._dfs = dfs_client  # injected for tests; lazily created otherwise

    # ------------------------------------------------------------------
    def _dataforseo(self):
        if self._dfs is None:
            from infrastructure.dataforseo.client import DataForSEOClient
            self._dfs = DataForSEOClient()
        return self._dfs

    def enrich_top5(self) -> dict:
        """Enrich every gap_tier='brief' topic with SERP intelligence + a content
        type. Returns {"topics": int, "enriched": int, "classified": int}."""
        if not settings.dataforseo_login or not settings.dataforseo_password:
            logger.info("serp_intelligence_skipped_no_dataforseo", website_id=str(self.website_id))
            return {"topics": 0, "enriched": 0, "classified": 0}

        website = self.db.query(Website).filter(Website.id == self.website_id).first()
        if website is None:
            return {"topics": 0, "enriched": 0, "classified": 0}

        topics = (
            self.db.query(Topic)
            .filter(Topic.website_id == self.website_id, Topic.gap_tier == "brief")
            .order_by(Topic.gap_rank)
            .all()
        )
        if not topics:
            logger.info("serp_intelligence_no_top5", website_id=str(self.website_id))
            return {"topics": 0, "enriched": 0, "classified": 0}

        loc = getattr(website, "location_code", None) or 2356
        lang = getattr(website, "language_code", None) or "en"

        # One batched search-volume call for all top-5 keywords (cost mandate) —
        # the SERP advanced endpoint doesn't return volume, so fetch it here to
        # complete the serp_intelligence block.
        keywords = [k for k in (self._primary_keyword(t) for t in topics) if k]
        volume_map: dict = {}
        try:
            volume_map = self._dataforseo().get_search_volumes(
                keywords, location_code=loc, language_code=lang
            )
        except Exception as exc:
            logger.warning("serp_intelligence_volume_failed", website_id=str(self.website_id), error=str(exc))

        enriched = 0
        classified = 0
        for topic in topics:
            try:
                ok, did_classify = self._enrich_topic(topic, loc, lang, volume_map)
                enriched += int(ok)
                classified += int(did_classify)
            except Exception as exc:
                logger.warning(
                    "serp_intelligence_topic_failed",
                    website_id=str(self.website_id),
                    topic=topic.canonical_name or topic.name,
                    error=str(exc),
                )

        self.db.commit()
        logger.info(
            "serp_intelligence_complete",
            website_id=str(self.website_id),
            topics=len(topics),
            enriched=enriched,
            classified=classified,
        )
        return {"topics": len(topics), "enriched": enriched, "classified": classified}

    # ------------------------------------------------------------------
    def _enrich_topic(
        self, topic: Topic, location_code: int, language_code: str, volume_map: dict
    ) -> tuple[bool, bool]:
        keyword = self._primary_keyword(topic)
        if not keyword:
            return False, False
        brief, did_classify = self.enrich_one(
            dict(topic.content_brief or {}), keyword,
            location_code=location_code, language_code=language_code,
            volume_info=volume_map.get(keyword) or {},
            signal_payload=topic.signal_payload or {},
        )
        topic.content_brief = brief
        return True, did_classify

    def enrich_one(
        self, brief: dict, keyword: str, location_code: int, language_code: str,
        volume_info: dict | None = None, signal_payload: dict | None = None,
    ) -> tuple[dict, bool]:
        """Single-item core: fetch the live SERP for one keyword, store the
        serp_intelligence block, and classify the content_type from the SERP
        evidence. Returns (brief, did_classify). No DB access — the caller persists.
        Shared by the gap loop and StrategyBriefBuilder."""
        keyword = (keyword or "").strip()

        serp = self._dataforseo().get_serp(
            keyword, location_code=location_code, language_code=language_code
        )

        block = self._build_serp_block(signal_payload or {}, serp, volume_info or {})

        # Guard (found during 0a verification): NEVER classify from an empty SERP.
        # No organic results = no evidence — let the topic stay unclassified so
        # Phase-1 Check 3 holds it, rather than letting the LLM guess a content
        # type from the bare keyword string (which it will do, confidently).
        if serp.get("organic"):
            classification = self._classify(keyword, serp, block)
        else:
            classification = None
            logger.warning("serp_intelligence_no_serp_evidence", topic=keyword)

        # Merge onto the existing brief (BriefGenerator, which runs AFTER this,
        # also merges — so neither stage clobbers the other's keys).
        brief["serp_intelligence"] = block

        did_classify = False
        # Normalise the returned id: nano non-deterministically returns the type
        # as a JSON number (7) or string ("7"), and casing varies ("1a"/"1A").
        ctype = str((classification or {}).get("content_type") or "").strip().upper()
        if classification and is_valid_type(ctype):
            rule = get_rule(ctype)
            brief["content_type"] = rule.id
            si_intent = (classification.get("search_intent") or "").strip().lower()
            brief["search_intent"] = si_intent if si_intent in ALLOWED_INTENTS else rule.search_intent
            brief["business_intent"] = (
                classification.get("business_intent") or (rule.typical_business_intent[0] if rule.typical_business_intent else None)
            )
            # primary/secondary conversion are deterministic from the chosen
            # rule's defaults (brand-specific tuning happens in Step 6).
            brief["primary_conversion"] = rule.default_primary_conversion
            brief["secondary_conversion"] = rule.default_secondary_conversion
            brief["content_type_evidence"] = {
                "reasoning": classification.get("reasoning"),
                "serp_features": block.get("serp_features"),
                "dominant_format_hint": block.get("dominant_content_format"),
                "paa_count": len(block.get("paa_questions") or []),
                "organic_titles": [o.get("title") for o in (serp.get("organic") or [])[:5]],
            }
            did_classify = True
        else:
            # Never default to blog — leave content_type unset so Phase-1 Check 3
            # routes it to review.
            logger.warning(
                "serp_intelligence_unclassified",
                topic=keyword,
                returned=(classification or {}).get("content_type"),
            )

        return brief, did_classify

    # ------------------------------------------------------------------
    @staticmethod
    def _primary_keyword(topic: Topic) -> str:
        brief = topic.content_brief or {}
        return (
            brief.get("primary_keyword")
            or topic.canonical_name
            or topic.name
            or ""
        ).strip()

    @staticmethod
    def _build_serp_block(signal_payload: dict, serp: dict, volume_info: dict) -> dict:
        payload_serp = (signal_payload or {}).get("serp") or {}
        organic = serp.get("organic") or []
        return {
            "paa_questions": serp.get("paa_questions") or [],
            "autocomplete_queries": serp.get("related_searches") or [],
            "top_competitor_urls": [o.get("url") for o in organic if o.get("url")][:10],
            "top_competitor_titles": [o.get("title") for o in organic if o.get("title")][:10],
            # Filled by Step 3 (competitor_extractor — needs the pages, not the SERP):
            "top_competitor_headings": [],
            "average_competitor_word_count": None,
            "serp_features": serp.get("serp_features") or [],
            "featured_snippet": serp.get("featured_snippet"),
            # Volume from the batched Ads call; difficulty stays from any existing
            # SERP signal payload (the Ads endpoint doesn't return KD).
            "keyword_volume": volume_info.get("search_volume") or payload_serp.get("search_volume"),
            "keyword_competition": volume_info.get("competition"),
            "keyword_difficulty": payload_serp.get("keyword_difficulty"),
            "dominant_content_format": _dominant_format_hint(serp),
        }

    def _classify(self, keyword: str, serp: dict, block: dict) -> dict | None:
        system = _CLASSIFY_SYSTEM.format(menu=_rulebook_menu(), disambig=_disambiguation_block())
        titles = [o.get("title") for o in (serp.get("organic") or [])[:10]]
        prompt = (
            f"Keyword: {keyword}\n"
            f"SERP features present: {', '.join(block.get('serp_features') or []) or 'none'}\n"
            f"Featured snippet present: {bool(serp.get('featured_snippet'))}\n"
            f"Top organic titles:\n" + "\n".join(f"  - {t}" for t in titles if t) + "\n"
            f"People-Also-Ask: {len(block.get('paa_questions') or [])} questions\n"
            f"Related searches: {len(block.get('autocomplete_queries') or [])}\n"
            f"Keyword volume: {block.get('keyword_volume')}  difficulty: {block.get('keyword_difficulty')}\n"
            f"Heuristic format hint: {block.get('dominant_content_format')}\n\n"
            f"Classify this keyword's content type."
        )
        try:
            # Content-type is the hard gate every downstream step branches on, so
            # we use model_structured (gpt-4.1-mini), not nano — a justified
            # deviation from the "nano for classification" cost line: nano
            # flip-flopped on clear-cut Tool-vs-Template SERPs, and this runs on
            # the top-5 only (5 calls/site), so the cost delta is negligible.
            return self._client.chat_json(
                prompt, system=system, model=settings.model_structured, temperature=0.0
            )
        except Exception as exc:
            logger.warning("serp_intelligence_classify_failed", keyword=keyword, error=str(exc))
            return None


# ---------------------------------------------------------------------------
# Heuristic format hint — a cheap signal for the classifier, NOT authoritative.
# ---------------------------------------------------------------------------

def _dominant_format_hint(serp: dict) -> str:
    titles = " ".join((o.get("title") or "").lower() for o in (serp.get("organic") or []))
    features = set(serp.get("serp_features") or [])

    if "how to" in titles or "step" in titles:
        return "how_to"
    if " vs " in f" {titles} " or "best " in titles or "alternatives" in titles or " top " in titles:
        return "comparison_or_category"
    if "template" in titles:
        return "template"
    if any(w in titles for w in ("generator", "maker", "calculator", "tool")):
        return "tool"
    if "case study" in titles or "success story" in titles or "results" in titles:
        return "case_study"
    if serp.get("featured_snippet") or "what is" in titles or "definition" in titles or "meaning" in titles:
        return "definitional_or_informational"
    return "guide"
