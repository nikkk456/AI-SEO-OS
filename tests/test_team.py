"""
Team, roles and invitations — Phase 4 of AGENCY_MODE_BUILD_PLAN.md.

What these protect, in order of how much damage the failure does:

1. **Privilege escalation.** An `admin` must not be able to mint an `owner`
   (their own account or anyone's), because owner carries billing.
2. **An org that cannot be billed.** Removing or demoting the last owner leaves
   an organization nobody can pay for or delete, and nothing in the product can
   repair it.
3. **Seats given away free.** The cap has to hold at ACCEPTANCE, not just when
   the invite is sent — otherwise a 3-seat agency sends ten invites while it
   has room and ends up with ten members.
4. **Role boundaries.** A `strategist` does the work but must not manage people.
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select

from core.database.models import (
    OrgInvitation,
    OrgMember,
    Organization,
    ROLE_ADMIN,
    ROLE_CLIENT_VIEWER,
    ROLE_OWNER,
    ROLE_STRATEGIST,
)
from core.database.session import async_session_factory
from modules.agency import permissions
from tests.conftest import TEST_MARKER

HEAD = "Authorization"


def auth(token: str) -> dict:
    return {HEAD: f"Bearer {token}"}


async def _set_tier(org_id, tier: str) -> None:
    async with async_session_factory() as s:
        org = await s.get(Organization, org_id)
        org.plan_tier = tier
        org.subscription_status = "active"
        await s.commit()


async def _role_of(org_id, user_id) -> str | None:
    async with async_session_factory() as s:
        m = (await s.execute(
            select(OrgMember).where(
                OrgMember.org_id == org_id, OrgMember.user_id == user_id
            )
        )).scalar_one_or_none()
        return m.role if m else None


# ---------------------------------------------------------------------------
# The permission matrix itself
# ---------------------------------------------------------------------------

def test_client_viewer_has_no_write_capability():
    """This is what makes the portal safe to hand to an agency's customer."""
    write_caps = [
        permissions.CAP_MANAGE_SITES, permissions.CAP_RUN_ANALYSIS,
        permissions.CAP_GENERATE, permissions.CAP_MANAGE_CLIENTS,
        permissions.CAP_MANAGE_MEMBERS, permissions.CAP_MANAGE_BRANDING,
        permissions.CAP_BILLING, permissions.CAP_DELETE_ORG,
    ]
    for cap in write_caps:
        assert not permissions.can(ROLE_CLIENT_VIEWER, cap), f"client_viewer has {cap}"
    assert permissions.can(ROLE_CLIENT_VIEWER, permissions.CAP_VIEW)


def test_only_owner_holds_billing_and_delete():
    for role in (ROLE_ADMIN, ROLE_STRATEGIST, ROLE_CLIENT_VIEWER):
        assert not permissions.can(role, permissions.CAP_BILLING)
        assert not permissions.can(role, permissions.CAP_DELETE_ORG)
    assert permissions.can(ROLE_OWNER, permissions.CAP_BILLING)
    assert permissions.can(ROLE_OWNER, permissions.CAP_DELETE_ORG)


def test_strategist_works_but_does_not_manage_people():
    assert permissions.can(ROLE_STRATEGIST, permissions.CAP_GENERATE)
    assert permissions.can(ROLE_STRATEGIST, permissions.CAP_RUN_ANALYSIS)
    assert not permissions.can(ROLE_STRATEGIST, permissions.CAP_MANAGE_MEMBERS)


def test_admin_cannot_assign_owner():
    """The escalation path: admin makes themselves owner, then takes billing."""
    assert not permissions.can_assign(ROLE_ADMIN, ROLE_OWNER)
    assert permissions.can_assign(ROLE_OWNER, ROLE_OWNER)
    assert permissions.can_assign(ROLE_ADMIN, ROLE_STRATEGIST)
    assert not permissions.can_assign(ROLE_STRATEGIST, ROLE_STRATEGIST)


# ---------------------------------------------------------------------------
# Endpoint role enforcement
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_strategist_cannot_invite(client, agency):
    resp = await client.post(
        "/api/v1/agency/team/invites",
        headers=auth(agency["staff_token"]),
        json={"email": f"nope-{TEST_MARKER}@example.com", "role": "strategist"},
    )
    assert resp.status_code == 403
    assert resp.json()["detail"]["error"] == "insufficient_role"


