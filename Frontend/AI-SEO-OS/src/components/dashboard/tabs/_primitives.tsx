/**
 * Shared primitives used by Overview, Intelligence and Authority tabs.
 *
 *   - Card                 — surface wrapper with consistent padding, border and shadow
 *   - StackedCard          — Card with a fixed-height scrollable body slot
 *   - ScrollArea           — flex-grow + overflow-y auto with hidden scrollbar polish
 *   - SectionHeader        — eyebrow + title + subtitle + optional right slot
 *   - StatNumber           — large animated metric with optional unit
 *   - DeltaPill            — +/- trend pill (green/red)
 *   - useFadeIn(delay)     — staggered entry animation hook
 *   - scoreToGrade(score)  — score → letter grade meta
 */
import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';

// ---------------------------------------------------------------------------
// Card — primary surface wrapper. Themed via CSS vars so it flips with mode.
// ---------------------------------------------------------------------------

interface CardProps {
  children: ReactNode;
  style?: CSSProperties;
  padding?: number | string;
  hoverable?: boolean;
}

export function Card({ children, style, padding = 22, hoverable = false }: CardProps) {
  return (
    <div
      style={{
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 14,
        boxShadow: '0 1px 2px rgba(0,0,0,0.06), 0 0 0 1px rgba(255,255,255,0.02) inset',
        padding,
        transition: hoverable ? 'transform 0.15s ease, border-color 0.15s' : undefined,
        ...style,
      }}
      onMouseEnter={hoverable ? e => {
        e.currentTarget.style.borderColor = 'var(--shell-green-faded)';
      } : undefined}
      onMouseLeave={hoverable ? e => {
        e.currentTarget.style.borderColor = 'var(--surface-border)';
      } : undefined}
    >
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// SectionHeader — eyebrow + title + optional right slot
// ---------------------------------------------------------------------------

interface SectionHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  style?: CSSProperties;
}

export function SectionHeader({ eyebrow, title, subtitle, right, style }: SectionHeaderProps) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      marginBottom: 14,
      gap: 16,
      ...style,
    }}>
      <div style={{ minWidth: 0 }}>
        {eyebrow && (
          <div style={{
            fontSize: 10, fontWeight: 700, letterSpacing: '0.12em',
            textTransform: 'uppercase', color: 'var(--shell-green)',
            marginBottom: 4,
          }}>
            {eyebrow}
          </div>
        )}
        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-strong)', letterSpacing: '-0.01em' }}>
          {title}
        </div>
        {subtitle && (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.5 }}>
            {subtitle}
          </div>
        )}
      </div>
      {right && <div style={{ flexShrink: 0 }}>{right}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// StatNumber — large metric display
// ---------------------------------------------------------------------------

export function StatNumber({
  value, unit, color, size = 36,
}: { value: number | string; unit?: string; color?: string; size?: number }) {
  return (
    <div style={{
      fontSize: size, fontWeight: 700, letterSpacing: '-0.02em',
      lineHeight: 1, color: color ?? 'var(--text-strong)',
      display: 'flex', alignItems: 'baseline', gap: 4,
      fontVariantNumeric: 'tabular-nums',
    }}>
      <span>{value}</span>
      {unit && (
        <span style={{ fontSize: size * 0.4, fontWeight: 500, color: 'var(--text-muted)' }}>
          {unit}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// DeltaPill — +X / -X trend indicator
// ---------------------------------------------------------------------------

export function DeltaPill({ change }: { change: string | null | undefined }) {
  if (!change || change === 'N/A') return null;
  const isUp = change.startsWith('+') && !change.startsWith('+0');
  const isDown = change.startsWith('-') && !change.startsWith('-0');
  const color = isUp ? 'var(--accent-success-text)' : isDown ? 'var(--accent-danger-text)' : 'var(--text-muted)';
  const bg = isUp ? 'var(--accent-success-bg)' : isDown ? 'var(--accent-danger-bg)' : 'var(--surface-mute)';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 3,
      padding: '2px 7px', fontSize: 11, fontWeight: 700,
      backgroundColor: bg, color, borderRadius: 99,
      fontVariantNumeric: 'tabular-nums',
    }}>
      {isUp ? '↑' : isDown ? '↓' : '→'} {change.replace(/^[+-]/, '')}
    </span>
  );
}

// ---------------------------------------------------------------------------
// useFadeIn — apply CSS animation with staggered delay
// ---------------------------------------------------------------------------

export function useFadeIn(delayMs: number = 0) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    const t = setTimeout(() => {
      el.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
      el.style.opacity = '1';
      el.style.transform = 'translateY(0)';
    }, delayMs);
    return () => clearTimeout(t);
  }, [delayMs]);
  return ref;
}

