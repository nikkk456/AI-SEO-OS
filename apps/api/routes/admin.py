"""
Admin API — hardened control plane.

Authentication is email + password + TOTP 2FA, delivered over an httpOnly,
secure, sameSite=strict session cookie (no token in localStorage). The session
cookie is scoped to /api/v1 so the admin's read-only inspection of client website
endpoints (which bypass entitlement gates via require_feature) keeps working off
the same secure credential. Mutating admin requests carry a double-submit CSRF
token. Failed logins are rate-limited + locked out, and every attempt is audited.

Login flow:
  POST /api/v1/admin/login        {email, password}     -> sets admin_mfa cookie
  POST /api/v1/admin/login/totp   {code}                -> sets admin_session + admin_csrf
  GET  /api/v1/admin/me                                 -> session check + last-login
  POST /api/v1/admin/logout                             -> revoke + clear cookies
  GET  /api/v1/admin/login-logs                         -> audit trail

Admins are provisioned with scripts/seed_admin.py (no public enrolment route).
"""

from __future__ import annotations

from datetime import datetime, timezone

import redis as _redis_lib
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from core.database import get_db
from core.database.models import (
    AdminLoginLog,
    AdminUser,
    BusinessUnderstanding,
    Entity,
    Page,
    TopicalAuthorityScore,
    User,
    Website,
)
from core.logging import get_logger
from modules.admin import security as sec

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

# Public (no-auth) router for settings the client website must read, e.g. the
# screenshot-ban flag. Registered separately in routes/__init__.py.
public_router = APIRouter(prefix="/api/v1", tags=["settings"])

_MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

# ---------------------------------------------------------------------------
# Global runtime flags (Redis-backed so they survive API restarts and are shared
# across all worker processes — no DB migration needed for a temporary toggle).
# ---------------------------------------------------------------------------

_SCREENSHOT_BAN_KEY = "setting:screenshot_ban"
_DEVTOOLS_BAN_KEY = "setting:devtools_ban"


def _get_screenshot_ban() -> bool:
    """Read the screenshot-ban flag. Fail-open (False = screenshots allowed) if
    Redis is unreachable, so a Redis outage never blacks out the site."""
    try:
        r = _redis_lib.from_url(settings.redis_url)
        return r.get(_SCREENSHOT_BAN_KEY) == b"1"
    except Exception as exc:  # noqa: BLE001 — fail open on any Redis error
        logger.warning("screenshot_ban_read_failed", error=str(exc))
        return False


def _set_screenshot_ban(enabled: bool) -> None:
    r = _redis_lib.from_url(settings.redis_url)
    r.set(_SCREENSHOT_BAN_KEY, b"1" if enabled else b"0")


def _get_devtools_ban() -> bool:
    """Read the devtools/inspect-ban flag. Fail-open (False = devtools allowed)
    if Redis is unreachable, so a Redis outage never blacks out the site."""
    try:
        r = _redis_lib.from_url(settings.redis_url)
        return r.get(_DEVTOOLS_BAN_KEY) == b"1"
    except Exception as exc:  # noqa: BLE001 — fail open on any Redis error
        logger.warning("devtools_ban_read_failed", error=str(exc))
        return False


def _set_devtools_ban(enabled: bool) -> None:
    r = _redis_lib.from_url(settings.redis_url)
    r.set(_DEVTOOLS_BAN_KEY, b"1" if enabled else b"0")


# ---------------------------------------------------------------------------
# Request helpers + cookie management
# ---------------------------------------------------------------------------

def _client_ip(request: Request) -> str:
    """Best-effort client IP, honouring a reverse proxy's X-Forwarded-For."""
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _user_agent(request: Request) -> str:
    return (request.headers.get("user-agent") or "")[:512]


def _cookie_secure() -> bool:
    # HTTP is only used locally; require Secure everywhere else.
    return settings.app_env != "development"


