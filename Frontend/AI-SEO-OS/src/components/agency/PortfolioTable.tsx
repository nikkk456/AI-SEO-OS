/**
 * PortfolioTable — every client site on one screen.
 *
 * Sortable by whatever the agency cares about today, because "where do I put
 * my team this morning?" is a different question on different days: sometimes
 * it's the worst scores, sometimes the biggest drops, sometimes the stalest
 * crawls.
 *
 * Styling uses ONLY the existing shell tokens (--shell-* / --surface-*) so the
 * agency screens are visibly the same product as the single-site dashboard,
 * and so white-labelling (Phase 6) re-themes them for free by overriding the
 * accent variables. No new colours. See AGENCY_MODE_BUILD_PLAN.md §17 rule 4.
 */
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Minus } from 'lucide-react';
import type { PortfolioSite } from '../../lib/api';
import { shellTheme as T } from '../shell';

type SortKey = 'domain' | 'client' | 'aeo_score' | 'score_delta' | 'open_gaps' | 'last_crawled_at';
type SortDir = 'asc' | 'desc';

interface Props {
  sites: PortfolioSite[];
  onOpen: (websiteId: string) => void;
}

/** Score → the same four bands the single-site dashboard uses. */
function scoreColor(score: number | null): string {
  if (score === null) return 'var(--text-faint)';
  if (score >= 80) return T.green;
  if (score >= 55) return 'var(--accent-warn-text, #fbbf24)';
  if (score >= 30) return 'var(--accent-danger-text, #fca5a5)';
  return T.danger;
}

