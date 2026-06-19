/**
 * ContentCalendarTab — 4-week monthly content calendar.
 *
 * Layout:
 *   Header bar: month label + strategy vs gap item counts + Rebuild button
 *   4 week columns (or rows on mobile), each with:
 *     - Week header: "Week N · Day range · N items"
 *     - Item cards: one per content piece, colour-coded by source
 *       Green border  = strategy-driven (primary)
 *       Blue border   = content-gap filler (secondary)
 *
 * Each card shows:
 *   Title, content_mix_type badge, urgency badge, funnel badge
 *   Keyword + volume + KD chip
 *   Featured snippet badge (if viable)
 *   AEO schema tags
 *   Generate Draft button
 */
import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import type { ContentCalendarData, CalendarItem } from '../../../lib/api';
import { updateCalendarItemStatus } from '../../../lib/api';
import { ArticleDraftModal } from './plan/ArticleDraftModal';

// ---------------------------------------------------------------------------
// Colour maps
// ---------------------------------------------------------------------------

const MIX_META: Record<string, { label: string; color: string; bg: string }> = {
  trending:  { label: 'Trending',  color: '#f59e0b', bg: '#f59e0b18' },
  long_tail: { label: 'Long-tail', color: '#8b5cf6', bg: '#8b5cf618' },
  aeo_driven:{ label: 'AEO',       color: '#06b6d4', bg: '#06b6d418' },
  authority: { label: 'Authority', color: '#10b981', bg: '#10b98118' },
};

const URGENCY_META: Record<string, { label: string; color: string }> = {
  publish_now: { label: 'Publish Now', color: '#ef4444' },
  this_month:  { label: 'This Month',  color: '#f59e0b' },
  evergreen:   { label: 'Evergreen',   color: '#6b7280' },
};

