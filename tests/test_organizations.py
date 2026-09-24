"""
Organization layer guards — Phase 1 of AGENCY_MODE_BUILD_PLAN.md.

What these prove, in order of how much they matter:

  1. One login can reach MANY websites. This is the capability the whole
     agency product rests on, and the thing the pre-org code could not do —
     /me and /login called scalar_one_or_none() on the user's websites and
     raised the moment an account had two.
  2. Membership, not the token, is what grants access. A forged `org` claim
     must degrade to "sees nothing", never to "sees someone else's org".
  3. Colleagues in the same org see the same sites; strangers still see none.
  4. The dual-write keeps `users` and `organizations` in agreement, because a
     disagreement means entitlement checks give different answers depending on
     which copy they happen to read.
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select

from core.database.models import Organization, OrgMember, User, Website
from core.database.session import async_session_factory
from tests.conftest import TEST_MARKER, make_token


# ---------------------------------------------------------------------------
# The core capability
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_one_login_reaches_every_website_in_its_org(client, agency):
    """The whole point of agency mode: one token, many client sites."""
    token = agency["owner_token"]
    assert len(agency["website_ids"]) == 2

    for website_id in agency["website_ids"]:
        resp = await client.get(
            f"/api/v1/websites/{website_id}",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert resp.status_code == 200, (
            f"agency owner could not read their own client site: {resp.text}"
        )


@pytest.mark.asyncio
async def test_me_returns_all_websites_and_the_org(client, agency):
    """/me used to raise on a second website. It must now list them all."""
    resp = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {agency['owner_token']}"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()

    assert body["org"]["id"] == str(agency["org_id"])
    assert body["org"]["kind"] == "agency"
    assert body["org"]["role"] == "owner"

    returned = {w["id"] for w in body["websites"]}
    assert returned == {str(i) for i in agency["website_ids"]}

    # The deprecated single-site field must still be present and coherent, or
    # the previous frontend build breaks on deploy.
    assert body["website_id"] in returned


@pytest.mark.asyncio
async def test_colleague_in_same_org_sees_the_same_sites(client, agency):
    """A second staff member reaches the org's sites without owning any row."""
    for website_id in agency["website_ids"]:
        resp = await client.get(
            f"/api/v1/websites/{website_id}",
            headers={"Authorization": f"Bearer {agency['staff_token']}"},
        )
        assert resp.status_code == 200, (
            f"colleague denied access to an org site: {resp.text}"
        )


# ---------------------------------------------------------------------------
# The token is not authorisation
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_forged_org_claim_grants_nothing(client, tenants, agency):
    """A token naming an org the user is not a member of must not grant access.

    The `org` claim only *selects* which membership to load. If this ever
    regressed, anyone could mint access to any organization by editing a claim.
    """
    outsider = tenants["a"]["user_id"]
    forged = make_token(outsider, agency["org_id"])

    for website_id in agency["website_ids"]:
        resp = await client.get(
            f"/api/v1/websites/{website_id}",
            headers={"Authorization": f"Bearer {forged}"},
        )
        assert resp.status_code == 404, (
            f"forged org claim reached another org's website: {resp.status_code}"
        )


@pytest.mark.asyncio
async def test_forged_org_claim_falls_back_to_own_org(client, tenants, agency):
    """The forged claim must not lock the user out of their OWN data either —
    it is ignored, not treated as a hard failure."""
    user_id = tenants["a"]["user_id"]
    own_site = tenants["a"]["website_id"]
    forged = make_token(user_id, agency["org_id"])

    resp = await client.get(
        f"/api/v1/websites/{own_site}",
        headers={"Authorization": f"Bearer {forged}"},
    )
    assert resp.status_code == 200, resp.text


@pytest.mark.asyncio
async def test_forged_org_claim_does_not_inherit_tier_or_role(tenants, agency):
    """The subtle half of the forged-claim risk, asserted directly on _load_org.

    Website *visibility* is re-derived from the user's own memberships, so a
    trusted-claim bug does not leak site data — which is exactly why it could
    hide. But the resolved org also supplies `ctx.tier`, `ctx.role` and
    `ctx.client_id`. Trusting the claim would therefore let a caller inherit
    another organization's PLAN TIER (entitlement escalation) and ROLE (a
    client_viewer escaping its client-folder scoping) without ever touching a
    foreign website.

    Asserted at the unit level because no endpoint consumes ctx.tier yet —
    Phase 2 makes it the entitlement source, and this test is what stops the
    hole opening on that day.
    """
    from apps.api.access import _load_org

    async with async_session_factory() as s:
        outsider = (await s.execute(
            select(User).where(User.id == tenants["a"]["user_id"])
        )).scalar_one()

        org, member = await _load_org(s, outsider, str(agency["org_id"]))

        assert org is not None, "user was locked out of their own org"
        assert org.id != agency["org_id"], (
            "the org claim was TRUSTED — caller inherited another org's "
            "plan tier and role"
        )
        assert org.id == tenants["a"]["org_id"]
        assert member is not None and member.user_id == outsider.id


