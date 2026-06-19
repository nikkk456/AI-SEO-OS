"""Unit sanity for the audit↔restructure stitch (no DB, no LLM)."""
import json

from modules.ai_readiness.citability import calculate_citability_score, effective_weights
from modules.ai_readiness.citability_profiles import PROFILE_WEIGHTS
from modules.ai_readiness.schema_extractor import extract_schema_data
from modules.ai_readiness.content_structure import extract_content_structure
from modules.content_generation.restructure import scoreboard as sb
from modules.content_generation.restructure.assembly import _render_html
from modules.content_generation.restructure.validation import _extract as _v_extract, _score as _v_score

fails = []
def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail else ""))
    if not cond:
        fails.append(name)

# 1. Profile weights still sum to 100
for prof, w in PROFILE_WEIGHTS.items():
    check(f"weights[{prof}] sum to 100", sum(w.values()) == 100, str(sum(w.values())))

# 2. comparison signal scores
s = calculate_citability_score({"has_table": True}, profile="informational")
check("comparison earns points with table", s["breakdown"].get("comparison") == 5, str(s["breakdown"].get("comparison")))

# 3. effective_weights redistributes freshness
ew = effective_weights("informational", freshness_detectable=False)
check("freshness redistributed", "freshness" not in ew and sum(ew.values()) == 100)

# 4. scoreboard build on a breakdown like the cricfight page (all zeros except some)
breakdown = {"answer_first": 0, "faq_schema": 0, "content_schema": 0, "question_headings": 0,
             "citable_blocks": 10, "comparison": 0, "word_count": 5, "author": 10,
             "authority_links": 0, "freshness": 5, "original_data": 0, "meta_desc": 5}
board = sb.build_scoreboard("informational", breakdown)
check("scoreboard rows include faq @12 at stake", board["rows"]["faq"]["points_at_stake"] == 12)
check("scoreboard rows include answer_first @15", board["rows"]["answer_first"]["points_at_stake"] == 15)
check("word_count flagged unaddressable", any(u["signal"] == "word_count" for u in board["unaddressable"]))

# 5. one-judge reconciliation escalates a bogus skip
decisions = [
    {"fix": "answer_first", "status": "skip", "reason": "already present", "target_section_idx": None, "mandate": None},
    {"fix": "faq", "status": "skip", "reason": "would add redundancy", "target_section_idx": None, "mandate": None},
    {"fix": "author_signal", "status": "skip", "reason": "no real author identity", "target_section_idx": None, "mandate": None},
    {"fix": "entity_enrichment", "status": "apply", "reason": "competitor gap", "target_section_idx": 2, "mandate": "add entities"},
]
rec = sb.reconcile_decisions(decisions, board)
by_fix = {d["fix"]: d for d in rec}
check("answer_first skip escalated to apply", by_fix["answer_first"]["status"] == "apply" and by_fix["answer_first"].get("escalated"))
check("faq skip escalated to apply", by_fix["faq"]["status"] == "apply")
check("author_signal skip respected (not escalatable)", by_fix["author_signal"]["status"] == "skip")
check("author_signal at-stake is 0 (signal fully earned)", by_fix["author_signal"]["points_at_stake"] == 0)

# 5b. a real zero-earned author signal DOES stamp forfeited points (but no escalation)
board2 = sb.build_scoreboard("informational", {**breakdown, "author": 0})
rec2 = sb.reconcile_decisions(
    [{"fix": "author_signal", "status": "skip", "reason": "no author", "target_section_idx": None, "mandate": None}],
    board2,
)
check("author_signal forfeit stamped when unearned", rec2[0]["points_at_stake"] == 10 and rec2[0]["status"] == "skip")
check("unscored fix gets 0 points", by_fix["entity_enrichment"]["points_at_stake"] == 0)

# 6. markdown render: links/lists/tables visible to the audit
sections = [
    {"type": "introduction", "heading": None, "level": 0,
     "content": "CricFight is the best free cricket scoring app for local teams, providing instant live scores, detailed scorecards, and tournament management in one place for every Sunday match."},
    {"type": "heading_section", "heading": "How does scoring work?", "level": 2,
     "content": "See the [ICC rules](https://en.wikipedia.org/wiki/Cricket) and [stats](https://en.wikipedia.org/wiki/Scoring_(cricket)).\n- fast entry\n- offline mode\n| App | Free |\n| --- | --- |\n| CricFight | Yes |"},
]
jsonld = {"@context": "https://schema.org", "@type": "Article", "headline": "T", "dateModified": "2026-06-11"}
html = _render_html(sections, jsonld)
check("md links rendered as <a>", html.count("<a href=") == 2)
check("md list rendered as <ul>", "<ul><li>" in html)
check("md table rendered as <table>", "<table>" in html and "<td>CricFight</td>" in html)

# 7. schema extractor reads JSON-LD dates; validation audit sees them
schema = extract_schema_data(html)
check("jsonld dateModified extracted", schema.get("schema_date_modified") == "2026-06-11")
_sc, _st, _wc = _v_extract(html, None, None)
audit = _v_score(_sc, _st, _wc, 140, "informational", True)
check("after-audit counts authority links", audit["outbound_authority_links"] == 2, str(audit["outbound_authority_links"]))
check("after-audit sees table", audit["has_table"])
check("after-audit answer_first detected", audit["has_answer_first_format"])
check("after-audit freshness earned", audit["citability_breakdown"].get("freshness") == 5, str(audit["citability_breakdown"].get("freshness")))
check("after-audit meta_desc earned", audit["citability_breakdown"].get("meta_desc") == 5)
check("after-audit comparison earned", audit["citability_breakdown"].get("comparison") == 5)

