"""
Public contact-form route.

POST /api/v1/contact — accepts a validated enquiry from the marketing site's
"Contact us" page and sends two transactional emails via Brevo:

  * an acknowledgement to the visitor ("thanks, we'll be in touch")
  * the enquiry details to the support inbox (support@opsyra.in), with the
    reply-to set to the visitor so the team can reply in one click.

No account / auth is required (it's a public marketing form), so the route is
hardened against spam:

  * strict field length + content validation (Pydantic),
  * a honeypot field ("website") that real users never see — any value means a
    bot, and we silently accept-and-drop,
  * Redis rate-limiting per client IP *and* per email address.
"""

from __future__ import annotations

import asyncio
import re
from datetime import datetime, timezone

import redis.asyncio as aioredis
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from core.config import settings
from core.logging import get_logger
from modules.notifications import EmailError, send_email, templates

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/contact", tags=["contact"])

# Allowed topics — mirrors the dropdown on the frontend. An unknown value is
# coerced to "General enquiry" rather than rejected, so the form can evolve
# without a backend deploy.
ALLOWED_TOPICS = {
    "General enquiry",
    "Sales & plans",
    "Technical support",
    "Billing",
    "Partnership",
}
_DEFAULT_TOPIC = "General enquiry"

# Rate limits (per rolling window). Generous enough for a genuine person who
# sends a couple of notes, tight enough to stop scripted spam.
_RL_WINDOW_SECONDS = 3600          # 1 hour
_RL_MAX_PER_IP = 5
_RL_MAX_PER_EMAIL = 3

_RL_IP_KEY = "contact:rl:ip:{}"
_RL_EMAIL_KEY = "contact:rl:email:{}"

# A message that is just a URL / mostly links is almost always spam.
_URL_RE = re.compile(r"https?://|www\.", re.IGNORECASE)
# Pragmatic email shape check (we don't add the email-validator dependency just
# for a marketing form; the rest of the codebase validates emails the same way).
_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _redis() -> aioredis.Redis:
    return aioredis.from_url(settings.redis_url, decode_responses=True)


def _client_ip(request: Request) -> str:
    """Best-effort client IP, honouring a reverse proxy's X-Forwarded-For."""
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def _check_and_count(key: str, limit: int) -> bool:
    """Increment a fixed-window counter. Returns True if still within `limit`."""
    r = _redis()
    try:
        count = await r.incr(key)
        if count == 1:
            await r.expire(key, _RL_WINDOW_SECONDS)
        return count <= limit
    finally:
        await r.aclose()


class ContactRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., max_length=160)
    company: str | None = Field(default=None, max_length=120)
    topic: str = Field(default=_DEFAULT_TOPIC, max_length=60)
    message: str = Field(..., min_length=10, max_length=2000)
    # Honeypot — hidden on the real form, so legitimate users leave it blank.
    website: str | None = Field(default=None, max_length=200)

    @field_validator("name", "company", "message")
    @classmethod
    def _strip(cls, v: str | None) -> str | None:
        return v.strip() if isinstance(v, str) else v

    @field_validator("name")
    @classmethod
    def _name_not_blank(cls, v: str) -> str:
        if len(v) < 2:
            raise ValueError("Please enter your name.")
        return v

    @field_validator("email")
    @classmethod
    def _email_shape(cls, v: str) -> str:
        v = (v or "").strip().lower()
        if not _EMAIL_RE.match(v):
            raise ValueError("Please enter a valid email address.")
        return v

    @field_validator("message")
    @classmethod
    def _message_quality(cls, v: str) -> str:
        if len(v) < 10:
            raise ValueError("Please add a little more detail (at least 10 characters).")
        # Block messages that are nothing but links — classic spam shape.
        links = len(_URL_RE.findall(v))
        if links >= 4:
            raise ValueError("Your message looks like spam. Please remove the links and try again.")
        return v

    @field_validator("topic")
    @classmethod
    def _normalise_topic(cls, v: str) -> str:
        return v if v in ALLOWED_TOPICS else _DEFAULT_TOPIC


@router.post("")
async def submit_contact(body: ContactRequest, request: Request) -> dict:
    """Accept a contact enquiry, rate-limit it, and dispatch the two emails."""
    ip = _client_ip(request)
    email = str(body.email).strip().lower()

    # Honeypot: a bot filled the hidden field. Pretend success and drop it so the
    # bot gets no signal that it was caught.
    if body.website:
        logger.info("Contact honeypot tripped — dropping", ip=ip[:64], email=email[:120])
        return {"status": "sent"}

    # Rate-limit by IP and by email (both must pass).
    ip_ok = await _check_and_count(_RL_IP_KEY.format(ip), _RL_MAX_PER_IP)
    email_ok = await _check_and_count(_RL_EMAIL_KEY.format(email), _RL_MAX_PER_EMAIL)
    if not (ip_ok and email_ok):
        logger.warning("Contact rate-limited", ip=ip[:64], email=email[:120])
        raise HTTPException(
            status_code=429,
            detail="You've sent a few messages already. Please wait a little while before sending another.",
        )

    submitted_at = datetime.now(timezone.utc).strftime("%d %b %Y, %H:%M UTC")

    # 1) Internal notification to the support inbox — reply-to is the visitor.
    team_subject, team_html, team_text = templates.contact_team_email(
        body.name, email, body.company, body.topic, body.message,
        submitted_at=submitted_at, client_ip=ip,
    )
    try:
        await asyncio.to_thread(
            send_email,
            settings.email_sender_address,  # support@opsyra.in
            team_subject,
            team_html,
            text=team_text,
            reply_to=email,
            reply_to_name=body.name,
        )
    except EmailError:
        logger.error("Contact team email failed", email=email[:120])
        raise HTTPException(
            status_code=502,
            detail="We couldn't send your message right now. Please try again in a moment.",
        )

    # 2) Acknowledgement to the visitor — best-effort (their note is already in).
    ack_subject, ack_html, ack_text = templates.contact_ack_email(body.name, body.topic)
    try:
        await asyncio.to_thread(
            send_email, email, ack_subject, ack_html, text=ack_text, to_name=body.name,
        )
    except EmailError:
        logger.warning("Contact ack email failed (non-fatal)", email=email[:120])

    logger.info("Contact enquiry received", email=email[:120], topic=body.topic, ip=ip[:64])
    return {"status": "sent"}
