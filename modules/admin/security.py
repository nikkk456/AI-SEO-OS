"""
Admin security primitives — the cryptographic + state backbone of the hardened
admin panel. Kept separate from the route layer so it is independently testable
and reused by scripts/seed_admin.py.

What lives here:
  * Passwords    — bcrypt hash / constant-time verify.
  * TOTP 2FA     — generate a secret, encrypt it at rest (Fernet), verify a
                   6-digit Authenticator code.
  * Backup codes — generate one-time recovery codes; store + verify their hashes.
  * Sessions     — two short-lived JWTs signed with `admin_jwt_secret` (DISTINCT
                   from the user `jwt_secret`):
                     - "mfa_pending": password passed, awaiting TOTP (5 min).
                     - "session":     fully authenticated; its `jti` is held in a
                       Redis allowlist so logout / lockout TRULY revokes it.
                   The session token also carries a `csrf` claim used for the
                   double-submit CSRF check.
  * Rate limit   — per email+IP failed-attempt counter in Redis → lockout.

Nothing here touches FastAPI; the route layer wires these into endpoints.
"""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt as _bcrypt_lib
import pyotp
import redis.asyncio as aioredis
from cryptography.fernet import Fernet, InvalidToken
from jose import JWTError, jwt

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

_ALGORITHM = "HS256"
_MFA_PENDING_MINUTES = 5

# Cookie names (the route layer sets/reads these; defined here so non-FastAPI
# callers like require_feature can reference them without importing the routes).
#   admin_session — httpOnly session JWT, scoped to /api/v1 so it also authorises
#                   the admin's read-only inspection of client website endpoints.
#   admin_csrf    — readable token mirrored from the session's `csrf` claim, for
#                   the double-submit CSRF check on admin mutations.
#   admin_mfa     — httpOnly short-lived "password passed, awaiting TOTP" token.
ADMIN_SESSION_COOKIE = "admin_session"
ADMIN_CSRF_COOKIE = "admin_csrf"
ADMIN_MFA_COOKIE = "admin_mfa"

# Redis keys
_SESSION_KEY = "admin:session:{}"          # jti -> admin_id (TTL = session)
_FAIL_KEY = "admin:login:fail:{}:{}"       # email:ip -> attempt count (TTL = lockout)


# ---------------------------------------------------------------------------
# Passwords
# ---------------------------------------------------------------------------

