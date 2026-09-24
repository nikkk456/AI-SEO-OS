"""
HTML/text builders for the two transactional emails OPSYRA sends:

  * otp_email     — the 6-digit signup verification code
  * welcome_email — the celebratory "your analysis is ready" email

Each returns ``(subject, html, text)``. Inline styles only (email clients strip
<style>); brand green #00d97e on a light card. The logo renders from
``settings.email_logo_url`` (a public HTTPS image); when unset we fall back to
the text wordmark so the email always has a brand lockup.
"""

from __future__ import annotations

from dataclasses import dataclass
from html import escape as _esc

from core.config import settings

_BRAND = "#00d97e"
_BRAND_DEEP = "#0c3622"
_INK = "#0b1220"
_MUTED = "#5b6472"


@dataclass(frozen=True)
class EmailBrand:
    """An agency's white-label, for emails sent on its behalf (Phase 6).

    Build it with `EmailBrand.from_brand(...)` so the accent is the validated,
    contrast-checked one — never a raw user string.
    """

    name: str
    logo_url: str | None      # ABSOLUTE url; mail clients have no base origin
    accent: str               # #rrggbb, readable on white
    on_accent: str            # text colour to put on an accent fill

    @classmethod
    def from_brand(cls, brand) -> "EmailBrand | None":
        """From a resolved `modules.agency.branding.Brand`; None if inactive."""
        from modules.agency import branding

        if not brand.active:
            return None
        accent, on = _BRAND, _BRAND_DEEP
        if brand.accent_hex:
            light = branding.derive_palette(brand.accent_hex)["light"]
            accent, on = light["--shell-green"], light["--on-green"]
        logo = f"{settings.public_origin}{brand.logo_url}" if brand.logo_url else None
        return cls(name=brand.name or "", logo_url=logo, accent=accent, on_accent=on)


def _logo_lockup(brand: EmailBrand | None = None) -> str:
    """Logo image + wordmark (image degrades to alt text if blocked)."""
    if brand is not None:
        img = (
            f'<img src="{_esc(brand.logo_url)}" height="34" alt="{_esc(brand.name)}" '
            f'style="display:inline-block;vertical-align:middle;border:0;margin-right:9px;max-width:160px;" />'
            if brand.logo_url else ""
        )
        return (
            f'{img}'
            f'<span style="font-size:17px;font-weight:800;color:{_INK};vertical-align:middle;">'
            f'{_esc(brand.name)}</span>'
        )
    img = ""
    if settings.email_logo_url:
        img = (
            f'<img src="{settings.email_logo_url}" width="34" height="34" alt="OPSYRA" '
            f'style="display:inline-block;vertical-align:middle;border:0;margin-right:9px;" />'
        )
    return (
        f'{img}'
        f'<span style="font-size:19px;font-weight:800;letter-spacing:-.4px;color:{_INK};'
        f'vertical-align:middle;">OPSYRA</span>'
    )


def _shell(inner: str, brand: EmailBrand | None = None) -> str:
    """Wrap body markup in the shared branded card.

    With an agency `brand` the card carries THEIR logo and name and no OPSYRA
    marks at all — a white-labelled client must never see ours.
    """
    footer = (
        f"Sent on behalf of {_esc(brand.name)}."
        if brand is not None
        else "Sent by OPSYRA · Optimization Platform for Search Yield, Ranking &amp; Answers."
    )
    return f"""\
<div style="margin:0;padding:32px 16px;background:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:496px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6e9ee;box-shadow:0 10px 40px rgba(11,18,32,.06);">
    <tr><td style="padding:24px 32px 20px;border-bottom:1px solid #eef1f4;">{_logo_lockup(brand)}</td></tr>
    <tr><td style="padding:0;">{inner}</td></tr>
    <tr><td style="padding:18px 32px;background:#fafbfc;border-top:1px solid #eef1f4;font-size:11px;color:#9aa3af;line-height:1.6;">
      {footer}<br/>
      If you didn't request this, you can safely ignore this email.
    </td></tr>
  </table>
</div>"""