// ---------------------------------------------------------------------------
// Grading helpers
// ---------------------------------------------------------------------------

export function scoreToGrade(score: number): { letter: string; color: string; label: string } {
  if (score >= 85) return { letter: 'A', color: 'var(--accent-success-text)', label: 'Excellent' };
  if (score >= 70) return { letter: 'B', color: 'var(--accent-success-text)', label: 'Good' };
  if (score >= 55) return { letter: 'C', color: 'var(--accent-warning-text)', label: 'Fair' };
  if (score >= 40) return { letter: 'D', color: 'var(--accent-orange-text)', label: 'Needs Work' };
  return { letter: 'F', color: 'var(--accent-danger-text)', label: 'Critical' };
}

// ---------------------------------------------------------------------------
// ScrollArea — vertically scrollable region with subtle scrollbar polish.
// Designed to sit inside a flex/grid parent that constrains its height.
//
// The `minHeight: 0` is essential: without it, a flex/grid child cannot
// shrink below its content height, defeating overflow.
// ---------------------------------------------------------------------------

interface ScrollAreaProps {
  children: ReactNode;
  /** Optional cap on internal height. If omitted, the area fills its parent. */
  maxHeight?: number | string;
  /** Optional inline style overrides. */
  style?: CSSProperties;
}

export function ScrollArea({ children, maxHeight, style }: ScrollAreaProps) {
  return (
    <div
      className="scroll-area"
      style={{
        flex: 1,
        minHeight: 0,
        maxHeight,
        overflowY: 'auto',
        // Slim, theme-aware scrollbar (modern Chrome/Edge/Safari + Firefox).
        scrollbarWidth: 'thin',
        scrollbarColor: 'var(--surface-border) transparent',
        // Inner padding-right reserves space so content doesn't shift when scrollbar appears.
        paddingRight: 4,
        marginRight: -4,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// StackedCard — Card with a fixed-height body slot.
//
// Header stays pinned; body scrolls. Use this whenever two cards sit
// side-by-side and one has more content than the other — both end up the
// same height, with the overflowing one scrolling internally.
//
// Example:
//   <StackedCard header={<SectionHeader title="Missing Entities" />} maxHeight={520}>
//     {entities.map(e => <Row key={e.id} entity={e} />)}
//   </StackedCard>
// ---------------------------------------------------------------------------

interface StackedCardProps {
  header: ReactNode;
  children: ReactNode;
  /** Total card height ceiling. The body scrolls if content exceeds this. */
  maxHeight?: number | string;
  /** Padding applied to the Card frame. Default 22. */
  padding?: number | string;
  /** Optional gap between body items (applied to a flex column inside ScrollArea). */
  gap?: number;
  /** Optional inline style overrides for the outer Card. */
  style?: CSSProperties;
}

export function StackedCard({
  header, children, maxHeight = 540, padding = 22, gap = 8, style,
}: StackedCardProps) {
  return (
    <Card
      padding={padding}
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight,
        minHeight: 0,
        ...style,
      }}
    >
      <div style={{ flexShrink: 0, marginBottom: 14 }}>
        {header}
      </div>
      <ScrollArea>
        <div style={{ display: 'flex', flexDirection: 'column', gap }}>
          {children}
        </div>
      </ScrollArea>
    </Card>
  );
}
