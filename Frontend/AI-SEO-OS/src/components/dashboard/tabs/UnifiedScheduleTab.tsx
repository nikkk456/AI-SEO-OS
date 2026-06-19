/**
 * UnifiedScheduleTab — merges Content Calendar (strategy + gap-filler) and
 * Content Roadmap (gap-plan) into a single monthly calendar view.
 *
 * Layout:
 *   Overview strip — total · strategy · gap-filler · gap-plan counts
 *   Month calendar grid — colored dots per scheduled item
 *   Day detail panel (appears on right when a date is clicked)
 *     Shows all items for that day with Generate / View Draft buttons
 */
import { useState, useMemo } from 'react';
import { Check, X, CalendarDays } from 'lucide-react';
import type {
  ContentCalendarData, CalendarItem,
  ContentPlanData, ContentPlanItem,
} from '../../../lib/api';
import { updateCalendarItemStatus, generateDraftFromCalendar } from '../../../lib/api';
import { ArticleDraftModal } from './plan/ArticleDraftModal';
import { GapArticleDraftModal } from './gaps/GapArticleDraftModal';
import { UpgradeCallout } from '../UpgradeCallout';

// ---------------------------------------------------------------------------
// Normalised schedule item
// ---------------------------------------------------------------------------

type ScheduleSource = 'strategy' | 'gap_filler' | 'gap_plan';

interface ScheduleItem {
  id: string;
  title: string;
  source: ScheduleSource;
  date: Date;
  funnel_stage?: string;
  urgency?: string | null;
  keyword?: string | null;
  search_volume?: number | null;
  keyword_difficulty?: number | null;
  calendarItem?: CalendarItem;
  planItem?: ContentPlanItem;
}

// ---------------------------------------------------------------------------
// Source metadata
// ---------------------------------------------------------------------------

const SOURCE_META: Record<ScheduleSource, { label: string; dot: string; textColor: string; bg: string; border: string }> = {
  strategy:   { label: 'Strategy',   dot: '#10b981', textColor: '#059669',  bg: '#10b98115', border: '#10b98140' },
  gap_filler: { label: 'Gap Filler', dot: '#3b82f6', textColor: '#2563eb',  bg: '#3b82f615', border: '#3b82f640' },
  gap_plan:   { label: 'Gap Plan',   dot: '#8b5cf6', textColor: '#7c3aed',  bg: '#8b5cf615', border: '#8b5cf640' },
};

const URGENCY_DOT: Record<string, string> = {
  publish_now: '#ef4444',
  this_month:  '#f59e0b',
  evergreen:   '#3b82f6',
};

// Published pieces get their own colour so they read as "done" at a glance —
// distinct from strategy(green)/gap-filler(blue)/gap-plan(purple) and the
// urgency rings. Applies whether the article was generated here or published
// by the company on their own and just marked done.
const PUBLISHED_COLOR = '#14b8a6'; // teal

// Effective status for a calendar-backed item, honouring an in-session override
// applied right after the user changes the dropdown — so the calendar recolours
// instantly without waiting for a refetch.
function itemStatus(item: ScheduleItem, overrides: Record<string, string>): string {
  return overrides[item.id] ?? item.calendarItem?.status ?? 'planned';
}

function getDotColor(item: ScheduleItem, status?: string): string {
  if (status === 'published') return PUBLISHED_COLOR;
  if (item.urgency && URGENCY_DOT[item.urgency]) return URGENCY_DOT[item.urgency];
  return SOURCE_META[item.source].dot;
}

const KD_COLOR = (kd: number | null) =>
  kd == null ? '#64748b' : kd <= 30 ? '#4ade80' : kd <= 60 ? '#f59e0b' : '#f87171';

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function parseDate(s: string | null): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

// Distribute N items across weekdays (Mon-Fri priority) within a week
function weekdayDates(weekStart: Date, count: number): Date[] {
  const offsets = [0, 2, 4, 1, 3, 0, 2, 4, 1, 3]; // Mon,Wed,Fri,Tue,Thu then repeat
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + offsets[i % offsets.length]);
    return d;
  });
}

// ---------------------------------------------------------------------------
// Data normalisation
// ---------------------------------------------------------------------------