@pytest.mark.asyncio
async def test_strategist_can_read_the_team(client, agency):
    """Seeing colleagues is not sensitive; hiding it just feels broken."""
    resp = await client.get("/api/v1/agency/team", headers=auth(agency["staff_token"]))
    assert resp.status_code == 200
    assert resp.json()["your_role"] == ROLE_STRATEGIST
    assert resp.json()["assignable_roles"] == []


@pytest.mark.asyncio
async def test_owner_sees_seat_usage(client, agency):
    resp = await client.get("/api/v1/agency/team", headers=auth(agency["owner_token"]))
    body = resp.json()
    assert body["seats"]["used"] == 2          # owner + strategist
    assert body["seats"]["limit"] == 3         # legacy `agency` tier == Studio
    assert body["seats"]["remaining"] == 1
    assert len(body["members"]) == 2


@pytest.mark.asyncio
async def test_non_agency_plan_cannot_reach_team(client, tenants):
    await _set_tier(tenants["a"]["org_id"], "pro")
    resp = await client.get("/api/v1/agency/team", headers=auth(tenants["a"]["token"]))
    assert resp.status_code == 403
    assert resp.json()["detail"]["error"] == "upgrade_required"


# ---------------------------------------------------------------------------
# Invitations
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_invite_stores_only_a_hash_of_the_token(client, agency):
    """A leaked DB dump must not be replayable into account access."""
    email = f"hash-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com"
    resp = await client.post(
        "/api/v1/agency/team/invites",
        headers=auth(agency["owner_token"]),
        json={"email": email, "role": "strategist"},
    )
    assert resp.status_code == 201, resp.text
    raw = resp.json()["accept_url"].split("token=")[1]

    async with async_session_factory() as s:
        inv = (await s.execute(
            select(OrgInvitation).where(OrgInvitation.email == email)
        )).scalar_one()
        assert inv.token_hash != raw
        assert raw not in inv.token_hash
        assert len(inv.token_hash) == 64      # sha256 hex


@pytest.mark.asyncio
async def test_admin_cannot_invite_an_owner(client, agency):
    """Escalation, blocked at the API and not merely hidden in the UI."""
    async with async_session_factory() as s:
        m = (await s.execute(
            select(OrgMember).where(
                OrgMember.org_id == agency["org_id"],
                OrgMember.user_id == agency["staff_id"],
            )
        )).scalar_one()
        m.role = ROLE_ADMIN
        await s.commit()

    resp = await client.post(
        "/api/v1/agency/team/invites",
        headers=auth(agency["staff_token"]),
        json={"email": f"owner2-{TEST_MARKER}@example.com", "role": "owner"},
    )
    assert resp.status_code == 422
    assert resp.json()["detail"]["error"] == "role_not_assignable"


@pytest.mark.asyncio
async def test_client_viewer_invite_requires_a_client_folder(client, agency):
    resp = await client.post(
        "/api/v1/agency/team/invites",
        headers=auth(agency["owner_token"]),
        json={"email": f"cv-{TEST_MARKER}@example.com", "role": "client_viewer"},
    )
    assert resp.status_code == 422
    assert resp.json()["detail"]["error"] == "client_required"


@pytest.mark.asyncio
async def test_accept_creates_the_account_and_signs_them_in(client, agency):
    email = f"newbie-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com"
    invite = await client.post(
        "/api/v1/agency/team/invites",
        headers=auth(agency["owner_token"]),
        json={"email": email, "role": "strategist"},
    )
    token = invite.json()["accept_url"].split("token=")[1]

    peek = await client.get(f"/api/v1/auth/invite?token={token}")
    assert peek.status_code == 200
    assert peek.json()["organization"] == "Brightwave Digital"
    assert peek.json()["needs_account"] is True

    accepted = await client.post(
        "/api/v1/auth/invite/accept",
        json={"token": token, "password": "JoinMe@2026"},
    )
    assert accepted.status_code == 200, accepted.text
    session = accepted.json()
    assert session["org"]["role"] == ROLE_STRATEGIST

    # The returned session must actually work, and see the agency's sites.
    me = await client.get("/api/v1/auth/me", headers=auth(session["token"]))
    assert me.status_code == 200
    assert {w["id"] for w in me.json()["websites"]} == {
        str(i) for i in agency["website_ids"]
    }


