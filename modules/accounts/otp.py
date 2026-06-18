"""
Signup OTP store (Redis-backed, async).

The flow verifies an email *before* any account row exists, so all state lives
in Redis keyed by the (normalised) email:

  otp:code:{email}      — the active 6-digit code           (TTL otp_ttl_minutes)
  otp:attempts:{email}  — wrong-guess counter for that code  (same TTL)
  otp:cooldown:{email}  — resend throttle                    (TTL cooldown secs)
  otp:verified:{email}  — "this email passed OTP" pass       (TTL verified_ttl)

`register` / `register-free` call `is_verified` to gate account creation and
`consume_verified` immediately after, so a verification pass is single-use.

All values are short-lived; nothing here is durable state.
"""

from __future__ import annotations

import secrets

import redis.asyncio as aioredis

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

_CODE = "otp:code:{}"
_ATTEMPTS = "otp:attempts:{}"
_COOLDOWN = "otp:cooldown:{}"
_VERIFIED = "otp:verified:{}"


class OTPError(Exception):
    """OTP issue/verify failure. `reason` is a stable code; str() is user-facing."""

    def __init__(self, reason: str, message: str):
        self.reason = reason
        super().__init__(message)


def _redis() -> aioredis.Redis:
    return aioredis.from_url(settings.redis_url, decode_responses=True)


def _generate_code() -> str:
    """Cryptographically-random 6-digit code (leading zeros preserved)."""
    return f"{secrets.randbelow(1_000_000):06d}"


async def issue_otp(email: str) -> str:
    """Generate + store a fresh code for `email`, enforcing the resend cooldown.

    Returns the code (the caller emails it). Raises OTPError("cooldown", …) if a
    code was issued too recently.
    """
    r = _redis()
    try:
        cooldown_key = _COOLDOWN.format(email)
        if await r.ttl(cooldown_key) > 0:
            wait = await r.ttl(cooldown_key)
            raise OTPError("cooldown", f"Please wait {wait}s before requesting a new code.")

        code = _generate_code()
        ttl = settings.otp_ttl_minutes * 60
        async with r.pipeline(transaction=True) as pipe:
            pipe.set(_CODE.format(email), code, ex=ttl)
            pipe.delete(_ATTEMPTS.format(email))
            pipe.set(cooldown_key, "1", ex=settings.otp_resend_cooldown_seconds)
            await pipe.execute()
        logger.info("OTP issued", email=email)
        return code
    finally:
        await r.aclose()


async def verify_otp(email: str, code: str) -> None:
    """Check a submitted code. Returns None on success (and marks the email
    verified); raises OTPError on any failure.

    Reasons: "expired" (no/elapsed code), "too_many" (attempt cap hit, code
    burned), "mismatch" (wrong code, try again).
    """
    code = (code or "").strip()
    r = _redis()
    try:
        stored = await r.get(_CODE.format(email))
        if stored is None:
            raise OTPError("expired", "Your code has expired. Request a new one.")

        if secrets.compare_digest(stored, code):
            ttl = settings.otp_verified_ttl_minutes * 60
            async with r.pipeline(transaction=True) as pipe:
                pipe.set(_VERIFIED.format(email), "1", ex=ttl)
                pipe.delete(_CODE.format(email))
                pipe.delete(_ATTEMPTS.format(email))
                await pipe.execute()
            logger.info("OTP verified", email=email)
            return

        attempts = await r.incr(_ATTEMPTS.format(email))
        # Keep the attempts counter bounded to the code's remaining life.
        if attempts == 1:
            await r.expire(_ATTEMPTS.format(email), settings.otp_ttl_minutes * 60)
        if attempts >= settings.otp_max_attempts:
            await r.delete(_CODE.format(email))
            raise OTPError("too_many", "Too many incorrect attempts. Request a new code.")
        raise OTPError("mismatch", "That code is incorrect. Please try again.")
    finally:
        await r.aclose()


async def is_verified(email: str) -> bool:
    """True if `email` holds a live verification pass."""
    r = _redis()
    try:
        return await r.exists(_VERIFIED.format(email)) == 1
    finally:
        await r.aclose()


async def consume_verified(email: str) -> None:
    """Burn the verification pass (call right after a successful register)."""
    r = _redis()
    try:
        await r.delete(_VERIFIED.format(email))
    finally:
        await r.aclose()
