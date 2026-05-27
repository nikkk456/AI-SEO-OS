"""
Celery task: run SEO audit for a website.

On-demand only — triggered by POST /{website_id}/run-audit.
NOT auto-chained from the main analysis pipeline.
"""

import uuid
from datetime import datetime, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from apps.worker.celery_app import celery_app
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


@celery_app.task(
    name="apps.worker.tasks.audit.run_seo_audit",
    bind=True,
    max_retries=2,
)
def run_seo_audit(self, website_id: str) -> dict:
    """
    Full SEO audit pipeline:
    1. HTML checks on all pages (from DB raw_html)
    2. PSI performance scores on top 10 pages (if API key configured)
    3. Batch AI fix generation via gpt-5.4-mini (1 call total)
    4. Persist PageAuditResult + WebsiteSeoAuditSummary
    """
    from modules.audit.audit_engine import AuditEngine
    from core.database.models import PageAuditResult, WebsiteSeoAuditSummary, Website

    logger.info("audit_started", website_id=website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)

    try:
        wid = uuid.UUID(website_id)

        # Get domain for context
        with Session(engine) as session:
            website = session.query(Website).filter(Website.id == wid).first()
            domain = website.domain if website else website_id

        # Run full audit
        audit_engine = AuditEngine()
        with Session(engine) as session:
            result = audit_engine.run(
                session=session,
                website_id=wid,
                domain=domain,
            )

        page_results = result["page_results"]
        summary = result["summary"]

        logger.info(
            "audit_computed",
            website_id=website_id,
            pages=len(page_results),
            avg_seo=summary["avg_seo_score"],
        )

        # Idempotent persist — delete then insert
        with Session(engine) as session:
            session.query(PageAuditResult).filter(
                PageAuditResult.website_id == wid
            ).delete(synchronize_session=False)
            session.query(WebsiteSeoAuditSummary).filter(
                WebsiteSeoAuditSummary.website_id == wid
            ).delete(synchronize_session=False)
            session.commit()

            now = datetime.now(timezone.utc)

            for pr in page_results:
                session.add(PageAuditResult(
                    website_id=wid,
                    page_id=uuid.UUID(pr["page_id"]),
                    seo_score=pr["seo_score"],
                    performance_score=pr.get("performance_score"),
                    accessibility_score=pr.get("accessibility_score"),
                    best_practices_score=pr.get("best_practices_score"),
                    failed_checks=pr["failed_checks"],
                    ai_fixes=None,  # stored inline in failed_checks
                    psi_audited=pr.get("psi_audited", False),
                    ai_fixes_status=pr.get("ai_fixes_status", "completed"),
                    audited_at=now,
                ))

            session.add(WebsiteSeoAuditSummary(
                website_id=wid,
                pages_audited=summary["pages_audited"],
                pages_with_issues=summary["pages_with_issues"],
                avg_seo_score=summary["avg_seo_score"],
                critical_issues_count=summary["critical_issues_count"],
                high_issues_count=summary["high_issues_count"],
                top_issues=summary["top_issues"],
                ai_site_summary=summary.get("ai_site_summary"),
                computed_at=now,
            ))

            session.commit()

        logger.info(
            "audit_saved",
            website_id=website_id,
            pages=len(page_results),
        )

        return {
            "status": "completed",
            "website_id": website_id,
            "pages_audited": len(page_results),
            "avg_seo_score": summary["avg_seo_score"],
        }

    except Exception as exc:
        logger.error("audit_failed", website_id=website_id, error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        engine.dispose()
