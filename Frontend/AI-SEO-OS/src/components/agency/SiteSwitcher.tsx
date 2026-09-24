/**
 * SiteSwitcher — move between client sites without returning to the portfolio.
 *
 * An agency strategist works across several client sites in one sitting, so the
 * switcher lives in the topbar next to the stats rather than behind a
 * navigation step. Filterable because scanning 60 domains in a dropdown is
 * worse than typing three characters.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import type { OrgWebsite } from '../../lib/api';
import { shellTheme as T } from '../shell';

interface Props {
  websites: OrgWebsite[];
  activeId: string;
  onSelect: (websiteId: string) => void;
}

/** Above this many sites a plain list stops being scannable. */
const FILTER_THRESHOLD = 8;

export function SiteSwitcher({ websites, activeId, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  const active = websites.find(w => w.id === activeId);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return websites;
    return websites.filter(w => w.domain.toLowerCase().includes(q));
  }, [websites, query]);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => { setOpen(o => !o); setQuery(''); }}
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          background: T.surfaceSoft, border: `1px solid ${T.border}`,
          borderRadius: 7, padding: '6px 10px', cursor: 'pointer',
          color: T.textPrimary, fontSize: 12, fontWeight: 500,
          maxWidth: 240,
        }}
      >
        <span style={{
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {active?.domain ?? 'Select site'}
        </span>
        <ChevronDown size={13} style={{ flexShrink: 0, color: T.textMuted }} />
      </button>

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 6px)', right: 0,
          minWidth: 280, maxWidth: 360, zIndex: 50,
          background: 'var(--shell-bg-elevated)',
          border: `1px solid ${T.borderStrong}`,
          borderRadius: 9, boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
          overflow: 'hidden',
        }}>
          {websites.length > FILTER_THRESHOLD && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 7,
              padding: '9px 11px', borderBottom: `1px solid ${T.border}`,
            }}>
              <Search size={13} style={{ color: T.textMuted, flexShrink: 0 }} />
              <input
                autoFocus
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Filter sites…"
                style={{
                  flex: 1, background: 'transparent', border: 'none',
                  outline: 'none', color: T.textPrimary, fontSize: 12,
                }}
              />
            </div>
          )}

          <div style={{ maxHeight: 320, overflowY: 'auto' }}>
            {filtered.length === 0 && (
              <div style={{ padding: '14px 12px', fontSize: 12, color: T.textMuted }}>
                No sites match “{query}”.
              </div>
            )}
            {filtered.map(site => {
              const isActive = site.id === activeId;
              return (
                <div
                  key={site.id}
                  onClick={() => { onSelect(site.id); setOpen(false); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '9px 12px', cursor: 'pointer', fontSize: 12,
                    color: isActive ? T.green : T.textPrimary,
                    fontWeight: isActive ? 600 : 400,
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = T.surfaceHover)}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                >
                  <span style={{ width: 13, flexShrink: 0 }}>
                    {isActive && <Check size={13} />}
                  </span>
                  <span style={{
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {site.domain}
                  </span>
                  {site.is_pitch && (
                    <span style={{
                      marginLeft: 'auto', fontSize: 9, fontWeight: 700,
                      letterSpacing: '0.06em', textTransform: 'uppercase',
                      padding: '2px 5px', borderRadius: 4,
                      background: T.greenSoft, color: T.green, flexShrink: 0,
                    }}>
                      Pitch
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
