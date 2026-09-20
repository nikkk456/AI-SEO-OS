"""
Add-ons — buying more of the plan you already have (AGENCY_MODE_BUILD_PLAN.md §12).

Why add-ons exist at all: without them an agency that outgrows its slab has to
either jump a whole tier or shop around. "Can I have three more sites?" should
be revenue, not a discount conversation.

Two mechanics, deliberately different:

**Recurring capacity** (extra sites / seats) raises the cap while it is paid
for. `extra_units()` sums the live purchases, and the caps everywhere resolve
as *base tier limit + add-ons*, so there is exactly one definition of "how many
sites may this org have" — see `site_limit()` / `seat_limit()`. Unlimited stays
unlimited: adding to `None` is still `None`, never a number.

**One-time credits** (article / pitch-audit packs) are spent only AFTER the
month's pooled quota is exhausted — see `quotas.reserve()`. That ordering
matters: spending a bought credit while free monthly quota remains would be
taking money for something the agency already had.

Money rules in one place:

* Prices here are ex-GST; `gross()` adds 18% rounded to the nearest rupee,
  mirroring `plans.ts`. The Razorpay charge is always the gross.
* A credit is granted exactly once, when its purchase becomes `paid`
  (`grant_purchase()` is idempotent on `granted_at`). A replayed webhook or a
  double-clicked verify must never mint free credits.
* Spending is a single conditional UPDATE, so concurrent generations cannot
  overdraw a wallet.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from core.database.models import (
    ADDON_EXTRA_SEATS,
    ADDON_EXTRA_SITES,
    ADDON_LIVE_STATES,
    OrgAddon,
    OrgCreditPurchase,
    OrgCreditWallet,
)
from core.logging import get_logger
from modules.billing.entitlements import (
    QUOTA_ARTICLES,
    QUOTA_PITCH_AUDITS,
    seat_limit_for_tier,
    website_limit_for_tier,
)

logger = get_logger(__name__)

GST_RATE = 0.18


def gross_rupees(base: int) -> int:
    """Base + 18% GST, rounded to the nearest rupee (mirrors plans.ts)."""
    return base + round(base * GST_RATE)


#: Recurring add-ons: kind -> (label, ex-GST ₹ per unit per month, settings key).
RECURRING: dict[str, dict] = {
    ADDON_EXTRA_SITES: {
        "label": "Extra client site",
        "price_ex_gst": 1_999,
        "unit": "site",
        "setting": "razorpay_plan_addon_site_monthly",
    },
    ADDON_EXTRA_SEATS: {
        "label": "Extra team seat",
        "price_ex_gst": 1_499,
        "unit": "seat",
        "setting": "razorpay_plan_addon_seat_monthly",
    },
}

#: One-time packs: metric -> (label, units per pack, ex-GST ₹ per pack).
PACKS: dict[str, dict] = {
    QUOTA_ARTICLES: {
        "label": "AI article credits",
        "units_per_pack": 25,
        "price_ex_gst": 4_999,
    },
    QUOTA_PITCH_AUDITS: {
        "label": "Pitch Mode audits",
        "units_per_pack": 10,
        "price_ex_gst": 2_999,
    },
}

MAX_PACKS_PER_PURCHASE = 20      # a typo in a quantity box should not cost ₹1,00,000
MAX_UNITS_PER_PURCHASE = 50      # ditto for seats/sites


class AddonError(ValueError):
    """An add-on request was refused. `code` is stable for the UI."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message

    def as_detail(self) -> dict:
        return {"error": self.code, "message": self.message}


# ---------------------------------------------------------------------------
# Recurring capacity
# ---------------------------------------------------------------------------

async def extra_units(db: AsyncSession, org_id: uuid.UUID) -> dict[str, int]:
    """Live add-on units per kind. Cancelled-but-not-yet-expired still counts —
    the agency paid for this cycle and keeps the capacity until it ends."""
    rows = (await db.execute(
        select(OrgAddon.kind, OrgAddon.quantity).where(
            OrgAddon.org_id == org_id,
            OrgAddon.status.in_(ADDON_LIVE_STATES),
        )
    )).all()
    out = {kind: 0 for kind in RECURRING}
    for kind, quantity in rows:
        out[kind] = out.get(kind, 0) + int(quantity or 0)
    return out


