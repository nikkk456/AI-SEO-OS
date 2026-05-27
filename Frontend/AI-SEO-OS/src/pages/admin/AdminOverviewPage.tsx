import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { listAllWebsites, type AdminWebsiteStat } from '../../lib/adminApi';

// ---------------------------------------------------------------------------
// Shared admin shell styles
// ---------------------------------------------------------------------------

export const adminShell = {
  page: {
    minHeight: '100vh',
    backgroundColor: '#080808',
    fontFamily: 'system-ui, sans-serif',
    color: '#fff',
  } as React.CSSProperties,
  nav: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 28px',
    height: 60,
    borderBottom: '1px solid rgba(255,255,255,0.07)',
    backgroundColor: '#080808',
    position: 'sticky' as const,
    top: 0,
    zIndex: 100,
  } as React.CSSProperties,
  navBrand: {
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: '0.1em',
    textTransform: 'uppercase' as const,
    color: '#00d97e',
  },
  navRight: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
  } as React.CSSProperties,
  navBtn: {
    padding: '6px 14px',
    fontSize: 12,
    fontWeight: 600,
    backgroundColor: 'transparent',
    color: 'rgba(255,255,255,0.45)',
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: 6,
    cursor: 'pointer',
  } as React.CSSProperties,
  body: {
    maxWidth: 1200,
    margin: '0 auto',
    padding: '32px 24px',
  } as React.CSSProperties,
};

// ---------------------------------------------------------------------------
// Stat pill inside a card
// ---------------------------------------------------------------------------

function Pill({ label, value, color = 'rgba(255,255,255,0.5)' }: { label: string; value: string | number; color?: string }) {
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      padding: '3px 9px',
      fontSize: 11,
      fontWeight: 600,
      backgroundColor: 'rgba(255,255,255,0.05)',
      border: '1px solid rgba(255,255,255,0.08)',
      borderRadius: 99,
      color,
    }}>
      {label}: {value}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Website card
// ---------------------------------------------------------------------------

function WebsiteCard({ site, onClick }: { site: AdminWebsiteStat; onClick: () => void }) {
  const { stats } = site;
  const scoreColor = stats.audit_score == null ? 'rgba(255,255,255,0.3)'
    : stats.audit_score >= 80 ? '#00d97e'
    : stats.audit_score >= 50 ? '#f59e0b'
    : '#f87171';

  return (
    <div
      onClick={onClick}
      style={{
        backgroundColor: '#111',
        border: '1px solid rgba(255,255,255,0.07)',
        borderRadius: 14,
        padding: '22px 22px 18px',
        cursor: 'pointer',
        transition: 'border-color 0.2s',
      }}
      onMouseEnter={e => (e.currentTarget.style.borderColor = 'rgba(0,217,126,0.3)')}
      onMouseLeave={e => (e.currentTarget.style.borderColor = 'rgba(255,255,255,0.07)')}
    >
      {/* Domain */}
      <div style={{ fontSize: 15, fontWeight: 700, color: '#fff', marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {site.domain}
      </div>
      {/* Company / email */}
      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginBottom: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {site.user.company_name} · {site.user.email}
      </div>

      {/* Pipeline badges */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        <Pill label="Pages" value={stats.pages_crawled} />
        <Pill label="Entities" value={stats.entities} />
        {stats.analyzed && (
          <span style={{ padding: '3px 9px', fontSize: 11, fontWeight: 700, backgroundColor: 'rgba(0,217,126,0.1)', border: '1px solid rgba(0,217,126,0.25)', borderRadius: 99, color: '#00d97e' }}>
            ✓ Analyzed
          </span>
        )}
        {stats.phase3_done && (
          <span style={{ padding: '3px 9px', fontSize: 11, fontWeight: 700, backgroundColor: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.25)', borderRadius: 99, color: '#a78bfa' }}>
            ✓ Phase 3
          </span>
        )}
      </div>

      {/* Footer row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {stats.audit_score != null ? (
          <span style={{ fontSize: 13, fontWeight: 700, color: scoreColor }}>
            SEO {stats.audit_score} <span style={{ fontSize: 11, fontWeight: 400, color: 'rgba(255,255,255,0.3)' }}>/ {stats.audit_pages} pages</span>
          </span>
        ) : (
          <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.25)' }}>No audit yet</span>
        )}
        <span style={{ fontSize: 12, color: '#00d97e', fontWeight: 600 }}>View →</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Overview page
// ---------------------------------------------------------------------------

export default function AdminOverviewPage() {
  const navigate = useNavigate();
  const { handleAdminLogout } = useAdminAuth();
  const [sites, setSites] = useState<AdminWebsiteStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    listAllWebsites()
      .then(r => setSites(r.websites))
      .catch(err => {
        if (err instanceof Error && err.message === 'UNAUTHORIZED') {
          handleAdminLogout();
          navigate('/admin', { replace: true });
        } else {
          setError('Failed to load websites');
        }
      })
      .finally(() => setLoading(false));
  }, [handleAdminLogout, navigate]);

  const filtered = sites.filter(s =>
    s.domain.toLowerCase().includes(search.toLowerCase()) ||
    s.user.company_name.toLowerCase().includes(search.toLowerCase()) ||
    s.user.email.toLowerCase().includes(search.toLowerCase())
  );

  const handleLogout = () => {
    handleAdminLogout();
    navigate('/admin', { replace: true });
  };

  return (
    <div style={adminShell.page}>
      {/* Nav */}
      <nav style={adminShell.nav}>
        <div style={adminShell.navBrand}>AI SEO OS · Admin</div>
        <div style={adminShell.navRight}>
          <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.3)' }}>
            {sites.length} website{sites.length !== 1 ? 's' : ''}
          </span>
          <button style={adminShell.navBtn} onClick={handleLogout}>Sign out</button>
        </div>
      </nav>

      {/* Body */}
      <div style={adminShell.body}>
        {/* Header */}
        <div style={{ marginBottom: 28 }}>
          <h1 style={{ margin: '0 0 6px', fontSize: 26, fontWeight: 800, color: '#fff' }}>
            Registered Websites
          </h1>
          <p style={{ margin: 0, fontSize: 14, color: 'rgba(255,255,255,0.4)' }}>
            All websites in the system, sorted by most recent registration.
          </p>
        </div>

        {/* Search */}
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by domain, company or email…"
          style={{
            width: '100%',
            maxWidth: 420,
            padding: '10px 14px',
            fontSize: 14,
            backgroundColor: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 8,
            color: '#fff',
            outline: 'none',
            boxSizing: 'border-box',
            marginBottom: 24,
          }}
        />

        {/* States */}
        {loading && (
          <div style={{ padding: 60, textAlign: 'center', color: 'rgba(255,255,255,0.35)' }}>
            <div style={{ fontSize: 32, marginBottom: 10 }}>⏳</div>
            Loading websites…
          </div>
        )}

        {error && (
          <div style={{ padding: '14px 18px', backgroundColor: 'rgba(220,38,38,0.12)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 10, color: '#f87171', fontSize: 14 }}>
            {error}
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div style={{ padding: 60, textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: 15 }}>
            {search ? 'No websites match your search.' : 'No websites registered yet.'}
          </div>
        )}

        {/* Grid */}
        {!loading && !error && filtered.length > 0 && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
            gap: 16,
          }}>
            {filtered.map(site => (
              <WebsiteCard
                key={site.id}
                site={site}
                onClick={() => navigate(`/admin/websites/${site.id}`)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

import type React from 'react';
