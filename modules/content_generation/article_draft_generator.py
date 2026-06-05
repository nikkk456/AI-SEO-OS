"""
Article Draft Generator.

Takes a ContentPlan item (a single content brief) and generates a complete,
publish-ready article.

MODEL: settings.model_article_draft (gpt-5.4-mini — proven to produce 1,400+
words of structured, coherent, AEO-optimised content in one pass at low cost).

OUTPUT STRUCTURE (JSON):
  meta:
    title_tag            — 50-60 char SEO title (includes target keyword)
    meta_description     — 150-160 char meta (includes keyword + CTA)
    slug                 — URL-ready slug
    estimated_word_count — target word count
    estimated_citability_score — predicted citability score after publishing
  article:
    h1                   — Engaging H1 (different from title tag)
    introduction         — Answer-first opening paragraph (≥ 60 words)
    sections             — List of {heading (H2), content (2-4 paragraphs)}
    faq                  — List of {question, answer} — all from brief + extras
    conclusion           — Final paragraph with clear CTA
    author_note          — If author signal needed: suggested bio line
  schema_jsonld          — Ready-to-paste JSON-LD for the page
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

# ─────────────────────────────────────────────────────────────────────────────
# System prompt — defines the writer persona and non-negotiable AEO rules
# ─────────────────────────────────────────────────────────────────────────────

_SYSTEM = """You are an elite AEO/SEO content writer. Your articles are specifically \
engineered to be cited by Google AI Overviews, ChatGPT, Perplexity, and Gemini \
while also ranking in traditional organic search and driving real clicks.

WRITING PRINCIPLES — non-negotiable:
1. ANSWER-FIRST: The opening paragraph must answer the core query directly in \
the first 2 sentences. No preamble, no "in this article we will explore".
2. CITATION-READY: Every factual claim is in its own clear sentence. \
AI engines extract sentences, not paragraphs — write accordingly.
3. QUESTION HEADINGS: All H2s must be phrased as questions real users type \
("How does X work?", "What is the best Y for Z?"). Never use vague headers like "Overview".
4. STRUCTURE FOR SKIMMING: Use bullet points, numbered steps, or comparison \
tables in at least one section. Dense prose alone does not rank.
5. BRAND VOICE: Write as if you are the company — first person plural ("we", "our \
platform"), not a third-party reviewer.
6. NO FILLER: Every sentence must earn its place. No padding, no "in conclusion \
we have learned that".
7. E-E-A-T SIGNALS: Where author_signal_needed is true, include a 1-sentence \
author expertise note at the end (e.g. "Written by [Author], 8 years in cricket analytics").

