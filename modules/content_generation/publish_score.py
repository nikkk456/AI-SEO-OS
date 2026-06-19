"""
Publish Score Gate — Phase 5 of the business-asset article pipeline.

Turns the deterministic Phase-4 audit into a single composite score + a publish
recommendation. This is the final gate before a draft is surfaced as ready to
publish.

Composite = weighted blend of the four audit axes. But business integration is a
HARD MINIMUM, not just a weighted term: an article with great coverage/citability
and weak brand integration cannot be recommended "publish" — it goes back. The
same applies to any failed business hard-gate, and to a content type whose asset
prerequisite (Tool/Template) is still unverified (pending_manual).

Thresholds (hypotheses — calibrate as data accrues):
  composite >= 80 and no blockers  -> publish
  composite 60-79  (or blockers)   -> review
  composite < 60  (or business<30) -> regenerate
"""

from __future__ import annotations

# Axis weights — citability (AEO core) highest, business + coverage next,
# structural last. Hypotheses to calibrate against real ranking outcomes.
WEIGHTS = {"citability": 0.30, "coverage": 0.25, "business": 0.25, "structural": 0.20}

PUBLISH_MIN = 80
REVIEW_MIN = 60
BUSINESS_FLOOR = 70      # business axis must clear this to publish
BUSINESS_REGEN = 30      # business this low = severe; send back to regenerate


def score(audit_report: dict) -> dict:
    axis = audit_report.get("axis_scores") or {}
    coverage = float(axis.get("coverage") or 0)
    citability = float(axis.get("citability") or 0)
    structural = float(axis.get("structural") or 0)
    business = float(axis.get("business") or 0)

    composite = round(
        WEIGHTS["citability"] * citability
        + WEIGHTS["coverage"] * coverage
        + WEIGHTS["business"] * business
        + WEIGHTS["structural"] * structural
    )

    hard_gate_failures = audit_report.get("hard_gate_failures") or []
    pending_manual = audit_report.get("pending_manual") or []

    # Blockers prevent "publish" regardless of composite (the hard minimum).
    blockers: list[str] = []
    if hard_gate_failures:
        blockers.append(f"business hard-gate failed: {', '.join(hard_gate_failures)}")
    if business < BUSINESS_FLOOR:
        blockers.append(f"business integration {business:.0f} below floor {BUSINESS_FLOOR}")
    if pending_manual:
        blockers.append(f"pending manual asset confirmation: {', '.join(pending_manual)}")

    if composite < REVIEW_MIN or business < BUSINESS_REGEN:
        recommendation = "regenerate"
    elif blockers or composite < PUBLISH_MIN:
        recommendation = "review"
    else:
        recommendation = "publish"

    return {
        "coverage_score": round(coverage, 1),
        "citability_score": round(citability, 1),
        "structural_score": round(structural, 1),
        "business_integration_score": round(business, 1),
        "composite": composite,
        "recommendation": recommendation,
        "blockers": blockers,
        "weights": WEIGHTS,
        "thresholds": {
            "publish_min": PUBLISH_MIN,
            "review_min": REVIEW_MIN,
            "business_floor": BUSINESS_FLOOR,
        },
    }
