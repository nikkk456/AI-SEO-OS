#!/usr/bin/env python
"""
Create the agency-slab and add-on plans in Razorpay (AGENCY_MODE_BUILD_PLAN.md §12).

    docker compose exec api python scripts/create_razorpay_plans.py            # dry run
    docker compose exec api python scripts/create_razorpay_plans.py --create   # create

Prints the `.env` lines to paste when it is done.

Two things this script is careful about, because both cost real money to get
wrong:

1. **Amounts are GROSS (base + 18% GST), in paise.** Every existing plan is
   configured that way — displayed prices are ex-GST and the charge includes
   it. `gross()` mirrors `gstAmount()` in Frontend/src/lib/plans.ts exactly
   (round to the nearest rupee), so the checkout total and the pricing page
   can never disagree.

2. **It is idempotent.** Plans cannot be deleted in Razorpay, only made
   inactive, so a script that created duplicates on every run would litter the
   account with near-identical plans and make picking the right id a guess.
   Each plan carries `notes.opsyra_key`; an existing plan with that key is
   reused and reported instead of creating another.

LIVE mode requires `--i-understand-this-is-live`, because creating plans in a
live account is a real, visible change to a payments account.
"""

from __future__ import annotations

import argparse
import sys

from core.config import settings

GST_RATE = 0.18


def gross(base_rupees: int) -> int:
    """Base + 18% GST, rounded to the nearest rupee (mirrors plans.ts)."""
    return base_rupees + round(base_rupees * GST_RATE)


def paise(rupees: int) -> int:
    return rupees * 100


#: (env key, opsyra_key, display name, period, base ex-GST ₹, description)
#  `period` is Razorpay's: "monthly" | "yearly".
PLANS: list[tuple[str, str, str, str, int, str]] = [
    # ---- Agency slabs: the annual row is the FULL YEAR's ex-GST total -------
    ("RAZORPAY_PLAN_AGENCY_STUDIO_MONTHLY", "agency_studio_monthly",
     "OPSYRA Studio (monthly)", "monthly", 24_999,
     "10 client sites, 3 seats, 40 pooled AI articles/month"),
    ("RAZORPAY_PLAN_AGENCY_STUDIO_ANNUAL", "agency_studio_annual",
     "OPSYRA Studio (annual)", "yearly", 239_988,
     "10 client sites, 3 seats — billed yearly (₹19,999/mo)"),
    ("RAZORPAY_PLAN_AGENCY_PRO_MONTHLY", "agency_pro_monthly",
     "OPSYRA Agency (monthly)", "monthly", 49_999,
     "25 client sites, 10 seats, 120 pooled AI articles/month"),
    ("RAZORPAY_PLAN_AGENCY_PRO_ANNUAL", "agency_pro_annual",
     "OPSYRA Agency (annual)", "yearly", 479_988,
     "25 client sites, 10 seats — billed yearly (₹39,999/mo)"),
    ("RAZORPAY_PLAN_AGENCY_NETWORK_MONTHLY", "agency_network_monthly",
     "OPSYRA Network (monthly)", "monthly", 99_999,
     "60 client sites, unlimited seats, 350 pooled AI articles/month"),
    ("RAZORPAY_PLAN_AGENCY_NETWORK_ANNUAL", "agency_network_annual",
     "OPSYRA Network (annual)", "yearly", 959_988,
     "60 client sites, unlimited seats — billed yearly (₹79,999/mo)"),

    # ---- Recurring add-ons: charged per UNIT via subscription quantity ------
    ("RAZORPAY_PLAN_ADDON_SITE_MONTHLY", "addon_site_monthly",
     "OPSYRA extra client site", "monthly", 1_999,
     "One additional client site, per month"),
    ("RAZORPAY_PLAN_ADDON_SEAT_MONTHLY", "addon_seat_monthly",
     "OPSYRA extra team seat", "monthly", 1_499,
     "One additional staff seat, per month"),
]

#: One-time add-ons are Razorpay ORDERS, not plans — nothing to create here.
#: Listed so the amounts live beside the recurring ones.
ONE_TIME = [
    ("articles", "25 AI article credits", 4_999),
    ("pitch_audits", "10 Pitch Mode audits", 2_999),
]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--create", action="store_true", help="actually create missing plans")
    ap.add_argument("--i-understand-this-is-live", action="store_true",
                    help="required when the configured key is a LIVE key")
    args = ap.parse_args()

    key = settings.razorpay_key_id or ""
    if not key or not settings.razorpay_key_secret:
        print("Razorpay is not configured (RAZORPAY_KEY_ID / _KEY_SECRET).")
        return 1
    is_live = not key.startswith("rzp_test")
    if is_live and args.create and not args.i_understand_this_is_live:
        print(f"Key {key} is a LIVE key. Re-run with --i-understand-this-is-live "
              f"to create real plans.")
        return 1

    import razorpay

    client = razorpay.Client(auth=(key, settings.razorpay_key_secret))

    # Existing plans, indexed by our own key in notes.
    existing: dict[str, dict] = {}
    skip = 0
    while True:
        page = client.plan.all({"count": 100, "skip": skip})
        items = page.get("items", [])
        for p in items:
            opsyra_key = (p.get("notes") or {}).get("opsyra_key")
            if opsyra_key and opsyra_key not in existing:
                existing[opsyra_key] = p
        if len(items) < 100:
            break
        skip += 100

    print(f"Razorpay {'LIVE' if is_live else 'TEST'} account · {key}")
    print(f"{len(existing)} plan(s) already tagged for OPSYRA\n")

    env_lines: list[str] = []
    for env_key, opsyra_key, name, period, base, description in PLANS:
        amount = paise(gross(base))
        found = existing.get(opsyra_key)
        if found:
            status = "exists"
            plan_id = found["id"]
            live_amount = found.get("item", {}).get("amount")
            if live_amount != amount:
                status = f"EXISTS WITH A DIFFERENT AMOUNT ({live_amount} paise ≠ {amount})"
        elif args.create:
            created = client.plan.create({
                "period": period,
                "interval": 1,
                "item": {
                    "name": name,
                    "amount": amount,
                    "currency": "INR",
                    "description": description,
                },
                "notes": {"opsyra_key": opsyra_key, "base_ex_gst": str(base)},
            })
            plan_id = created["id"]
            status = "created"
        else:
            plan_id = "(not created — dry run)"
            status = "missing"

        print(f"  {name:<34} ₹{gross(base):>9,} incl. GST  {status:<12} {plan_id}")
        if not plan_id.startswith("("):
            env_lines.append(f"{env_key}={plan_id}")

    print("\nOne-time add-ons (Razorpay Orders, created per purchase — no plan needed):")
    for _key, label, base in ONE_TIME:
        print(f"  {label:<34} ₹{gross(base):>9,} incl. GST")

    if env_lines:
        print("\nPaste into .env (then restart api + worker):\n")
        print("\n".join(env_lines))
    if not args.create:
        print("\nDry run — nothing was created. Re-run with --create.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