const KD_COLOR = (kd: number | null) =>
  kd == null ? '#64748b' : kd <= 30 ? '#4ade80' : kd <= 60 ? '#f59e0b' : '#f87171';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface Props {
  calendar: ContentCalendarData | null;
  websiteId: string | null;
  onRebuild: () => void;
  rebuilding: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ContentCalendarTab({ calendar, websiteId, onRebuild, rebuilding }: Props) {
  if (!calendar || calendar.total_items === 0) {
    return (
      <div style={{
        padding: '48px 32px', textAlign: 'center',
        background: 'var(--surface)', border: '1px solid var(--surface-border)',
        borderRadius: 14,
      }}>
        <CalendarDays size={36} strokeWidth={1.5} style={{ marginBottom: 14, color: 'var(--text-muted)' }} />
        <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 8 }}>
          No Content Calendar Yet
        </h3>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 400, margin: '0 auto 20px' }}>
          Run the SEO Strategy to generate a 4-week content calendar tailored for this month.
          Strategy-driven pieces come first, gap-filler content follows.
        </p>
        <button
          onClick={onRebuild}
          disabled={rebuilding}
          style={{
            padding: '9px 22px', fontSize: 13, fontWeight: 600,
            background: '#2563eb', color: '#fff', border: 'none',
            borderRadius: 8, cursor: rebuilding ? 'not-allowed' : 'pointer', opacity: rebuilding ? 0.6 : 1,
          }}
        >
          {rebuilding ? 'Rebuilding…' : 'Build Calendar from Strategy'}
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        flexWrap: 'wrap', gap: 12,
      }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-strong)', margin: 0 }}>
            {calendar.month} — Content Calendar
          </h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            <span style={{ color: '#4ade80' }}>{calendar.strategy_items} strategy-driven</span>
            {' · '}
            <span style={{ color: '#60a5fa' }}>{calendar.gap_items} gap-filler</span>
            {' · '}
            {calendar.total_items} total pieces
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Legend color="#4ade80" label="Strategy" />
          <Legend color="#60a5fa" label="Gap filler" />
          <button
            onClick={onRebuild}
            disabled={rebuilding}
            style={{
              padding: '7px 14px', fontSize: 12, fontWeight: 600,
              background: 'var(--surface-mute)',
              border: '1px solid var(--surface-border)',
              borderRadius: 8, cursor: rebuilding ? 'not-allowed' : 'pointer',
              color: 'var(--text-strong)', opacity: rebuilding ? 0.6 : 1,
            }}
          >
            {rebuilding ? 'Rebuilding…' : '↺ Rebuild'}
          </button>
        </div>
      </div>

      {/* 4-week grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
        gap: 16,
        alignItems: 'start',
      }}>
        {calendar.weeks.map(week => (
          <WeekColumn
            key={week.week_number}
            weekNumber={week.week_number}
            items={week.items}
            websiteId={websiteId}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Week column
// ---------------------------------------------------------------------------

function WeekColumn({
  weekNumber, items, websiteId,
}: { weekNumber: number; items: CalendarItem[]; websiteId: string | null }) {
  const weekDate = items[0]?.week_start_date;
  const label = weekDate
    ? new Date(weekDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    : `Week ${weekNumber}`;

  return (
    <div style={{
      background: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: 12, overflow: 'hidden',
    }}>
      {/* Week header */}
      <div style={{
        padding: '10px 16px',
        background: 'var(--surface-mute)',
        borderBottom: '1px solid var(--surface-border)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>
          Week {weekNumber}
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          From {label} · {items.length} piece{items.length !== 1 ? 's' : ''}
        </div>
      </div>

      {/* Items */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        {items.length === 0 ? (
          <div style={{ padding: '20px 16px', fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
            No items scheduled
          </div>
        ) : (
          items.map((item, i) => (
            <CalendarCard
              key={item.id}
              item={item}
              isLast={i === items.length - 1}
              websiteId={websiteId}
            />
          ))
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Calendar card
// ---------------------------------------------------------------------------

function CalendarCard({
  item, isLast, websiteId,
}: { item: CalendarItem; isLast: boolean; websiteId: string | null }) {
  const [status, setStatus] = useState(item.status);
  const [showDraft, setShowDraft] = useState(false);
  const storageKey = `cal_draft_${item.id}`;
  const [draftReady, setDraftReady] = useState(
    () => localStorage.getItem(storageKey) === 'true'
  );

  const isStrategy = item.source === 'strategy';
  const borderColor = isStrategy ? '#16a34a' : '#2563eb';
  const mix = MIX_META[item.content_mix_type || ''] ?? null;
  const urg = URGENCY_META[item.urgency || ''] ?? null;

  const handleStatusChange = async (newStatus: string) => {
    if (!websiteId) return;
    try {
      await updateCalendarItemStatus(websiteId, item.id, newStatus);
      setStatus(newStatus as typeof status);
    } catch { /* non-fatal */ }
  };

  return (
    <div style={{
      padding: '14px 16px',
      borderBottom: isLast ? 'none' : '1px solid var(--surface-border)',
      borderLeft: `3px solid ${borderColor}`,
    }}>
      {/* Title */}
      <div style={{
        fontSize: 13, fontWeight: 700, color: 'var(--text-strong)',
        lineHeight: 1.4, marginBottom: 8,
      }}>
        {item.title}
      </div>

      {/* Badge row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
        {mix && (
          <span style={{
            padding: '2px 7px', fontSize: 10, fontWeight: 700,
            background: mix.bg, color: mix.color, borderRadius: 99,
          }}>
            {mix.label}
          </span>
        )}
        {urg && (
          <span style={{
            padding: '2px 7px', fontSize: 10, fontWeight: 700,
            color: urg.color, background: urg.color + '18', borderRadius: 99,
          }}>
            {urg.label}
          </span>
        )}
        <span style={{
          padding: '2px 7px', fontSize: 10,
          background: 'var(--surface-mute)',
          color: item.funnel_stage === 'TOFU' ? '#60a5fa' : item.funnel_stage === 'MOFU' ? '#a78bfa' : '#34d399',
          borderRadius: 99,
        }}>
          {item.funnel_stage}
        </span>
        {!isStrategy && (
          <span style={{
            padding: '2px 7px', fontSize: 9, fontWeight: 700,
            color: '#6b7280', background: '#6b728018', borderRadius: 99,
            letterSpacing: '0.05em',
          }}>
            GAP FILLER
          </span>
        )}
      </div>

      {/* Keyword row */}
      {item.target_keyword && (
        <div style={{
          padding: '6px 10px', marginBottom: 8,
          background: '#16a34a12', borderRadius: 6,
          fontSize: 11,
        }}>
          <span style={{ fontWeight: 700, color: '#4ade80' }}>"{item.target_keyword}"</span>
          {item.search_volume != null && (
            <span style={{ color: '#64748b', marginLeft: 8 }}>
              {item.search_volume.toLocaleString()} vol
            </span>
          )}
          {item.keyword_difficulty != null && (
            <span style={{
              marginLeft: 6, padding: '1px 6px', borderRadius: 4, fontSize: 10, fontWeight: 700,
              color: KD_COLOR(item.keyword_difficulty),
              background: KD_COLOR(item.keyword_difficulty) + '22',
            }}>
              KD {item.keyword_difficulty}
            </span>
          )}
        </div>
      )}

      {/* Featured snippet */}
      {item.featured_snippet_viable && (
        <div style={{
          padding: '5px 10px', marginBottom: 8,
          background: '#06b6d415', border: '1px solid #06b6d444',
          borderRadius: 6, fontSize: 11, color: '#22d3ee',
        }}>
          Featured snippet: <strong>{item.featured_snippet_type}</strong>
          {item.featured_snippet_approach && (
            <div style={{ color: '#94a3b8', marginTop: 2, fontSize: 10 }}>
              {item.featured_snippet_approach}
            </div>
          )}
        </div>
      )}

      {/* Schema tags */}
      {item.schema_to_implement.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
          {item.schema_to_implement.map(s => (
            <span key={s} style={{
              padding: '1px 6px', fontSize: 9, fontWeight: 700,
              background: '#0d9488' + '22', color: '#2dd4bf', borderRadius: 4,
              fontFamily: 'monospace',
            }}>
              {s}
            </span>
          ))}
        </div>
      )}

      {/* Reason excerpt */}
      {item.reason && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.5 }}>
          {item.reason.slice(0, 120)}{item.reason.length > 120 ? '…' : ''}
        </div>
      )}

      {/* Action bar */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button
          onClick={() => setShowDraft(true)}
          style={{
            flex: 1, padding: '7px 0', fontSize: 11, fontWeight: 700,
            background: draftReady
              ? 'linear-gradient(135deg,#15803d,#166534)'
              : 'linear-gradient(135deg,#1d4ed8,#4f46e5)',
            color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer',
          }}
        >
          {draftReady ? 'View Draft' : 'Generate'}
        </button>

        <select
          value={status}
          onChange={e => handleStatusChange(e.target.value)}
          style={{
            fontSize: 10, padding: '5px 6px', borderRadius: 6,
            background: 'var(--surface-mute)',
            border: '1px solid var(--surface-border)',
            color: 'var(--text-muted)', cursor: 'pointer',
          }}
        >
          <option value="planned">Planned</option>
          <option value="draft_ready">Draft Ready</option>
          <option value="published">Published</option>
        </select>
      </div>

      {showDraft && (
        <ArticleDraftModal
          planId={item.id}
          planTitle={item.title}
          onClose={() => setShowDraft(false)}
          onDraftReady={() => {
            localStorage.setItem(storageKey, 'true');
            setDraftReady(true);
          }}
        />
      )}
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-muted)' }}>
      <div style={{ width: 10, height: 10, borderRadius: 2, background: color }} />
      {label}
    </div>
  );
}
