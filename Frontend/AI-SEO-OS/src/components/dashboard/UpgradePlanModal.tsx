/**
 * UpgradePlanModal — in-dashboard plan management.
 *
 * Shows the user's current plan (or "Free" if they have no paid subscription)
 * and the available tiers. Selecting a tier creates a fresh Razorpay
 * subscription (POST /billing/subscribe), runs Razorpay Checkout, verifies the
 * payment, then refreshes the user so the new plan reflects immediately. The
 * backend cancels the previous subscription on activation and does NOT re-crawl.
 */
import { useEffect, useState } from 'react';
import {
  createSubscription, openRazorpayCheckout, verifyPayment, getBillingStatus,
  type BillingPeriod,
} from '../../lib/api';
import { PLAN_TIERS, changeLabel, type PlanTierInfo } from '../../lib/plans';
import { Check, X, Sparkles, ArrowRight } from 'lucide-react';

interface Props {
  companyName: string;
  email: string;
  currentTier: string | null;
  subscriptionStatus?: string;
  onClose: () => void;
  /** Called after a successful upgrade so the parent can refresh the user. */
  onUpgraded: () => void;
}

export function UpgradePlanModal({
  companyName, email, currentTier, subscriptionStatus, onClose, onUpgraded,
}: Props) {
  const [billing, setBilling] = useState<BillingPeriod>('monthly');
  const [busyTier, setBusyTier] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doneTier, setDoneTier] = useState<PlanTierInfo | null>(null);

  // Renewal date + the period the current plan is billed on (defaults the toggle).
  const [currentPeriod, setCurrentPeriod] = useState<BillingPeriod | null>(null);
  const [renewsOn, setRenewsOn] = useState<string | null>(null);

  const isActive = subscriptionStatus === 'active';
  const isFree = !currentTier;

  useEffect(() => {
    getBillingStatus()
      .then(s => {
        if (s.billing_period) { setCurrentPeriod(s.billing_period); setBilling(s.billing_period); }
        if (s.current_period_end) setRenewsOn(s.current_period_end);
      })
      .catch(() => { /* renewal info is best-effort */ });
  }, []);

  // Close on Escape (unless mid-checkout).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busyTier) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busyTier, onClose]);

  const handleSelect = async (tier: PlanTierInfo) => {
    setError(null);
    setBusyTier(tier.id);
    try {
      // Monthly-only tiers (e.g. Audit Unlock) ignore the annual toggle.
      const period: BillingPeriod = tier.monthlyOnly ? 'monthly' : billing;
      const { subscription_id, razorpay_key_id } = await createSubscription({
        plan_tier: tier.id, billing_period: period,
      });
      await openRazorpayCheckout({
        keyId: razorpay_key_id, subscriptionId: subscription_id,
        name: companyName || email, email, companyName,
        onSuccess: async (vr) => {
          try {
            await verifyPayment(vr);
            onUpgraded();          // parent refreshes the user in the background
            setDoneTier(tier);     // show the success panel
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Payment verification failed');
          } finally {
            setBusyTier(null);
          }
        },
        onDismiss: () => {
          setBusyTier(null);
          setError('Payment was not completed — you can try again any time.');
        },
      });
    } catch (e) {
      setBusyTier(null);
      setError(e instanceof Error ? e.message : 'Could not start checkout');
    }
  };

  const renewDateLabel = renewsOn
    ? new Date(renewsOn).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  return (
    <div
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busyTier) onClose(); }}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
        backgroundColor: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)',
      }}
    >
      <div style={{
        position: 'relative',
        width: '100%', maxWidth: 940, maxHeight: '90vh', overflowY: 'auto',
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 18, padding: 28,
      }}>
        {/* Close */}
        <button
          onClick={() => { if (!busyTier) onClose(); }}
          aria-label="Close"
          style={{
            position: 'absolute', top: 18, right: 18,
            width: 32, height: 32, borderRadius: 8,
            background: 'var(--surface-2)', border: '1px solid var(--surface-border)',
            color: 'var(--text-muted)', cursor: busyTier ? 'default' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <X size={16} />
        </button>

        {doneTier ? (
          <SuccessPanel tier={doneTier} onClose={onClose} />
        ) : (
          <>
            {/* Header */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 19, fontWeight: 700, color: 'var(--text-strong)' }}>
                Plan &amp; Billing
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                Choose the plan that fits your needs. Changes take effect as soon as payment is confirmed.
              </div>
            </div>

            {/* Current plan banner */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
              padding: '14px 16px', marginBottom: 22, borderRadius: 12,
              background: isFree ? 'var(--surface-2)' : 'var(--accent-success-bg)',
              border: `1px solid ${isFree ? 'var(--surface-border)' : 'var(--accent-success-border)'}`,
            }}>
              <span style={{
                width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
                background: isFree ? 'var(--text-faint)' : 'var(--shell-green)',
              }} />
              {isFree ? (
                <span style={{ fontSize: 13, color: 'var(--text-default)' }}>
                  You're on the <strong style={{ color: 'var(--text-strong)' }}>Free plan</strong> — no active subscription. Pick a plan below to unlock more.
                </span>
              ) : (
                <span style={{ fontSize: 13, color: 'var(--text-default)' }}>
                  Current plan: <strong style={{ color: 'var(--text-strong)', textTransform: 'capitalize' }}>{currentTier}</strong>
                  {currentPeriod ? ` · billed ${currentPeriod}` : ''}
                  {isActive && renewDateLabel ? ` · renews ${renewDateLabel}` : ''}
                  {subscriptionStatus === 'past_due' && (
                    <span style={{ color: 'var(--accent-warning-text)' }}> · payment past due</span>
                  )}
                </span>
              )}
            </div>

            {/* Billing toggle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
              <div style={{
                display: 'inline-flex', padding: 4, gap: 2, borderRadius: 11,
                background: 'var(--surface-2)', border: '1px solid var(--surface-border)',
              }}>
                {(['monthly', 'annual'] as BillingPeriod[]).map(b => (
                  <button
                    key={b}
                    onClick={() => setBilling(b)}
                    style={{
                      padding: '7px 18px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                      border: 'none', cursor: 'pointer', textTransform: 'capitalize',
                      background: billing === b ? 'var(--shell-green)' : 'transparent',
                      color: billing === b ? '#03130b' : 'var(--text-muted)',
                    }}
                  >
                    {b}
                  </button>
                ))}
              </div>
              <span style={{
                fontSize: 11, fontWeight: 700, letterSpacing: '0.06em',
                padding: '4px 10px', borderRadius: 99,
                background: 'var(--accent-success-bg)', color: 'var(--shell-green)',
                border: '1px solid var(--accent-success-border)',
                opacity: billing === 'annual' ? 1 : 0.45,
              }}>
                SAVE 20%
              </span>
            </div>

            {/* Error */}
            {error && (
              <div style={{
                padding: '10px 14px', marginBottom: 16, borderRadius: 10, fontSize: 13,
                background: 'var(--accent-danger-bg)', border: '1px solid var(--accent-danger-border)',
                color: 'var(--accent-danger-text)',
              }}>
                {error}
              </div>
            )}

            {/* Tier cards */}
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              {PLAN_TIERS.map(tier => {
                const isCurrent = !isFree && tier.id === currentTier
                  && (currentPeriod === null || currentPeriod === billing);
                const busy = busyTier === tier.id;
                const anyBusy = busyTier !== null;
                const label = isCurrent ? 'Current plan' : changeLabel(currentTier, tier);
                const effectiveBilling: BillingPeriod = tier.monthlyOnly ? 'monthly' : billing;
                const price = effectiveBilling === 'monthly' ? tier.monthly : tier.annual;
                return (
                  <div
                    key={tier.id}
                    style={{
                      flex: '1 1 240px', minWidth: 230,
                      display: 'flex', flexDirection: 'column',
                      padding: 20, borderRadius: 14,
                      background: 'var(--surface-2)',
                      border: `1px solid ${tier.featured ? 'var(--accent-success-border)' : 'var(--surface-border)'}`,
                      boxShadow: tier.featured ? '0 0 0 1px var(--accent-success-border)' : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-strong)' }}>{tier.name}</span>
                      {tier.featured && (
                        <span style={{
                          display: 'inline-flex', alignItems: 'center', gap: 4,
                          fontSize: 9.5, fontWeight: 700, letterSpacing: '0.08em',
                          padding: '2px 7px', borderRadius: 99, textTransform: 'uppercase',
                          background: 'var(--accent-success-bg)', color: 'var(--shell-green)',
                        }}>
                          <Sparkles size={9} /> Popular
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 14, minHeight: 36 }}>
                      {tier.tagline}
                    </div>
                    <div style={{ marginBottom: 14 }}>
                      <span style={{ fontSize: 30, fontWeight: 800, color: 'var(--text-strong)' }}>
                        ₹{price.toLocaleString('en-IN')}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 4 }}>/mo</span>
                      <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 2 }}>
                        {effectiveBilling === 'annual'
                          ? `billed ₹${tier.annualTotal.toLocaleString('en-IN')}/yr`
                          : tier.monthlyOnly ? 'billed monthly · 30-day access' : 'billed monthly'}
                      </div>
                    </div>

                    <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 18px', flex: 1 }}>
                      {tier.bullets.map(b => (
                        <li key={b} style={{
                          display: 'flex', alignItems: 'flex-start', gap: 8,
                          fontSize: 12.5, color: 'var(--text-default)', lineHeight: 1.5, marginBottom: 8,
                        }}>
                          <Check size={13} strokeWidth={2.5} style={{ color: 'var(--shell-green)', flexShrink: 0, marginTop: 2 }} />
                          {b}
                        </li>
                      ))}
                    </ul>

                    <button
                      onClick={() => handleSelect(tier)}
                      disabled={isCurrent || anyBusy}
                      style={{
                        width: '100%', padding: '10px 0', borderRadius: 9,
                        fontSize: 13, fontWeight: 600,
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                        cursor: (isCurrent || anyBusy) ? 'default' : 'pointer',
                        background: isCurrent
                          ? 'var(--surface-3)'
                          : tier.featured ? 'var(--shell-green)' : 'var(--surface-3)',
                        color: isCurrent
                          ? 'var(--text-muted)'
                          : tier.featured ? '#03130b' : 'var(--text-strong)',
                        opacity: (anyBusy && !busy) ? 0.5 : 1,
                        border: (!isCurrent && !tier.featured) ? '1px solid var(--surface-border)' : 'none',
                      }}
                    >
                      {busy ? 'Opening checkout…' : label}
                      {!isCurrent && !busy && <ArrowRight size={14} strokeWidth={2.5} />}
                    </button>
                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: 18, fontSize: 11.5, color: 'var(--text-faint)', textAlign: 'center' }}>
              Secured by Razorpay. Your previous plan is automatically cancelled when the new one activates — no double charges, and your existing data and analysis are untouched.
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// SuccessPanel — shown after a verified upgrade
// ---------------------------------------------------------------------------

function SuccessPanel({ tier, onClose }: { tier: PlanTierInfo; onClose: () => void }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      textAlign: 'center', padding: '32px 16px 8px',
    }}>
      <div style={{
        width: 60, height: 60, borderRadius: 16, marginBottom: 20,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--accent-success-bg)', border: '1px solid var(--accent-success-border)',
      }}>
        <Check size={28} strokeWidth={2.5} style={{ color: 'var(--shell-green)' }} />
      </div>
      <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-strong)', marginBottom: 8 }}>
        You're now on {tier.name}!
      </div>
      <div style={{ fontSize: 13.5, color: 'var(--text-muted)', maxWidth: 360, lineHeight: 1.6, marginBottom: 28 }}>
        Your subscription is active and your plan has been upgraded. All your existing data and analysis remain in place — nothing was reset.
      </div>
      <button
        onClick={onClose}
        style={{
          padding: '11px 32px', borderRadius: 10, border: 'none',
          fontSize: 14, fontWeight: 700, cursor: 'pointer',
          background: 'var(--shell-green)', color: '#03130b',
        }}
      >
        Back to dashboard
      </button>
    </div>
  );
}
