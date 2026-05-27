"""
AI fix generator — produces surgical HTML fixes for SEO issues.

One batched gpt-5.4-mini call per website covers ALL pages and ALL issues.
Input: minimal HTML snippets (not full pages) + page context.
Output: exact replacement HTML per issue.
"""

from __future__ import annotations

import json
import uuid

from infrastructure.llm.openai_client import OpenAIClient
from core.logging import get_logger

logger = get_logger(__name__)

MAX_ISSUES_PER_CALL = 60  # stay well within context window


FIX_SYSTEM = """\
You are a senior technical SEO engineer generating exact HTML fixes for website issues.

For each issue you receive:
- The exact failing HTML snippet from the page
- The page title and a content snippet for context
- The specific problem and what needs to be fixed

Your job: provide the EXACT replacement HTML that fixes each issue — copy-paste ready for a developer.

RULES:
- fix_html must be a complete, valid HTML element ready to insert or replace
- Keep fixes minimal — change only what is broken
- For missing meta descriptions: write 120–155 chars, naturally including the page's primary keyword
- For missing titles: write 30–60 chars, clear and keyword-rich
- For missing H1: write a clear heading matching the page topic
- For missing alt text: describe what the image likely shows based on src URL and page context
- For missing canonical: use the page URL as the canonical href
- For missing viewport: use the standard responsive viewport tag
- For Open Graph: write og:title (same as title), og:description (same as meta desc)
- NEVER use placeholder text like [INSERT HERE] or [KEYWORD]
- NEVER invent facts not present in the page context
- Return ONLY valid JSON — no markdown, no commentary
"""


def _build_user_message(domain: str, issues: list[dict]) -> str:
    return json.dumps({
        "domain": domain,
        "issues": issues,
        "instructions": (
            "For each issue, return a fix in the fixes array. "
            "Match each fix to the issue via issue_id. "
            "fix_html must be the complete corrected HTML element — ready to copy and paste."
        ),
        "response_schema": {
            "fixes": [
                {
                    "issue_id": "string",
                    "fix_html": "string — complete HTML element to insert/replace",
                    "explanation": "string — what was wrong and what you changed",
                    "impact": "string — expected SEO benefit",
                }
            ]
        },
    }, ensure_ascii=False)


class FixGenerator:
    def __init__(self) -> None:
        self.llm = OpenAIClient()

    def generate(
        self,
        domain: str,
        issues: list[dict],
    ) -> dict[str, dict]:
        """
        One LLM call for all issues across all pages.

        issues: list of {
            issue_id: str (unique per issue),
            page_id: str,
            page_url: str,
            page_title: str | None,
            content_snippet: str,
            check_id: str,
            check_title: str,
            severity: str,
            current_html: str,
            fix_instruction: str,
        }

        Returns: {issue_id: {fix_html, explanation, impact}}
        """
        if not issues:
            return {}

        # Cap to avoid token overrun
        batched = issues[:MAX_ISSUES_PER_CALL]
        if len(issues) > MAX_ISSUES_PER_CALL:
            logger.info(
                "audit_issues_capped",
                total=len(issues),
                used=MAX_ISSUES_PER_CALL,
                domain=domain,
            )

        try:
            raw = self.llm.chat(
                prompt=_build_user_message(domain, batched),
                system=FIX_SYSTEM,
                temperature=0.1,
                json_mode=True,
                model="gpt-4o-mini",
            )
            result = json.loads(raw)
        except Exception as exc:
            logger.error("audit_fix_generation_failed", domain=domain, error=str(exc))
            return {}

        fixes_by_issue: dict[str, dict] = {}
        for fix in result.get("fixes", []):
            iid = fix.get("issue_id")
            if iid:
                fixes_by_issue[iid] = {
                    "fix_html": fix.get("fix_html", ""),
                    "explanation": fix.get("explanation", ""),
                    "impact": fix.get("impact", ""),
                }

        logger.info(
            "audit_fixes_generated",
            domain=domain,
            issues_sent=len(batched),
            fixes_received=len(fixes_by_issue),
        )
        return fixes_by_issue
