# AGENCY MODE — Build Plan & System Architecture

> **Version:** 1.3
> **Written:** 2026-09-16
> **Status:** IN PROGRESS — see the Progress Log below
> **Branch target:** `AEO-GEO`
> **Siblings:** `ARCHITECTURE_BUILD_PLAN.md`, `ARTICLE_GENERATION_BUILD_PLAN.md`, `PRODUCT_DOCUMENT.md`

---

## ⏱ PROGRESS LOG — read this first

**This section is the handover.** If you are picking this work up in a fresh
session with no prior context, this table plus §17 (implementation rules) tells
you exactly where things stand. **Update it at the end of every phase.**

| Phase | Name | Status | Completed |
|---|---|---|---|
| **0** | Tenant isolation hardening 🔴 security | ✅ **DONE** | 2026-09-16 |
| **1** | Organization layer | ✅ **DONE** | 2026-09-16 |
| **2** | Entitlements v2 | ✅ **DONE** | 2026-09-16 |
| **3** | Agency shell + portfolio UI | ✅ **DONE** | 2026-09-16 |
| **4** | Team, roles, invites | ✅ **DONE** | 2026-09-18 |
| **5** | Client folders + client portal | ✅ **DONE** | 2026-09-18 |
| **6** | White-labelling | ✅ **DONE** | 2026-09-19 |
| **7** | Billing — 3 agency slabs + add-ons | ✅ **DONE** | 2026-09-20 |
| **8** | Bulk actions, Pitch Mode, queue fairness | 🟡 **In progress** — 8a queue fairness ✅ | 8a: 2026-09-25 |
| **9** | Scale hardening | ⬜ Not started | — |

### Decisions already locked (do not re-litigate)

1. **Universal Organization layer** — every account gets an org, existing users
   backfilled into a personal one-member org. Never branch on "is this an
   agency"; branch on plan tier or role. (§3)
2. **Read-only white-labelled client portal** — the agency's clients get their
   own logins. Client viewers are **free and unlimited**, they do not consume
   paid seats. (§8)
3. **White-label = logo + accent colour + PDF branding only.** No custom domains
   in v1. (§9)
4. **Pricing by client sites with seats bundled** — Studio ₹24,999 / Agency
   ₹49,999 / Network ₹99,999 per month, ex-GST. (§12)

### How to verify the work so far

```sh
./scripts/run_tests.sh              # full suite — must be green
docker compose exec api alembic current
```

---

### ✅ Phase 0 — Tenant isolation hardening (done 2026-09-16)

**What it fixed.** A live IDOR. Before this, `strategy.py`, `ai_readiness.py`
and `entity_optimization.py` served any `website_id` from the URL with no
ownership check, and **nine endpoints in `websites.py` had no authentication at
all** — `GET /summary`, `/intelligence`, `/topics`, `/crawl-jobs`,
`/pipeline-status`, `/entity-optimization` and the `POST /classify`,
`/extract`, `/resume` triggers were reachable by anyone on the internet holding
a website UUID. The frontend was calling six of them with no token, which is
why it went unnoticed.

**What was built.**

- **`apps/api/access.py`** (new) — the single gate. `AccessContext`,
  `WebsiteScope`, `resolve_website(feature=..., write=...)`,
  `visible_websites()`, `require_context()`. Admin-session bypass preserved.
  Cross-tenant access returns **404, never 403**, so a caller can never confirm
  a foreign website exists.
- **All 30 client-facing `{website_id}` endpoints converted** across
  `websites.py`, `strategy.py`, `ai_readiness.py`, `entity_optimization.py`,
  `content_calendar.py`, `ai_visibility.py`, `reports.py`. No route module
  queries `Website` by primary key any more. The 16 `/api/v1/admin/...` routes
  are deliberately exempt — they have their own TOTP-backed session auth.
- **`noload("*")` on the gate's website query.** `Website` declares
  `lazy="selectin"` on `pages`/`entities`/`topics`/`crawl_jobs`, so a naive
  `select(Website)` would eagerly load every page of the site on every guarded
  request. This made the new code *faster* than what it replaced.
- **`tests/` harness created** (was empty) — `conftest.py` with two isolated
  throwaway tenants, plus `scripts/run_tests.sh`.
- **`tests/test_tenant_isolation.py`** — six tests, four of them guards:
  1. AST guard — fails the build if any route takes `website_id` without
     `Depends(resolve_website(...))`.
  2. Grep guard — bans the `Website.id == website_id` lookup pattern in routes.
  3. Live sweep — auto-discovers every `{website_id}` route from the OpenAPI
     schema, calls each with tenant A's token and tenant B's website id,
     asserts 404 on all of them.
  4. Discovery guard — fails if the sweep finds < 25 routes, so it can never
     pass vacuously.
  Plus: own-website-still-reachable (stops "return 404 for everything" passing)
  and previously-public-endpoints-now-401.
- **Frontend: 10 calls in `lib/api.ts` now send the bearer token** (they sent
  none). Without this the dashboard would have broken on the backend change.

**Verified, not assumed.** The guards were proven by deliberately removing the
gate from one endpoint — three of the six tests failed, naming the exact
function and the fix. Restored, suite green (6/6). Live checks against the
running stack: all previously-public endpoints now return 401; a real customer
reading another real customer's website gets 404 on every route while their own
site still returns 200. Frontend `tsc -b` clean.

**One behaviour worth knowing.** The tier gate runs *before* the ownership
lookup, so a caller on a plan that lacks a feature gets `403 upgrade_required`
rather than 404 — even for a website they don't own. That is intentional and
leak-free: the 403 is identical whether or not the target website exists, so it
reveals nothing. (The test fixtures use `plan_tier="agency"` precisely so they
pass every feature gate and reach the ownership check.)

**Carried into Phase 1.** `gsc.py` and `content_generation.py` were *not*
leaking — they derive the website from the user via a local `_get_website(user)`
helper. But that helper hard-codes the one-website-per-user assumption and
must move to the org model in Phase 1. Same for `auth.py`'s `/me` and `/login`,
which call `scalar_one_or_none()` on the user's websites and will break the
moment an account has two.

---

### ✅ Phase 1 — Organization layer (done 2026-09-16)

**What it delivers.** One login can now reach many websites. That is the
capability the entire agency product rests on, and the previous code could not
do it — `/me` and `/login` called `scalar_one_or_none()` on the user's websites
and raised the moment an account had two.

**Migration** — `0a9e5d3c71bf_organization_layer.py`, expand + backfill in one
idempotent step.

- New tables: `organizations`, `org_members`, `clients`, `org_invitations`,
  `org_usage_counters`.
- New columns: `websites.org_id / client_id / is_pitch`,
  `subscriptions.org_id`, `crawl_jobs.org_id`.
- Backfill: every existing user got a personal org with themselves as owner;
  their websites, subscriptions and crawl jobs were pointed at it.
- **Verified on the real dev database:** 6 users → 6 orgs → 6 owner
  memberships, **0 websites / subscriptions / crawl jobs left without an
  `org_id`**. Re-running the backfill created 0 extra orgs (idempotent).
  `downgrade` was executed and left all 6 users, 6 websites and 13
  subscriptions intact (the §13 rollback promise, tested rather than asserted).

**Application layer.**

- `modules/accounts/orgs.py` — `create_org_for_user`, `ensure_personal_org`,
  `primary_org`, `membership`, `staff_seat_count`, `unique_slug`, and
  `set_plan` (the *only* sanctioned way to change billing state, because it
  writes the org and mirrors the user copy; assigning either directly makes the
  two drift).
- `apps/api/access.py` — visibility is now organization membership. The change
  landed entirely inside `_visible_website_predicate()` and `_load_org()`;
  **not one route call site changed**, which is exactly what Phase 0's single
  gate was built to make possible. `client_viewer` scoping to a single client
  folder is already implemented here, so Phase 5 is UI and invites only.
- JWT gained an `org` claim; `/me` and `/login` return `org` + `websites` and
  keep the deprecated `website_id` so the old frontend survives the deploy.
- Signup (both paths), `submit_website`, billing activation and the auto-recrawl
  sweep all create/attach the org. Website caps now count **per org** and
  exclude pitch-mode sites.
- Frontend: `Org`, `OrgWebsite`, `OrgBranding`, `OrgRole` types; `AuthContext`
  exposes `org` and `websites`. `tsc -b` clean.

**Two bugs found by trying to break it.**

1. *A guard that did not guard.* Injecting a "trust the `org` claim" regression
   did **not** fail the suite. Website visibility is re-derived from the user's
   own memberships, so no site data leaked — but the resolved org also supplies
   `ctx.tier`, `ctx.role` and `ctx.client_id`, so trusting the claim would let a
   caller inherit **another organization's plan tier and role**. A test was
   added at the `_load_org` level (`test_forged_org_claim_does_not_inherit_tier_or_role`)
   and now fails on that regression. This matters most in Phase 2, which makes
   `ctx.tier` the entitlement source.
2. *Foreign claim wiped the caller's own context.* `_load_org` returned
   `(None, None)` for a valid-but-foreign org claim instead of falling back to
   the user's default org — safe, but it silently stripped their role and plan,
   and contradicted its own docstring. Now: the claim is a preference filtered
   by `OrgMember.user_id`, and an unmatched claim falls back.

**Also verified live:** a real backfilled customer's `/me` returns their org,
role `owner` and their website; a fresh signup creates org + owner membership +
org-linked website and issues a token carrying the `org` claim.

**Test suite: 20 passing** (6 isolation + 14 organization).

**Known wart, not introduced here:** `apps/api/main.py` calls
`Base.metadata.create_all` on startup. With `--reload` it created the five new
tables from the models *before* alembic ran, so the migration found them
already present (its idempotency guards handled it, and it still added the
columns `create_all` cannot). This silently drifts the schema away from the
migration history and should be removed in Phase 9.

**Carried into Phase 2.** `gsc.py` and `content_generation.py` still use a local
`_get_website(user)` that assumes one website per user — they must move to the
org model. `resolve_website(feature=...)` still gates on `has_feature(ctx.user)`
rather than `ctx.tier`; Phase 2 switches it to the org and deletes the user
fallback.

---

### ✅ Phase 2 — Entitlements v2 (done 2026-09-16)

**What it delivers.** Entitlements are now a property of the **organization**,
and the three agency slabs exist as real tiers with real caps and real pooled
quotas.

**Why the org and not the user.** An agency's staff member has no plan of their
own. Reading entitlements from their user row would judge a strategist at a
Network-tier agency on whatever their personal row happened to say — and a
newly invited member's row would say nothing at all. `ctx.tier` now comes from
`organizations.plan_tier`, with the user copy kept only as a fallback for
pre-org accounts (it goes in Migration C).

**Tier ladder.** `agency_studio` (4) · `agency_pro` (5) · `agency_network` (6).
The old `agency` id is retained as a legacy alias at Studio level so existing
rows keep resolving — it is not sellable.