def otp_email(code: str, company: str | None = None) -> tuple[str, str, str]:
    """Signup verification code email."""
    hi = f"Hi {company}," if company else "Hi there,"
    subject = f"{code} is your OPSYRA verification code"
    inner = f"""\
<div style="padding:30px 32px 34px;">
  <p style="margin:0 0 6px;font-size:15px;color:{_INK};font-weight:600;">{hi}</p>
  <p style="margin:0 0 22px;font-size:14px;color:{_MUTED};line-height:1.65;">
    Use the code below to verify your work email and finish creating your OPSYRA account.
  </p>
  <div style="margin:0 0 22px;padding:18px;text-align:center;background:#f0fdf6;border:1px solid #bbf7d0;border-radius:12px;">
    <span style="font-size:32px;font-weight:800;letter-spacing:10px;color:{_INK};font-family:'SFMono-Regular',Consolas,monospace;">{code}</span>
  </div>
  <p style="margin:0;font-size:12.5px;color:{_MUTED};line-height:1.6;">
    This code expires in a few minutes. Don't share it with anyone — OPSYRA staff will never ask for it.
  </p>
</div>"""
    text = (
        f"{hi}\n\nYour OPSYRA verification code is: {code}\n\n"
        "It expires shortly. Don't share it with anyone.\n\n— OPSYRA"
    )
    return subject, _shell(inner), text


def welcome_email(
    company: str | None,
    domain: str,
    dashboard_url: str,
) -> tuple[str, str, str]:
    """Post-analysis notification email — clean, transactional, single CTA.

    Deliberately plain (no emoji, no decorative imagery beyond the logo, one
    call-to-action) so it reads as a transactional notification and lands in the
    Primary inbox rather than the Promotions tab.
    """
    name = company or "there"
    subject = f"Your OPSYRA analysis for {domain} is ready"

    # "What's ready" list — a left brand-accent bar per item (CSS only, no icons
    # or emoji), bold title + supporting line. Reads professional, renders
    # everywhere.
    def _item(title: str, desc: str) -> str:
        return f"""\
<tr><td style="padding:0 0 16px;">
  <div style="border-left:3px solid {_BRAND};padding-left:14px;">
    <div style="font-size:14px;font-weight:700;color:{_INK};margin-bottom:3px;">{title}</div>
    <div style="font-size:12.5px;color:{_MUTED};line-height:1.55;">{desc}</div>
  </div>
</td></tr>"""

    items = "".join([
        _item("AI-citability scores", "How citable each page is to ChatGPT, Perplexity and Google AI Overviews, with the specific signals holding each page back."),
        _item("Topical authority map", "The topics where your site has authority, and the areas where competitors are being cited instead of you."),
        _item("Validated content gaps", "High-intent topics you are missing, checked against real search demand."),
        _item("Publishing roadmap", "A week-by-week content plan with answer-engine-ready briefs."),
    ])

    inner = f"""\
<div style="padding:32px 32px 34px;">
  <p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:1.4px;color:{_BRAND_DEEP};text-transform:uppercase;">Analysis complete</p>
  <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:700;letter-spacing:-.3px;color:{_INK};">
    Your analysis for {domain} is ready
  </h1>

  <p style="margin:0 0 22px;font-size:14px;color:{_MUTED};line-height:1.7;">
    Hi {name}, we have finished crawling and analysing <strong style="color:{_INK};">{domain}</strong>.
    Your AI-readiness scores, citability breakdown, content gaps and publishing roadmap are now
    available on your dashboard.
  </p>

  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 26px;">
    {items}
  </table>

  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">
    <tr><td style="border-radius:10px;background:{_BRAND_DEEP};">
      <a href="{dashboard_url}" style="display:inline-block;padding:13px 30px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">
        View your dashboard
      </a>
    </td></tr>
  </table>

  <p style="margin:24px 0 0;font-size:13px;color:{_MUTED};line-height:1.7;">
    If you have any questions or would like help interpreting your report, simply reply to this
    email and a member of our team will get back to you.
  </p>
  <p style="margin:18px 0 0;font-size:13px;color:{_INK};line-height:1.6;">
    — The OPSYRA Team
  </p>
</div>"""

    text = (
        f"Hi {name},\n\n"
        f"We have finished crawling and analysing {domain}. Your AI-readiness scores, "
        f"citability breakdown, content gaps and publishing roadmap are now available on "
        f"your dashboard.\n\n"
        f"What's ready:\n"
        f"  - AI-citability scores (ChatGPT, Perplexity, Google AI Overviews)\n"
        f"  - Topical authority map\n"
        f"  - Validated content gaps\n"
        f"  - Publishing roadmap\n\n"
        f"View your dashboard: {dashboard_url}\n\n"
        f"If you have any questions or would like help interpreting your report, simply reply "
        f"to this email.\n\n"
        f"— The OPSYRA Team"
    )
    return subject, _shell(inner), text