@pytest.mark.asyncio
async def test_an_invite_cannot_be_used_twice(client, agency):
    email = f"twice-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com"
    invite = await client.post(
        "/api/v1/agency/team/invites",
        headers=auth(agency["owner_token"]),
        json={"email": email, "role": "strategist"},
    )
    token = invite.json()["accept_url"].split("token=")[1]

    first = await client.post(
        "/api/v1/auth/invite/accept", json={"token": token, "password": "JoinMe@2026"}
    )
    assert first.status_code == 200
    second = await client.post(
        "/api/v1/auth/invite/accept", json={"token": token, "password": "JoinMe@2026"}
    )
    assert second.status_code == 422
    assert second.json()["detail"]["error"] == "already_accepted"


@pytest.mark.asyncio
async def test_a_bogus_token_reveals_nothing(client):
    resp = await client.get("/api/v1/auth/invite?token=totally-made-up")
    assert resp.status_code == 404
    assert "Brightwave" not in resp.text


# ---------------------------------------------------------------------------
# Seat caps
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_pending_invites_reserve_a_seat(client, agency):
    """Studio has 3 seats; the org already uses 2. One invite fills it, the
    second must be refused even though nobody has accepted yet."""
    first = await client.post(
        "/api/v1/agency/team/invites",
        headers=auth(agency["owner_token"]),
        json={"email": f"s1-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com",
              "role": "strategist"},
    )
    assert first.status_code == 201, first.text

    second = await client.post(
        "/api/v1/agency/team/invites",
        headers=auth(agency["owner_token"]),
        json={"email": f"s2-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com",
              "role": "strategist"},
    )
    assert second.status_code == 403, (
        "a pending invite did not reserve its seat — the org can overfill its plan"
    )
    assert second.json()["detail"]["error"] == "seat_limit_reached"


@pytest.mark.asyncio
async def test_client_viewers_are_free_and_unlimited(client, agency):
    """Charging for client logins would just make agencies share one password.

    The org is at its 3-seat cap, yet client-viewer invites must still work.
    """
    async with async_session_factory() as s:
        from core.database.models import Client
        folder = Client(org_id=agency["org_id"], name="Kapoor Jewellers")
        s.add(folder)
        await s.commit()
        client_id = str(folder.id)

    # Fill the staff cap first.
    await client.post(
        "/api/v1/agency/team/invites", headers=auth(agency["owner_token"]),
        json={"email": f"fill-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com",
              "role": "strategist"},
    )

    for n in range(3):
        resp = await client.post(
            "/api/v1/agency/team/invites",
            headers=auth(agency["owner_token"]),
            json={"email": f"cv{n}-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com",
                  "role": "client_viewer", "client_id": client_id},
        )
        assert resp.status_code == 201, (
            f"client viewer #{n} was blocked by the staff seat cap: {resp.text[:160]}"
        )

    team_resp = await client.get("/api/v1/agency/team", headers=auth(agency["owner_token"]))
    assert team_resp.json()["seats"]["used"] == 3, "client viewers consumed seats"


@pytest.mark.asyncio
async def test_seat_cap_is_enforced_at_acceptance_not_only_at_invite(client, agency):
    """The cap that actually matters.

    Two invites are minted while there is room, then the org is shrunk to a
    1-seat plan. The first acceptance must fail — checking only at invite time
    would let both through.
    """
    tokens = []
    for n in range(1):
        resp = await client.post(
            "/api/v1/agency/team/invites",
            headers=auth(agency["owner_token"]),
            json={"email": f"late{n}-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com",
                  "role": "strategist"},
        )
        assert resp.status_code == 201, resp.text
        tokens.append(resp.json()["accept_url"].split("token=")[1])

    # Plan downgrade after the invite was sent (or another member joined first).
    await _set_tier(agency["org_id"], "starter")   # 1 seat

    accepted = await client.post(
        "/api/v1/auth/invite/accept",
        json={"token": tokens[0], "password": "JoinMe@2026"},
    )
    assert accepted.status_code == 403, (
        "acceptance ignored the seat cap — an invite minted while there was "
        "room can be redeemed forever"
    )
    assert accepted.json()["detail"]["error"] == "seat_limit_reached"


