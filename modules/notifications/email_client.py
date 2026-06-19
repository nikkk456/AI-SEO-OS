"""
Brevo transactional-email client.

One small synchronous `send_email` built on httpx, used for both OTP codes and
the welcome mail. It is sync so the Celery worker (welcome mail) can call it
directly; async callers (the OTP route) wrap it in `asyncio.to_thread`.

Sending is a *no-op* when ``settings.brevo_api_key`` is empty — dev/staging
signup keeps working and we log a warning instead of failing. A real send
failure raises ``EmailError`` so callers can decide whether it's fatal (OTP:
yes, the user can't continue; welcome mail: no, best-effort).

Brevo API: POST https://api.brevo.com/v3/smtp/email  (header ``api-key``).
"""

from __future__ import annotations

import httpx

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

_BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email"
_TIMEOUT = 15.0


class EmailError(RuntimeError):
    """Raised when Brevo rejects or the request fails."""


def send_email(
    to_email: str,
    subject: str,
    html: str,
    *,
    to_name: str | None = None,
    text: str | None = None,
    reply_to: str | None = None,
    reply_to_name: str | None = None,
) -> bool:
    """Send one transactional email via Brevo.

    Returns True on a successful send, False when email is disabled (no API
    key configured). Raises ``EmailError`` on an actual delivery failure.

    ``reply_to`` overrides the default ``settings.email_reply_to`` for this one
    send — used by the contact form so the team's copy replies straight to the
    visitor who wrote in.
    """
    if not settings.brevo_api_key:
        logger.warning(
            "Email disabled (BREVO_API_KEY not set) — skipping send",
            to=to_email, subject=subject,
        )
        return False

    payload: dict = {
        "sender": {
            "name": settings.email_sender_name,
            "email": settings.email_sender_address,
        },
        "to": [{"email": to_email, **({"name": to_name} if to_name else {})}],
        "subject": subject,
        "htmlContent": html,
    }
    if text:
        payload["textContent"] = text
    reply_addr = reply_to or settings.email_reply_to
    if reply_addr:
        payload["replyTo"] = {
            "email": reply_addr,
            **({"name": reply_to_name} if reply_to_name else {}),
        }

    try:
        resp = httpx.post(
            _BREVO_ENDPOINT,
            json=payload,
            headers={
                "api-key": settings.brevo_api_key,
                "content-type": "application/json",
                "accept": "application/json",
            },
            timeout=_TIMEOUT,
        )
    except httpx.HTTPError as exc:
        logger.error("Brevo request failed", to=to_email, error=str(exc))
        raise EmailError(f"Email request failed: {exc}") from exc

    if resp.status_code >= 300:
        logger.error(
            "Brevo rejected send",
            to=to_email, status=resp.status_code, body=resp.text[:500],
        )
        raise EmailError(f"Email send rejected ({resp.status_code})")

    logger.info("Email sent", to=to_email, subject=subject, status=resp.status_code)
    return True