# ---------------------------------------------------------------------------
# Re-analysis (re-crawl) completion email — manual + scheduled variants
# ---------------------------------------------------------------------------

def _recrawl_email(
    run_type: str,
    company: str | None,
    domain: str,
    dashboard_url: str,
) -> tuple[str, str, str]:
    """Completion email for a *re*-analysis (run_type 'manual' or 'auto').

    Distinct copy from the first-run welcome so a returning user immediately
    understands this is a refresh, not the initial report.
    """
    name = company or "there"
    if run_type == "auto":
        eyebrow = "Scheduled re-analysis complete"
        subject = f"Your scheduled OPSYRA re-analysis for {domain} is ready"
        heading = f"We've refreshed your analysis for {domain}"
        intro = (
            f"Hi {name}, OPSYRA re-analyses your site automatically to keep your scores "
            f"current. We've just finished a fresh crawl of <strong style=\"color:{_INK};\">{domain}</strong> "
            f"— your AI-readiness scores, content gaps and roadmap now reflect the latest version of your site."
        )
        intro_text = (
            f"Hi {name}, OPSYRA re-analyses your site automatically to keep your scores current. "
            f"We've just finished a fresh crawl of {domain} — your dashboard now reflects the latest "
            f"version of your site."
        )
    else:  # "manual"
        eyebrow = "Re-analysis complete"
        subject = f"Your refreshed OPSYRA analysis for {domain} is ready"
        heading = f"Your requested re-analysis of {domain} is ready"
        intro = (
            f"Hi {name}, the re-analysis you requested for "
            f"<strong style=\"color:{_INK};\">{domain}</strong> is done. We've re-crawled the site and "
            f"updated your AI-readiness scores, citability breakdown, content gaps and roadmap with the latest data."
        )
        intro_text = (
            f"Hi {name}, the re-analysis you requested for {domain} is done. We've re-crawled the site "
            f"and updated your AI-readiness scores, content gaps and roadmap with the latest data."
        )

    inner = f"""\
<div style="padding:32px 32px 34px;">
  <p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:1.4px;color:{_BRAND_DEEP};text-transform:uppercase;">{eyebrow}</p>
  <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:700;letter-spacing:-.3px;color:{_INK};">
    {heading}
  </h1>

  <p style="margin:0 0 24px;font-size:14px;color:{_MUTED};line-height:1.7;">
    {intro}
  </p>

  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">
    <tr><td style="border-radius:10px;background:{_BRAND_DEEP};">
      <a href="{dashboard_url}" style="display:inline-block;padding:13px 30px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">
        View the updated dashboard
      </a>
    </td></tr>
  </table>

  <p style="margin:24px 0 0;font-size:13px;color:{_MUTED};line-height:1.7;">
    Questions about what changed? Just reply to this email and our team will help.
  </p>
  <p style="margin:18px 0 0;font-size:13px;color:{_INK};line-height:1.6;">
    — The OPSYRA Team
  </p>
</div>"""

    text = (
        f"{intro_text}\n\n"
        f"View the updated dashboard: {dashboard_url}\n\n"
        f"Questions about what changed? Just reply to this email.\n\n"
        f"— The OPSYRA Team"
    )
    return subject, _shell(inner), text


def completion_email(
    run_type: str,
    company: str | None,
    domain: str,
    dashboard_url: str,
) -> tuple[str, str, str]:
    """Pipeline-completion email, chosen by how the run was triggered.

    run_type:  "initial" -> first-run welcome, "manual" -> requested re-crawl,
    "auto" -> scheduled background re-crawl. Returns ``(subject, html, text)``.
    """
    if run_type in ("manual", "auto"):
        return _recrawl_email(run_type, company, domain, dashboard_url)
    return welcome_email(company, domain, dashboard_url)


# ---------------------------------------------------------------------------
# Contact form — visitor acknowledgement + internal team notification
# ---------------------------------------------------------------------------

