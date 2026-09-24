"""
Tenant isolation guards — the tests that keep AGENCY_MODE_BUILD_PLAN.md §5 true.

Two independent mechanisms, because they fail in different ways:

  test_every_website_route_uses_the_gate
      A STATIC guard. Parses every route module and fails if a path operation
      takes `website_id` without depending on `resolve_website`. Catches the
      mistake at author time, in CI, without a database.

  test_cross_tenant_access_returns_404
      A LIVE guard. Auto-discovers every registered `{website_id}` route from
      the OpenAPI schema and calls it with tenant A's token and tenant B's
      website id, asserting 404 on every single one. Catches the mistake even
      if someone finds a clever way past the static check.

If you are here because one of these failed: you almost certainly added an
endpoint that takes a website_id and forgot `Depends(resolve_website(...))`.
That is not a test problem. Add the dependency.
"""

from __future__ import annotations

import ast
import pathlib
import uuid

import pytest

ROUTES_DIR = pathlib.Path(__file__).resolve().parents[1] / "apps" / "api" / "routes"

# The admin router has its own hardened session auth (email + password + TOTP,
# httpOnly cookie) and is deliberately allowed to reach any website — that is
# the whole point of the admin panel. It is guarded by modules/admin/security.py,
# not by the tenant gate.
ADMIN_MODULES = {"admin.py", "admin_website.py", "admin_promo.py"}
ADMIN_PATH_PREFIX = "/api/v1/admin"

HTTP_METHODS = {"get", "post", "put", "patch", "delete"}


# ---------------------------------------------------------------------------
# 1. Static guard
# ---------------------------------------------------------------------------

def _route_functions(tree: ast.AST):
    """Yield (node, decorator_paths) for every FastAPI path operation."""
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        paths = []
        for dec in node.decorator_list:
            if (
                isinstance(dec, ast.Call)
                and isinstance(dec.func, ast.Attribute)
                and dec.func.attr in HTTP_METHODS
                and dec.args
                and isinstance(dec.args[0], ast.Constant)
            ):
                paths.append(dec.args[0].value)
        if paths:
            yield node, paths


def _uses_gate(node: ast.AST) -> bool:
    """True if any parameter default is Depends(resolve_website(...))."""
    for default in node.args.defaults + node.args.kw_defaults:
        if not isinstance(default, ast.Call):
            continue
        if getattr(default.func, "id", None) != "Depends":
            continue
        if not default.args:
            continue
        inner = default.args[0]
        name = (
            getattr(inner.func, "id", None)
            if isinstance(inner, ast.Call)
            else getattr(inner, "id", None)
        )
        if name == "resolve_website":
            return True
    return False


def test_every_website_route_uses_the_gate():
    """No client-facing endpoint may take a website_id without the gate."""
    offenders: list[str] = []

    for path in sorted(ROUTES_DIR.glob("*.py")):
        if path.name in ADMIN_MODULES:
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node, route_paths in _route_functions(tree):
            takes_website_id = any(
                a.arg == "website_id"
                for a in list(node.args.args) + list(node.args.kwonlyargs)
            )
            if not takes_website_id:
                continue
            if not _uses_gate(node):
                offenders.append(f"{path.name}::{node.name}  ({route_paths[0]})")

    assert not offenders, (
        "These endpoints take a `website_id` but do not depend on "
        "resolve_website(), so they do not enforce tenant isolation:\n  "
        + "\n  ".join(offenders)
        + "\n\nAdd `scope: WebsiteScope = Depends(resolve_website())` and read "
          "the website from `scope.website`. See apps/api/access.py."
    )


