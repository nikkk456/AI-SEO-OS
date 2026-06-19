/**
 * WebsitesTab — searchable grid of every registered website.
 *
 * Migrated from the old AdminOverviewPage's hardcoded-dark grid and re-themed
 * with the shared surface/text tokens so it works in dark + light. Clicking a
 * card opens the website-detail inspection page.
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, ArrowRight, Search } from 'lucide-react';
import { listAllWebsites, type AdminWebsiteStat, type AdminTier } from '../../../lib/adminApi';
import { LogoLoader } from '../../LogoLoader';

// Plan badge styling per effective tier. `bg`/`border`/`text` are accent tokens
// so the badges read in both dark and light themes.
const TIER_META: Record<AdminTier, { label: string; bg: string; border: string; text: string }> = {
  free:    { label: 'Free',    bg: 'var(--surface-mute)',        border: 'var(--surface-border)',        text: 'var(--text-muted)' },
  audit:   { label: 'Audit',   bg: 'var(--accent-info-bg)',      border: 'var(--accent-info-border)',    text: 'var(--accent-info-text)' },
  starter: { label: 'Starter', bg: 'var(--accent-teal-bg)',      border: 'var(--accent-teal-border)',    text: 'var(--accent-teal-text)' },
  pro:     { label: 'Growth',  bg: 'var(--shell-green-soft)',    border: 'var(--accent-success-border)', text: 'var(--shell-green)' },
  agency:  { label: 'PRO',     bg: 'var(--accent-ai-bg)',        border: 'var(--accent-ai-border)',      text: 'var(--accent-ai-text)' },
};

const TIER_ORDER: AdminTier[] = ['free', 'audit', 'starter', 'pro', 'agency'];

function PlanBadge({ tier }: { tier: AdminTier }) {
  const m = TIER_META[tier] ?? TIER_META.free;
  return (
    <span style={{
      fontSize: 10.5, fontWeight: 700, letterSpacing: '0.03em', textTransform: 'uppercase',
      padding: '2px 8px', borderRadius: 99, flexShrink: 0,
      backgroundColor: m.bg, border: `1px solid ${m.border}`, color: m.text,
    }}>
      {m.label}
    </span>
  );
}

function FilterChip({ label, count, active, accent, onClick }: {
  label: string; count: number; active: boolean; accent?: string; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 7,
        padding: '6px 12px', fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
        borderRadius: 99, fontFamily: 'inherit',
        backgroundColor: active ? 'var(--shell-green-soft)' : 'var(--surface)',
        border: `1px solid ${active ? 'var(--shell-green)' : 'var(--surface-border)'}`,
        color: active ? 'var(--shell-green)' : (accent ?? 'var(--text-default)'),
        transition: 'background 0.15s, border-color 0.15s',
      }}
    >
      {label}
      <span style={{
        fontSize: 11, fontWeight: 700, padding: '0 6px', borderRadius: 99, minWidth: 18, textAlign: 'center',
        backgroundColor: active ? 'var(--shell-green-softer)' : 'var(--surface-mute)',
        color: active ? 'var(--shell-green)' : 'var(--text-muted)',
      }}>
        {count}
      </span>
    </button>
  );
}

function Pill({ label, value }: { label: string; value: string | number }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      padding: '3px 9px', fontSize: 11, fontWeight: 600,
      backgroundColor: 'var(--surface-mute)', border: '1px solid var(--surface-border)',
      borderRadius: 99, color: 'var(--text-muted)',
    }}>
      {label}: {value}
    </span>
  );
}

function WebsiteCard({ site, onClick }: { site: AdminWebsiteStat; onClick: () => void }) {
  const { stats } = site;
  const scoreColor = stats.audit_score == null ? 'var(--text-faint)'
    : stats.audit_score >= 80 ? 'var(--accent-success-text)'
    : stats.audit_score >= 50 ? 'var(--accent-warning-text)'
    : 'var(--accent-danger-text)';

  return (
    <div
      onClick={onClick}
      style={{
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 14,
        padding: '22px 22px 18px',
        cursor: 'pointer',
        transition: 'border-color 0.2s',
      }}
      onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--shell-green)')}
      onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--surface-border)')}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
          {site.domain}
        </span>
        <PlanBadge tier={site.user.tier} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {site.user.company_name} · {site.user.email}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        <Pill label="Pages" value={stats.pages_crawled} />
        <Pill label="Entities" value={stats.entities} />
        {stats.analyzed && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 9px', fontSize: 11, fontWeight: 700, backgroundColor: 'var(--accent-success-bg)', border: '1px solid var(--accent-success-border)', borderRadius: 99, color: 'var(--accent-success-text)' }}>
            <Check size={12} /> Analyzed
          </span>
        )}
        {stats.phase3_done && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 9px', fontSize: 11, fontWeight: 700, backgroundColor: 'var(--accent-ai-bg)', border: '1px solid var(--accent-ai-border)', borderRadius: 99, color: 'var(--accent-ai-text)' }}>
            <Check size={12} /> Phase 3
          </span>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {stats.audit_score != null ? (
          <span style={{ fontSize: 13, fontWeight: 700, color: scoreColor }}>
            SEO {stats.audit_score} <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-faint)' }}>/ {stats.audit_pages} pages</span>
          </span>
        ) : (
          <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>No audit yet</span>
        )}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--shell-green)', fontWeight: 600 }}>
          View <ArrowRight size={13} />
        </span>
      </div>
    </div>
  );
}

export function WebsitesTab({ onOpen, onUnauthorized }: {
  onOpen: (id: string) => void;
  onUnauthorized: () => void;
}) {
  const [sites, setSites] = useState<AdminWebsiteStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<AdminTier | 'all'>('all');

  useEffect(() => {
    listAllWebsites()
      .then(r => setSites(r.websites))
      .catch(err => {
        if (err instanceof Error && err.message === 'UNAUTHORIZED') onUnauthorized();
        else setError('Failed to load websites');
      })
      .finally(() => setLoading(false));
  }, [onUnauthorized]);

  // Count websites per tier for the filter chips (from the full, search-agnostic set).
  const tierCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const s of sites) c[s.user.tier] = (c[s.user.tier] ?? 0) + 1;
    return c;
  }, [sites]);

  const q = search.toLowerCase();
  const filtered = sites.filter(s =>
    (tierFilter === 'all' || s.user.tier === tierFilter) &&
    (s.domain.toLowerCase().includes(q) ||
      s.user.company_name.toLowerCase().includes(q) ||
      s.user.email.toLowerCase().includes(q))
  );

  return (
    <div>
      <div style={{ marginBottom: 18 }}>
        <h1 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800, color: 'var(--text-strong)' }}>
          Registered websites
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
          {sites.length} website{sites.length !== 1 ? 's' : ''}, newest first. Open one to inspect its full pipeline.
        </p>
      </div>

      <div style={{ position: 'relative', maxWidth: 420, marginBottom: 14 }}>
        <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)' }} />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by domain, company or email…"
          style={{
            width: '100%', padding: '10px 14px 10px 34px', fontSize: 14,
            backgroundColor: 'var(--surface)', border: '1px solid var(--surface-border)',
            borderRadius: 8, color: 'var(--text-strong)', outline: 'none', boxSizing: 'border-box',
          }}
        />
      </div>

      {/* Plan filter chips */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 22 }}>
        <FilterChip label="All plans" count={sites.length} active={tierFilter === 'all'} onClick={() => setTierFilter('all')} />
        {TIER_ORDER.map(t => (
          <FilterChip
            key={t}
            label={TIER_META[t].label}
            count={tierCounts[t] ?? 0}
            active={tierFilter === t}
            accent={TIER_META[t].text}
            onClick={() => setTierFilter(t)}
          />
        ))}
      </div>

      {loading && (
        <div style={{ padding: 60, display: 'flex', justifyContent: 'center' }}>
          <LogoLoader size={44} label="Loading websites…" />
        </div>
      )}

      {error && (
        <div style={{
          padding: '14px 18px', borderRadius: 10, fontSize: 14,
          backgroundColor: 'var(--accent-danger-bg)', border: '1px solid var(--accent-danger-border)',
          color: 'var(--accent-danger-text)',
        }}>
          {error}
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div style={{ padding: 60, textAlign: 'center', color: 'var(--text-faint)', fontSize: 15 }}>
          {search || tierFilter !== 'all' ? 'No websites match your filters.' : 'No websites registered yet.'}
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
          {filtered.map(site => (
            <WebsiteCard key={site.id} site={site} onClick={() => onOpen(site.id)} />
          ))}
        </div>
      )}
    </div>
  );
}
