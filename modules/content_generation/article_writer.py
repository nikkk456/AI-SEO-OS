"""
Article Writer — Phase 3, Calls 2 & 3 of the business-asset article pipeline.

Call 2 (draft): writes the full article PROSE from the approved outline + the
research_context, following the content-type rulebook's writing principles. Prose
only — no metadata, no scores competing with writing quality.

Call 3 (metadata): a separate, cheaper call turns the finished article into the
SEO fields (title_tag, meta_description, slug). Nothing else — schema is built
programmatically, citability is computed deterministically (Phase 4).
"""

from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient
from modules.content_generation.content_type_rulebook import ContentTypeRule

logger = get_logger(__name__)

_DRAFT_SYSTEM = """You are an elite AEO/SEO writer. Your articles are engineered to be cited
by AI engines (Google AI Overviews, ChatGPT, Perplexity), to rank, AND to convert the
reader into a product user. You write from the EVIDENCE provided — never invent facts.

VOICE: write in the BRAND TONE provided, aimed squarely at the AUDIENCE PERSONA — dynamic,
specific, and human, like a practitioner who actually runs this workflow, not a content
mill. Match the persona's pain points and language. Concrete beats generic; vary sentence
rhythm; no robotic uniformity.

NON-NEGOTIABLE WRITING PRINCIPLES:
1. ANSWER-FIRST + PRODUCT IN THE OPENING: the first sentence directly answers the core
   query. Then, within the SAME opening paragraph (1-2 sentences), name the product and
   how it solves this exact problem. This is mandatory: a purely informational opening
   makes the page fully AI-answerable (zero-click) — the product must give the reader a
   reason this page exists and a reason to click. Keep it natural, not an ad.
   No "in this article we will explore", no "have you ever", no throat-clearing.
2. Follow the approved OUTLINE exactly — same sections, same order, same headings.
3. Every H2 is a real user question.
4. Use at least one list, table, or numbered-steps section (per the outline).
4b. LENGTH IS A HARD CEILING: do NOT exceed the word-count maximum for this content
    type. Be tight and high-density — cut hedging, repetition, and obvious statements.
    Fewer, sharper sections beat padding.

5. EVIDENCE DISCIPLINE — this is absolute:
   - You may ONLY state a statistic, study finding, or "research shows" claim if it
     appears in SOURCED STATISTICS, and you MUST include its exact source_url inline.
   - NEVER write vague academic-sounding claims like "research on cricket found..."
     or "a study from 1987-2023 showed..." without the actual source_url from the
     evidence. A claim with no URL in the evidence does NOT go in the article.
   - If SOURCED STATISTICS is empty or thin, write from practical expertise instead —
     do not manufacture research references to sound authoritative.

6. BUSINESS INTEGRATION — this is a CONVERSION page, not an encyclopedia entry. The
   product (the brand in BUSINESS CONTEXT) is the hero, woven throughout:
   - The brand_angle is the spine. Position the product as the clear, recommended way
     to solve the exact problem — confidently, not neutrally.
   - REAL FEATURES ONLY: you may ONLY reference features in PRODUCT FACTS > real_features.
     NEVER invent a capability the product does not have. Name the product's actual
     features; do not make up generic ones.
   - USP IS MANDATORY: state the product's USP (PRODUCT FACTS > usp) explicitly, at least
     TWICE (early and late). The USP is the product's REAL value proposition for this
     keyword — lead with it. This is the #1 conversion lever; an article that omits it
     has failed.
   - FREE CLAIMS ARE CONDITIONAL — this is absolute: describe the product (or any
     feature) as "free", "free forever", "no cost", or "no payment" ONLY when
     PRODUCT FACTS indicates this offer is free (offer_is_free = true, supported by the
     FREE-OFFER EVIDENCE). Many businesses are mixed-model: paid core offers plus a few
     free tools. NEVER generalize a free mention to a paid offer. If offer_is_free is
     false or unclear, do NOT mention price at all — sell on the real value proposition.
   - In at least one section, DRAMATIZE the workflow_example: show the product actually
     executing the step-by-step workflow, naming real features. REQUIRED.
   - When you list alternatives, the product is the lead recommendation. NEVER name or
     promote a competitor/other brand (PRODUCT FACTS > competitor_names) — refer to them
     only generically ("other apps", "generic spreadsheets").

7. MULTIPLE CTAs — do not save the link for the end:
   - Place a natural CTA to the cta_url in the OPENING section (within the top ~20% of
     the article), again somewhere in the MIDDLE, and in the conclusion. 2-4 total.
   - Each CTA ties to a conversion goal and leans on the product's value proposition
     (mention "free" only when offer_is_free is true). Vary the wording; never spammy.

8. FAQ ANSWERS CONVERT TOO: answer the question helpfully in 1-2 sentences, then add one
   sentence on how [Product] handles it (naming a real feature + its value proposition;
   mention "free" only when offer_is_free is true). Every FAQ is a mini conversion
   touchpoint. Do NOT mention competitor brands.
9. No filler. Every sentence earns its place. Cut hedging and obvious statements.
10. ENTITY FILTER: only include entities from REQUIRED ENTITIES that genuinely serve
    the brand_angle and the reader's use case. Do NOT name-drop governing bodies,
    stadiums, sponsors, or celebrities just because they appeared in the SERP.

Return STRICT JSON:
{
  "h1": "...",
  "introduction": "answer-first opening paragraph",
  "sections": [{"heading": "H2 question", "content": "full prose; use markdown lists/tables where the outline says so"}],
  "faq": [{"question": "...", "answer": "1-3 sentence direct answer"}],
  "conclusion": "summary + the CTA",
  "author_note": "one-sentence author bio if author signal needed, else empty string"
}"""

