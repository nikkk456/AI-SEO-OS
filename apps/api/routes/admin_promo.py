"""
Admin promotions API — CRUD for coupons + the promotional FOMO banner, plus a
public read of the currently-live banner.

Admin (password-gated via the shared _require_admin dependency):
  GET/POST            /api/v1/admin/coupons
  PATCH/DELETE        /api/v1/admin/coupons/{id}
  GET/POST            /api/v1/admin/promo-banners
  PATCH/DELETE        /api/v1/admin/promo-banners/{id}

Public (no auth — the marketing site reads it before login):
  GET                 /api/v1/active-offer   -> the live banner, or {enabled:false}
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.routes.admin import _require_admin
from core.database import get_db
from core.database.models import Coupon, PromoBanner
from core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/admin", tags=["admin-promo"])
public_router = APIRouter(prefix="/api/v1", tags=["promo"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class CouponIn(BaseModel):
    code: str
    label: str | None = None
    razorpay_offer_id: str | None = None
    discount_type: str = "percent"          # percent | flat
    discount_value: int = 0
    applies_to_tiers: list[str] | None = None
    max_redemptions: int | None = None
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    active: bool = True


class CouponPatch(BaseModel):
    code: str | None = None
    label: str | None = None
    razorpay_offer_id: str | None = None
    discount_type: str | None = None
    discount_value: int | None = None
    applies_to_tiers: list[str] | None = None
    max_redemptions: int | None = None
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    active: bool | None = None


class BannerIn(BaseModel):
    enabled: bool = False
    headline: str
    subtext: str | None = None
    coupon_code: str | None = None
    image_url: str | None = None
    cta_text: str | None = None
    cta_link: str | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class BannerPatch(BaseModel):
    enabled: bool | None = None
    headline: str | None = None
    subtext: str | None = None
    coupon_code: str | None = None
    image_url: str | None = None
    cta_text: str | None = None
    cta_link: str | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None


# ---------------------------------------------------------------------------
# Serialisers
# ---------------------------------------------------------------------------

def _coupon_out(c: Coupon) -> dict:
    return {
        "id": str(c.id),
        "code": c.code,
        "label": c.label,
        "razorpay_offer_id": c.razorpay_offer_id,
        "discount_type": c.discount_type,
        "discount_value": c.discount_value,
        "applies_to_tiers": c.applies_to_tiers,
        "max_redemptions": c.max_redemptions,
        "times_redeemed": c.times_redeemed,
        "valid_from": c.valid_from.isoformat() if c.valid_from else None,
        "valid_until": c.valid_until.isoformat() if c.valid_until else None,
        "active": c.active,
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


def _banner_out(b: PromoBanner) -> dict:
    return {
        "id": str(b.id),
        "enabled": b.enabled,
        "headline": b.headline,
        "subtext": b.subtext,
        "coupon_code": b.coupon_code,
        "image_url": b.image_url,
        "cta_text": b.cta_text,
        "cta_link": b.cta_link,
        "starts_at": b.starts_at.isoformat() if b.starts_at else None,
        "ends_at": b.ends_at.isoformat() if b.ends_at else None,
        "created_at": b.created_at.isoformat() if b.created_at else None,
    }


# ---------------------------------------------------------------------------
# Coupons CRUD
# ---------------------------------------------------------------------------

@router.get("/coupons")
async def list_coupons(
    _: None = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    rows = (
        await db.execute(select(Coupon).order_by(Coupon.created_at.desc()))
    ).scalars().all()
    return {"coupons": [_coupon_out(c) for c in rows]}


@router.post("/coupons", status_code=201)
async def create_coupon(
    body: CouponIn,
    _: None = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    code = body.code.strip().upper()
    if not code:
        raise HTTPException(status_code=422, detail="Code is required")
    dup = (
        await db.execute(select(Coupon).where(Coupon.code == code))
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=409, detail="A coupon with this code already exists")

    coupon = Coupon(
        code=code,
        label=body.label,
        razorpay_offer_id=(body.razorpay_offer_id or "").strip() or None,
        discount_type=body.discount_type,
        discount_value=body.discount_value,
        applies_to_tiers=body.applies_to_tiers or None,
        max_redemptions=body.max_redemptions,
        valid_from=body.valid_from,
        valid_until=body.valid_until,
        active=body.active,
    )
    db.add(coupon)
    await db.commit()
    await db.refresh(coupon)
    logger.info("admin coupon created", code=code)
    return _coupon_out(coupon)


@router.patch("/coupons/{coupon_id}")
async def update_coupon(
    coupon_id: uuid.UUID,
    body: CouponPatch,
    _: None = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    coupon = await db.get(Coupon, coupon_id)
    if coupon is None:
        raise HTTPException(status_code=404, detail="Coupon not found")

    data = body.model_dump(exclude_unset=True)
    if "code" in data and data["code"]:
        new_code = data["code"].strip().upper()
        if new_code != coupon.code:
            dup = (
                await db.execute(select(Coupon).where(Coupon.code == new_code))
            ).scalar_one_or_none()
            if dup:
                raise HTTPException(status_code=409, detail="A coupon with this code already exists")
        data["code"] = new_code
    if "razorpay_offer_id" in data:
        data["razorpay_offer_id"] = (data["razorpay_offer_id"] or "").strip() or None
    for k, v in data.items():
        setattr(coupon, k, v)
    await db.commit()
    await db.refresh(coupon)
    return _coupon_out(coupon)


@router.delete("/coupons/{coupon_id}", status_code=204)
async def delete_coupon(
    coupon_id: uuid.UUID,
    _: None = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    coupon = await db.get(Coupon, coupon_id)
    if coupon is None:
        raise HTTPException(status_code=404, detail="Coupon not found")
    await db.delete(coupon)
    await db.commit()


# ---------------------------------------------------------------------------
# Promo banners CRUD
# ---------------------------------------------------------------------------

@router.get("/promo-banners")
async def list_banners(
    _: None = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    rows = (
        await db.execute(select(PromoBanner).order_by(PromoBanner.created_at.desc()))
    ).scalars().all()
    return {"banners": [_banner_out(b) for b in rows]}


@router.post("/promo-banners", status_code=201)
async def create_banner(
    body: BannerIn,
    _: None = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    banner = PromoBanner(**body.model_dump())
    db.add(banner)
    await db.commit()
    await db.refresh(banner)
    logger.info("admin promo banner created", enabled=banner.enabled)
    return _banner_out(banner)


@router.patch("/promo-banners/{banner_id}")
async def update_banner(
    banner_id: uuid.UUID,
    body: BannerPatch,
    _: None = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    banner = await db.get(PromoBanner, banner_id)
    if banner is None:
        raise HTTPException(status_code=404, detail="Banner not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(banner, k, v)
    await db.commit()
    await db.refresh(banner)
    return _banner_out(banner)


@router.delete("/promo-banners/{banner_id}", status_code=204)
async def delete_banner(
    banner_id: uuid.UUID,
    _: None = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    banner = await db.get(PromoBanner, banner_id)
    if banner is None:
        raise HTTPException(status_code=404, detail="Banner not found")
    await db.delete(banner)
    await db.commit()


# ---------------------------------------------------------------------------
# Public — the currently-live banner (drives the FOMO strip + countdown)
# ---------------------------------------------------------------------------

@public_router.get("/active-offer")
async def active_offer(db: AsyncSession = Depends(get_db)) -> dict:
    """Return the most-recent enabled banner whose live window covers 'now'.

    Intentionally unauthenticated — the marketing funnel reads it before login.
    """
    now = datetime.now(timezone.utc)
    rows = (
        await db.execute(
            select(PromoBanner)
            .where(PromoBanner.enabled.is_(True))
            .order_by(PromoBanner.created_at.desc())
        )
    ).scalars().all()
    for b in rows:
        if b.starts_at and now < b.starts_at:
            continue
        if b.ends_at and now > b.ends_at:
            continue
        return {"enabled": True, **_banner_out(b)}
    return {"enabled": False}
