"""
Page Restructure v2 — strict 5-stage dependency pipeline.

Each stage's output is locked before the next begins:

  Stage 1  Context Assembly      (understanding + outline + audit facts + competitor)
  Stage 2  Fix Evaluation        (Pass-1 LLM → locked fix decisions, NO content)
  Stage 3  Targeted Generation   (Pass-2 LLM, one call per approved fix)
  Stage 4  Deterministic Assembly + schema (NO LLM)
  Stage 5  Post-Generation Validation (re-audit via the EXACT ai_readiness fns)

Public entry: ``pipeline.generate_and_save(db, page_id)`` — re-exported by
``modules/content_generation/page_restructure_engine.py`` so the Celery task
import path is unchanged.
"""
