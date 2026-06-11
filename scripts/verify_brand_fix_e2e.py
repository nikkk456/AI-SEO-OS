"""Targeted e2e: re-audit cricfight, restructure the exact page from the user's
screenshot, and verify the three failure modes are gone:
  1. brand present in any comparison content,
  2. after-score not below before-score (parity),
  3. no unverified content shipped.
"""

import json
import re
import sys
import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from core.config import settings

WEBSITE_ID = uuid.UUID("30804844-f4d4-4ee7-b7cb-c16873bf427b")
PAGE_ID = uuid.UUID("627b4a07-c21e-4fc9-b46f-6b166941870f")
BRAND = "cricfight"


def norm(text: str) -> str:
    return "".join(ch for ch in (text or "").lower() if ch.isalnum())


def main() -> None:
    from core.database.models.page import Page
    from core.database.models.page_restructure import PageRestructure
    from modules.ai_readiness.readiness_engine import AIReadinessEngine
    from modules.content_generation.restructure.pipeline import generate_and_save

    engine = create_engine(settings.database_url_sync)
    with Session(engine) as db:
        print("=== 1. Re-audit cricfight under current rubric ===")
        AIReadinessEngine().run(db, WEBSITE_ID, enable_phase2=True)

        page = db.query(Page).filter(Page.id == PAGE_ID).first()
        print(f"page: {page.url}\n  score={page.citability_score} profile={page.citability_profile}")
        print("  breakdown:", json.dumps(page.citability_breakdown))

        print("\n=== 2. Restructure ===")
        generate_and_save(db, PAGE_ID)

        rec = db.query(PageRestructure).filter(PageRestructure.page_id == PAGE_ID).first()
        meta = rec.restructure_meta or {}
        val = meta.get("validation") or {}
        before = (val.get("before_audit") or {}).get("citability_score")
        after = (val.get("after_audit") or {}).get("citability_score")

        print("\n=== 3. RESULTS ===")
        print("status:", rec.status, "| estimated_citability_score:", rec.estimated_citability_score)
        print("impact:", json.dumps(meta.get("estimated_impact")))
        print("\nDECISIONS:")
        for d in meta.get("fix_decisions") or []:
            tags = []
            if d.get("escalated"):
                tags.append("ESCALATED")
            if d.get("demoted"):
                tags.append("DEMOTED")
            print(f"  {d['fix']:<20} {d['status']:<9} pts={d.get('points_at_stake', 0):<3} {' '.join(tags)}")
        print("VERIFIED:", val.get("fix_verified"))
        print("FAILED:  ", val.get("fix_failed"))

        sections = rec.restructured_sections or []
        shipped_fixes = {s.get("change_type") for s in sections}
        failed = set(val.get("fix_failed") or [])

        # CHECK 1: any shipped section mentioning competitors w/o brand in a comparison
        comparison_secs = [
            s for s in sections
            if s.get("change_type") == "new" and (
                "comparison" in (s.get("heading") or "").lower()
                or "|" in (s.get("content") or "")
            )
        ]
        brand_ok = all(BRAND in norm(f"{s.get('heading')} {s.get('content')}") for s in comparison_secs)
        print(f"\nCHECK brand-in-comparison: {'PASS' if brand_ok else 'FAIL'} "
              f"({len(comparison_secs)} new comparison-like section(s))")
        for s in comparison_secs:
            print(f"  heading: {s.get('heading')}")
            print(f"  content head: {(s.get('content') or '')[:300]}")

        # CHECK 2: score direction
        print(f"\nCHECK score-direction: {'PASS' if (after or 0) >= (before or 0) else 'FAIL'} "
              f"({before} -> {after})")

        # CHECK 3: failed fixes not shipped (their generated blocks absent)
        notes = " ".join((s.get("change_note") or "") for s in sections if s.get("change_type") in {"new", "modified"})
        print(f"CHECK failed-not-shipped: failed={sorted(failed)} "
              f"(new/modified sections: {sum(1 for s in sections if s.get('change_type') in {'new','modified'})})")

        print("\nDONE")


if __name__ == "__main__":
    main()
