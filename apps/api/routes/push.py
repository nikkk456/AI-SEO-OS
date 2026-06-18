"""
Web Push subscription routes — "your analysis is ready" notifications.

GET    /api/v1/push/vapid-public-key  — public VAPID key the browser needs to
                                        subscribe (no auth; safe to expose).
POST   /api/v1/push/subscribe         — store this browser's PushSubscription
                                        for the signed-in user (upsert by endpoint).
POST   /api/v1/push/unsubscribe       — drop a subscription (user disabled / logout).

The actual push is sent server-side by the worker when the pipeline finishes
(see apps/worker/pipeline_state.notify_pipeline_complete).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.routes.auth import get_current_user
from core.config import settings
from core.database import get_db
from core.database.models import PushSubscription, User
from core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/push", tags=["push"])


class PushKeys(BaseModel):
    p256dh: str
    auth: str


class SubscribeRequest(BaseModel):
    endpoint: str
    keys: PushKeys
    user_agent: str | None = Field(default=None, max_length=256)


class UnsubscribeRequest(BaseModel):
    endpoint: str


@router.get("/vapid-public-key")
async def vapid_public_key() -> dict:
    """The public application-server key the browser passes to pushManager.subscribe.

    `enabled` is False when no VAPID keypair is configured — the frontend then
    skips the push offer and the user just gets the email.
    """
    return {
        "public_key": settings.vapid_public_key or None,
        "enabled": bool(settings.vapid_public_key),
    }


@router.post("/subscribe")
async def subscribe(
    body: SubscribeRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Store (or refresh) this browser's push subscription for the current user.

    Upserts on `endpoint` (globally unique): re-subscribing from the same browser
    updates the keys / owner instead of stacking duplicate rows.
    """
    now = datetime.now(timezone.utc)
    stmt = (
        pg_insert(PushSubscription)
        .values(
            id=uuid.uuid4(),
            user_id=current_user.id,
            endpoint=body.endpoint,
            p256dh=body.keys.p256dh,
            auth=body.keys.auth,
            user_agent=body.user_agent,
            last_used_at=now,
        )
        .on_conflict_do_update(
            # Conflict by column, not constraint name: the endpoint unique
            # constraint may be named differently depending on whether the table
            # was created by the migration or by metadata.create_all — Postgres
            # infers the right arbiter from the column either way.
            index_elements=["endpoint"],
            set_={
                "user_id": current_user.id,
                "p256dh": body.keys.p256dh,
                "auth": body.keys.auth,
                "user_agent": body.user_agent,
                "last_used_at": now,
            },
        )
    )
    await db.execute(stmt)
    await db.commit()
    logger.info("Push subscription saved", user_id=str(current_user.id))
    return {"ok": True}


@router.post("/unsubscribe")
async def unsubscribe(
    body: UnsubscribeRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Remove a subscription (the user disabled notifications or signed out)."""
    rows = (
        await db.execute(
            select(PushSubscription).where(
                PushSubscription.endpoint == body.endpoint,
                PushSubscription.user_id == current_user.id,
            )
        )
    ).scalars().all()
    for row in rows:
        await db.delete(row)
    await db.commit()
    return {"ok": True}