def _set_session_cookies(response: Response, token: str, csrf: str) -> None:
    max_age = settings.admin_session_hours * 3600
    response.set_cookie(
        sec.ADMIN_SESSION_COOKIE, token,
        max_age=max_age, httponly=True, secure=_cookie_secure(),
        samesite="strict", path="/api/v1",
    )
    # Readable by JS so the SPA can echo it in the X-CSRF-Token header.
    # Scoped to "/" (not /api/v1): the admin SPA lives at /admin/*, and
    # document.cookie only exposes cookies whose Path is a prefix of the current
    # page path. A /api/v1-scoped cookie is invisible to the SPA, so the CSRF
    # header would never be sent and every admin mutation would 403. The httpOnly
    # session cookie can stay at /api/v1 — it's sent automatically, never read by JS.
    response.set_cookie(
        sec.ADMIN_CSRF_COOKIE, csrf,
        max_age=max_age, httponly=False, secure=_cookie_secure(),
        samesite="strict", path="/",
    )


def _clear_session_cookies(response: Response) -> None:
    response.delete_cookie(sec.ADMIN_SESSION_COOKIE, path="/api/v1")
    response.delete_cookie(sec.ADMIN_CSRF_COOKIE, path="/")


def _set_mfa_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        sec.ADMIN_MFA_COOKIE, token,
        max_age=5 * 60, httponly=True, secure=_cookie_secure(),
        samesite="strict", path="/api/v1/admin",
    )


def _clear_mfa_cookie(response: Response) -> None:
    response.delete_cookie(sec.ADMIN_MFA_COOKIE, path="/api/v1/admin")


async def _audit(
    db: AsyncSession, email: str, outcome: str, request: Request,
    admin_id=None,
) -> None:
    """Record one login attempt. Best-effort — never let auditing break login."""
    try:
        db.add(AdminLoginLog(
            email=email[:256], admin_id=admin_id, ip=_client_ip(request)[:64],
            user_agent=_user_agent(request), outcome=outcome,
        ))
        await db.commit()
    except Exception as exc:  # noqa: BLE001
        logger.warning("admin_audit_write_failed", error=str(exc))
        await db.rollback()


# ---------------------------------------------------------------------------
# Admin session dependency (used by every protected admin endpoint)
# ---------------------------------------------------------------------------

async def _require_admin(request: Request) -> dict:
    """Authorise an admin request via the session cookie, and enforce CSRF
    (double-submit) on mutating methods. Returns the session payload."""
    payload = await sec.verify_session(request.cookies.get(sec.ADMIN_SESSION_COOKIE))
    if not payload:
        raise HTTPException(status_code=401, detail="Admin session required")

    if request.method in _MUTATING_METHODS:
        header_csrf = request.headers.get("x-csrf-token")
        if not header_csrf or header_csrf != payload.get("csrf"):
            raise HTTPException(status_code=403, detail="Invalid CSRF token")
    return payload


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class AdminLoginRequest(BaseModel):
    email: str
    password: str


class AdminTotpRequest(BaseModel):
    code: str


class ScreenshotBanRequest(BaseModel):
    enabled: bool


class DevToolsBanRequest(BaseModel):
    enabled: bool


# ---------------------------------------------------------------------------
# Auth: step 1 — email + password
# ---------------------------------------------------------------------------