@pytest.mark.asyncio
async def test_agency_cannot_reach_an_unrelated_tenant(client, tenants, agency):
    """Cross-org isolation still holds now that visibility is membership-based."""
    resp = await client.get(
        f"/api/v1/websites/{tenants['a']['website_id']}",
        headers={"Authorization": f"Bearer {agency['owner_token']}"},
    )
    assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Backfill + dual-write integrity
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_every_real_user_belongs_to_at_least_one_org():
    """The backfill's post-condition, asserted against the live database.

    A user with NO membership silently loses access to everything once the
    legacy `user_id` arm is removed in Migration C.

    This originally asserted *exactly* one, which was true before invitations
    existed. It is not any more: a customer invited into an agency legitimately
    belongs to two — their own account and the agency. Zero is still a bug.
    """
    async with async_session_factory() as s:
        users = (await s.execute(select(User.id, User.email))).all()
        orphans = []
        for user_id, email in users:
            n = len((await s.execute(
                select(OrgMember.id).where(OrgMember.user_id == user_id)
            )).all())
            if n == 0:
                orphans.append(email)

    assert not orphans, (
        "These users belong to no organization at all:\n  " + "\n  ".join(orphans)
    )


@pytest.mark.asyncio
async def test_no_website_is_orphaned_from_an_org():
    """Every website must belong to an org, or it becomes unreachable once the
    transitional `user_id` fallback is dropped."""
    async with async_session_factory() as s:
        orphans = (await s.execute(
            select(Website.id, Website.domain).where(Website.org_id.is_(None))
        )).all()

    assert not orphans, (
        "Websites with no org_id (unreachable after Migration C):\n  "
        + "\n  ".join(f"{d} ({i})" for i, d in orphans)
    )


@pytest.mark.asyncio
async def test_personal_org_and_user_billing_state_agree():
    """The dual-write invariant, scoped to PERSONAL orgs.

    While both copies exist they must say the same thing, or `entitlements`
    gives a different answer depending on which one the caller read.

    Only personal orgs are checked, and `set_plan` only mirrors those. `users`
    has room for exactly one plan, so mirroring an AGENCY's plan onto its
    members would overwrite each member's own account tier — invite a Starter
    customer into a Network agency and their personal account silently becomes
    Network wherever `effective_tier(user)` is still read.
    """
    async with async_session_factory() as s:
        rows = (await s.execute(
            select(
                User.email, User.plan_tier, User.subscription_status,
                Organization.plan_tier, Organization.subscription_status,
            )
            .join(OrgMember, OrgMember.user_id == User.id)
            .join(Organization, Organization.id == OrgMember.org_id)
            .where(Organization.kind == "personal")
        )).all()

    drift = [
        f"{email}: user=({u_tier},{u_status}) org=({o_tier},{o_status})"
        for email, u_tier, u_status, o_tier, o_status in rows
        if (u_tier or "free") != (o_tier or "free") or u_status != o_status
    ]
    assert not drift, "user/organization billing state has drifted:\n  " + "\n  ".join(drift)


# ---------------------------------------------------------------------------
# Helpers behave
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_ensure_personal_org_is_idempotent(tenants):
    """Calling it twice must not create a second organization."""
    from modules.accounts import orgs as org_store

    user_id = tenants["a"]["user_id"]
    async with async_session_factory() as s:
        user = (await s.execute(select(User).where(User.id == user_id))).scalar_one()
        first = await org_store.ensure_personal_org(s, user)
        second = await org_store.ensure_personal_org(s, user)
        await s.commit()
        assert first.id == second.id

        count = len((await s.execute(
            select(OrgMember.id).where(OrgMember.user_id == user_id)
        )).all())
        assert count == 1


@pytest.mark.asyncio
async def test_unique_slug_does_not_collide():
    """Two organizations with the same display name must get distinct slugs."""
    from modules.accounts import orgs as org_store

    async with async_session_factory() as s:
        name = f"Acme {TEST_MARKER}"
        a = await org_store.unique_slug(s, name)
        org = Organization(
            name=name, slug=a, kind="personal", subscription_status="active"
        )
        s.add(org)
        await s.flush()
        b = await org_store.unique_slug(s, name)
        assert a != b, "second organization reused an existing slug"
        await s.rollback()