function normalizeCalendar(calendar: ContentCalendarData | null): ScheduleItem[] {
  if (!calendar) return [];
  const items: ScheduleItem[] = [];
  for (const week of calendar.weeks) {
    if (!week.items.length) continue;
    const rawStart = week.items[0]?.week_start_date ?? null;
    const weekStart = parseDate(rawStart) ?? new Date();
    const dates = weekdayDates(weekStart, week.items.length);
    week.items.forEach((item, i) => {
      items.push({
        id: item.id,
        title: item.title,
        source: item.source === 'strategy' ? 'strategy' : 'gap_filler',
        date: dates[i],
        funnel_stage: item.funnel_stage,
        urgency: item.urgency,
        keyword: item.target_keyword,
        search_volume: item.search_volume,
        keyword_difficulty: item.keyword_difficulty,
        calendarItem: item,
      });
    });
  }
  return items;
}

function normalizeRoadmap(roadmap: ContentPlanData | null): ScheduleItem[] {
  if (!roadmap) return [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const items: ScheduleItem[] = [];
  for (const week of roadmap.weeks) {
    if (!week.items.length) continue;
    const weekStart = new Date(today);
    weekStart.setDate(weekStart.getDate() + (week.week_number - 1) * 7);
    const dates = weekdayDates(weekStart, week.items.length);
    week.items.forEach((item, i) => {
      items.push({
        id: item.id,
        title: item.content_title,
        source: 'gap_plan',
        date: dates[i],
        funnel_stage: item.target_funnel_stage,
        keyword: item.target_keyword,
        search_volume: item.search_volume,
        keyword_difficulty: item.keyword_difficulty,
        planItem: item,
      });
    });
  }
  return items;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface Props {
  calendar: ContentCalendarData | null;
  roadmap: ContentPlanData | null;
  websiteId: string | null;
  onRebuild: () => void;
  rebuilding: boolean;
  /** Present only for capped tiers — shows the "unlock the full schedule" CTA. */
  onUpgrade?: () => void;
}

// ---------------------------------------------------------------------------
// Root component
// ---------------------------------------------------------------------------

export function UnifiedScheduleTab({ calendar, roadmap, websiteId, onRebuild, rebuilding, onUpgrade }: Props) {
  const today = new Date();
  const [view, setView]             = useState<'calendar' | 'list'>('calendar');
  const [viewYear, setViewYear]     = useState(today.getFullYear());
  const [viewMonth, setViewMonth]   = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  // Status changes the user makes in this session (id -> status). Lets the
  // calendar grid + cards recolour instantly when an item is marked Published.
  const [statusOverrides, setStatusOverrides] = useState<Record<string, string>>({});
  const handleItemStatus = (id: string, status: string) =>
    setStatusOverrides(prev => ({ ...prev, [id]: status }));

  const allItems = useMemo(() => [
    ...normalizeCalendar(calendar),
    ...normalizeRoadmap(roadmap),
  ], [calendar, roadmap]);

  const itemsForDay = useMemo(() =>
    selectedDate ? allItems.filter(it => isSameDay(it.date, selectedDate)) : [],
  [allItems, selectedDate]);

  const strategyCount   = calendar?.strategy_items ?? 0;
  const gapFillerCount  = calendar?.gap_items ?? 0;
  const gapPlanCount    = roadmap?.total_items ?? 0;
  const totalCount      = strategyCount + gapFillerCount + gapPlanCount;

  const monthLabel = new Date(viewYear, viewMonth).toLocaleDateString('en-US', {
    month: 'long', year: 'numeric',
  });

  const prevMonth = () => {
    if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11); }
    else setViewMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0); }
    else setViewMonth(m => m + 1);
  };

  const isEmpty = totalCount === 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* ── Page header ───────────────────────────────────────────── */}
      <div style={{
        display: 'flex', alignItems: 'flex-start',
        justifyContent: 'space-between', flexWrap: 'wrap', gap: 12,
      }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: 'var(--text-strong)', letterSpacing: '-0.02em' }}>
            Content Schedule
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
            Strategy pieces and gap-plan articles in one unified calendar
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {/* View toggle */}
          <div style={{
            display: 'flex',
            background: 'var(--surface-mute)',
            border: '1px solid var(--surface-border)',
            borderRadius: 8,
            padding: 3,
            gap: 2,
          }}>
            <button
              onClick={() => setView('calendar')}
              title="Calendar view"
              style={{
                padding: '5px 10px', fontSize: 11, fontWeight: 600,
                borderRadius: 6, border: 'none', cursor: 'pointer',
                background: view === 'calendar' ? 'var(--surface)' : 'transparent',
                color: view === 'calendar' ? 'var(--text-strong)' : 'var(--text-faint)',
                boxShadow: view === 'calendar' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s',
                display: 'flex', alignItems: 'center', gap: 5,
              }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
              Calendar
            </button>
            <button
              onClick={() => setView('list')}
              title="List view"
              style={{
                padding: '5px 10px', fontSize: 11, fontWeight: 600,
                borderRadius: 6, border: 'none', cursor: 'pointer',
                background: view === 'list' ? 'var(--surface)' : 'transparent',
                color: view === 'list' ? 'var(--text-strong)' : 'var(--text-faint)',
                boxShadow: view === 'list' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s',
                display: 'flex', alignItems: 'center', gap: 5,
              }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3" cy="6" r="1.5" fill="currentColor" stroke="none"/><circle cx="3" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="3" cy="18" r="1.5" fill="currentColor" stroke="none"/>
              </svg>
              List
            </button>
          </div>

          {/* <button
            onClick={onRebuild}
            disabled={rebuilding}
            style={{
              padding: '8px 16px', fontSize: 12, fontWeight: 600,
              background: 'var(--surface-mute)',
              border: '1px solid var(--surface-border)',
              borderRadius: 8, cursor: rebuilding ? 'not-allowed' : 'pointer',
              color: 'var(--text-strong)', opacity: rebuilding ? 0.6 : 1,
            }}
          >
            {rebuilding ? 'Rebuilding…' : '↺ Rebuild Calendar'}
          </button> */}
        </div>
      </div>

      {/* ── Overview strip ────────────────────────────────────────── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
        gap: 12,
      }}>
        <StatCard value={totalCount} label="Total Scheduled" color="var(--text-strong)" bg="var(--surface-mute)" />
        <StatCard value={strategyCount} label="Strategy-Driven" color={SOURCE_META.strategy.dot} bg={SOURCE_META.strategy.bg} />
        <StatCard value={gapFillerCount} label="Gap Fillers" color={SOURCE_META.gap_filler.dot} bg={SOURCE_META.gap_filler.bg} />
        <StatCard value={gapPlanCount} label="Gap-Plan Briefs" color={SOURCE_META.gap_plan.dot} bg={SOURCE_META.gap_plan.bg} />
      </div>

      {isEmpty ? (
        <EmptyState onRebuild={onRebuild} rebuilding={rebuilding} />
      ) : view === 'calendar' ? (
        <>
          {/* ── Calendar (always full width — the day panel is an overlay drawer,
                 so opening a date never squeezes/distorts the grid) ───────── */}
          <div style={{
            background: 'var(--surface)',
            border: '1px solid var(--surface-border)',
            borderRadius: 14,
            overflow: 'hidden',
          }}>
            {/* Month navigation */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '14px 20px',
              borderBottom: '1px solid var(--surface-border)',
              background: 'var(--surface-mute)',
            }}>
              <NavButton onClick={prevMonth} label="‹" />
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-strong)' }}>
                {monthLabel}
              </span>
              <NavButton onClick={nextMonth} label="›" />
            </div>

            {/* Day-of-week header */}
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)',
              padding: '0 12px',
              borderBottom: '1px solid var(--surface-border)',
            }}>
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => (
                <div key={d} style={{
                  textAlign: 'center', fontSize: 11, fontWeight: 600,
                  color: 'var(--text-faint)', padding: '8px 0',
                }}>
                  {d}
                </div>
              ))}
            </div>

            {/* Grid */}
            <CalendarGrid
              year={viewYear}
              month={viewMonth}
              allItems={allItems}
              today={today}
              selectedDate={selectedDate}
              statusOverrides={statusOverrides}
              onSelectDate={d => setSelectedDate(prev => (prev && isSameDay(prev, d)) ? null : d)}
            />
          </div>

          {/* Day detail — right-side overlay drawer + backdrop. Overlaying keeps
              the calendar at full width (no reflow/distortion). */}
          {selectedDate && (
            <>
              <div
                onClick={() => setSelectedDate(null)}
                style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 1000 }}
              />
              <div style={{
                position: 'fixed', top: 0, right: 0, height: '100vh',
                width: 380, maxWidth: '92vw', zIndex: 1001,
                boxShadow: '-8px 0 28px rgba(0,0,0,0.30)',
              }}>
                <DayDetailPanel
                  date={selectedDate}
                  items={itemsForDay}
                  websiteId={websiteId}
                  statusOverrides={statusOverrides}
                  onStatusChange={handleItemStatus}
                  onClose={() => setSelectedDate(null)}
                  drawer
                />
              </div>
            </>
          )}

          {/* ── Legend ────────────────────────────────────────────── */}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            {(['strategy', 'gap_filler', 'gap_plan'] as ScheduleSource[]).map(src => (
              <LegendDot key={src} color={SOURCE_META[src].dot} label={SOURCE_META[src].label} />
            ))}
            <LegendDot color={PUBLISHED_COLOR} label="Published" />
            <span style={{ color: 'var(--text-faint)', fontSize: 11 }}>·</span>
            <LegendDot color={URGENCY_DOT.publish_now} label="Publish Now" shape="ring" />
            <LegendDot color={URGENCY_DOT.this_month}  label="This Month"  shape="ring" />
            <LegendDot color={URGENCY_DOT.evergreen}   label="Evergreen"   shape="ring" />
          </div>
        </>
      ) : (
        <ListView
          allItems={allItems}
          websiteId={websiteId}
          today={today}
          statusOverrides={statusOverrides}
          onStatusChange={handleItemStatus}
        />
      )}

      {/* Tier cap — unlock the roadmap items hidden behind the plan limit. */}
      {!isEmpty && roadmap?.capped && onUpgrade && (() => {
        const hidden = Math.max((roadmap.total_available ?? 0) - roadmap.total_items, 1);
        return (
          <UpgradeCallout
            onUpgrade={onUpgrade}
            title={`${hidden} more weeks of content are planned`}
            subtitle="Your plan schedules your highest-priority briefs only. Upgrade your plan to unlock your full content calendar."
          />
        );
      })()}
    </div>
  );
}