**New tables of record in `entitlements.py`:** `SEAT_LIMITS` (client viewers
excluded — they are free), `CONCURRENT_CRAWL_LIMITS` (Phase 8's fairness cap),
`MONTHLY_QUOTAS` (pooled), plus agency entries in every existing limit map and
nine agency-only feature keys.

**`modules/billing/quotas.py`** — pooled monthly counters, the thing that makes
"40 articles a month across all your sites" true. `reserve()` is a single
`INSERT … ON CONFLICT DO UPDATE … WHERE used + n <= limit`, so Postgres
serialises the check and the increment together.

**The concurrency test earned its place.** Swapping `reserve()` for the naive
read-then-write that everyone writes first, **all 20 concurrent callers got
quota against a cap of 3**. On a real agency plan that is 20 article
generations billed instead of 3. The atomic version grants exactly 3.

`release()` refunds only work that provably never started (an enqueue that
raised) — never a task that failed after running, or a retry loop becomes an
unbounded bill.

**Call sites migrated** to `*_for_tier(scope.tier)`: `strategy.py` (10),
`content_calendar.py`, `ai_readiness.py`, `ai_visibility.py`, `websites.py`.
The re-crawl page cap no longer looks up `websites.user_id` to find a tier —
on an agency account that column is not the payer.

**Phase 1's two stragglers fixed.** `gsc.py` and `content_generation.py` used
`scalar_one_or_none()` on `Website.user_id`, which **raises** once an account
owns two sites — immediate on any agency account. Both now call
`orgs.default_website()` (oldest non-pitch site in the org, deterministic).
They should take an explicit `website_id` once the Phase 3 site switcher lands.

**Worker.** `pipeline_state.select_user_for_website` now reads the org's plan
instead of joining through `websites.user_id`. Verified live: cricheroes→free,
cricfight→starter, suraasa→audit, eazelead→pro.

**Billing config.** Six new Razorpay plan settings + `_PLAN_SETTING` entries
and `VALID_TIERS` for the slabs. **Plans still need creating in the Razorpay
dashboard at GROSS (incl. 18% GST) amounts** — Phase 7 depends on that.

**Frontend mirrored.** `featureTiers.ts` gains the slabs, `SEAT_LIMITS`,
`MONTHLY_QUOTAS`, `isAgencyTier()` and `orgTier()` (preferred over the now
deprecated `effectiveTier(user)`). `plans.ts` gains the three slabs with
`perSiteCost()`, `AGENCY_PLANS` and `STANDARD_PLANS`. Studio is self-serve at
signup; Agency and Network route to the contact form. `tsc -b` clean.

**Verified live on real customers:** free → `/authority` 403, `/summary` 200;
audit → `/authority` 200 but `/seo-strategy` 403; pro → all 200. Exactly the
ladder, now resolved from the org.

**Test suite: 39 passing** (6 isolation + 14 organization + 19 entitlements).

**Carried into Phase 3.** Nothing is *calling* `quotas.reserve()` yet — the
generation, re-crawl, AI-visibility and restructure endpoints get wired to it
when their agency surfaces land (Phases 3 and 8). The table-integrity tests
stop a tier being silently absent from a limit map in the meantime.

---

### ✅ Phase 3 — Agency shell + portfolio UI (done 2026-09-16)

**What it delivers.** The agency's home screen. One login, every client site,
ranked by what needs attention today — and a click into the existing dashboard
scoped to any of them.

**The design constraint was performance, not layout.** §16 asks for 60 sites in
under 500ms. The obvious implementation loops the websites and fetches each
one's score, crawl, gaps and visibility — five queries per site, **300 round
trips** for a Network agency, degrading silently as customers grow.
`modules/agency/portfolio.py` instead issues a fixed **five bulk queries**
regardless of site count, using `ROW_NUMBER()` windows to pull each site's
latest *and* previous snapshot in one pass for the trend delta.

`test_portfolio_query_count_is_constant` pins this. Injecting the natural N+1
into one fetcher, it failed with **"query count grew from 6 to 34 as sites went
2 to 30"** — naming the regression precisely. 60 sites currently build in ~40ms.

**Backend.** `GET /api/v1/agency/portfolio | /usage | /clients`. None of them
takes an org id — the server decides scope from the session, so there is no id
in the URL for anyone to change. `require_agency(feature)` gates on the org's
plan; a `client_viewer` is pinned to their own client folder here too, because
these endpoints aggregate across sites and so never pass through
`resolve_website`. That also means the isolation sweep does not cover them, so
they have their own cross-tenant tests.

**The attention feed** (§10.2) derives five alert kinds — `score_drop`,
`crawl_failed`, `stale`, `no_citations`, `never_analysed` — ranked by severity.
Pitch sites are excluded: a prospect audit going stale is not work to action.

**Frontend.** `AgencyPage` at `/agency`, `PortfolioTable` (sortable, nulls
always last — an unanalysed site is not "the worst score"), `AttentionFeed`
(capped at 5, expandable — a 60-item feed is the same as no feed), `StatStrip`,
and `SiteSwitcher` in the topbar with a filter above 8 sites.

`/agency/site/:websiteId` reuses `DashboardPage` unchanged; it now reads an
optional route param and falls back to `/me` on `/dashboard`. The breadcrumb's
first crumb returns to the portfolio in agency context.

**Everything reuses the existing shell** — `DashboardShell`, `Sidebar`,
`ContentTopbar`, `shellTheme`, and only `--shell-*` / `--surface-*` tokens. No
new colours, no new component library (rule 4). Phase 6's white-labelling will
therefore re-theme all of it by overriding five accent variables.

**Verified live** against a seeded Brightwave Digital agency (2 clients, 3
sites incl. one pitch): `/me` returns the org + all 3 sites; the portfolio
reports `total_sites: 2` with `pitch_sites: 1` — the prospect audit correctly
does **not** consume a paid client slot; limits read 25 sites / 10 seats for
`agency_pro`; usage meters show the right pooled quotas. A single-site `pro`
account gets 403 "Agency features require an agency plan" on all three
endpoints. Demo data removed afterwards; DB back to 6 users / 6 orgs / 0
orphans.

**Test suite: 48 passing** (6 isolation + 14 organization + 19 entitlements +
9 portfolio).

**Carried into Phase 4.** The Clients and Team tabs render an explanatory
placeholder — the folders and invites they describe are Phases 5 and 4.
`quotas.reserve()` still has no callers.

#### Phase 3 follow-up — found by opening it in a real browser

Phase 3 was first verified only through the API and `tsc`. When the user tried
it, **nothing visible had changed**: login always went to `/dashboard`, no menu
linked to `/agency`, and the only demo agency had been deleted (and never had a
real password). Driving the actual login form with Playwright then found:

1. **No route to the portfolio.** Fixed with one rule in `App.tsx` rather than
   four scattered `navigate()` edits: an agency-plan org hitting `/dashboard`
   is redirected to `/agency`, and a single-site org hitting `/agency` is sent
   back to `/dashboard`. UX only — the `/agency` API still enforces the plan.
2. **A dead end.** Opening a client site whose analysis is still running shows
   the pipeline loader, whose only button was **Sign out**. That is every
   freshly added client site. The loader and the analysis-error screen now
   show **← Portfolio** in agency context.
3. The two console 401s were `/api/v1/admin/me`, the pre-login admin-session
   probe — existing and expected, not an agency bug.

Browser-verified: demo agency logs in → lands on `/agency` → opens a site →
**← Portfolio** returns; an agency visiting `/dashboard` is bounced to
`/agency`; the CricFight starter account visiting `/agency` is bounced to
`/dashboard`.

**Demo login for local testing** — `scripts/seed_demo_agency.py`:

```
docker compose exec api python scripts/seed_demo_agency.py            # create / reset
docker compose exec api python scripts/seed_demo_agency.py --remove   # delete
  email:    owner@brightwave-demo.com
  password: Agency@Demo2026        (agency_pro plan)
```

It seeds 3 client folders, 3 sites with two snapshots each (so scores, deltas
and a score-drop alert show), one failed crawl, and one pitch site. The sites
use reserved `.example` domains that cannot be crawled, so **opening a single
client site shows the analysis loader indefinitely** — the per-site dashboard
needs a real crawl. Refuses to run with `APP_ENV=production`.

**Lesson recorded for later phases:** any phase with UI is not done until it
has been driven in a browser. API tests and a clean typecheck proved the
endpoints and types, and missed that the feature was unreachable.

---

### ✅ Phase 4 — Team, roles and invitations (done 2026-09-18)

**What it delivers.** An agency can put its people in the product: invite
colleagues by email, give them a role, change it, remove them, and see how many
of its paid seats are in use.

**The permission matrix** (`modules/agency/permissions.py`, mirrored UI-only in
`Frontend/src/lib/roles.ts`) is a pure table of role → capabilities. Two rules
in it are security-relevant rather than cosmetic:

1. **Only an owner can create an owner.** Otherwise an `admin` promotes
   themselves and takes billing — an escalation path that looks like a feature.
2. **The last owner cannot be demoted or removed.** An organization with no
   owner has nobody who can pay for it or delete it, and nothing in the product
   can repair that.

**Invitations.** The emailed token is never stored — only its SHA-256 hash — so
a leaked dump cannot be replayed into account access. Accepting signs the user
straight in; it deliberately skips the OTP/business-email gate that `/register`
uses, because the invitation *is* the proof: the address was chosen by someone
holding a paid seat, and the token was delivered to that mailbox.

**Seat caps are enforced at ACCEPTANCE, not just at invite time**, and pending
staff invites reserve their seat. Checking only on send would let a 3-seat
agency mint ten invites while it had room and end up with ten members.
Client-portal viewers are excluded from the count entirely — charging for them
would just make agencies share one password.

#### Three bugs found while building it

1. **An invitation blocked its own acceptance.** The seat check counted pending
   invites, and the invite being redeemed is still pending at that moment — so
   the last seat could be reserved but never filled. `seats_used()` now takes
   `exclude_invitation_id`. Caught by the tests, not by inspection.
2. **`APP_PUBLIC_URL` is an origin in production but a path in dev**
   (`http://localhost:5173/dashboard`). Appending a route produced
   `/dashboard/invite` — a dead link. This was *pre-existing*: the completion
   email has been building `/dashboard/dashboard` in dev for the same reason.
   Added `settings.public_origin`, and both link builders now use it.
3. **Accepting an invite bounced the user to `/auth`.** `InvitePage` wrote the
   token to `localStorage` directly, but `AuthContext` reads it into state only
   at mount — so the route guard still saw a logged-out user. Added
   `applySession()` to the context; writing storage behind it is now documented
   as insufficient.

Only (1) was caught by the test suite. (2) and (3) were found by driving the
flow in a real browser, which is rule 9 earning its place twice in one phase.

**Verified in a browser, end to end:** owner opens Team → sees `1 / 10` seats →
invites a strategist → seat count becomes `2 / 10` while pending → the invite
link opens a branded join page → setting a password lands the new member on the
portfolio seeing all three client sites → and as a strategist they get **no
Invite button** and an explanatory read-only notice instead.

**Test suite: 77 passing** (+23 team). Regression-checked by injecting both the
escalation (`admin` may assign `owner`) and the missing acceptance-time seat
check; each failed loudly with the exact symptom named.

**Demo logins** (`scripts/seed_demo_agency.py`) now seed two roles so the
difference can be seen without running the invite flow:

```
owner@brightwave-demo.com       / Agency@Demo2026     (owner)
strategist@brightwave-demo.com  / Staff@Demo2026      (strategist)
```

`--remove` now also deletes anyone who *joined* the demo org while testing;
previously they were left as User rows with no membership, which the
org-integrity test correctly failed on.

**Carried into Phase 5.** The Clients tab is still a placeholder — folder CRUD
and the read-only client portal are Phase 5. `client_viewer` already works
end-to-end at the API and access layers (scoped by `_visible_website_predicate`
and `_client_scope`), so Phase 5 is largely UI plus the archive flow.

#### Phase 4 follow-up — multi-org membership

Inviting an EXISTING customer surfaced a gap the plan had flagged but not
closed. Phase 1 wrote that `primary_org()` returns one org "so that when
multi-org membership arrives, the change is confined to this function". It
arrived the moment invitations shipped: a customer invited into an agency
belongs to two organizations, and `primary_org()` always returned the **oldest**
— their personal one. They were silently dropped back onto their own dashboard
with no way to reach the agency.

Fixed properly rather than special-cased:

- `/me` and `/login` return `orgs[]`, every membership with its role.
- `/me` resolves the active org from the token's `org` claim (verified against
  the caller's own memberships) instead of by creation order.
- New `POST /auth/switch-org` re-checks membership and issues a token for the
  chosen org — naming an org is not the same as being allowed into it (404).
- `OrgSwitcher` in the sidebar of BOTH shells, rendering only for people in more
  than one workspace. `AuthContext.switchOrg()` adopts the new token, because
  writing localStorage alone leaves route guards disagreeing with the server
  (the same trap as the invite-accept bug).

**A second bug fell out of this.** `set_plan` mirrored the org's plan onto every
member's `users` row. `users` has room for exactly one plan, so an AGENCY plan
change overwrote each member's personal account tier — invite a Starter customer
into a Network agency and their own account silently became Network everywhere
`effective_tier(user)` is still read (the worker does). The mirror is now
restricted to `kind == personal`; for an agency there is nothing meaningful to
mirror, since Phase 2 made the org the source of truth.

**Two test invariants were wrong, not the code.** "Every user has exactly one
membership" and "user and org billing state always agree" were both true before
invitations existed. They now assert *at least one* membership, and agreement
for personal orgs only — each with a comment explaining why the weaker form is
the correct one.

### ✅ Phase 5 — Client folders + client portal (done 2026-09-18)

**What it delivers.** The thing an agency actually resells: their customer logs
in, sees their own reports, and can touch nothing.

**Client folders** (`modules/agency/clients.py`) — create, rename, archive,
restore, and move sites between them. **Archived, never deleted**: a client who
leaves keeps their history, which is exactly when an agency most wants it since
they may win them back, and the slot returns to the plan.

That promise forced a change to the site cap. `live_site_count()` is now the
single definition of "a site that occupies a paid slot" (not a pitch audit, not
in an archived folder), used by BOTH the cap in `submit_website` and the number
shown on the Clients screen. A cap and the figure displayed beside it must never
disagree — "9 / 10" plus a refusal is a support ticket every time. Restoring a
client is checked the same way, since their sites come back with them.

**The portal is a MODE, not a route.** `portalMode` keys on `org.role ===
'client_viewer'` and reuses the whole dashboard; a separate `/portal` route
would have meant a second copy of every tab drifting out of step. Role beats
plan here: a client viewer sits inside an agency-tier org, so plan alone would
have handed them the agency's own shell — portfolio, Team, seat counts.

#### Three real holes found while building it

1. **`/me` leaked every client's domain.** It built its website list directly
   from `org_id`, never passing through `resolve_website`, so a client viewer's
   own session payload listed every site the agency managed — the names of the
   agency's other customers. Scoping had to be repeated there.
2. **`resolve_website(write=True)` was still a no-op.** Phase 0 wrote "enforced
   here once roles land (Phase 5)" and Phase 5 is now. Until this, a read-only
   viewer could resume a pipeline and **start a paid AI-Visibility run** (202).
   An audit of every mutating endpoint found five using the gate without
   `write=True`, plus generation, restructure and GSC which never pass through
   it at all — those got `require_write_context()`.
3. **Archived clients kept portal access.** Archiving reads as "this
   engagement is over", so their login now stops working while the agency keeps
   the data.

**Portal polish that mattered.** A client viewer with no finished analysis was
being shown the agency-facing pipeline screen — internal telemetry, a "notify
me" they never asked for, and, since read-only roles cannot resume it, a
permanent dead end. They now get a plain "Your report is being prepared".

**Test suite: 86 passing** (+5 client-viewer scoping, including a sweep of ten
write endpoints). Regression-checked by disabling the write guard: the sweep
failed naming `/resume`, `/run-phase3` and `/ai-visibility/run`.

**Verified in a browser:** owner sees 3/25 sites, archives a client and the
count drops to 2/25; invites a client viewer; the client lands on the read-only
dashboard, sees no other client's domain, no Re-crawl, no Upgrade, no agency
tabs, and `/agency` redirects them away.

#### Phase 5 follow-up — the flow I missed entirely

Reported by the user, and the failure was not an edge case but **the main
path**. They added a client called "https://ranilgroup.com/", nothing crawled,
nothing appeared in the Portfolio — then their client logged in and was shown
**"Analyse your website"**, the personal signup form.

Two holes, both mine:

1. **There was no way to add a client's website.** "Add client" created a
   FOLDER and nothing else. The only site-creating endpoint in the product was
   the personal `/submit` onboarding form; the agency API had only
   `PATCH /websites/{id}/client`, which *moves an existing site*. So the agency
   could create folders forever and never register a single site. The user's
   folder was correctly named after a URL because the form gave them nowhere
   else to put it.
2. **A client viewer with no site fell through to the onboarding form.** The
   agency's customer was asked to enter a URL and run their own analysis — the
   work the agency is paid for, and an immediate giveaway that this is a
   resold generic tool.

Fixed:

- `POST /api/v1/agency/websites` — the agency's onboarding action. Resolves the
  canonical host, enforces the site cap, creates the site in the client folder,
  queues the crawl, and dispatches it **after** the commit (a worker can start
  instantly and must not race the transaction). Re-adding a domain returns the
  existing row rather than duplicating or burning a second slot.
- "Add client" now asks for **name + their website**, and starts the crawl
  immediately. Each client row also gets an "add a website" control for second
  and subsequent sites.
- `resolve_canonical_root` moved out of `auth.py` into `core/utils/urls.py`:
  two callers normalising domains differently is how a site gets crawled twice
  under www and non-www.
- Client viewers with no site get "Your reports aren't ready yet"; agency staff
  landing on the single-site dashboard get "No client site here" with a link to
  Clients. Neither ever sees the personal onboarding form.
- The client list now refreshes after changes — a newly added client was
  missing from the invite dialog until a page reload.

**Test suite: 93 passing** (+7 covering add-site, duplicate adds, the cap, role
enforcement, cross-org folders, archived folders, and archiving freeing a slot
end to end).

**Verified in a browser:** adding a client with a URL queues a real crawl, the
site appears in the Portfolio under that client's name, and a client whose
folder has no site sees a plain "reports aren't ready" message instead of the
onboarding form.

---

**Also fixed:** native `<select>` options rendered white-on-white in dark mode.
A select's dropdown is drawn by the OS, so an inline background never reaches
its options; they must be styled in global CSS. The first attempt used the
existing translucent green token for `:checked`, which composites against the
OS's white menu and reproduced the same invisible text — the colours are now
opaque, with a light-theme pair alongside.

**Verified in a browser:** an account in two workspaces sees the switcher, moves
from its personal dashboard to the agency portfolio, and sees the client sites;
option colours computed as dark-on-white-text in both states.


#### Phase 5 follow-up — "I added a client and nothing happened" (commit `28f73d4`)

Recorded late: this shipped on 2026-09-19 without a Progress Log entry.

1. **A stale worker downgraded every agency client to free tier.** The Celery
   process predated Phase 2, so `tier_rank('agency_pro')` returned 0 and
   `chain_stage` skipped every paid stage (gaps, links, strategy, planning).
   Restarting fixed it; `chain_stage` now logs an ERROR on an unknown tier
   instead of silently treating it as free. Tests could not catch this — they
   run in the API container, which reloads.
2. **No sign anything was happening.** `build_portfolio` now reports per-site
   pipeline state (queued / crawling / analysing n/6 / ready / failed) from one
   extra bulk query (still O(1) in sites); the portfolio polls every 12s while
   anything is in flight. In-progress sites no longer appear in the attention
   feed as "no analysis yet".
3. **Domain uniqueness moved from `(domain, user_id)` to `(domain, org_id)`**
   (migration `3c7d21a8fe94`) — the old key was too strict for multi-org
   members and would have vanished with Migration C.

---

### ✅ Phase 6 — White-labelling (done 2026-09-19)

**What it delivers.** An agency uploads its logo, picks one colour and a
display name, and flips one switch. From then on its clients see the agency's
product: the portal, the invite page and email, the browser tab title and every
PDF report carry the agency's brand, and **no OPSYRA marks at all**.

**Backend — `modules/agency/branding.py`** (single source of truth):

- **Strict `#RRGGBB` validation** before storage — the value lands in a CSS
  block and a PDF `<style>`, so anything looser is CSS injection.
- **Colours are derived, not chosen.** Per theme the accent is nudged toward
  white (dark) or black (light) by the smallest step that reaches 4.5:1 against
  that theme's surface, and `--on-green` is whichever ink reads best on it. A
  colour that already passes is returned untouched — `#7c3aed` stays exact in
  light mode and becomes `#9058f0` in dark, because purple on near-black fails.
  The frontend mirror (`lib/branding.ts`) exists only for live preview;
  browser-verified to produce identical values.
- **Logo re-encoded, never stored as uploaded.** Pillow decodes and writes a
  fresh PNG (strips EXIF/XMP and anything riding along), downscales to ≤1000px,
  and refuses >16M source pixels *before* decoding (decompression bomb).
- `Brand.active` = switched on **and** the org's effective plan (subscription
  status included) still has `white_label`. A downgraded or lapsed agency falls
  back to our look automatically but keeps its settings.

