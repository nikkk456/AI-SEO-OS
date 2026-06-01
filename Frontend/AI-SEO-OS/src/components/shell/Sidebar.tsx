/**
 * Sidebar — the dark left rail used by both admin and client dashboards.
 *
 * Composes the SidebarPrimitives into a complete sidebar with brand, optional
 * subtitle, slot for website info, slot for pipeline status, tab list, and
 * a footer slot for bottom actions.
 *
 * Pure presentational. State + handlers come in via props.
 */
import { ReactNode } from 'react';
import { shellTheme as T } from './theme';
import { SidebarDivider, SidebarLabel, SidebarTabItem } from './SidebarPrimitives';

export interface SidebarTab<K extends string> {
  key: K;
  label: string;
  badge?: number;
}

interface SidebarProps<K extends string> {
  brand: string;
  brandSubtitle?: string;
  websiteInfo?: ReactNode;
  pipelineStatus?: ReactNode;
  tabs: ReadonlyArray<SidebarTab<K>>;
  activeTab: K;
  onTabChange: (key: K) => void;
  footer?: ReactNode;
}

export function Sidebar<K extends string>({
  brand,
  brandSubtitle,
  websiteInfo,
  pipelineStatus,
  tabs,
  activeTab,
  onTabChange,
  footer,
}: SidebarProps<K>) {
  return (
    <aside style={{
      width: T.sidebarWidth,
      minWidth: T.sidebarWidth,
      backgroundColor: T.sidebar,
      borderRight: `1px solid ${T.border}`,
      display: 'flex',
      flexDirection: 'column',
      position: 'sticky',
      top: 0,
      height: '100vh',
      overflowY: 'auto',
      flexShrink: 0,
    }}>
      {/* Brand */}
      <div style={{ padding: '20px 16px 16px' }}>
        <div style={{
          fontSize: 11, fontWeight: 800, letterSpacing: '0.12em',
          textTransform: 'uppercase', color: T.green, marginBottom: 2,
        }}>
          {brand}
        </div>
        {brandSubtitle && (
          <div style={{
            fontSize: 10, color: T.textFaint,
            letterSpacing: '0.06em', textTransform: 'uppercase',
          }}>
            {brandSubtitle}
          </div>
        )}
      </div>

      <SidebarDivider />

      {/* Website info slot */}
      {websiteInfo && (
        <>
          <div style={{ padding: '12px 16px' }}>{websiteInfo}</div>
          <SidebarDivider />
        </>
      )}

      {/* Pipeline status slot */}
      {pipelineStatus && (
        <>
          <div style={{ padding: '4px 0 4px' }}>
            <SidebarLabel>Pipeline</SidebarLabel>
            {pipelineStatus}
          </div>
          <SidebarDivider />
        </>
      )}

      {/* Tabs */}
      <div style={{ paddingTop: 4, flex: 1 }}>
        <SidebarLabel>Sections</SidebarLabel>
        <div style={{ marginTop: 4 }}>
          {tabs.map(tab => (
            <SidebarTabItem
              key={tab.key}
              label={tab.label}
              badge={tab.badge}
              active={activeTab === tab.key}
              onClick={() => onTabChange(tab.key)}
            />
          ))}
        </div>
      </div>

      {/* Footer slot */}
      {footer && (
        <>
          <SidebarDivider />
          <div style={{
            padding: '8px 16px 20px',
            display: 'flex', flexDirection: 'column', gap: 6,
          }}>
            {footer}
          </div>
        </>
      )}
    </aside>
  );
}
