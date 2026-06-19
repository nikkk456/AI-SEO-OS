/**
 * OverviewTab — the admin's at-a-glance command center.
 *
 * Surfaces the metrics that actually matter to run the business: how many users
 * exist and how they split across plans + subscription status, how many are
 * paying/active, the 30-day signup trend, and the crawl→analyse→strategy
 * pipeline funnel. Charts are lightweight inline SVG/CSS (no chart dependency)
 * and theme via the shared surface/accent tokens for dark + light.
 */
import { useEffect, useState } from 'react';
import { Users, BadgeCheck, Globe, FileText } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { getAdminStats, type AdminStats } from '../../../lib/adminApi';
import { LogoLoader } from '../../LogoLoader';

// ---------------------------------------------------------------------------
// Tier / status display config
// ---------------------------------------------------------------------------

const TIER_META: { key: string; label: string; color: string }[] = [
  { key: 'free',    label: 'Free',    color: 'var(--text-muted)' },
  { key: 'audit',   label: 'Audit',   color: 'var(--accent-info-text)' },
  { key: 'starter', label: 'Starter', color: 'var(--accent-teal-text)' },
  { key: 'pro',     label: 'Growth',  color: 'var(--shell-green)' },
  { key: 'agency',  label: 'PRO',     color: 'var(--accent-ai-text)' },
];

const STATUS_META: { key: string; label: string; color: string }[] = [
  { key: 'active',          label: 'Active',         color: 'var(--accent-success-text)' },
  { key: 'pending_payment', label: 'Pending payment', color: 'var(--accent-warning-text)' },
  { key: 'past_due',        label: 'Past due',       color: 'var(--accent-orange-text)' },
  { key: 'cancelled',       label: 'Cancelled',      color: 'var(--accent-danger-text)' },
];

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

function Card({ title, sub, children, span }: {
  title?: string; sub?: string; children: React.ReactNode; span?: number;
}) {
  return (
    <div style={{
      gridColumn: span ? `span ${span}` : undefined,
      backgroundColor: 'var(--surface)', border: '1px solid var(--surface-border)',
      borderRadius: 14, padding: '20px 22px',
    }}>
      {title && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)' }}>{title}</div>
          {sub && <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 2 }}>{sub}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, sub }: {
  icon: LucideIcon; label: string; value: number; sub: string;
}) {
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
          {label}
        </span>
        <span style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 32, height: 32, borderRadius: 9,
          backgroundColor: 'var(--shell-green-soft)', color: 'var(--shell-green)',
        }}>
          <Icon size={17} />
        </span>
      </div>
      <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--text-strong)', lineHeight: 1.1 }}>
        {value.toLocaleString()}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>{sub}</div>
    </Card>
  );
}

function BarRow({ label, value, total, color }: {
  label: string; value: number; total: number; color: string;
}) {
  const pct = total > 0 ? (value / total) * 100 : 0;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 5 }}>
        <span style={{ fontSize: 12.5, color: 'var(--text-default)', fontWeight: 600 }}>{label}</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {value.toLocaleString()} <span style={{ color: 'var(--text-faint)' }}>· {pct.toFixed(0)}%</span>
        </span>
      </div>
      <div style={{ height: 8, borderRadius: 99, backgroundColor: 'var(--surface-mute)', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', borderRadius: 99, backgroundColor: color, transition: 'width 0.3s' }} />
      </div>
    </div>
  );
}

