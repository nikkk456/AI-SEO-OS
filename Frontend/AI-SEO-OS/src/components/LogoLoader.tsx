/**
 * LogoLoader — the app's standard loading indicator.
 *
 * Replaces the old plain circular border-spinners. It renders the animated
 * OPSYRA mark (see {@link LogoMark}) in its continuously-looping "draw" mode,
 * themed to the active brand green, with an optional caption underneath.
 *
 * Use this anywhere a loading/working state needs a visual: full-page splash,
 * panel placeholders, or inline next to a status message (`inline`).
 */
import { LogoMark } from './LogoMark';
import { useBrand } from './BrandThemeProvider';

interface LogoLoaderProps {
  /** Glyph size in px. */
  size?: number;
  /** Optional caption rendered beneath (block) or beside (inline) the mark. */
  label?: React.ReactNode;
  /** Lay the mark and label out horizontally instead of stacked. */
  inline?: boolean;
  /** Brand-green by default; override for special surfaces. */
  color?: string;
  style?: React.CSSProperties;
}

export function LogoLoader({ size = 56, label, inline = false, color, style }: LogoLoaderProps) {
  const { brand } = useBrand();
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: inline ? 'row' : 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: inline ? 12 : 14,
        ...style,
      }}
    >
      {brand ? (
        // White-labelled: a plain ring in the agency's accent, not our glyph.
        <span style={{
          width: size * 0.7, height: size * 0.7, borderRadius: '50%',
          border: `${Math.max(2, Math.round(size / 16))}px solid var(--shell-green-softer)`,
          borderTopColor: color ?? 'var(--shell-green)',
          animation: 'opsyra-spin 0.9s linear infinite',
          display: 'inline-block', flexShrink: 0,
        }} />
      ) : (
        <LogoMark size={size} mode="loop" color={color} />
      )}
      {label != null && (
        <div style={{ fontSize: 14, color: 'var(--shell-text-secondary, rgba(255,255,255,0.55))' }}>
          {label}
        </div>
      )}
    </div>
  );
}
