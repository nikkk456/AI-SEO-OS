/**
 * RegisterFlow — the two-step "create account" experience.
 *
 * Step 1 "Choose plan": billing toggle + selectable plan cards that clearly
 *   show each tier's price and what's included (no silent default — the user
 *   picks, with Pro pre-highlighted only as the suggested option).
 * Step 2 "Your details": an order summary of the chosen plan + the account
 *   fields, then checkout.
 *
 * Self-contained: owns all register form state and the step. The parent only
 * supplies the submit handler (which registers + opens Razorpay checkout),
 * loading/error state, and a "switch to sign in" callback. Reuses the global
 * `ax-*` auth styles and adds its own `rx-*` classes for the plan cards.
 */
import { useState } from 'react';
import type { FormEvent } from 'react';
import { PLAN_TIERS, gstAmount, grossWithGst, type PlanTierInfo } from '../../lib/plans';
import { isAgencyTier } from '../../lib/featureTiers';
import {
  requestSignupOtp, validateCoupon, applyCouponToPrice,
  type PlanTier, type BillingPeriod, type RegisterRequest, type CouponResult,
} from '../../lib/api';
import { OtpStep } from './OtpStep';
import { LogoMark } from '../../components/LogoMark';

interface RegisterFlowProps {
  initialPlan: PlanTier;
  initialBilling: BillingPeriod;
  initialCoupon?: string | null;
  loading: boolean;
  loadingLabel: string;
  error: string | null;
  onSubmit: (payload: RegisterRequest) => void;
  onSwitchToLogin: () => void;
}

const RX_CSS = `
  .rx-step-head { margin-bottom: 18px; }
  .rx-step-title { font-size: 19px; font-weight: 700; color: var(--shell-text-strong); margin: 0 0 5px; letter-spacing: -.3px; }
  .rx-step-sub { font-size: 13px; color: var(--shell-text-muted); margin: 0; line-height: 1.55; }

  /* billing toggle */
  .rx-toggle { display:inline-flex; padding:4px; gap:2px; border-radius:11px; background:var(--ax-tab-bg); border:1px solid var(--ax-card-border); margin-bottom:16px; }
  .rx-toggle-btn { padding:7px 16px; border-radius:8px; font-size:12.5px; font-weight:700; border:none; cursor:pointer; font-family:inherit; background:transparent; color:var(--shell-text-muted); transition: background .2s, color .2s; }
  .rx-toggle-btn.on { background: var(--shell-green); color:#03130b; }
  :root[data-theme="light"] .rx-toggle-btn.on { color:#fff; }

  /* plan card */
  .rx-plans { display:flex; flex-direction:column; gap:10px; margin-bottom: 24px; }
  .rx-plan {
    display:flex; gap:13px; align-items:flex-start; width:100%; text-align:left;
    padding:14px 15px; border-radius:14px; cursor:pointer; font-family:inherit;
    background: var(--ax-input-bg); border:1px solid var(--ax-input-border);
    transition: border-color .18s, background .18s, box-shadow .2s;
  }
  .rx-plan:hover { border-color: var(--ax-green-border); }
  .rx-plan.sel { border-color: var(--shell-green); background: var(--ax-green-tint); box-shadow: 0 0 0 3px var(--ax-focus-ring); }
  .rx-radio { width:18px; height:18px; border-radius:50%; border:2px solid var(--ax-input-border); flex-shrink:0; margin-top:2px; display:flex; align-items:center; justify-content:center; transition: border-color .18s; }
  .rx-plan.sel .rx-radio { border-color: var(--shell-green); }
  .rx-radio-dot { width:8px; height:8px; border-radius:50%; background: var(--shell-green); transform: scale(0); transition: transform .18s cubic-bezier(.16,1,.3,1); }
  .rx-plan.sel .rx-radio-dot { transform: scale(1); }
  .rx-plan-name { font-size:14.5px; font-weight:700; color: var(--shell-text-strong); }
  .rx-plan-price { font-size:15px; font-weight:800; color: var(--shell-text-strong); white-space:nowrap; }
  .rx-plan-per { font-size:11px; font-weight:600; color: var(--shell-text-muted); }
  .rx-plan-incl { font-size:11.5px; color: var(--shell-text-muted); line-height:1.5; margin-top:3px; }
  .rx-plan-note { font-size:10.5px; color: var(--shell-text-faint); margin-top:2px; }
  .rx-badge { font-size:8.5px; font-weight:700; letter-spacing:.8px; padding:2px 6px; border-radius:999px; background: var(--ax-green-tint); color: var(--shell-green); border:1px solid var(--ax-green-border); text-transform:uppercase; }

  /* order summary on step 2 */
  .rx-summary { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:13px 15px; border-radius:13px; background: var(--ax-green-tint); border:1px solid var(--ax-green-border); margin-bottom:14px; }
  .rx-change { background:none; border:none; cursor:pointer; font-family:inherit; font-size:12px; font-weight:700; color: var(--shell-green); padding:0; transition: opacity .18s; }
  .rx-change:hover { opacity:.75; }

  /* coupon row */
  .rx-coupon { display:flex; gap:8px; align-items:stretch; margin-bottom:22px; }
  .rx-coupon-apply { padding:0 16px; border-radius:11px; font-size:12.5px; font-weight:700; border:1px solid var(--ax-green-border); background: var(--ax-green-tint); color: var(--shell-green); cursor:pointer; font-family:inherit; white-space:nowrap; transition: opacity .18s; }
  .rx-coupon-apply:disabled { opacity:.5; cursor:default; }
  .rx-coupon-applied { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:11px 14px; border-radius:11px; background: var(--ax-green-tint); border:1px solid var(--ax-green-border); margin-bottom:22px; font-size:12.5px; color: var(--shell-text-strong); }
`;

