/**
 * AgencyPage — the portfolio home screen for a multi-client organization.
 *
 * Deliberately built from the SAME shell as the single-site dashboard
 * (DashboardShell + Sidebar + ContentTopbar + shellTheme). An agency opening
 * this should recognise the product instantly, and Phase 6's white-labelling
 * re-themes it for free because every colour here resolves through the shared
 * accent variables. See AGENCY_MODE_BUILD_PLAN.md §17 rule 4.
 *
 * Clicking any site opens the existing dashboard scoped to it — the per-site
 * experience is not rebuilt, just addressed by id.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, LayoutGrid, Users } from 'lucide-react';

import { useAuth } from '../contexts/AuthContext';
import {
  getAgencyClients, getPortfolio,
  type AgencyClient, type PortfolioResponse,
} from '../lib/api';
import {
  DashboardShell, SidebarAccountMenu, ThemeToggle, shellTheme as T,
  type SidebarTab,
} from '../components/shell';
import { planByTier } from '../lib/plans';
import { PortfolioTable } from '../components/agency/PortfolioTable';
import { AttentionFeed } from '../components/agency/AttentionFeed';
import { TeamTab } from '../components/agency/TeamTab';
import { OrgSwitcher } from '../components/agency/OrgSwitcher';

/** Public plan name for the sidebar badge (falls back to the raw id). */
function planLabel(tier: string | null | undefined): string {
  if (!tier) return 'Free';
  return planByTier(tier)?.name ?? tier;
}

type AgencyTab = 'portfolio' | 'clients' | 'team';

const TAB_TITLES: Record<AgencyTab, string> = {
  portfolio: 'Portfolio',
  clients: 'Clients',
  team: 'Team',
};

export default function AgencyPage() {
  const navigate = useNavigate();
  const { currentUser, org, handleLogout } = useAuth();

  const [activeTab, setActiveTab] = useState<AgencyTab>('portfolio');
  const [portfolio, setPortfolio] = useState<PortfolioResponse | null>(null);
  const [clients, setClients] = useState<AgencyClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getPortfolio()
      .then(data => { if (!cancelled) { setPortfolio(data); setError(null); } })
      .catch(err => { if (!cancelled) setError(err?.message || 'Failed to load portfolio'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    // Client folders are needed by the invite dialog (a client viewer must be
    // scoped to one), so they load alongside the portfolio rather than on tab
    // switch — it avoids an empty dropdown on first open.
    getAgencyClients()
      .then(d => { if (!cancelled) setClients(d.clients); })
      .catch(() => { /* non-fatal: the invite dialog explains the empty case */ });

    return () => { cancelled = true; };
  }, []);

  const openSite = useCallback(
    (websiteId: string) => navigate(`/agency/site/${websiteId}`),
    [navigate],
  );

  const totals = portfolio?.totals;
  const siteCap = portfolio?.limits.websites;

  const tabs: ReadonlyArray<SidebarTab<AgencyTab>> = [
    { key: 'portfolio', label: 'Portfolio', icon: <LayoutGrid size={14} />,
      badge: totals?.needs_attention || undefined },
    { key: 'clients', label: 'Clients', icon: <Building2 size={14} /> },
    { key: 'team', label: 'Team', icon: <Users size={14} /> },
  ];

  return (
    <DashboardShell<AgencyTab>
      brand="OPSYRA"
      brandSubtitle={org?.name}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      breadcrumb={[{ label: org?.name || 'Agency' }, { label: TAB_TITLES[activeTab] }]}
      topbarRight={<ThemeToggle />}
      footer={
        <>
        {/* Only renders when the person belongs to more than one workspace. */}
        <OrgSwitcher />
        <SidebarAccountMenu
          companyName={org?.name || currentUser?.company_name || 'Agency'}
          planLabel={planLabel(org?.plan_tier)}
          planActive={org?.subscription_status === 'active'}
          onUpgrade={() => navigate('/pricing')}
          contactHref="/contact"
          onSignOut={handleLogout}
        />
        </>
      }
      loading={loading}
      loadingMessage="Loading your client portfolio…"
      error={error}
    >
      {activeTab === 'portfolio' && portfolio && (
        <div style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <StatStrip totals={portfolio.totals} siteCap={siteCap} />
          <AttentionFeed alerts={portfolio.alerts} onOpen={openSite} />
          <PortfolioTable sites={portfolio.sites} onOpen={openSite} />
        </div>
      )}

      {activeTab === 'team' && (
        <div style={{ padding: 28 }}>
          <TeamTab clients={clients} currentUserId={currentUser?.id} />
        </div>
      )}

      {activeTab === 'clients' && (
        <div style={{ padding: 28 }}>
          <Placeholder tab={activeTab} />
        </div>
      )}
    </DashboardShell>
  );
}

// ---------------------------------------------------------------------------

function StatStrip({
  totals, siteCap,
}: { totals: PortfolioResponse['totals']; siteCap?: number }) {
  const cards: { label: string; value: string; tone?: 'good' | 'bad' }[] = [
    {
      label: 'Client sites',
      value: siteCap ? `${totals.total_sites} / ${siteCap}` : String(totals.total_sites),
    },
    {
      label: 'Average AEO',
      value: totals.avg_aeo_score === null ? '—' : totals.avg_aeo_score.toFixed(1),
    },
    { label: 'Improving', value: String(totals.improving), tone: 'good' },
    { label: 'Declining', value: String(totals.declining), tone: totals.declining ? 'bad' : undefined },
    { label: 'Needs attention', value: String(totals.needs_attention), tone: totals.needs_attention ? 'bad' : undefined },
    { label: 'Open gaps', value: String(totals.open_gaps) },
  ];

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
      gap: 12,
    }}>
      {cards.map(card => (
        <div key={card.label} style={{
          background: 'var(--surface)',
          border: '1px solid var(--surface-border)',
          borderRadius: 10, padding: '14px 16px',
        }}>
          <div style={{
            fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
            textTransform: 'uppercase', color: 'var(--text-muted)',
          }}>
            {card.label}
          </div>
          <div style={{
            fontSize: 24, fontWeight: 700, marginTop: 6,
            color: card.tone === 'good' ? T.green
                 : card.tone === 'bad' ? T.danger
                 : 'var(--text-strong)',
          }}>
            {card.value}
          </div>
        </div>
      ))}
    </div>
  );
}

function Placeholder({ tab }: { tab: AgencyTab }) {
  const copy: Record<string, { title: string; body: string }> = {
    clients: {
      title: 'Client folders',
      body: 'Group client sites into folders, invite a client contact to their own read-only dashboard, and archive a client without losing their history.',
    },
    team: {
      title: 'Your team',
      body: 'Invite colleagues as admins or strategists, and see how many of your plan’s seats are in use. Client-portal logins are always free and never count against seats.',
    },
  };
  const { title, body } = copy[tab] ?? { title: '', body: '' };
  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--surface-border)',
      borderRadius: 10, padding: '40px 28px', maxWidth: 560,
    }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-strong)' }}>
        {title}
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.6 }}>
        {body}
      </div>
      <div style={{
        marginTop: 16, fontSize: 11, fontWeight: 700, letterSpacing: '0.06em',
        textTransform: 'uppercase', color: T.green,
      }}>
        Coming next
      </div>
    </div>
  );
}
