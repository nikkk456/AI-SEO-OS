/**
 * Passive "strategy data is still being generated" panel.
 *
 * Replaces the old Phase3Empty CTA on client tabs. Clients never trigger
 * Phase 3 manually — the whole chain runs automatically after the crawl, and
 * the onboarding loader doesn't hand over to the dashboard until it's done.
 * This panel only appears in rare fallback situations (e.g. a stage was
 * re-dispatched after a failure while the dashboard is already open).
 */

import { LogoLoader } from '../LogoLoader';

interface Props {
  onRefresh: () => void;
}

export function PipelinePendingPanel({ onRefresh }: Props) {
  return (
    <div style={{
      padding: 48, textAlign: 'center',
      backgroundColor: 'var(--shell-bg-elevated, #101012)',
      border: '1px dashed var(--shell-border, #26262a)', borderRadius: 12,
    }}>
      <LogoLoader size={48} style={{ marginBottom: 16 }} />
      <h3 style={{ margin: '0 0 8px', fontSize: 17, color: 'var(--text-strong)' }}>
        Generating this section
      </h3>
      <p style={{
        color: 'var(--text-muted)', margin: '0 auto 20px', maxWidth: 420,
        fontSize: 13.5, lineHeight: 1.6,
      }}>
        Your strategy analysis is still being finalised — this happens
        automatically and usually takes just a few more minutes. No action
        needed on your side.
      </p>
      <button
        onClick={onRefresh}
        style={{
          padding: '10px 22px', fontSize: 13.5, fontWeight: 600,
          backgroundColor: 'transparent', color: '#00d97e',
          border: '1px solid rgba(0,217,126,0.35)', borderRadius: 8,
          cursor: 'pointer',
        }}
      >
        Check again
      </button>
    </div>
  );
}
