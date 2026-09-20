"""
Report export routes.

GET /{website_id}/export/pdf — compile every dashboard section the caller can
access into a single, print-grade PDF. Gated on the `exports` feature (the
₹1999 Audit-Unlock tier and above); admin tokens bypass the gate. The heavy
HTML→PDF render runs in a worker thread so it never blocks the event loop.
"""

import re
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.access import WebsiteScope, resolve_website
from core.database import get_db
from core.logging import get_logger
from modules.reporting import build_report_context, render_report_pdf

logger = get_logger(__name__)

router = APIRouter()


def _slug(value: str | None, fallback: str) -> str:
    return re.sub(r"[^a-zA-Z0-9._-]+", "-", value or fallback).strip("-").lower() or fallback


def _safe_filename(domain: str, brand_name: str | None = None) -> str:
    """A filesystem-safe download filename. A white-labelled report is named
    after the agency, not us — the filename is visible to their client too."""
    prefix = _slug(brand_name, "report") if brand_name else "opsyra"
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return f"{prefix}-report-{_slug(domain, 'report')}-{stamp}.pdf"


@router.get("/{website_id}/export/pdf")
async def export_report_pdf(
    website_id: uuid.UUID,
    scope: WebsiteScope = Depends(resolve_website(feature="exports")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Render the full dashboard report for a website as a PDF download."""
    context = await build_report_context(scope, db)

    try:
        pdf_bytes = await run_in_threadpool(render_report_pdf, context)
    except Exception as exc:  # noqa: BLE001
        logger.error("PDF render failed", website_id=str(website_id), error=str(exc))
        raise HTTPException(status_code=500, detail="Could not generate the PDF report.")

    brand = context.get("brand") or {}
    filename = _safe_filename(context.get("domain", "report"), brand.get("name"))
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