def hash_password(plain: str) -> str:
    return _bcrypt_lib.hashpw(plain.encode(), _bcrypt_lib.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return _bcrypt_lib.checkpw(plain.encode(), hashed.encode())
    except Exception:  # noqa: BLE001 — malformed hash → treat as no match
        return False


# ---------------------------------------------------------------------------
# TOTP secret encryption (Fernet, key from settings.admin_totp_enc_key)
# ---------------------------------------------------------------------------

class TotpKeyError(RuntimeError):
    """Raised when admin_totp_enc_key is missing/invalid — TOTP cannot be used."""


def _fernet() -> Fernet:
    key = (settings.admin_totp_enc_key or "").strip()
    if not key:
        raise TotpKeyError(
            "admin_totp_enc_key is not set. Generate one with: "
            'python -c "from cryptography.fernet import Fernet; '
            "print(Fernet.generate_key().decode())\""
        )
    try:
        return Fernet(key.encode())
    except (ValueError, TypeError) as exc:
        raise TotpKeyError(f"admin_totp_enc_key is not a valid Fernet key: {exc}")


def new_totp_secret() -> str:
    """A fresh base32 TOTP shared secret (plaintext — encrypt before storing)."""
    return pyotp.random_base32()


def encrypt_totp_secret(secret: str) -> str:
    return _fernet().encrypt(secret.encode()).decode()


def decrypt_totp_secret(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken as exc:
        raise TotpKeyError(
            "Stored TOTP secret could not be decrypted — admin_totp_enc_key may "
            "have changed since enrolment."
        ) from exc


def provisioning_uri(secret: str, email: str) -> str:
    """otpauth:// URI for QR enrolment in Google/Microsoft Authenticator."""
    return pyotp.TOTP(secret).provisioning_uri(
        name=email, issuer_name=settings.admin_totp_issuer
    )


def verify_totp(secret: str, code: str) -> bool:
    """Validate a 6-digit code (±1 step of clock drift tolerated)."""
    code = (code or "").strip().replace(" ", "")
    if not code.isdigit():
        return False
    return pyotp.TOTP(secret).verify(code, valid_window=1)


# ---------------------------------------------------------------------------
# Backup recovery codes (one-time; stored as bcrypt hashes)
# ---------------------------------------------------------------------------

def generate_backup_codes(count: int = 10) -> tuple[list[str], list[str]]:
    """Return (plaintext_codes, hashes). Show the plaintext to the admin ONCE;
    persist only the hashes (each code is single-use)."""
    plain = [f"{secrets.token_hex(2)}-{secrets.token_hex(2)}" for _ in range(count)]
    hashes = [hash_password(c) for c in plain]
    return plain, hashes


def consume_backup_code(code: str, hashes: list[str] | None) -> list[str] | None:
    """If `code` matches one of `hashes`, return the remaining hashes (with the
    matched one removed). Returns None if no match (caller leaves the list intact).
    """
    code = (code or "").strip().lower()
    if not code or not hashes:
        return None
    for i, h in enumerate(hashes):
        if verify_password(code, h):
            return hashes[:i] + hashes[i + 1:]
    return None


# ---------------------------------------------------------------------------
# Session + MFA-pending tokens (separate admin secret)
# ---------------------------------------------------------------------------

def make_mfa_pending_token(admin_id: str, email: str) -> str:
    """Short-lived token proving the password step passed; the holder may submit
    a TOTP/backup code to complete login. Not stored server-side (single use,
    5-minute life)."""
    exp = datetime.now(timezone.utc) + timedelta(minutes=_MFA_PENDING_MINUTES)
    return jwt.encode(
        {"sub": admin_id, "email": email, "stage": "mfa_pending", "exp": exp},
        settings.admin_jwt_secret,
        algorithm=_ALGORITHM,
    )


def decode_mfa_pending_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, settings.admin_jwt_secret, algorithms=[_ALGORITHM])
    except JWTError:
        return None
    if payload.get("stage") != "mfa_pending":
        return None
    return payload


async def make_session(admin_id: str, email: str) -> tuple[str, str]:
    """Mint a fully-authenticated admin session. Returns (jwt, csrf_token).

    The `jti` is recorded in a Redis allowlist (TTL = session length) so the
    session can be revoked on logout; the `csrf` token is embedded in the JWT and
    also handed back as a readable cookie for the double-submit CSRF check.
    """
    jti = uuid.uuid4().hex
    csrf = secrets.token_urlsafe(24)
    ttl = settings.admin_session_hours * 3600
    exp = datetime.now(timezone.utc) + timedelta(seconds=ttl)
    token = jwt.encode(
        {
            "sub": admin_id,
            "email": email,
            "stage": "session",
            "jti": jti,
            "csrf": csrf,
            "exp": exp,
        },
        settings.admin_jwt_secret,
        algorithm=_ALGORITHM,
    )
    r = _redis()
    try:
        await r.set(_SESSION_KEY.format(jti), admin_id, ex=ttl)
    finally:
        await r.aclose()
    return token, csrf


async def verify_session(token: str | None) -> dict | None:
    """Validate an admin session JWT: signature + stage + live jti in Redis.
    Returns the payload (incl. `csrf`) or None if invalid/revoked/expired."""
    if not token:
        return None
    try:
        payload = jwt.decode(token, settings.admin_jwt_secret, algorithms=[_ALGORITHM])
    except JWTError:
        return None
    if payload.get("stage") != "session":
        return None
    jti = payload.get("jti")
    if not jti:
        return None
    r = _redis()
    try:
        if not await r.exists(_SESSION_KEY.format(jti)):
            return None  # revoked (logout/lockout) or expired
    finally:
        await r.aclose()
    return payload


async def revoke_session(jti: str) -> None:
    r = _redis()
    try:
        await r.delete(_SESSION_KEY.format(jti))
    finally:
        await r.aclose()


# ---------------------------------------------------------------------------
# Brute-force rate limiting / lockout
# ---------------------------------------------------------------------------

def _redis() -> aioredis.Redis:
    return aioredis.from_url(settings.redis_url, decode_responses=True)


async def is_locked(email: str, ip: str) -> bool:
    r = _redis()
    try:
        count = await r.get(_FAIL_KEY.format(email, ip))
        return count is not None and int(count) >= settings.admin_max_login_attempts
    finally:
        await r.aclose()


async def record_failure(email: str, ip: str) -> int:
    """Increment the failed-attempt counter (per email+IP). Returns the new count;
    the window resets after admin_lockout_minutes of no failures."""
    r = _redis()
    try:
        key = _FAIL_KEY.format(email, ip)
        count = await r.incr(key)
        if count == 1:
            await r.expire(key, settings.admin_lockout_minutes * 60)
        return count
    finally:
        await r.aclose()


async def clear_failures(email: str, ip: str) -> None:
    r = _redis()
    try:
        await r.delete(_FAIL_KEY.format(email, ip))
    finally:
        await r.aclose()
