/**
 * Sidebar — the dark left rail used by both admin and client dashboards.
 *
 * Composes the SidebarPrimitives into a complete sidebar with brand, optional
 * subtitle, slot for website info, slot for pipeline status, tab list, and
 * a footer slot for bottom actions.
 *
 * Pure presentational. State + handlers come in via props.
 */
import type { ReactNode } from 'react';
import { shellTheme as T } from './theme';
import { SidebarDivider, SidebarLabel, SidebarTabItem } from './SidebarPrimitives';
import { BrandLogo } from '../BrandLogo';
import { BrandWordmark } from '../BrandWordmark';
import { useBrand } from '../BrandThemeProvider';

export interface SidebarTab<K extends string> {
  key: K;
  label: string;
  badge?: number;
  locked?: boolean;
  /** Optional leading icon (e.g. a lucide icon element). */
  icon?: ReactNode;
}

interface SidebarProps<K extends string> {
  brand: string;
  brandSubtitle?: string;
  /** Rendered inside the brand block, below the company name (e.g. plan badge + CTA). */
  brandExtra?: ReactNode;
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
  brandExtra,
  websiteInfo,
  pipelineStatus,
  tabs,
  activeTab,
  onTabChange,
  footer,
}: SidebarProps<K>) {
  // In a white-labelled session the wordmark already IS the agency's name;
  // repeating it as the subtitle underneath reads as a glitch.
  const { brand: whiteLabel } = useBrand();
  const subtitle = brandSubtitle && brandSubtitle !== whiteLabel?.name ? brandSubtitle : undefined;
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 2 }}>
          <BrandLogo size={26} />
          {brand === 'OPSYRA' ? (
            <BrandWordmark size={15} />
          ) : (
            <div style={{
              fontSize: 11, fontWeight: 800, letterSpacing: '0.12em',
              textTransform: 'uppercase', color: T.green,
            }}>
              {brand}
            </div>
          )}
        </div>
        {subtitle && (
          <div style={{
            fontSize: 10, color: T.textFaint,
            letterSpacing: '0.06em', textTransform: 'uppercase',
          }}>
            {subtitle}
          </div>
        )}
        {brandExtra}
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
              icon={tab.icon}
              badge={tab.badge}
              locked={tab.locked}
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
