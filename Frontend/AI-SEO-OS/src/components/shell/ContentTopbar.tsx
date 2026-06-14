/**
 * ContentTopbar — dark topbar shown at the top of the main content area.
 * Holds breadcrumb on the left and an optional right slot for stats / actions.
 */
import type { ReactNode } from 'react';
import { shellTheme as T } from './theme';

export interface BreadcrumbSegment {
  label: string;
  onClick?: () => void;
}

interface ContentTopbarProps {
  breadcrumb: BreadcrumbSegment[];
  rightSlot?: ReactNode;
}

export function ContentTopbar({ breadcrumb, rightSlot }: ContentTopbarProps) {
  return (
    <div style={{
      height: T.topbarHeight,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 28px',
      backgroundColor: T.topbar,
      borderBottom: `1px solid ${T.border}`,
      flexShrink: 0,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        {breadcrumb.map((seg, i) => {
          const isLast = i === breadcrumb.length - 1;
          return (
            <Segment key={i} seg={seg} isLast={isLast} hasSeparator={i > 0} />
          );
        })}
      </div>
      {rightSlot && <div>{rightSlot}</div>}
    </div>
  );
}

function Segment({
  seg, isLast, hasSeparator,
}: { seg: BreadcrumbSegment; isLast: boolean; hasSeparator: boolean }) {
  const color = isLast ? T.textStrong : seg.onClick ? T.textMuted : T.textSecondary;
  const weight = isLast ? 600 : 400;
  return (
    <>
      {hasSeparator && (
        <span style={{ fontSize: 12, color: T.separator }}>/</span>
      )}
      <span
        onClick={seg.onClick}
        style={{
          fontSize: 12, fontWeight: weight, color,
          cursor: seg.onClick ? 'pointer' : 'default',
          maxWidth: 320, overflow: 'hidden',
          textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}
      >
        {seg.label}
      </span>
    </>
  );
}

// ---------------------------------------------------------------------------
// TopbarStat — small right-aligned label/value pair
// ---------------------------------------------------------------------------

export function TopbarStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div style={{ textAlign: 'right' }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: T.textStrong }}>{value}</div>
      <div style={{
        fontSize: 10, color: T.textMuted,
        textTransform: 'uppercase', letterSpacing: '0.06em',
      }}>
        {label}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// TopbarStatStrip — common right slot showing a list of stats
// ---------------------------------------------------------------------------

export function TopbarStatStrip({
  stats,
}: { stats: Array<{ label: string; value: ReactNode }> }) {
  return (
    <div style={{ display: 'flex', gap: 24 }}>
      {stats.map(s => <TopbarStat key={s.label} {...s} />)}
    </div>
  );
}
