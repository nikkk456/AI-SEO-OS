"""
Google Search Console integration routes.

GET  /api/v1/gsc/auth-url      — OAuth consent URL (frontend redirects user here)
GET  /api/v1/gsc/callback      — Receives auth code from Google, stores refresh token
GET  /api/v1/gsc/properties    — Lists user's verified GSC properties
POST /api/v1/gsc/connect       — Saves chosen property_url against the website
DELETE /api/v1/gsc/disconnect  — Revokes and clears stored tokens
GET  /api/v1/gsc/status        — Returns connection state + last sync time
POST /api/v1/gsc/sync          — Triggers an immediate GSC data pull (Celery)
GET  /api/v1/gsc/insights      — Returns computed insights (quick wins, etc.)
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.routes.auth import get_current_user
from apps.api.access import AccessContext, require_write_context
from core.database import get_db
from core.database.models import User, Website
from core.logging import get_logger
from modules.accounts import orgs as org_store

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/gsc", tags=["gsc"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class ConnectRequest(BaseModel):
    property_url: str


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

async def _get_website(user: User, db: AsyncSession) -> Website:
    """This account's primary website.

    Org-scoped and deterministic. The previous implementation was
    `scalar_one_or_none()` on `Website.user_id`, which RAISES once an account
    owns two websites — immediate on any agency account. See
    modules/accounts/orgs.default_website for why this endpoint should take an
    explicit website_id once the agency site switcher lands.
    """
    website = await org_store.default_website(db, user)
    if not website:
        raise HTTPException(status_code=404, detail="No website found for this account")
    return website


def _gsc_client():
    from infrastructure.google_search_console.client import GSCClient
    try:
        return GSCClient()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/auth-url")
async def get_auth_url(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return the Google OAuth URL. Frontend redirects the user here."""
    website = await _get_website(current_user, db)
    client = _gsc_client()
    # State encodes the website_id so the callback knows which record to update
    url = client.get_auth_url(state=str(website.id))
    return {"auth_url": url}


@router.get("/callback")
async def oauth_callback(
    code: str = Query(..., description="Authorization code from Google"),
    state: str = Query("", description="Website ID passed as state"),
    db: AsyncSession = Depends(get_db),
):
    """
    Google redirects here after user grants permission.
    Exchanges the code for tokens and stores the refresh token.
    Redirects the browser back to the frontend dashboard.
    """
    if not code:
        raise HTTPException(status_code=400, detail="Missing authorization code")

    client = _gsc_client()

    try:
        tokens = client.exchange_code(code)
    except Exception as exc:
        logger.error("GSC code exchange failed", error=str(exc))
        raise HTTPException(status_code=400, detail=f"Token exchange failed: {exc}")

    refresh_token = tokens.get("refresh_token")
    if not refresh_token:
        raise HTTPException(
            status_code=400,
            detail="Google did not return a refresh token. Ensure the OAuth consent screen requests offline access.",
        )

    # Find the website by state (website_id)
    if state:
        try:
            result = await db.execute(select(Website).where(Website.id == uuid.UUID(state)))
            website = result.scalar_one_or_none()
        except Exception:
            website = None
    else:
        website = None

    if not website:
        raise HTTPException(status_code=400, detail="Invalid state parameter — cannot identify website")

    website.gsc_refresh_token = refresh_token
    website.gsc_connected_at = datetime.now(timezone.utc)
    await db.commit()

    logger.info("GSC connected", website_id=str(website.id))

    # Redirect browser back to frontend — the "connect" step is done.
    # Frontend will call GET /status and then POST /connect to pick a property.
    return RedirectResponse(url="http://localhost:5173/dashboard?gsc=connected")


