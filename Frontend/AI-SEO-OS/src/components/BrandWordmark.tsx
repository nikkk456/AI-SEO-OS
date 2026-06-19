/**
 * BrandWordmark — the "OPSYRA" logotype.
 *
 * Geometric Poppins letters in a single brand colour. The colour is theme-driven
 * via the --brand-wordmark-main CSS variable (defined in the shell stylesheet),
 * so the deep-green letters flip to a light tone on the dark theme.
 *
 * `size` sets the font-size (px).
 */
interface BrandWordmarkProps {
  size?: number;
  style?: React.CSSProperties;
}

export function BrandWordmark({ size = 16, style }: BrandWordmarkProps) {
  return (
    <span
      className="brand-wordmark"
      style={{ fontSize: size, lineHeight: 1, color: 'var(--brand-wordmark-main)', ...style }}
    >
      OPSYRA
    </span>
  );
}
