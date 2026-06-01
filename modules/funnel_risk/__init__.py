"""
Funnel Risk (spec Module 7) — Phase 3 AEO/GEO.

Cross-references funnel_stage (TOFU/MOFU/BOFU) with zero_click_risk and
citability_score to flag pages that are losing clicks AND failing to be cited.
"""
from .analyzer import FunnelRiskAnalyzer

__all__ = ["FunnelRiskAnalyzer"]
