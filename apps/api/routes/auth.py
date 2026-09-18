"""
Auth routes — register, login, me.

POST /api/v1/auth/register  — create account + website + start crawl
POST /api/v1/auth/login     — get token for existing account
GET  /api/v1/auth/me        — return current user + their website_id
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import bcrypt as _bcrypt_lib
from jose import JWTError, jwt
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from core.database import get_db
from core.database.models import ROLE_CLIENT_VIEWER, Subscription, User, Website
from core.logging import get_logger
from modules.accounts import orgs as org_store
from modules.accounts import otp as otp_store
from modules.accounts.email_policy import EmailPolicyError, validate_business_email
from modules.billing import coupons, razorpay_client
from modules.notifications import EmailError, send_email, templates

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

_bearer = HTTPBearer(auto_error=False)

_ALGORITHM = "HS256"
_TOKEN_DAYS = 30


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _hash(plain: str) -> str:
    return _bcrypt_lib.hashpw(plain.encode(), _bcrypt_lib.gensalt()).decode()


def _verify(plain: str, hashed: str) -> bool:
    try:
        return _bcrypt_lib.checkpw(plain.encode(), hashed.encode())
    except Exception:
        return False


def _make_token(user_id: str, org_id: str | None = None) -> str:
    """Issue a client bearer token.

    The `org` claim selects which organization the session acts in; it is NOT
    authorisation on its own. apps/api/access.py always re-checks that the user
    actually holds an active membership in that org, so a forged or stale claim
    degrades to "sees nothing" rather than granting anything.
    """
    exp = datetime.now(timezone.utc) + timedelta(days=_TOKEN_DAYS)
    claims: dict = {"sub": user_id, "exp": exp}
    if org_id:
        claims["org"] = org_id
    return jwt.encode(claims, settings.jwt_secret, algorithm=_ALGORITHM)


def _normalise_business_email(email: str) -> str:
    """Enforce the business-email policy (when enabled) and return the normalised
    address. Raises HTTP 422 with a user-facing message on violation."""
    if not settings.enforce_business_email:
        return (email or "").strip().lower()
    try:
        return validate_business_email(email)
    except EmailPolicyError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


async def _require_email_verified(email: str) -> None:
    """Gate account creation on a live OTP verification pass for `email`."""
    if not await otp_store.is_verified(email):
        raise HTTPException(
            status_code=403,
            detail="Please verify your email with the code we sent before continuing.",
        )


async def _resolve_canonical_root(raw: str) -> tuple[str, str]:
    """Return (root_url, domain) for the entered site, following the homepage
    redirect once so e.g. `cricfight.in` is stored as its canonical host
    `www.cricfight.in`. Storing the canonical host avoids the www<->non-www
    crawl divergence at the source.

    Best-effort: on any network failure/timeout we fall back to the entered host.
    The crawler also handles redirects, so this is normalisation, not correctness —
    signup must never hang on a slow site (hence the short timeout).
    """
    raw = (raw or "").strip()
    if not raw.startswith(("http://", "https://")):
        raw = "https://" + raw
    parsed = urlparse(raw)
    if not parsed.netloc:
        return "", ""
    fallback = (f"{parsed.scheme}://{parsed.netloc}", parsed.netloc)
    try:
        async with httpx.AsyncClient(
            follow_redirects=True, timeout=5.0,
            headers={"User-Agent": "Mozilla/5.0 (compatible; SEO-OS/1.0)"},
        ) as client:
            resp = await client.get(fallback[0])
            fp = urlparse(str(resp.url))
            if fp.netloc:
                return f"{fp.scheme}://{fp.netloc}", fp.netloc
    except Exception:  # noqa: BLE001 — best-effort; fall back to entered host
        pass
    return fallback


async def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: AsyncSession = Depends(get_db),
) -> User:
    if not creds:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(creds.credentials, settings.jwt_secret, algorithms=[_ALGORITHM])
        user_id: str = payload["sub"]
    except (JWTError, KeyError):
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


def require_feature(feature: str):
    """Dependency factory: 403 unless the caller's tier unlocks `feature`.

    Usage:  current_user: User = Depends(require_feature("ai_visibility"))
    Feature keys + the tier ladder live in modules/billing/entitlements.py.

    A valid admin session (the hardened admin panel's httpOnly cookie, scoped to
    /api/v1) bypasses the gate and resolves to `None` — admin tooling reuses these
    client endpoints to inspect any site, so it must not be tier-gated. Callers
    that need the user object (e.g. ownership checks) must handle a `None` return
    as "admin, full access".
    """
    from modules.admin import security as admin_sec
    from modules.billing.entitlements import effective_tier, has_feature

    async def _guard(
        request: Request,
        creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
        db: AsyncSession = Depends(get_db),
    ) -> User | None:
        # Admin session cookie → full-access bypass (no bearer token needed).
        admin_payload = await admin_sec.verify_session(
            request.cookies.get(admin_sec.ADMIN_SESSION_COOKIE)
        )
        if admin_payload:
            return None

        if not creds:
            raise HTTPException(status_code=401, detail="Not authenticated")
        try:
            payload = jwt.decode(creds.credentials, settings.jwt_secret, algorithms=[_ALGORITHM])
        except JWTError:
            raise HTTPException(status_code=401, detail="Invalid or expired token")

        user_id = payload.get("sub")
        try:
            user = (
                await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
            ).scalar_one_or_none()
        except (ValueError, TypeError):
            raise HTTPException(status_code=401, detail="Invalid token")
        if not user:
            raise HTTPException(status_code=401, detail="User not found")

        if not has_feature(user, feature):
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "upgrade_required",
                    "feature": feature,
                    "current_tier": effective_tier(user),
                    "message": "Upgrade your plan to unlock this.",
                },
            )
        return user

    return _guard


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class RegisterRequest(BaseModel):
    company_name: str
    email: str
    password: str
    website_url: str
    plan_tier: str = "pro"          # starter | pro | agency
    billing_period: str = "monthly"  # monthly | annual
    coupon_code: str | None = None  # optional discount code → Razorpay offer


class RegisterFreeRequest(BaseModel):
    company_name: str
    email: str
    password: str
    website_url: str


class LoginRequest(BaseModel):
    email: str
    password: str


class RequestOtpRequest(BaseModel):
    email: str
    company_name: str | None = None


class VerifyOtpRequest(BaseModel):
    email: str
    code: str


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/request-otp")
async def request_otp(body: RequestOtpRequest, db: AsyncSession = Depends(get_db)) -> dict:
    """Step 1 of signup: validate the email is a business address, then email a
    6-digit verification code. No account exists yet — state lives in Redis.

    Rejects emails that already have an account (so the OTP UI can't be used to
    probe; the message is identical to register's 409 path).
    """
    email = _normalise_business_email(body.email)

    existing = await db.execute(select(User.id).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")

    try:
        code = await otp_store.issue_otp(email)
    except otp_store.OTPError as exc:
        # Cooldown — 429 so the client can show "try again shortly".
        raise HTTPException(status_code=429, detail=str(exc))

    subject, html, text = templates.otp_email(code, body.company_name)
    try:
        await asyncio.to_thread(send_email, email, subject, html, text=text)
    except EmailError:
        # Don't leak whether the address bounced; the code is still valid if a
        # transient send failed, but surface a retryable error to the user.
        raise HTTPException(
            status_code=502,
            detail="We couldn't send the code right now. Please try again.",
        )

    return {"status": "sent", "email": email}


@router.post("/verify-otp")
async def verify_otp(body: VerifyOtpRequest) -> dict:
    """Step 2 of signup: confirm the code. On success the email is marked
    verified (a short-lived pass) so register/register-free may proceed."""
    email = (body.email or "").strip().lower()
    try:
        await otp_store.verify_otp(email, body.code)
    except otp_store.OTPError as exc:
        status = 429 if exc.reason == "too_many" else 400
        raise HTTPException(status_code=status, detail=str(exc))
    return {"status": "verified", "email": email}


@router.post("/register", status_code=201)
async def register(body: RegisterRequest, db: AsyncSession = Depends(get_db)) -> dict:
    """Create a paywalled account + Razorpay subscription.

    The account starts in `pending_payment`: the website is registered but the
    crawl is NOT started and the dashboard stays locked until the subscription
    activates (POST /billing/verify or the Razorpay webhook). This enforces the
    rule that no company is onboarded without paying.
    """

    tier = body.plan_tier.strip().lower()
    period = body.billing_period.strip().lower()
    if tier not in razorpay_client.VALID_TIERS:
        raise HTTPException(status_code=422, detail="Invalid plan tier")
    if period not in razorpay_client.VALID_PERIODS:
        raise HTTPException(status_code=422, detail="Invalid billing period")

    # Business-email policy + verified-email gate (set in /request-otp + /verify-otp).
    email = _normalise_business_email(body.email)
    await _require_email_verified(email)

    # Unique email check
    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")

    # Resolve the canonical host (follows the homepage redirect once) so the
    # stored domain matches what the crawler will actually crawl.
    root_url, domain = await _resolve_canonical_root(body.website_url)
    if not domain:
        raise HTTPException(status_code=422, detail="Invalid website URL")

    # Resolve an optional coupon → Razorpay offer. An invalid code is rejected
    # here (422) before any account/subscription is created.
    coupon = None
    if body.coupon_code:
        try:
            coupon = await coupons.validate_coupon(db, body.coupon_code, tier, period)
        except coupons.CouponError as exc:
            raise HTTPException(status_code=422, detail=str(exc))

    # Create Razorpay subscription FIRST so a billing misconfig fails fast and we
    # never persist a half-registered account.
    try:
        customer_id = razorpay_client.create_customer(body.company_name, email)
        rzp_sub = razorpay_client.create_subscription(
            tier, period, customer_id,
            notes={"email": email, "company": body.company_name, "domain": domain},
            offer_id=coupon.offer_id if coupon else None,
        )
    except razorpay_client.BillingConfigError as exc:
        logger.error("Razorpay not configured for register", error=str(exc))
        raise HTTPException(status_code=503, detail="Payments are not available right now")
    except Exception as exc:  # network / Razorpay API error
        # Surface a coupon/offer rejection clearly so the user can drop the code
        # or pick an eligible plan rather than seeing a generic failure.
        reason = coupons.offer_rejection_message(exc) if coupon else None
        if reason:
            logger.warning("Coupon not applicable at signup", code=coupon.code, tier=tier, reason=reason)
            raise HTTPException(
                status_code=422,
                detail=f'Coupon "{coupon.code}" can\'t be applied to the {tier.capitalize()} plan ({reason}). '
                       f'Remove the coupon or choose an eligible plan.',
            )
        logger.error("Razorpay subscription create failed", error=str(exc))
        raise HTTPException(status_code=502, detail="Could not start checkout. Please try again.")

    # Create user (locked until payment)
    user = User(
        email=email,
        password_hash=_hash(body.password),
        company_name=body.company_name,
        subscription_status="pending_payment",
        plan_tier=tier,
    )
    db.add(user)
    await db.flush()  # get user.id

    # Every account gets an organization — this one is `personal` (a single
    # member, a single site). Agency-ness is a plan tier, never a separate code
    # path. See AGENCY_MODE_BUILD_PLAN.md §3.
    org = await org_store.create_org_for_user(db, user, name=body.company_name)

    # Create this user's own website row. Websites are isolated per-org; we
    # never reuse another row by domain, so a new account can never inherit a
    # prior occupant's crawl data / recommendations.
    website = Website(
        domain=domain, root_url=root_url, user_id=user.id, org_id=org.id
    )
    db.add(website)
    await db.flush()  # get website.id

    # Persist the subscription record (source of billing truth)
    subscription = Subscription(
        user_id=user.id,
        org_id=org.id,
        plan_tier=tier,
        billing_period=period,
        razorpay_customer_id=customer_id,
        razorpay_subscription_id=rzp_sub["id"],
        status=rzp_sub.get("status", "created"),
        short_url=rzp_sub.get("short_url"),
        coupon_id=coupon.id if coupon else None,
        coupon_code=coupon.code if coupon else None,
    )
    db.add(subscription)
    await db.commit()
    await otp_store.consume_verified(email)  # single-use verification pass

    logger.info(
        "User registered (pending payment)",
        user_id=str(user.id),
        website_id=str(website.id),
        domain=domain,
        subscription_id=rzp_sub["id"],
        tier=tier,
        period=period,
    )

    token = _make_token(str(user.id), str(org.id))
    return {
        "token": token,
        "user": {
            "id": str(user.id),
            "email": user.email,
            "company_name": user.company_name,
            "subscription_status": user.subscription_status,
            "plan_tier": user.plan_tier,
        },
        "website_id": str(website.id),
        "subscription_id": rzp_sub["id"],
        "razorpay_key_id": settings.razorpay_key_id,
        "message": "Account created. Complete payment to activate.",
    }


@router.post("/register-free", status_code=201)
async def register_free(body: RegisterFreeRequest, db: AsyncSession = Depends(get_db)) -> dict:
    """Create a FREE account and immediately start a depth-capped crawl.

    The freemium lead-magnet path: no Razorpay, no plan selection. The account
    is active on the `free` tier — it gets the teaser audit (AEO + Citability
    scores + top issues) and everything else is locked behind the Audit Unlock.
    The pipeline stops after `analysis` (see apps/worker/pipeline_state.py). At
    that terminal point a single one-time AI Visibility snapshot is fired for the
    free account (enqueue_free_visibility_once); free accounts never re-run it and
    are excluded from the weekly sweep.
    """
    # Business-email policy + verified-email gate (set in /request-otp + /verify-otp).
    email = _normalise_business_email(body.email)
    await _require_email_verified(email)

    # Unique email check
    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")

    # Resolve the canonical host (follows the homepage redirect once).
    root_url, domain = await _resolve_canonical_root(body.website_url)
    if not domain:
        raise HTTPException(status_code=422, detail="Invalid website URL")

    # Free accounts are stored as active/free so they resolve to the free tier
    # (subscription_status="active" is what entitlements treats as "granted").
    user = User(
        email=email,
        password_hash=_hash(body.password),
        company_name=body.company_name,
        subscription_status="active",
        plan_tier="free",
    )
    db.add(user)
    await db.flush()  # get user.id

    org = await org_store.create_org_for_user(db, user, name=body.company_name)

    # Create this user's own website row (isolated per-org; never reuse another
    # account's row by domain — see register() for the rationale).
    website = Website(
        domain=domain, root_url=root_url, user_id=user.id, org_id=org.id
    )
    db.add(website)
    await db.flush()  # get website.id
    await db.commit()
    await otp_store.consume_verified(email)  # single-use verification pass

    # Start the crawl immediately — depth-capped for free. Lazy import avoids the
    # auth↔billing module cycle (billing imports get_current_user from here).
    from apps.api.routes.billing import _start_crawl_if_needed
    crawl_job_id = await _start_crawl_if_needed(
        db, user.id, max_pages=settings.free_tier_max_pages
    )

    logger.info(
        "Free account registered",
        user_id=str(user.id), website_id=str(website.id), domain=domain,
    )

    token = _make_token(str(user.id), str(org.id))
    return {
        "token": token,
        "user": {
            "id": str(user.id),
            "email": user.email,
            "company_name": user.company_name,
            "subscription_status": user.subscription_status,
            "plan_tier": user.plan_tier,
        },
        "website_id": str(website.id),
        "crawl_job_id": crawl_job_id,
        "message": "Free audit started.",
    }


def _claimed_org(
    creds: HTTPAuthorizationCredentials | None,
) -> uuid.UUID | None:
    """The `org` claim on the bearer token, if present and well-formed.

    Safe to trust as a *preference* only: `_session_payload` looks it up among
    the caller's own memberships, so a claim naming somebody else's org simply
    finds no match and falls back.
    """
    if not creds:
        return None
    try:
        payload = jwt.decode(
            creds.credentials, settings.jwt_secret, algorithms=[_ALGORITHM]
        )
        raw = payload.get("org")
        return uuid.UUID(raw) if raw else None
    except (JWTError, ValueError, TypeError):
        return None


async def _session_payload(
    db: AsyncSession, user: User, active_org_id: uuid.UUID | None = None
) -> dict:
    """The org + websites block shared by /login and /me.

    `website_id` is DEPRECATED but still returned: the previous frontend reads
    it, so emitting both shapes for one release lets the two deploy
    independently. It resolves to the first website in the org — correct for
    every single-site account, and meaningless (but harmless) for an agency,
    whose frontend reads `websites` instead. Removed once the FE no longer
    references it. See AGENCY_MODE_BUILD_PLAN.md §13.
    """
    memberships = await org_store.list_orgs(db, user.id)
    if not memberships:
        await org_store.ensure_personal_org(db, user)
        memberships = await org_store.list_orgs(db, user.id)

    # A person can belong to several organizations (their own, plus any agency
    # that invited them). `active_org_id` is the one the session is acting in —
    # it comes from the token claim, which access.py has already verified is a
    # real membership. Without it we fall back to the oldest, which is the
    # personal org for anyone who was a customer before being invited.
    org, role = memberships[0]
    if active_org_id is not None:
        for candidate, candidate_role in memberships:
            if candidate.id == active_org_id:
                org, role = candidate, candidate_role
                break
    member = await org_store.membership(db, org.id, user.id)

    # A client_viewer sees ONLY their own client folder's sites. Without this
    # narrowing they would receive every domain the agency manages — the names
    # of the agency's other customers — in their own session payload. This
    # endpoint builds the list directly rather than going through
    # `resolve_website`, so the scoping has to be repeated here.
    site_stmt = (
        select(Website.id, Website.domain, Website.client_id, Website.is_pitch)
        .where(Website.org_id == org.id)
        .order_by(Website.created_at)
    )
    viewer_role = member.role if member else role
    if viewer_role == ROLE_CLIENT_VIEWER:
        site_stmt = site_stmt.where(
            Website.client_id == (member.client_id if member else None)
        )
    rows = (await db.execute(site_stmt)).all()
    websites = [
        {
            "id": str(r.id),
            "domain": r.domain,
            "client_id": str(r.client_id) if r.client_id else None,
            "is_pitch": r.is_pitch,
        }
        for r in rows
    ]

    return {
        "org": {
            "id": str(org.id),
            "name": org.name,
            "slug": org.slug,
            "kind": org.kind,
            "plan_tier": org.plan_tier,
            "subscription_status": org.subscription_status,
            "role": member.role if member else role,
            "branding": {
                "enabled": org.brand_enabled,
                "name": org.brand_name,
                "logo_url": org.brand_logo_url,
                "accent_hex": org.brand_accent_hex,
            },
        },
        "websites": websites,
        # Every organization this person can act in, so the UI can offer a
        # switcher. One entry for an ordinary customer.
        "orgs": [
            {
                "id": str(o.id), "name": o.name, "slug": o.slug,
                "kind": o.kind, "role": r,
            }
            for o, r in memberships
        ],
        # DEPRECATED — see docstring.
        "website_id": websites[0]["id"] if websites else None,
    }


@router.post("/login")
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)) -> dict:
    """Authenticate and return token + website_id."""
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()

    if not user or not _verify(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    session = await _session_payload(db, user)
    await db.commit()  # ensure_personal_org may have created a missing org

    return {
        "token": _make_token(str(user.id), session["org"]["id"]),
        "user": {
            "id": str(user.id),
            "email": user.email,
            "company_name": user.company_name,
            "subscription_status": user.subscription_status,
            "plan_tier": user.plan_tier,
        },
        **session,
    }


@router.get("/me")
async def me(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return the current user, their organization, and every website in it.

    Previously this did `scalar_one_or_none()` on the user's websites, which
    raised the moment an account had two — the single-site assumption that
    agency mode removes.
    """
    # Act in the org the token names. Without this, a person who belongs to
    # both their own account and an agency would always be dropped back into
    # whichever org is oldest, no matter which one they were working in.
    session = await _session_payload(db, current_user, _claimed_org(creds))
    await db.commit()  # ensure_personal_org may have created a missing org

    return {
        "user": {
            "id": str(current_user.id),
            "email": current_user.email,
            "company_name": current_user.company_name,
            "subscription_status": current_user.subscription_status,
            "plan_tier": current_user.plan_tier,
        },
        **session,
    }


# ---------------------------------------------------------------------------
# Team invitations (public — the recipient has no account yet)
# ---------------------------------------------------------------------------

class AcceptInviteRequest(BaseModel):
    token: str
    password: str | None = None


@router.get("/invite")
async def peek_invite(token: str, db: AsyncSession = Depends(get_db)) -> dict:
    """What an invitation link points at, before the recipient commits.

    Returns only the organization's NAME and the role — never its sites or any
    other member — because anyone holding the link can call this.
    """
    from modules.agency import team as team_svc

    try:
        return await team_svc.peek_invitation(db, token)
    except team_svc.TeamError as exc:
        raise HTTPException(status_code=404, detail=exc.as_detail())


@router.post("/invite/accept")
async def accept_invite(
    body: AcceptInviteRequest, db: AsyncSession = Depends(get_db)
) -> dict:
    """Join the organization and return a session, so the user lands signed in.

    Deliberately NOT behind the OTP/business-email gate that /register uses:
    the invitation itself is the proof of identity. The address was chosen by
    someone who already holds a paid seat in that organization, and the token
    was delivered to that mailbox — re-verifying it would only add friction to
    an already-verified path.
    """
    from modules.agency import team as team_svc

    try:
        user, org, member = await team_svc.accept_invitation(
            db, body.token,
            password_hash=_hash(body.password) if body.password else None,
        )
    except team_svc.TeamError as exc:
        status = 403 if exc.code == "seat_limit_reached" else 422
        raise HTTPException(status_code=status, detail=exc.as_detail())

    await db.commit()
    logger.info("Invitation accepted", org_id=str(org.id), user_id=str(user.id),
                role=member.role)

    return {
        "token": _make_token(str(user.id), str(org.id)),
        "user": {
            "id": str(user.id),
            "email": user.email,
            "company_name": user.company_name,
            "subscription_status": user.subscription_status,
            "plan_tier": user.plan_tier,
        },
        "org": {"id": str(org.id), "name": org.name, "role": member.role},
    }


class SwitchOrgRequest(BaseModel):
    org_id: uuid.UUID


@router.post("/switch-org")
async def switch_org(
    body: SwitchOrgRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Move this session into another organization the user belongs to.

    Needed because a person can be in more than one: their own account plus any
    agency that invited them. Membership is re-checked here — the request only
    names an org, it does not grant access to it — so asking for one you are not
    in returns 404 rather than switching.
    """
    membership = await org_store.membership(db, body.org_id, current_user.id)
    if membership is None:
        raise HTTPException(status_code=404, detail="You are not a member of that organization")

    session = await _session_payload(db, current_user, body.org_id)
    await db.commit()

    logger.info("Session switched organization",
                user_id=str(current_user.id), org_id=str(body.org_id))

    return {
        "token": _make_token(str(current_user.id), str(body.org_id)),
        "user": {
            "id": str(current_user.id),
            "email": current_user.email,
            "company_name": current_user.company_name,
            "subscription_status": current_user.subscription_status,
            "plan_tier": current_user.plan_tier,
        },
        **session,
    }
