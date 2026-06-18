"""Server-side report generation (HTML → PDF via WeasyPrint)."""

from modules.reporting.pdf_report import build_report_context, render_report_pdf

__all__ = ["build_report_context", "render_report_pdf"]
