"""Notifications — transactional email (Brevo) + Web Push (VAPID)."""

from modules.notifications.email_client import EmailError, send_email
from modules.notifications.push_client import push_enabled, send_web_push
from modules.notifications import templates

__all__ = [
    "send_email",
    "EmailError",
    "send_web_push",
    "push_enabled",
    "templates",
]
