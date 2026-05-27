"""
Admin API routes — password-protected, returns signed admin JWT.

POST /api/v1/admin/login    — exchange password for admin JWT
GET  /api/v1/admin/websites — list all websites with user info + pipeline stats
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from core.database import get_db
from core.database.models import (
    BusinessUnderstanding,
    Entity,
    Page,
    TopicalAuthorityScore,
    User,
    Website,
    WebsiteSeoAuditSummary,
)
from core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

_bearer = HTTPBearer(auto_error=False)
_ALGORITHM = "HS256"
_ADMIN_TOKEN_HOURS = 8


# ---------------------------------------------------------------------------
# Token helpers
# ---------------------------------------------------------------------------

def _make_admin_token() -> str:
    exp = datetime.now(timezone.utc) + timedelta(hours=_ADMIN_TOKEN_HOURS)
    return jwt.encode(
        {"sub": "admin", "role": "admin", "exp": exp},
        settings.jwt_secret,
        algorithm=_ALGORITHM,
    )


def _require_admin(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> None:
    if not creds:
        raise HTTPException(status_code=401, detail="Admin token required")
    try:
        payload = jwt.decode(creds.credentials, settings.jwt_secret, algorithms=[_ALGORITHM])
        if payload.get("role") != "admin":
            raise HTTPException(status_code=403, detail="Not an admin token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired admin token")


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class AdminLoginRequest(BaseModel):
    password: str


# ---------------------------------------------------------------------------
# POST /api/v1/admin/login
# ---------------------------------------------------------------------------

@router.post("/login")
async def admin_login(body: AdminLoginRequest) -> dict:
    """Validate the admin password and return a short-lived admin JWT."""
    if body.password != settings.admin_password:
        raise HTTPException(status_code=401, detail="Invalid admin password")
    token = _make_admin_token()
    logger.info("admin_login_success")
    return {"token": token, "message": "Admin authenticated"}


# ---------------------------------------------------------------------------
# GET /api/v1/admin/websites
# ---------------------------------------------------------------------------

@router.get("/websites")
async def list_websites(
    _: None = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """List every registered website with user info and pipeline stats."""

    page_count_sq = (
        select(func.count(Page.id))
        .where(Page.website_id == Website.id)
        .scalar_subquery()
    )
    entity_count_sq = (
        select(func.count(Entity.id))
        .where(Entity.website_id == Website.id)
        .scalar_subquery()
    )
    has_analysis_sq = (
        select(func.count(BusinessUnderstanding.id))
        .where(BusinessUnderstanding.website_id == Website.id)
        .scalar_subquery()
    )
    has_phase3_sq = (
        select(func.count(TopicalAuthorityScore.id))
        .where(TopicalAuthorityScore.website_id == Website.id)
        .scalar_subquery()
    )

    result = await db.execute(
        select(
            Website,
            User.email,
            User.company_name,
            page_count_sq.label("page_count"),
            entity_count_sq.label("entity_count"),
            has_analysis_sq.label("has_analysis"),
            has_phase3_sq.label("has_phase3"),
        )
        .outerjoin(User, Website.user_id == User.id)
        .order_by(Website.created_at.desc())
    )
    rows = result.all()

    website_ids = [row[0].id for row in rows]
    audit_map: dict = {}
    if website_ids:
        audit_r = await db.execute(
            select(WebsiteSeoAuditSummary).where(
                WebsiteSeoAuditSummary.website_id.in_(website_ids)
            )
        )
        for s in audit_r.scalars().all():
            audit_map[s.website_id] = s

    websites_out = []
    for row in rows:
        website: Website = row[0]
        audit = audit_map.get(website.id)
        websites_out.append({
            "id": str(website.id),
            "domain": website.domain,
            "root_url": website.root_url,
            "created_at": website.created_at.isoformat(),
            "user": {
                "email": row.email or "—",
                "company_name": row.company_name or "—",
            },
            "stats": {
                "pages_crawled": row.page_count or 0,
                "entities": row.entity_count or 0,
                "analyzed": (row.has_analysis or 0) > 0,
                "phase3_done": (row.has_phase3 or 0) > 0,
                "audit_score": round(audit.avg_seo_score) if audit else None,
                "audit_pages": audit.pages_audited if audit else None,
            },
        })

    return {"total": len(websites_out), "websites": websites_out}