/** ₹ price formatted in the Indian numbering system. */
function inr(n: number): string {
  return `₹${n.toLocaleString('en-IN')}`;
}

function planMonthly(tier: PlanTierInfo, billing: BillingPeriod): number {
  return billing === 'monthly' ? tier.monthly : tier.annual;
}

/** Self-serve plans only — custom-priced tiers (PRO/agency) are sold via the
 *  contact form, not Razorpay checkout, so they're not selectable at signup. */
const SELECTABLE_PLANS = PLAN_TIERS.filter(t => !t.contactSales);

export function RegisterFlow({
  initialPlan, initialBilling, initialCoupon, loading, loadingLabel, error, onSubmit, onSwitchToLogin,
}: RegisterFlowProps) {
  const [step, setStep] = useState<'plan' | 'details' | 'verify'>('plan');
  // A custom-priced tier can't be bought self-serve — fall back to the suggested plan.
  const initialSelectable = SELECTABLE_PLANS.some(t => t.id === initialPlan)
    ? initialPlan
    : (SELECTABLE_PLANS.find(t => t.featured)?.id ?? SELECTABLE_PLANS[0].id);
  const [plan, setPlan] = useState<PlanTier>(initialSelectable);
  const [billing, setBilling] = useState<BillingPeriod>(initialBilling);

  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');

  // Coupon — applied on the details step, re-validated against the chosen plan.
  const [couponInput, setCouponInput] = useState(initialCoupon ?? '');
  const [coupon, setCoupon] = useState<CouponResult | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const selected = SELECTABLE_PLANS.find(t => t.id === plan) ?? SELECTABLE_PLANS[0];
  // An agency onboards its CLIENTS' sites from the Clients screen, so asking
  // for "your website" here is the wrong mental model — and the site it would
  // create would eat one of their paid client slots.
  const agencySignup = isAgencyTier(plan);

  const applyCoupon = async () => {
    const code = couponInput.trim();
    if (!code) return;
    setCheckingCoupon(true);
    setCouponMsg(null);
    try {
      const res = await validateCoupon({ code, plan_tier: plan, billing_period: billing });
      if (res.valid) {
        setCoupon(res);
        setCouponMsg(null);
      } else {
        setCoupon(null);
        setCouponMsg(res.message ?? 'That coupon is not valid');
      }
    } catch {
      setCoupon(null);
      setCouponMsg('Could not check coupon. Try again.');
    } finally {
      setCheckingCoupon(false);
    }
  };

  const clearCoupon = () => { setCoupon(null); setCouponInput(''); setCouponMsg(null); };

  // Details form → validate + email the code BEFORE leaving the form, so a
  // non-business work email (or any send error) surfaces here rather than on
  // the OTP screen. Advance to verify only once the code is on its way; the
  // account is created only after the OTP is confirmed (in onVerified below).
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSendError(null);
    setSending(true);
    try {
      await requestSignupOtp({ email, company_name: company });
      setStep('verify');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Could not send the code.');
    } finally {
      setSending(false);
    }
  };

  const finishRegister = () => {
    onSubmit({
      company_name: company, email, password,
      website_url: agencySignup ? null : url,
      plan_tier: plan, billing_period: billing,
      coupon_code: coupon?.valid ? coupon.code : null,
    });
  };

  return (
    <div>
      <style>{RX_CSS}</style>

      {step === 'plan' ? (
        /* ── Step 1 — choose a plan ─────────────────────────────────── */
        <div key="plan" style={{ animation: 'ax-rise .45s cubic-bezier(.16,1,.3,1) both' }}>
          <div className="rx-step-head">
            <h2 className="rx-step-title">Choose your plan</h2>
            <p className="rx-step-sub">Full access from day one. Switch or cancel anytime.</p>
          </div>

          <div className="rx-toggle" role="tablist" aria-label="Billing period">
            {(['monthly', 'annual'] as BillingPeriod[]).map(b => (
              <button
                key={b}
                type="button"
                className={`rx-toggle-btn${billing === b ? ' on' : ''}`}
                onClick={() => { setBilling(b); clearCoupon(); }}
              >
                {b === 'annual' ? 'Annual · save 20%' : 'Monthly'}
              </button>
            ))}
          </div>

          <div className="rx-plans">
            {SELECTABLE_PLANS.map(tier => {
              const sel = tier.id === plan;
              const perMonth = planMonthly(tier, billing);
              return (
                <button
                  key={tier.id}
                  type="button"
                  className={`rx-plan${sel ? ' sel' : ''}`}
                  onClick={() => { setPlan(tier.id); clearCoupon(); }}
                  aria-pressed={sel}
                >
                  <span className="rx-radio"><span className="rx-radio-dot" /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="rx-plan-name">{tier.name}</span>
                        {tier.featured && <span className="rx-badge">Popular</span>}
                      </span>
                      <span style={{ textAlign: 'right' }}>
                        <span className="rx-plan-price">{inr(perMonth)}</span>
                        <span className="rx-plan-per">/mo + GST</span>
                      </span>
                    </span>
                    <span className="rx-plan-incl" style={{ display: 'block' }}>
                      {tier.bullets.slice(0, 3).join(' · ')}
                    </span>
                    <span className="rx-plan-note" style={{ display: 'block' }}>
                      {billing === 'annual'
                        ? `${inr(tier.annualTotal)} billed yearly`
                        : 'billed monthly'}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <button type="button" className="ax-submit" onClick={() => setStep('details')}>
            Continue&nbsp;&nbsp;→
          </button>

          <p style={{ marginTop: 22, marginBottom: 0, textAlign: 'center', fontSize: 13, color: 'var(--shell-text-muted)' }}>
            Already have an account?{' '}
            <button type="button" className="ax-switch" onClick={onSwitchToLogin}>Sign In →</button>
          </p>
        </div>
      ) : step === 'details' ? (
        /* ── Step 2 — account details ───────────────────────────────── */
        <div key="details" style={{ animation: 'ax-rise .45s cubic-bezier(.16,1,.3,1) both' }}>
          <div className="rx-step-head">
            <h2 className="rx-step-title">Create your account</h2>
            <p className="rx-step-sub">One last step before you deploy your agent.</p>
          </div>

          {/* Order summary — what they're signing up for */}
          <div className="rx-summary">
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--shell-text-strong)' }}>
                {selected.name} plan
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--shell-text-muted)', marginTop: 2 }}>
                {coupon?.valid ? (
                  <>
                    <span style={{ textDecoration: 'line-through', opacity: 0.6 }}>{inr(planMonthly(selected, billing))}</span>{' '}
                    <span style={{ color: 'var(--shell-green)', fontWeight: 700 }}>
                      {inr(applyCouponToPrice(planMonthly(selected, billing), coupon))}/mo
                    </span>
                  </>
                ) : (
                  <>{inr(planMonthly(selected, billing))}/mo</>
                )}{' · '}
                {billing === 'annual' ? `${inr(selected.annualTotal)} billed yearly` : 'billed monthly'}
              </div>
            </div>
            <button type="button" className="rx-change" onClick={() => setStep('plan')}>Change</button>
          </div>

          {/* GST breakdown — the exact amount Razorpay will charge */}
          {(() => {
            const base = billing === 'monthly'
              ? (coupon?.valid ? applyCouponToPrice(selected.monthly, coupon) : selected.monthly)
              : selected.annualTotal;
            const periodLabel = billing === 'monthly' ? '/mo' : ' billed yearly';
            const row = (label: string, value: string, strong = false) => (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12,
                fontSize: strong ? 13.5 : 12.5,
                fontWeight: strong ? 800 : 500,
                color: strong ? 'var(--shell-text-strong)' : 'var(--shell-text-muted)' }}>
                <span>{label}</span><span>{value}</span>
              </div>
            );
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: '13px 15px',
                borderRadius: 13, marginBottom: 14,
                background: 'var(--ax-input-bg)', border: '1px solid var(--ax-input-border)' }}>
                {row('Plan price (excl. tax)', `${inr(base)}${periodLabel}`)}
                {row('GST (18%)', `+ ${inr(gstAmount(base))}`)}
                <div style={{ height: 1, background: 'var(--ax-input-border)', margin: '2px 0' }} />
                {row('Total payable', `${inr(grossWithGst(base))}${periodLabel}`, true)}
              </div>
            );
          })()}

          {/* Coupon */}
          {coupon?.valid ? (
            <div className="rx-coupon-applied">
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <span style={{ color: 'var(--shell-green)', fontWeight: 800 }}>✓</span>
                <span style={{ fontWeight: 700, fontFamily: 'monospace' }}>{coupon.code}</span>
                <span style={{ color: 'var(--shell-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {coupon.label || (coupon.discount_type === 'flat' ? `₹${coupon.discount_value} off` : `${coupon.discount_value}% off`)}
                </span>
              </span>
              <button type="button" className="rx-change" onClick={clearCoupon}>Remove</button>
            </div>
          ) : (
            <div className="rx-coupon">
              <input
                type="text"
                className="ax-input"
                placeholder="Coupon code (optional)"
                value={couponInput}
                onChange={e => setCouponInput(e.target.value.toUpperCase())}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }}
                style={{ flex: 1, textTransform: 'uppercase' }}
              />
              <button type="button" className="rx-coupon-apply" onClick={applyCoupon} disabled={checkingCoupon || !couponInput.trim()}>
                {checkingCoupon ? '…' : 'Apply'}
              </button>
            </div>
          )}
          {couponMsg && <div style={{ fontSize: 11.5, color: 'var(--shell-danger, #f87171)', margin: '-12px 0 16px' }}>{couponMsg}</div>}

          {(sendError || error) && (
            <div className="ax-error">
              <span className="ax-mono" style={{ fontWeight: 700, flexShrink: 0 }}>ERR</span>
              <span>{sendError || error}</span>
            </div>
          )}

          <form onSubmit={submit}>
            <div className="ax-field">
              <label className="ax-label ax-mono">COMPANY</label>
              <input required type="text" className="ax-input" placeholder="Acme Inc." value={company} onChange={e => setCompany(e.target.value)} />
            </div>
            <div className="ax-field">
              <label className="ax-label ax-mono">WORK EMAIL</label>
              <input required type="email" className="ax-input" placeholder="you@acme.com" value={email} onChange={e => setEmail(e.target.value)} />
            </div>
            <div className="ax-field">
              <label className="ax-label ax-mono">PASSWORD</label>
              <input required type="password" minLength={8} className="ax-input" placeholder="Min 8 characters" value={password} onChange={e => setPassword(e.target.value)} />
            </div>
            {agencySignup ? (
              <div className="ax-field" style={{ marginBottom: 24 }}>
                <label className="ax-label ax-mono">CLIENT WEBSITES</label>
                <p style={{ margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.6, color: 'var(--shell-text-secondary)' }}>
                  You'll add your clients' sites after payment, from the Clients
                  screen — each one in its own folder.
                </p>
              </div>
            ) : (
              <div className="ax-field" style={{ marginBottom: 24 }}>
                <label className="ax-label ax-mono">WEBSITE URL</label>
                <input required type="text" className="ax-input" placeholder="https://yoursite.com" value={url} onChange={e => setUrl(e.target.value)} />
              </div>
            )}
            <button type="submit" disabled={sending} className="ax-submit">
              {sending
                ? <><LogoMark size={16} mode="loop" color="currentColor" style={{ display: 'inline-block', verticalAlign: '-3px', marginRight: 9 }} />Sending code…</>
                : 'Continue  →'}
            </button>
            <p className="ax-mono" style={{ margin: '14px 0 0', textAlign: 'center', fontSize: 9.5, color: 'var(--shell-text-faint)', letterSpacing: 1.6 }}>
              {agencySignup
                ? 'WORK EMAIL VERIFIED · PAY TO ACTIVATE · ADD CLIENT SITES NEXT'
                : 'WORK EMAIL VERIFIED · PAY TO ACTIVATE · SITE CRAWLED AFTER PAYMENT'}
            </p>
          </form>
        </div>
      ) : (
        /* ── Step 3 — verify work email, then register + checkout ────── */
        <OtpStep
          email={email}
          company={company}
          sendOnMount={false}
          onVerified={finishRegister}
          onBack={() => { setStep('details'); setSendError(null); }}
          busy={loading}
          busyLabel={loadingLabel}
        />
      )}
    </div>
  );
}
