/**
 * AuthPage: log in, the free audit signup, paid signup and "finish your payment".
 *
 * Same visual rules as the homepage: light and minimal, ink plus the brand
 * green only, no gradients, one typeface, plain English. Always light: the
 * tokens are scoped to .au instead of following the global data-theme, so
 * arriving here from the homepage feels like the same site.
 *
 * The `au-*` classes defined here are shared by RegisterFlow, OtpStep and
 * auth/ui, which only ever render inside this page.
 *
 * The auth, email-code and checkout logic is unchanged; this file decides what
 * each state looks like and says.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Lock } from 'lucide-react';
import { workspaceActive } from '../lib/featureTiers';
import { useAuth } from '../contexts/AuthContext';
import { BrandLogo } from '../components/BrandLogo';
import { BrandWordmark } from '../components/BrandWordmark';
import { SITE_FONTS_IMPORT, FONT_SANS } from '../components/siteFonts';
import {
  openRazorpayCheckout, verifyPayment, getBillingStatus, requestSignupOtp,
  type PlanTier, type BillingPeriod, type RegisterRequest,
} from '../lib/api';
import { RegisterFlow } from './auth/RegisterFlow';
import { OtpStep } from './auth/OtpStep';
import { AuthError, Busy } from './auth/ui';

const PLAN_LABELS: Record<PlanTier, string> = {
  audit: 'Audit',
  starter: 'Starter',
  pro: 'Growth',
  agency: 'PRO',               // legacy id, still labelled for existing rows
  agency_studio: 'Studio',
  agency_pro: 'Agency',
  agency_network: 'Network',
};
// Plans that can be preselected from a ?plan= link: the single-site ladder plus
// the entry agency slab. Agency and Network stay contact-sales by design (at
// ₹50k+/mo a conversation converts better than a card box, see
// AGENCY_MODE_BUILD_PLAN.md §12); an admin provisions those accounts.
// Audit was missing here, so "Get the audit" links quietly preselected Growth.
const PLAN_TIERS: PlanTier[] = ['audit', 'starter', 'pro', 'agency_studio'];

type Mode = 'login' | 'free' | 'paid' | 'pending';

/** The explainer beside the form, per state. Copy rules: plain English, no em dashes. */
const SIDE: Record<Mode, { label: string; title: string; lead: string; listTitle: string; items: string[]; steps?: string[]; note?: string }> = {
  free: {
    label: 'Free audit',
    title: 'See what AI says about your business',
    lead: 'Add your website and OPSYRA checks whether ChatGPT, Gemini and Perplexity mention you. It is free, and you do not need a card.',
    listTitle: 'Your free audit includes',
    items: [
      'One AI visibility check on ChatGPT, Gemini and Perplexity',
      'Your overall AI readiness score',
      'Your top 5 pages to fix, in plain English',
    ],
    steps: ['Confirm your email with a 6-digit code', 'We read your website, page by page', 'Your results appear in your dashboard'],
    note: 'We only read your public pages. We never change anything on your website.',
  },
  paid: {
    label: 'Get started',
    title: 'Get your business recommended by AI',
    lead: 'Choose a plan, confirm your email and pay securely. Your dashboard opens as soon as your payment goes through.',
    listTitle: 'Simple, honest billing',
    items: [
      'Prices in rupees, with 18% GST shown before you pay',
      'Pay by UPI, card or NetBanking through Razorpay',
      'Cancel any time from your account',
    ],
    steps: ['Choose your plan', 'Add your details and confirm your email', 'Pay securely with Razorpay'],
  },
  login: {
    label: 'Welcome back',
    title: 'Log in to OPSYRA',
    lead: 'See your latest AI visibility results, page scores and content plan.',
    listTitle: 'Waiting for you inside',
    items: [
      'Whether ChatGPT, Gemini and Perplexity mention you',
      'A score and a plain-English fix for every page',
      'Your content plan and the articles written for you',
    ],
  },
  pending: {
    label: 'Almost done',
    title: 'One step left',
    lead: 'Your account is ready. Complete your payment to open your dashboard and start your first check.',
    listTitle: 'Paying is simple',
    items: [
      'Pay by UPI, card or NetBanking through Razorpay',
      'You see the full amount, with GST, before you pay',
      'Cancel any time from your account',
    ],
  },
};

