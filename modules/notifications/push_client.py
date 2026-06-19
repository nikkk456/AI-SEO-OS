"""
Web Push sender (VAPID, via pywebpush).

One small synchronous `send_web_push` used by the worker to deliver the
"your analysis is ready" notification to a browser the user opted in on.

Sending is a *no-op* when ``settings.vapid_private_key`` is empty — dev/staging
keeps working and we log a warning instead of failing. Unlike email, a failed
push is never fatal: the caller still sent (or will send) the email.

The return value tells the caller what to do with the subscription row:
    "ok"       — delivered (or accepted by the push service)
    "gone"     — push service says the subscription is dead (404/410); PRUNE it
    "disabled" — no VAPID key configured; push feature off
    "error"    — transient/unknown failure; keep the row, try again next run
"""

from __future__ import annotations

import json

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

PushResult = str  # one of: "ok" | "gone" | "disabled" | "error"


def push_enabled() -> bool:
    """True when a VAPID keypair is configured (push can actually be sent)."""
    return bool(settings.vapid_private_key and settings.vapid_public_key)


def send_web_push(
    *,
    endpoint: str,
    p256dh: str,
    auth: str,
    payload: dict,
) -> PushResult:
    """Deliver one Web Push message to a single browser subscription.

    `payload` is JSON-serialised and handed to the service worker's `push`
    handler. Never raises — returns a status string so the caller can prune
    dead subscriptions and otherwise move on.
    """
    if not push_enabled():
        logger.warning("Web Push disabled (VAPID keys not set) — skipping push")
        return "disabled"

    try:
        from pywebpush import WebPushException, webpush
    except Exception as exc:  # pragma: no cover — dependency missing
        logger.error("pywebpush not installed — push skipped", error=str(exc))
        return "error"

    subscription_info = {
        "endpoint": endpoint,
        "keys": {"p256dh": p256dh, "auth": auth},
    }
    try:
        webpush(
            subscription_info=subscription_info,
            data=json.dumps(payload),
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": settings.vapid_subject},
            timeout=10,
        )
        return "ok"
    except WebPushException as exc:
        status = getattr(getattr(exc, "response", None), "status_code", None)
        if status in (404, 410):
            # Subscription expired / unsubscribed at the browser — caller prunes.
            logger.info("Push subscription gone — will prune", endpoint=endpoint[:64], status=status)
            return "gone"
        logger.warning("Web Push send failed", endpoint=endpoint[:64], status=status, error=str(exc))
        return "error"
    except Exception as exc:  # pragma: no cover — defensive
        logger.warning("Web Push send raised", endpoint=endpoint[:64], error=str(exc))
        return "error"