// ---------------------------------------------------------------------------
// List view
// ---------------------------------------------------------------------------

function ListView({ allItems, websiteId, today, statusOverrides, onStatusChange }: {
  allItems: ScheduleItem[];
  websiteId: string | null;
  today: Date;
  statusOverrides: Record<string, string>;
  onStatusChange: (id: string, status: string) => void;
}) {
  const sorted = useMemo(() =>
    [...allItems].sort((a, b) => a.date.getTime() - b.date.getTime()),
  [allItems]);

  // Group by date string
  const groups = useMemo(() => {
    const map = new Map<string, ScheduleItem[]>();
    for (const item of sorted) {
      const key = item.date.toDateString();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return Array.from(map.entries());
  }, [sorted]);

  if (groups.length === 0) {
    return (
      <div style={{
        padding: '56px 32px', textAlign: 'center',
        background: 'var(--surface)', border: '1px solid var(--surface-border)',
        borderRadius: 14, color: 'var(--text-muted)', fontSize: 13,
      }}>
        No content scheduled.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {groups.map(([dateStr, items]) => {
        const date = new Date(dateStr);
        const isToday = isSameDay(date, today);
        const isPast  = date < today && !isToday;
        const label   = isToday
          ? 'Today'
          : date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

        return (
          <div key={dateStr}>
            {/* Date header */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10,
            }}>
              <div style={{
                fontSize: 12, fontWeight: 700,
                color: isToday ? '#2563eb' : isPast ? 'var(--text-faint)' : 'var(--text-strong)',
                letterSpacing: isToday ? '0.02em' : 0,
              }}>
                {label}
              </div>
              {isToday && (
                <span style={{
                  fontSize: 9, fontWeight: 700, padding: '2px 7px',
                  background: '#2563eb', color: '#fff', borderRadius: 20,
                  letterSpacing: '0.06em', textTransform: 'uppercase',
                }}>
                  Today
                </span>
              )}
              <div style={{ flex: 1, height: 1, background: 'var(--surface-border)' }} />
              <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>
                {items.length} item{items.length !== 1 ? 's' : ''}
              </span>
            </div>

            {/* Cards grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
              gap: 10,
            }}>
              {items.map(item => (
                <ScheduleItemCard
                  key={item.id} item={item} websiteId={websiteId}
                  statusOverrides={statusOverrides} onStatusChange={onStatusChange}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Calendar grid
// ---------------------------------------------------------------------------

function CalendarGrid({
  year, month, allItems, today, selectedDate, statusOverrides, onSelectDate,
}: {
  year: number;
  month: number;
  allItems: ScheduleItem[];
  today: Date;
  selectedDate: Date | null;
  statusOverrides: Record<string, string>;
  onSelectDate: (d: Date) => void;
}) {
  const firstDay  = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Mon=0
  const totalDays = daysInMonth(year, month);

  // Index items by day-of-month for this year+month
  const itemsByDay = useMemo(() => {
    const map = new Map<number, ScheduleItem[]>();
    for (const item of allItems) {
      if (item.date.getFullYear() === year && item.date.getMonth() === month) {
        const day = item.date.getDate();
        if (!map.has(day)) map.set(day, []);
        map.get(day)!.push(item);
      }
    }
    return map;
  }, [allItems, year, month]);

  const cells = [
    ...Array(startOffset).fill(null),
    ...Array.from({ length: totalDays }, (_, i) => i + 1),
  ];

  // Pad to full 6-week grid
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div style={{ padding: '10px 12px 12px' }}>
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)',
        gap: 5,
      }}>
        {cells.map((day, i) => {
          if (day === null) {
            return (
              <div key={`blank-${i}`} style={{
                minHeight: 82, borderRadius: 8,
                background: 'var(--surface-mute)',
                border: '1px solid var(--surface-border)',
                opacity: 0.35,
              }} />
            );
          }

          const cellDate = new Date(year, month, day);
          const isToday    = isSameDay(cellDate, today);
          const isSelected = selectedDate ? isSameDay(cellDate, selectedDate) : false;
          const dayItems   = itemsByDay.get(day) ?? [];
          const hasItems   = dayItems.length > 0;

          return (
            <div
              key={day}
              onClick={() => hasItems && onSelectDate(cellDate)}
              style={{
                minHeight: 82,
                borderRadius: 8,
                padding: '6px 7px',
                cursor: hasItems ? 'pointer' : 'default',
                background: isSelected
                  ? '#2563eb15'
                  : 'var(--surface)',
                border: isSelected
                  ? '1.5px solid #2563eb80'
                  : hasItems
                  ? '1.5px solid var(--surface-border)'
                  : '1.5px solid var(--surface-border)',
                transition: 'background 0.12s, border-color 0.12s, box-shadow 0.12s',
                boxShadow: hasItems && !isSelected ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
                position: 'relative',
              }}
            >
              {/* Day number */}
              <div style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                width: 22, height: 22, borderRadius: '50%',
                background: isToday ? '#2563eb' : 'transparent',
                color: isToday ? '#fff' : hasItems ? 'var(--text-strong)' : 'var(--text-faint)',
                fontSize: 11, fontWeight: isToday ? 700 : hasItems ? 600 : 400,
                marginBottom: 4,
                flexShrink: 0,
              }}>
                {day}
              </div>

              {/* Item pills */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {dayItems.slice(0, 3).map((item, idx) => {
                  const status = itemStatus(item, statusOverrides);
                  const published = status === 'published';
                  const dotColor = getDotColor(item, status);
                  return (
                    <div key={idx} style={{
                      fontSize: 9, fontWeight: 600,
                      color: '#fff',
                      background: dotColor,
                      borderRadius: 4,
                      padding: '2px 5px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      lineHeight: 1.5,
                      boxShadow: `0 1px 2px ${dotColor}55`,
                    }}>
                      {published ? <Check size={10} style={{ verticalAlign: -1, marginRight: 2 }} /> : null}{item.title.slice(0, 18)}{item.title.length > 18 ? '…' : ''}
                    </div>
                  );
                })}
                {dayItems.length > 3 && (
                  <div style={{ fontSize: 9, color: 'var(--text-faint)', paddingLeft: 2, marginTop: 1 }}>
                    +{dayItems.length - 3} more
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Day detail panel
// ---------------------------------------------------------------------------

function DayDetailPanel({
  date, items, websiteId, statusOverrides, onStatusChange, onClose, drawer = false,
}: {
  date: Date;
  items: ScheduleItem[];
  websiteId: string | null;
  statusOverrides: Record<string, string>;
  onStatusChange: (id: string, status: string) => void;
  onClose: () => void;
  drawer?: boolean;
}) {
  const label = date.toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric',
  });

  return (
    <div style={{
      background: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: drawer ? 0 : 14,
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
      height: drawer ? '100%' : undefined,
    }}>
      {/* Panel header */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '14px 16px',
        borderBottom: '1px solid var(--surface-border)',
        background: 'var(--surface-mute)',
        flexShrink: 0,
      }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>{label}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            {items.length} piece{items.length !== 1 ? 's' : ''} scheduled
          </div>
        </div>
        <button
          onClick={onClose}
          style={{
            width: 28, height: 28, borderRadius: 6,
            background: 'transparent',
            border: '1px solid var(--surface-border)',
            color: 'var(--text-muted)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <X size={15} />
        </button>
      </div>

      {/* Items list */}
      <div style={{
        padding: 12,
        display: 'flex', flexDirection: 'column', gap: 10,
        overflowY: 'auto',
        flex: drawer ? 1 : undefined,
        maxHeight: drawer ? undefined : 640,
      }}>
        {items.length === 0 ? (
          <div style={{
            textAlign: 'center', color: 'var(--text-muted)',
            padding: '32px 0', fontSize: 13,
          }}>
            No content scheduled for this date.
          </div>
        ) : (
          items.map(item => (
            <ScheduleItemCard
              key={item.id}
              item={item}
              websiteId={websiteId}
              statusOverrides={statusOverrides}
              onStatusChange={onStatusChange}
            />
          ))
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Schedule item card (inside day panel)
// ---------------------------------------------------------------------------

function ScheduleItemCard({ item, websiteId, statusOverrides, onStatusChange }: {
  item: ScheduleItem;
  websiteId: string | null;
  statusOverrides: Record<string, string>;
  onStatusChange: (id: string, status: string) => void;
}) {
  const [showCalDraft, setShowCalDraft]   = useState(false);
  const [showGapDraft, setShowGapDraft]   = useState(false);
  const [calPlanId, setCalPlanId]         = useState<string | null>(null);
  const [resolving, setResolving]         = useState(false);
  const [draftReady, setDraftReady]      = useState(() => {
    if (!item.calendarItem) return false;
    return localStorage.getItem(`cal_draft_${item.id}`) === 'true';
  });

  const status     = itemStatus(item, statusOverrides);
  const published  = status === 'published';
  const src        = SOURCE_META[item.source];
  const dotColor   = getDotColor(item, status);

  // Strategy/gap-filler items have no ContentPlan yet — resolve one (and kick off
  // Phase-0 enrichment + generation) via the from-calendar endpoint, then open the
  // shared draft modal keyed by the returned plan_id.
  const handleGenerate = async () => {
    if (item.planItem?.topic_id) { setShowGapDraft(true); return; }
    if (!item.calendarItem) return;
    if (calPlanId) { setShowCalDraft(true); return; }
    setResolving(true);
    try {
      const res = await generateDraftFromCalendar(item.id);
      setCalPlanId(res.plan_id);
      setShowCalDraft(true);
    } catch { /* non-fatal — button re-enables */ }
    finally { setResolving(false); }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!websiteId || !item.calendarItem) return;
    // Optimistic: recolour the card + calendar immediately, then persist.
    onStatusChange(item.id, newStatus);
    try {
      await updateCalendarItemStatus(websiteId, item.id, newStatus);
    } catch { /* non-fatal — override stays for this session */ }
  };

  const canGenerate = item.calendarItem || item.planItem?.topic_id;

  return (
    <div style={{
      background: 'var(--surface-mute)',
      border: `1px solid var(--surface-border)`,
      borderLeft: `3px solid ${dotColor}`,
      borderRadius: 10,
      padding: '12px 14px',
    }}>
      {/* Source badge + title */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginBottom: 8 }}>
        <span style={{
          flexShrink: 0,
          marginTop: 1,
          padding: '2px 7px', fontSize: 9, fontWeight: 700,
          color: src.textColor,
          background: src.bg,
          border: `1px solid ${src.border}`,
          borderRadius: 4,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
        }}>
          {src.label}
        </span>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-strong)', lineHeight: 1.4 }}>
          {item.title}
        </div>
      </div>

      {/* Meta row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
        {published && (
          <span style={{
            padding: '2px 8px', fontSize: 9, fontWeight: 700,
            color: '#fff', background: PUBLISHED_COLOR, borderRadius: 4,
            textTransform: 'uppercase', letterSpacing: '0.06em',
            display: 'inline-flex', alignItems: 'center', gap: 3,
          }}>
            <Check size={10} /> Published
          </span>
        )}
        {item.funnel_stage && (
          <MetaBadge label={item.funnel_stage} color="#60a5fa" />
        )}
        {item.calendarItem?.urgency && (
          <MetaBadge
            label={item.calendarItem.urgency.replace('_', ' ')}
            color={URGENCY_DOT[item.calendarItem.urgency] ?? '#94a3b8'}
          />
        )}
        {item.keyword && (
          <span style={{
            padding: '2px 7px', fontSize: 10, fontWeight: 600,
            background: '#16a34a12', color: '#4ade80', borderRadius: 4,
          }}>
            {item.keyword}
          </span>
        )}
        {item.keyword_difficulty != null && (
          <span style={{
            padding: '2px 7px', fontSize: 10, fontWeight: 700,
            color: KD_COLOR(item.keyword_difficulty),
            background: KD_COLOR(item.keyword_difficulty) + '22',
            borderRadius: 4,
          }}>
            KD {item.keyword_difficulty}
          </span>
        )}
        {item.search_volume != null && (
          <span style={{
            padding: '2px 7px', fontSize: 10,
            background: 'var(--surface)', color: 'var(--text-muted)', borderRadius: 4,
          }}>
            {item.search_volume >= 1000
              ? `${(item.search_volume / 1000).toFixed(1)}K`
              : item.search_volume} vol
          </span>
        )}
      </div>

      {/* Reason / rationale excerpt */}
      {item.calendarItem?.reason && (
        <p style={{
          margin: '0 0 10px', fontSize: 11,
          color: 'var(--text-muted)', lineHeight: 1.5,
        }}>
          {item.calendarItem.reason.slice(0, 110)}
          {item.calendarItem.reason.length > 110 ? '…' : ''}
        </p>
      )}
      {item.planItem?.rationale && (
        <p style={{
          margin: '0 0 10px', fontSize: 11,
          color: 'var(--text-muted)', lineHeight: 1.5, fontStyle: 'italic',
        }}>
          {item.planItem.rationale.slice(0, 110)}
          {item.planItem.rationale.length > 110 ? '…' : ''}
        </p>
      )}

      {/* Action bar */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button
          disabled={!canGenerate || resolving}
          onClick={handleGenerate}
          style={{
            flex: 1, padding: '7px 0', fontSize: 11, fontWeight: 700,
            background: draftReady
              ? 'linear-gradient(135deg,#15803d,#166534)'
              : !canGenerate
              ? 'var(--surface-mute)'
              : 'linear-gradient(135deg,#1d4ed8,#4f46e5)',
            color: canGenerate ? '#fff' : 'var(--text-muted)',
            border: 'none', borderRadius: 7,
            cursor: canGenerate && !resolving ? 'pointer' : 'not-allowed',
            opacity: resolving ? 0.7 : 1,
          }}
        >
          {resolving ? 'Starting…' : draftReady ? 'View Draft' : 'Generate Draft'}
        </button>

        {item.calendarItem && (
          <select
            value={status}
            onChange={e => handleStatusChange(e.target.value)}
            style={{
              fontSize: 10, padding: '5px 6px', borderRadius: 6,
              background: 'var(--surface)',
              border: '1px solid var(--surface-border)',
              color: 'var(--text-muted)', cursor: 'pointer',
            }}
          >
            <option value="planned">Planned</option>
            <option value="draft_ready">Draft Ready</option>
            <option value="published">Published</option>
          </select>
        )}
      </div>

      {/* Modals */}
      {showCalDraft && item.calendarItem && calPlanId && (
        <ArticleDraftModal
          planId={calPlanId}
          planTitle={item.title}
          onClose={() => setShowCalDraft(false)}
          onDraftReady={() => {
            localStorage.setItem(`cal_draft_${item.id}`, 'true');
            setDraftReady(true);
          }}
        />
      )}
      {showGapDraft && item.planItem?.topic_id && (
        <GapArticleDraftModal
          topicId={item.planItem.topic_id}
          topicTitle={item.title}
          onClose={() => setShowGapDraft(false)}
          onDraftReady={() => setDraftReady(true)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small primitives
// ---------------------------------------------------------------------------

function StatCard({ value, label, color, bg }: {
  value: number; label: string; color: string; bg: string;
}) {
  return (
    <div style={{
      background: bg,
      border: `1px solid ${color}33`,
      borderRadius: 12,
      padding: '14px 18px',
      display: 'flex', flexDirection: 'column', gap: 4,
    }}>
      <div style={{ fontSize: 26, fontWeight: 800, color, letterSpacing: '-0.03em', lineHeight: 1 }}>
        {value}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 }}>{label}</div>
    </div>
  );
}

function NavButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      style={{
        width: 32, height: 32, borderRadius: 8,
        background: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        color: 'var(--text-muted)',
        cursor: 'pointer', fontSize: 16,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      {label}
    </button>
  );
}

function MetaBadge({ label, color }: { label: string; color: string }) {
  return (
    <span style={{
      padding: '2px 7px', fontSize: 10, fontWeight: 600,
      color, background: color + '18', borderRadius: 4,
      textTransform: 'capitalize',
    }}>
      {label}
    </span>
  );
}

function LegendDot({ color, label, shape = 'fill' }: {
  color: string; label: string; shape?: 'fill' | 'ring';
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-muted)' }}>
      <div style={{
        width: 10, height: 10, borderRadius: '50%',
        background: shape === 'fill' ? color : 'transparent',
        border: shape === 'ring' ? `2px solid ${color}` : 'none',
        flexShrink: 0,
      }} />
      {label}
    </div>
  );
}

function EmptyState({ onRebuild, rebuilding }: { onRebuild: () => void; rebuilding: boolean }) {
  return (
    <div style={{
      padding: '56px 32px', textAlign: 'center',
      background: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: 14,
    }}>
      <CalendarDays size={40} strokeWidth={1.5} style={{ marginBottom: 16, color: 'var(--text-muted)' }} />
      <h3 style={{
        fontSize: 18, fontWeight: 700, color: 'var(--text-strong)',
        margin: '0 0 8px',
      }}>
        No Content Scheduled Yet
      </h3>
      <p style={{
        fontSize: 13, color: 'var(--text-muted)',
        maxWidth: 420, margin: '0 auto 24px', lineHeight: 1.6,
      }}>
        Run the SEO Strategy to generate your monthly content calendar.
        Strategy-driven pieces and gap-plan briefs will all appear here.
      </p>
      <button
        onClick={onRebuild}
        disabled={rebuilding}
        style={{
          padding: '10px 24px', fontSize: 13, fontWeight: 600,
          background: '#2563eb', color: '#fff',
          border: 'none', borderRadius: 8,
          cursor: rebuilding ? 'not-allowed' : 'pointer',
          opacity: rebuilding ? 0.6 : 1,
        }}
      >
        {rebuilding ? 'Rebuilding…' : 'Build Calendar from Strategy'}
      </button>
    </div>
  );
}
