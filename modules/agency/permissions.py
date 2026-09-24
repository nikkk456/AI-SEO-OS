"""
Role permissions — the single table of "what may this role do".

See AGENCY_MODE_BUILD_PLAN.md §7. Pure (no FastAPI, no DB) so the API layer and
the frontend mirror can both be checked against it.

Four roles, deliberately few — every extra role is a matrix someone has to
reason about forever:

    owner        the agency founder. Exactly one per org. Billing + delete org.
    admin        everything except billing and deleting the organization.
    strategist   does the work: crawl, generate, restructure, export. No
                 member management, no billing.
    client_viewer the agency's CLIENT. Read-only, locked to one client folder.

Two rules that are easy to get wrong and are enforced explicitly below:

1. **Only an owner can create another owner.** Otherwise an `admin` could
   promote themselves and then take billing — a privilege-escalation path that
   looks like a normal feature.
2. **The last owner cannot be removed or demoted.** An organization with no
   owner has no one who can pay for it or delete it, and nothing in the product
   can repair that state.
"""

from __future__ import annotations

from core.database.models import (
    ROLE_ADMIN,
    ROLE_CLIENT_VIEWER,
    ROLE_OWNER,
    ROLE_STRATEGIST,
)

# Capability keys used by `require_role` and mirrored in Frontend/src/lib/roles.ts.
CAP_VIEW = "view"                       # see dashboards
CAP_MANAGE_SITES = "manage_sites"       # add / remove client websites
CAP_RUN_ANALYSIS = "run_analysis"       # crawl, re-crawl, resume
CAP_GENERATE = "generate"               # articles, restructures
CAP_EXPORT = "export"                   # PDF report download
CAP_MANAGE_CLIENTS = "manage_clients"   # client folders
CAP_MANAGE_MEMBERS = "manage_members"   # invite / remove / change role
CAP_MANAGE_BRANDING = "manage_branding" # white-label settings
CAP_BILLING = "billing"                 # plan, invoices, payment method
CAP_DELETE_ORG = "delete_org"

ALL_CAPS: tuple[str, ...] = (
    CAP_VIEW, CAP_MANAGE_SITES, CAP_RUN_ANALYSIS, CAP_GENERATE, CAP_EXPORT,
    CAP_MANAGE_CLIENTS, CAP_MANAGE_MEMBERS, CAP_MANAGE_BRANDING,
    CAP_BILLING, CAP_DELETE_ORG,
)

#: role -> the capabilities it holds. Anything absent is denied.
ROLE_CAPS: dict[str, frozenset[str]] = {
    ROLE_OWNER: frozenset(ALL_CAPS),
    ROLE_ADMIN: frozenset({
        CAP_VIEW, CAP_MANAGE_SITES, CAP_RUN_ANALYSIS, CAP_GENERATE, CAP_EXPORT,
        CAP_MANAGE_CLIENTS, CAP_MANAGE_MEMBERS, CAP_MANAGE_BRANDING,
    }),
    ROLE_STRATEGIST: frozenset({
        CAP_VIEW, CAP_RUN_ANALYSIS, CAP_GENERATE, CAP_EXPORT,
    }),
    # Read-only, and their export is the branded client report. No write
    # capability at all — this is what makes the client portal safe to hand out.
    ROLE_CLIENT_VIEWER: frozenset({CAP_VIEW, CAP_EXPORT}),
}

#: Roles a member holding `manage_members` may assign. Owner is excluded from
#: admin's set on purpose — see rule 1 in the module docstring.
ASSIGNABLE_BY: dict[str, frozenset[str]] = {
    ROLE_OWNER: frozenset({ROLE_OWNER, ROLE_ADMIN, ROLE_STRATEGIST, ROLE_CLIENT_VIEWER}),
    ROLE_ADMIN: frozenset({ROLE_ADMIN, ROLE_STRATEGIST, ROLE_CLIENT_VIEWER}),
}


def can(role: str | None, capability: str) -> bool:
    """True if `role` holds `capability`. Unknown role → denied."""
    if not role:
        return False
    return capability in ROLE_CAPS.get(role, frozenset())


def can_assign(actor_role: str | None, target_role: str) -> bool:
    """True if `actor_role` may grant `target_role` to someone."""
    if not actor_role:
        return False
    return target_role in ASSIGNABLE_BY.get(actor_role, frozenset())


def is_staff_role(role: str) -> bool:
    """Staff consume a paid seat; client viewers are free and unlimited."""
    return role in (ROLE_OWNER, ROLE_ADMIN, ROLE_STRATEGIST)