@router.get("/properties")
async def list_properties(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return the list of GSC-verified properties for the authenticated user."""
    website = await _get_website(current_user, db)

    if not website.gsc_refresh_token:
        return {"properties": [], "connected": False}

    client = _gsc_client()
    props = client.list_properties(website.gsc_refresh_token)
    return {"properties": props, "connected": True}


@router.post("/connect")
async def connect_property(
    body: ConnectRequest,
    current_user: User = Depends(get_current_user),
    _write: AccessContext = Depends(require_write_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Save the chosen GSC property URL and trigger the first data sync."""
    website = await _get_website(current_user, db)

    if not website.gsc_refresh_token:
        raise HTTPException(status_code=400, detail="GSC not authorized yet — complete OAuth flow first")

    website.gsc_property_url = body.property_url
    await db.commit()

    # Trigger immediate first sync
    from apps.worker.tasks.gsc_sync import sync_gsc_data
    sync_gsc_data.delay(str(website.id))

    logger.info("GSC property connected", website_id=str(website.id), property=body.property_url)
    return {
        "status": "connected",
        "property_url": body.property_url,
        "message": "Property saved. First data sync started in the background.",
    }


@router.delete("/disconnect")
async def disconnect(
    current_user: User = Depends(get_current_user),
    _write: AccessContext = Depends(require_write_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Remove GSC credentials and delete all cached snapshots."""
    from sqlalchemy import delete as sa_delete
    from core.database.models.gsc_keyword_snapshot import GscKeywordSnapshot

    website = await _get_website(current_user, db)

    await db.execute(
        sa_delete(GscKeywordSnapshot).where(GscKeywordSnapshot.website_id == website.id)
    )

    website.gsc_refresh_token = None
    website.gsc_property_url = None
    website.gsc_connected_at = None
    website.gsc_last_synced_at = None
    await db.commit()

    logger.info("GSC disconnected", website_id=str(website.id))
    return {"status": "disconnected"}


@router.get("/status")
async def get_status(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return current GSC connection state."""
    website = await _get_website(current_user, db)
    return {
        "connected": bool(website.gsc_refresh_token and website.gsc_property_url),
        "oauth_done": bool(website.gsc_refresh_token),   # token saved, but property not yet chosen
        "property_url": website.gsc_property_url,
        "connected_at": website.gsc_connected_at.isoformat() if website.gsc_connected_at else None,
        "last_synced_at": website.gsc_last_synced_at.isoformat() if website.gsc_last_synced_at else None,
    }


@router.post("/sync")
async def trigger_sync(
    current_user: User = Depends(get_current_user),
    _write: AccessContext = Depends(require_write_context()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Trigger an immediate GSC data sync for this website."""
    website = await _get_website(current_user, db)

    if not website.gsc_refresh_token or not website.gsc_property_url:
        raise HTTPException(status_code=400, detail="GSC not connected")

    from apps.worker.tasks.gsc_sync import sync_gsc_data
    task = sync_gsc_data.delay(str(website.id))

    return {"status": "sync_started", "task_id": task.id}


@router.get("/insights")
async def get_insights(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Return computed GSC insights: quick wins, bleeding pages,
    CTR vs citability analysis, and roadmap enrichment data.
    Reads from cached gsc_keyword_snapshots — no live GSC API call.
    """
    website = await _get_website(current_user, db)

    if not website.gsc_refresh_token or not website.gsc_property_url:
        return {
            "connected": False,
            "quick_wins": [],
            "bleeding_pages": [],
            "ctr_vs_citability": [],
            "roadmap_enrichment": {},
            "summary": {
                "total_keywords": 0,
                "total_pages_tracked": 0,
                "quick_win_count": 0,
                "bleeding_count": 0,
            },
        }

    # Run processor synchronously (reads from DB only, no LLM or HTTP)
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from core.config import settings
    from modules.gsc_insights.processor import GscInsightsProcessor

    engine = create_engine(settings.database_url_sync)
    with Session(engine) as sync_db:
        processor = GscInsightsProcessor(db=sync_db, website_id=website.id)
        result = processor.compute()

    return result