@router.post("/login")
async def admin_login(
    body: AdminLoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Validate email + password. On success, set a short-lived MFA-pending cookie
    and ask the client for the TOTP code. Responses are deliberately generic so an
    attacker cannot tell which factor failed or whether the email exists."""
    email = (body.email or "").strip().lower()
    ip = _client_ip(request)
    generic_401 = HTTPException(status_code=401, detail="Invalid credentials")

    if await sec.is_locked(email, ip):
        await _audit(db, email, "locked", request)
        raise HTTPException(
            status_code=429,
            detail=f"Too many attempts. Try again in {settings.admin_lockout_minutes} minutes.",
        )

    admin = (
        await db.execute(select(AdminUser).where(AdminUser.email == email))
    ).scalar_one_or_none()

    if admin is None:
        await sec.record_failure(email, ip)
        await _audit(db, email, "bad_email", request)
        raise generic_401
    if admin.disabled:
        await _audit(db, email, "disabled", request, admin_id=admin.id)
        raise generic_401
    if not sec.verify_password(body.password, admin.password_hash):
        await sec.record_failure(email, ip)
        await _audit(db, email, "bad_password", request, admin_id=admin.id)
        raise generic_401
    if not admin.totp_enabled or not admin.totp_secret:
        # Misconfigured admin — must finish enrolment via scripts/seed_admin.py.
        await _audit(db, email, "no_totp", request, admin_id=admin.id)
        raise HTTPException(status_code=403, detail="Two-factor authentication is not set up for this account.")

    token = sec.make_mfa_pending_token(str(admin.id), admin.email)
    _set_mfa_cookie(response, token)
    logger.info("admin_login_password_ok", email=email)
    return {"status": "mfa_required"}


# ---------------------------------------------------------------------------
# Auth: step 2 — TOTP (or backup code)
# ---------------------------------------------------------------------------

@router.post("/login/totp")
async def admin_login_totp(
    body: AdminTotpRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Complete login by verifying the Authenticator code (or a one-time backup
    code). On success, issue the secure session + CSRF cookies."""
    pending = sec.decode_mfa_pending_token(request.cookies.get(sec.ADMIN_MFA_COOKIE))
    if not pending:
        raise HTTPException(status_code=401, detail="Your login session expired. Please sign in again.")

    email = pending.get("email", "")
    ip = _client_ip(request)

    if await sec.is_locked(email, ip):
        await _audit(db, email, "locked", request)
        raise HTTPException(
            status_code=429,
            detail=f"Too many attempts. Try again in {settings.admin_lockout_minutes} minutes.",
        )

    admin = (
        await db.execute(select(AdminUser).where(AdminUser.id == pending["sub"]))
    ).scalar_one_or_none()
    if admin is None or admin.disabled or not admin.totp_secret:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    secret = sec.decrypt_totp_secret(admin.totp_secret)
    code_ok = sec.verify_totp(secret, body.code)

    if not code_ok:
        # Fall back to a one-time backup recovery code.
        remaining = sec.consume_backup_code(body.code, admin.backup_codes)
        if remaining is not None:
            admin.backup_codes = remaining
            code_ok = True

    if not code_ok:
        await sec.record_failure(email, ip)
        await _audit(db, email, "bad_totp", request, admin_id=admin.id)
        raise HTTPException(status_code=401, detail="Invalid authentication code")

    # Success — clear throttle, mint session, record telemetry.
    await sec.clear_failures(email, ip)
    token, csrf = await sec.make_session(str(admin.id), admin.email)

    admin.last_login_at = datetime.now(timezone.utc)
    admin.last_login_ip = ip[:64]
    admin.last_login_ua = _user_agent(request)
    await db.commit()
    await _audit(db, email, "success", request, admin_id=admin.id)

    _set_session_cookies(response, token, csrf)
    _clear_mfa_cookie(response)
    logger.info("admin_login_success", email=email)
    return {
        "status": "ok",
        "email": admin.email,
        "last_login_at": admin.last_login_at.isoformat(),
    }


# ---------------------------------------------------------------------------
# Session info / logout
# ---------------------------------------------------------------------------

@router.get("/me")
async def admin_me(
    payload: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Confirm the session and return identity + last-login telemetry for the UI."""
    admin = (
        await db.execute(select(AdminUser).where(AdminUser.id == payload["sub"]))
    ).scalar_one_or_none()
    if admin is None or admin.disabled:
        raise HTTPException(status_code=401, detail="Admin session required")
    return {
        "email": admin.email,
        "last_login_at": admin.last_login_at.isoformat() if admin.last_login_at else None,
        "last_login_ip": admin.last_login_ip,
        "last_login_ua": admin.last_login_ua,
    }


@router.post("/logout")
async def admin_logout(request: Request, response: Response) -> dict:
    """Revoke the current session (Redis jti) and clear cookies. Tolerant of an
    already-invalid session so logout always succeeds."""
    payload = await sec.verify_session(request.cookies.get(sec.ADMIN_SESSION_COOKIE))
    if payload and payload.get("jti"):
        await sec.revoke_session(payload["jti"])
    _clear_session_cookies(response)
    return {"status": "logged_out"}


# ---------------------------------------------------------------------------
# Audit log view
# ---------------------------------------------------------------------------

@router.get("/login-logs")
async def list_login_logs(
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Recent admin login attempts (latest 100), for the security audit panel."""
    rows = (
        await db.execute(
            select(AdminLoginLog).order_by(AdminLoginLog.created_at.desc()).limit(100)
        )
    ).scalars().all()
    return {
        "logs": [
            {
                "email": r.email,
                "ip": r.ip,
                "user_agent": r.user_agent,
                "outcome": r.outcome,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


# ---------------------------------------------------------------------------
# GET /api/v1/admin/websites
# ---------------------------------------------------------------------------

@router.get("/websites")
async def list_websites(
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """List every registered website with user info and pipeline stats."""

    page_count_sq = (
        select(func.count(Page.id))
        .where(Page.website_id == Website.id)
        .scalar_subquery()
    )
    entity_count_sq = (
        select(func.count(Entity.id))
        .where(Entity.website_id == Website.id)
        .scalar_subquery()
    )
    has_analysis_sq = (
        select(func.count(BusinessUnderstanding.id))
        .where(BusinessUnderstanding.website_id == Website.id)
        .scalar_subquery()
    )
    has_phase3_sq = (
        select(func.count(TopicalAuthorityScore.id))
        .where(TopicalAuthorityScore.website_id == Website.id)
        .scalar_subquery()
    )

    result = await db.execute(
        select(
            Website,
            User.email,
            User.company_name,
            User.plan_tier,
            User.subscription_status,
            page_count_sq.label("page_count"),
            entity_count_sq.label("entity_count"),
            has_analysis_sq.label("has_analysis"),
            has_phase3_sq.label("has_phase3"),
        )
        .outerjoin(User, Website.user_id == User.id)
        .order_by(Website.created_at.desc())
    )
    rows = result.all()

    from modules.billing.entitlements import resolve_tier

    websites_out = []
    for row in rows:
        website: Website = row[0]
        websites_out.append({
            "id": str(website.id),
            "domain": website.domain,
            "root_url": website.root_url,
            "created_at": website.created_at.isoformat(),
            "user": {
                "email": row.email or "—",
                "company_name": row.company_name or "—",
                "tier": resolve_tier(row.plan_tier, row.subscription_status),
                "plan_tier": row.plan_tier,
                "subscription_status": row.subscription_status,
            },
            "stats": {
                "pages_crawled": row.page_count or 0,
                "entities": row.entity_count or 0,
                "analyzed": (row.has_analysis or 0) > 0,
                "phase3_done": (row.has_phase3 or 0) > 0,
            },
        })

    return {"total": len(websites_out), "websites": websites_out}


# ---------------------------------------------------------------------------
# GET /api/v1/admin/stats — platform-wide aggregate KPIs (Overview tab)
# ---------------------------------------------------------------------------

@router.get("/stats")
async def admin_stats(
    _: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Platform-wide KPIs for the admin Overview: user plan/status breakdown,
    active accounts, a 30-day signup trend, the crawl→analyse→strategy pipeline
    funnel, and content totals. A handful of grouped aggregates — all cheap."""

    from datetime import timedelta

    from modules.billing.entitlements import TIER_RANK, resolve_tier

    # --- Users: plan tier × subscription status (one grouped scan) -----------
    tier_order = list(TIER_RANK.keys())  # free, audit, starter, pro, agency
    status_keys = ["pending_payment", "active", "past_due", "cancelled"]

    by_tier = {t: 0 for t in tier_order}
    by_status = {s: 0 for s in status_keys}
    total_users = 0
    active_users = 0

    rows = (
        await db.execute(
            select(User.plan_tier, User.subscription_status, func.count(User.id))
            .group_by(User.plan_tier, User.subscription_status)
        )
    ).all()
    for plan_tier, sub_status, count in rows:
        count = count or 0
        total_users += count
        eff = resolve_tier(plan_tier, sub_status)
        by_tier[eff] = by_tier.get(eff, 0) + count
        status = (sub_status or "pending_payment")
        by_status[status] = by_status.get(status, 0) + count
        if sub_status == "active":
            active_users += count

    # --- Signup trend: new accounts per day over the last 30 days -----------
    since = datetime.now(timezone.utc) - timedelta(days=29)
    day = func.date_trunc("day", User.created_at)
    signup_rows = (
        await db.execute(
            select(day.label("d"), func.count(User.id))
            .where(User.created_at >= since)
            .group_by(day)
            .order_by(day)
        )
    ).all()
    counts_by_day = {
        (d.date().isoformat() if d else None): c for d, c in signup_rows
    }
    today = datetime.now(timezone.utc).date()
    signups_daily = []
    for i in range(30):
        iso = (today - timedelta(days=29 - i)).isoformat()
        signups_daily.append({"date": iso, "count": counts_by_day.get(iso, 0)})
    new_users_30d = sum(p["count"] for p in signups_daily)

    # --- Pipeline funnel + content totals ------------------------------------
    total_websites = (await db.execute(select(func.count(Website.id)))).scalar() or 0
    total_pages = (await db.execute(select(func.count(Page.id)))).scalar() or 0
    total_entities = (await db.execute(select(func.count(Entity.id)))).scalar() or 0

    crawled_sites = (
        await db.execute(select(func.count(func.distinct(Page.website_id))))
    ).scalar() or 0
    analyzed_sites = (
        await db.execute(select(func.count(func.distinct(BusinessUnderstanding.website_id))))
    ).scalar() or 0
    strategy_sites = (
        await db.execute(select(func.count(func.distinct(TopicalAuthorityScore.website_id))))
    ).scalar() or 0

    return {
        "users": {
            "total": total_users,
            "active": active_users,
            "new_30d": new_users_30d,
            "by_tier": by_tier,
            "by_status": by_status,
            "signups_daily": signups_daily,
        },
        "pipeline": {
            "websites": total_websites,
            "crawled": crawled_sites,
            "analyzed": analyzed_sites,
            "strategy": strategy_sites,
        },
        "content": {
            "pages": total_pages,
            "entities": total_entities,
        },
    }


# ---------------------------------------------------------------------------
# Screenshot-ban toggle (TEMPORARY)
# ---------------------------------------------------------------------------

@router.get("/screenshot-ban")
async def get_screenshot_ban_admin(_: dict = Depends(_require_admin)) -> dict:
    """Current screenshot-ban state, for the admin toggle to render."""
    return {"enabled": _get_screenshot_ban()}


@router.post("/screenshot-ban")
async def set_screenshot_ban(
    body: ScreenshotBanRequest,
    _: dict = Depends(_require_admin),
) -> dict:
    """Enable/disable the site-wide screenshot ban. Admin only."""
    _set_screenshot_ban(body.enabled)
    logger.info("screenshot_ban_set", enabled=body.enabled)
    return {"enabled": body.enabled}


@public_router.get("/screenshot-ban")
async def get_screenshot_ban_public() -> dict:
    """Public read so the client website knows whether to block screenshots.

    Intentionally unauthenticated — the flag carries no sensitive data and the
    site must read it before the user logs in."""
    return {"enabled": _get_screenshot_ban()}


# ---------------------------------------------------------------------------
# DevTools / inspect-ban toggle (TEMPORARY)
# ---------------------------------------------------------------------------

@router.get("/devtools-ban")
async def get_devtools_ban_admin(_: dict = Depends(_require_admin)) -> dict:
    """Current devtools-ban state, for the admin toggle to render."""
    return {"enabled": _get_devtools_ban()}


@router.post("/devtools-ban")
async def set_devtools_ban(
    body: DevToolsBanRequest,
    _: dict = Depends(_require_admin),
) -> dict:
    """Enable/disable the site-wide devtools/inspect ban. Admin only."""
    _set_devtools_ban(body.enabled)
    logger.info("devtools_ban_set", enabled=body.enabled)
    return {"enabled": body.enabled}


@public_router.get("/devtools-ban")
async def get_devtools_ban_public() -> dict:
    """Public read so the client website knows whether to block devtools.

    Intentionally unauthenticated — the flag carries no sensitive data and the
    site must read it before the user logs in."""
    return {"enabled": _get_devtools_ban()}


# ---------------------------------------------------------------------------
# Provision an agency (contact-sales slabs) — AGENCY_MODE_BUILD_PLAN.md §12
# ---------------------------------------------------------------------------
#
# Studio is self-serve; Agency and Network are sold through the contact form,
# because at ₹50k+/mo a conversation converts better than a card box. This is
# what closes that loop: after the deal is signed (and paid by invoice or a
# Razorpay payment link), an admin turns it into a working account.
#
# Deliberately NOT a payment path. It grants access on the strength of a signed
# deal, so it is admin-only, audited in the log, and every call says who did it.

class ProvisionAgencyRequest(BaseModel):
    email: str
    company_name: str
    plan_tier: str = "agency_pro"      # agency_studio | agency_pro | agency_network
    #: Optional: a temporary password. Omitted → the owner uses "forgot password".
    password: str | None = None


@router.post("/provision-agency", status_code=201)
async def provision_agency(
    body: ProvisionAgencyRequest,
    payload: dict = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Create (or upgrade) an agency workspace without a self-serve checkout.

    Idempotent on the email: an existing customer is given an agency workspace
    alongside whatever they already had, rather than having their personal
    account converted — that would silently move their own site into an agency
    they may not be paying for personally.
    """
    from modules.accounts import orgs as org_store
    from modules.billing.entitlements import AGENCY_TIERS
    from core.database.models import KIND_AGENCY, ROLE_OWNER, OrgMember, Organization

    tier = body.plan_tier.strip().lower()
    if tier not in AGENCY_TIERS:
        raise HTTPException(status_code=422, detail=f"{tier} is not an agency plan")

    email = body.email.strip().lower()
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    created_user = False
    if user is None:
        if not body.password:
            raise HTTPException(
                status_code=422,
                detail="A password is required when the owner has no account yet.",
            )
        import bcrypt
        user = User(
            email=email,
            password_hash=bcrypt.hashpw(body.password.encode(), bcrypt.gensalt()).decode(),
            company_name=body.company_name,
            subscription_status="active",
        )
        db.add(user)
        await db.flush()
        created_user = True

    # Reuse an agency workspace this person already owns, so re-running the
    # action after a plan change does not leave two agencies behind.
    existing = (await db.execute(
        select(Organization)
        .join(OrgMember, OrgMember.org_id == Organization.id)
        .where(OrgMember.user_id == user.id, Organization.kind == KIND_AGENCY,
               OrgMember.role == ROLE_OWNER)
        .limit(1)
    )).scalar_one_or_none()

    if existing is None:
        org = await org_store.create_org_for_user(
            db, user, name=body.company_name, kind=KIND_AGENCY,
            plan_tier=tier, subscription_status="active",
        )
    else:
        org = existing
        await org_store.set_plan(db, org, plan_tier=tier, subscription_status="active")

    await db.commit()
    logger.info("agency_provisioned", admin=payload.get("sub"), email=email,
                org_id=str(org.id), tier=tier, new_user=created_user)

    return {
        "org_id": str(org.id),
        "org_name": org.name,
        "plan_tier": tier,
        "owner_email": email,
        "created_user": created_user,
        "message": (
            f"{org.name} is on {tier}. "
            + ("The owner can sign in with the password you set."
               if created_user else
               "The existing account now owns this agency workspace.")
        ),
    }
