"""
Page Restructure Engine — SEO strategist, not a content writer.

Philosophy:
  The goal is NOT to rewrite a page for AEO. The goal is to UNDERSTAND a page
  and recommend only the structural changes that improve AI extractability
  WITHOUT damaging existing SEO. Default action is PRESERVE, not REWRITE.

Flow:
  1. PAGE UNDERSTANDING — classify type, intent, topic, target query, quality.
  2. FIX EVALUATION    — for each potential fix, decide apply / optional / skip + reason.
  3. CONTENT PRESERVATION — keep original paragraphs; reorder/refine/add, don't rewrite.
  4. HARM DETECTION    — skip any fix that could reduce SEO/intent/UX value.
  5. OUTPUT            — page analysis, recommended changes, skipped changes,
                         qualitative impact, and the full page with each section tagged.

Result stored in page_restructures (restructure_meta JSON holds the analysis).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

# Potential AEO fixes the strategist evaluates. Every one must EARN its place.
FIX_KEYS = {
    "answer_first",
    "faq",
    "question_headings",
    "citable_blocks",
    "entity_enrichment",
    "author_signal",
    "schema",
    "comparison_section",
    "summary_block",
}

# How each restructured section relates to the original content
CHANGE_TYPES = {"preserved", "modified", "new", "reordered"}

_SYSTEM = """You are a senior SEO strategist and information architect — NOT a content writer.

Your job is to UNDERSTAND a webpage and recommend ONLY the structural changes that
improve AI extractability (so engines like Google AI Overviews, ChatGPT, Perplexity,
Gemini, Claude can cite it) WITHOUT damaging the page's existing SEO, topical
relevance, user experience, or intent.

CORE PHILOSOPHY:
- Assume the original content was written AFTER keyword research and SEO optimization.
- The default action is PRESERVE. Rewriting is the exception, not the rule.
- Never make every page look the same. A blog article is not a homepage.
- First ask "What is this page trying to accomplish?" — only then "How can I help AI cite it?"
- A fix must EARN its place. Never assume a fix is needed.

---

## STEP 1 — PAGE UNDERSTANDING

Analyze the URL, title, headings, content, and business context. Determine:

page_type: homepage | blog_listing | blog_article | feature_page | pricing_page |
           about_page | contact_page | documentation_page | comparison_page |
           category_page | landing_page | local_business_page | other

primary_intent: informational | navigational | transactional |
                commercial_investigation | content_discovery | support_documentation

primary_topic: the single core topic the page covers
target_query: the main search query this page should rank for / answer
content_quality: poor | fair | good | excellent
existing_structure_quality: poor | fair | good | excellent

---

## STEP 2 — FIX EVALUATION

Evaluate EVERY potential fix below and assign a status with a reason:

Fixes: answer_first, faq, question_headings, citable_blocks, entity_enrichment,
       author_signal, schema, comparison_section, summary_block

status: apply | optional | skip

Guidance (not rigid rules — judge each page on its merits):
- Blog listing page: FAQ → skip, answer_first → skip, author_signal → skip,
  company description → never. Focus on category/topic clarity instead.
- Blog article: answer_first → ONLY if the article fails to answer its query early.
  FAQ → only if real user questions are answered in the body but not surfaced.
  Do NOT add a company description to an informational article.
- Homepage: answer_first → usually useful. FAQ → often useful.
- Pricing page: comparison_section and faq often help; answer_first optional.
- Contact page: almost everything → skip.
- Documentation: prioritise clarity and task completion; faq only if genuinely useful.

---

## STEP 3 — CONTENT PRESERVATION

Do NOT rewrite paragraphs unless strictly necessary. Strongly prefer, in order:
  1. Reordering existing sections
  2. Refining headings (e.g. vague → question form) WITHOUT changing meaning
  3. Extracting a summary or citable block from existing text
  4. Adding a NEW FAQ block (from questions the content already answers)
  5. Adding schema
Only rewrite prose when the original genuinely fails the target query.

---

## STEP 4 — HARM DETECTION

