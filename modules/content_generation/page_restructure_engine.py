"""
Page Restructure Engine — public entry point.

The implementation is the 5-stage dependency pipeline in
``modules/content_generation/restructure/``. This module stays as the stable import
surface so the Celery task (`apps/worker/tasks/page_restructure.py`) and any other
caller keep importing ``generate_and_save`` from here unchanged.

Pipeline (each stage's output locked before the next begins):
  Stage 1  Context Assembly      — understanding + outline + audit facts + competitor
  Stage 2  Fix Evaluation        — Pass-1 LLM, locked decisions (NO content)
  Stage 3  Targeted Generation   — Pass-2 LLM, one call per approved fix
  Stage 4  Deterministic Assembly + schema (NO LLM)
  Stage 5  Post-Generation Validation — re-audit via the SAME ai_readiness functions

See ``restructure/`` for the per-stage modules.
"""

from __future__ import annotations

from modules.content_generation.restructure.pipeline import generate_and_save
from modules.content_generation.restructure.validators import FIX_KEYS, CHANGE_TYPES

__all__ = ["generate_and_save", "FIX_KEYS", "CHANGE_TYPES"]
