/**
 * ValidatedGapsSection — the Signal-Validated Gap Architecture output.
 *
 * The primary, client-facing gap view. Replaces the old volume-ranked competitor
 * keyword list. Each top-5 gap has passed canonical-identity dedup, multi-signal
 * market-demand validation (structural + SERP + community), an existing-coverage
 * check, and business-fit scoring — and ships with a ready-to-execute content
 * brief. Reserve gaps (6-15) and "pages to strengthen" follow.
 */
import { useState } from 'react';
import type { ValidatedGap, ValidatedGapsData } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { GapArticleDraftModal } from './GapArticleDraftModal';

interface Props {
  data: ValidatedGapsData;
}

const SIGNAL_META: Record<string, { label: string; bg: string; fg: string }> = {
  structural: { label: 'Site structure', bg: 'var(--accent-info-bg)',    fg: 'var(--accent-info-text)' },
  serp:       { label: 'Competitor SERP', bg: 'var(--accent-warning-bg)', fg: 'var(--accent-warning-text)' },
  community:  { label: 'Community demand', bg: 'var(--accent-success-bg)', fg: 'var(--accent-success-text)' },
};

function Pill({ children, bg, fg }: { children: React.ReactNode; bg: string; fg: string }) {
  return (
    <span style={{
      padding: '2px 8px', fontSize: 10, fontWeight: 700, borderRadius: 99,
      backgroundColor: bg, color: fg, whiteSpace: 'nowrap',
    }}>{children}</span>
  );
}