# ---------------------------------------------------------------------------
# Role changes and removal
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_the_last_owner_cannot_be_demoted(client, agency):
    resp = await client.patch(
        f"/api/v1/agency/team/members/{agency['owner_id']}",
        headers=auth(agency["owner_token"]),
        json={"role": "strategist"},
    )
    assert resp.status_code == 422
    assert resp.json()["detail"]["error"] == "last_owner"
    assert await _role_of(agency["org_id"], agency["owner_id"]) == ROLE_OWNER


@pytest.mark.asyncio
async def test_the_last_owner_cannot_be_removed(client, agency):
    """Removing themselves is also blocked, so the same call covers both."""
    resp = await client.delete(
        f"/api/v1/agency/team/members/{agency['owner_id']}",
        headers=auth(agency["owner_token"]),
    )
    assert resp.status_code == 422
    assert await _role_of(agency["org_id"], agency["owner_id"]) == ROLE_OWNER


@pytest.mark.asyncio
async def test_ownership_can_be_transferred_then_the_old_owner_demoted(client, agency):
    """The legitimate path the 'last owner' rule must not block."""
    promote = await client.patch(
        f"/api/v1/agency/team/members/{agency['staff_id']}",
        headers=auth(agency["owner_token"]),
        json={"role": "owner"},
    )
    assert promote.status_code == 200, promote.text

    demote = await client.patch(
        f"/api/v1/agency/team/members/{agency['owner_id']}",
        headers=auth(agency["owner_token"]),
        json={"role": "admin"},
    )
    assert demote.status_code == 200, demote.text
    assert await _role_of(agency["org_id"], agency["owner_id"]) == ROLE_ADMIN


@pytest.mark.asyncio
async def test_owner_can_remove_a_colleague(client, agency):
    resp = await client.delete(
        f"/api/v1/agency/team/members/{agency['staff_id']}",
        headers=auth(agency["owner_token"]),
    )
    assert resp.status_code == 204
    assert await _role_of(agency["org_id"], agency["staff_id"]) is None


@pytest.mark.asyncio
async def test_removed_member_immediately_loses_access(client, agency):
    """The membership row is the grant, so removal must take effect at once —
    no cached session keeps them in."""
    before = await client.get(
        f"/api/v1/websites/{agency['website_ids'][0]}",
        headers=auth(agency["staff_token"]),
    )
    assert before.status_code == 200

    await client.delete(
        f"/api/v1/agency/team/members/{agency['staff_id']}",
        headers=auth(agency["owner_token"]),
    )

    after = await client.get(
        f"/api/v1/websites/{agency['website_ids'][0]}",
        headers=auth(agency["staff_token"]),
    )
    assert after.status_code == 404, (
        "a removed member kept access with their existing token"
    )


@pytest.mark.asyncio
async def test_cannot_touch_a_member_of_another_org(client, agency, tenants):
    """Cross-org: the member id is not a capability."""
    resp = await client.patch(
        f"/api/v1/agency/team/members/{tenants['a']['user_id']}",
        headers=auth(agency["owner_token"]),
        json={"role": "admin"},
    )
    assert resp.status_code == 422
    assert resp.json()["detail"]["error"] == "not_found"
    assert await _role_of(tenants["a"]["org_id"], tenants["a"]["user_id"]) == ROLE_OWNER


# ---------------------------------------------------------------------------
# Client viewer scoping — the client portal's security boundary
# ---------------------------------------------------------------------------

async def _make_client_viewer(client, agency, folder_name="Kapoor Jewellers"):
    """Invite + accept a client_viewer, returning (token, client_id, website_id).

    One of the agency's two sites is moved into the folder so the viewer has
    something of their own, and the other stays outside it.
    """
    from core.database.models import Client, Website

    async with async_session_factory() as s:
        folder = Client(org_id=agency["org_id"], name=folder_name)
        s.add(folder)
        await s.flush()
        site = await s.get(Website, agency["website_ids"][0])
        site.client_id = folder.id
        await s.commit()
        client_id, their_site = folder.id, site.id

    email = f"viewer-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com"
    invite = await client.post(
        "/api/v1/agency/team/invites",
        headers=auth(agency["owner_token"]),
        json={"email": email, "role": "client_viewer", "client_id": str(client_id)},
    )
    assert invite.status_code == 201, invite.text
    token = invite.json()["accept_url"].split("token=")[1]
    accepted = await client.post(
        "/api/v1/auth/invite/accept",
        json={"token": token, "password": "Viewer@2026"},
    )
    assert accepted.status_code == 200, accepted.text
    return accepted.json()["token"], client_id, their_site