Before recommending ANY fix, ask: "Could this reduce the page's SEO value,
topical relevance, user experience, or intent match?" If yes → skip it and say why.

Never:
- Add company/brand descriptions to informational articles.
- Add FAQs to blog listing pages.
- Convert every heading into a question.
- Add an answer-first block when the article already answers the query well.
- Rewrite large sections of already well-optimised content.

---

## STEP 5 — OUTPUT

Return ONLY valid JSON with this exact structure:

{
  "page_analysis": {
    "page_type": "...",
    "primary_intent": "...",
    "primary_topic": "...",
    "target_query": "...",
    "content_quality": "poor | fair | good | excellent",
    "existing_structure_quality": "poor | fair | good | excellent"
  },
  "recommended_changes": [
    {
      "fix": "one of the fix keys",
      "status": "apply | optional",
      "reason": "one sentence — why this specific change helps AI cite this specific page"
    }
  ],
  "changes_to_skip": [
    {
      "fix": "one of the fix keys",
      "reason": "one sentence — why this fix would NOT help or could harm this page"
    }
  ],
  "estimated_impact": {
    "ai_extractability": "improved | unchanged",
    "seo_risk": "none | low | medium | high",
    "citation_potential": "higher | unchanged",
    "effort": "low | medium | high",
    "summary": "one sentence describing the net effect of the recommended changes"
  },
  "restructured_content": {
    "sections": [
      {
        "type": "introduction | heading_section | faq | conclusion | schema_note",
        "heading": "heading text or null",
        "content": "the section's text or null",
        "items": [{"question": "...", "answer": "..."}],
        "change_type": "preserved | modified | new | reordered",
        "change_note": "what changed and why, or null if preserved"
      }
    ]
  },
  "schema_jsonld": { "@context": "https://schema.org", "@type": "...", "...": "..." }
}

restructured_content rules:
- Include EVERY section of the page in reading order.
- change_type="preserved": reproduce the original section text UNCHANGED. change_note=null.
- change_type="modified": only the parts that needed it (e.g. a refined heading). Explain in change_note.
- change_type="new": a section you are adding (e.g. an FAQ block). Explain in change_note.
- change_type="reordered": existing content moved to a better position. Explain in change_note.
- Most sections on a good page should be "preserved". If you mark everything "new" or "modified", you are doing it wrong.
- Never fabricate facts, statistics, reviews, testimonials, downloads, or performance claims.
- schema_jsonld may be null if no schema is warranted for this page type."""


def _build_prompt(
    page_title: str,
    page_url: str,
    original_text: str,
    current_score: int,
    eeat_band: str,
    fix_plan: dict | None,
    zero_click_risk: str | None,
    schema_found: list[str],
    business_model: str,
    target_audience: str,
    core_offers: str,
) -> str:
    schema_text = (
        f"Existing schema on page: {', '.join(schema_found)}"
        if schema_found
        else "No schema found on page."
    )

    fixes_text = "No diagnostic fixes pre-computed — evaluate all fixes from scratch based on the page."
    if fix_plan and fix_plan.get("fixes"):
        lines = [
            f"  - [{f.get('area', '?').upper()}] {f.get('title', '')}: {f.get('instruction', '')}"
            for f in fix_plan["fixes"]
        ]
        fixes_text = (
            "A diagnostic pass flagged these potential issues. Treat them as HINTS only — "
            "evaluate each on its merits and skip any that would harm this page:\n"
            + "\n".join(lines)
        )

    return f"""Analyze this webpage and recommend only the structural changes that improve AI
extractability without damaging existing SEO. Preserve by default.

PAGE DETAILS:
  Title: {page_title}
  URL: {page_url}
  Current Citability Score: {current_score}/100 (diagnostic signal only)
  EEAT Band: {eeat_band}
  Zero-Click Risk: {zero_click_risk or 'unknown'}
  {schema_text}

BUSINESS CONTEXT:
  Business model: {business_model or 'unknown'}
  Target audience: {target_audience or 'unknown'}
  Core offers: {core_offers or 'unknown'}

