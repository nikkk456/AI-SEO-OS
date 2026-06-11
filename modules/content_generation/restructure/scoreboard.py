"""
Scoreboard — the shared contract between the AEO audit and the restructure pipeline.

The citability score is computed by deterministic detectors (modules/ai_readiness).
This module translates a page's persisted score breakdown into per-fix stakes so
Stage 2 decides AGAINST THE SAME NUMBER the user sees:

  - which fixes map to which scored signals, and how many points each is worth
    on this page's profile;
  - which zero-scoring signals MUST be reconciled (apply, or skip while explicitly
    forfeiting the points);
  - the one-judge rule: for detector-checkable signals the detector is the judge —
    a skip reasoned "already present" while the detector reads 0 is escalated to a
    minimal apply, because the re-audit (the scorer) would falsify the skip anyway.

Pure functions, no LLM, no DB.
"""

from __future__ import annotations

from modules.ai_readiness.citability import effective_weights

# fix key → the citability signals it can win. Signals not listed under any fix
# (word_count) are not restructure-addressable and are reported as such.
FIX_SIGNALS: dict[str, tuple[str, ...]] = {
    "answer_first":       ("answer_first",),
    "faq":                ("faq_schema",),
    "question_headings":  ("question_headings",),
    "citable_blocks":     ("citable_blocks",),
    "comparison_section": ("comparison",),
    "author_signal":      ("author",),
    "schema":             ("content_schema", "schema"),
    "authority_links":    ("authority_links",),
    "original_data":      ("original_data",),
    "meta_desc":          ("meta_desc",),
    "freshness":          ("freshness",),
    # entity_enrichment / summary_block carry no rubric points — citation-quality
    # work, valuable but explicitly unscored.
}

UNSCORED_FIXES = {"entity_enrichment", "summary_block"}

# One-judge escalations: fixes with a safe minimal form whose skip (while their
# signal reads 0) is provably wrong — the deterministic re-audit would keep the
# points at 0. Riskier fixes (author_signal, original_data, ...) stay at the
# model's judgment because their minimal form could require fabrication.
_ESCALATION_MANDATES: dict[str, str] = {
    "answer_first": (
        "You MUST add a 2-4 sentence opening paragraph (20+ words) that directly "
        "answers the target query in its first sentence — no preamble, no hedge "
        "openers ('In this article', 'Have you ever'). Preserve existing keywords."
    ),
    "faq": (
        "You MUST add an FAQ block of 3-5 questions this page already answers "
        "(prefer the People-Also-Ask questions when given). Every answer must come "
        "from the page's existing content — do not introduce new claims."
    ),
    # question_headings is NOT escalatable: a forced version has no target section
    # to modify, so it can't be executed faithfully — its skip just records the
    # forfeited points.
    "schema": "Emit the JSON-LD appropriate for this page type (deterministic).",
    "meta_desc": (
        "You MUST write a 130-155 character meta description that contains the "
        "target query and leads with the direct answer."
    ),
    "freshness": (
        "Stamp dateModified in the page's JSON-LD so answer engines can read "
        "freshness (deterministic)."
    ),
    "authority_links": (
        "You MUST weave 2 outbound citations to authoritative sources (Wikipedia, "
        ".gov or .edu pages) into the existing prose as markdown links. Only link "
        "well-known pages you are certain exist; never invent a URL."
    ),
}


def build_scoreboard(profile: str, breakdown: dict | None) -> dict:
    """Build the per-fix stakes for a page.

    Returns {
      rows: {fix: {signals, points_possible, points_earned, points_at_stake}},
      unaddressable: [{signal, points_possible, points_earned}],
      total_at_stake: int,
    }
    Empty rows when the page has no breakdown (excluded/unscored pages).
    """
    breakdown = breakdown or {}
    if not breakdown:
        return {"rows": {}, "unaddressable": [], "total_at_stake": 0}

    # The persisted breakdown's keys ARE the effective rubric (freshness may have
    # been redistributed away site-wide) — weights must mirror that.
    weights = effective_weights(profile, freshness_detectable="freshness" in breakdown)

    rows: dict[str, dict] = {}
    covered: set[str] = set()
    for fix, signals in FIX_SIGNALS.items():
        scored = [s for s in signals if s in breakdown]
        if not scored:
            continue
        covered.update(scored)
        possible = sum(weights.get(s, 0) for s in scored)
        earned = sum(int(breakdown.get(s) or 0) for s in scored)
        rows[fix] = {
            "signals": scored,
            "points_possible": possible,
            "points_earned": earned,
            "points_at_stake": max(0, possible - earned),
        }

    unaddressable = [
        {
            "signal": s,
            "points_possible": weights.get(s, 0),
            "points_earned": int(breakdown.get(s) or 0),
        }
        for s in breakdown
        if s not in covered
    ]
    total = sum(r["points_at_stake"] for r in rows.values())
    return {"rows": rows, "unaddressable": unaddressable, "total_at_stake": total}