function Sparkline({ data }: { data: { date: string; count: number }[] }) {
  const w = 600, h = 90, pad = 4;
  const max = Math.max(1, ...data.map(d => d.count));
  const n = data.length;
  const x = (i: number) => pad + (i * (w - 2 * pad)) / Math.max(1, n - 1);
  const y = (v: number) => h - pad - (v / max) * (h - 2 * pad);
  const line = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(d.count).toFixed(1)}`).join(' ');
  const area = `${line} L ${x(n - 1).toFixed(1)} ${h - pad} L ${x(0).toFixed(1)} ${h - pad} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width: '100%', height: 90, display: 'block' }}>
      <defs>
        <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--shell-green)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--shell-green)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#spark)" />
      <path d={line} fill="none" stroke="var(--shell-green)" strokeWidth="2"
        strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function FunnelRow({ label, value, top, color }: {
  label: string; value: number; top: number; color: string;
}) {
  const pct = top > 0 ? (value / top) * 100 : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
      <span style={{ width: 96, fontSize: 12.5, color: 'var(--text-default)', fontWeight: 600, flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, height: 26, borderRadius: 7, backgroundColor: 'var(--surface-mute)', overflow: 'hidden', position: 'relative' }}>
        <div style={{
          width: `${Math.max(pct, value > 0 ? 6 : 0)}%`, height: '100%', borderRadius: 7,
          background: color, transition: 'width 0.3s',
          display: 'flex', alignItems: 'center', paddingLeft: 10,
        }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--on-green)' }}>{value.toLocaleString()}</span>
        </div>
      </div>
      <span style={{ width: 42, fontSize: 12, color: 'var(--text-muted)', textAlign: 'right', flexShrink: 0 }}>
        {pct.toFixed(0)}%
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tab
// ---------------------------------------------------------------------------

export function OverviewTab() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAdminStats().then(setStats).catch(() => setError('Could not load platform stats.'));
  }, []);

  if (error) {
    return (
      <div style={{
        padding: '14px 18px', borderRadius: 10, fontSize: 13.5,
        backgroundColor: 'var(--accent-danger-bg)', border: '1px solid var(--accent-danger-border)',
        color: 'var(--accent-danger-text)',
      }}>
        {error}
      </div>
    );
  }
  if (!stats) {
    return (
      <div style={{ padding: 60, display: 'flex', justifyContent: 'center' }}>
        <LogoLoader size={44} label="Loading stats…" />
      </div>
    );
  }

  const { users, pipeline, content } = stats;
  const paidActive = (users.by_tier.audit ?? 0) + (users.by_tier.starter ?? 0)
    + (users.by_tier.pro ?? 0) + (users.by_tier.agency ?? 0);

  return (
    <div>
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800, color: 'var(--text-strong)' }}>
          Platform overview
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
          Users, revenue mix and pipeline health across the whole system.
        </p>
      </div>

      {/* KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 16 }}>
        <KpiCard icon={Users}      label="Total users"   value={users.total}        sub={`${users.new_30d} new in 30 days`} />
        <KpiCard icon={BadgeCheck} label="Active subs"   value={users.active}        sub={`${paidActive} on paid plans`} />
        <KpiCard icon={Globe}      label="Websites"      value={pipeline.websites}   sub={`${pipeline.crawled} crawled`} />
        <KpiCard icon={FileText}   label="Pages crawled" value={content.pages}       sub={`${content.entities.toLocaleString()} entities`} />
      </div>

      {/* Plan + status breakdowns */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginBottom: 16 }}>
        <Card title="Users by plan" sub="Effective tier (paid only while the subscription is active)">
          {TIER_META.map(t => (
            <BarRow key={t.key} label={t.label} value={users.by_tier[t.key] ?? 0} total={users.total} color={t.color} />
          ))}
        </Card>

        <Card title="Subscription status" sub="Billing state across all accounts">
          {STATUS_META.map(s => (
            <BarRow key={s.key} label={s.label} value={users.by_status[s.key] ?? 0} total={users.total} color={s.color} />
          ))}
        </Card>
      </div>

      {/* Signup trend */}
      <div style={{ marginBottom: 16 }}>
        <Card title="New signups" sub="Accounts created per day · last 30 days">
          <Sparkline data={users.signups_daily} />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 11.5, color: 'var(--text-faint)' }}>
            <span>{users.signups_daily[0]?.date ?? ''}</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{users.new_30d} total</span>
            <span>{users.signups_daily[users.signups_daily.length - 1]?.date ?? ''}</span>
          </div>
        </Card>
      </div>

      {/* Pipeline funnel */}
      <Card title="Pipeline funnel" sub="How far websites progress through crawl → analysis → strategy">
        <FunnelRow label="Registered" value={pipeline.websites} top={pipeline.websites} color="var(--accent-info-text)" />
        <FunnelRow label="Crawled"    value={pipeline.crawled}  top={pipeline.websites} color="var(--accent-teal-text)" />
        <FunnelRow label="Analyzed"   value={pipeline.analyzed} top={pipeline.websites} color="var(--shell-green)" />
        <FunnelRow label="Strategy"   value={pipeline.strategy} top={pipeline.websites} color="var(--accent-ai-text)" />
      </Card>
    </div>
  );
}
