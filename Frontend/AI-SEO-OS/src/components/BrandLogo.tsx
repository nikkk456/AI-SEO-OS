/**
 * BrandLogo — the OPSYRA mark (public/Logo.png).
 *
 * The source artwork is a dark-green line mark on a transparent background, so
 * it reads perfectly on light surfaces. On the dark theme it would disappear,
 * so the `.brand-logo` class (defined in the shared shell stylesheet) flips it
 * to a light, on-brand green via a theme-scoped CSS filter. Because the theme
 * is driven by `data-theme` on <html> and the stylesheet is mounted globally
 * (<ThemeStyles /> in App), this works on every page automatically.
 */
interface BrandLogoProps {
  size?: number;
  style?: React.CSSProperties;
}

export function BrandLogo({ size = 30, style }: BrandLogoProps) {
  return (
    <img
      src="/Logo.png"
      alt="OPSYRA"
      width={size}
      height={size}
      className="brand-logo"
      style={{ objectFit: 'contain', display: 'block', flexShrink: 0, ...style }}
    />
  );
}