function relativeDays(iso: string | null): string {
  if (!iso) return '—';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

export function PortfolioTable({ sites, onOpen }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('aeo_score');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const sorted = useMemo(() => {
    const rows = [...sites];
    rows.sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      switch (sortKey) {
        case 'domain':
          return a.domain.localeCompare(b.domain) * dir;
        case 'client':
          return (a.client_name || '').localeCompare(b.client_name || '') * dir;
        case 'last_crawled_at':
          return ((a.last_crawled_at || '').localeCompare(b.last_crawled_at || '')) * dir;
        default: {
          // Nulls always sort last regardless of direction — an unanalysed site
          // is not "the worst score", it's an absence of one.
          const av = a[sortKey] as number | null;
          const bv = b[sortKey] as number | null;
          if (av === null && bv === null) return 0;
          if (av === null) return 1;
          if (bv === null) return -1;
          return (av - bv) * dir;
        }
      }
    });
    return rows;
  }, [sites, sortKey, sortDir]);

  function toggle(key: SortKey) {
    if (key === sortKey) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir(key === 'domain' || key === 'client' ? 'asc' : 'asc'); }
  }

  const th: React.CSSProperties = {
    textAlign: 'left', padding: '10px 14px', fontSize: 11,
    fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase',
    color: 'var(--text-muted)', cursor: 'pointer', userSelect: 'none',
    whiteSpace: 'nowrap',
  };
  const td: React.CSSProperties = {
    padding: '12px 14px', fontSize: 13, color: 'var(--text-default)',
    borderTop: '1px solid var(--surface-border)', whiteSpace: 'nowrap',
  };

  function Header({ k, label, align = 'left' }: { k: SortKey; label: string; align?: 'left' | 'right' }) {
    const active = sortKey === k;
    return (
      <th style={{ ...th, textAlign: align }} onClick={() => toggle(k)}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {label}
          {active && (sortDir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
        </span>
      </th>
    );
  }

  if (!sites.length) {
    return (
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--surface-border)',
        borderRadius: 10, padding: '48px 24px', textAlign: 'center',
        color: 'var(--text-muted)', fontSize: 13,
      }}>
        No client sites yet. Add one to start tracking it.
      </div>
    );
  }

  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--surface-border)',
      borderRadius: 10, overflow: 'hidden',
    }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 880 }}>
          <thead style={{ background: 'var(--surface-soft)' }}>
            <tr>
              <Header k="client" label="Client" />
              <Header k="domain" label="Site" />
              <Header k="aeo_score" label="AEO" align="right" />
              <Header k="score_delta" label="30d" align="right" />
              <th style={{ ...th, cursor: 'default', textAlign: 'right' }}>AI Visibility</th>
              <Header k="open_gaps" label="Gaps" align="right" />
              <Header k="last_crawled_at" label="Last crawl" align="right" />
            </tr>
          </thead>
          <tbody>
            {sorted.map(site => (
              <tr
                key={site.website_id}
                onClick={() => onOpen(site.website_id)}
                style={{ cursor: 'pointer' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-2)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <td style={{ ...td, color: 'var(--text-muted)' }}>
                  {site.client_name || '—'}
                </td>
                <td style={{ ...td, color: 'var(--text-strong)', fontWeight: 500 }}>
                  {site.domain}
                  {site.is_pitch && (
                    <span style={{
                      marginLeft: 8, fontSize: 10, fontWeight: 700,
                      letterSpacing: '0.06em', textTransform: 'uppercase',
                      padding: '2px 6px', borderRadius: 4,
                      background: T.greenSoft, color: T.green,
                    }}>
                      Pitch
                    </span>
                  )}
                </td>
                <td style={{ ...td, textAlign: 'right', fontWeight: 600, color: scoreColor(site.aeo_score) }}>
                  {site.aeo_score !== null
                    ? site.aeo_score.toFixed(0)
                    : <AnalysisChip analysis={site.analysis} />}
                </td>
                <td style={{ ...td, textAlign: 'right' }}>
                  <Delta value={site.score_delta} />
                </td>
                <td style={{ ...td, textAlign: 'right', color: 'var(--text-muted)' }}>
                  {site.ai_visibility.total
                    ? `${site.ai_visibility.cited}/${site.ai_visibility.total}`
                    : '—'}
                </td>
                <td style={{ ...td, textAlign: 'right' }}>{site.open_gaps || '—'}</td>
                <td style={{ ...td, textAlign: 'right', color: 'var(--text-muted)' }}>
                  {site.crawl_status === 'failed'
                    ? <span style={{ color: T.danger }}>failed</span>
                    : relativeDays(site.last_crawled_at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Delta({ value }: { value: number | null }) {
  if (value === null) {
    return <span style={{ color: 'var(--text-faint)' }}>—</span>;
  }
  if (Math.abs(value) < 0.05) {
    return (
      <span style={{ color: 'var(--text-faint)', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
        <Minus size={11} /> 0
      </span>
    );
  }
  const up = value > 0;
  return (
    <span style={{
      color: up ? T.green : T.danger,
      display: 'inline-flex', alignItems: 'center', gap: 2, fontWeight: 600,
    }}>
      {up ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
      {Math.abs(value).toFixed(1)}
    </span>
  );
}


/**
 * What is happening to a site that has no score yet.
 *
 * A blank cell cannot distinguish "we are working on it" from "something
 * broke", which is the first question an agency asks after adding a client.
 */
function AnalysisChip({ analysis }: { analysis: PortfolioSite['analysis'] }) {
  const { state, stages_done, stages_total } = analysis;

  if (state === 'failed') {
    return <span style={{ fontSize: 11, fontWeight: 600, color: T.danger }}>failed</span>;
  }
  if (state === 'not_started') {
    return <span style={{ color: 'var(--text-faint)' }}>—</span>;
  }

  const label =
    state === 'queued' ? 'queued'
    : state === 'crawling' ? 'crawling'
    : `analysing ${stages_done}/${stages_total}`;

  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      fontSize: 11, fontWeight: 600, color: T.green, whiteSpace: 'nowrap',
    }}>
      <Loader2 size={11} style={{ animation: 'opsyra-spin 1s linear infinite' }} />
      {label}
    </span>
  );
}
