"""
Article Draft Generator — orchestrator for the multi-stage, business-asset
article pipeline (Phases 2-3).

generate_and_save() loads the draft, runs the Phase-1 pre-generation gates, then:
  Phase 2  — ResearchAssembler builds the research_context (live stats + the
             Phase-0 brief) the LLM writes from.
  Phase 3  — three focused LLM calls, each with one job:
               Call 1  OutlineGenerator  -> outline (audited + regenerated)
               Call 2  ArticleWriter.write -> full prose
               Call 3  ArticleWriter.metadata -> title/meta/slug
             Schema JSON-LD is built programmatically (never by the LLM).

The single-shot generator (one prompt -> meta+article + an LLM self-assessed
citability score) is GONE — replaced by the audited multi-stage flow. Citability
is no longer self-assessed; it is computed deterministically in Phase 4.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from core.config import settings
from core.logging import get_logger
from modules.content_generation.article_writer import ArticleWriter, article_word_count
from modules.content_generation.content_type_rulebook import ContentTypeRule, get_rule, is_valid_type
from modules.content_generation.outline_generator import OutlineGenerator

logger = get_logger(__name__)

# Legacy drafts (no Phase-0 content_type) fall back to a comprehensive guide —
# the safest general format. Never "blog" by name; 1B is the deep-guide rulebook.
_LEGACY_FALLBACK_TYPE = "1B"


class ArticleDraftGenerator:
    """Orchestrates the three generation calls + programmatic schema."""

    def __init__(self) -> None:
        self._outliner = OutlineGenerator()
        self._writer = ArticleWriter()

    def generate(self, research: dict, rule: ContentTypeRule) -> dict:
        from modules.content_generation.link_sanitizer import sanitize_article

        # Call 1 — outline (audited; regenerated if it fails structural checks)
        outline, outline_audit = self._outliner.generate_and_audit(research, rule)
        # Call 2 — full prose from the approved outline
        article = self._writer.write(outline, research, rule)
        article = _enforce_planned_h1(article, research)
        article, link_report = sanitize_article(article, research)

        # One targeted revision pass when the deterministic quality scan fails —
        # same pattern as the outline retry: name the failures, fix once. The
        # revision can regress on OTHER checks (observed: it dropped the internal
        # links while fixing brand density), so keep whichever draft scores better.
        issues = _quality_issues(article, research, rule)
        if issues:
            logger.info("article_quality_revision", issues=issues)
            revised = self._writer.write(outline, research, rule, fix_notes=issues)
            revised = _enforce_planned_h1(revised, research)
            revised, rev_link_report = sanitize_article(revised, research)
            revised_issues = _quality_issues(revised, research, rule)
            if len(revised_issues) <= len(issues):
                article, link_report = revised, rev_link_report
            else:
                logger.info(
                    "article_revision_discarded",
                    original_issues=len(issues), revised_issues=len(revised_issues),
                )

        # Call 3 — SEO metadata only
        meta = self._writer.metadata(article, research, rule)

        result = {
            "meta": meta,
            "article": article,
            "outline": outline,
            "outline_audit": outline_audit,
        }
        result["schema_jsonld"] = _build_schema_jsonld(result, {"schema_to_implement": rule.schema_types})
        logger.info(
            "article_generated",
            keyword=research.get("keyword"),
            content_type=rule.id,
            outline_passed=outline_audit.get("passed"),
            word_count=article_word_count(article),
        )
        return result


def _enforce_planned_h1(article: dict, research: dict) -> dict:
    """Deterministic guarantee for named head-to-head pieces: the H1 keeps the
    strategy's planned comparison promise. If the writer's H1 dropped any named
    rival, the planned title replaces it outright."""
    directive = research.get("strategy_directive") or {}
    planned = (directive.get("planned_title") or "").strip()
    rivals = research.get("named_competitors") or []
    if not planned or not rivals:
        return article
    h1 = (article.get("h1") or "").lower()
    if any(r.lower() not in h1 for r in rivals):
        logger.info("h1_replaced_with_planned_title", old=article.get("h1"), new=planned)
        article["h1"] = planned
    return article


def _quality_issues(article: dict, research: dict, rule: ContentTypeRule) -> list[str]:
    """Deterministic quality scan (the post_audit quality block, run early) —
    returns human-readable fix notes for the one-shot revision pass."""
    from modules.content_generation.post_audit import _Ctx, _quality

    q = _quality(_Ctx(article, research, rule, {}))
    checks, m = q["checks"], q["metrics"]
    notes: list[str] = []
    if not checks["no_duplicate_faq_questions"]:
        notes.append(f"The FAQ contains {m['duplicate_faq_questions']} duplicate question(s) — every FAQ question must be unique.")
    if not checks["no_verbatim_repetition"]:
        notes.append(f"A sentence is repeated verbatim {m['max_sentence_repetition']} times — rewrite repeats in different natural wording (especially the USP).")
    if not checks["brand_density_within_limit"]:
        notes.append(f"The brand is mentioned {m['brand_mentions']} times (budget {m['brand_mention_budget']}) — reduce mentions; use 'it'/'the app' between them.")
    if not checks["faq_not_all_pivoting_to_product"]:
        notes.append(f"{m['faq_product_pivots']} of {len(article.get('faq') or [])} FAQ answers pivot to the product — at most half may; answer the rest plainly.")
    if not checks["has_internal_links"]:
        notes.append("No internal links — weave 2-3 contextual markdown links from INTERNAL LINK CANDIDATES into the body.")
    if not checks["has_outbound_citation"]:
        notes.append("No outbound citations — cite the source_url of at least 2 statistics/competitor facts inline as markdown links.")
    if m["named_competitors_missing"]:
        notes.append(f"These named competitors are missing from the article: {', '.join(m['named_competitors_missing'])} — each must be compared by name per its fact sheet.")
    return notes


def _build_schema_jsonld(result: dict, brief: dict) -> dict:
    """Build correct JSON-LD from the article data, programmatically — never
    empty, never hallucinated."""
    article = result.get("article", {})
    meta = result.get("meta", {})
    schema_types = brief.get("schema_to_implement") or ["Article"]
    primary_type = schema_types[0] if schema_types else "Article"

    base_schema: dict = {
        "@context": "https://schema.org",
        "@type": primary_type,
        "headline": meta.get("title_tag") or article.get("h1", ""),
        "description": meta.get("meta_description", ""),
        "mainEntityOfPage": {"@type": "WebPage", "@id": f"/{meta.get('slug', '')}"},
    }

    if primary_type == "HowTo":
        steps = [
            {"@type": "HowToStep", "name": s.get("heading", ""), "text": (s.get("content", "") or "")[:200]}
            for s in article.get("sections", [])
        ]
        if steps:
            base_schema["step"] = steps

    faqs = article.get("faq", [])
    if faqs and "FAQPage" in schema_types:
        faq_entities = [
            {"@type": "Question", "name": f.get("question", ""),
             "acceptedAnswer": {"@type": "Answer", "text": f.get("answer", "")}}
            for f in faqs
        ]
        if primary_type == "FAQPage":
            base_schema["mainEntity"] = faq_entities
        else:
            return {
                "@context": "https://schema.org",
                "@graph": [base_schema, {"@type": "FAQPage", "mainEntity": faq_entities}],
            }

    return base_schema


# ─────────────────────────────────────────────────────────────────────────────
# Orchestrator — loads brief, runs Phase 1 gates + Phase 2 research + Phase 3
# generation, persists. Called by the Celery task.
# ─────────────────────────────────────────────────────────────────────────────

def _summarize_existing(article: dict) -> dict:
    """A compact view of the prior article for refresh-mode context."""
    a = article or {}
    return {
        "h1": a.get("h1"),
        "headings": [s.get("heading") for s in (a.get("sections") or []) if s.get("heading")],
        "faq": [f.get("question") for f in (a.get("faq") or []) if f.get("question")],
    }


def generate_and_save(db: Session, draft_id: uuid.UUID, refresh_from_article: dict | None = None) -> None:
    from core.database.models.article_draft import ArticleDraft
    from core.database.models.content_plan import ContentPlan
    from core.database.models.topic import Topic
    from modules.content_generation.pregeneration_checks import PreGenerationChecks
    from modules.content_generation.research_assembler import ResearchAssembler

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
        brief = {
            "content_title": plan.content_title,
            "target_keyword": plan.target_keyword or plan.content_title,
            "related_keywords": plan.related_keywords or [],
            "aeo_content_format": plan.aeo_content_format or "guide",
            "target_funnel_stage": plan.target_funnel_stage,
            "target_intent": plan.target_intent,
            "schema_to_implement": plan.schema_to_implement or ["Article"],
        }

        topic = db.get(Topic, plan.source_topic_id) if plan.source_topic_id else None
        # The Phase-0 brief lives on the source Topic (gap-originated) OR on the
        # ContentPlan (strategy-originated, built by StrategyBriefBuilder). Use
        # whichever is present — the shape is identical.
        content_brief = (topic.content_brief if topic else None) or plan.content_brief or {}
        if content_brief:
            brief["entity_cluster"] = content_brief.get("entity_cluster") or []
            brief["entity_cluster_coverage_instruction"] = content_brief.get("entity_cluster_coverage_instruction") or ""
            if content_brief.get("primary_keyword"):
                brief["target_keyword"] = content_brief["primary_keyword"]

        # Phase 1 — pre-generation gates (dedup + content-type confirmation).
        subject = brief.get("target_keyword") or brief.get("content_title") or ""
        ok, reason = PreGenerationChecks(db, draft.website_id).run(draft, topic, subject)
        if not ok:
            draft.status = "failed"
            draft.error_message = f"BLOCKED: {reason}"
            db.commit()
            logger.info("Draft blocked by pre-generation checks", draft_id=str(draft_id), reason=reason)
            return

        # Phase 2 — assemble the research_context the LLM writes from.
        research = ResearchAssembler(db, draft.website_id).assemble(topic, brief, content_brief=content_brief)

        # Phase 6 refresh mode — give the generator awareness of the existing
        # article so it improves/modernises rather than rewriting blind.
        if refresh_from_article:
            research["refresh_mode"] = True
            research["existing_article"] = _summarize_existing(refresh_from_article)

        # Resolve the content-type rulebook (enriched drafts carry a valid type; legacy -> 1B).
        content_type = content_brief.get("content_type")
        rule = get_rule(content_type) if is_valid_type(content_type) else get_rule(_LEGACY_FALLBACK_TYPE)

        # Phase 3 — multi-stage generation.
        result = ArticleDraftGenerator().generate(research, rule)
        article = result.get("article", {})
        schema_jsonld = result.get("schema_jsonld", {})

        # Phase 4 — deterministic post-generation audit (no LLM). Computes the
        # citability score, entity/question coverage, structural + business
        # binaries, and the hard-gate failures Phase 5 will gate on.
        from modules.content_generation.post_audit import audit as run_audit
        audit_report = run_audit(article, research, rule, schema_jsonld)

        # Phase 5 — composite publish gate (business integration = hard minimum).
        from modules.content_generation.publish_score import score as publish_score
        ps = publish_score(audit_report)

        meta = result.get("meta", {})
        draft.title_tag = meta.get("title_tag")
        draft.meta_description = meta.get("meta_description")
        draft.slug = meta.get("slug")
        draft.estimated_word_count = article_word_count(article)
        draft.estimated_citability_score = audit_report["citability_score"]["final_score"]
        draft.article_content = article
        draft.outline = result.get("outline")
        draft.research_context = research
        draft.audit_report = audit_report
        draft.publish_score = ps
        draft.publish_recommendation = ps["recommendation"]
        draft.schema_jsonld = schema_jsonld
        draft.model_used = settings.model_article_draft
        draft.generated_at = datetime.now(timezone.utc)
        draft.status = "ready"
        logger.info(
            "draft_ready",
            draft_id=str(draft_id),
            composite=ps["composite"],
            recommendation=ps["recommendation"],
            blockers=len(ps["blockers"]),
        )

    except Exception as exc:
        logger.error("Draft generation failed", draft_id=str(draft_id), error=str(exc))
        draft.status = "failed"
        draft.error_message = str(exc)

    db.commit()


def refresh_article(db: Session, draft_id: uuid.UUID) -> None:
    """Phase 6 refresh engine — re-run the SAME pipeline (Phase 0-5) with the
    existing article as context, then clear the refresh flag. Not a separate
    system: it is generation in refresh mode."""
    from core.database.models.article_draft import ArticleDraft

    draft = db.get(ArticleDraft, draft_id)
    if not draft:
        return
    old_article = draft.article_content
    draft.status = "generating"
    draft.error_message = None
    db.commit()

    generate_and_save(db, draft_id, refresh_from_article=old_article)

    draft = db.get(ArticleDraft, draft_id)
    if draft and draft.status == "ready":
        draft.needs_refresh = False
        draft.refresh_reasons = None
        db.commit()