def contact_ack_email(name: str, topic: str) -> tuple[str, str, str]:
    """Thank-you sent to a visitor who submitted the contact form.

    Reassuring, single message, no CTA — confirms we received their note and
    will reply within one business day.
    """
    first = (name or "there").strip().split(" ")[0]
    subject = "Thanks for reaching out — we've got your message"
    inner = f"""\
<div style="padding:32px 32px 34px;">
  <p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:1.4px;color:{_BRAND_DEEP};text-transform:uppercase;">Message received</p>
  <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:700;letter-spacing:-.3px;color:{_INK};">
    Thanks, {first} — we'll be in touch shortly
  </h1>
  <p style="margin:0 0 18px;font-size:14px;color:{_MUTED};line-height:1.7;">
    We've received your message about <strong style="color:{_INK};">{topic}</strong> and a
    member of the OPSYRA team will get back to you, usually within
    <strong style="color:{_INK};">one business day</strong>.
  </p>
  <p style="margin:0 0 18px;font-size:14px;color:{_MUTED};line-height:1.7;">
    There's nothing more you need to do right now. If your enquiry is urgent, you can
    simply reply to this email and it will reach us directly.
  </p>
  <p style="margin:18px 0 0;font-size:13px;color:{_INK};line-height:1.6;">
    — The OPSYRA Team
  </p>
</div>"""
    text = (
        f"Thanks, {first} — we've got your message.\n\n"
        f"We've received your enquiry about {topic} and a member of the OPSYRA team "
        f"will get back to you, usually within one business day.\n\n"
        f"If it's urgent, just reply to this email and it will reach us directly.\n\n"
        f"— The OPSYRA Team"
    )
    return subject, _shell(inner), text


def contact_team_email(
    name: str,
    email: str,
    company: str | None,
    topic: str,
    message: str,
    *,
    submitted_at: str,
    client_ip: str | None = None,
) -> tuple[str, str, str]:
    """Internal notification to support@ with the visitor's submitted details."""
    import html as _html

    name_e = _html.escape(name)
    email_e = _html.escape(email)
    company_e = _html.escape(company) if company else "—"
    topic_e = _html.escape(topic)
    # Preserve the visitor's line breaks; escape everything else.
    message_e = _html.escape(message).replace("\n", "<br/>")
    ip_e = _html.escape(client_ip) if client_ip else "—"

    subject = f"[Contact · {topic}] {name} <{email}>"

    def _row(label: str, value: str) -> str:
        return f"""\
<tr>
  <td style="padding:10px 0;width:120px;vertical-align:top;font-size:12px;font-weight:700;color:{_MUTED};text-transform:uppercase;letter-spacing:.5px;">{label}</td>
  <td style="padding:10px 0;vertical-align:top;font-size:14px;color:{_INK};line-height:1.6;">{value}</td>
</tr>"""

    rows = "".join([
        _row("Name", name_e),
        _row("Email", f'<a href="mailto:{email_e}" style="color:{_BRAND_DEEP};text-decoration:none;">{email_e}</a>'),
        _row("Company", company_e),
        _row("Topic", topic_e),
    ])

    inner = f"""\
<div style="padding:30px 32px 32px;">
  <p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:1.4px;color:{_BRAND_DEEP};text-transform:uppercase;">New contact enquiry</p>
  <h1 style="margin:0 0 18px;font-size:20px;line-height:1.3;font-weight:700;letter-spacing:-.3px;color:{_INK};">
    {name_e} sent a message
  </h1>

  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 20px;border-collapse:collapse;">
    {rows}
  </table>

  <div style="font-size:12px;font-weight:700;color:{_MUTED};text-transform:uppercase;letter-spacing:.5px;margin:0 0 8px;">Message</div>
  <div style="padding:16px 18px;background:#f6f8fa;border:1px solid #e6e9ee;border-radius:12px;font-size:14px;color:{_INK};line-height:1.7;">
    {message_e}
  </div>

  <p style="margin:20px 0 0;font-size:12px;color:#9aa3af;line-height:1.6;">
    Submitted {submitted_at} · IP {ip_e}<br/>
    Reply directly to this email to respond to {name_e}.
  </p>
</div>"""

    text = (
        f"New contact enquiry\n"
        f"-------------------\n"
        f"Name:    {name}\n"
        f"Email:   {email}\n"
        f"Company: {company or '—'}\n"
        f"Topic:   {topic}\n\n"
        f"Message:\n{message}\n\n"
        f"Submitted {submitted_at} · IP {client_ip or '—'}\n"
        f"Reply directly to this email to respond."
    )
    return subject, _shell(inner), text