def test_no_route_queries_website_by_primary_key():
    """Ownership lives in ONE place. A route re-implementing the lookup is how
    the original IDOR happened, so the pattern itself is banned."""
    offenders: list[str] = []
    needle = "Website.id == website_id"

    for path in sorted(ROUTES_DIR.glob("*.py")):
        if path.name in ADMIN_MODULES:
            continue
        for lineno, line in enumerate(
            path.read_text(encoding="utf-8").splitlines(), 1
        ):
            if needle in line:
                offenders.append(f"{path.name}:{lineno}: {line.strip()}")

    assert not offenders, (
        "Routes must not look a website up by primary key themselves — that is "
        "what resolve_website() is for, and hand-rolled lookups are how the "
        "original data leak happened:\n  " + "\n  ".join(offenders)
    )


# ---------------------------------------------------------------------------
# 2. Live guard
# ---------------------------------------------------------------------------

def _website_routes() -> list[tuple[str, str]]:
    """Every registered client-facing {website_id} route, from the live app."""
    from apps.api.main import app

    spec = app.openapi()
    found: list[tuple[str, str]] = []
    for path, operations in spec["paths"].items():
        if "{website_id}" not in path or path.startswith(ADMIN_PATH_PREFIX):
            continue
        for method in operations:
            if method.lower() in HTTP_METHODS:
                found.append((method.upper(), path))
    return sorted(found)


def test_website_routes_were_discovered():
    """Guards the guard: if discovery silently returns nothing, the sweep below
    would vacuously pass and we would think we were covered."""
    routes = _website_routes()
    assert len(routes) >= 25, (
        f"Only discovered {len(routes)} website-scoped routes — expected the "
        "full client surface. Has the app failed to register its routers?"
    )


@pytest.mark.asyncio
async def test_cross_tenant_access_returns_404(client, tenants):
    """Tenant A must not be able to touch tenant B's website — on ANY route.

    404, never 403: a 403 would confirm the website exists, which lets an
    attacker enumerate valid ids.
    """
    token_a = tenants["a"]["token"]
    website_b = str(tenants["b"]["website_id"])

    failures: list[str] = []

    for method, path in _website_routes():
        url = path.replace("{website_id}", website_b)
        # Any other path params get a random UUID — the gate must reject before
        # those are ever looked at.
        while "{" in url:
            start = url.index("{")
            end = url.index("}", start)
            url = url[:start] + str(uuid.uuid4()) + url[end + 1 :]

        resp = await client.request(
            method,
            url,
            headers={"Authorization": f"Bearer {token_a}"},
            json={} if method in {"POST", "PATCH", "PUT"} else None,
        )

        if resp.status_code != 404:
            failures.append(
                f"{method} {path} -> {resp.status_code} "
                f"(expected 404) body={resp.text[:160]}"
            )

    assert not failures, (
        "Cross-tenant access was NOT blocked on these routes:\n  "
        + "\n  ".join(failures)
    )


@pytest.mark.asyncio
async def test_own_website_is_reachable(client, tenants):
    """The mirror image: the gate must not lock a tenant out of their OWN site.

    Without this, 'return 404 for everything' would pass the test above.
    """
    token_a = tenants["a"]["token"]
    website_a = str(tenants["a"]["website_id"])

    resp = await client.get(
        f"/api/v1/websites/{website_a}",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["id"] == website_a


@pytest.mark.asyncio
async def test_unauthenticated_access_is_rejected(client, tenants):
    """Endpoints that were previously wide open must now demand a caller."""
    website_a = str(tenants["a"]["website_id"])
    previously_public = [
        f"/api/v1/websites/{website_a}",
        f"/api/v1/websites/{website_a}/summary",
        f"/api/v1/websites/{website_a}/intelligence",
        f"/api/v1/websites/{website_a}/topics",
        f"/api/v1/websites/{website_a}/crawl-jobs",
        f"/api/v1/websites/{website_a}/pipeline-status",
        f"/api/v1/websites/{website_a}/entity-optimization",
    ]
    failures = []
    for url in previously_public:
        resp = await client.get(url)
        if resp.status_code != 401:
            failures.append(f"GET {url} -> {resp.status_code} (expected 401)")

    assert not failures, "Unauthenticated access still allowed:\n  " + "\n  ".join(
        failures
    )