@pytest.mark.asyncio
async def test_set_plan_writes_both_copies(tenants):
    """set_plan is the only sanctioned way to change billing state."""
    from modules.accounts import orgs as org_store

    org_id = tenants["a"]["org_id"]
    user_id = tenants["a"]["user_id"]

    async with async_session_factory() as s:
        org = (await s.execute(
            select(Organization).where(Organization.id == org_id)
        )).scalar_one()
        await org_store.set_plan(s, org, plan_tier="pro", subscription_status="active")
        await s.commit()

    async with async_session_factory() as s:
        org = (await s.execute(
            select(Organization).where(Organization.id == org_id)
        )).scalar_one()
        user = (await s.execute(select(User).where(User.id == user_id))).scalar_one()
        assert org.plan_tier == "pro"
        assert user.plan_tier == "pro", "user copy was not mirrored — the two will drift"
        assert user.subscription_status == "active"


@pytest.mark.asyncio
async def test_unknown_website_id_is_404_not_500(client, tenants):
    """A random UUID must be indistinguishable from someone else's website."""
    resp = await client.get(
        f"/api/v1/websites/{uuid.uuid4()}",
        headers={"Authorization": f"Bearer {tenants['a']['token']}"},
    )
    assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Multi-org membership
# ---------------------------------------------------------------------------
# A person can belong to more than one organization: their own account plus any
# agency that invited them. Before this was handled they were silently dropped
# into whichever org was OLDEST — a customer invited into an agency always
# landed back on their personal dashboard with no way to reach the agency.

@pytest.mark.asyncio
async def test_me_lists_every_org_the_user_belongs_to(client, tenants, agency):
    """Join tenant A's owner to the agency, then check /me reports both."""
    from core.database.models import OrgMember, ROLE_STRATEGIST

    async with async_session_factory() as s:
        s.add(OrgMember(
            org_id=agency["org_id"], user_id=tenants["a"]["user_id"],
            role=ROLE_STRATEGIST, status="active",
        ))
        await s.commit()

    resp = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {tenants['a']['token']}"},
    )
    assert resp.status_code == 200, resp.text
    names = {o["name"] for o in resp.json()["orgs"]}
    assert "Brightwave Digital" in names
    assert len(names) == 2


@pytest.mark.asyncio
async def test_me_honours_the_org_named_by_the_token(client, tenants, agency):
    """The active org follows the token, not creation order.

    Without this the session always reverted to the oldest org, so switching
    workspace could never stick.
    """
    from core.database.models import OrgMember, ROLE_STRATEGIST

    async with async_session_factory() as s:
        s.add(OrgMember(
            org_id=agency["org_id"], user_id=tenants["a"]["user_id"],
            role=ROLE_STRATEGIST, status="active",
        ))
        await s.commit()

    agency_token = make_token(tenants["a"]["user_id"], agency["org_id"])
    resp = await client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {agency_token}"}
    )
    body = resp.json()
    assert body["org"]["id"] == str(agency["org_id"])
    assert body["org"]["role"] == "strategist"
    # …and it shows that org's sites, not the personal one's.
    assert {w["id"] for w in body["websites"]} == {
        str(i) for i in agency["website_ids"]
    }


@pytest.mark.asyncio
async def test_switch_org_issues_a_token_for_the_new_org(client, tenants, agency):
    from core.database.models import OrgMember, ROLE_STRATEGIST

    async with async_session_factory() as s:
        s.add(OrgMember(
            org_id=agency["org_id"], user_id=tenants["a"]["user_id"],
            role=ROLE_STRATEGIST, status="active",
        ))
        await s.commit()

    resp = await client.post(
        "/api/v1/auth/switch-org",
        headers={"Authorization": f"Bearer {tenants['a']['token']}"},
        json={"org_id": str(agency["org_id"])},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["org"]["id"] == str(agency["org_id"])

    # The returned token must actually act in the new org.
    follow_up = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {resp.json()['token']}"},
    )
    assert follow_up.json()["org"]["id"] == str(agency["org_id"])


@pytest.mark.asyncio
async def test_cannot_switch_into_an_org_you_do_not_belong_to(client, tenants, agency):
    """Naming an org is not the same as being allowed into it."""
    resp = await client.post(
        "/api/v1/auth/switch-org",
        headers={"Authorization": f"Bearer {tenants['a']['token']}"},
        json={"org_id": str(agency["org_id"])},
    )
    assert resp.status_code == 404

    # And the session is unchanged.
    me = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {tenants['a']['token']}"},
    )
    assert me.json()["org"]["id"] == str(tenants["a"]["org_id"])
