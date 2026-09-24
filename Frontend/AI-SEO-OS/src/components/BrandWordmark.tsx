/**
 * BrandWordmark — the "OPSYRA" logotype.
 *
 * Geometric Poppins letters in a single brand colour. The colour is theme-driven
 * via the --brand-wordmark-main CSS variable (defined in the shell stylesheet),
 * so the deep-green letters flip to a light tone on the dark theme.
 *
 * `size` sets the font-size (px).
 */
import { useBrand } from './BrandThemeProvider';

interface BrandWordmarkProps {
  size?: number;
  style?: React.CSSProperties;
}

export function BrandWordmark({ size = 16, style }: BrandWordmarkProps) {
  const { brand } = useBrand();
  // White-labelled session: the agency's name in the (re-themed) accent.
  if (brand) {
    return (
      <span style={{
        fontSize: size * 0.9, fontWeight: 800, lineHeight: 1.1,
        color: 'var(--shell-text-strong)',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 170,
        ...style,
      }}>
        {brand.name}
      </span>
    );
  }
  return (
    <span
      className="brand-wordmark"
      style={{ fontSize: size, lineHeight: 1, color: 'var(--brand-wordmark-main)', ...style }}
    >
      OPSYRA
    </span>
  );
}
