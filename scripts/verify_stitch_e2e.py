"""End-to-end verification of the audit↔restructure stitch on one website.

1. Re-runs the AI-readiness pass (scores refresh under the new rubric, fix plans
   regenerate with the comparison area).
2. Picks the lowest-scoring informational page.
3. Runs the full v2 restructure pipeline on it.
4. Prints the evidence: scoreboard decisions (points, escalations), before→after
   deterministic scores, verified fixes, persisted estimated_citability_score.

Usage: python scripts/verify_stitch_e2e.py <website_id> [--skip-readiness]
"""

import json
import sys
import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from core.config import settings

WEBSITE_ID = uuid.UUID(sys.argv[1])
SKIP_READINESS = "--skip-readiness" in sys.argv


def main() -> None:
    from core.database.models.page import Page
    from core.database.models.page_restructure import PageRestructure
    from modules.ai_readiness.readiness_engine import AIReadinessEngine
    from modules.content_generation.restructure.pipeline import generate_and_save

    engine = create_engine(settings.database_url_sync)
    with Session(engine) as db:
        if not SKIP_READINESS:
            print("=== 1. Re-running AI-readiness pass (new rubric) ===")
            result = AIReadinessEngine().run(db, WEBSITE_ID, enable_phase2=True)
            print("readiness:", json.dumps({k: v for k, v in result.items() if not isinstance(v, (dict, list))}, default=str)[:400])

        pages = (
            db.query(Page)
            .filter(Page.website_id == WEBSITE_ID, Page.citability_score.isnot(None))
            .order_by(Page.citability_score.asc())
            .all()
        )
        print("\n=== 2. Scored pages (new rubric) ===")
        for p in pages:
            print(f"  {p.citability_score:>3}/100  {p.citability_profile:<13}  {p.url}")

        target = next((p for p in pages if p.citability_profile == "informational"), pages[0])
        print(f"\n=== 3. Restructure target ===\n  {target.url}  score={target.citability_score}")
        print("  breakdown:", json.dumps(target.citability_breakdown))
        fix_plan = target.citability_fix_plan or {}
        print("  fix plan areas:", [f.get("area") for f in fix_plan.get("fixes", [])],
              "| estimated_lift:", fix_plan.get("estimated_lift"))

        print("\n=== 4. Running restructure pipeline (LLM + competitor calls)… ===")
        generate_and_save(db, target.id)

        rec = db.query(PageRestructure).filter(PageRestructure.page_id == target.id).first()
        meta = rec.restructure_meta or {}
        val = meta.get("validation") or {}
        before = val.get("before_audit") or {}
        after = val.get("after_audit") or {}

        print("\n=== 5. RESULTS ===")
        print("status:", rec.status)
        print("persisted estimated_citability_score:", rec.estimated_citability_score)
        print("impact:", json.dumps(meta.get("estimated_impact"), indent=2))
        print("\nDECISIONS (fix / status / points_at_stake / escalated):")
        for d in meta.get("fix_decisions") or []:
            print(f"  {d['fix']:<20} {d['status']:<9} pts_at_stake={d.get('points_at_stake', 0):<3} "
                  f"escalated={bool(d.get('escalated'))}")
            if d.get("escalated"):
                print(f"      reason: {d['reason'][:160]}")
        print("\nVERIFIED:", val.get("fix_verified"))
        print("FAILED:  ", val.get("fix_failed"))
        print("\nBEFORE score:", before.get("citability_score"), "| breakdown:", json.dumps(before.get("citability_breakdown")))
        print("AFTER  score:", after.get("citability_score"), "| breakdown:", json.dumps(after.get("citability_breakdown")))
        print("\nmeta_description:", repr(meta.get("meta_description")))
        print("schema_jsonld:", json.dumps(rec.schema_jsonld)[:400])

        gain = (after.get("citability_score") or 0) - (before.get("citability_score") or 0)
        print(f"\n>>> STITCH CHECK: deterministic gain = {gain} points "
              f"({before.get('citability_score')} -> {after.get('citability_score')})")


if __name__ == "__main__":
    main()
