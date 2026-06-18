/**
 * AdminOverviewPage — the admin control-plane dashboard.
 *
 * Built on the shared DashboardShell (the same chrome the client dashboard and
 * the website-detail page use), giving the admin panel the identical sidebar +
 * topbar + dark/light theme. The left rail holds icon-labelled informational
 * tabs (no website list); each tab renders its own section in the content area.
 */
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutDashboard, Globe, Ticket, ShieldCheck, Settings } from 'lucide-react';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import {
  DashboardShell, SidebarButton, ThemeToggle,
  shellTheme as T, type SidebarTab,
} from '../../components/shell';

import { OverviewTab }   from '../../components/admin/dashboard/OverviewTab';
import { WebsitesTab }   from '../../components/admin/dashboard/WebsitesTab';
import { PromotionsTab } from '../../components/admin/dashboard/PromotionsTab';
import { SecurityTab }   from '../../components/admin/dashboard/SecurityTab';
import { SettingsTab }   from '../../components/admin/dashboard/SettingsTab';

type ActiveTab = 'overview' | 'websites' | 'promotions' | 'security' | 'settings';

const TAB_TITLES: Record<ActiveTab, string> = {
  overview: 'Overview',
  websites: 'Websites',
  promotions: 'Promotions',
  security: 'Security',
  settings: 'Settings',
};

export default function AdminOverviewPage() {
  const navigate = useNavigate();
  const { handleAdminLogout, session } = useAdminAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  const signOut = useCallback(() => {
    handleAdminLogout();
    navigate('/admin', { replace: true });
  }, [handleAdminLogout, navigate]);

  const ICON = 16;
  const tabs: ReadonlyArray<SidebarTab<ActiveTab>> = [
    { key: 'overview',   label: 'Overview',   icon: <LayoutDashboard size={ICON} /> },
    { key: 'websites',   label: 'Websites',   icon: <Globe size={ICON} /> },
    { key: 'promotions', label: 'Promotions', icon: <Ticket size={ICON} /> },
    { key: 'security',   label: 'Security',   icon: <ShieldCheck size={ICON} /> },
    { key: 'settings',   label: 'Settings',   icon: <Settings size={ICON} /> },
  ];

  const footer = (
    <>
      <ThemeToggle variant="sidebar" />
      <SidebarButton emphasis="subtle" onClick={signOut}>Sign out</SidebarButton>
    </>
  );

  const breadcrumb = [{ label: 'Admin' }, { label: TAB_TITLES[activeTab] }];

  const topbarRight = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      {session?.last_login_at && (
        <span style={{ fontSize: 11, color: T.textMuted, textAlign: 'right', lineHeight: 1.3 }}>
          Last login<br />
          <span style={{ color: T.textSecondary }}>
            {new Date(session.last_login_at).toLocaleString()}
          </span>
        </span>
      )}
      <ThemeToggle />
    </div>
  );

  return (
    <DashboardShell
      brand="OPSYRA"
      brandSubtitle="Admin Panel"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      footer={footer}
      breadcrumb={breadcrumb}
      topbarRight={topbarRight}
    >
      {activeTab === 'overview' && <OverviewTab />}
      {activeTab === 'websites' && (
        <WebsitesTab onOpen={id => navigate(`/admin/websites/${id}`)} onUnauthorized={signOut} />
      )}
      {activeTab === 'promotions' && <PromotionsTab onUnauthorized={signOut} />}
      {activeTab === 'security' && <SecurityTab onUnauthorized={signOut} />}
      {activeTab === 'settings' && <SettingsTab session={session} />}
    </DashboardShell>
  );
}