**Two deviations from §9, recorded here per rule 1:**

1. **SVG logos are refused**, not accepted. An SVG served from our origin is a
   document that can run script; sanitising SVG is a long tail of parser
   differentials we do not need for a logo. PNG / WebP / JPEG only.
2. **Logos live in Postgres** (`organizations.brand_logo_png`, migration
   `b7e4c2a91d05`), not `infrastructure/storage` — that package is empty, and a
   ≤1 MB blob in the DB survives container rebuilds with no volume to manage.
   The column is **`deferred`**: the access layer loads the org on every
   request, and must never drag the image along (pinned by a test). Served
   publicly (the invite page and mail clients have no session) at
   `/api/v1/branding/{org_id}/logo?v=<hash>` with `nosniff`, `CSP default-src
   'none'` and immutable caching.

**Endpoints.** `GET/PATCH /api/v1/agency/branding`, `PUT/DELETE
/api/v1/agency/branding/logo` (JSON base64 — avoids adding a multipart
dependency; size capped on the string before decoding). Reads need the
`white_label` plan feature; writes need the `manage_branding` capability
(owner/admin). `/me`, `/login` and the public invite preview return the
resolved branding including `active`.

**Frontend.**

- `BrandThemeProvider` injects one `<style>` overriding exactly the five accent
  variables (rule 4), with selectors one step more specific than the stock
  theme's. **Scoped to app routes** — `/pricing`, `/`, legal pages stay ours
  even for a signed-in agency (browser-verified).
- The OPSYRA mark is replaced **at the component level** (`BrandLogo`,
  `BrandWordmark`, `LogoLoader`), not per screen — so every existing and future
  screen that uses them is covered. A client viewer never sees OPSYRA marks
  even when the agency has *not* configured branding: they get the agency's
  organization name, no logo, stock accent.
- **Branding tab** in the agency shell: live preview (the whole app re-themes as
  the picker moves, cleared on leaving), "adjusted for readability" notice,
  logo upload/replace/remove, read-only for strategists.
- Invite page wears the agency's brand before sign-in, and no longer shows a
  client the agency-internal role blurb ("Free — never uses a seat").

**Emails.** The invite email takes an `EmailBrand`: agency logo (absolute URL),
name and contrast-checked accent button; the footer reads "Sent on behalf of
…". Client-viewer completion emails do not exist yet — completion mail goes to
the site's `user_id` (agency staff), so the invite is the only mail a client
receives today.

#### Four bugs found while building it

