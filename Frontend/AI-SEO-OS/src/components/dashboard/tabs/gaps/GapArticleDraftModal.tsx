/**
 * GapArticleDraftModal — same as ArticleDraftModal but driven by a validated-gap
 * topic ID instead of a content_plan ID. Uses the /drafts/from-topic and
 * /drafts/by-topic endpoints so the existing generation + polling pipeline works
 * unchanged.
 */
import { useState, useEffect, useCallback } from 'react';
import type { ArticleDraft } from '../../../../lib/api';
import { generateDraftFromTopic, getDraftByTopic } from '../../../../lib/api';
import { ArticleDraftModal } from '../plan/ArticleDraftModal';

interface Props {
  topicId: string;
  topicTitle: string;
  onClose: () => void;
  onDraftReady?: () => void;
}

export function GapArticleDraftModal({ topicId, topicTitle, onClose, onDraftReady }: Props) {
  const [planId, setPlanId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    async function init() {
      try {
        // Only reuse if there's a ready draft — anything else (generating/failed/
        // not_started) goes through generateDraftFromTopic which cleans up stale
        // drafts and queues a fresh Celery task.
        const existing = await getDraftByTopic(topicId).catch(() => null);
        if (existing?.status === 'ready' && existing.plan_id) {
          setPlanId(existing.plan_id);
          setStarting(false);
          return;
        }
        const started = await generateDraftFromTopic(topicId);
        setPlanId(started.plan_id ?? null);
      } catch (e) {
        setError('Failed to start article generation. Please try again.');
      } finally {
        setStarting(false);
      }
    }
    init();
  }, [topicId]);

  if (starting) {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.7)',
      }}>
        <div style={{
          backgroundColor: 'var(--surface)', borderRadius: 16, padding: '32px 40px',
          textAlign: 'center', color: 'var(--text-default)',
        }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: 12, opacity: 0.7 }}>
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
          <div style={{ fontSize: 16, fontWeight: 700 }}>Starting article generation…</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>{topicTitle}</div>
        </div>
      </div>
    );
  }

  if (error || !planId) {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.7)',
      }}>
        <div style={{
          backgroundColor: 'var(--surface)', borderRadius: 16, padding: '32px 40px',
          textAlign: 'center', maxWidth: 400,
        }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: 12, color: 'var(--accent-warning-text)' }}>
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
          <div style={{ fontSize: 15, color: 'var(--text-strong)' }}>{error || 'Something went wrong'}</div>
          <button onClick={onClose} style={{ marginTop: 20, padding: '8px 20px', cursor: 'pointer', borderRadius: 8, border: '1px solid var(--surface-border)' }}>Close</button>
        </div>
      </div>
    );
  }

  // planId is set — hand off to ArticleDraftModal for polling, rendering, copy.
  return (
    <ArticleDraftModal
      planId={planId}
      planTitle={topicTitle}
      onClose={onClose}
      onDraftReady={onDraftReady}
    />
  );
}
