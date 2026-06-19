"""
Entity Optimization (spec Module 3) — Phase 3 AEO/GEO.

Three layers:
  1. EntityGapAnalyzer  — LLM finds missing/weak entities for the business type
  2. BrandEntityPlanner — LLM produces prioritised brand-entity strengthening actions
  3. build_homepage_org_schema — rule-based JSON-LD using Business Analysis + crawl data
"""
from .gap_analyzer import EntityGapAnalyzer
from .brand_planner import BrandEntityPlanner
from .org_schema import build_homepage_org_schema

__all__ = ["EntityGapAnalyzer", "BrandEntityPlanner", "build_homepage_org_schema"]
