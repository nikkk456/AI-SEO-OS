"""
Billing reconciliation — guarantees a superseded subscription stops billing.

When a user upgrades (e.g. Starter → Pro), the API cancels the old subscription
at Razorpay the moment the new one activates (see
apps/api/routes/billing.py::_cancel_other_subscriptions). That cancel is verified
against Razorpay before the local row is marked cancelled; if it can't be
confirmed (network blip, Razorpay error), the row is left with
`cancel_requested_at` set instead of being silently marked cancelled.

This beat task sweeps every such flagged subscription and retries the confirmed
cancellation until Razorpay reports it terminal — so a customer can never be
charged for two plans at once, even if the original cancel call failed.
"""

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from apps.worker.celery_app import celery_app
from core.config import settings
from core.database.models import Subscription
from core.logging import get_logger
from modules.billing import razorpay_client

logger = get_logger(__name__)


@celery_app.task(name="apps.worker.tasks.billing_reconcile.reconcile_pending_cancellations")
def reconcile_pending_cancellations() -> dict:
    """Retry cancelling every subscription still flagged for cancellation.

    A row is flagged when `cancel_requested_at` is set but the cancel wasn't
    confirmed. On confirmation we mark it cancelled and clear the flag; otherwise
    we leave it flagged for the next sweep.
    """
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    fixed = 0
    still_pending = 0
    try:
        with Session(engine) as db:
            rows = db.execute(
                select(Subscription).where(Subscription.cancel_requested_at.isnot(None))
            ).scalars().all()

            for sub in rows:
                if razorpay_client.cancel_subscription_confirmed(sub.razorpay_subscription_id):
                    sub.status = "cancelled"
                    sub.cancel_requested_at = None
                    fixed += 1
                    logger.info("Reconciled superseded subscription",
                                subscription_id=sub.razorpay_subscription_id)
                else:
                    still_pending += 1
                    logger.error(
                        "Subscription still NOT confirmed cancelled — will retry next sweep",
                        subscription_id=sub.razorpay_subscription_id,
                    )
            db.commit()

        if fixed or still_pending:
            logger.info("Cancellation reconciliation sweep complete",
                        fixed=fixed, still_pending=still_pending)
        return {"fixed": fixed, "still_pending": still_pending}
    finally:
        engine.dispose()