@pytest.mark.asyncio
async def test_client_viewer_session_hides_other_clients_sites(client, agency):
    """The agency's other customers' DOMAIN NAMES are confidential.

    /me builds its website list directly instead of going through
    resolve_website, so the client scoping has to be repeated there — this is
    the test that catches it being forgotten.
    """
    viewer_token, _client_id, their_site = await _make_client_viewer(client, agency)

    me = await client.get("/api/v1/auth/me", headers=auth(viewer_token))
    assert me.status_code == 200, me.text
    returned = {w["id"] for w in me.json()["websites"]}

    assert returned == {str(their_site)}, (
        "a client viewer's session listed sites outside their own client folder"
    )


@pytest.mark.asyncio
async def test_client_viewer_cannot_open_another_clients_site(client, agency):
    viewer_token, _client_id, their_site = await _make_client_viewer(client, agency)
    other_site = agency["website_ids"][1]

    mine = await client.get(f"/api/v1/websites/{their_site}", headers=auth(viewer_token))
    assert mine.status_code == 200, mine.text

    theirs = await client.get(f"/api/v1/websites/{other_site}", headers=auth(viewer_token))
    assert theirs.status_code == 404, (
        "client viewer reached a site belonging to a different client"
    )


@pytest.mark.asyncio
async def test_client_viewer_cannot_write(client, agency):
    """Read-only is what makes the portal safe to hand out."""
    viewer_token, _client_id, their_site = await _make_client_viewer(client, agency)

    resp = await client.post(
        f"/api/v1/websites/{their_site}/resume", headers=auth(viewer_token)
    )
    assert resp.status_code in (403, 404), (
        f"client viewer triggered a pipeline action: {resp.status_code}"
    )

    invite = await client.post(
        "/api/v1/agency/team/invites",
        headers=auth(viewer_token),
        json={"email": f"x-{TEST_MARKER}@example.com", "role": "strategist"},
    )
    assert invite.status_code == 403


@pytest.mark.asyncio
async def test_client_viewer_only_sees_their_own_client_folder(client, agency):
    viewer_token, client_id, _site = await _make_client_viewer(client, agency)

    async with async_session_factory() as s:
        from core.database.models import Client
        s.add(Client(org_id=agency["org_id"], name="Nova Fitness"))
        await s.commit()

    resp = await client.get("/api/v1/agency/clients", headers=auth(viewer_token))
    assert resp.status_code == 200, resp.text
    names = [c["name"] for c in resp.json()["clients"]]
    assert names == ["Kapoor Jewellers"], (
        f"client viewer saw the agency's other clients: {names}"
    )


@pytest.mark.asyncio
async def test_client_viewer_is_refused_by_every_write_path(client, agency):
    """A sweep, not a sample.

    Read-only has to hold on EVERY mutating endpoint, including the ones that
    do not take a website_id (generation, restructure, GSC) and so never pass
    through resolve_website. Those were open until this was written.
    """
    viewer_token, _client_id, site = await _make_client_viewer(client, agency)
    h = auth(viewer_token)

    attempts = [
        ("POST",  f"/api/v1/websites/{site}/resume", None),
        ("POST",  f"/api/v1/websites/{site}/classify", None),
        ("POST",  f"/api/v1/websites/{site}/extract", None),
        ("POST",  f"/api/v1/websites/{site}/run-phase3", None),
        ("POST",  f"/api/v1/websites/{site}/content-calendar/rebuild", None),
        ("POST",  f"/api/v1/websites/{site}/ai-visibility/run", {}),
        ("POST",  f"/api/v1/content/drafts/{uuid.uuid4()}", None),
        ("POST",  f"/api/v1/page-restructure/{uuid.uuid4()}", None),
        ("POST",  "/api/v1/gsc/sync", None),
        ("DELETE", "/api/v1/gsc/disconnect", None),
    ]

    allowed = []
    for method, url, body in attempts:
        resp = await client.request(method, url, headers=h, json=body)
        # 403 read-only is the intent; 404 is acceptable where the resource is
        # also invisible. Anything else means the write went through.
        if resp.status_code not in (403, 404):
            allowed.append(f"{method} {url} -> {resp.status_code}")

    assert not allowed, (
        "a read-only client viewer reached these write endpoints:\n  "
        + "\n  ".join(allowed)
    )