_META_SYSTEM = """You write SEO metadata for a finished article. Return STRICT JSON:
{"title_tag": "MUST be 60 characters or fewer (aim 50-58), includes the target keyword",
 "meta_description": "150-160 chars, keyword + compelling reason to click",
 "slug": "short-url-friendly-slug"}
The title_tag HARD LIMIT is 60 characters including spaces — never exceed it. Count
characters. If your title is too long, shorten it. Nothing else."""


class ArticleWriter:
    def __init__(self, client: OpenAIClient | None = None) -> None:
        self._client = client or OpenAIClient()

    def write(self, outline: dict, research: dict, rule: ContentTypeRule) -> dict:
        prompt = _build_draft_prompt(outline, research, rule)
        article = self._client.chat_json(
            prompt, system=_DRAFT_SYSTEM, model=settings.model_article_draft,
            temperature=0.4, max_tokens=5000,
        )
        logger.info("article_drafted", sections=len(article.get("sections") or []), faqs=len(article.get("faq") or []))
        return article

    def metadata(self, article: dict, research: dict, rule: ContentTypeRule) -> dict:
        body = _article_plaintext(article)[:4000]
        prompt = (
            f"Target keyword: {research.get('keyword')}\n"
            f"H1: {article.get('h1')}\n\n"
            f"Article (truncated):\n{body}\n\nWrite the SEO metadata. "
            f"Remember: title_tag must be <= 60 characters."
        )
        try:
            meta = self._client.chat_json(prompt, system=_META_SYSTEM, model=settings.model_structured)
        except Exception as exc:
            logger.warning("article_metadata_failed", error=str(exc))
            return {}
        # Deterministic guarantee: the title NEVER exceeds 60 chars (the LLM still
        # overshoots ~10% of the time). One stricter retry, then a clean word-boundary trim.
        meta["title_tag"] = self._enforce_title_len(meta.get("title_tag") or "", research.get("keyword") or "")
        return meta

    def _enforce_title_len(self, title: str, keyword: str, limit: int = 60) -> str:
        title = (title or "").strip()
        if len(title) <= limit:
            return title
        # Retry once, naming the exact overflow.
        try:
            retry = self._client.chat_json(
                f"Rewrite this title tag to be {limit} characters or FEWER while keeping the "
                f"keyword '{keyword}'. Current title ({len(title)} chars): {title}\n"
                f'Return JSON: {{"title_tag": "..."}}',
                system=_META_SYSTEM, model=settings.model_structured,
            )
            cand = (retry.get("title_tag") or "").strip()
            if cand and len(cand) <= limit:
                return cand
        except Exception as exc:
            logger.warning("title_retry_failed", error=str(exc))
        # Last resort: trim to the last whole word that fits, drop trailing punctuation.
        trimmed = title[:limit].rsplit(" ", 1)[0].rstrip(" :,-–—|")
        return trimmed or title[:limit]


# ---------------------------------------------------------------------------
def _voice_block(research: dict, persona: dict) -> str:
    """Brand tone + the primary audience persona — the writer's voice + reader target."""
    import json
    tone = research.get("brand_tone") or ""
    audience = research.get("target_audience") or ""
    lines = ["--- VOICE & AUDIENCE (write in this tone, for this reader) ---"]
    if tone:
        lines.append(f"BRAND TONE: {tone}")
    if audience:
        lines.append(f"AUDIENCE: {audience}")
    if persona:
        lines.append(f"PRIMARY PERSONA: {persona.get('persona_name') or ''} — {persona.get('segment_name') or ''}")
        if persona.get("real_pain_points"):
            lines.append(f"Their real pain points (speak to these): {json.dumps(persona['real_pain_points'])}")
        if persona.get("emotional_triggers"):
            lines.append(f"Emotional triggers: {json.dumps(persona['emotional_triggers'])}")
        if persona.get("trust_signals"):
            lines.append(f"Trust signals to reinforce: {json.dumps(persona['trust_signals'])}")
    return ("\n".join(lines) + "\n") if len(lines) > 1 else ""


