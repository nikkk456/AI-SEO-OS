"""
AI Visibility tracker — measured AI-engine citations.

Asks real AI answer engines the questions this business's buyers actually ask
and records who got cited. This is the ground-truth counterpart to the
on-page citability score: citability measures whether a page is READY to be
quoted; visibility measures whether AI engines actually KNOW and CITE the
site today.

Components:
  engines.py            — answer-engine adapters (Perplexity / OpenAI search / Tavily)
  query_builder.py      — builds the stable per-website query panel
  visibility_engine.py  — orchestrator: run panel → parse citations → aggregates
"""

from modules.ai_visibility.visibility_engine import AIVisibilityEngine

__all__ = ["AIVisibilityEngine"]