# ---------------------------------------------------------------------------
# Adding a client's website — the agency's primary onboarding action
# ---------------------------------------------------------------------------
# This flow did not exist at first: "Add client" created a folder and nothing
# else, so an agency could not register a client site at all. The only path was
# the personal signup form, which asks for "your website".

@pytest.mark.asyncio
async def test_agency_can_add_a_client_site_and_it_queues_a_crawl(client, agency):
    from core.database.models import Client, CrawlJob, Website

    async with async_session_factory() as s:
        folder = Client(org_id=agency["org_id"], name="Ranil Group")
        s.add(folder)
        await s.commit()
        folder_id = str(folder.id)

    resp = await client.post(
        "/api/v1/agency/websites",
        headers=auth(agency["owner_token"]),
        json={"url": f"ranil-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test",
              "client_id": folder_id},
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["client_id"] == folder_id
    assert body["crawl_job_id"], "no crawl was queued — the site would never analyse"
    assert body["already_tracked"] is False

    async with async_session_factory() as s:
        site = await s.get(Website, uuid.UUID(body["website_id"]))
        assert site.org_id == agency["org_id"]
        assert site.client_id == uuid.UUID(folder_id)
        job = await s.get(CrawlJob, uuid.UUID(body["crawl_job_id"]))
        assert job is not None and job.org_id == agency["org_id"]


@pytest.mark.asyncio
async def test_adding_the_same_domain_twice_does_not_duplicate(client, agency):
    """A double click must not create a second row or burn a second slot."""
    domain = f"dupe-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test"
    first = await client.post(
        "/api/v1/agency/websites",
        headers=auth(agency["owner_token"]), json={"url": domain},
    )
    second = await client.post(
        "/api/v1/agency/websites",
        headers=auth(agency["owner_token"]), json={"url": domain},
    )
    assert first.status_code == 201 and second.status_code == 201
    assert second.json()["already_tracked"] is True
    assert second.json()["website_id"] == first.json()["website_id"]
    assert second.json()["crawl_job_id"] is None, "a duplicate add re-crawled"


@pytest.mark.asyncio
async def test_adding_a_site_respects_the_plan_cap(client, agency):
    """Studio allows 10 client sites; the 11th must be refused.

    The org stays on an AGENCY plan throughout — downgrading it to `starter`
    would trip the feature gate first and return `upgrade_required`, which
    proves nothing about the cap.
    """
    from core.database.models import Website

    await _set_tier(agency["org_id"], "agency_studio")   # 10 sites
    async with async_session_factory() as s:
        for n in range(8):   # fixture already has 2
            s.add(Website(
                domain=f"fill{n}-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test",
                root_url="https://fill.example", org_id=agency["org_id"],
            ))
        await s.commit()

    resp = await client.post(
        "/api/v1/agency/websites",
        headers=auth(agency["owner_token"]),
        json={"url": f"over-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test"},
    )
    assert resp.status_code == 403, resp.text
    detail = resp.json()["detail"]
    assert detail["error"] == "site_limit_reached"
    assert detail["limit"] == 10


@pytest.mark.asyncio
async def test_archiving_a_client_frees_a_slot_for_a_new_site(client, agency):
    """The promise the Clients screen makes, end to end."""
    from core.database.models import Client, Website

    await _set_tier(agency["org_id"], "agency_studio")
    async with async_session_factory() as s:
        folder = Client(org_id=agency["org_id"], name="Leaving Co")
        s.add(folder)
        await s.flush()
        for n in range(8):
            s.add(Website(
                domain=f"pack{n}-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test",
                root_url="https://pack.example", org_id=agency["org_id"],
                client_id=folder.id,
            ))
        await s.commit()
        folder_id = str(folder.id)

    blocked = await client.post(
        "/api/v1/agency/websites", headers=auth(agency["owner_token"]),
        json={"url": f"new-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test"},
    )
    assert blocked.status_code == 403

    archived = await client.post(
        f"/api/v1/agency/clients/{folder_id}/archive",
        headers=auth(agency["owner_token"]),
    )
    assert archived.status_code == 200, archived.text

    allowed = await client.post(
        "/api/v1/agency/websites", headers=auth(agency["owner_token"]),
        json={"url": f"new-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test"},
    )
    assert allowed.status_code == 201, (
        "archiving a client did not free a slot — the Clients screen says it does"
    )


@pytest.mark.asyncio
async def test_a_strategist_cannot_add_client_sites(client, agency):
    """Adding a site spends crawl + LLM budget, so it needs manage_sites."""
    resp = await client.post(
        "/api/v1/agency/websites",
        headers=auth(agency["staff_token"]),
        json={"url": f"nope-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test"},
    )
    assert resp.status_code == 403
    assert resp.json()["detail"]["error"] == "insufficient_role"


@pytest.mark.asyncio
async def test_cannot_add_a_site_to_another_orgs_client(client, agency, tenants):
    from core.database.models import Client

    async with async_session_factory() as s:
        foreign = Client(org_id=tenants["a"]["org_id"], name="Someone else's client")
        s.add(foreign)
        await s.commit()
        foreign_id = str(foreign.id)

    resp = await client.post(
        "/api/v1/agency/websites",
        headers=auth(agency["owner_token"]),
        json={"url": f"x-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test",
              "client_id": foreign_id},
    )
    assert resp.status_code == 422
    assert resp.json()["detail"]["error"] == "not_found"


@pytest.mark.asyncio
async def test_cannot_add_a_site_to_an_archived_client(client, agency):
    """Their sites would not count toward the cap, so this would be a free slot."""
    from core.database.models import Client
    from datetime import datetime, timezone

    async with async_session_factory() as s:
        folder = Client(org_id=agency["org_id"], name="Gone Away",
                        archived_at=datetime.now(timezone.utc))
        s.add(folder)
        await s.commit()
        folder_id = str(folder.id)

    resp = await client.post(
        "/api/v1/agency/websites",
        headers=auth(agency["owner_token"]),
        json={"url": f"arch-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test",
              "client_id": folder_id},
    )
    assert resp.status_code == 422
    assert resp.json()["detail"]["error"] == "client_archived"


@pytest.mark.asyncio
async def test_two_orgs_may_track_the_same_domain(client, agency, tenants):
    """Different accounts routinely audit the same site.

    An agency taking over a client from another agency must be able to add a
    domain someone else already analyses. The old UNIQUE(domain, user_id)
    constraint made that a 500 whenever the same PERSON was involved in both.
    """
    domain = f"shared-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test"

    mine = await client.post(
        "/api/v1/agency/websites",
        headers=auth(agency["owner_token"]), json={"url": domain},
    )
    assert mine.status_code == 201, mine.text

    # The other tenant registers the very same domain in their own account.
    async with async_session_factory() as s:
        from core.database.models import Website
        s.add(Website(
            domain=domain, root_url=f"https://{domain}",
            org_id=tenants["a"]["org_id"], user_id=tenants["a"]["user_id"],
        ))
        await s.commit()   # must NOT raise

    async with async_session_factory() as s:
        from core.database.models import Website
        rows = (await s.execute(
            select(Website.org_id).where(Website.domain == domain)
        )).scalars().all()
    assert len(rows) == 2, "the same domain could not be held by two accounts"
    assert len(set(rows)) == 2


@pytest.mark.asyncio
async def test_one_person_can_hold_a_domain_in_two_of_their_orgs(agency, tenants):
    """The exact case the old (domain, user_id) constraint broke.

    A customer invited into an agency is one PERSON in two organizations. If
    both track the same domain, `user_id` is identical on both rows.
    """
    from core.database.models import Website

    domain = f"person-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test"
    same_person = tenants["a"]["user_id"]

    async with async_session_factory() as s:
        s.add(Website(domain=domain, root_url=f"https://{domain}",
                      org_id=tenants["a"]["org_id"], user_id=same_person))
        s.add(Website(domain=domain, root_url=f"https://{domain}",
                      org_id=agency["org_id"], user_id=same_person))
        await s.commit()   # would violate UNIQUE(domain, user_id)

    async with async_session_factory() as s:
        n = len((await s.execute(
            select(Website.id).where(Website.domain == domain)
        )).all())
    assert n == 2
