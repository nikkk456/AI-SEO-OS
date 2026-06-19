/**
 * LeaderboardSection — who AI engines cite instead of you.
 *
 * The single most actionable artifact of a visibility run: these domains hold
 * the trust your queries route to. Known competitors are flagged; platforms
 * (Reddit, Wikipedia, YouTube...) are labelled since the play there is
 * presence-building, not outranking.
 */
import type { AiVisibilityLeaderboardEntry } from '../../../../lib/api';
import { Card, SectionHeader } from '../_primitives';

export function LeaderboardSection({ entries }: { entries: AiVisibilityLeaderboardEntry[] }) {
  if (!entries.length) return null;
  const max = Math.max(...entries.map(e => e.citations), 1);

  return (
    <Card padding={24}>
      <SectionHeader
        eyebrow="Citation Leaderboard"
        title="Who AI cites instead of you"
        subtitle="Content sites and competitors that AI engines cited in your buyers' questions, ranked by citation count. Platforms like Reddit, YouTube and Facebook are excluded — they're where sources live, not your rivals. Win by getting featured on these sites or outranking them directly."
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {entries.map((e, i) => (
          <div key={e.label ?? e.domain} style={{
            display: 'flex', alignItems: 'center', gap: 14,
            padding: '10px 14px', borderRadius: 10,
            border: '1px solid var(--surface-border)',
            backgroundColor: 'var(--surface-mute)',
          }}>
            <div style={{
              width: 26, textAlign: 'center', fontSize: 12, fontWeight: 700,
              color: i < 3 ? 'var(--shell-green)' : 'var(--text-muted)',
              fontVariantNumeric: 'tabular-nums',
            }}>
              #{i + 1}
            </div>

            <div style={{ flex: '0 0 240px', minWidth: 0 }}>
              <a
                href={e.sample_url}
                target="_blank"
                rel="noreferrer"
                style={{
                  fontSize: 13, fontWeight: 600, color: 'var(--text-strong)',
                  textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap', display: 'block',
                }}
                title={e.sample_url}
              >
                {e.label ?? e.domain}
              </a>
              <div style={{ display: 'flex', gap: 6, marginTop: 3 }}>
                {(e.mentioned_in_answers ?? 0) > 0 && (
                  <span style={{
                    fontSize: 9, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
                    padding: '1px 7px', borderRadius: 99,
                    color: 'var(--accent-warning-text)', backgroundColor: 'var(--accent-warning-bg)',
                  }}>
                    Named in {e.mentioned_in_answers} answers
                  </span>
                )}
                {e.is_competitor && (
                  <span style={{
                    fontSize: 9, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
                    padding: '1px 7px', borderRadius: 99,
                    color: 'var(--accent-danger-text)', backgroundColor: 'var(--accent-danger-bg)',
                  }}>
                    Competitor
                  </span>
                )}
                {e.is_platform && (
                  <span style={{
                    fontSize: 9, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
                    padding: '1px 7px', borderRadius: 99,
                    color: 'var(--text-muted)', backgroundColor: 'var(--surface)',
                    border: '1px solid var(--surface-border)',
                  }}>
                    Platform
                  </span>
                )}
              </div>
            </div>

            <div style={{ flex: 1, minWidth: 80 }}>
              <div style={{
                height: 8, borderRadius: 99, overflow: 'hidden',
                backgroundColor: 'var(--surface)',
              }}>
                <div style={{
                  width: `${(e.citations / max) * 100}%`, height: '100%',
                  backgroundColor: e.is_competitor ? 'var(--accent-danger-text)' : 'var(--shell-green)',
                  borderRadius: 99, opacity: 0.85,
                }} />
              </div>
            </div>

            <div style={{
              flexShrink: 0, fontSize: 12, color: 'var(--text-muted)',
              fontVariantNumeric: 'tabular-nums', textAlign: 'right', width: 150,
            }}>
              <strong style={{ color: 'var(--text-strong)' }}>{e.citations}</strong> citations
              · {e.queries} {e.queries === 1 ? 'query' : 'queries'}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