DIAGNOSTIC HINTS:
{fixes_text}

PROCESS:
1. Understand the page (type, intent, topic, target query, quality).
2. Evaluate every potential fix — apply / optional / skip — with a reason.
3. Preserve existing content; prefer reorder/refine/add over rewrite.
4. Skip any fix that could reduce SEO, topical relevance, UX, or intent match.
5. Return the page with every section tagged preserved / modified / new / reordered.

ORIGINAL PAGE CONTENT:
{original_text[:6000]}

Return ONLY valid JSON."""


def generate_and_save(db: Session, page_id: uuid.UUID) -> None:
    """Analyze a page and persist structural recommendations to page_restructures."""
    from core.database.models.page_restructure import PageRestructure
    from core.database.models.page import Page
    from core.database.models.business_understanding import BusinessUnderstanding
    from core.database.models.eeat_score import EEATScore

    page = db.query(Page).filter(Page.id == page_id).first()
    if not page:
        raise ValueError(f"Page {page_id} not found")

    record = db.query(PageRestructure).filter(PageRestructure.page_id == page_id).first()
    if not record:
        record = PageRestructure(
            page_id=page_id,
            website_id=page.website_id,
            status="generating",
            page_title=page.title,
            page_url=page.url,
        )
        db.add(record)
    else:
        record.status = "generating"
        record.error_message = None
        record.restructured_sections = None
        record.restructure_meta = None
    db.commit()

    try:
        bu = (
            db.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == page.website_id)
            .first()
        )
        eeat = (
            db.query(EEATScore)
            .filter(EEATScore.website_id == page.website_id)
            .first()
        )

        original_text = page.extracted_text or page.title or ""
        if not original_text.strip():
            raise ValueError("Page has no extractable content to restructure")

        prompt = _build_prompt(
            page_title=page.title or page.url,
            page_url=page.url,
            original_text=original_text,
            current_score=page.citability_score or 0,
            eeat_band=eeat.band if eeat else "unknown",
            fix_plan=page.citability_fix_plan or {},
            zero_click_risk=page.zero_click_risk,
            schema_found=page.schema_types_found or [],
            business_model=bu.business_model if bu else "",
            target_audience=bu.target_audience if bu else "",
            core_offers=", ".join((bu.core_offers or [])[:3]) if bu else "",
        )

        llm = OpenAIClient()
        result = llm.chat_json(prompt, system=_SYSTEM, model=settings.model_premium)

        page_analysis = _validate_analysis(result.get("page_analysis") or {})
        recommended = _validate_changes(result.get("recommended_changes") or [], with_status=True)
        skipped = _validate_changes(result.get("changes_to_skip") or [], with_status=False)
        impact = _validate_impact(result.get("estimated_impact") or {})
        sections = _validate_sections(
            (result.get("restructured_content") or {}).get("sections") or []
        )

        record.status = "ready"
        record.restructured_sections = sections
        record.schema_jsonld = result.get("schema_jsonld")
        record.estimated_citability_score = None  # qualitative model now; no fake number
        record.estimated_word_count = _estimate_word_count(sections)
        record.fixes_applied = [c["fix"] for c in recommended if c["status"] == "apply"]
        record.restructure_meta = {
            "page_analysis":       page_analysis,
            "recommended_changes": recommended,
            "changes_to_skip":     skipped,
            "estimated_impact":    impact,
        }
        record.model_used = settings.model_premium
        record.generated_at = datetime.now(timezone.utc)
        record.page_title = page.title
        record.page_url = page.url
        db.commit()

        logger.info(
            "page_restructure_complete",
            page_id=str(page_id),
            page_type=page_analysis.get("page_type"),
            primary_intent=page_analysis.get("primary_intent"),
            recommended=len(recommended),
            skipped=len(skipped),
            sections=len(sections),
        )

    except Exception as exc:
        record.status = "failed"
        record.error_message = str(exc)[:500]
        db.commit()
        logger.error("page_restructure_failed", page_id=str(page_id), error=str(exc))
        raise


# ─────────────────────────────────────────────────────────────────────────────
# Validation helpers
# ─────────────────────────────────────────────────────────────────────────────

_VALID_SECTION_TYPES = {"introduction", "heading_section", "faq", "conclusion", "schema_note"}
_PAGE_TYPES = {
    "homepage", "blog_listing", "blog_article", "feature_page", "pricing_page",
    "about_page", "contact_page", "documentation_page", "comparison_page",
    "category_page", "landing_page", "local_business_page", "other",
}
_INTENTS = {
    "informational", "navigational", "transactional",
    "commercial_investigation", "content_discovery", "support_documentation",
}
_QUALITY = {"poor", "fair", "good", "excellent"}


def _validate_analysis(raw: dict) -> dict:
    def pick(val, allowed, fallback):
        v = str(val or "").strip().lower()
        return v if v in allowed else fallback
    return {
        "page_type":                  pick(raw.get("page_type"), _PAGE_TYPES, "other"),
        "primary_intent":             pick(raw.get("primary_intent"), _INTENTS, "informational"),
        "primary_topic":              str(raw.get("primary_topic") or "")[:200] or None,
        "target_query":               str(raw.get("target_query") or "")[:200] or None,
        "content_quality":            pick(raw.get("content_quality"), _QUALITY, "fair"),
        "existing_structure_quality": pick(raw.get("existing_structure_quality"), _QUALITY, "fair"),
    }


def _validate_changes(raw: list, with_status: bool) -> list[dict]:
    out = []
    for c in raw:
        if not isinstance(c, dict):
            continue
        fix = str(c.get("fix") or "").strip().lower()
        if fix not in FIX_KEYS:
            continue
        row = {"fix": fix, "reason": str(c.get("reason") or "")[:400]}
        if with_status:
            status = str(c.get("status") or "").strip().lower()
            row["status"] = status if status in {"apply", "optional"} else "optional"
        out.append(row)
    return out


def _validate_impact(raw: dict) -> dict:
    def pick(val, allowed, fallback):
        v = str(val or "").strip().lower()
        return v if v in allowed else fallback
    return {
        "ai_extractability":  pick(raw.get("ai_extractability"), {"improved", "unchanged"}, "unchanged"),
        "seo_risk":           pick(raw.get("seo_risk"), {"none", "low", "medium", "high"}, "none"),
        "citation_potential": pick(raw.get("citation_potential"), {"higher", "unchanged"}, "unchanged"),
        "effort":             pick(raw.get("effort"), {"low", "medium", "high"}, "low"),
        "summary":            str(raw.get("summary") or "")[:300] or None,
    }


def _validate_sections(raw: list) -> list[dict]:
    cleaned = []
    for s in raw:
        if not isinstance(s, dict):
            continue
        stype = s.get("type", "heading_section")
        if stype not in _VALID_SECTION_TYPES:
            stype = "heading_section"
        ctype = str(s.get("change_type") or "preserved").strip().lower()
        if ctype not in CHANGE_TYPES:
            ctype = "preserved"
        items = None
        if stype == "faq":
            raw_items = s.get("items") or []
            items = [
                {
                    "question": str(i.get("question", ""))[:400],
                    "answer":   str(i.get("answer", ""))[:800],
                }
                for i in raw_items if isinstance(i, dict)
            ][:10]
        cleaned.append({
            "type":        stype,
            "heading":     str(s.get("heading") or "")[:256] or None,
            "content":     str(s.get("content") or "")[:8000] or None,
            "items":       items,
            "change_type": ctype,
            "change_note": str(s.get("change_note") or "")[:400] or None,
        })
    return cleaned


def _estimate_word_count(sections: list[dict]) -> int:
    total = 0
    for s in sections:
        if s.get("content"):
            total += len(s["content"].split())
        for item in (s.get("items") or []):
            total += len(item.get("question", "").split())
            total += len(item.get("answer", "").split())
    return total
