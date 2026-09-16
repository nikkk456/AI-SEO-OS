"""
Tier entitlements — the single source of truth for "what can this account do".

The product has a freemium ladder:

    free   → AEO + Citability scores + top issues (teaser). Crawl + analysis only.
    audit  → ₹1499/mo "Audit": full audit, all pages, Zone Matrix, citation
             gaps, AI Visibility report, PDF report download. No generation.
    starter/pro → full product (generation, roadmap, monitoring, ...).
             Public names: pro = "Growth".
    agency_studio / agency_pro / agency_network → multi-client agency plans.
             Public names: "Studio" / "Agency" / "Network".
             See AGENCY_MODE_BUILD_PLAN.md §12.

This module is intentionally pure (no FastAPI, no DB) so both the API layer and
the Celery worker can import it cheaply. The FastAPI gate lives in
apps/api/access.py; the pipeline gate lives in apps/worker/pipeline_state.py —
both call the helpers here.

Two shapes of API
-----------------
`*_for_tier(tier)` is canonical: entitlements are a property of the PLAN, and
the plan now lives on the organization (agency mode). Prefer these.

`*(user)` wrappers are retained because the worker and a few legacy call sites
only hold a User. They read `users.plan_tier`, which is dual-written from the
org by modules/accounts/orgs.set_plan(), so they agree — until Migration C
drops the user copy, at which point the wrappers go with it.
"""

from __future__ import annotations

# Higher rank = more access. `free` users sign up with subscription_status="active"
# and plan_tier="free" so they resolve to rank 0 (not locked out of free features).
#
# `agency` is a LEGACY id that predates the three-slab agency pricing. Accounts
# still carrying it resolve at Studio level. It is not sellable any more; it
# exists so an existing row keeps working. Do not use it for anything new.
TIER_RANK: dict[str, int] = {
    "free": 0,
    "audit": 1,
    "starter": 2,
    "pro": 3,
    "agency": 4,            # legacy alias ≈ agency_studio
    "agency_studio": 4,
    "agency_pro": 5,
    "agency_network": 6,
}

#: The agency slabs, in ascending order. Used wherever "is this an agency plan"
#: is a *pricing* question (seat limits, pooled quotas, concurrency) — never to
#: branch business logic on org kind. See AGENCY_MODE_BUILD_PLAN.md §17 rule 3.
AGENCY_TIERS: tuple[str, ...] = ("agency", "agency_studio", "agency_pro", "agency_network")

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
    # ---- Agency-only surfaces (AGENCY_MODE_BUILD_PLAN.md §10) ----
    "agency_portfolio": "agency_studio",   # portfolio view + attention feed
    "clients": "agency_studio",            # client folders
    "team": "agency_studio",               # members + invites
    "white_label": "agency_studio",        # logo + accent + branded PDF
    "client_portal": "agency_studio",      # invite a client as read-only viewer
    "pitch_mode": "agency_studio",         # prospect audits
    "bulk_actions": "agency_pro",          # multi-site re-crawl / export
    "benchmarking": "agency_pro",          # cross-client comparison
    "api_access": "agency_pro",            # read-only API (full on network)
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
    "agency_studio": None,
    "agency_pro": None,
    "agency_network": None,
}

# How many distinct websites an ORGANIZATION may register/crawl. Enforced
# server-side in the website-submit endpoint (the security boundary). Mirrored
# in featureTiers.ts. Single-site for everything below the agency slabs — the
# "manage multiple client sites" benefit is what the agency plans sell.
# Pitch-mode sites are excluded from the count (they are prospects, not clients).
WEBSITE_LIMITS: dict[str, int] = {
    "free": 1,
    "audit": 1,
    "starter": 1,
    "pro": 1,
    "agency": 10,
    "agency_studio": 10,
    "agency_pro": 25,
    "agency_network": 60,
}

# Max pages crawled per site, by tier. None = uncapped. The `free` tier is
# handled at the call site via settings.free_tier_max_pages (a much smaller
# teaser cap), so it is intentionally absent here. Mirrors the public pricing.
PAGE_LIMITS: dict[str, int | None] = {
    "audit": 500,
    "starter": 500,
    "pro": 1500,
    "agency": 2000,
    "agency_studio": 1500,
    "agency_pro": 2500,
    "agency_network": 5000,
}

# How many staff members an organization may have. Client viewers are NOT
# counted — they are free and unlimited, because charging for them would just
# make agencies share one password. See AGENCY_MODE_BUILD_PLAN.md §8.
# None = unlimited. Non-agency plans are single-seat.
SEAT_LIMITS: dict[str, int | None] = {
    "free": 1,
    "audit": 1,
    "starter": 1,
    "pro": 1,
    "agency": 3,
    "agency_studio": 3,
    "agency_pro": 10,
    "agency_network": None,
}

