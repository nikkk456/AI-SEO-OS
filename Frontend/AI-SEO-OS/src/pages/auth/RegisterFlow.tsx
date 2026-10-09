/**
 * RegisterFlow: the paid "create account" flow.
 *
 * Step 1 "Choose your plan": billing toggle and selectable plan cards with the
 *   price and a plain-English summary of each (Growth preselected only as the
 *   suggestion; the user picks).
 * Step 2 "Your details": the order summary with the GST breakdown Razorpay will
 *   charge, an optional coupon, and the account fields.
 * Step 3: confirm the work email with a code, then register and open checkout.
 *
 * Self-contained: owns the register form state and the step. The parent only
 * supplies the submit handler (which registers and opens Razorpay checkout),
 * loading/error state, and a "switch to log in" callback. Styled by the `au-*`
 * classes AuthPage defines.
 */
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { PLAN_TIERS, gstAmount, grossWithGst, type PlanTierInfo } from '../../lib/plans';
import { isAgencyTier } from '../../lib/featureTiers';
import {
  requestSignupOtp, validateCoupon, applyCouponToPrice,
  type PlanTier, type BillingPeriod, type RegisterRequest, type CouponResult,
} from '../../lib/api';
import { PLAN_COPY } from '../../lib/planCopy';
import { OtpStep } from './OtpStep';
import { AuthError, Busy } from './ui';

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

/** ₹ price formatted in the Indian numbering system. */
function inr(n: number): string {
  return `₹${n.toLocaleString('en-IN')}`;
}

function planMonthly(tier: PlanTierInfo, billing: BillingPeriod): number {
  return billing === 'monthly' ? tier.monthly : tier.annual;
}

/** Self-serve plans only: custom-priced tiers are sold through the contact form. */
const SELECTABLE_PLANS = PLAN_TIERS.filter(t => !t.contactSales);