1. **The PDF export had been nearly empty since Phase 0.** `build_report_context`
   still called the dashboard handlers with the pre-Phase-0 signature
   `(website_id, user, db)`; every call raised a `TypeError`, `_safe()`
   swallowed it, and the PDF shipped with 1 of 10 sections. It also gated on
   the *user's* plan, not the org's. Now it takes the `WebsiteScope` and gates
   on `scope.tier` with the same feature keys the routes declare. On a real
   Starter site: 10/10 sections, 10 pages.
   `test_pdf_context_sections_are_populated` pins it.
2. **Agency names were inserted into invite-email HTML unescaped** — HTML
   injection into mail we send. Now escaped; the PDF footer (a CSS string, where
   HTML escaping is the wrong tool) gets CSS hex escapes via a `css_str` filter.
3. **Uploading a logo discarded an unsaved colour.** The upload response reset
   the whole form from the server copy. Found only in the browser.
4. **A client viewer whose crawl failed saw the agency's error screen** —
   "Analysis hit a snag", a *Resume analysis* button they may not use (403) and
   "contact support" pointing at us. Phase 5 covered the pending state but not
   the failed one. They now get "Your report is being prepared". Found only in
   the browser.

**Test suite: 128 passing** (+33 in `tests/test_branding.py`). Regression-checked
by injecting three faults — the stale PDF call, an unanchored hex regex, and a
non-deferred logo column — each failed the suite naming the symptom.

**Verified in a browser (Edge via Playwright, 34 checks):** owner signs in
through the real form → Branding tab → live preview re-themes the app → invalid
hex shows an error and falls back → logo upload → save → sidebar shows the
agency logo and name, tab title is the agency, no OPSYRA → survives reload →
correct variant in light mode → `/pricing` unbranded → client invite page
branded → client portal branded, no OPSYRA text or image → client downloads a
PDF named `brightwave-report-…` containing no "OPSYRA" → client gets 403 editing
branding → switching branding off returns the stock accent while the portal
still shows no OPSYRA.

**Demo logins** now include the portal (branding pre-enabled, `#7c3aed`):

```
client@brightwave-demo.com      / Client@Demo2026     (client_viewer, Kapoor Jewellers)
```

**Carried into Phase 7.** `quotas.reserve()` still has no callers — pooled
monthly quotas are defined and tested but not enforced on generation,
re-crawl, AI Visibility or restructure. Wire them before an agency pays.
Known cosmetic trait: the accent also drives "good" status colours (e.g. the
"Improving" count), since both use `--shell-green`; separating them would mean
a sixth variable, which rule 4 forbids.


### ✅ Phase 7 — Billing (done 2026-09-20)

**What it delivers.** An agency can buy Studio without talking to us, an admin
can turn a signed Agency/Network deal into a working account, and an agency
that outgrows its slab can buy more instead of shopping around. The pooled
quotas defined in Phase 2 are finally **enforced**.

**The eight Razorpay plans now exist** (test mode), created by
`scripts/create_razorpay_plans.py` — idempotent (plans cannot be deleted in
Razorpay, only deactivated, so a script that duplicated on every run would
litter the account), amounts GROSS incl. 18% GST exactly as `plans.ts`
computes them, and LIVE creation gated behind an explicit flag.

```sh
docker compose exec api python scripts/create_razorpay_plans.py            # dry run
docker compose exec api python scripts/create_razorpay_plans.py --create
```

**Subscriptions moved to the ORGANIZATION.** `/billing/subscribe` attaches the
purchase to the org the caller is acting in, requires the `billing` capability
(owner only), and compares "are you already on this plan?" against the ORG's
tier. Activation resolves the paying org from `subscription.org_id`, and
retiring a superseded plan is now scoped to that org — an agency owner may
legitimately pay for their own single-site account AND the agency, and the old
code would have cancelled whichever one they did not touch.

**Agency signup asks for no website.** `register()` creates `kind='agency'` for
an agency tier and skips the website + crawl entirely; the signup form replaces
"Website URL" with a line explaining that client sites come next. Asking an
agency for "your website" was both the wrong mental model and a silent theft of
one paid client slot.

**Contact-sales provisioning.** `POST /api/v1/admin/provision-agency` (admin
session + CSRF, audited) creates or upgrades an agency workspace after a signed
deal. Idempotent on the email, and it never converts someone's personal account
into an agency — it gives them a second workspace.

#### Add-ons (§12), built in full

Two mechanics, deliberately different, in `modules/billing/addons.py`:

- **Recurring capacity** — extra sites (₹1,999) and seats (₹1,499) per unit per
  month, charged via Razorpay subscription **quantity** so five sites are one
  invoice line. Each PURCHASE is its own row rather than one row whose quantity
  is edited: editing a live subscription means proration, a mid-cycle invoice
  and a "what am I being charged today?" support call. Dropping capacity
  cancels at cycle end and **keeps the capacity until then** — it is paid for,
  and taking it away early would strand sites over the cap mid-month.
- **One-time credits** — 25 articles (₹4,999) / 10 pitch audits (₹2,999),
  bought as Razorpay ORDERS (a subscription that silently re-charged for
  credits nobody asked for is a chargeback waiting to happen). Credits **never
  expire**; expiring them would be a quiet way of taking money for nothing.

`site_limit()` / `seat_limit()` are the single definition of every cap —
base tier + live add-ons — used by the code that REFUSES and by the number
displayed beside it. Unlimited stays unlimited: adding to `None` is still
`None`, never a number.

#### Quotas are finally enforced

Phase 2 shipped `quotas.reserve()` with **no callers**. `apps/api/quota_guard.py`
connects it: article generation (×4 entry points), page restructure, AI
Visibility and manual re-crawl all reserve BEFORE enqueuing and refund only
when the enqueue itself raised. `reserve()` now spends the monthly allowance
first and bought credits second — reaching for a paid credit while free quota
remained is charging for something the agency already had — and returns a
`Reservation` saying which pot it used, because refunding a credit into the
monthly counter destroys a paid credit and the reverse mints a free one.

`test_every_paid_action_reserves_quota` is an AST build guard: a new endpoint
that spends money and forgets to spend quota fails the suite by name.

#### What the tests protect

**A pre-existing webhook bug fell out of writing these.** The handler logged
with `event=`, which is structlog's own message key, so it raised TypeError
*after* applying the state: every successful subscription webhook returned a
**500** to Razorpay, which retried until the dedupe answered "duplicate". A
provider that sees enough 500s disables the endpoint. Fixed in both the plan
and the new one-off path, with a test that fails on the old line.

**Test suite: 156 passing** (+28). Regression-checked by injecting three
faults, each caught loudly: counting unpaid add-ons as live capacity (sites
could be minted by opening a payment form and closing it), removing the
idempotency guard on credit granting (a replayed webhook mints free credits),
and dropping the quota reservation from an endpoint (both the endpoint test and
the AST guard failed). The concurrency test spends 20 callers against a wallet
of 3 and asserts exactly 3 succeed.

#### Verified against real Razorpay (test mode)

Plans created; a real add-on subscription and a real credit order created with
the right gross amounts; both verified with **genuine HMAC signatures computed
from the live key secret**, which is exactly what Razorpay's callback sends:

- add-on verified → site cap 25 → **28**, add-on listed live
- a forged signature on the same subscription → **400**, no capacity
- credits verified → 25 granted; the **replayed** callback granted nothing
- webhook paths covered: an add-on's capacity ends when Razorpay says the
  subscription ended, a credit pack still lands if the client's tab closed
  before the callback, and a forged webhook signature changes nothing
- full signup → activation: an `agency_studio` org, `active`, 10 sites /
  3 seats / 40 articles a month, and **no crawl started** (an agency has no
  site of its own)

**Browser-verified (18 checks across two passes):** the Billing screen shows the
plan, pooled meters, "+ 25 top-up credits" beside the articles meter, the live
add-on with a Stop control, and the ₹5,899 receipt; the Clients screen shows
`3 / 28`, agreeing with the enforced cap; agency signup offers Studio and never
asks for a website; checkout opens with the correct ₹2,359 line.

**One UI fix came out of it:** a strategist saw disabled Buy buttons. Phase 4
had already settled that question on the Team screen — dead controls read as
broken, so the reason is stated once at the top and the controls are hidden.

**Not automated:** completing a card payment inside Razorpay's own iframe.
Their widget rejects synthetic keystrokes on the contact field, and automating
a third-party payment UI is a brittle target. Everything on our side of that
boundary is covered by the signature-level verification above; the one manual
check worth doing before launch is a single click-through with a test card.

**Carried into Phase 8.** Pitch Mode has a quota (`pitch_audits`) and a
credit pack but no feature behind it yet. `bulk` queue, per-org crawl semaphore
and staggered beat scheduling are still Phase 8.

**Still to do for LIVE billing** (unchanged by this phase):
1. Run the plan script against the LIVE key with
   `--i-understand-this-is-live`, and put the returned ids in the production
   `.env`.
2. Set `RAZORPAY_WEBHOOK_SECRET` — it is empty, so `/billing/webhook` rejects
   every call. Renewals, failures and add-on expiry all arrive that way, and
   until it is set the only activation path is the client callback.

---

### 🟡 Phase 8 — Bulk actions, Pitch Mode, queue fairness (in progress)

Shipping in four slices, in this order and for this reason: **fairness first**,
because bulk actions without it *are* the noisy-neighbour problem; **Pitch Mode
second**, because Phase 7 already sells it (`PACKS[pitch_audits]`, ₹2,999 for
10, and every plan card advertises a monthly allowance) and the feature does not
exist; bulk actions third, once they are safe to run; benchmarking last.

| Slice | | Status |
|---|---|---|
| **8a** | Queue fairness — semaphore, `bulk` lane, staggered sweeps | ✅ done 2026-09-25 |
| **8b** | Pitch Mode — capped audit, quota, expiry, convert | ⬜ |
| **8c** | Bulk re-crawl / export / AI-Visibility | ⬜ |
| **8d** | Cross-client benchmarking (Agency+) | ⬜ |

#### ✅ 8a — Queue fairness (done 2026-09-25)

**What it delivers.** An agency's background work can no longer sit in front of
another customer's. All three mechanisms from §11 are live.

**1. The per-org semaphore** — `apps/worker/org_slots.py`. `org:{org_id}:crawl_slots`
is a Redis **sorted set** (member = crawl_job_id, score = last heartbeat), not
the counter §11 implies. A counter leaks: a worker killed mid-crawl never
decrements it, and the only repair — a TTL on the counter key — would reset
every *other* holder's slot at the same time. Scoring holders by heartbeat lets
a dead one age out individually while live crawls keep theirs.

Admission is one **Lua script**, so the stale-sweep, the count and the insert
are a single atomic step. This is `quotas.reserve()`'s lesson applied again, and
it was worth re-learning: see the regression note below.

**2. The `bulk` lane** — a dedicated `worker-bulk` service in *both* compose
files, consuming `bulk` and nothing else (prod `--concurrency=1`, dev 2). The
sweeps dispatch with `queue="bulk"`; a click still dispatches to `crawl`. Same
task, different lane, decided by the dispatcher.

**3. Staggered sweeps** — `apps/worker/scheduling.py`. The nightly re-crawl
sweep spreads over 4 hours and the weekly AI-Visibility sweep over 6, each org
at a fixed offset.

**Four deviations from §11, recorded per rule 1:**

1. **`hash(org_id)` is not used.** Python salts `hash()` of a string per
   process, so beat and worker would compute different offsets for the same org
   and every restart would reshuffle them — "deterministic" would be false in
   the way that is hardest to notice. Uses `blake2b` instead, pinned by a test
   that runs the function in a **separate interpreter** and demands the same
   answer.
2. **The cap is enforced in the task body, not at the call sites.** Six places
   dispatch `start_crawl_job`. A cap repeated at each is a cap the seventh
   caller forgets; in the task it is unconditional, and it also paces work that
   was already sitting in the broker when the cap changed.