def _plus(limit: int | None, extra: int) -> int | None:
    """Base limit + add-ons. Unlimited (None) stays unlimited."""
    return None if limit is None else limit + extra


async def site_limit(db: AsyncSession, org_id: uuid.UUID | None, tier: str) -> int | None:
    """How many live client sites this org may have, add-ons included.

    The single definition — used by the cap that REFUSES a new site and by the
    number shown next to it. A cap and its displayed figure disagreeing is a
    support ticket every time.
    """
    base = website_limit_for_tier(tier)
    if org_id is None:
        return base
    return _plus(base, (await extra_units(db, org_id))[ADDON_EXTRA_SITES])


async def seat_limit(db: AsyncSession, org_id: uuid.UUID | None, tier: str) -> int | None:
    """Staff seats, add-ons included. Client viewers are free and never counted."""
    base = seat_limit_for_tier(tier)
    if org_id is None:
        return base
    return _plus(base, (await extra_units(db, org_id))[ADDON_EXTRA_SEATS])


def validate_recurring(kind: str, quantity: int) -> dict:
    if kind not in RECURRING:
        raise AddonError("unknown_addon", "That add-on does not exist.")
    if quantity < 1 or quantity > MAX_UNITS_PER_PURCHASE:
        raise AddonError(
            "invalid_quantity",
            f"Choose between 1 and {MAX_UNITS_PER_PURCHASE} units.",
        )
    return RECURRING[kind]