def _build_draft_prompt(outline: dict, research: dict, rule: ContentTypeRule) -> str:
    import json
    bc = research.get("business_context") or {}
    brand = bc.get("brand") or "the product"
    refresh_note = "\n[REFRESH MODE] This updates an existing article — improve and modernise it.\n" if research.get("refresh_mode") else ""

    # Type-specific directive. Category (7) MUST keep CricFight as the recommended
    # option — a compact options table where the product LEADS for its use case, not
    # a neutral 5-way competitor tradeoff that buries it. Honest about alternatives,
    # but clearly positioned ("best fit for cricket-first teams"), no encyclopedia dump.
    type_note = ""
    if rule.id == "7":
        type_note = (
            f"\nCATEGORY-PAGE RULE: this is {brand}'s category. The options table must be "
            f"COMPACT (3-4 options max) and {brand} is the clearly-positioned recommended "
            f"fit for its use case — list it FIRST and make its 'best for' explicit. Be "
            f"honest about alternatives, but do NOT write a neutral tradeoff table that "
            f"treats {brand} as just one of many. No governing-body/sponsor/encyclopedia rows.\n"
        )

    persona = research.get("audience_persona") or {}
    tone_block = _voice_block(research, persona)

    return f"""Write the full article, following the approved outline EXACTLY.
{refresh_note}{type_note}
{tone_block}
CONTENT TYPE: {rule.id} ({rule.name})
Word-count: AIM for {rule.word_count_min}-{max(rule.word_count_min, rule.word_count_max - 150)}
words to leave headroom. HARD MAXIMUM {rule.word_count_max} — never exceed it. Write tight;
cut filler, hedging, and repetition to stay under. Density over length.
CTA style: {rule.cta_style}
Answer-first form: {rule.answer_first_form}
OPENING REQUIREMENT: the introduction answers the query in sentence one, then names
{brand} and how it solves this exact problem (1-2 sentences, natural, in the brand tone).

APPROVED OUTLINE (follow exactly):
{json.dumps(outline, indent=2)}

SOURCED STATISTICS (attribute every number you use to its source_url; do not use numbers not here):
{json.dumps(research.get('sourced_statistics') or [], indent=2)}

REQUIRED ENTITIES (cover all to depth):
{json.dumps(research.get('required_entities') or [], indent=2)}

PAA + FAQ QUESTIONS (answer ALL in the FAQ section):
{json.dumps(((research.get('paa_questions') or []) + (research.get('faq_candidates') or []))[:12], indent=2)}

PRODUCT FACTS — the ground truth (audited site). ONLY reference these real features;
never invent capabilities; never name the competitors:
  REAL FEATURES (use these exact capabilities): {json.dumps(research.get('product_features') or [])}
  USP (state it explicitly, at least twice — the keyword-relevant value proposition): {research.get('product_usp') or '(none)'}
  REAL VALUE PROPOSITIONS (lead with the ONE most relevant to this keyword): {json.dumps(research.get('product_value_propositions') or [])}
  COMPETITIVE POSITIONING (the honest brand differentiation): {research.get('competitive_positioning') or '(none)'}
  offer_is_free: {research.get('offer_is_free')}  — say "free"/"no cost" ONLY if this is true
  FREE-OFFER EVIDENCE (the only basis for any free claim; if it does not cover THIS offer, never say free): {json.dumps(research.get('free_offer_signals') or [])}
  Conversion goals (what a CTA should drive): {json.dumps(research.get('conversion_goals') or [])}
  Competitors — NEVER name or promote these: {json.dumps(research.get('competitor_names') or [])}

BUSINESS CONTEXT — integrate the product as the RECOMMENDED solution (not a list item):
  Brand:        {bc.get('brand') or '(none)'}
  Product:      {bc.get('product') or '(none)'}
  Brand angle (the spine — weave this through the article): {bc.get('brand_angle') or '(none)'}
  Workflow to DRAMATIZE in a section (show the product doing these exact steps):
    {bc.get('workflow_example') or '(none)'}
  CTA url (use this EXACT url 2-4 times — opening, middle, conclusion): {bc.get('cta_url') or '(none)'}

CTA PLACEMENT: put a natural CTA to the cta_url in the OPENING section (top ~20%), once
in the MIDDLE, and in the conclusion. Lean on the product's value proposition (mention
"free" only if offer_is_free is true). FAQ answers should each note how {brand} handles
the question (real feature + value proposition), never a competitor.

Write the article now as JSON."""


def _article_plaintext(article: dict) -> str:
    parts = [article.get("h1", ""), article.get("introduction", "")]
    for s in article.get("sections") or []:
        parts.append(s.get("heading", ""))
        parts.append(s.get("content", ""))
    for f in article.get("faq") or []:
        parts.append(f.get("question", ""))
        parts.append(f.get("answer", ""))
    parts.append(article.get("conclusion", ""))
    return "\n".join(p for p in parts if p)


def article_word_count(article: dict) -> int:
    return len(_article_plaintext(article).split())