OUTPUT: Return ONLY valid JSON matching the schema provided. No markdown fences. \
No explanation outside the JSON."""


# ─────────────────────────────────────────────────────────────────────────────
# User prompt builder — injects the full brief into the generation request
# ─────────────────────────────────────────────────────────────────────────────

def _build_prompt(brief: dict, business_context: str) -> str:
    faqs_str = ""
    for faq in (brief.get("faq_questions_to_include") or []):
        q = faq.get("question", "")
        a = faq.get("answer", "")
        faqs_str += f'  - Q: {q}\n    A: {a}\n'

    related_kws = ", ".join(brief.get("related_keywords") or [])
    schema_types = ", ".join(brief.get("schema_to_implement") or ["Article"])

    # New-architecture fields — only present when the brief came from the
    # validated-gap pipeline (Component 7). Empty strings when absent so the
    # prompt stays readable.
    entity_cluster = brief.get("entity_cluster") or []
    entity_cluster_str = ", ".join(entity_cluster) if entity_cluster else ""
    coverage_instruction = brief.get("entity_cluster_coverage_instruction") or ""
    aeo_cls = brief.get("aeo_classification") or {}
    aeo_type = aeo_cls.get("type") or ""      # "citation" | "click_protection"
    aeo_reason = aeo_cls.get("reason") or ""
    conversion_logic = brief.get("conversion_logic") or ""

    # AEO writing instructions derived from the classification
    aeo_instructions = ""
    if aeo_type == "citation":
        aeo_instructions = (
            "AEO STRATEGY — CITATION: Write in answer-first format throughout. "
            "Every section should open with a direct, self-contained answer that an "
            "AI engine can extract and cite. Include a FAQPage schema-ready FAQ section. "
            f"Reason: {aeo_reason}"
        )
    elif aeo_type == "click_protection":
        aeo_instructions = (
            "AEO STRATEGY — CLICK PROTECTION: This topic has low zero-click risk because "
            "it requires specific context (comparison, opinion, local detail) that AI can't "
            "fully answer. Write to earn the click: include a unique angle, specific examples, "
            "or a first-person/case-study element that makes the full article indispensable. "
            f"Reason: {aeo_reason}"
        )

    # Build optional sections as plain strings BEFORE the main f-string to avoid
    # nested f-string / special-character parser issues.
    entity_section = ""
    if entity_cluster_str:
        entity_section = (
            "--- ENTITY CLUSTER: REQUIRED COVERAGE ---\n"
            "This article must establish topical authority across the FULL entity\n"
            "cluster, not just the primary keyword. Cover ALL of the following\n"
            "entities with enough depth that a reader (or AI) can extract a useful\n"
            "answer about each one:\n"
            f"  Entities: {entity_cluster_str}\n"
            f"  Instruction: {coverage_instruction}\n"
        )
    aeo_section = ""
    if aeo_instructions:
        aeo_section = f"--- AEO WRITING STRATEGY ---\n{aeo_instructions}\n"

    conversion_line = f"Conversion Logic:     {conversion_logic}" if conversion_logic else ""

    return f"""Generate a complete, publish-ready article using the brief below.

--- CONTENT BRIEF ---
Title:                {brief.get("content_title", "")}
Target Keyword:       {brief.get("target_keyword", "")}
Related Keywords:     {related_kws or "none specified"}
Content Format:       {brief.get("aeo_content_format", "guide")}
Funnel Stage:         {brief.get("target_funnel_stage", "TOFU")}
Search Intent:        {brief.get("target_intent", "informational")}
Zero-Click Risk:      {brief.get("zero_click_risk", "medium")}
Schema to Implement:  {schema_types}
Citability Target:    {brief.get("estimated_citability_score_target", 70)}/100
Author Signal Needed: {brief.get("author_signal_needed", False)}
Author Signal Reason: {brief.get("author_signal_reason") or "n/a"}
{conversion_line}

{entity_section}
{aeo_section}
--- REQUIRED OPENING PARAGRAPH (use this as the introduction, keep answer-first format) ---
{brief.get("answer_first_opening_suggestion") or "Write an answer-first opening that directly answers what the target keyword is asking."}

--- REQUIRED FAQ QUESTIONS (include ALL of these, then add 1-2 more) ---
{faqs_str or "  Generate 3-4 relevant FAQ questions and answers yourself."}

--- BUSINESS CONTEXT ---
{business_context}

--- OUTPUT JSON SCHEMA ---
Return this exact structure — no extra keys, no markdown fences:
{{
  "meta": {{
    "title_tag": "50-60 char SEO title (must include target keyword)",
    "meta_description": "150-160 char meta description (keyword + compelling CTA)",
    "slug": "url-friendly-slug-from-keyword",
    "estimated_word_count": 1400,
    "estimated_citability_score": 75
  }},
  "article": {{
    "h1": "Engaging H1 headline (different from title tag, can be longer)",
    "introduction": "The answer-first opening paragraph — minimum 60 words",
    "sections": [
      {{
        "heading": "H2 heading phrased as a question",
        "content": "2-4 paragraphs. At least ONE section must contain a bullet list, numbered steps, or comparison table."
      }}
    ],
    "faq": [
      {{"question": "...", "answer": "1-3 sentence direct answer"}}
    ],
    "conclusion": "Final paragraph — summarise the key takeaway and include a specific CTA (e.g. 'Try X free', 'Download the app', 'Get started')",
    "author_note": "If author_signal_needed is true: one sentence author bio. Otherwise: empty string."
  }},
}}