# How many crawls one organization may have in flight at once. Stops an agency
# firing 60 re-crawls from starving every other tenant — the jobs still all run,
# they are just paced. Enforced by the Redis semaphore in Phase 8.
# See AGENCY_MODE_BUILD_PLAN.md §11.
CONCURRENT_CRAWL_LIMITS: dict[str, int] = {
    "free": 1,
    "audit": 1,
    "starter": 1,
    "pro": 2,
    "agency": 2,
    "agency_studio": 2,
    "agency_pro": 4,
    "agency_network": 8,
}

# ---------------------------------------------------------------------------
# Pooled monthly quotas — shared across ALL of an organization's clients.
# ---------------------------------------------------------------------------
# This is what makes "40 AI articles a month across all your sites" work: the
# counter is per (org, period, metric), not per website. None = unlimited.
#
# Always check-and-increment BEFORE enqueuing work (modules/billing/quotas.py).
# Incrementing afterwards lets a burst of concurrent requests all pass the check
# and blow straight through the cap.
QUOTA_ARTICLES = "articles"
QUOTA_MANUAL_RECRAWLS = "manual_recrawls"
QUOTA_PITCH_AUDITS = "pitch_audits"
QUOTA_AIV_RUNS = "aiv_runs"
QUOTA_PAGE_RESTRUCTURES = "page_restructures"

ALL_QUOTAS: tuple[str, ...] = (
    QUOTA_ARTICLES,
    QUOTA_MANUAL_RECRAWLS,
    QUOTA_PITCH_AUDITS,
    QUOTA_AIV_RUNS,
    QUOTA_PAGE_RESTRUCTURES,
)

#: tier → metric → monthly allowance (None = unlimited, absent = 0/not allowed).
#: Non-agency tiers keep their existing per-website caps (PAGE_RESTRUCTURE_LIMITS,
#: RECRAWL_LIMITS) and are deliberately not pooled — pooling is an agency benefit.
MONTHLY_QUOTAS: dict[str, dict[str, int | None]] = {
    "agency_studio": {
        QUOTA_ARTICLES: 40,
        QUOTA_MANUAL_RECRAWLS: 20,
        QUOTA_PITCH_AUDITS: 3,
        QUOTA_AIV_RUNS: 10,
        QUOTA_PAGE_RESTRUCTURES: 20,
    },
    "agency_pro": {
        QUOTA_ARTICLES: 120,
        QUOTA_MANUAL_RECRAWLS: 75,
        QUOTA_PITCH_AUDITS: 15,
        QUOTA_AIV_RUNS: 50,
        QUOTA_PAGE_RESTRUCTURES: 60,
    },
    "agency_network": {
        QUOTA_ARTICLES: 350,
        QUOTA_MANUAL_RECRAWLS: None,
        QUOTA_PITCH_AUDITS: None,
        QUOTA_AIV_RUNS: None,
        QUOTA_PAGE_RESTRUCTURES: None,
    },
}
# Legacy `agency` rows behave as Studio.
MONTHLY_QUOTAS["agency"] = MONTHLY_QUOTAS["agency_studio"]

# How many distinct pages a user may AI-restructure. Starter is read-only beyond
# this cap; Pro+ unlimited. Tiers below Starter can't restructure at all (the
# `generation` feature gate blocks them) so they resolve to 0. Mirrored in FE.
# Agency slabs use the POOLED quota above instead of this per-site cap.
PAGE_RESTRUCTURE_LIMITS: dict[str, int | None] = {
    "starter": 2,
    "pro": 5,
    "agency": None,
    "agency_studio": None,
    "agency_pro": None,
    "agency_network": None,
}

# How many on-demand manual re-crawls a user's tier may trigger over the lifetime
# of a website. Manual re-crawl is gated to Pro+ via the `manual_recrawl` feature,
# so tiers below Pro never reach the cap (they resolve to 0). Pro gets a single
# on-demand re-crawl; agency slabs are governed by the pooled monthly quota
# instead. None = unlimited. The automatic 14-day background re-crawl is
# unaffected by this cap. Mirrored in featureTiers.ts.
RECRAWL_LIMITS: dict[str, int | None] = {
    "pro": 1,
    "agency": None,
    "agency_studio": None,
    "agency_pro": None,
    "agency_network": None,
}

# Admin callers (the gate resolves admin sessions to tier "admin") are never capped.
ADMIN_TIER = "admin"
_ADMIN_UNLIMITED_WEBSITES = 1_000_000

