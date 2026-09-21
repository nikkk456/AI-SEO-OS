"""
The UI must gate on the ORGANIZATION, never on the user row.

This bug shipped three times in three different places, so it gets a build
guard rather than another round of discipline:

  1. the route paywall (`isActive`) — a paid agency was shown "Activate your
     account" after Razorpay had captured ₹29,499;
  2. the dashboard tab locks — an agency's own client site showed "Unlock my
     Strategy — ₹3,299/mo" for analysis the agency had already paid for;
  3. `recommendationLimit` — a paying agency was capped at the free allowance.

All three had the same cause. Billing belongs to the organization, and an
agency's plan is deliberately NOT mirrored onto its members' user rows
(modules/accounts/orgs.set_plan): `users` holds one plan, and mirroring would
overwrite a member's own personal tier. So `users.plan_tier` reads as "free"
for every agency, and anything gating on it locks the customer out of what
they bought.

The entitlement helpers in featureTiers.ts therefore take a TIER, obtained
from `sessionTier(user, org)`. These tests fail the build if a call site goes
back to passing a user, or if the helper signatures quietly change back.

Python tests for TypeScript are unusual, but this suite is where the build
gate lives, and the rule they protect is a billing rule, not a styling one.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

FRONTEND = Path("Frontend/AI-SEO-OS/src")
HELPERS = FRONTEND / "lib" / "featureTiers.ts"

#: Entitlement helpers that decide what a session may see or do.
GATES = ("canAccess", "canAccessTab", "isFree", "recommendationLimit")

#: Wrapping the user in sessionTier() is the CORRECT call — it resolves the org
#: first. Only a bare user row is wrong.
ALLOWED_PREFIXES = ("sessionTier(", "orgTier(")
BANNED_ARGUMENTS = ("currentUser", "user", "props.user", "u")


def _sources() -> list[Path]:
    files = [p for p in FRONTEND.rglob("*.ts")] + [p for p in FRONTEND.rglob("*.tsx")]
    return [p for p in files if p != HELPERS]


def test_the_frontend_exists_where_we_think_it_does():
    """Stops every other test here from passing vacuously."""
    assert HELPERS.is_file(), f"{HELPERS} not found — did the frontend move?"
    assert len(_sources()) > 20, "found almost no frontend sources to scan"


def test_no_gate_is_handed_the_user_row():
    offenders: list[str] = []
    pattern = re.compile(rf"\b({'|'.join(GATES)})\(\s*([^),]+)")
    for path in _sources():
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            for match in pattern.finditer(line):
                gate, first_arg = match.group(1), match.group(2).strip()
                if first_arg.startswith(ALLOWED_PREFIXES):
                    continue
                if first_arg in BANNED_ARGUMENTS:
                    offenders.append(f"{path}:{lineno}  {gate}({first_arg}…)")
    assert not offenders, (
        "these gate on the USER row, which reads 'free' for every agency — "
        "pass sessionTier(currentUser, org) instead:\n  " + "\n  ".join(offenders)
    )


@pytest.mark.parametrize("gate", GATES)
def test_the_gates_take_a_tier(gate: str):
    """If a helper goes back to accepting a user, the guard above stops working."""
    source = HELPERS.read_text(encoding="utf-8")
    signature = re.search(rf"export function {gate}\(([^)]*)\)", source, re.S)
    assert signature, f"{gate} is gone from featureTiers.ts"
    params = signature.group(1)
    assert "AuthUser" not in params, (
        f"{gate}() accepts a user again — that is the shape that caused a paid "
        f"agency to be shown upsells. It must take a Tier."
    )


def test_session_tier_prefers_the_organization():
    source = HELPERS.read_text(encoding="utf-8")
    body = re.search(r"export function sessionTier\([^)]*\)[^{]*\{(.*?)\n\}", source, re.S)
    assert body, "sessionTier() is missing — the single definition of what a session may see"
    body = body.group(1)
    org_line = body.index("orgTier")
    user_line = body.index("effectiveTier")
    assert org_line < user_line, (
        "sessionTier() must consult the ORGANIZATION first; the user row is a "
        "fallback for accounts that have no org"
    )