const CSS = `
  ${SITE_FONTS_IMPORT}

  .au {
    --bg: #f7f7f5; --card: #ffffff; --soft: #f0f1ee; --line: #e4e5e1; --line-2: #d3d5d0;
    --ink: #0d0f0e; --ink-2: #3f4542; --ink-3: #6b716e; --ink-4: #a1a6a3;
    --green: #15803d; --green-tint: rgba(21,128,61,.07); --green-line: rgba(21,128,61,.4);
    --brand-wordmark-main: #103a28;
    min-height: 100vh; display: flex; flex-direction: column;
    background: var(--bg); color: var(--ink-2);
    font-family: ${FONT_SANS}; font-size: 15px; line-height: 1.55; -webkit-font-smoothing: antialiased;
  }
  .au .brand-logo { filter: none !important; }
  .au a:focus-visible, .au button:focus-visible { outline: 2px solid var(--green); outline-offset: 2px; border-radius: 6px; }

  .au-top { border-bottom: 1px solid var(--line); }
  .au-top-in { max-width: 1120px; height: 64px; margin: 0 auto; padding: 0 24px; display: flex; align-items: center; justify-content: space-between; }
  .au-brand { display: flex; align-items: center; gap: 10px; text-decoration: none; }
  .au-home { display: inline-flex; align-items: center; gap: 6px; padding: 8px 10px; border-radius: 8px; font-size: 14.5px; font-weight: 500; color: var(--ink-2); text-decoration: none; }
  .au-home:hover { color: var(--ink); background: var(--soft); }

  .au-main { flex: 1; display: flex; justify-content: center; padding: 56px 24px 72px; }
  .au-grid { width: 100%; max-width: 1040px; display: grid; grid-template-columns: minmax(0, 1fr) 448px; gap: 80px; align-items: start; }
  .au-side { order: -1; padding-top: 18px; }

  .au-label { display: inline-flex; align-items: center; gap: 9px; margin: 0 0 16px; font-size: 12.5px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); }
  .au-label::before { content: ''; width: 7px; height: 7px; border-radius: 2px; background: var(--green); }
  .au-side-title { margin: 0 0 14px; font-size: clamp(28px, 3vw, 38px); font-weight: 600; line-height: 1.14; letter-spacing: -.028em; color: var(--ink); text-wrap: balance; }
  .au-lead { margin: 0 0 30px; max-width: 470px; font-size: 17px; line-height: 1.6; color: var(--ink-2); }
  .au-list-title { margin: 0 0 12px; font-size: 12.5px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); }
  .au-ticks { display: flex; flex-direction: column; gap: 11px; margin: 0 0 30px; padding: 0; list-style: none; }
  .au-ticks li { display: flex; align-items: flex-start; gap: 11px; font-size: 15.5px; color: var(--ink); }
  .au-ticks svg { flex-shrink: 0; margin-top: 4px; color: var(--green); }
  .au-steps { display: flex; flex-direction: column; gap: 0; margin: 0 0 26px; padding: 0; list-style: none; border-top: 1px solid var(--line); }
  .au-steps li { display: flex; align-items: center; gap: 14px; padding: 13px 0; border-bottom: 1px solid var(--line); font-size: 15px; color: var(--ink-2); }
  .au-steps b { width: 26px; height: 26px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--line-2); background: var(--card); font-size: 13px; font-weight: 600; color: var(--ink); }
  .au-side-note { margin: 0; font-size: 14px; color: var(--ink-3); }

  .au-card {
    padding: 28px; border-radius: 18px; background: var(--card); border: 1px solid var(--line);
    box-shadow: 0 1px 2px rgba(13,15,14,.04), 0 24px 48px -36px rgba(13,15,14,.22);
  }
  .au-tabs { display: flex; gap: 4px; margin-bottom: 26px; padding: 4px; border-radius: 12px; background: var(--soft); }
  .au-tab {
    flex: 1; height: 38px; border: 0; border-radius: 9px; background: transparent; cursor: pointer;
    font: inherit; font-size: 14.5px; font-weight: 600; color: var(--ink-3); transition: background .15s, color .15s;
  }
  .au-tab:hover { color: var(--ink); }
  .au-tab.is-on { background: var(--card); color: var(--ink); box-shadow: 0 1px 3px rgba(13,15,14,.1); }
  .au-title { margin: 0 0 6px; font-size: 22px; font-weight: 600; letter-spacing: -.018em; color: var(--ink); }
  .au-sub { margin: 0 0 22px; font-size: 14.5px; line-height: 1.55; color: var(--ink-3); }
  .au-sub strong { color: var(--ink); font-weight: 600; }

  .au-field { margin-bottom: 14px; }
  .au-field label { display: block; margin-bottom: 6px; font-size: 14px; font-weight: 600; color: var(--ink); }
  .au-field small { display: block; margin-top: 6px; font-size: 13px; color: var(--ink-3); }
  .au-field p { margin: 0; font-size: 14px; line-height: 1.55; color: var(--ink-2); }
  .au-input {
    width: 100%; height: 46px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: #fff;
    font: inherit; font-size: 15px; color: var(--ink); outline: none; transition: border-color .15s, box-shadow .15s;
  }
  .au-input::placeholder { color: var(--ink-4); }
  .au-input:focus { border-color: var(--ink); box-shadow: 0 0 0 3px rgba(13,15,14,.08); }

  .au-btn {
    width: 100%; height: 48px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; margin-top: 8px;
    border: 0; border-radius: 10px; background: var(--ink); color: #fff; cursor: pointer;
    font: inherit; font-size: 15.5px; font-weight: 600; transition: background .15s, opacity .15s;
  }
  .au-btn:hover:not(:disabled) { background: #262a28; }
  .au-btn:disabled { opacity: .55; cursor: not-allowed; }
  .au-btn-line { width: auto; margin-top: 0; padding: 0 16px; background: #fff; color: var(--ink); border: 1px solid var(--line-2); }
  .au-btn-line:hover:not(:disabled) { background: #fff; border-color: var(--ink); }
  .au-link {
    padding: 0; border: 0; background: none; cursor: pointer; font: inherit; font-weight: 600; color: var(--ink);
    text-decoration: underline; text-decoration-color: var(--line-2); text-underline-offset: 3px;
  }
  .au-link:hover { text-decoration-color: var(--ink); }
  .au-link:disabled { opacity: .5; cursor: default; }
  .au-alt { margin: 20px 0 0; text-align: center; font-size: 14px; color: var(--ink-3); }
  .au-help { margin: 14px 0 0; text-align: center; font-size: 13px; color: var(--ink-3); }
  .au-help a { color: var(--ink-2); }
  .au-error {
    display: flex; align-items: flex-start; gap: 10px; margin-bottom: 18px; padding: 12px 14px;
    border-radius: 10px; background: var(--soft); border: 1px solid var(--line-2); border-left: 3px solid var(--ink);
    font-size: 14px; line-height: 1.5; color: var(--ink);
  }
  .au-error svg { flex-shrink: 0; margin-top: 1px; }

  /* Plan picker, order summary and coupon (RegisterFlow) */
  .au-back { display: inline-flex; align-items: center; gap: 6px; margin: 0 0 16px; padding: 0; border: 0; background: none; cursor: pointer; font: inherit; font-size: 14px; font-weight: 500; color: var(--ink-3); }
  .au-back:hover { color: var(--ink); }
  .au-toggle { display: inline-flex; gap: 4px; margin-bottom: 14px; padding: 4px; border-radius: 11px; background: var(--soft); }
  .au-toggle button { height: 34px; padding: 0 14px; border: 0; border-radius: 8px; background: transparent; cursor: pointer; font: inherit; font-size: 14px; font-weight: 600; color: var(--ink-3); }
  .au-toggle button.is-on { background: var(--ink); color: #fff; }
  .au-plans { display: flex; flex-direction: column; gap: 10px; margin-bottom: 14px; }
  .au-plan {
    display: flex; align-items: flex-start; gap: 12px; width: 100%; padding: 14px; text-align: left; cursor: pointer;
    border-radius: 12px; border: 1px solid var(--line-2); background: #fff; font: inherit; transition: border-color .15s, box-shadow .15s;
  }
  .au-plan:hover { border-color: var(--ink-4); }
  .au-plan.is-on { border-color: var(--ink); box-shadow: 0 0 0 1px var(--ink); }
  .au-radio { width: 18px; height: 18px; margin-top: 2px; flex-shrink: 0; border-radius: 50%; border: 1.5px solid var(--line-2); display: flex; align-items: center; justify-content: center; }
  .au-plan.is-on .au-radio { border-color: var(--green); }
  .au-radio i { width: 9px; height: 9px; border-radius: 50%; background: var(--green); transform: scale(0); transition: transform .15s; }
  .au-plan.is-on .au-radio i { transform: scale(1); }
  .au-plan-body { flex: 1; min-width: 0; }
  .au-plan-top { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
  .au-plan-name { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; color: var(--ink); }
  .au-plan-badge { padding: 2px 8px; border-radius: 6px; background: var(--ink); color: #fff; font-size: 11.5px; font-weight: 600; }
  .au-plan-price { font-size: 15px; font-weight: 600; color: var(--ink); white-space: nowrap; }
  .au-plan-price small { font-size: 12.5px; font-weight: 400; color: var(--ink-3); }
  .au-plan-desc { display: block; margin-top: 4px; font-size: 13.5px; line-height: 1.5; color: var(--ink-2); }
  .au-plan-note { display: block; margin-top: 3px; font-size: 12.5px; color: var(--ink-3); }
  .au-more { margin: 0 0 6px; font-size: 13.5px; color: var(--ink-3); }

  .au-sum { margin-bottom: 14px; padding: 14px 16px; border-radius: 12px; background: var(--soft); }
  .au-sum-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
  .au-sum-head strong { font-size: 15px; font-weight: 600; color: var(--ink); }
  .au-sum-row { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; font-size: 14px; color: var(--ink-2); font-variant-numeric: tabular-nums; }
  .au-sum-row s { color: var(--ink-4); margin-right: 6px; }
  .au-sum-total { margin-top: 8px; padding-top: 10px; border-top: 1px solid var(--line-2); font-size: 15px; font-weight: 600; color: var(--ink); }
  .au-coupon { display: flex; gap: 8px; margin-bottom: 18px; }
  .au-coupon .au-input { flex: 1; text-transform: uppercase; }
  .au-coupon .au-input::placeholder { text-transform: none; }
  .au-coupon-ok {
    display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; padding: 11px 14px;
    border-radius: 10px; border: 1px solid var(--green-line); background: var(--green-tint); font-size: 14px; color: var(--ink);
  }
  .au-coupon-ok span { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
  .au-coupon-ok svg { color: var(--green); flex-shrink: 0; }
  .au-coupon-msg { margin: -10px 0 16px; font-size: 13.5px; color: var(--ink); }
  .au-note { margin: 14px 0 0; text-align: center; font-size: 13px; color: var(--ink-3); }

  /* Email code (OtpStep) */
  .au-code { height: 58px; text-align: center; font-size: 26px; font-weight: 600; letter-spacing: .45em; padding-left: .45em; font-variant-numeric: tabular-nums; }
  .au-otp-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 18px; font-size: 14px; color: var(--ink-3); }
  .au-otp-row .au-back { margin: 0; }

  .au-foot { border-top: 1px solid var(--line); }
  .au-foot-in { max-width: 1120px; margin: 0 auto; padding: 18px 24px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px 24px; font-size: 13px; color: var(--ink-3); }
  .au-foot-in > span { display: inline-flex; align-items: center; gap: 8px; }
  .au-foot-in nav { display: flex; gap: 18px; }
  .au-foot-in a { color: var(--ink-3); text-decoration: none; }
  .au-foot-in a:hover { color: var(--ink); }

  @media (max-width: 980px) {
    .au-grid { grid-template-columns: 1fr; gap: 48px; max-width: 520px; }
    .au-side { order: 0; padding-top: 0; }
  }
  @media (max-width: 480px) {
    .au-top-in { padding: 0 16px; }
    .au-main { padding: 24px 16px 48px; }
    .au-card { padding: 22px 18px; }
    .au-foot-in { padding: 16px; }
  }
  @media (prefers-reduced-motion: reduce) { .au-radio i, .au-tab, .au-btn { transition: none !important; } }
`;