# Subscription statuses that grant a paid tier its access. Free accounts are
# stored as active/free, so they pass this too and resolve to the free tier.
_GRANTING_STATUSES = {"active"}


# ---------------------------------------------------------------------------
# Tier resolution
# ---------------------------------------------------------------------------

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
    """Effective tier for a User ORM object (sync or async-loaded).

    Reads the dual-written `users` copy. Prefer the organization's plan via
    `AccessContext.tier` where you have it — this exists for the worker and
    other places that only hold a User.
    """
    return resolve_tier(getattr(user, "plan_tier", None),
                        getattr(user, "subscription_status", None))


def org_tier(org) -> str:
    """Effective tier for an Organization ORM object."""
    return resolve_tier(getattr(org, "plan_tier", None),
                        getattr(org, "subscription_status", None))


def tier_rank(tier: str) -> int:
    return TIER_RANK.get(tier, 0)


def is_agency_tier(tier: str) -> bool:
    """True for any of the multi-client agency plans (pricing question only)."""
    return tier in AGENCY_TIERS


# ---------------------------------------------------------------------------
# Canonical, tier-based accessors
# ---------------------------------------------------------------------------

def has_feature_for_tier(tier: str, feature: str) -> bool:
    """True if `tier` meets the feature's minimum. Admin passes everything."""
    if tier == ADMIN_TIER:
        return True
    required = FEATURE_MIN_TIER.get(feature, "free")
    return tier_rank(tier) >= tier_rank(required)


def recommendation_limit_for_tier(tier: str) -> int | None:
    if tier == ADMIN_TIER:
        return None
    return RECOMMENDATION_LIMITS.get(tier)


def website_limit_for_tier(tier: str) -> int:
    if tier == ADMIN_TIER:
        return _ADMIN_UNLIMITED_WEBSITES
    return WEBSITE_LIMITS.get(tier, 1)


def page_limit_for_tier(tier: str) -> int | None:
    """Crawl page cap (None = uncapped). `free` returns None here — the free
    crawl cap is applied at the call site via settings.free_tier_max_pages."""
    if tier == ADMIN_TIER:
        return None
    return PAGE_LIMITS.get(tier)


def seat_limit_for_tier(tier: str) -> int | None:
    """Staff seats allowed (None = unlimited). Client viewers never count."""
    if tier == ADMIN_TIER:
        return None
    return SEAT_LIMITS.get(tier, 1)


def concurrent_crawl_limit_for_tier(tier: str) -> int:
    if tier == ADMIN_TIER:
        return 1_000
    return CONCURRENT_CRAWL_LIMITS.get(tier, 1)


def page_restructure_limit_for_tier(tier: str) -> int | None:
    if tier == ADMIN_TIER:
        return None
    return PAGE_RESTRUCTURE_LIMITS.get(tier, 0)


def recrawl_limit_for_tier(tier: str) -> int | None:
    if tier == ADMIN_TIER:
        return None
    return RECRAWL_LIMITS.get(tier, 0)


def monthly_quota_for_tier(tier: str, metric: str) -> int | None:
    """Pooled monthly allowance for `metric` (None = unlimited).

    Returns None for any tier without a pooled-quota table: non-agency plans are
    governed by their per-website caps instead, so pooling must not also apply
    or they would be limited twice.
    """
    if tier == ADMIN_TIER:
        return None
    table = MONTHLY_QUOTAS.get(tier)
    if table is None:
        return None
    return table.get(metric, 0)


def has_pooled_quotas(tier: str) -> bool:
    """True if this tier's usage is governed by the pooled monthly counters."""
    return tier in MONTHLY_QUOTAS


# ---------------------------------------------------------------------------
# User-taking wrappers (transitional — see the module docstring)
# ---------------------------------------------------------------------------
# `user is None` means an admin caller; admins are never capped.

def has_feature(user, feature: str) -> bool:
    if user is None:
        return True
    return has_feature_for_tier(effective_tier(user), feature)


def recommendation_limit(user) -> int | None:
    if user is None:
        return None
    return recommendation_limit_for_tier(effective_tier(user))


def website_limit(user) -> int:
    if user is None:
        return _ADMIN_UNLIMITED_WEBSITES
    return website_limit_for_tier(effective_tier(user))


def page_limit(user) -> int | None:
    if user is None:
        return None
    return page_limit_for_tier(effective_tier(user))


def page_restructure_limit(user) -> int | None:
    if user is None:
        return None
    return page_restructure_limit_for_tier(effective_tier(user))


def recrawl_limit(user) -> int | None:
    if user is None:
        return None
    return recrawl_limit_for_tier(effective_tier(user))