# ── 2026-06-12 additions: brand guard, parity, demotion, failed-unit handling ──
from types import SimpleNamespace

from modules.content_generation.restructure.context import _brand_name
from modules.content_generation.restructure.targeted_generation import _normalize
from modules.content_generation.restructure.validation import _inherit_preserved_signals
from modules.content_generation.restructure.validation import _extract
from modules.content_generation.restructure.validators import validate_section
from modules.content_generation.restructure import assembly as asm

# 8. demotion: applying an at-max scored fix gets demoted to skip
board3 = sb.build_scoreboard("informational", {**breakdown, "comparison": 5, "freshness": 5})
rec3 = sb.reconcile_decisions(
    [
        {"fix": "comparison_section", "status": "apply", "reason": "competitor gap", "target_section_idx": None, "mandate": "add table"},
        {"fix": "freshness", "status": "apply", "reason": "expose date", "target_section_idx": None, "mandate": None},
        {"fix": "answer_first", "status": "apply", "reason": "needed", "target_section_idx": None, "mandate": "add answer"},
    ],
    board3,
)
by3 = {d["fix"]: d for d in rec3}
check("at-max comparison demoted to skip", by3["comparison_section"]["status"] == "skip" and by3["comparison_section"].get("demoted"))
check("at-max freshness demoted to skip", by3["freshness"]["status"] == "skip")
check("zero-earned answer_first stays apply", by3["answer_first"]["status"] == "apply")

# 8b. a scored fix whose signal is NOT in the page rubric is unwinnable → demoted
board4 = sb.build_scoreboard("informational", {k: v for k, v in breakdown.items() if k != "freshness"})
rec4 = sb.reconcile_decisions(
    [{"fix": "freshness", "status": "apply", "reason": "expose date", "target_section_idx": None, "mandate": None}],
    board4,
)
check("rubric-absent freshness demoted", rec4[0]["status"] == "skip" and rec4[0].get("demoted"))

# 9. brand name derivation + normalization
check("brand from title casing", _brand_name("https://www.cricfight.in/blog/x", "Best App | CricFight") == "CricFight")
check("brand from domain fallback", _brand_name("https://www.cricfight.in/blog/x", "Some Title") == "Cricfight")
check("brand containment normalized", _normalize("CricFight") in _normalize("| Cric Fight | Yes |"))

# 10. parity: after-audit inherits preserved page-level signals
before_html = """<html><head><meta name="author" content="Nikhil Mishra">
<meta property="article:published_time" content="2026-06-10"></head><body><main>
<h1>T</h1><p>This page directly answers the question with a long first paragraph that easily exceeds twenty words for the answer-first detector to fire.</p>
<script type="application/ld+json">{"@type":"Article","headline":"T"}</script>
</main></body></html>"""
after_html = "<html><body><main><h1>T</h1><p>Rendered body only with no head metadata or byline markup anywhere in this minimal output.</p></main></body></html>"
b_schema, b_struct, _ = _extract(before_html, None, None)
a_schema, a_struct, _ = _extract(after_html, None, None)
_inherit_preserved_signals(a_schema, a_struct, b_schema, b_struct)
check("parity: author inherited", a_struct["has_author_byline"])
check("parity: published date inherited", a_struct["published_date"] == "2026-06-10")
check("parity: schema types inherited", "Article" in a_schema["schema_types_found"])

# 11. original_data detector handles abbreviated counts + ratings
s2 = extract_content_structure("<html><body><main><p>Trusted by 40M+ users with a 4.6+ rating across matches.</p></main></body></html>")
check("original_data detects 40M+ users", s2["has_original_data"])

# 12. FAQ dedupe
faq = validate_section({"type": "faq", "items": [
    {"question": "Which app is best for cricket prediction?", "answer": "a"},
    {"question": "Which app is best for cricket prediction?", "answer": "b"},
    {"question": "How to score?", "answer": "c"},
]})
check("faq duplicate questions removed", len(faq["items"]) == 2)

# 13. end inserts land BEFORE footer/byline trailers
ctx2 = SimpleNamespace(
    raw_html="""<html><body><main><h1>Title</h1><p>Intro paragraph with enough words to be a real opening for the page under test here.</p>
<h2>Body</h2><p>Body content.</p><h2>Author</h2><p>Written by Nikhil Mishra, a tech enthusiast.</p>
<h2>Footer</h2><p>© 2026 CricFight. All rights reserved. Made with love.</p></main></body></html>""",
    extracted_text="x", page_analysis={"page_type": "blog_article"}, audit={"raw": {}},
    page_title="T", page_url="https://cricfight.in/x",
)
units2 = [{
    "fix": "comparison_section", "op": "insert", "position": "end", "target_section_idx": None,
    "section": {"type": "heading_section", "heading": "Comparison", "content": "| App | Free |\n| --- | --- |\n| CricFight | Yes |",
                 "items": None, "change_type": "new", "change_note": None},
}]
out = asm.assemble(ctx2, units2, {"approved": []})
heads = [s.get("heading") for s in out["sections"]]
check("comparison inserted before trailers",
      heads.index("Comparison") < heads.index("Author") and heads.index("Comparison") < heads.index("Footer"),
      str(heads))

print()
print("RESULT:", "ALL PASS" if not fails else f"{len(fails)} FAILURES: {fails}")
raise SystemExit(1 if fails else 0)
