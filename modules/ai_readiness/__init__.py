"""
AI Readiness module (spec Modules 1, 5, 10, 12, 13).

A mix of rule-based parsing (Phase 1, zero API cost) and AI-powered planning
(Phase 2, batched LLM calls) that prepares a site for AI-first search engines
(Google AI Overviews, ChatGPT, Perplexity).

Phase 1 — rule-based, zero cost:
  - schema_extractor   — JSON-LD schema markup detection (spec 1.1)
  - content_structure  — answer-first / heading / citable-block analysis (spec 1.2)
  - eeat_signals       — per-page + site-wide E-E-A-T trust signals (spec 1.3, 10.1)
  - citability         — per-page AI Citability Score 0-100 (spec 5.1)
  - schema_audit       — site-wide schema coverage report (spec 13.1)
  - schema_generator   — ready-to-paste JSON-LD code blocks (spec 13.2, free)

Phase 2 — AI-powered, tiered models:
  - zero_click         — per-page zero-click risk (gpt-4.1-nano, spec 12.1)
  - eeat_planner       — E-E-A-T improvement plan (gpt-5.4-mini, spec 10.2)
  - citability_fixes   — per-page rewrite plan (gpt-4.1-mini, spec 5.2)
"""

from modules.ai_readiness.schema_extractor import extract_schema_data
from modules.ai_readiness.content_structure import extract_content_structure
from modules.ai_readiness.eeat_signals import (
    extract_page_eeat_signals,
    aggregate_site_eeat,
    calculate_eeat_score,
)
from modules.ai_readiness.citability import calculate_citability_score
from modules.ai_readiness.zero_click import ZeroClickClassifier
from modules.ai_readiness.eeat_planner import EEATPlanner
from modules.ai_readiness.citability_fixes import CitabilityFixer
from modules.ai_readiness.schema_generator import generate_schema_for_page

__all__ = [
    # Phase 1 (rule-based)
    "extract_schema_data",
    "extract_content_structure",
    "extract_page_eeat_signals",
    "aggregate_site_eeat",
    "calculate_eeat_score",
    "calculate_citability_score",
    "generate_schema_for_page",
    # Phase 2 (LLM-powered)
    "ZeroClickClassifier",
    "EEATPlanner",
    "CitabilityFixer",
]
