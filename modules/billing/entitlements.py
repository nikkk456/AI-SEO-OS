"""
Tier entitlements — the single source of truth for "what can this account do".

The product has a freemium ladder:

    free   → AEO + Citability scores + top issues (teaser). Crawl + analysis only.
    audit  → ₹1999/mo "Audit Unlock": full audit, all pages, Zone Matrix,
             citation gaps, AI Visibility report, PDF/CSV export. No generation.
    starter/pro/agency → full product (generation, roadmap, monitoring, ...).

This module is intentionally pure (no FastAPI, no DB) so both the API layer and
the Celery worker can import it cheaply. The FastAPI `require_feature` dependency
lives in apps/api/routes/auth.py; the pipeline gate lives in
apps/worker/pipeline_state.py — both call the helpers here.
"""

from __future__ import annotations

# Higher rank = more access. `free` users sign up with subscription_status="active"
# and plan_tier="free" so they resolve to rank 0 (not locked out of free features).
TIER_RANK: dict[str, int] = {
    "free": 0,
    "audit": 1,
    "starter": 2,
    "pro": 3,
    "agency": 4,
}

# Minimum tier required for each gated feature key. Anything not listed is "free".
FEATURE_MIN_TIER: dict[str, str] = {
    # Audit Unlock (rank 1) surface — the diagnostic dashboard.
    "audit_full": "audit",   # full ai-readiness payload (vs free teaser subset)
    "authority": "audit",    # Zone Matrix
    "gaps_view": "audit",    # Citation Gaps (view only)
    "ai_visibility": "audit",
    "exports": "audit",      # PDF / CSV
    # Full product (rank 2+) — the "cure", not just the diagnosis.
    "intelligence": "starter",
    "strategy": "starter",
    "calendar": "starter",
    "generation": "starter",  # fix generation + article generation CTAs
    "competitor": "starter",
    "monitoring": "starter",  # continuous monitoring + weekly re-crawls
}

# Subscription statuses that grant a paid tier its access. Free accounts are
# stored as active/free, so they pass this too and resolve to the free tier.
_GRANTING_STATUSES = {"active"}


def resolve_tier(plan_tier: str | None, subscription_status: str | None) -> str:
    """Effective tier from raw (plan_tier, subscription_status). Pure.

    A paid tier only counts while the subscription is active; a lapsed/pending
    paid account falls back to `free` (keeps the teaser, loses the unlock).
    """
    tier = (plan_tier or "free").strip().lower()
    if tier not in TIER_RANK or tier == "free":
        return "free"
    if subscription_status in _GRANTING_STATUSES:
        return tier
    return "free"


def effective_tier(user) -> str:
    """Effective tier for a User ORM object (sync or async-loaded)."""
    return resolve_tier(getattr(user, "plan_tier", None),
                        getattr(user, "subscription_status", None))


def tier_rank(tier: str) -> int:
    return TIER_RANK.get(tier, 0)


def has_feature(user, feature: str) -> bool:
    """True if the user's effective tier meets the feature's minimum tier."""
    required = FEATURE_MIN_TIER.get(feature, "free")
    return tier_rank(effective_tier(user)) >= tier_rank(required)