function SidePanel({ mode }: { mode: Mode }) {
  const s = SIDE[mode];
  return (
    <aside className="au-side">
      <p className="au-label">{s.label}</p>
      <h2 className="au-side-title">{s.title}</h2>
      <p className="au-lead">{s.lead}</p>
      <p className="au-list-title">{s.listTitle}</p>
      <ul className="au-ticks">
        {s.items.map(t => <li key={t}><Check size={16} strokeWidth={2.6} />{t}</li>)}
      </ul>
      {s.steps && (
        <>
          <p className="au-list-title">What happens next</p>
          <ol className="au-steps">
            {s.steps.map((t, i) => <li key={t}><b>{i + 1}</b>{t}</li>)}
          </ol>
        </>
      )}
      {s.note && <p className="au-side-note">{s.note}</p>}
    </aside>
  );
}

export default function AuthPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    authView, setAuthView, authLoading, authError, setAuthError,
    handleRegister, handleRegisterFree, handleLogin, handleLogout, currentUser, refreshUser,
  } = useAuth();

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Free-audit signup (no card). Opened by ?plan=free or the in-form toggle.
  const [freeMode, setFreeMode] = useState((searchParams.get('plan') ?? '').toLowerCase() === 'free');
  const [freeCompany, setFreeCompany] = useState('');
  const [freeEmail, setFreeEmail] = useState('');
  const [freePassword, setFreePassword] = useState('');
  // ?url= carries the address typed into the homepage hero, so it isn't asked twice.
  const [freeUrl, setFreeUrl] = useState(searchParams.get('url') ?? '');

  // A ?plan= link (homepage, pricing) is a signup intent. authView defaults to
  // 'login', so without this those CTAs landed people on the Sign In tab.
  useEffect(() => {
    if (searchParams.get('plan')) setAuthView('register');
  }, [searchParams, setAuthView]);
  const [freeStep, setFreeStep] = useState<'form' | 'verify'>('form');
  const [freeSending, setFreeSending] = useState(false);

  // Free form → validate + email the code BEFORE leaving the form, so a
  // non-business email (or any send error) shows here rather than on the OTP
  // screen. Only advance to verify once the code is actually on its way; the
  // account + crawl start only after the OTP is confirmed (finishFree).
  const onFreeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setFreeSending(true);
    try {
      await requestSignupOtp({ email: freeEmail, company_name: freeCompany });
      setFreeStep('verify');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'We could not send the code. Please try again.');
    } finally {
      setFreeSending(false);
    }
  };

  const finishFree = async () => {
    setAuthError(null);
    try {
      await handleRegisterFree({
        company_name: freeCompany, email: freeEmail,
        password: freePassword, website_url: freeUrl,
      });
      navigate('/dashboard');
    } catch {
      // Verification already passed; drop back to the form so the user can fix
      // whatever the register call rejected (e.g. duplicate email).
      setFreeStep('form');
    }
  };

  // Plan + billing period are prefilled from the homepage and Pricing page CTAs
  // (?plan=pro&billing=annual); the user confirms or changes them inside the
  // register flow. Growth (pro) is the suggested default when nothing is passed.
  const qpPlan = (searchParams.get('plan') ?? '').toLowerCase();
  const qpBilling = (searchParams.get('billing') ?? '').toLowerCase();
  const initialPlan: PlanTier = PLAN_TIERS.includes(qpPlan as PlanTier) ? (qpPlan as PlanTier) : 'pro';
  const initialBilling: BillingPeriod = qpBilling === 'annual' ? 'annual' : 'monthly';
  // Coupon can be deep-linked from the promo banner (?coupon=LAUNCH50).
  const initialCoupon = (searchParams.get('coupon') ?? '').toUpperCase() || null;

  const [paying, setPaying] = useState(false);

  const isLogin = authView === 'login';
  // Logged in but unpaid: show the "complete payment" panel instead of the form.
  const pendingPayment = currentUser?.subscription_status === 'pending_payment';
  const mode: Mode = pendingPayment ? 'pending' : isLogin ? 'login' : freeMode ? 'free' : 'paid';

  // Drive the Razorpay Checkout, then verify + unlock on success.
  const startCheckout = async (
    subscriptionId: string, keyId: string, email: string, company: string
  ) => {
    setPaying(true);
    try {
      await openRazorpayCheckout({
        keyId, subscriptionId, name: company || email, email, companyName: company,
        onSuccess: async (vr) => {
          try {
            await verifyPayment(vr);
            await refreshUser();
            navigate('/dashboard');
          } catch (err) {
            setAuthError(err instanceof Error ? err.message : 'We could not confirm your payment. Please contact support.');
          } finally {
            setPaying(false);
          }
        },
        onDismiss: () => {
          setPaying(false);
          setAuthError('Your payment was not completed. You can finish it any time.');
        },
      });
    } catch (err) {
      setPaying(false);
      setAuthError(err instanceof Error ? err.message : 'We could not open the payment window. Please try again.');
    }
  };

  const handleRegisterSubmit = async (payload: RegisterRequest) => {
    setAuthError(null);
    try {
      const res = await handleRegister(payload);
      if (!res.subscription_id || !res.razorpay_key_id) {
        setAuthError('Payments are not set up yet. Please contact support.');
        return;
      }
      await startCheckout(res.subscription_id, res.razorpay_key_id, payload.email, payload.company_name);
    } catch { /* error shown via authError */ }
  };

  // Resume checkout for an already-registered, still-unpaid account.
  const resumeCheckout = async () => {
    setAuthError(null);
    try {
      const status = await getBillingStatus();
      if (!status.subscription_id || !status.razorpay_key_id) {
        setAuthError('We could not find a payment waiting for this account. Please contact support.');
        return;
      }
      await startCheckout(
        status.subscription_id, status.razorpay_key_id,
        currentUser?.email ?? '', currentUser?.company_name ?? '',
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'We could not reopen the payment. Please try again.');
    }
  };

  const onLogin = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await handleLogin(loginEmail, loginPassword);
      // Unpaid accounts stay on /auth to finish checkout (route guard enforces
      // this too). Read the ORG: an agency's plan never reaches the user row,
      // so a paid agency owner was being held on the activation screen.
      if (workspaceActive(res.user, res.org ?? null)) navigate('/dashboard');
    } catch { /* error shown via authError */ }
  };

  const switchView = (v: 'login' | 'register') => { setAuthView(v); setAuthError(null); };
  const planLabel = currentUser?.plan_tier ? PLAN_LABELS[currentUser.plan_tier as PlanTier] ?? currentUser.plan_tier : '';

  return (
    <div className="au">
      <style>{CSS}</style>

      <header className="au-top">
        <div className="au-top-in">
          <Link to="/" className="au-brand" aria-label="OPSYRA home">
            <BrandLogo size={28} />
            <BrandWordmark size={16} />
          </Link>
          <Link to="/" className="au-home"><ArrowLeft size={16} /> Back to home</Link>
        </div>
      </header>

      <main className="au-main">
        <div className="au-grid">
          <section className="au-card" aria-label="Account">
            {pendingPayment ? (
              <>
                <h1 className="au-title">Complete your payment</h1>
                <p className="au-sub">
                  <strong>{currentUser?.email}</strong> is registered but not active yet.
                  Pay for your {planLabel} plan to open your dashboard.
                </p>
                {authError && <AuthError>{authError}</AuthError>}
                <button type="button" onClick={resumeCheckout} disabled={paying} className="au-btn">
                  {paying ? <Busy label="Opening secure checkout…" /> : <>Pay now <ArrowRight size={16} strokeWidth={2.2} /></>}
                </button>
                <p className="au-alt">
                  <button type="button" className="au-link" onClick={handleLogout}>Use a different account</button>
                </p>
              </>
            ) : (
              <>
                <div className="au-tabs">
                  <button type="button" className={`au-tab${isLogin ? ' is-on' : ''}`} aria-pressed={isLogin} onClick={() => switchView('login')}>Log in</button>
                  <button type="button" className={`au-tab${!isLogin ? ' is-on' : ''}`} aria-pressed={!isLogin} onClick={() => switchView('register')}>Create account</button>
                </div>

                {isLogin ? (
                  <>
                    <h1 className="au-title">Log in</h1>
                    <p className="au-sub">Welcome back. Use the email you signed up with.</p>
                    {authError && <AuthError>{authError}</AuthError>}
                    <form onSubmit={onLogin}>
                      <div className="au-field">
                        <label htmlFor="au-login-email">Email</label>
                        <input id="au-login-email" required type="email" autoComplete="email" className="au-input" placeholder="you@company.com" value={loginEmail} onChange={e => setLoginEmail(e.target.value)} />
                      </div>
                      <div className="au-field">
                        <label htmlFor="au-login-pass">Password</label>
                        <input id="au-login-pass" required type="password" autoComplete="current-password" className="au-input" placeholder="Your password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} />
                      </div>
                      <button type="submit" disabled={authLoading} className="au-btn">
                        {authLoading ? <Busy label="Logging in…" /> : <>Log in <ArrowRight size={16} strokeWidth={2.2} /></>}
                      </button>
                    </form>
                    <p className="au-help">Forgot your password? Email <a href="mailto:support@opsyra.in">support@opsyra.in</a> and we will help.</p>
                    <p className="au-alt">
                      New to OPSYRA?{' '}
                      <button type="button" className="au-link" onClick={() => { setFreeMode(true); switchView('register'); }}>Start a free audit</button>
                    </p>
                  </>
                ) : freeMode ? (
                  freeStep === 'verify' ? (
                    <OtpStep
                      email={freeEmail}
                      company={freeCompany}
                      sendOnMount={false}
                      onVerified={finishFree}
                      onBack={() => { setFreeStep('form'); setAuthError(null); }}
                      busy={authLoading}
                      busyLabel="Starting your audit…"
                    />
                  ) : (
                    <>
                      <h1 className="au-title">Start your free audit</h1>
                      <p className="au-sub">No card needed. We will email you a 6-digit code to confirm it is you.</p>
                      {authError && <AuthError>{authError}</AuthError>}
                      <form onSubmit={onFreeSubmit}>
                        <div className="au-field">
                          <label htmlFor="au-free-url">Your website</label>
                          <input id="au-free-url" required inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} className="au-input" placeholder="yourwebsite.com" value={freeUrl} onChange={e => setFreeUrl(e.target.value)} />
                        </div>
                        <div className="au-field">
                          <label htmlFor="au-free-company">Company name</label>
                          <input id="au-free-company" required autoComplete="organization" className="au-input" placeholder="Your company" value={freeCompany} onChange={e => setFreeCompany(e.target.value)} />
                        </div>
                        <div className="au-field">
                          <label htmlFor="au-free-email">Work email</label>
                          <input id="au-free-email" required type="email" autoComplete="email" className="au-input" placeholder="you@company.com" value={freeEmail} onChange={e => setFreeEmail(e.target.value)} />
                          <small>Use your company email address.</small>
                        </div>
                        <div className="au-field">
                          <label htmlFor="au-free-pass">Create a password</label>
                          <input id="au-free-pass" required type="password" minLength={6} autoComplete="new-password" className="au-input" placeholder="At least 6 characters" value={freePassword} onChange={e => setFreePassword(e.target.value)} />
                        </div>
                        <button type="submit" disabled={freeSending} className="au-btn">
                          {freeSending ? <Busy label="Sending your code…" /> : <>Continue <ArrowRight size={16} strokeWidth={2.2} /></>}
                        </button>
                      </form>
                      <p className="au-alt">
                        Want the full platform?{' '}
                        <button type="button" className="au-link" onClick={() => { setFreeMode(false); setAuthError(null); }}>See paid plans</button>
                      </p>
                    </>
                  )
                ) : (
                  <>
                    <RegisterFlow
                      initialPlan={initialPlan}
                      initialBilling={initialBilling}
                      initialCoupon={initialCoupon}
                      loading={authLoading || paying}
                      loadingLabel={authLoading ? 'Creating your account…' : 'Opening secure checkout…'}
                      error={authError}
                      onSubmit={handleRegisterSubmit}
                      onSwitchToLogin={() => switchView('login')}
                    />
                    <p className="au-alt">
                      Not ready to pay?{' '}
                      <button type="button" className="au-link" onClick={() => { setFreeMode(true); setAuthError(null); }}>Start a free audit</button>
                    </p>
                  </>
                )}
              </>
            )}
          </section>

          <SidePanel mode={mode} />
        </div>
      </main>

      <footer className="au-foot">
        <div className="au-foot-in">
          <span><Lock size={14} aria-hidden="true" /> Payments are processed securely by Razorpay. UPI, cards and NetBanking accepted.</span>
          <nav aria-label="Legal">
            <Link to="/terms">Terms</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/refund-policy">Refunds</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
