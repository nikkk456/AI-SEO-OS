"""
White-labelling — an agency's logo, name and accent colour.

See AGENCY_MODE_BUILD_PLAN.md §9. Scope is deliberately small: logo + ONE
accent colour + a display name. Everything else about the product's look stays
ours, because the whole shell resolves its accent through five CSS variables
(`--shell-green` family + `--on-green`) and re-theming is overriding exactly
those — no component edits, no theme fork.

Two things here are security-relevant rather than cosmetic:

1. **The accent lands inside a CSS block** (frontend) and a `<style>` element
   (PDF). It is therefore only ever stored after passing a strict `#RRGGBB`
   check — anything looser is a CSS-injection vector.
2. **The logo is re-encoded, never stored as uploaded.** Pillow decodes it and
   writes a fresh PNG, which strips EXIF/metadata and any payload riding along
   in the file. SVG is refused outright: an SVG served from our origin is a
   document that can run script, and "sanitise the SVG" is a long tail of
   parser differentials we do not need for a logo.

Colours are DERIVED, not chosen. An agency picks one hex; we compute a variant
per theme that stays readable (≥ 4.5:1 against that theme's surface, the WCAG
AA text threshold, because the accent is used for text as well as fills), and
pick whichever foreground reads best on it. So a navy accent cannot produce
navy-on-black text in dark mode, and a pastel cannot vanish on white.

The pure functions here are mirrored for live preview in
Frontend/src/lib/branding.ts. Backend is the source of truth.
"""

from __future__ import annotations

import hashlib
import io
import re
from dataclasses import dataclass

from core.database.models import Organization
from modules.billing.entitlements import has_feature_for_tier, org_tier

# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

_HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")

MAX_BRAND_NAME = 128
MAX_LOGO_UPLOAD_BYTES = 512 * 1024      # what we accept from the browser
MAX_LOGO_STORED_BYTES = 1024 * 1024     # what we are willing to keep after re-encode
MAX_LOGO_EDGE = 1000                    # longest side after downscale, px
#: Refuse before decoding anything larger — a 50k × 50k PNG is a few KB on the
#: wire and gigabytes in memory (a decompression bomb).
MAX_LOGO_SOURCE_PIXELS = 16_000_000
_ALLOWED_LOGO_FORMATS = {"PNG", "WEBP", "JPEG"}

#: Theme surfaces the accent must stay readable against. Mirrors the
#: `--shell-bg` values in Frontend/src/components/shell/theme.ts.
_DARK_SURFACE = (0x0A, 0x0A, 0x0A)
_LIGHT_SURFACE = (0xFF, 0xFF, 0xFF)
_MIN_TEXT_CONTRAST = 4.5

_ON_DARK_INK = "#03130b"     # the existing --on-green for a bright accent
_ON_LIGHT_INK = "#ffffff"


