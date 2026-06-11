"""
Restructure v2 — pipeline orchestration.

Runs the five stages in strict dependency order, performs at most one surgical retry
of failed fixes, and persists the result to ``page_restructures`` (same table /
serialized shape the API + frontend already use, with additive meta keys).

Public entry: ``generate_and_save(db, page_id)`` — re-exported by
``page_restructure_engine`` so the Celery task import path is unchanged.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from core.config import settings
from core.logging import get_logger

from . import assembly as assembly_mod
from . import fix_evaluation as fix_eval_mod
from . import targeted_generation as gen_mod
from . import validation as validation_mod
from .context import assemble_context
from .validators import estimate_word_count

logger = get_logger(__name__)


def generate_and_save(db: Session, page_id: uuid.UUID) -> None:
    """Run the 5-stage restructure pipeline for a page and persist the result."""
    from core.database.models.page_restructure import PageRestructure
    from core.database.models.page import Page

    page = db.query(Page).filter(Page.id == page_id).first()
    if not page:
        raise ValueError(f"Page {page_id} not found")

    record = _get_or_create_record(db, page)

    try:
        # Stage 1 — context assembly (understanding + outline + audit facts + competitor)
        ctx = assemble_context(db, page_id)

        # Stage 2 — fix evaluation (locked decisions, no content)
        decisions = fix_eval_mod.evaluate_fixes(ctx)
        approved = decisions.get("approved") or []

        # Stage 3 — targeted generation (one call per approved fix)
        units = gen_mod.generate_fixes(ctx, approved)

        # Stage 4 — deterministic assembly + schema
        assembled = assembly_mod.assemble(ctx, units, decisions)

        # Stage 5 — validation (re-audit)
        report = validation_mod.validate(ctx, assembled, decisions, units)

        # Surgical retry — regenerate ONLY failed fixes, once.
        if report["fix_failed"]:
            retry_fixes = set(report["fix_failed"])
            logger.info("restructure_surgical_retry", page_id=str(page_id), fixes=sorted(retry_fixes))
            retry_units = gen_mod.generate_fixes(ctx, approved, only_fixes=retry_fixes)
            if retry_units:
                units = _merge_units(units, retry_units)
                assembled = assembly_mod.assemble(ctx, units, decisions)
                report = validation_mod.validate(ctx, assembled, decisions, units)

        # Unverified content must NOT ship: drop the units of still-failed fixes
        # (an insert disappears; a modify reverts to the preserved original) and
        # re-assemble + re-audit so the reported numbers describe what ships.
        if report["fix_failed"]:
            failed = set(report["fix_failed"])
            kept_units = [u for u in units if u["fix"] not in failed]
            if len(kept_units) != len(units):
                logger.info(
                    "restructure_failed_fixes_dropped",
                    page_id=str(page_id), dropped=sorted(failed),
                )
                units = kept_units
                assembled = assembly_mod.assemble(ctx, units, decisions)
                report = validation_mod.validate(ctx, assembled, decisions, units)

        impact = _build_impact(decisions, report)
        sections = assembled["sections"]

        record.status = "ready"
        record.restructured_sections = sections
        record.schema_jsonld = assembled["schema_jsonld"]
        # Not a model guess — the same deterministic audit the user's score comes
        # from, re-run on the assembled page.
        record.estimated_citability_score = report["after_audit"]["citability_score"]
        record.estimated_word_count = estimate_word_count(sections)
        record.fixes_applied = report["fix_verified"]  # evidence-based, not self-reported
        record.restructure_meta = {
            "page_analysis":       ctx.page_analysis,
            "recommended_changes": decisions["recommended_changes"],
            "changes_to_skip":     decisions["changes_to_skip"],
            "estimated_impact":    impact,
            "fix_decisions":       decisions["decisions"],
            "competitor_gaps":     decisions["competitor_gaps_to_address"],
            "competitor_context":  ctx.competitor,
            "meta_description":    assembled.get("meta_description"),
            "validation": {
                "fix_verified": report["fix_verified"],
                "fix_failed":   report["fix_failed"],
                "before_audit": report["before_audit"],
                "after_audit":  report["after_audit"],
            },
        }
        record.model_used = settings.model_premium
        record.generated_at = datetime.now(timezone.utc)
        record.page_title = page.title
        record.page_url = page.url
        db.commit()

        logger.info(
            "page_restructure_complete",
            page_id=str(page_id),
            page_type=ctx.page_analysis.get("page_type"),
            approved=len(approved),
            verified=len(report["fix_verified"]),
            failed=len(report["fix_failed"]),
            sections=len(sections),
            ai_extractability=impact["ai_extractability"],
        )

    except Exception as exc:
        record.status = "failed"
        record.error_message = str(exc)[:500]
        db.commit()
        logger.error("page_restructure_failed", page_id=str(page_id), error=str(exc))
        raise


def _get_or_create_record(db: Session, page):
    from core.database.models.page_restructure import PageRestructure

    record = db.query(PageRestructure).filter(PageRestructure.page_id == page.id).first()
    if not record:
        record = PageRestructure(
            page_id=page.id,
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
        record.schema_jsonld = None
        record.estimated_citability_score = None
        record.estimated_word_count = None
        record.fixes_applied = None
        record.restructure_meta = None
    db.commit()
    return record


def _merge_units(existing: list[dict], retry: list[dict]) -> list[dict]:
    """Replace existing units with retried ones for the same fix; keep the rest."""
    retried_fixes = {u["fix"] for u in retry}
    kept = [u for u in existing if u["fix"] not in retried_fixes]
    return kept + retry


def _build_impact(decisions: dict, report: dict) -> dict:
    """Deterministic estimated-impact from evidence (replaces model self-assessment)."""
    verified = report["fix_verified"]
    failed = report["fix_failed"]
    approved_n = len(decisions.get("approved") or [])
    before = report["before_audit"]["citability_score"]
    after = report["after_audit"]["citability_score"]
    forfeited = sum(
        d.get("points_at_stake") or 0
        for d in (decisions.get("decisions") or [])
        if d.get("status") == "skip"
    )

    effort = "low" if approved_n <= 1 else "medium" if approved_n <= 3 else "high"
    citation = "higher" if verified else "unchanged"

    if not approved_n:
        summary = "Page is already well-structured for AI citation — no changes applied."
    else:
        summary = (
            f"{len(verified)} of {approved_n} approved fix(es) verified by re-audit; "
            f"citability {before}→{after}."
        )
        if failed:
            summary += f" {len(failed)} unconfirmed fix(es) were left out of the final content."
        if forfeited:
            summary += f" {forfeited} point(s) deliberately left on the table (see skipped fixes)."

    return {
        "ai_extractability":  report["ai_extractability"],
        "seo_risk":           "none",      # PRESERVE philosophy: preserved sections untouched
        "citation_potential": citation,
        "effort":             effort,
        "score_before":       before,
        "score_after":        after,
        "points_forfeited":   forfeited,
        "summary":            summary[:300],
    }
