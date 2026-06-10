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
import { PenLine, AlertTriangle } from 'lucide-react';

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
        backgroundColor: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)',
      }}>
        <div style={{
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--surface-border)',
          borderRadius: 16, padding: '40px 48px',
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          minWidth: 320,
        }}>
          <div style={{
            width: 52, height: 52, borderRadius: 12,
            backgroundColor: 'var(--accent-success-bg)',
            border: '1px solid var(--accent-success-border)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: 18,
          }}>
            <PenLine size={22} style={{ color: 'var(--shell-green)' }} />
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 6 }}>
            Starting generation
          </div>
          <div style={{
            fontSize: 12, color: 'var(--text-muted)', textAlign: 'center',
            maxWidth: 260, lineHeight: 1.5, marginBottom: 24,
          }}>
            {topicTitle}
          </div>
          <div style={{ width: 180, height: 3, borderRadius: 99, backgroundColor: 'var(--surface-mute)', overflow: 'hidden' }}>
            <div style={{
              height: '100%', borderRadius: 99,
              backgroundColor: 'var(--shell-green)',
              animation: 'loadbar 2s ease-in-out infinite',
            }} />
          </div>
          <style>{`@keyframes loadbar { 0%{width:0%;margin-left:0%} 50%{width:60%;margin-left:20%} 100%{width:0%;margin-left:100%} }`}</style>
        </div>
      </div>
    );
  }

  if (error || !planId) {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)',
      }}>
        <div style={{
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--surface-border)',
          borderRadius: 16, padding: '40px 48px',
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          minWidth: 320,
        }}>
          <div style={{
            width: 52, height: 52, borderRadius: 12,
            backgroundColor: 'var(--accent-danger-bg)',
            border: '1px solid var(--accent-danger-border)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: 18,
          }}>
            <AlertTriangle size={22} style={{ color: 'var(--accent-danger-text)' }} />
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 6 }}>
            Something went wrong
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 24, textAlign: 'center' }}>
            {error || 'Failed to start article generation.'}
          </div>
          <button onClick={onClose} style={{
            padding: '8px 22px', fontSize: 13, fontWeight: 600, cursor: 'pointer',
            borderRadius: 8, border: '1px solid var(--surface-border)',
            backgroundColor: 'var(--surface-mute)', color: 'var(--text-strong)',
          }}>
            Close
          </button>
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