class BrandingError(ValueError):
    """A branding input was refused. `code` is stable for the UI."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message

    def as_detail(self) -> dict:
        return {"error": self.code, "message": self.message}


def normalize_accent(value: str | None) -> str | None:
    """`#RRGGBB` (lower-cased) or None to clear. Anything else is refused."""
    if value is None or value == "":
        return None
    value = value.strip()
    if not _HEX_RE.match(value):
        raise BrandingError(
            "invalid_accent", "Accent colour must be a hex value like #1a73e8."
        )
    return value.lower()


def normalize_brand_name(value: str | None) -> str | None:
    if value is None:
        return None
    value = " ".join(value.split())  # collapse whitespace, strip newlines
    if not value:
        return None
    if len(value) > MAX_BRAND_NAME:
        raise BrandingError(
            "invalid_name", f"Brand name must be at most {MAX_BRAND_NAME} characters."
        )
    return value


# ---------------------------------------------------------------------------
# Colour maths (WCAG 2.x relative luminance / contrast ratio)
# ---------------------------------------------------------------------------

RGB = tuple[int, int, int]


def _parse(hex_value: str) -> RGB:
    h = hex_value.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _hex(rgb: RGB) -> str:
    return "#{:02x}{:02x}{:02x}".format(*rgb)


def _luminance(rgb: RGB) -> float:
    def channel(c: int) -> float:
        s = c / 255
        return s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4

    r, g, b = (channel(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: RGB, b: RGB) -> float:
    la, lb = _luminance(a), _luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def _mix(rgb: RGB, toward: RGB, t: float) -> RGB:
    return tuple(round(c + (d - c) * t) for c, d in zip(rgb, toward))  # type: ignore[return-value]


def readable_on(accent: RGB, surface: RGB, minimum: float = _MIN_TEXT_CONTRAST) -> RGB:
    """The accent, nudged toward white or black until it reads on `surface`.

    Moves the smallest step that satisfies the contrast floor, so a colour that
    already passes is returned untouched and the agency's hue is preserved.
    """
    if contrast(accent, surface) >= minimum:
        return accent
    target = (255, 255, 255) if _luminance(surface) < 0.5 else (0, 0, 0)
    for step in range(1, 21):
        candidate = _mix(accent, target, step * 0.05)
        if contrast(candidate, surface) >= minimum:
            return candidate
    return target


def on_accent(accent: RGB) -> str:
    """Foreground for text/icons placed ON an accent fill — whichever reads best."""
    dark, light = _parse(_ON_DARK_INK), _parse(_ON_LIGHT_INK)
    return _ON_DARK_INK if contrast(accent, dark) >= contrast(accent, light) else _ON_LIGHT_INK


def _vars(rgb: RGB, faded_alpha: float) -> dict[str, str]:
    r, g, b = rgb
    return {
        "--shell-green": _hex(rgb),
        "--shell-green-soft": f"rgba({r},{g},{b},0.08)",
        "--shell-green-softer": f"rgba({r},{g},{b},0.15)",
        "--shell-green-faded": f"rgba({r},{g},{b},{faded_alpha})",
        "--on-green": on_accent(rgb),
    }


def derive_palette(accent_hex: str) -> dict[str, dict[str, str]]:
    """The five accent variables for each theme, from one agency hex.

    The faded alphas match the stock theme (0.70 dark, 0.85 light).
    """
    base = _parse(accent_hex)
    return {
        "dark": _vars(readable_on(base, _DARK_SURFACE), 0.70),
        "light": _vars(readable_on(base, _LIGHT_SURFACE), 0.85),
    }


def pdf_palette(accent_hex: str) -> dict[str, str]:
    """Colours for the (white-paged, dark-covered) PDF report."""
    base = _parse(accent_hex)
    ink = readable_on(base, _LIGHT_SURFACE)             # text on white pages
    cover = _mix(base, (0, 0, 0), 0.82)                 # deep cover background
    cover_hi = readable_on(base, cover, 4.5)            # accent text on the cover
    r, g, b = base
    return {
        "accent": _hex(base),
        "accent_ink": _hex(ink),
        "accent_soft": _hex(_mix(base, (255, 255, 255), 0.90)),
        "accent_border": _hex(_mix(base, (255, 255, 255), 0.70)),
        "cover_bg": _hex(cover),
        "cover_bg_2": _hex(_mix(base, (0, 0, 0), 0.90)),
        "cover_hi": _hex(cover_hi),
        "cover_glow": f"rgba({r},{g},{b},0.22)",
    }


# ---------------------------------------------------------------------------
# Logo
# ---------------------------------------------------------------------------

def process_logo(raw: bytes) -> bytes:
    """Validate an uploaded logo and return a freshly encoded PNG.

    Raises BrandingError with a message fit to show the user.
    """
    from PIL import Image, UnidentifiedImageError

    if not raw:
        raise BrandingError("logo_empty", "The logo file is empty.")
    if len(raw) > MAX_LOGO_UPLOAD_BYTES:
        raise BrandingError("logo_too_large", "Logo must be 512 KB or smaller.")

    head = raw[:512].lstrip().lower()
    if head.startswith(b"<?xml") or head.startswith(b"<svg") or b"<svg" in head:
        raise BrandingError(
            "logo_svg_unsupported",
            "SVG logos aren't supported — please upload a PNG or WebP.",
        )

    try:
        img = Image.open(io.BytesIO(raw))   # reads the header only
    except (UnidentifiedImageError, OSError):
        raise BrandingError("logo_unreadable", "That file isn't a readable image.")

    if img.format not in _ALLOWED_LOGO_FORMATS:
        raise BrandingError("logo_format", "Logo must be a PNG, WebP or JPEG image.")
    if img.width * img.height > MAX_LOGO_SOURCE_PIXELS:
        raise BrandingError("logo_dimensions", "That image's dimensions are too large.")

    try:
        img.seek(0)          # first frame of an animated WebP/PNG
        img.load()
    except (OSError, ValueError, Image.DecompressionBombError):
        raise BrandingError("logo_unreadable", "That file isn't a readable image.")

    img = img.convert("RGBA")
    img.thumbnail((MAX_LOGO_EDGE, MAX_LOGO_EDGE))

    out = io.BytesIO()
    # A new PNG carries none of the source's EXIF/XMP/ICC chunks.
    img.save(out, format="PNG", optimize=True)
    png = out.getvalue()
    if len(png) > MAX_LOGO_STORED_BYTES:
        raise BrandingError(
            "logo_too_complex",
            "That logo is too detailed to store. Try a simpler or smaller PNG.",
        )
    return png


def logo_path(org_id, png: bytes) -> str:
    """Relative URL the logo is served from. The content hash busts caches."""
    digest = hashlib.sha256(png).hexdigest()[:12]
    return f"/api/v1/branding/{org_id}/logo?v={digest}"


# ---------------------------------------------------------------------------
# What a session sees
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Brand:
    """Resolved branding for one organization.

    `active` is the only thing callers should branch on: branding shows when
    the agency switched it on AND its plan still includes white-labelling. A
    downgraded agency falls back to our look automatically, without anyone
    having to clear their settings (which they keep, for when they return).
    """

    active: bool
    enabled: bool
    name: str | None
    accent_hex: str | None
    logo_url: str | None

    @property
    def display_name(self) -> str | None:
        return self.name if self.active else None

    def payload(self) -> dict:
        return {
            "active": self.active,
            "enabled": self.enabled,
            "name": self.name,
            "accent_hex": self.accent_hex,
            "logo_url": self.logo_url,
        }


def resolve(org: Organization | None) -> Brand:
    if org is None:
        return Brand(False, False, None, None, None)
    # org_tier folds in subscription status, so a lapsed agency loses the
    # white-label along with every other paid feature.
    allowed = has_feature_for_tier(org_tier(org), "white_label")
    name = org.brand_name or org.name
    return Brand(
        active=bool(org.brand_enabled and allowed),
        enabled=bool(org.brand_enabled),
        name=name,
        accent_hex=org.brand_accent_hex,
        logo_url=org.brand_logo_url,
    )
