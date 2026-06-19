"""
Tier entitlements — the single source of truth for "what can this account do".

The product has a freemium ladder:

    free   → AEO + Citability scores + top issues (teaser). Crawl + analysis only.
    audit  → ₹1499/mo "Audit": full audit, all pages, Zone Matrix, citation
             gaps, AI Visibility report, PDF report download. No generation.
    starter/pro/agency → full product (generation, roadmap, monitoring, ...).
             Public names: pro = "Growth", agency = "PRO" (custom-priced).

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
    # AI Visibility split into two gates: free accounts may *view* the measured
    # diagnostic (are AI engines citing you?) as a conversion hook, but the
    # "how to fix it" action plan + manual re-runs stay paid (audit+).
    "ai_visibility_view": "free",
    "ai_visibility": "audit",
    "exports": "audit",      # PDF report download
    # Full product (rank 2+) — the "cure", not just the diagnosis.
    "intelligence": "audit",   # pre-computed data, no extra cost to show
    "strategy": "starter",
    "calendar": "starter",
    "generation": "starter",  # fix generation + article generation CTAs
    "competitor": "starter",
    "monitoring": "starter",  # continuous monitoring + weekly re-crawls
    # Manual re-crawl / re-analyse trigger. Starter (and below) only get the
    # automatic background re-crawl cadence — the on-demand button is a Pro+
    # benefit. Gated on the API endpoint AND hidden in the UI.
    "manual_recrawl": "pro",
}

# ---------------------------------------------------------------------------
# Quantitative per-tier caps (NOT boolean features).
# ---------------------------------------------------------------------------
# How many content recommendation items each surface returns: validated content
# gaps (Gap Analysis tab), SEO blog recommendations (SEO Strategy tab) and the
# gap-plan roadmap (Content Schedule). None = unlimited. Starter and the
# diagnostic tiers below it get the entry-level slice; the full set is a Pro+
# benefit. Mirrored in Frontend/.../featureTiers.ts — keep both in sync.
RECOMMENDATION_LIMITS: dict[str, int | None] = {
    "free": 3,
    "audit": 3,
    "starter": 3,
    "pro": 5,
    "agency": None,
}

# How many distinct websites a user may register/crawl. Enforced server-side in
# the website-submit endpoint (the security boundary). Mirrored in featureTiers.ts.
# Single-site for everything below Agency; the "manage multiple client sites"
# benefit is exclusive to the Agency (public name: "PRO") custom tier.
WEBSITE_LIMITS: dict[str, int] = {
    "free": 1,
    "audit": 1,
    "starter": 1,
    "pro": 1,
    "agency": 10,
}

# Max pages crawled per site, by tier. None = uncapped. The `free` tier is
# handled at the call site via settings.free_tier_max_pages (a much smaller
# teaser cap), so it is intentionally absent here. Mirrors the public pricing.
PAGE_LIMITS: dict[str, int | None] = {
    "audit": 500,
    "starter": 500,
    "pro": 1500,
    "agency": 2000,
}

# How many distinct pages a user may AI-restructure. Starter is read-only beyond
# this cap; Pro+ unlimited. Tiers below Starter can't restructure at all (the
# `generation` feature gate blocks them) so they resolve to 0. Mirrored in FE.
PAGE_RESTRUCTURE_LIMITS: dict[str, int | None] = {
    "starter": 2,
    "pro": 5,
    "agency": None,
}

# How many on-demand manual re-crawls a user's tier may trigger over the lifetime
# of a website. Manual re-crawl is gated to Pro+ via the `manual_recrawl` feature,
# so tiers below Pro never reach the cap (they resolve to 0). Pro gets a single
# on-demand re-crawl; Agency is uncapped. None = unlimited. The automatic 14-day
# background re-crawl is unaffected by this cap. Mirrored in featureTiers.ts.
RECRAWL_LIMITS: dict[str, int | None] = {
    "pro": 1,
    "agency": None,
}

# Admin callers (require_feature returns None for admin tokens) are never capped.
_ADMIN_UNLIMITED_WEBSITES = 1_000_000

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


def recommendation_limit(user) -> int | None:
    """Max recommendation items this user's tier may see (None = unlimited).

    `user is None` means an admin token (require_feature resolves admins to None);
    admins are never capped. Used to slice validated gaps / SEO recommendations /
    gap-plan roadmap server-side so a lower tier can never receive more than its
    plan allows — the limit is enforced here, not just hidden in the UI.
    """
    if user is None:
        return None
    return RECOMMENDATION_LIMITS.get(effective_tier(user), None)


def website_limit(user) -> int:
    """How many websites this user's tier may register. Admins (None) unlimited."""
    if user is None:
        return _ADMIN_UNLIMITED_WEBSITES
    return WEBSITE_LIMITS.get(effective_tier(user), 1)


def page_limit(user) -> int | None:
    """Crawl page cap for this user's tier (None = uncapped). Admins (None user)
    are uncapped. `free` returns None here — the free crawl cap is applied at the
    call site via settings.free_tier_max_pages, so resolve free separately."""
    if user is None:
        return None
    return PAGE_LIMITS.get(effective_tier(user))


def page_restructure_limit(user) -> int | None:
    """Max pages this user's tier may AI-restructure (None = unlimited).
    Admins (None user) unlimited; tiers that can't restructure resolve to 0."""
    if user is None:
        return None
    return PAGE_RESTRUCTURE_LIMITS.get(effective_tier(user), 0)


def recrawl_limit(user) -> int | None:
    """Lifetime cap on manual re-crawls for this user's tier (None = unlimited).
    Admins (None user) unlimited; tiers without manual re-crawl resolve to 0."""
    if user is None:
        return None
    return RECRAWL_LIMITS.get(effective_tier(user), 0)