async def list_addons(db: AsyncSession, org_id: uuid.UUID) -> list[dict]:
    """Every add-on purchase, newest first — the billing screen's list."""
    rows = (await db.execute(
        select(OrgAddon).where(OrgAddon.org_id == org_id)
        .order_by(OrgAddon.created_at.desc())
    )).scalars().all()
    return [
        {
            "id": str(a.id),
            "kind": a.kind,
            "label": RECURRING.get(a.kind, {}).get("label", a.kind),
            "quantity": a.quantity,
            "status": a.status,
            "live": a.status in ADDON_LIVE_STATES,
            "cancel_requested": a.cancel_requested_at is not None,
            "current_period_end": (
                a.current_period_end.isoformat() if a.current_period_end else None
            ),
            "monthly_ex_gst": RECURRING.get(a.kind, {}).get("price_ex_gst", 0) * a.quantity,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        for a in rows
    ]


# ---------------------------------------------------------------------------
# One-time credits
# ---------------------------------------------------------------------------

def validate_pack(metric: str, packs: int) -> dict:
    if metric not in PACKS:
        raise AddonError("unknown_pack", "That top-up does not exist.")
    if packs < 1 or packs > MAX_PACKS_PER_PURCHASE:
        raise AddonError(
            "invalid_quantity", f"Choose between 1 and {MAX_PACKS_PER_PURCHASE} packs."
        )
    return PACKS[metric]


async def balance(db: AsyncSession, org_id: uuid.UUID, metric: str) -> int:
    """Unspent credits for this metric (0 when there is no wallet yet)."""
    row = (await db.execute(
        select(OrgCreditWallet.granted - OrgCreditWallet.consumed).where(
            OrgCreditWallet.org_id == org_id, OrgCreditWallet.metric == metric,
        )
    )).first()
    return int(row[0]) if row else 0


async def balances(db: AsyncSession, org_id: uuid.UUID) -> dict[str, int]:
    return {metric: await balance(db, org_id, metric) for metric in PACKS}


_SPEND_SQL = text("""
    UPDATE org_credit_wallets
    SET consumed = consumed + :amount, updated_at = now()
    WHERE org_id = :org_id AND metric = :metric
      AND consumed + :amount <= granted
    RETURNING granted - consumed
""")


async def spend(
    db: AsyncSession, org_id: uuid.UUID, metric: str, *, amount: int = 1,
) -> int | None:
    """Spend `amount` credits. Returns the remaining balance, or None if there
    were not enough.

    One conditional UPDATE, so two concurrent generations cannot both take the
    last credit — the same discipline as `quotas.reserve()`.
    """
    row = (await db.execute(_SPEND_SQL, {
        "org_id": org_id, "metric": metric, "amount": amount,
    })).first()
    if row is None:
        return None
    return int(row[0])


async def refund(
    db: AsyncSession, org_id: uuid.UUID, metric: str, *, amount: int = 1,
) -> None:
    """Return credits spent on work that provably never started.

    Same narrow contract as `quotas.release()`: only for an enqueue that raised,
    never for a task that failed after running. Clamped so a double refund
    cannot mint credits.
    """
    await db.execute(
        text("""
            UPDATE org_credit_wallets
            SET consumed = GREATEST(consumed - :amount, 0), updated_at = now()
            WHERE org_id = :org_id AND metric = :metric
        """),
        {"org_id": org_id, "metric": metric, "amount": amount},
    )


async def grant_purchase(db: AsyncSession, purchase: OrgCreditPurchase) -> bool:
    """Credit a PAID purchase to its wallet, exactly once.

    Idempotent on `granted_at`, because both the client's /verify call and
    Razorpay's webhook can arrive for the same payment — and a replayed webhook
    must never mint free credits.
    """
    from datetime import datetime, timezone

    if purchase.granted_at is not None:
        return False

    await db.execute(
        text("""
            INSERT INTO org_credit_wallets (org_id, metric, granted, consumed, updated_at)
            VALUES (:org_id, :metric, :units, 0, now())
            ON CONFLICT (org_id, metric) DO UPDATE
            SET granted = org_credit_wallets.granted + :units, updated_at = now()
        """),
        {"org_id": purchase.org_id, "metric": purchase.metric, "units": purchase.units},
    )
    purchase.status = "paid"
    purchase.granted_at = datetime.now(timezone.utc)
    logger.info("Credits granted", org_id=str(purchase.org_id),
                metric=purchase.metric, units=purchase.units)
    return True


async def list_purchases(db: AsyncSession, org_id: uuid.UUID) -> list[dict]:
    """Paid top-ups, newest first — the billing screen's receipts list."""
    rows = (await db.execute(
        select(OrgCreditPurchase)
        .where(OrgCreditPurchase.org_id == org_id, OrgCreditPurchase.status == "paid")
        .order_by(OrgCreditPurchase.created_at.desc())
        .limit(50)
    )).scalars().all()
    return [
        {
            "id": str(p.id),
            "metric": p.metric,
            "label": PACKS.get(p.metric, {}).get("label", p.metric),
            "units": p.units,
            "amount_inr": p.amount_paise // 100,
            "payment_id": p.razorpay_payment_id,
            "purchased_at": p.granted_at.isoformat() if p.granted_at else None,
        }
        for p in rows
    ]


def catalogue() -> dict:
    """What can be bought, with prices — so the UI never hard-codes money."""
    return {
        "recurring": [
            {
                "kind": kind,
                "label": spec["label"],
                "unit": spec["unit"],
                "price_ex_gst": spec["price_ex_gst"],
                "price_gross": gross_rupees(spec["price_ex_gst"]),
                "max_quantity": MAX_UNITS_PER_PURCHASE,
            }
            for kind, spec in RECURRING.items()
        ],
        "packs": [
            {
                "metric": metric,
                "label": spec["label"],
                "units_per_pack": spec["units_per_pack"],
                "price_ex_gst": spec["price_ex_gst"],
                "price_gross": gross_rupees(spec["price_ex_gst"]),
                "max_packs": MAX_PACKS_PER_PURCHASE,
            }
            for metric, spec in PACKS.items()
        ],
        "gst_rate": GST_RATE,
    }