3. **The bulk lane carries the CRAWL, not the whole chain.** Downstream stages
   (analysis → … → planning) still flow through their normal queues. Propagating
   a lane through six chained tasks would mean threading it through every task
   signature; it is unnecessary because the semaphore already paces arrivals —
   analyses enter at the rate crawls finish, not 60 at once.
4. **A dedicated container, not a second queue on the existing worker.** Sharing
   the process would make the guarantee "paced", not "never delayed".

**A capacity fact the plan got wrong.** §11's caps (Studio 2 / Agency 4 /
Network 8) are larger than the whole production box can run: the prod worker is
`--concurrency=2` on 2 vCPU / 8 GB because each crawl can launch a headless
Chromium. The semaphore still does its job — it stops one org monopolising what
exists — but **Network's 8 is not reachable on current hardware.** Raising it is
a Phase 9 capacity decision, not a code change.

**The concurrency test failed to fail, and that was the most useful moment.**
The first version used a bare `ThreadPoolExecutor`; reintroducing the naive
read-then-write `acquire()`, it **still passed** — the threads started far
enough apart that each read saw the previous write. It was asserting nothing. A
`threading.Barrier` plus a pre-warmed connection per thread fixed it: the same
regression now fails with *"9 of 20 concurrent callers were admitted against a
cap of 4"*. A test that cannot fail is worse than no test, because it is
believed.

**Two pre-existing bugs found on the way:**

1. **The dev worker never imported `page_restructure`** while prod did — a task
   that would fail as "unregistered" at dispatch and nowhere else.
   `test_worker_include_lists_carry_every_task_module` now compares both compose
   files against `celery_app.conf.include` and fails on any gap, which closes
   the long-standing "new task modules must join the `-I` list" trap for good.
2. **`crawl_jobs.org_id` was not set** by the admin re-crawl endpoint or
   `scripts/trigger_recrawl.py`, despite the column existing precisely for this
   scheduler. Both now set it.

**Test suite: 187 passing** (+18 in `tests/test_queue_fairness.py`).

**Verified live, not just in tests.** `worker-bulk` boots bound to `bulk` alone.
Three crawls dispatched to the bulk lane against a full `agency_studio` org
(cap 2): all three logged *"Crawl waiting for a free slot"* with jittered
retries (67s/72s/88s), `in_flight` stayed at 2, the crawl bodies never ran, the
jobs stayed `pending` — which the portfolio already renders as "queued" — and
the **interactive worker logged nothing at all**, which is the whole point.

**Carried into 8b.** `apps.worker.tasks.bulk` has a route in `celery_app` but no
module and is deliberately absent from the `-I` lists until 8c creates it; the
`exports_data` volume is mounted on the API and `worker-bulk` ready for 8c's
zips. Pitch Mode's containment cannot be a tier branch: `chain_stage` gates on
the ORG's tier, so a pitch site inside an `agency_pro` org would run the full
paid pipeline — it needs a per-website stop keyed on `is_pitch`.

---

## 0. How to read this document

This is written in **plain English on purpose**. Every section answers three
questions in order:

1. **What are we building?** (the idea, no jargon)
2. **How does it work?** (the architecture — tables, code paths, rules)
3. **Why won't it break when we grow?** (the scaling answer)

If you only read one section, read **§3 (The One Big Idea)** and **§5 (Tenant
Isolation)**. Everything else follows from those two.

**The golden rule for implementation:** this document is the contract. When
building, follow the architecture here exactly. Do not invent a shortcut that
works for 5 agencies but breaks at 500. If reality forces a deviation, update
this document first, then write the code.

---

## 1. The problem, in one paragraph

Right now OPSYRA is a **one-person, one-website product**. You sign up, you
attach your website, you get your dashboard. The database technically allows a
user to own several websites, but the entire application — login, `/me`, the
dashboard page, the billing quotas — assumes there is exactly **one**.

Marketing agencies don't work that way. A single agency has 10–60 client
brands. Three to fifteen people inside that agency need to work on them. Each
client wants to see their own report — under the *agency's* logo, not ours.
None of that exists today.

So: **agencies literally cannot use the product**, no matter how much they'd
be willing to pay. That's the gap we're closing.

---

## 2. Why agencies are the right customer

Worth writing down, because it shapes every design decision below:

| Reason | What it means for the build |
|---|---|
| They have **many** websites | Volume pricing works; per-site cost drops for them, total revenue rises for us |
| They **resell** our output to their clients | White-labelling isn't a nice-to-have, it's the purchase reason |
| They have **budget** (tooling is 3–8% of their retainer revenue) | We can price 3–12× above the Growth plan |
| They **churn less** — once 25 client sites live inside a tool, leaving is painful | Multi-site data itself becomes the lock-in |
| They are always **pitching new business** | A feature that helps them *win* clients is worth more than one that helps them *service* clients |

That last row is why **Pitch Mode** (§10) exists in this plan. It's the feature
an agency owner will actually get excited about on a sales call.

---

## 3. The One Big Idea — the Organization layer

### What we're building

Today the ownership chain is:

```
User  ──owns──▶  Website  ──▶  all the analysis data
```

We're inserting one layer in the middle:

```
Organization  ──has──▶  Members (people, with roles)
     │
     ├──has──▶  Clients (a client brand / folder)
     │              │
     │              └──has──▶  Websites  ──▶  all the analysis data
     │
     └──has──▶  Subscription, plan, quotas, branding
```

**In plain terms:** an *Organization* is the account. People belong to it.
Websites belong to it. The bill belongs to it. A "user" is now just a person
who can log in — they own nothing by themselves.

### The critical decision: EVERY account gets an Organization

Not just agencies. When this ships, every single existing customer — free,
Audit, Starter, Growth — gets their own Organization created automatically with
exactly one member (themselves) and their existing website inside it.

**Why this matters more than anything else in this document:**

If we only gave agencies organizations, every endpoint in the codebase would
need to ask *"is this an agency or a normal user?"* and branch. There are **51
endpoints that take a `website_id`**. That's 51 places where a future developer
can forget the branch and create a data leak. Multiply by every new feature
forever.

With a universal Organization layer there is **one code path**. A solo founder
is simply an organization of one person with one website. The code never knows
or cares whether the org is an agency. Agency-ness becomes a *plan tier* and a
*UI shell*, not a parallel universe of logic.

This is the single decision that makes the system scale cleanly.

### Vocabulary (use these words consistently in code and UI)

| Word | Means | Example |
|---|---|---|
| **Organization** (`org`) | The account that owns everything and pays the bill | "Brightwave Digital" |
| **Member** | A person who can log into an organization | Priya, the SEO lead |
| **Role** | What a member is allowed to do | `owner`, `admin`, `strategist`, `client_viewer` |
| **Client** | A folder representing one of the agency's customers | "Kapoor Jewellers" |
| **Website** | A domain being analysed, inside a Client | `kapoorjewellers.com` |
| **Portfolio** | The agency's view of all their client sites at once | The new `/agency` home screen |
| **Personal org** | An auto-created org for a normal single-site customer | Invisible to that customer |

---

## 4. System architecture — the full picture

```
                       ┌──────────────────────────────────────────┐
                       │            BROWSER (React)               │
                       │                                          │
                       │  /agency          Portfolio overview     │
                       │  /agency/clients  Client folders         │
                       │  /agency/site/:id Existing dashboard     │
                       │  /agency/team     Members + invites      │
                       │  /agency/branding White-label settings   │
                       │  /agency/billing  Plan + usage           │
                       │  /portal          Client read-only view  │
                       │  /dashboard       Solo user (unchanged)  │
                       └────────────────────┬─────────────────────┘
                                            │  JWT: { sub: user_id,
                                            │         org: org_id }
                                            ▼
        ┌───────────────────────────────────────────────────────────────┐
        │                      FastAPI  (apps/api)                      │
        │                                                               │
        │   ┌───────────────────────────────────────────────────────┐   │
        │   │   ACCESS LAYER  (new — apps/api/access.py)             │   │
        │   │                                                       │   │
        │   │   get_access_context()  → AccessContext               │   │
        │   │   resolve_website()     → WebsiteScope  ◀── THE GATE  │   │
        │   │   require_role(...)     → role guard                  │   │
        │   │   require_feature(...)  → tier guard (existing)        │   │
        │   └───────────────────────────────────────────────────────┘   │
        │                            │                                  │
        │        every website_id endpoint MUST pass through it         │
        │                            ▼                                  │
        │   routes/  websites · strategy · ai_readiness · gaps ·        │
        │            content_generation · calendar · reports · gsc ...  │
        └───────────────────────────┬───────────────────────────────────┘
                                    │
          ┌─────────────────────────┼──────────────────────────┐
          ▼                         ▼                          ▼
  ┌───────────────┐        ┌────────────────┐        ┌──────────────────┐
  │  PostgreSQL   │        │  Redis         │        │  Celery workers  │
  │  + pgvector   │        │                │        │                  │
  │               │        │  stage locks   │        │  crawl → analyze │
  │  organizations│        │  org crawl     │        │  → authority →   │
  │  org_members  │        │   semaphore    │        │  gaps → links →  │
  │  clients      │        │  usage counters│        │  strategy → plan │
  │  websites     │        │  OTP / session │        │                  │
  │  subscriptions│        │                │        │  queues:         │
  │  org_usage    │        │                │        │   interactive    │
  │  org_invites  │        │                │        │   bulk (low pri) │
  └───────────────┘        └────────────────┘        └──────────────────┘
```

### The layers, explained simply

1. **Browser** — the agency gets a new shell (portfolio, clients, team,
   branding). Inside a single site, they see the *exact same dashboard that
   exists today*, unchanged. We are not rebuilding the dashboard.

2. **Access layer** — one new file that answers one question: *"is this person
   allowed to touch this website, and in what capacity?"* Nothing else in the
   API is allowed to answer that question itself. This is the security spine.

3. **Database** — five new tables, two altered. No existing analysis table is
   touched; they all hang off `website_id` as they do today.

4. **Redis** — gains a per-organization crawl semaphore so one agency firing 25
   crawls can't starve everyone else.

5. **Celery** — gains a second priority lane so bulk agency actions queue
   *behind* interactive single-site actions.

---

## 5. Tenant isolation — the most important section

### The problem we have today (a real, current bug)

Three route files — [`strategy.py`](apps/api/routes/strategy.py),
[`ai_readiness.py`](apps/api/routes/ai_readiness.py) and
[`entity_optimization.py`](apps/api/routes/entity_optimization.py) — take a
`website_id` from the URL and serve that website's data **without checking who
is asking**. Any logged-in customer who guesses or obtains another customer's
website UUID can read their complete SEO strategy, gap analysis and audit.

This is a live data-leak class of bug (IDOR) that exists **right now**, before
agency mode. It must be fixed first — and fixing it properly *is* the
foundation of multi-tenancy. That's why it's Phase 0.

### The fix: one gate, no exceptions

Create `apps/api/access.py` with a single dependency every website endpoint uses:

```python
@dataclass(frozen=True)
class AccessContext:
    user_id: uuid.UUID | None     # None = admin session
    org_id: uuid.UUID | None
    role: str | None              # owner|admin|strategist|client_viewer
    tier: str                     # resolved plan tier of the ORG
    client_scope: list[uuid.UUID] | None   # None = all clients in org
    is_admin: bool

@dataclass(frozen=True)
class WebsiteScope:
    website: Website
    org: Organization
    ctx: AccessContext
    can_write: bool               # client_viewer → False

def resolve_website(*, write: bool = False):
    """FastAPI dependency factory. Returns WebsiteScope or raises."""
```

Rules, non-negotiable:

- **Every** endpoint that takes a `website_id` depends on `resolve_website()`.
  No route may ever call `select(Website).where(Website.id == website_id)`
  directly again.