WORD COUNT TARGET: 1,300–1,600 words across introduction + sections + conclusion.
Write all sections in full — do not truncate or summarise.
Do NOT include a schema_jsonld key — that is generated separately."""


# ─────────────────────────────────────────────────────────────────────────────
# Generator class
# ─────────────────────────────────────────────────────────────────────────────

class ArticleDraftGenerator:

    def __init__(self) -> None:
        self.llm = OpenAIClient()
        # Dedicated model for article drafts (settings.model_article_draft —
        # gpt-5.4-mini). Cheaper than premium; proven on 1,400-word drafts.
        self._model = settings.model_article_draft

    def generate(self, brief: dict, business_context: str) -> dict:
        """
        Generate a complete article draft from a content plan brief.

        Returns dict with keys: meta, article, schema_jsonld.
        schema_jsonld is built programmatically from article data — never empty.
        """
        prompt = _build_prompt(brief, business_context)

        logger.info(
            "Generating article draft",
            model=self._model,
            keyword=brief.get("target_keyword"),
            format=brief.get("aeo_content_format"),
        )

        raw = self.llm.chat(
            prompt=prompt,
            system=_SYSTEM,
            temperature=0.4,
            json_mode=True,
            model=self._model,
            max_tokens=4500,
        )

        result = json.loads(raw)

        # Build JSON-LD programmatically — never rely on LLM for schema accuracy
        result["schema_jsonld"] = _build_schema_jsonld(result, brief)

        logger.info(
            "Article draft generated",
            model=self._model,
            keyword=brief.get("target_keyword"),
            word_count=result.get("meta", {}).get("estimated_word_count"),
            citability=result.get("meta", {}).get("estimated_citability_score"),
        )

        return result


def _build_schema_jsonld(result: dict, brief: dict) -> dict:
    """
    Build a correct, complete JSON-LD schema from article data.
    Done programmatically so it is never empty or hallucinated.
    """
    article = result.get("article", {})
    meta = result.get("meta", {})
    schema_types = brief.get("schema_to_implement") or ["Article"]
    primary_type = schema_types[0] if schema_types else "Article"

    base_schema: dict = {
        "@context": "https://schema.org",
        "@type": primary_type,
        "headline": meta.get("title_tag") or article.get("h1", ""),
        "description": meta.get("meta_description", ""),
        "mainEntityOfPage": {
            "@type": "WebPage",
            "@id": f"/{meta.get('slug', '')}",
        },
    }

    if primary_type == "HowTo":
        steps = []
        for s in article.get("sections", []):
            steps.append({"@type": "HowToStep", "name": s.get("heading", ""), "text": s.get("content", "")[:200]})
        if steps:
            base_schema["step"] = steps

    faqs = article.get("faq", [])
    if faqs and "FAQPage" in schema_types:
        faq_entities = [
            {
                "@type": "Question",
                "name": f.get("question", ""),
                "acceptedAnswer": {"@type": "Answer", "text": f.get("answer", "")},
            }
            for f in faqs
        ]
        if primary_type == "FAQPage":
            base_schema["mainEntity"] = faq_entities
        else:
            # Combine Article + FAQPage in @graph
            return {
                "@context": "https://schema.org",
                "@graph": [
                    base_schema,
                    {"@type": "FAQPage", "mainEntity": faq_entities},
                ],
            }

    return base_schema


# ─────────────────────────────────────────────────────────────────────────────
# Orchestrator — loads brief + business context from DB, runs generator,
# persists result. Called by the Celery task.
# ─────────────────────────────────────────────────────────────────────────────

def generate_and_save(db: Session, draft_id: uuid.UUID) -> None:
    """
    Load the ArticleDraft record, run the generator, persist the result.
    Sets status to 'ready' on success or 'failed' on error.

    When the draft originated from a validated-gap topic (plan.source_topic_id
    is set), the full topic.content_brief is merged in so the new-architecture
    fields — entity cluster, AEO classification, conversion logic — all reach
    the LLM prompt. Old-plan drafts (source_topic_id=None) work exactly as
    before with just the ContentPlan columns.
    """
    from core.database.models.article_draft import ArticleDraft
    from core.database.models.content_plan import ContentPlan
    from core.database.models.business_understanding import BusinessUnderstanding
    from core.database.models.topic import Topic

    draft = db.get(ArticleDraft, draft_id)
    if not draft:
        logger.warning("Draft not found", draft_id=str(draft_id))
        return

    plan = db.get(ContentPlan, draft.content_plan_id)
    if not plan:
        draft.status = "failed"
        draft.error_message = "Content plan item not found"
        db.commit()
        return

    try:
        bu = db.query(BusinessUnderstanding).filter_by(website_id=draft.website_id).first()
        business_context = _build_business_context(bu)

        brief = {
            "content_title":                  plan.content_title,
            "target_keyword":                 plan.target_keyword or plan.content_title,
            "related_keywords":               plan.related_keywords or [],
            "aeo_content_format":             plan.aeo_content_format or "guide",
            "target_funnel_stage":            plan.target_funnel_stage,
            "target_intent":                  plan.target_intent,
            "zero_click_risk":                plan.zero_click_risk or "medium",
            "schema_to_implement":            plan.schema_to_implement or ["Article"],
            "estimated_citability_score_target": plan.estimated_citability_score_target or 70,
            "answer_first_opening_suggestion":plan.answer_first_opening_suggestion,
            "faq_questions_to_include":       plan.faq_questions_to_include or [],
            "author_signal_needed":           plan.author_signal_needed or False,
            "author_signal_reason":           plan.author_signal_reason,
        }

        if plan.source_topic_id:
            topic = db.get(Topic, plan.source_topic_id)
            if topic and topic.content_brief:
                tb = topic.content_brief
                brief["entity_cluster"] = tb.get("entity_cluster") or []
                brief["entity_cluster_coverage_instruction"] = tb.get("entity_cluster_coverage_instruction") or ""
                brief["aeo_classification"] = tb.get("aeo_classification") or {}
                brief["conversion_logic"] = tb.get("conversion_logic") or ""
                if tb.get("primary_keyword"):
                    brief["target_keyword"] = tb["primary_keyword"]
                if tb.get("content_format"):
                    brief["aeo_content_format"] = tb["content_format"]
                schema = tb.get("schema_to_implement")
                if schema:
                    brief["schema_to_implement"] = [schema] if isinstance(schema, str) else schema
                logger.info(
                    "Using validated-gap brief for generation",
                    draft_id=str(draft_id),
                    topic=topic.canonical_name,
                    aeo_type=(tb.get("aeo_classification") or {}).get("type"),
                    entities=len(brief["entity_cluster"]),
                )

        generator = ArticleDraftGenerator()
        result = generator.generate(brief, business_context)

        meta = result.get("meta", {})
        draft.title_tag = meta.get("title_tag")
        draft.meta_description = meta.get("meta_description")
        draft.slug = meta.get("slug")
        draft.estimated_word_count = meta.get("estimated_word_count")
        draft.estimated_citability_score = meta.get("estimated_citability_score")
        draft.article_content = result.get("article", {})
        draft.schema_jsonld = result.get("schema_jsonld", {})
        draft.model_used = settings.model_article_draft  # the model actually used
        draft.generated_at = datetime.now(timezone.utc)
        draft.status = "ready"

    except Exception as exc:
        logger.error("Draft generation failed", draft_id=str(draft_id), error=str(exc))
        draft.status = "failed"
        draft.error_message = str(exc)

    db.commit()


def _build_business_context(bu) -> str:
    if not bu:
        return "No business context available."
    parts = []
    if bu.business_model:
        parts.append(f"Business model: {bu.business_model}")
    if bu.target_audience:
        parts.append(f"Target audience: {bu.target_audience}")
    if bu.brand_tone:
        parts.append(f"Brand tone: {bu.brand_tone}")
    if bu.core_offers:
        parts.append(f"Core offers: {', '.join(bu.core_offers[:3])}")
    if bu.pain_points:
        parts.append(f"Customer pain points: {', '.join(bu.pain_points[:3])}")
    return "\n".join(parts) if parts else "No business context available."
