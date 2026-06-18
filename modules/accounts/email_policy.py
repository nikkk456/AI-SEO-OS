"""
Business-email policy.

Registration is restricted to *business* (company-domain) email addresses:
free webmail and disposable/temp-mail providers are rejected so every account
maps to a real organisation. The block list is the practical 80/20 set of
consumer + throwaway providers — it is intentionally a denylist (allow anything
not on it) rather than an allowlist, since we can't enumerate every company
domain.

Validation order:  syntax → not a free provider → not disposable.
"""

from __future__ import annotations

import re

# Consumer / free webmail providers — never a "business" domain.
FREE_EMAIL_DOMAINS: frozenset[str] = frozenset({
    "gmail.com", "googlemail.com",
    "yahoo.com", "yahoo.co.in", "yahoo.co.uk", "ymail.com", "rocketmail.com",
    "outlook.com", "hotmail.com", "hotmail.co.uk", "live.com", "msn.com",
    "icloud.com", "me.com", "mac.com",
    "aol.com", "protonmail.com", "proton.me", "pm.me",
    "zoho.com", "zohomail.com",
    "gmx.com", "gmx.net", "mail.com", "yandex.com", "yandex.ru",
    "rediffmail.com", "rediff.com",
    "fastmail.com", "hey.com", "tutanota.com", "tuta.io",
    "qq.com", "163.com", "126.com", "sina.com", "naver.com",
})

# Disposable / temporary-mailbox providers — block outright.
DISPOSABLE_EMAIL_DOMAINS: frozenset[str] = frozenset({
    "mailinator.com", "guerrillamail.com", "guerrillamail.info", "sharklasers.com",
    "10minutemail.com", "tempmail.com", "temp-mail.org", "tempmailo.com",
    "throwawaymail.com", "getnada.com", "nada.email", "dispostable.com",
    "trashmail.com", "yopmail.com", "maildrop.cc", "mintemail.com",
    "fakeinbox.com", "mailnesia.com", "moakt.com", "emailondeck.com",
    "spam4.me", "tmpmail.org", "mohmal.com", "burnermail.io", "33mail.com",
})

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class EmailPolicyError(ValueError):
    """Raised when an email fails the business-email policy. `reason` is a stable
    machine code; `message` is user-facing."""

    def __init__(self, reason: str, message: str):
        self.reason = reason
        super().__init__(message)


def email_domain(email: str) -> str:
    """Lower-cased domain part of an email, or '' if malformed."""
    email = (email or "").strip().lower()
    if "@" not in email:
        return ""
    return email.rsplit("@", 1)[1]


def validate_business_email(email: str) -> str:
    """Normalise + enforce the business-email policy.

    Returns the lower-cased, trimmed email on success; raises EmailPolicyError
    otherwise. Callers that want a boolean can use `is_business_email`.
    """
    normalised = (email or "").strip().lower()
    if not _EMAIL_RE.match(normalised):
        raise EmailPolicyError("invalid", "Please enter a valid email address.")

    domain = normalised.rsplit("@", 1)[1]
    if domain in DISPOSABLE_EMAIL_DOMAINS:
        raise EmailPolicyError(
            "disposable", "Temporary/disposable email addresses aren't allowed."
        )
    if domain in FREE_EMAIL_DOMAINS:
        raise EmailPolicyError(
            "free_provider",
            "Please use your company email address — personal email providers "
            "(Gmail, Yahoo, Outlook, etc.) aren't allowed.",
        )
    return normalised


def is_business_email(email: str) -> bool:
    """Boolean form of `validate_business_email` (no exception)."""
    try:
        validate_business_email(email)
        return True
    except EmailPolicyError:
        return False