- A website the caller may not see returns **404, never 403**. A 403 confirms
  the UUID exists — that's an information leak on its own.
- Read vs write is explicit: `resolve_website(write=True)` on anything that
  triggers a crawl, generation, or mutation. A `client_viewer` fails this.
- Admin sessions bypass with `is_admin=True` — the existing admin cookie
  behaviour in [`require_feature`](apps/api/routes/auth.py) is preserved.

### How we keep it correct forever (the scaling answer)

Discipline doesn't scale; **tests do**. We add a guard test:

`tests/test_tenant_isolation.py`

1. **Static guard** — walks every file in `apps/api/routes/`, parses the AST,
   and fails the build if any route function takes a `website_id` parameter but
   does not depend on `resolve_website`. A new developer physically cannot merge
   an unscoped endpoint.
2. **Live guard** — creates two orgs with one website each, then hits *every*
   registered route that contains `{website_id}` with Org A's token and Org B's
   website id, asserting 404 on all of them. Auto-discovered from
   `app.routes`, so new endpoints are covered the day they're added.

That second test is the reason this architecture survives another 200
endpoints. It fails loudly the moment someone forgets.

### Defence in depth (optional, Phase 9)

Postgres Row-Level Security on `websites` and the heavy child tables, with the
app setting `SET LOCAL app.current_org = '<uuid>'` per request. This makes a
forgotten `WHERE` clause return zero rows instead of another tenant's data.
Recommended once we're past ~50 paying orgs; not required for launch.

---

## 6. Database design

### New tables

```sql
-- ─────────────────────────────────────────────────────────────
-- organizations — the account. Owns websites, billing, branding.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE organizations (
    id                  UUID PRIMARY KEY,
    name                VARCHAR(256) NOT NULL,
    slug                VARCHAR(64)  UNIQUE NOT NULL,   -- URL-safe handle
    kind                VARCHAR(16)  NOT NULL DEFAULT 'personal',  -- personal|agency

    -- Billing moves here from users. users.plan_tier / subscription_status
    -- are kept in sync for one release, then dropped (see §13).
    plan_tier           VARCHAR(24),
    subscription_status VARCHAR(24)  NOT NULL DEFAULT 'pending_payment',

    -- White-labelling (§9)
    brand_name          VARCHAR(128),
    brand_logo_url      VARCHAR(1024),
    brand_accent_hex    VARCHAR(9),                     -- #RRGGBB
    brand_enabled       BOOLEAN NOT NULL DEFAULT FALSE,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- org_members — who can log into this org, and as what.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE org_members (
    id         UUID PRIMARY KEY,
    org_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role       VARCHAR(24) NOT NULL,   -- owner|admin|strategist|client_viewer

    -- Only for role='client_viewer': restricts them to ONE client folder.
    -- NULL for staff roles (they see every client in the org).
    client_id  UUID REFERENCES clients(id) ON DELETE CASCADE,

    status     VARCHAR(16) NOT NULL DEFAULT 'active',   -- active|suspended
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, user_id)
);
CREATE INDEX ix_org_members_user ON org_members(user_id);
CREATE INDEX ix_org_members_org  ON org_members(org_id);

-- ─────────────────────────────────────────────────────────────
-- clients — an agency's customer folder. Personal orgs have none.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE clients (
    id            UUID PRIMARY KEY,
    org_id        UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name          VARCHAR(256) NOT NULL,
    contact_email VARCHAR(256),
    notes         TEXT,
    archived_at   TIMESTAMPTZ,          -- archived ≠ deleted; frees a site slot
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_clients_org ON clients(org_id) WHERE archived_at IS NULL;

-- ─────────────────────────────────────────────────────────────
-- org_invitations — email invites for staff and client viewers.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE org_invitations (
    id          UUID PRIMARY KEY,
    org_id      UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email       VARCHAR(256) NOT NULL,
    role        VARCHAR(24)  NOT NULL,
    client_id   UUID REFERENCES clients(id) ON DELETE CASCADE,
    token_hash  VARCHAR(128) NOT NULL UNIQUE,  -- sha256 of the emailed token
    invited_by  UUID REFERENCES users(id) ON DELETE SET NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- org_usage_counters — pooled monthly quotas shared across clients.
-- This is how "40 AI articles/month across all your sites" works.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE org_usage_counters (
    org_id       UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    period_start DATE NOT NULL,          -- first day of the billing period
    metric       VARCHAR(32) NOT NULL,   -- articles|manual_recrawls|pitch_audits|aiv_runs
    used         INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (org_id, period_start, metric)
);
```

### Altered tables

```sql
ALTER TABLE websites      ADD COLUMN org_id    UUID REFERENCES organizations(id);
ALTER TABLE websites      ADD COLUMN client_id UUID REFERENCES clients(id) ON DELETE SET NULL;
ALTER TABLE websites      ADD COLUMN is_pitch  BOOLEAN NOT NULL DEFAULT FALSE;  -- §10 Pitch Mode
CREATE INDEX ix_websites_org    ON websites(org_id);
CREATE INDEX ix_websites_client ON websites(client_id);

ALTER TABLE subscriptions ADD COLUMN org_id UUID REFERENCES organizations(id);
CREATE INDEX ix_subscriptions_org ON subscriptions(org_id);

ALTER TABLE crawl_jobs    ADD COLUMN org_id UUID;   -- denormalised, for queue fairness
CREATE INDEX ix_crawl_jobs_org ON crawl_jobs(org_id);
```

`websites.user_id` and `users.plan_tier` / `users.subscription_status` stay in
place, dual-written, for one release — then dropped. See §13.

### Why this shape scales

- **Every heavy table stays keyed on `website_id`.** Pages, embeddings, gaps,
  recommendations — none of them change. We are not rewriting the data layer,
  only the ownership layer above it. Zero risk to existing analysis.
- **`org_id` on `websites` is one hop from anything.** Any tenant-scoped query
  is a single join, always index-backed.
- **`org_id` denormalised onto `crawl_jobs`** so the scheduler can do fairness
  accounting without joining to `websites` on every tick.
- **Archived clients, not deleted.** An agency that loses a client keeps the
  historical data (and can un-archive on re-signing) while freeing a paid slot.

---

## 7. Roles and permissions

Four roles. Deliberately few — every extra role is a permission matrix that
someone has to reason about forever.

| Role | Who | Can do |
|---|---|---|
| **owner** | The agency founder. Exactly one per org. | Everything, including billing, deleting the org, and transferring ownership |
| **admin** | Ops lead / account director | Everything except billing and org deletion. Can add/remove members and clients |
| **strategist** | The person doing the work | Full read + write on all client sites: crawl, generate, restructure, export. No member or client management, no billing |
| **client_viewer** | The agency's *client* | Read-only, locked to **one** client folder. Sees dashboards and reports. No crawl, no generation, no export of raw data, no pricing/upgrade UI, no OPSYRA branding |

**Permission matrix** (implemented in `apps/api/access.py` as a single dict, the
same way [`FEATURE_MIN_TIER`](modules/billing/entitlements.py) works today):

| Capability | owner | admin | strategist | client_viewer |
|---|:--:|:--:|:--:|:--:|
| View dashboards | ✓ | ✓ | ✓ | own client only |
| Add / remove client sites | ✓ | ✓ | ✗ | ✗ |
| Trigger crawl / re-crawl | ✓ | ✓ | ✓ | ✗ |
| Generate articles / restructure | ✓ | ✓ | ✓ | ✗ |
| Export PDF | ✓ | ✓ | ✓ | ✓ (branded) |
| Invite / remove members | ✓ | ✓ | ✗ | ✗ |
| Edit white-label branding | ✓ | ✓ | ✗ | ✗ |
| Billing, plan changes, invoices | ✓ | ✗ | ✗ | ✗ |
| Delete organization | ✓ | ✗ | ✗ | ✗ |

Two enforcement layers, both required:
- **`require_role("admin")`** — a FastAPI dependency, the security boundary.
- **`canDo(role, capability)`** in `Frontend/src/lib/roles.ts` — UI only, mirrors
  the backend dict exactly (same pattern as `featureTiers.ts` mirrors
  `entitlements.py` today).

---

## 8. The client portal

### What it is

An agency invites `finance@kapoorjewellers.com` as a `client_viewer` on the
"Kapoor Jewellers" client folder. That person gets an email, sets a password,
logs in at `/portal`, and sees a dashboard for their own website — carrying
**the agency's logo and accent colour**. They see no OPSYRA branding, no
pricing page, no upgrade prompts, no other client, and no buttons that spend
money.

### Why it's worth building

This is the difference between "a tool my agency uses" and "the platform my
agency gives its clients". The second one the agency will happily pay 3× for,
and it makes them dependent on us in front of their own customers — the
stickiest possible position.

### How it works

- Same `DashboardPage` component. Same tabs. Same theme tokens.
- `AccessContext.role == 'client_viewer'` flips a `readOnly` flag threaded
  through the shell, which hides: re-crawl, generate, restructure, rebuild
  calendar, upgrade CTAs, plan badge, and the account menu's billing entry.
- Server-side, the same role fails `resolve_website(write=True)` — so a client
  viewer who crafts the API call by hand gets a 403 regardless of the UI.
- Route separation: `/portal` has no site switcher and no portfolio. One client,
  one (or few) websites, nothing else.
- Signup path: invitation token → set password → auto-join org as
  `client_viewer` with `client_id` fixed from the invite. Reuses the existing
  OTP/email infrastructure in [`modules/accounts`](modules/accounts) and
  [`modules/notifications`](modules/notifications).

**Important:** client viewers do **not** count against the agency's paid seat
count. Seats are for agency staff. If client logins cost seats, agencies will
share one password instead — which is worse for us (no usage data, no
per-client engagement signal) and worse for them.

---

## 9. White-labelling

Scope for v1: **logo + accent colour + PDF branding**. No custom domains (that's
a Phase-10 idea with real TLS/DNS ops cost; see §14).

### How it plugs into the existing theme — with zero redesign

The shell already resolves every colour through CSS custom properties defined in
[`components/shell/theme.ts`](Frontend/AI-SEO-OS/src/components/shell/theme.ts).
The brand green is a single variable:

```css
--shell-green:        #00d97e;
--shell-green-soft:   rgba(0,217,126,0.08);
--shell-green-softer: rgba(0,217,126,0.15);
--shell-green-faded:  rgba(0,217,126,0.70);
--on-green:           #03130b;
```

So white-labelling is: **override five variables at runtime.** Nothing else in
the dashboard changes. No component edits, no new stylesheet, no theme fork.

```tsx
// components/BrandThemeProvider.tsx
// Injects one <style> block when the org has branding enabled.
// Derives the soft/softer/faded tints and the readable on-green
// foreground from the single accent hex, so agencies only pick ONE colour.
:root[data-org-brand] {
  --shell-green:        <accent>;
  --shell-green-soft:   <accent @ 8%>;
  --shell-green-softer: <accent @ 15%>;
  --shell-green-faded:  <accent @ 70%>;
  --on-green:           <#03130b or #ffffff, whichever passes contrast>;
}
```

Contrast is computed, not chosen — if an agency picks a dark navy accent we flip
`--on-green` to white automatically so buttons stay readable. Both light and
dark modes keep working because we only touch the accent family, never the
surface family.

### What gets branded

| Surface | Branded |
|---|---|
| Agency dashboard shell (sidebar logo, accents) | ✓ |
| Client portal | ✓ (fully — no OPSYRA marks anywhere) |
| PDF report export ([`modules/reporting`](modules/reporting)) | ✓ header, footer, cover, accent |
| Notification emails to client viewers | ✓ logo + accent |
| Auth / invite acceptance screen | ✓ |
| Public marketing site, pricing, landing | ✗ (always ours) |

