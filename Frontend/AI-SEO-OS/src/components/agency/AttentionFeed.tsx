/**
 * AttentionFeed — "things that changed and you should care".
 *
 * This is what turns the portfolio from a report into a daily habit. It answers
 * the only question an agency owner actually opens the tool to ask: where does
 * my team go today? Ranked by severity server-side, so the UI just renders.
 *
 * Deliberately capped and collapsible: a feed of 60 items is the same as no
 * feed at all. See AGENCY_MODE_BUILD_PLAN.md §10.2.
 */
import { useState } from 'react';
import {
  AlertTriangle, Clock, EyeOff, HelpCircle, TrendingDown,
} from 'lucide-react';
import type { AlertKind, PortfolioAlert } from '../../lib/api';
import { shellTheme as T } from '../shell';

const VISIBLE = 5;

const ICONS: Record<AlertKind, typeof AlertTriangle> = {
  score_drop: TrendingDown,
  crawl_failed: AlertTriangle,
  stale: Clock,
  no_citations: EyeOff,
  never_analysed: HelpCircle,
};

function severityColor(severity: PortfolioAlert['severity']): string {
  if (severity === 'high') return T.danger;
  if (severity === 'medium') return 'var(--accent-warn-text, #fbbf24)';
  return 'var(--text-muted)';
}

interface Props {
  alerts: PortfolioAlert[];
  onOpen: (websiteId: string) => void;
}

export function AttentionFeed({ alerts, onOpen }: Props) {
  const [expanded, setExpanded] = useState(false);

  if (!alerts.length) {
    return (
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--surface-border)',
        borderRadius: 10, padding: '18px 20px',
        display: 'flex', alignItems: 'center', gap: 10,
      }}>
        <div style={{
          width: 8, height: 8, borderRadius: 999, background: T.green, flexShrink: 0,
        }} />
        <div style={{ fontSize: 13, color: 'var(--text-default)' }}>
          Nothing needs attention. Every client site crawled cleanly and no scores dropped.
        </div>
      </div>
    );
  }

  const shown = expanded ? alerts : alerts.slice(0, VISIBLE);

  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--surface-border)',
      borderRadius: 10, overflow: 'hidden',
    }}>
      <div style={{
        padding: '12px 18px', background: 'var(--surface-soft)',
        borderBottom: '1px solid var(--surface-border)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{
          fontSize: 11, fontWeight: 700, letterSpacing: '0.08em',
          textTransform: 'uppercase', color: 'var(--text-muted)',
        }}>
          Needs attention
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
          {alerts.length} item{alerts.length === 1 ? '' : 's'}
        </div>
      </div>

      {shown.map((alert, i) => {
        const Icon = ICONS[alert.kind] ?? AlertTriangle;
        const color = severityColor(alert.severity);
        return (
          <div
            key={`${alert.website_id}-${alert.kind}-${i}`}
            onClick={() => onOpen(alert.website_id)}
            style={{
              padding: '12px 18px', display: 'flex', gap: 12,
              alignItems: 'flex-start', cursor: 'pointer',
              borderTop: i === 0 ? 'none' : '1px solid var(--surface-border)',
            }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-2)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          >
            <Icon size={15} style={{ color, marginTop: 1, flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{
                fontSize: 13, color: 'var(--text-strong)', fontWeight: 500,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {alert.domain}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {alert.message}
              </div>
            </div>
          </div>
        );
      })}

      {alerts.length > VISIBLE && (
        <div
          onClick={() => setExpanded(e => !e)}
          style={{
            padding: '10px 18px', textAlign: 'center', cursor: 'pointer',
            fontSize: 12, fontWeight: 600, color: T.green,
            borderTop: '1px solid var(--surface-border)',
            background: 'var(--surface-soft)',
          }}
        >
          {expanded ? 'Show less' : `Show ${alerts.length - VISIBLE} more`}
        </div>
      )}
    </div>
  );
}