export function RegisterFlow({
  initialPlan, initialBilling, initialCoupon, loading, loadingLabel, error, onSubmit, onSwitchToLogin,
}: RegisterFlowProps) {
  const [step, setStep] = useState<'plan' | 'details' | 'verify'>('plan');
  // A custom-priced tier can't be bought self-serve, so fall back to the suggested plan.
  const initialSelectable = SELECTABLE_PLANS.some(t => t.id === initialPlan)
    ? initialPlan
    : (SELECTABLE_PLANS.find(t => t.featured)?.id ?? SELECTABLE_PLANS[0].id);
  const [plan, setPlan] = useState<PlanTier>(initialSelectable);
  const [billing, setBilling] = useState<BillingPeriod>(initialBilling);

  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');

  // Coupon: applied on the details step, re-validated against the chosen plan.
  const [couponInput, setCouponInput] = useState(initialCoupon ?? '');
  const [coupon, setCoupon] = useState<CouponResult | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const selected = SELECTABLE_PLANS.find(t => t.id === plan) ?? SELECTABLE_PLANS[0];
  // A monthly-only plan (Audit) has no yearly Razorpay plan, so whatever the
  // toggle says, it is shown and bought monthly. Sending "annual" failed at checkout.
  const billingFor = (t: PlanTierInfo): BillingPeriod => (t.monthlyOnly ? 'monthly' : billing);
  const effBilling = billingFor(selected);
  // An agency onboards its CLIENTS' sites from the Clients screen, so asking
  // for "your website" here is the wrong mental model, and the site it would
  // create would eat one of their paid client slots.
  const agencySignup = isAgencyTier(plan);

  const applyCoupon = async () => {
    const code = couponInput.trim();
    if (!code) return;
    setCheckingCoupon(true);
    setCouponMsg(null);
    try {
      const res = await validateCoupon({ code, plan_tier: plan, billing_period: effBilling });
      if (res.valid) {
        setCoupon(res);
        setCouponMsg(null);
      } else {
        setCoupon(null);
        setCouponMsg(res.message ?? 'That coupon is not valid.');
      }
    } catch {
      setCoupon(null);
      setCouponMsg('We could not check that coupon. Please try again.');
    } finally {
      setCheckingCoupon(false);
    }
  };

  const clearCoupon = () => { setCoupon(null); setCouponInput(''); setCouponMsg(null); };

  // Details form → validate + email the code BEFORE leaving the form, so a
  // non-business work email (or any send error) surfaces here rather than on
  // the code screen. Advance to verify only once the code is on its way; the
  // account is created only after the code is confirmed (finishRegister).
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSendError(null);
    setSending(true);
    try {
      await requestSignupOtp({ email, company_name: company });
      setStep('verify');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'We could not send the code. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const finishRegister = () => {
    onSubmit({
      company_name: company, email, password,
      website_url: agencySignup ? null : url,
      plan_tier: plan, billing_period: effBilling,
      coupon_code: coupon?.valid ? coupon.code : null,
    });
  };

  if (step === 'verify') {
    return (
      <OtpStep
        email={email}
        company={company}
        sendOnMount={false}
        onVerified={finishRegister}
        onBack={() => { setStep('details'); setSendError(null); }}
        busy={loading}
        busyLabel={loadingLabel}
      />
    );
  }

  if (step === 'plan') {
    return (
      <div>
        <h1 className="au-title">Choose your plan</h1>
        <p className="au-sub">Prices are in rupees. 18% GST is added, and you see the total before you pay.</p>

        <div className="au-toggle" role="group" aria-label="Billing period">
          {(['monthly', 'annual'] as BillingPeriod[]).map(b => (
            <button
              key={b}
              type="button"
              className={billing === b ? 'is-on' : ''}
              aria-pressed={billing === b}
              onClick={() => { setBilling(b); clearCoupon(); }}
            >
              {b === 'annual' ? 'Yearly, save 20%' : 'Monthly'}
            </button>
          ))}
        </div>

        <div className="au-plans">
          {SELECTABLE_PLANS.map(tier => {
            const sel = tier.id === plan;
            const b = billingFor(tier);
            return (
              <button
                key={tier.id}
                type="button"
                className={`au-plan${sel ? ' is-on' : ''}`}
                onClick={() => { setPlan(tier.id); clearCoupon(); }}
                aria-pressed={sel}
              >
                <span className="au-radio" aria-hidden="true"><i /></span>
                <span className="au-plan-body">
                  <span className="au-plan-top">
                    <span className="au-plan-name">
                      {tier.name}
                      {tier.featured && <span className="au-plan-badge">Recommended</span>}
                    </span>
                    <span className="au-plan-price">{inr(planMonthly(tier, b))}<small> /month + GST</small></span>
                  </span>
                  <span className="au-plan-desc">{PLAN_COPY[tier.id]?.summary ?? tier.tagline}</span>
                  <span className="au-plan-note">
                    {tier.monthlyOnly
                      ? 'Billed monthly. Cancel any time.'
                      : b === 'annual' ? `${inr(tier.annualTotal)} billed once a year` : 'Billed monthly. Cancel any time.'}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <button type="button" className="au-btn" onClick={() => setStep('details')}>
          Continue with {selected.name} <ArrowRight size={16} strokeWidth={2.2} />
        </button>

        <p className="au-alt">
          Already have an account?{' '}
          <button type="button" className="au-link" onClick={onSwitchToLogin}>Log in</button>
        </p>
      </div>
    );
  }

  // Step 2: details, with the exact amount Razorpay will charge.
  const discounted = effBilling === 'monthly' && coupon?.valid;
  const base = effBilling === 'monthly'
    ? (coupon?.valid ? applyCouponToPrice(selected.monthly, coupon) : selected.monthly)
    : selected.annualTotal;
  const per = effBilling === 'monthly' ? 'a month' : 'a year';

  return (
    <div>
      <button type="button" className="au-back" onClick={() => setStep('plan')}>
        <ArrowLeft size={15} /> Change plan
      </button>
      <h1 className="au-title">Your details</h1>
      <p className="au-sub">We will email you a 6-digit code to confirm it is you. Then you pay securely with Razorpay.</p>

      <div className="au-sum">
        <div className="au-sum-head">
          <strong>{selected.name} plan</strong>
          <span>{effBilling === 'monthly' ? 'Billed monthly' : 'Billed yearly'}</span>
        </div>
        <div className="au-sum-row">
          <span>Plan price</span>
          <span>{discounted && <s>{inr(selected.monthly)}</s>}{inr(base)}</span>
        </div>
        <div className="au-sum-row"><span>GST (18%)</span><span>+ {inr(gstAmount(base))}</span></div>
        <div className="au-sum-row au-sum-total"><span>You pay</span><span>{inr(grossWithGst(base))} {per}</span></div>
      </div>

      {coupon?.valid ? (
        <div className="au-coupon-ok">
          <span>
            <Check size={15} strokeWidth={2.6} />
            <b>{coupon.code}</b>
            <span>{coupon.label || (coupon.discount_type === 'flat' ? `₹${coupon.discount_value} off` : `${coupon.discount_value}% off`)}</span>
          </span>
          <button type="button" className="au-link" onClick={clearCoupon}>Remove</button>
        </div>
      ) : (
        <div className="au-coupon">
          <input
            type="text"
            className="au-input"
            aria-label="Coupon code"
            placeholder="Coupon code (optional)"
            value={couponInput}
            onChange={e => setCouponInput(e.target.value.toUpperCase())}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }}
          />
          <button type="button" className="au-btn au-btn-line" onClick={applyCoupon} disabled={checkingCoupon || !couponInput.trim()}>
            {checkingCoupon ? 'Checking…' : 'Apply'}
          </button>
        </div>
      )}
      {couponMsg && <p className="au-coupon-msg">{couponMsg}</p>}

      {(sendError || error) && <AuthError>{sendError || error}</AuthError>}

      <form onSubmit={submit}>
        <div className="au-field">
          <label htmlFor="au-reg-company">Company name</label>
          <input id="au-reg-company" required type="text" autoComplete="organization" className="au-input" placeholder="Your company" value={company} onChange={e => setCompany(e.target.value)} />
        </div>
        <div className="au-field">
          <label htmlFor="au-reg-email">Work email</label>
          <input id="au-reg-email" required type="email" autoComplete="email" className="au-input" placeholder="you@company.com" value={email} onChange={e => setEmail(e.target.value)} />
          <small>Use your company email address.</small>
        </div>
        <div className="au-field">
          <label htmlFor="au-reg-pass">Create a password</label>
          <input id="au-reg-pass" required type="password" minLength={8} autoComplete="new-password" className="au-input" placeholder="At least 8 characters" value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        {agencySignup ? (
          <div className="au-field">
            <label>Client websites</label>
            <p>You will add your clients’ websites after payment, from the Clients screen. Each one gets its own space.</p>
          </div>
        ) : (
          <div className="au-field">
            <label htmlFor="au-reg-url">Your website</label>
            <input id="au-reg-url" required type="text" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} className="au-input" placeholder="yourwebsite.com" value={url} onChange={e => setUrl(e.target.value)} />
          </div>
        )}
        <button type="submit" disabled={sending} className="au-btn">
          {sending ? <Busy label="Sending your code…" /> : <>Continue <ArrowRight size={16} strokeWidth={2.2} /></>}
        </button>
        <p className="au-note">
          {agencySignup
            ? 'Next: confirm your email and pay. Then add your client websites.'
            : 'Next: confirm your email and pay. We start checking your website once your payment goes through.'}
        </p>
      </form>
    </div>
  );
}
