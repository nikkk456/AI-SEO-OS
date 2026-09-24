/**
 * BrandLogo — the OPSYRA mark.
 *
 * At rest it shows the source artwork (public/Logo.png) — a dark-green line
 * mark on a transparent background that reads perfectly on light surfaces. On
 * the dark theme the `.brand-logo` class (in the shared shell stylesheet)
 * flips it to a light, on-brand green via a theme-scoped CSS filter.
 *
 * On hover the static mark is replaced by the animated glyph ({@link LogoMark}
 * in one-shot "draw" mode), which re-mounts on every hover so the draw-in
 * animation replays each time. The animated mark uses `currentColor` driven by
 * the brand green, so it follows the active theme just like the static logo.
 *
 * The hover is detected on the surrounding brand cluster (the logo's parent
 * element, which in every navbar wraps the logo + the "OPSYRA" wordmark), so
 * hovering the *name* animates the logo too — not just the glyph itself.
 */
import { useEffect, useRef, useState } from 'react';
import { LogoMark } from './LogoMark';
import { useBrand } from './BrandThemeProvider';

interface BrandLogoProps {
  size?: number;
  style?: React.CSSProperties;
  /** Set false to disable the hover-to-animate behaviour. */
  animateOnHover?: boolean;
}

export function BrandLogo({ size = 30, style, animateOnHover = true }: BrandLogoProps) {
  const { brand } = useBrand();
  const wrapRef = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState(false);
  // Bumped on each hover-in so the LogoMark remounts and replays its draw.
  const [playKey, setPlayKey] = useState(0);

  useEffect(() => {
    if (!animateOnHover) return;
    // Listen on the parent cluster so the name (sibling wordmark) triggers it.
    const target = wrapRef.current?.parentElement;
    if (!target) return;
    const enter = () => {
      setHovered(true);
      setPlayKey((k) => k + 1);
    };
    const leave = () => setHovered(false);
    target.addEventListener('mouseenter', enter);
    target.addEventListener('mouseleave', leave);
    return () => {
      target.removeEventListener('mouseenter', enter);
      target.removeEventListener('mouseleave', leave);
    };
  }, [animateOnHover]);

  // White-labelled session: the agency's logo, or nothing — never ours.
  if (brand) {
    return brand.logoUrl ? (
      <img
        src={brand.logoUrl}
        alt={brand.name}
        height={size}
        style={{
          height: size, width: 'auto', maxWidth: size * 5,
          objectFit: 'contain', display: 'block', flexShrink: 0, ...style,
        }}
      />
    ) : null;
  }

  return (
    <span
      ref={wrapRef}
      style={{
        display: 'inline-flex',
        width: size,
        height: size,
        flexShrink: 0,
        ...style,
      }}
    >
      {hovered ? (
        <LogoMark key={playKey} size={size} mode="draw" />
      ) : (
        <img
          src="/Logo.png"
          alt="OPSYRA"
          width={size}
          height={size}
          className="brand-logo"
          style={{ objectFit: 'contain', display: 'block', flexShrink: 0 }}
        />
      )}
    </span>
  );
}