def format_for_prompt(board: dict, fix_plan: dict | None) -> str:
    """Render the scoreboard + the user-facing fix plan as a prompt block."""
    rows = board.get("rows") or {}
    if not rows:
        return (
            "This page is not scored on the citability rubric (excluded/unscored "
            "profile) — evaluate fixes purely on citation merit."
        )

    lines: list[str] = [
        "Each fix below is worth REAL points on the deterministic citability score "
        "the site owner sees (earned/possible):"
    ]
    for fix, r in sorted(rows.items(), key=lambda kv: -kv[1]["points_at_stake"]):
        stake = f" → {r['points_at_stake']} points at stake" if r["points_at_stake"] else " (already earned)"
        lines.append(
            f"  - {fix}: {r['points_earned']}/{r['points_possible']} points{stake}"
        )
    lines.append(
        f"  TOTAL recoverable by fixes: {board.get('total_at_stake', 0)} points."
    )
    lines.append(
        "  entity_enrichment and summary_block carry no rubric points (citation-"
        "quality only) — apply them only on competitor evidence."
    )

    promised = _promised_fixes(fix_plan)
    if promised:
        lines.append(
            "\nTHE SITE OWNER HAS ALREADY BEEN SHOWN this fix plan for the page — "
            "your decisions must reconcile with it (apply, or skip with a reason "
            "that acknowledges the forfeited points):"
        )
        lines.extend(f"  - [{p['area']}] {p['instruction']}" for p in promised)
    return "\n".join(lines)


def _promised_fixes(fix_plan: dict | None) -> list[dict]:
    out: list[dict] = []
    for f in ((fix_plan or {}).get("fixes") or []):
        if isinstance(f, dict) and f.get("instruction"):
            out.append({
                "area": str(f.get("area") or "")[:40],
                "instruction": str(f.get("instruction") or "")[:300],
            })
    return out[:8]


def reconcile_decisions(decisions: list[dict], board: dict) -> list[dict]:
    """Apply the one-judge rule and stamp points on every decision.

    Mutates/returns the deduped Stage-2 decisions:
      - every decision gets points_at_stake (0 for unscored fixes);
      - a 'skip' of an escalatable fix whose signal reads 0 (≥5 points at stake)
        becomes a minimal 'apply' with a deterministic mandate; the model's
        original reasoning is preserved as model_note.
    """
    rows = board.get("rows") or {}
    out: list[dict] = []
    for d in decisions:
        fix = d["fix"]
        row = rows.get(fix)
        d["points_at_stake"] = row["points_at_stake"] if row else 0

        # A normally-scored fix whose signal is NOT in this page's rubric (e.g.
        # freshness redistributed away site-wide) is unwinnable — applying it
        # burns a generation call and re-audits as unconfirmed every time.
        if (
            d["status"] in {"apply", "optional"}
            and fix in FIX_SIGNALS
            and row is None
            and rows  # page IS scored; this signal just isn't in its rubric
        ):
            d["model_note"] = d["reason"]
            d["status"] = "skip"
            d["demoted"] = True
            d["reason"] = (
                "This signal is not part of this page's scoring rubric — the fix "
                "cannot earn points here."
            )
            out.append(d)
            continue

        # Demotion (the inverse one-judge rule): a SCORED fix whose signal already
        # earns full points cannot win anything — applying it only duplicates
        # structure the page already has (a second FAQ, a second comparison) and
        # is guaranteed to re-audit as unconfirmed.
        at_max = (
            d["status"] in {"apply", "optional"}
            and row is not None
            and row["points_possible"] > 0
            and row["points_earned"] >= row["points_possible"]
        )
        if at_max:
            d["model_note"] = d["reason"]
            d["status"] = "skip"
            d["demoted"] = True
            d["reason"] = (
                f"Signal already at maximum ({row['points_earned']}/"
                f"{row['points_possible']}) on the deterministic audit — adding "
                f"another block would duplicate existing structure, not earn points."
            )[:400]
            out.append(d)
            continue

        escalatable = (
            d["status"] == "skip"
            and fix in _ESCALATION_MANDATES
            and row is not None
            and row["points_earned"] == 0
            and row["points_at_stake"] >= 5
        )
        if escalatable:
            d["model_note"] = d["reason"]
            d["status"] = "apply"
            d["escalated"] = True
            d["mandate"] = _ESCALATION_MANDATES[fix]
            d["reason"] = (
                f"Deterministic audit scores this signal 0/{row['points_possible']} — "
                f"applied in minimal form (the audit, not the model, is the scoring "
                f"judge). Model note: {d['model_note']}"
            )[:400]
        out.append(d)
    return out