### Storage

Logo upload → stored re-encoded in Postgres (`organizations.brand_logo_png`,
deferred). Validate: PNG/WebP/JPEG only — **SVG refused** (script on our
origin), ≤ 512 KB, downscaled to ≤ 1000px, re-encoded (strips EXIF), served
from our origin (never hotlink the agency's server). *Changed in Phase 6 — see
the Progress Log for why.* Accent stored as a validated
`#RRGGBB` string — reject anything that isn't, because it lands in a CSS block.

---

## 10. Agency-only features worth building

These are the things that make the price defensible. The single-site dashboard
is already good; these are about managing *many*.

### 10.1 Portfolio view (`/agency`) — the new home screen

One table, every client site, sorted by whatever the agency cares about today:

| Client | Site | AEO score | Δ 30d | AI Visibility | Open gaps | Last crawl | Status |
|---|---|---|---|---|---|---|---|

Plus a top strip: total sites, sites improving, sites declining, sites needing
attention, pooled article credits remaining. The agency opens this every morning
— it answers "where do I put my team today?" in five seconds.

### 10.2 Attention feed

An automatically ranked list of "things that changed and you should care":
score drops > 5 points, a site that lost an AI citation it previously had, a
crawl that failed, a client with no published content in 30 days. This is what
turns a dashboard into a daily habit.

### 10.3 Bulk actions

Select many sites → re-crawl all / export all PDFs / run AI Visibility on all.
Runs on the low-priority `bulk` Celery queue (§11) so it never delays
interactive work for other tenants.

### 10.4 Cross-client benchmarking (Agency slab and above)

"Your 25 client sites, ranked by AEO score" and "average score by industry".
Agencies use this in quarterly reviews to show a client they're above or below
the agency's own book average. Purely internal data — no cross-tenant leakage,
it's all their own clients.

### 10.5 Pitch Mode ⭐ (the differentiator)

**The idea:** an agency pitching a prospect can run a limited audit on the
**prospect's** site — one they don't own and aren't being paid for yet — and
walk into the meeting with a white-labelled PDF that says *"here's what's wrong
with your AI search visibility, and here's what we'd fix."*

**How it's contained:**
- `websites.is_pitch = TRUE`
- Capped at 75 pages, audit-only pipeline (stops after `analysis`, exactly like
  the existing free tier does in [`pipeline_state.py`](apps/worker/pipeline_state.py))
- Does **not** consume a client-site slot
- Counted against a monthly `pitch_audits` quota in `org_usage_counters`
- Auto-expires after 30 days unless converted
- **One-click convert to client** — on winning the deal, flip `is_pitch` to
  false, attach to a new Client folder, and the full pipeline runs

**Why this is the feature that closes sales:** every other SEO tool helps an
agency *service* clients. This one helps them *win* clients. It pays for itself
with one new retainer, which makes the price argument trivial. It's also a
natural growth loop — our analysis lands in front of brands who aren't customers
yet.

---

## 11. Background jobs, queues, and the noisy-neighbour problem

### The problem

An agency on the Network slab clicks "re-crawl all 60 sites". Today that would
enqueue 60 crawl chains at once. Every other customer's crawl sits behind them.
One tenant degrades the product for everyone.

### The fix — three mechanisms

**1. Per-organization crawl semaphore (Redis)**

Reuses the exact pattern already proven in
[`pipeline_state.py`](apps/worker/pipeline_state.py) for stage locks:

```
org:{org_id}:crawl_slots    →  bounded counter, TTL-guarded
```

Max concurrent crawls per org by slab: Studio 2, Agency 4, Network 8. Beyond
that, jobs wait in `pending`. The agency still gets all 60 crawls — just paced.
Nobody else is affected.

**2. Two priority lanes**

| Queue | Carries | Priority |
|---|---|---|
| `crawl`, `analysis`, … (existing) | Anything a human is watching: a new site, a single re-crawl, a generation click | Normal |
| `bulk` (new) | Bulk multi-site actions, scheduled portfolio sweeps, pitch audits | Low |

Registered in the worker's explicit `-I` include list and the
`docker-compose` worker command — remember
[`celery-beat-and-worker-includes`](memory): **new task modules must join the
include list, and the worker does not hot-reload.**

**3. Staggered scheduled work**

Today the weekly AI-Visibility sweep and the 14-day auto-recrawl fire for
everyone on a beat schedule. With agencies, one beat tick could enqueue
hundreds of jobs. Fix: spread each org's scheduled work deterministically
across the window using `hash(org_id) % window_minutes`. Same total throughput,
no thundering herd.

### Cost control

Agency slabs multiply LLM and DataForSEO spend. Two guards:

- **Pooled counters** (`org_usage_counters`) — articles, manual re-crawls,
  AI-Visibility runs and pitch audits are checked-and-incremented atomically
  before the work is enqueued, never after. Same discipline as the existing
  `ai_visibility_last_run_at` guard on
  [`subscriptions`](core/database/models/subscription.py).
- **Per-org monthly spend ceiling** — a soft alert to us at 80% of expected
  COGS, hard stop with a clear in-app message at 150%. Protects against a
  single pathological tenant.

---

## 12. Pricing — three agency slabs

### Positioning

The existing ladder tops out at **Growth ₹8,499/mo for ONE website**. The agency
slabs are priced per client site far below that, which makes the value story
obvious on a sales call: *"Growth is ₹8,499 for one site. Studio is ₹2,500 per
site."*

Existing internal tier ids (`free`, `audit`, `starter`, `pro`, `agency`) are
kept. The current `agency` tier (rank 4, "PRO", contact-sales) is **replaced**
by these three. New internal ids: `agency_studio`, `agency_pro`,
`agency_network`, all at rank 4+ in
[`TIER_RANK`](modules/billing/entitlements.py).

### The three slabs

All prices **exclusive of 18% GST**, consistent with
[`plans.ts`](Frontend/AI-SEO-OS/src/lib/plans.ts). Annual = 20% off, matching
the existing Growth discount ratio.

| | **STUDIO** | **AGENCY** | **NETWORK** |
|---|---|---|---|
| **Monthly** | **₹24,999/mo** | **₹49,999/mo** | **₹99,999/mo** |
| **Annual** (billed yearly) | ₹19,999/mo<br>₹2,39,988/yr | ₹39,999/mo<br>₹4,79,988/yr | ₹79,999/mo<br>₹9,59,988/yr |
| Effective cost per site | ₹2,500 | ₹2,000 | ₹1,667 |
| **Client sites** | **10** | **25** | **60** |
| **Team seats** | **3** | **10** | **Unlimited** |
| Client portal logins | Unlimited | Unlimited | Unlimited |
| Pages crawled per site | 1,500 | 2,500 | 5,000 |
| **Pooled AI articles / mo** | 40 | 120 | 350 |
| Automatic re-crawl cadence | 14-day | 7-day | 7-day |
| Manual re-crawls / mo (pooled) | 20 | 75 | Unlimited |
| AI Visibility runs | Monthly, 3 engines | Bi-weekly, 3 engines | Weekly, 3 engines |
| Page restructures / mo (pooled) | 20 | 60 | Unlimited |
| White-label (logo + colour + PDF) | ✓ | ✓ | ✓ |
| Portfolio view + attention feed | ✓ | ✓ | ✓ |
| Bulk multi-site actions | ✗ | ✓ | ✓ |
| Cross-client benchmarking | ✗ | ✓ | ✓ |
| **Pitch Mode audits / mo** | 3 | 15 | Unlimited |
| Concurrent crawls | 2 | 4 | 8 |
| API access | ✗ | Read-only | Full + webhooks |
| Support | Email, 48h | Priority 24h + onboarding call | Dedicated manager + WhatsApp/Slack |
| Onboarding | Self-serve | Guided setup session | White-glove migration |

### Add-ons (all slabs)

| Add-on | Price |
|---|---|
| Extra client site | ₹1,999 / site / month |
| Extra seat (Studio & Agency) | ₹1,499 / seat / month |
| Article credit top-up | ₹4,999 per 25 articles |
| Extra Pitch Mode audits | ₹2,999 per 10 |

Add-ons matter more than they look: they let an agency grow *inside* a slab
instead of hitting a wall and shopping around, and they turn every "can I have
a bit more?" conversation into revenue instead of a discount request.

### Why these numbers

- A mid-size Indian agency bills ₹25,000–1,00,000 per client per month. At 10
  clients that's ₹2.5–10 lakh monthly revenue. Studio at ₹24,999 is **2.5–10%
  of revenue** — squarely inside normal tooling spend.
- Global comparison: Ahrefs Enterprise ≈ ₹83,000/mo, Semrush Business ≈
  ₹42,000/mo — and neither does AEO/GEO or white-labelled client portals. We
  are cheaper *and* differentiated.
- COGS check: at ~₹600–900 per full site analysis per month plus pooled article
  generation, Studio lands around 35–40% COGS, improving on the higher slabs as
  pooled quotas grow sub-linearly with price. Healthy.
- Slab 3 is deliberately priced so that **slab 2 looks like the sensible
  choice** — classic anchoring. Most agencies will land on Agency at ₹49,999.

### Billing implementation

Six new Razorpay plans (3 slabs × monthly/annual) at **GST-inclusive gross
amounts**, exactly as done for the current tiers. New settings keys in
[`core/config/settings.py`](core/config/settings.py):

```
RAZORPAY_PLAN_AGENCY_STUDIO_MONTHLY / _ANNUAL
RAZORPAY_PLAN_AGENCY_PRO_MONTHLY    / _ANNUAL
RAZORPAY_PLAN_AGENCY_NETWORK_MONTHLY/ _ANNUAL
```

Registered in `_PLAN_SETTING` and `VALID_TIERS` in
[`razorpay_client.py`](modules/billing/razorpay_client.py). The subscription
attaches to `org_id`, not `user_id`.

Self-serve checkout for **Studio**; **Agency** and **Network** go through the
contact form first (the existing `contactSales` flag on
[`plans.ts`](Frontend/AI-SEO-OS/src/lib/plans.ts) already supports this) —
because at ₹50k+/mo a human conversation converts far better than a card form,
and it lets you learn what agencies actually want.

---

## 13. Migration strategy — no downtime, no broken customers

Every existing paying customer must keep working through this. The approach is
**expand → dual-write → backfill → switch reads → contract**, four migrations
across two releases.

### Migration A — expand (additive only, zero risk)

Creates the five new tables and adds the new nullable columns. Nothing reads
them yet. Down-revision from the current head `e9f0a1b2c3d4`.

### Migration B — backfill

For every existing user, in one transaction per user:

```
org  = Organization(name=user.company_name,
                    slug=slugify(company_name)+short_uuid,
                    kind='personal',
                    plan_tier=user.plan_tier,
                    subscription_status=user.subscription_status)
org_members += (org, user, role='owner')
websites      SET org_id = org.id WHERE user_id = user.id
subscriptions SET org_id = org.id WHERE user_id = user.id
```

Idempotent — safe to re-run. Verified by a post-check that asserts
`COUNT(websites WHERE org_id IS NULL) == 0`.

### Dual-write window (one full release)

Anything that writes `users.plan_tier` / `subscription_status` also writes the
org's copy, and vice versa. `websites.user_id` keeps being set on creation.
This means we can roll back the release without losing data.

### Switch reads

The access layer starts resolving through `org_id`. `entitlements.py` resolves
the tier from the **org**, not the user. `/me` and `/login` stop doing
`scalar_one_or_none()` on websites and return a **list** plus the active org.

### Migration C — contract (next release, after soak)

`ALTER TABLE websites ALTER COLUMN org_id SET NOT NULL`, drop
`websites.user_id`, drop `users.plan_tier`, `users.subscription_status`.

### Frontend compatibility

`/me` changes shape. To avoid a hard cutover, it returns **both** for one
release:

```jsonc
{
  "user": { ... },
  "website_id": "<uuid>",        // deprecated: first website, keeps old FE alive
  "org": { "id", "name", "kind", "plan_tier", "role", "branding" },
  "websites": [ { "id", "domain", "client_id", "client_name" } ]
}
```

Old frontend keeps reading `website_id` and works. New frontend reads `websites`.

### Rollback plan

Each step is reversible until Migration C. If anything looks wrong after
"switch reads", redeploy the previous image — the dual-written data means the
old code path still has everything it needs.

---

## 14. Build phases

Each phase ends in a shippable, verifiable state. **Do not start a phase before
its predecessor's acceptance criteria pass.**

### Phase 0 — Tenant isolation hardening 🔴 SECURITY, ship standalone ✅ DONE

Fix the live IDOR before anything else. This ships on its own, before any
agency work, because it's a current production data-leak risk.

- ✅ Create `apps/api/access.py` with `resolve_website()` (pre-org version:
  resolves via `websites.user_id`, admin bypass preserved)
- ✅ Convert all 30 client-facing `website_id` endpoints to use it
  (16 further `{website_id}` routes are admin-only and keep their own auth)
- ✅ 404-not-403 on cross-tenant access everywhere
- ✅ Write `tests/test_tenant_isolation.py` — both the AST static guard and the
  auto-discovered live cross-tenant sweep
- ✅ Frontend: add the bearer token to the 10 calls that sent none

**Done when:** the live guard hits every `{website_id}` route with a foreign
token and gets 404 on 100% of them; the AST guard fails the build on a
deliberately unscoped test endpoint. — **Both verified.** See the Progress Log
at the top for the full write-up.

### Phase 1 — Organization layer ✅ DONE

- ✅ Models: `Organization`, `OrgMember`, `Client`, `OrgInvitation`,
  `OrgUsageCounter` in `core/database/models/organization.py`
- ✅ Migrations A + B (expand, backfill) — `0a9e5d3c71bf`, idempotent + reversible
- ✅ JWT gains `org` claim; `AccessContext` becomes org-aware
- ✅ `/me` returns the new shape (with the deprecated `website_id` kept)
- ✅ Dual-write helpers for plan tier / subscription status (`orgs.set_plan`)

**Done when:** every existing user has exactly one org with themselves as
owner; every website has a non-null `org_id`; the current single-site dashboard
works completely unchanged for an existing customer. — **All three verified on
the live dev database.** See the Progress Log at the top.

### Phase 2 — Entitlements v2 ✅ DONE

- ✅ `entitlements.py` resolves tier from the **org**
- ✅ Add `agency_studio` / `agency_pro` / `agency_network` to `TIER_RANK`,
  `WEBSITE_LIMITS`, `PAGE_LIMITS`, `SEAT_LIMITS` (new), and the pooled
  `MONTHLY_QUOTAS` (new)
- ✅ `org_usage_counters` check-and-increment helper, atomic, called **before**
  enqueue (`modules/billing/quotas.py`)
- ✅ Mirror everything in `featureTiers.ts`

**Done when:** an org at its site cap gets a clean 403 with the upgrade payload;
a pooled article quota decrements exactly once per generation and blocks at zero.
— **Verified**, including a 20-way concurrent race against a cap of 3.

### Phase 3 — Agency shell + portfolio UI ✅ DONE

- ✅ Routes `/agency`, `/agency/site/:websiteId`
- ✅ Org state on `AuthContext` (active org, role, branding, website list) —
  folded into the existing provider rather than adding a second one
- ✅ Portfolio table + top stat strip + attention feed
- ✅ Site switcher in `ContentTopbar`
- ✅ **Reuses `DashboardShell`, `Sidebar`, `shellTheme` and every existing
  `--shell-*` / `--surface-*` token. No new colours. No redesign.**

**Done when:** an agency org with 10 seeded sites renders the portfolio, and
clicking a site opens the existing dashboard fully functional, in both light
and dark mode. — **Verified** on a seeded agency; query count proven constant
from 2 to 30 sites.

### Phase 4 — Team, roles, invites ✅ DONE

- ✅ Role enforcement (`require_capability`) + `roles.ts` UI mirror
- ✅ `/agency/team` — member list, role change, remove, seat counter
- ✅ Email invitation flow (reuses `modules/notifications`)
- ✅ Seat cap enforced server-side on invite acceptance

**Done when:** a `strategist` gets 403 on billing and member endpoints; seat cap
blocks the 4th member on Studio with an upgrade prompt. — **Both verified**, in
tests and in a browser.

### Phase 5 — Client folders + client portal ✅ DONE

- ✅ `Client` CRUD, assign websites to clients, archive/unarchive
- ✅ `client_viewer` role with `client_id` scoping
- ✅ Read-only portal MODE threaded through the existing dashboard shell — no
  separate `/portal` route, which would have meant a second copy of every tab
  drifting out of step
- ✅ Invite-a-client flow (Phase 4's invitation path, role `client_viewer`)

**Done when:** a client viewer sees exactly one client's sites, every write
endpoint returns 403 for them, and no OPSYRA branding or pricing appears
anywhere in their session. — **All three verified**, in tests and in a browser.

### Phase 6 — White-labelling ✅ DONE

- ✅ Branding fields + logo upload + hex validation + contrast-derived `--on-green`
- ✅ `BrandThemeProvider` injecting the five accent variables
- ✅ Branded PDF in `modules/reporting/templates`
- ✅ Branded emails to client viewers (the invite — the only mail they receive today)

**Done when:** setting an accent hex re-themes the agency dashboard, the client
portal and the exported PDF, with readable contrast in light and dark mode. —
**Verified** in tests and a browser. See the Progress Log at the top.

### Phase 7 — Billing ✅ DONE

All four gaps listed here in v1.2 are closed: the plans exist, `register()`
labels an agency org correctly, agency signup no longer demands a website, and
`POST /api/v1/admin/provision-agency` sits behind the contact-sales form.

- ✅ Eight Razorpay plans (6 slabs + 2 add-ons) at GST-inclusive gross amounts,
  created by `scripts/create_razorpay_plans.py`
- ✅ Settings keys + `_PLAN_SETTING` + `VALID_TIERS`
- ✅ Subscription attached to `org_id`, `billing` capability required
- ✅ Studio self-serve at signup; Agency/Network stay contact-sales
- ✅ Add-on purchase flow (extra sites / seats / article + pitch credits)
- ✅ `/agency/billing` — plan, pooled meters, add-ons, credits, receipts
- ✅ **Pooled quotas actually enforced** (Phase 2 built them; nothing called them)

**Done when:** a Studio checkout completes end-to-end on Razorpay test keys, the
org activates, and site/seat caps reflect the purchased slab. — **Verified**
against real Razorpay test-mode objects with genuine signatures; see the
Progress Log. The card step inside Razorpay's own iframe is the one part not
automated.

### Phase 8 — Bulk actions, Pitch Mode, queue fairness

*See the Progress Log for what has shipped; 8a is done.*

- `bulk` Celery queue + worker include list + compose command ✅
- Per-org crawl semaphore in Redis ✅
- Staggered beat scheduling by `hash(org_id)` ✅ (blake2b, not `hash()` — see 8a)
- Bulk re-crawl / bulk export / bulk AI-Visibility
- Pitch Mode: capped audit, quota, 30-day expiry, convert-to-client
- Cross-client benchmarking (Agency+)

**Done when:** 60 simultaneous bulk crawls never exceed the org's concurrency
cap and never delay a different tenant's interactive crawl.

### Phase 9 — Scale hardening

- Index review against real query plans (`EXPLAIN` on portfolio queries)
- Optional Postgres RLS on `websites` and heavy child tables
- Per-org observability: crawls, LLM spend, error rate, quota burn
- Load test: 50 orgs × 25 sites = 1,250 websites; portfolio must render < 500ms
- Migration C (contract: drop the deprecated columns)

**Done when:** the load test passes and per-org spend dashboards are live.

### Phase 10 — Future (not in scope now)

Custom domains (`app.agency.com` + automated TLS), public API + webhooks,
Slack/WhatsApp alerting, agency-to-agency white-label reselling, scheduled
auto-emailed client reports.

---

## 15. What could go wrong, and what we do about it

| Risk | Impact | Mitigation |
|---|---|---|
| A forgotten scope check leaks one tenant's data to another | Catastrophic — company-ending for a B2B tool | Phase 0 single gate + AST guard test + auto-discovered live cross-tenant sweep; optional RLS in Phase 9 |
| Backfill migration corrupts existing paying customers | Severe | Additive-only expand; idempotent backfill; dual-write window; full rollback until Migration C; dry-run on a production snapshot first |
| One agency's bulk actions degrade everyone | High churn risk | Per-org semaphore, `bulk` low-priority queue, staggered beat |
| Agency LLM/DataForSEO spend exceeds revenue | Margin collapse | Pooled quotas checked before enqueue, per-org spend ceiling with alert at 80% |
| Two parallel ownership models creep back in | Slow rot, future leaks | Universal org layer — no agency branch anywhere; enforced by the AST guard |
| Frontend breaks on the `/me` shape change | Customer-visible outage | `/me` returns both shapes for a full release |
| Agencies share one login instead of buying seats | Lost revenue + no usage data | Client viewers are free and unlimited; staff seats priced low enough (₹1,499) that sharing isn't worth the hassle |
| `plan_tier` drift between user and org during dual-write | Wrong entitlements | Single dual-write helper, never direct assignment; a reconciliation check in the existing billing sweep |
| Worker runs stale code after a task-module change | Silent "feature doesn't work" | Known issue — `docker compose restart worker` after editing any task module; new modules must join the `-I` include list |

---

## 16. Success criteria for the whole project

**Technical**
- Zero cross-tenant data access — the live isolation sweep passes on 100% of
  `{website_id}` routes
- Portfolio view renders 60 sites in under 500ms
- No existing customer experiences any change in behaviour
- Per-org crawl concurrency respected under a 1,250-site load test

**Product**
- An agency can go from signup to 10 client sites analysed without contacting us
- A client viewer session contains zero OPSYRA branding
- Pitch Mode produces a client-ready branded PDF in under 10 minutes from URL

**Business**
- Agency slab gross margin ≥ 60% after LLM + DataForSEO COGS
- Pricing page communicates the per-site value story clearly enough that
  inbound agency leads ask about slabs, not about whether it's possible

---

## 17. Implementation rules (read before writing any code)

1. **Follow this architecture.** If reality forces a deviation, update this
   document in the same commit as the code.
2. **Never bypass `resolve_website()`.** No route queries `Website` by id.
3. **Never branch on "is this an agency".** Branch on plan tier or role. There
   is one code path.
4. **Keep the theme.** Every new surface uses the existing `--shell-*` /
   `--surface-*` tokens and the `DashboardShell` / `Sidebar` primitives. No new
   colour literals, no new spacing system, no component library. White-labelling
   overrides exactly five accent variables and nothing else.
5. **Mirror, don't duplicate.** `roles.ts` mirrors the backend permission dict;
   `featureTiers.ts` mirrors `entitlements.py`. Backend is always the security
   boundary; the frontend copy is cosmetics only.
6. **Quotas are checked before enqueue, atomically, never after.**
7. **Restart the worker** after touching any task module, and add new task
   modules to the worker's `-I` include list.
8. **Every phase ships green.** Its acceptance criteria are tests, not opinions.
9. **UI isn't done until it has been used in a browser.** Log in as the user
   would and click through it. Phase 3 passed every API test and typecheck and
   was still unreachable, because nothing routed to it.

---

*End of plan.*
