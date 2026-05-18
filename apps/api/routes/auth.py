"""
Auth routes — register, login, me.

POST /api/v1/auth/register  — create account + website + start crawl
POST /api/v1/auth/login     — get token for existing account
GET  /api/v1/auth/me        — return current user + their website_id
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import bcrypt as _bcrypt_lib
from jose import JWTError, jwt
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from core.database import get_db
from core.database.models import CrawlJob, CrawlStatus, User, Website
from core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

_bearer = HTTPBearer(auto_error=False)

_ALGORITHM = "HS256"
_TOKEN_DAYS = 30


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _hash(plain: str) -> str:
    return _bcrypt_lib.hashpw(plain.encode(), _bcrypt_lib.gensalt()).decode()


def _verify(plain: str, hashed: str) -> bool:
    try:
        return _bcrypt_lib.checkpw(plain.encode(), hashed.encode())
    except Exception:
        return False


def _make_token(user_id: str) -> str:
    exp = datetime.now(timezone.utc) + timedelta(days=_TOKEN_DAYS)
    return jwt.encode({"sub": user_id, "exp": exp}, settings.jwt_secret, algorithm=_ALGORITHM)


async def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: AsyncSession = Depends(get_db),
) -> User:
    if not creds:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(creds.credentials, settings.jwt_secret, algorithms=[_ALGORITHM])
        user_id: str = payload["sub"]
    except (JWTError, KeyError):
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class RegisterRequest(BaseModel):
    company_name: str
    email: str
    password: str
    website_url: str


class LoginRequest(BaseModel):
    email: str
    password: str


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/register", status_code=201)
async def register(body: RegisterRequest, db: AsyncSession = Depends(get_db)) -> dict:
    """Create a new account, register the company website, and start crawling."""

    # Unique email check
    existing = await db.execute(select(User).where(User.email == body.email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")

    # Parse website URL
    raw = body.website_url.strip()
    if not raw.startswith(("http://", "https://")):
        raw = "https://" + raw
    parsed = urlparse(raw)
    domain = parsed.netloc
    root_url = f"{parsed.scheme}://{parsed.netloc}"

    if not domain:
        raise HTTPException(status_code=422, detail="Invalid website URL")

    # Create user
    user = User(
        email=body.email,
        password_hash=_hash(body.password),
        company_name=body.company_name,
    )
    db.add(user)
    await db.flush()  # get user.id

    # Find or create website
    website_result = await db.execute(select(Website).where(Website.domain == domain))
    website = website_result.scalar_one_or_none()

    if website and website.user_id:
        raise HTTPException(status_code=409, detail="This website is already registered by another account")

    if website is None:
        website = Website(domain=domain, root_url=root_url, user_id=user.id)
        db.add(website)
    else:
        website.user_id = user.id

    await db.flush()  # get website.id

    # Check if a completed crawl already exists — skip re-crawl if so
    existing_job_result = await db.execute(
        select(CrawlJob)
        .where(CrawlJob.website_id == website.id, CrawlJob.status == CrawlStatus.COMPLETED)
        .order_by(CrawlJob.created_at.desc())
        .limit(1)
    )
    existing_completed_job = existing_job_result.scalar_one_or_none()

    if existing_completed_job:
        await db.commit()
        logger.info(
            "User registered — crawl already complete, skipping re-crawl",
            user_id=str(user.id),
            website_id=str(website.id),
        )
        token = _make_token(str(user.id))
        return {
            "token": token,
            "user": {"id": str(user.id), "email": user.email, "company_name": user.company_name},
            "website_id": str(website.id),
            "crawl_job_id": str(existing_completed_job.id),
            "already_crawled": True,
            "message": "Account created. Existing crawl data loaded.",
        }

    # No completed crawl — start a fresh one
    crawl_job = CrawlJob(website_id=website.id, status=CrawlStatus.PENDING)
    db.add(crawl_job)
    await db.commit()

    from apps.worker.tasks.crawl import start_crawl_job
    start_crawl_job.delay(str(crawl_job.id), str(website.id), root_url)

    logger.info(
        "User registered and crawl started",
        user_id=str(user.id),
        website_id=str(website.id),
        domain=domain,
    )

    token = _make_token(str(user.id))
    return {
        "token": token,
        "user": {"id": str(user.id), "email": user.email, "company_name": user.company_name},
        "website_id": str(website.id),
        "crawl_job_id": str(crawl_job.id),
        "already_crawled": False,
        "message": "Account created and crawl started.",
    }


@router.post("/login")
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)) -> dict:
    """Authenticate and return token + website_id."""
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()

    if not user or not _verify(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    # Fetch the user's website id only — avoids loading pages/chunks via selectin
    website_result = await db.execute(select(Website.id).where(Website.user_id == user.id))
    website_id = website_result.scalar_one_or_none()

    token = _make_token(str(user.id))
    return {
        "token": token,
        "user": {
            "id": str(user.id),
            "email": user.email,
            "company_name": user.company_name,
        },
        "website_id": str(website_id) if website_id else None,
    }


@router.get("/me")
async def me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return current user info and their website."""
    website_result = await db.execute(
        select(Website.id).where(Website.user_id == current_user.id)
    )
    website_id = website_result.scalar_one_or_none()

    return {
        "user": {
            "id": str(current_user.id),
            "email": current_user.email,
            "company_name": current_user.company_name,
        },
        "website_id": str(website_id) if website_id else None,
    }