def completion_push(run_type: str, domain: str, dashboard_url: str) -> dict:
    """Web Push payload (consumed by the service worker) for a completed run."""
    if run_type == "manual":
        title = "Re-analysis complete"
        body = f"Your requested refresh of {domain} is ready — tap to see what changed."
    elif run_type == "auto":
        title = "Fresh analysis ready"
        body = f"We re-analysed {domain} for you — tap to view the latest."
    else:  # "initial"
        title = "Your analysis is ready"
        body = f"We've finished analysing {domain}. Tap to open your dashboard."
    return {
        "title": f"OPSYRA · {title}",
        "body": body,
        "url": dashboard_url,
        # Same tag across a run so a re-delivered push replaces rather than stacks.
        "tag": "opsyra-analysis-complete",
    }


def team_invite_email(
    org_name: str,
    role: str,
    accept_url: str,
    inviter_email: str | None = None,
    is_client_viewer: bool = False,
    brand: EmailBrand | None = None,
) -> tuple[str, str, str]:
    """Invitation to join an agency's OPSYRA team (or its client portal).

    A client viewer gets deliberately different wording: they are the agency's
    CUSTOMER, not a colleague, and the email should read as "your agency has
    set up your reporting access" rather than "join a team".

    With an active agency `brand` the email is fully white-labelled: their
    logo, name and accent, and no mention of OPSYRA anywhere.
    """
    # The org name is agency-chosen text going into HTML — escape it.
    display = brand.name if brand else org_name
    org = _esc(display)
    product = "" if brand else " on OPSYRA"
    if is_client_viewer:
        subject = f"{display} has shared your SEO dashboard with you"
        headline = f"{org} has set up your dashboard"
        blurb = (
            f"{org} has given you read-only access to reports on how AI search "
            "engines see your website."
            if brand else
            f"{org} uses OPSYRA to track how AI search engines see your "
            "website. They've given you read-only access to your own reports."
        )
        cta = "View my dashboard"
    else:
        subject = f"You've been invited to join {display}{product}"
        headline = f"Join {org}{product}"
        role_label = {"owner": "an owner", "admin": "an admin",
                      "strategist": "a strategist"}.get(role, f"a {_esc(role)}")
        blurb = (
            f"You've been invited to join <strong>{org}</strong> as "
            f"{role_label}. You'll be able to work across every client site in "
            "their account."
        )
        cta = "Accept invitation"

    from_line = (
        f'<p style="margin:0 0 18px;font-size:12.5px;color:{_MUTED};">'
        f"Invited by {_esc(inviter_email)}.</p>"
        if inviter_email else ""
    )
    button_bg = brand.accent if brand else _BRAND
    button_fg = brand.on_accent if brand else _BRAND_DEEP

    inner = f"""\
<div style="padding:30px 32px 34px;">
  <p style="margin:0 0 8px;font-size:17px;color:{_INK};font-weight:700;">{headline}</p>
  <p style="margin:0 0 20px;font-size:14px;color:{_MUTED};line-height:1.65;">{blurb}</p>
  {from_line}
  <a href="{_esc(accept_url)}"
     style="display:inline-block;padding:13px 26px;background:{button_bg};color:{button_fg};
            font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;">
    {cta}
  </a>
  <p style="margin:22px 0 0;font-size:12px;color:{_MUTED};line-height:1.6;">
    This link expires in 7 days. If you weren't expecting it, you can ignore this email —
    nothing happens until you open the link.
  </p>
</div>"""

    # The plain-text part is built from the raw name, not the HTML-escaped one.
    text_head = headline.replace(org, display)
    text_blurb = blurb.replace(org, display).replace("<strong>", "").replace("</strong>", "")
    text = (
        f"{text_head}\n\n"
        f"{text_blurb}\n\n"
        f"{cta}: {accept_url}\n\n"
        f"This link expires in 7 days.\n\n— {display if brand else 'OPSYRA'}"
    )
    return subject, _shell(inner, brand), text
