/**
 * AISearchLandscape — the AEO-aware view of the business.
 *
 *   - Industry queries that TRIGGER AI Overviews   (numbered list)
 *   - Content formats AI cites in this industry    (✅ checked list)
 *   - Click-safe queries (AI can't fully answer)   (🛡 protected list)
 *
 * All three lists are produced by Phase 3 Module 1 (Business Analysis upgrade).
 */
import type { BusinessUnderstanding } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  bu: BusinessUnderstanding;
}

export function AISearchLandscape({ bu }: Props) {
  const ref = useFadeIn(240);
  const queries   = bu.ai_search_query_types ?? [];
  const formats   = bu.citation_content_types ?? [];
  const clickSafe = bu.ai_protected_query_types ?? [];

  if (!queries.length && !formats.length && !clickSafe.length) return null;

  return (
    <div ref={ref}>
      <div style={{ marginBottom: 14 }}>
        <SectionHeader
          eyebrow="AI Search Landscape"
          title="How AI engines see this business"
          subtitle="What triggers AI Overviews in this industry, what gets cited, and what stays click-safe."
        />
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gap: 14,
      }}>
        {/* Numbered query list — most important */}
        <Card padding={20} style={{ minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <SmallIconBadge
              icon={<SearchIcon />}
              bg="var(--accent-info-bg)"
              fg="var(--accent-info-text)"
            />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>
                Triggers AI Overviews
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                Optimise pages for these patterns
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {queries.length === 0
              ? <Empty message="No query patterns identified." />
              : queries.map((q, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex', gap: 10,
                    padding: '9px 11px',
                    backgroundColor: 'var(--surface-mute)',
                    border: '1px solid var(--surface-border)',
                    borderRadius: 8,
                  }}
                >
                  <span style={{
                    flexShrink: 0, width: 18,
                    fontSize: 11, fontWeight: 700, color: 'var(--accent-info-text)',
                    fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
                    lineHeight: 1.45,
                  }}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5, flex: 1, minWidth: 0 }}>
                    {q}
                  </span>
                </div>
              ))}
          </div>
        </Card>

        {/* Citation formats */}
        <Card padding={20}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <SmallIconBadge
              icon={<CheckIcon />}
              bg="var(--accent-success-bg)"
              fg="var(--accent-success-text)"
            />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>
                Content Formats AI Cites
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                Build content in these formats
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {formats.length === 0
              ? <Empty message="No formats identified." />
              : formats.map((f, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: 10,
                    padding: '9px 11px',
                    backgroundColor: 'var(--surface-mute)',
                    border: '1px solid var(--surface-border)',
                    borderRadius: 8,
                  }}
                >
                  <span style={{
                    flexShrink: 0, fontSize: 11,
                    color: 'var(--accent-success-text)',
                    marginTop: 2,
                  }}>
                    <CheckIcon size={12} />
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5, flex: 1, minWidth: 0 }}>
                    {f}
                  </span>
                </div>
              ))}
          </div>
        </Card>

        {/* Click-safe queries */}
        <Card padding={20}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <SmallIconBadge
              icon={<ShieldIcon />}
              bg="var(--accent-cyan-bg)"
              fg="var(--accent-cyan-text)"
            />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>
                Click-Safe Queries
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                AI can't fully answer — keep clicks
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {clickSafe.length === 0
              ? <Empty message="No click-safe patterns identified." />
              : clickSafe.map((q, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: 10,
                    padding: '9px 11px',
                    backgroundColor: 'var(--surface-mute)',
                    border: '1px solid var(--surface-border)',
                    borderRadius: 8,
                  }}
                >
                  <span style={{
                    flexShrink: 0, color: 'var(--accent-cyan-text)', marginTop: 2,
                  }}>
                    <ShieldIcon size={12} />
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5, flex: 1, minWidth: 0 }}>
                    {q}
                  </span>
                </div>
              ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function SmallIconBadge({ icon, bg, fg }: { icon: React.ReactNode; bg: string; fg: string }) {
  return (
    <div style={{
      width: 30, height: 30, borderRadius: 8,
      backgroundColor: bg, color: fg,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      flexShrink: 0,
    }}>
      {icon}
    </div>
  );
}

function Empty({ message }: { message: string }) {
  return (
    <div style={{
      padding: '20px 8px', textAlign: 'center',
      fontSize: 12, color: 'var(--text-muted)',
    }}>
      {message}
    </div>
  );
}

// --- inline icons ------------------------------------------------------------

function SearchIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}
function CheckIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
function ShieldIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}
