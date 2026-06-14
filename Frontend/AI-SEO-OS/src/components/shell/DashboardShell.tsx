/**
 * DashboardShell — top-level layout wrapper.
 *
 * Composes the dark sidebar + dark topbar around a light content area where
 * the active tab's component is rendered. Used by both AdminWebsitePage and
 * the client DashboardPage so they share identical chrome.
 *
 * Loading / error states are rendered inside the content area for consistency.
 */
import type { ReactNode } from 'react';
import { shellTheme as T } from './theme';
import { Sidebar, type SidebarTab } from './Sidebar';
import { ContentTopbar, type BreadcrumbSegment } from './ContentTopbar';
import { ThemeStyles } from './ThemeStyles';

interface DashboardShellProps<K extends string> {
  brand: string;
  brandSubtitle?: string;
  brandExtra?: ReactNode;
  websiteInfo?: ReactNode;
  pipelineStatus?: ReactNode;
  tabs: ReadonlyArray<SidebarTab<K>>;
  activeTab: K;
  onTabChange: (key: K) => void;
  footer?: ReactNode;
  breadcrumb: BreadcrumbSegment[];
  topbarRight?: ReactNode;
  loading?: boolean;
  loadingMessage?: string;
  error?: string | null;
  children?: ReactNode;
}

export function DashboardShell<K extends string>({
  brand,
  brandSubtitle,
  brandExtra,
  websiteInfo,
  pipelineStatus,
  tabs,
  activeTab,
  onTabChange,
  footer,
  breadcrumb,
  topbarRight,
  loading,
  loadingMessage = 'Loading…',
  error,
  children,
}: DashboardShellProps<K>) {
  return (
    <div style={{
      display: 'flex',
      minHeight: '100vh',
      backgroundColor: T.bg,
      fontFamily: 'system-ui, sans-serif',
    }}>
      <ThemeStyles />
      <Sidebar
        brand={brand}
        brandSubtitle={brandSubtitle}
        brandExtra={brandExtra}
        websiteInfo={websiteInfo}
        pipelineStatus={pipelineStatus}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={onTabChange}
        footer={footer}
      />

      <main style={{
        flex: 1,
        minWidth: 0,
        backgroundColor: T.bg,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}>
        <ContentTopbar breadcrumb={breadcrumb} rightSlot={topbarRight} />

        {loading && (
          <div style={{
            flex: 1, display: 'flex', alignItems: 'center',
            justifyContent: 'center', flexDirection: 'column', gap: 12,
            backgroundColor: T.bg,
          }}>
            <div style={{
              width: 36, height: 36,
              border: `3px solid ${T.border}`,
              borderTopColor: T.green,
              borderRadius: '50%',
              animation: 'shell-spin 0.8s linear infinite',
            }} />
            <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.35)' }}>{loadingMessage}</div>
            <style>{`@keyframes shell-spin{to{transform:rotate(360deg)}}`}</style>
          </div>
        )}

        {!loading && error && (
          <div style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
            backgroundColor: T.bg,
          }}>
            <div style={{
              maxWidth: 480, padding: '20px 24px',
              backgroundColor: T.dangerBg,
              border: `1px solid ${T.dangerBorder}`,
              borderRadius: 10, color: T.danger, fontSize: 14,
            }}>
              {error}
            </div>
          </div>
        )}

        {!loading && !error && (
          <div className="app-content" style={{
            flex: 1, padding: 28, overflowY: 'auto',
            backgroundColor: T.contentBg,
          }}>
            {children}
          </div>
        )}
      </main>
    </div>
  );
}