export function ValidatedGapsSection({ data }: Props) {
  const ref = useFadeIn(120);
  if (!data.computed || data.top_gaps.length === 0) return null;

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="Your Top Content Opportunities"
        title={`${data.top_gaps.length} validated gaps — ready to write`}
        subtitle="Each opportunity passed market-demand validation across site structure, competitor SERP, and real community discussion, then was ranked by fit to your business. Click a card for its content brief."
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {data.top_gaps.map((g) => <TopGapCard key={g.rank} gap={g} />)}
      </div>

      {data.reserve_gaps.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <SectionHeader
            eyebrow="Reserve Pool"
            title={`${data.reserve_gaps.length} more validated opportunities`}
            subtitle="Validated but not this cycle's top 5. Re-scored every 30 days with fresh signals."
          />
          <Card padding={0} style={{ overflow: 'hidden' }}>
            {data.reserve_gaps.map((g, i) => (
              <div key={g.rank} style={{
                display: 'grid', gridTemplateColumns: '32px 1fr auto auto', gap: 12,
                padding: '10px 16px', alignItems: 'center',
                borderBottom: i === data.reserve_gaps.length - 1 ? 'none' : '1px solid var(--surface-border)',
              }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>#{g.rank}</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)' }}>{g.topic}</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>fit {g.business_fit ?? '—'}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-default)', fontVariantNumeric: 'tabular-nums' }}>{g.unified_score ?? '—'}</span>
              </div>
            ))}
          </Card>
        </div>
      )}

      {data.enhancement_gaps.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <SectionHeader
            eyebrow="Pages to Strengthen"
            title={`${data.enhancement_gaps.length} existing pages with partial coverage`}
            subtitle="These topics are partly covered by an existing page — strengthen the page rather than writing something new."
          />
          <Card padding={0} style={{ overflow: 'hidden' }}>
            {data.enhancement_gaps.map((g, i) => (
              <div key={i} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '10px 16px',
                borderBottom: i === data.enhancement_gaps.length - 1 ? 'none' : '1px solid var(--surface-border)',
              }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)' }}>{g.topic}</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {g.max_page_similarity != null ? `${Math.round(g.max_page_similarity * 100)}% covered` : 'partial'}
                </span>
              </div>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function TopGapCard({ gap }: { gap: ValidatedGap }) {
  const [open, setOpen] = useState(false);
  const [showDraft, setShowDraft] = useState(false);
  const brief = gap.brief;

  return (
    <Card padding={0} style={{ overflow: 'hidden' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', textAlign: 'left', cursor: 'pointer',
          background: 'transparent', border: 'none', padding: '16px 18px',
          display: 'flex', alignItems: 'center', gap: 14,
        }}
      >
        <div style={{
          flexShrink: 0, width: 34, height: 34, borderRadius: 8,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)',
          fontSize: 14, fontWeight: 800,
        }}>{gap.rank}</div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-strong)' }}>{gap.topic}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
            {gap.signals.map(s => {
              const m = SIGNAL_META[s];
              return m ? <Pill key={s} bg={m.bg} fg={m.fg}>{m.label}</Pill> : null;
            })}
            {brief?.aeo_classification && (
              <Pill bg="var(--surface-mute)" fg="var(--text-default)">
                {brief.aeo_classification.type === 'citation' ? 'AI-citation play' : 'Click-worthy'}
              </Pill>
            )}
            {brief?.funnel_stage && <Pill bg="var(--surface-mute)" fg="var(--text-muted)">{brief.funnel_stage}</Pill>}
          </div>
        </div>

        <div style={{ flexShrink: 0, textAlign: 'right' }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-strong)', fontVariantNumeric: 'tabular-nums' }}>
            {gap.unified_score ?? '—'}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>score</div>
        </div>
        <span style={{ flexShrink: 0, color: 'var(--text-muted)', fontSize: 18, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>›</span>
      </button>

      {open && brief && (
        <div style={{ padding: '4px 18px 18px', borderTop: '1px solid var(--surface-border)' }}>
          {brief.answer_first_opening && (
            <BriefBlock label="Answer-first opening (ready to paste)">
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--text-default)', fontStyle: 'italic' }}>
                “{brief.answer_first_opening}”
              </p>
            </BriefBlock>
          )}

          {brief.entity_cluster && brief.entity_cluster.length > 0 && (
            <BriefBlock label="Must cover these to win topical authority">
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {brief.entity_cluster.map((e, i) => (
                  <span key={i} style={{
                    padding: '3px 9px', fontSize: 12, borderRadius: 6,
                    backgroundColor: 'var(--surface-mute)', color: 'var(--text-default)',
                    border: '1px solid var(--surface-border)',
                  }}>{e}</span>
                ))}
              </div>
            </BriefBlock>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginTop: 14 }}>
            <Meta label="Format" value={brief.content_format} />
            <Meta label="Schema" value={brief.schema_to_implement} />
            <Meta label="Funnel" value={brief.funnel_stage} />
            <Meta label="Keyword data" value={
              brief.search_volume != null ? `${brief.search_volume.toLocaleString()}/mo` : `${brief.data_confidence ?? 'community'} confidence`
            } />
          </div>

          {brief.conversion_logic && (
            <BriefBlock label="Why it converts">
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--text-default)' }}>{brief.conversion_logic}</p>
            </BriefBlock>
          )}
          {brief.rationale && (
            <BriefBlock label="Why this, why now">
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--text-default)' }}>{brief.rationale}</p>
            </BriefBlock>
          )}
        </div>
      )}

      {open && !brief && (
        <div style={{ padding: '12px 18px 18px', borderTop: '1px solid var(--surface-border)', fontSize: 13, color: 'var(--text-muted)' }}>
          Content brief is being generated.
        </div>
      )}

      {/* Generate Article button — always visible at the bottom of the card */}
      <div style={{
        padding: '12px 18px',
        borderTop: '1px solid var(--surface-border)',
        backgroundColor: 'var(--surface-mute)',
      }}>
        <button
          onClick={(e) => { e.stopPropagation(); setShowDraft(true); }}
          style={{
            width: '100%', padding: '10px 16px',
            background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
            color: '#fff', border: 'none', borderRadius: 8,
            fontSize: 13, fontWeight: 700, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
          Generate Full Article Draft
        </button>
      </div>

      {showDraft && (
        <GapArticleDraftModal
          topicId={gap.topic_id}
          topicTitle={brief?.primary_keyword || gap.topic}
          onClose={() => setShowDraft(false)}
        />
      )}
    </Card>
  );
}

function BriefBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 6 }}>{label}</div>
      {children}
    </div>
  );
}

function Meta({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)', marginTop: 2 }}>{value || '—'}</div>
    </div>
  );
}
