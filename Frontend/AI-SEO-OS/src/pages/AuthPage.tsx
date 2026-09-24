/**
 * AuthPage — animated sign-in / register experience.
 *
 * Matches the landing page "AI command center" language: aurora field +
 * engineering grid, glass panels, staggered entrances, sliding tab pill,
 * glowing focus states, shimmer CTA. Fully theme-aware (dark + light via
 * the data-theme attribute) — all auth logic is unchanged from before.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { workspaceActive } from '../lib/featureTiers';
import { useAuth } from '../contexts/AuthContext';
import { ThemeToggle } from '../components/shell';
import { BrandLogo } from '../components/BrandLogo';
import { BrandWordmark } from '../components/BrandWordmark';
import { LogoMark } from '../components/LogoMark';
import {
  openRazorpayCheckout, verifyPayment, getBillingStatus, requestSignupOtp,
  type PlanTier, type BillingPeriod, type RegisterRequest,
} from '../lib/api';
import { RegisterFlow } from './auth/RegisterFlow';
import { OtpStep } from './auth/OtpStep';

const PLAN_LABELS: Record<PlanTier, string> = {
  audit: 'Audit',
  starter: 'Starter',
  pro: 'Growth',
  agency: 'PRO',               // legacy id — still labelled for existing rows
  agency_studio: 'Studio',
  agency_pro: 'Agency',
  agency_network: 'Network',
};
// Self-serve signup: the single-site ladder plus the entry agency slab.
//
// Studio is self-serve (its Razorpay plans exist as of Phase 7); Agency and
// Network stay contact-sales by design — at ₹50k+/mo a conversation converts
// better than a card box (AGENCY_MODE_BUILD_PLAN.md §12), and an admin turns
// the signed deal into an account with /admin/provision-agency.
const PLAN_TIERS: PlanTier[] = ['starter', 'pro', 'agency_studio'];

const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap');

  :root {
    --ax-bg:           #050608;
    --ax-grid:         rgba(255,255,255,.035);
    --ax-glow-a:       rgba(0,217,126,.16);
    --ax-glow-b:       rgba(34,211,238,.1);
    --ax-glow-c:       rgba(167,139,250,.12);
    --ax-card-bg:      rgba(255,255,255,.025);
    --ax-card-border:  rgba(255,255,255,.09);
    --ax-glass:        rgba(10,12,15,.66);
    --ax-input-bg:     rgba(255,255,255,.03);
    --ax-input-border: rgba(255,255,255,.1);
    --ax-tab-bg:       rgba(255,255,255,.04);
    --ax-tab-active:   rgba(0,217,126,.13);
    --ax-green-tint:   rgba(0,217,126,.08);
    --ax-green-border: rgba(0,217,126,.28);
    --ax-focus-ring:   rgba(0,217,126,.18);
    --ax-btn-glow:     0 0 0 1px rgba(0,217,126,.4), 0 8px 32px rgba(0,217,126,.32);
    --ax-btn-glow-h:   0 0 0 1px rgba(0,217,126,.6), 0 12px 44px rgba(0,217,126,.48);
    --ax-grad:         linear-gradient(100deg, #00d97e, #22d3ee, #a78bfa);
    --ax-shadow:       0 30px 80px rgba(0,0,0,.5);
  }
  :root[data-theme="light"] {
    --ax-bg:           #f7f9fc;
    --ax-grid:         rgba(15,23,42,.05);
    --ax-glow-a:       rgba(16,185,129,.15);
    --ax-glow-b:       rgba(14,165,233,.11);
    --ax-glow-c:       rgba(139,92,246,.09);
    --ax-card-bg:      rgba(255,255,255,.85);
    --ax-card-border:  rgba(15,23,42,.09);
    --ax-glass:        rgba(255,255,255,.75);
    --ax-input-bg:     rgba(255,255,255,.9);
    --ax-input-border: rgba(15,23,42,.14);
    --ax-tab-bg:       rgba(15,23,42,.05);
    --ax-tab-active:   rgba(21,128,61,.12);
    --ax-green-tint:   rgba(21,128,61,.07);
    --ax-green-border: rgba(21,128,61,.3);
    --ax-focus-ring:   rgba(21,128,61,.16);
    --ax-btn-glow:     0 0 0 1px rgba(21,128,61,.35), 0 8px 28px rgba(21,128,61,.28);
    --ax-btn-glow-h:   0 0 0 1px rgba(21,128,61,.55), 0 12px 40px rgba(21,128,61,.4);
    --ax-grad:         linear-gradient(100deg, #059669, #0891b2, #7c3aed);
    --ax-shadow:       0 30px 80px rgba(15,23,42,.12);
  }
  :root[data-theme="light"] .ax-submit { color: #fff; }

  @keyframes ax-rise   { from { opacity:0; transform: translateY(28px); filter: blur(6px); } to { opacity:1; transform:none; filter: blur(0); } }
  @keyframes ax-fade   { from { opacity:0; } to { opacity:1; } }
  @keyframes ax-drift-a { 0%,100% { transform: translate(0,0) scale(1); } 50% { transform: translate(60px,-45px) scale(1.15); } }
  @keyframes ax-drift-b { 0%,100% { transform: translate(0,0) scale(1.08); } 50% { transform: translate(-50px,40px) scale(.94); } }
  @keyframes ax-grad-move { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
  @keyframes ax-ping   { 0% { transform: scale(1); opacity:.7; } 100% { transform: scale(2.6); opacity:0; } }
  @keyframes ax-blink  { 0%,49% { opacity:1; } 50%,100% { opacity:0; } }
  @keyframes ax-shake  { 0%,100% { transform: translateX(0); } 20% { transform: translateX(-7px); } 40% { transform: translateX(7px); } 60% { transform: translateX(-4px); } 80% { transform: translateX(4px); } }
  @keyframes ax-shimmer { 0% { transform: translateX(-150%) skewX(-18deg); } 100% { transform: translateX(280%) skewX(-18deg); } }
  @keyframes ax-spin   { to { transform: rotate(360deg); } }

  .ax-root {
    min-height: 100vh; position: relative; overflow: hidden;
    background: var(--ax-bg); color: var(--shell-text-primary);
    font-family: 'Space Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
    display: flex; flex-direction: column;
  }
  .ax-mono { font-family: 'JetBrains Mono', 'Courier New', monospace; }

  .ax-orb { position:absolute; border-radius:50%; filter: blur(95px); pointer-events:none; }
  .ax-orb-a { background: var(--ax-glow-a); animation: ax-drift-a 17s ease-in-out infinite; }
  .ax-orb-b { background: var(--ax-glow-b); animation: ax-drift-b 23s ease-in-out infinite; }
  .ax-orb-c { background: var(--ax-glow-c); animation: ax-drift-a 28s ease-in-out infinite reverse; }
  .ax-gridbg {
    position:absolute; inset:0; pointer-events:none;
    background-image:
      linear-gradient(var(--ax-grid) 1px, transparent 1px),
      linear-gradient(90deg, var(--ax-grid) 1px, transparent 1px);
    background-size: 56px 56px;
    -webkit-mask-image: radial-gradient(ellipse 85% 85% at 50% 35%, #000 30%, transparent 78%);
            mask-image: radial-gradient(ellipse 85% 85% at 50% 35%, #000 30%, transparent 78%);
  }

  .ax-grad-text {
    background: var(--ax-grad); background-size: 200% auto;
    -webkit-background-clip: text; background-clip: text;
    color: transparent; -webkit-text-fill-color: transparent;
    animation: ax-grad-move 7s linear infinite;
  }

  .ax-rise   { animation: ax-rise .9s cubic-bezier(.16,1,.3,1) both; }
  .ax-blinkc { animation: ax-blink .65s step-end infinite; }

  .ax-back {
    display:flex; align-items:center; gap:7px;
    background: var(--ax-card-bg); border:1px solid var(--ax-card-border);
    color: var(--shell-text-secondary); font-size:13px; font-weight:600; cursor:pointer;
    font-family:inherit; padding:8px 16px; border-radius:11px;
    backdrop-filter: blur(10px);
    transition: border-color .2s, color .2s, transform .2s;
  }
  .ax-back:hover { color: var(--shell-text-strong); border-color: var(--ax-green-border); transform: translateY(-1px); }

  /* form card */
  .ax-card {
    width:100%; max-width: 440px; border-radius: 22px; position: relative;
    background: var(--ax-glass); border: 1px solid var(--ax-card-border);
    backdrop-filter: blur(22px); -webkit-backdrop-filter: blur(22px);
    box-shadow: var(--ax-shadow); padding: 34px 34px 30px; box-sizing: border-box;
  }
  .ax-card::before {
    content:''; position:absolute; top:0; left:10%; right:10%; height:1px;
    background: linear-gradient(90deg, transparent, var(--shell-green), transparent); opacity:.6;
  }

  /* sliding tabs */
  .ax-tabs {
    position:relative; display:flex; background: var(--ax-tab-bg);
    border:1px solid var(--ax-card-border); border-radius: 13px; padding:4px; margin-bottom: 28px;
  }
  .ax-tab-pill {
    position:absolute; top:4px; bottom:4px; width: calc(50% - 4px); border-radius: 10px;
    background: var(--ax-tab-active); border:1px solid var(--ax-green-border);
    transition: transform .35s cubic-bezier(.16,1,.3,1);
  }
  .ax-tab {
    flex:1; position:relative; z-index:1; padding: 10px 0; font-size:13.5px; font-weight:700;
    background:none; border:none; cursor:pointer; font-family:inherit; border-radius:10px;
    color: var(--shell-text-muted); transition: color .25s;
  }
  .ax-tab.active { color: var(--shell-green); }

  /* inputs */
  .ax-field { margin-bottom: 16px; }
  .ax-label {
    display:flex; align-items:center; gap:6px; font-size:10px; font-weight:700;
    color: var(--shell-text-muted); letter-spacing:1.8px; margin-bottom:7px;
  }
  .ax-input {
    width:100%; box-sizing:border-box; padding:12px 15px; font-size:14px; font-family:inherit;
    background: var(--ax-input-bg); color: var(--shell-text-primary);
    border:1px solid var(--ax-input-border); border-radius:11px; outline:none;
    transition: border-color .2s, box-shadow .25s, background .2s;
  }
  .ax-input::placeholder { color: var(--shell-text-faint); }
  .ax-input:focus {
    border-color: var(--shell-green);
    box-shadow: 0 0 0 4px var(--ax-focus-ring);
    background: var(--ax-green-tint);
  }

  /* submit */
  .ax-submit {
    position:relative; overflow:hidden; width:100%;
    padding:15px; font-size:15px; font-weight:700; font-family:inherit;
    background: var(--shell-green); color:#03130b; border:none; border-radius:13px; cursor:pointer;
    box-shadow: var(--ax-btn-glow);
    transition: transform .2s cubic-bezier(.16,1,.3,1), box-shadow .25s, opacity .2s;
  }
  .ax-submit:hover:not(:disabled) { transform: translateY(-2px); box-shadow: var(--ax-btn-glow-h); }
  .ax-submit:disabled { opacity:.55; cursor:not-allowed; }
  .ax-submit::after {
    content:''; position:absolute; top:0; bottom:0; width:42%;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,.5), transparent);
    transform: translateX(-150%) skewX(-18deg);
  }
  .ax-submit:hover:not(:disabled)::after { animation: ax-shimmer .9s ease; }
  .ax-spinner {
    display:inline-block; width:14px; height:14px; border-radius:50%;
    border:2px solid rgba(0,0,0,.25); border-top-color: rgba(0,0,0,.85);
    animation: ax-spin .7s linear infinite; vertical-align: -2px; margin-right: 9px;
  }
  :root[data-theme="light"] .ax-spinner { border-color: rgba(255,255,255,.35); border-top-color:#fff; }

  .ax-error {
    display:flex; align-items:flex-start; gap:10px;
    padding:12px 15px; border-radius:11px; margin-bottom:20px;
    background: rgba(239,68,68,.08); border:1px solid rgba(239,68,68,.3);
    font-size:12.5px; color:#f87171; line-height:1.6;
    animation: ax-shake .45s ease;
  }
  :root[data-theme="light"] .ax-error { color:#dc2626; background:#fef2f2; border-color:#fecaca; }

  .ax-switch {
    background:none; border:none; color: var(--shell-green); cursor:pointer;
    font-size:13px; font-family:inherit; font-weight:700; padding:0;
    transition: opacity .18s;
  }
  .ax-switch:hover { opacity:.75; }

  .ax-feature { display:flex; align-items:flex-start; gap:14px; }
  .ax-feature-icon {
    width:36px; height:36px; border-radius:11px; flex-shrink:0;
    background: var(--ax-green-tint); border:1px solid var(--ax-green-border);
    display:flex; align-items:center; justify-content:center;
    box-shadow: 0 0 16px var(--ax-glow-a);
  }
  .ax-dot { position:relative; width:7px; height:7px; border-radius:50%; background: var(--shell-green); }
  .ax-dot::after { content:''; position:absolute; inset:0; border-radius:50%; background: var(--shell-green); animation: ax-ping 1.8s cubic-bezier(0,0,.2,1) infinite; }

  @media (max-width: 920px) {
    .ax-left { display:none !important; }
    .ax-body { justify-content: center !important; }
  }
  @media (prefers-reduced-motion: reduce) {
    .ax-orb, .ax-grad-text, .ax-dot::after { animation: none !important; }
    .ax-rise { animation: none !important; opacity:1 !important; }
  }
`;

const TICKER = [
  'crawling 312 pages…',
  'scoring 11 citability signals…',
  'mapping topical authority zones…',
  'validating content gaps…',
  'probing answer engines for citations…',
  'compiling 12-week roadmap…',
];

function LiveTicker() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI(v => (v + 1) % TICKER.length), 2400);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="ax-mono" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: 'var(--shell-text-muted)' }}>
      <span style={{ color: 'var(--shell-green)', fontWeight: 700 }}>$</span>
      <span key={i} style={{ animation: 'ax-fade .5s ease both' }}>{TICKER[i]}</span>
      <span className="ax-blinkc" style={{ color: 'var(--shell-green)' }}>▍</span>
    </div>
  );
}

function Logo({ size = 30 }: { size?: number }) {
  return <BrandLogo size={size} />;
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
  const [freeUrl, setFreeUrl] = useState('');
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
      setAuthError(err instanceof Error ? err.message : 'Could not send the code.');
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

  // Plan + billing period are prefilled from the Pricing page CTA
  // (?plan=pro&billing=annual); the user confirms or changes them inside the
  // register flow. Pro is the suggested default when nothing is passed.
  const qpPlan = (searchParams.get('plan') ?? '').toLowerCase();
  const qpBilling = (searchParams.get('billing') ?? '').toLowerCase();
  const initialPlan: PlanTier = PLAN_TIERS.includes(qpPlan as PlanTier) ? (qpPlan as PlanTier) : 'pro';
  const initialBilling: BillingPeriod = qpBilling === 'annual' ? 'annual' : 'monthly';
  // Coupon can be deep-linked from the promo banner (?coupon=LAUNCH50).
  const initialCoupon = (searchParams.get('coupon') ?? '').toUpperCase() || null;

  const [paying, setPaying] = useState(false);

  const isLogin = authView === 'login';
  // Logged in but unpaid — show the "complete payment" resume panel instead of the form.
  const pendingPayment = currentUser?.subscription_status === 'pending_payment';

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
            setAuthError(err instanceof Error ? err.message : 'Payment verification failed');
          } finally {
            setPaying(false);
          }
        },
        onDismiss: () => {
          setPaying(false);
          setAuthError('Payment was not completed — you can resume it any time.');
        },
      });
    } catch (err) {
      setPaying(false);
      setAuthError(err instanceof Error ? err.message : 'Could not open checkout');
    }
  };

  const handleRegisterSubmit = async (payload: RegisterRequest) => {
    setAuthError(null);
    try {
      const res = await handleRegister(payload);
      if (!res.subscription_id || !res.razorpay_key_id) {
        setAuthError('Payments are not configured yet. Please contact support.');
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
        setAuthError('No pending subscription found. Please contact support.');
        return;
      }
      await startCheckout(
        status.subscription_id, status.razorpay_key_id,
        currentUser?.email ?? '', currentUser?.company_name ?? '',
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not resume payment');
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

  const features = isLogin
    ? [
      { label: 'Pick up where you left off', desc: 'Citability scores, zone matrix, and your live content roadmap — exactly as you left them.' },
      { label: 'Always-fresh intelligence', desc: 'Automatic 14-day re-crawls keep every score and gap current without you lifting a finger.' },
      { label: 'Measured AI visibility', desc: 'See whether ChatGPT, Perplexity, and Tavily actually cite you — share of voice and citation leaderboard, refreshed weekly.' },
    ]
    : [
      { label: '500+ pages crawled instantly', desc: 'Full site crawl with page type, funnel stage, and intent auto-detected — zero configuration.' },
      { label: '11 AI-citability signals', desc: 'Every page scored on the exact signals ChatGPT, Perplexity, and AI Overviews use to pick sources.' },
      { label: '12-week content roadmap', desc: 'Keyword-backed publishing plan with full AEO writer briefs, ready in minutes.' },
    ];

  return (
    <>
      <style>{CSS}</style>
      <div className="ax-root">
        {/* background field */}
        <div className="ax-orb ax-orb-a" style={{ width: 540, height: 540, top: -200, left: -160 }} />
        <div className="ax-orb ax-orb-b" style={{ width: 460, height: 460, bottom: -180, right: -140 }} />
        <div className="ax-orb ax-orb-c" style={{ width: 380, height: 380, top: '30%', left: '44%' }} />
        <div className="ax-gridbg" />

        {/* nav */}
        <nav className="ax-rise" style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 28px', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => navigate('/')}>
            <Logo size={30} />
            <BrandWordmark size={16} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ThemeToggle />
            <button className="ax-back" onClick={() => navigate('/')}>← Back to home</button>
          </div>
        </nav>

        {/* body */}
        <div className="ax-body" style={{ position: 'relative', zIndex: 2, flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'clamp(40px, 7vw, 110px)', padding: '32px 28px 56px', flexWrap: 'wrap' }}>

          {/* left — brand panel */}
          <div className="ax-left" style={{ maxWidth: 480, display: 'flex', flexDirection: 'column' }}>
            <div className="ax-rise ax-mono" style={{ animationDelay: '.1s', display: 'inline-flex', alignItems: 'center', gap: 9, alignSelf: 'flex-start', background: 'var(--ax-green-tint)', border: '1px solid var(--ax-green-border)', borderRadius: 999, padding: '7px 16px', fontSize: 10.5, fontWeight: 700, color: 'var(--shell-green)', letterSpacing: 1.8, marginBottom: 28 }}>
              <span className="ax-dot" />
              {isLogin ? 'AGENT STANDING BY' : 'AGENT READY TO DEPLOY'}
            </div>

            <h1 className="ax-rise" style={{ animationDelay: '.2s', fontSize: 'clamp(34px,3.8vw,52px)', fontWeight: 700, letterSpacing: '-2px', margin: '0 0 18px', lineHeight: 1.07, color: 'var(--shell-text-strong)' }}>
              {isLogin ? <>Your SEO agent<br /><span className="ax-grad-text">is waiting.</span></> : <>Deploy your<br /><span className="ax-grad-text">SEO agent.</span></>}
            </h1>

            <p className="ax-rise" style={{ animationDelay: '.3s', fontSize: 15.5, color: 'var(--shell-text-muted)', margin: '0 0 36px', lineHeight: 1.85, maxWidth: 410 }}>
              {isLogin
                ? 'Sign back in to your dashboard. Your analysis, scores, and roadmap are right where you left them.'
                : 'OPSYRA — the Optimization Platform for Search Yield, Ranking & Answers. One URL, three autonomous phases, a complete AEO strategy with real keyword data — ready in minutes.'}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 22, marginBottom: 40 }}>
              {features.map((f, i) => (
                <div key={f.label} className="ax-rise ax-feature" style={{ animationDelay: `${.4 + i * .12}s` }}>
                  <div className="ax-feature-icon">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <path d="M3 8.5l3.5 3.5L13 5" stroke="var(--shell-green)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--shell-text-strong)', marginBottom: 4 }}>{f.label}</div>
                    <div style={{ fontSize: 13, color: 'var(--shell-text-muted)', lineHeight: 1.65 }}>{f.desc}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="ax-rise" style={{ animationDelay: '.85s', borderTop: '1px solid var(--ax-card-border)', paddingTop: 24 }}>
              <LiveTicker />
            </div>
          </div>

          {/* right — form card */}
          <div className="ax-card ax-rise" style={{ animationDelay: '.25s' }}>
            {pendingPayment ? (
              /* Logged in but unpaid — resume checkout */
              <div style={{ textAlign: 'center', padding: '6px 0' }}>
                <div className="ax-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'var(--ax-green-tint)', border: '1px solid var(--ax-green-border)', borderRadius: 999, padding: '6px 14px', fontSize: 10, fontWeight: 700, color: 'var(--shell-green)', letterSpacing: 1.6, marginBottom: 20 }}>
                  PAYMENT REQUIRED
                </div>
                <h2 style={{ fontSize: 22, fontWeight: 700, color: 'var(--shell-text-strong)', margin: '0 0 10px' }}>Activate your account</h2>
                <p style={{ fontSize: 13.5, color: 'var(--shell-text-muted)', lineHeight: 1.7, margin: '0 0 22px' }}>
                  <strong style={{ color: 'var(--shell-text-primary)' }}>{currentUser?.email}</strong> is registered but not yet active.
                  Complete your {currentUser?.plan_tier ? PLAN_LABELS[currentUser.plan_tier as PlanTier] ?? currentUser.plan_tier : ''} subscription to unlock your dashboard.
                </p>
                {authError && (
                  <div className="ax-error"><span className="ax-mono" style={{ fontWeight: 700, flexShrink: 0 }}>ERR</span><span>{authError}</span></div>
                )}
                <button onClick={resumeCheckout} disabled={paying} className="ax-submit">
                  {paying ? <><LogoMark size={16} mode="loop" color="currentColor" style={{ display: 'inline-block', verticalAlign: '-3px', marginRight: 9 }} />Opening checkout…</> : 'Complete Payment  →'}
                </button>
                <p style={{ marginTop: 20, marginBottom: 0, textAlign: 'center', fontSize: 13, color: 'var(--shell-text-muted)' }}>
                  <button className="ax-switch" onClick={handleLogout}>Use a different account →</button>
                </p>
              </div>
            ) : (
            <>
            {/* sliding tabs */}
            <div className="ax-tabs">
              <div className="ax-tab-pill" style={{ transform: isLogin ? 'translateX(0)' : 'translateX(calc(100% + 4px))', left: 4 }} />
              <button className={`ax-tab${isLogin ? ' active' : ''}`} onClick={() => switchView('login')}>Sign In</button>
              <button className={`ax-tab${!isLogin ? ' active' : ''}`} onClick={() => switchView('register')}>Create Account</button>
            </div>

            {isLogin ? (
              <>
                {authError && (
                  <div className="ax-error">
                    <span className="ax-mono" style={{ fontWeight: 700, flexShrink: 0 }}>ERR</span>
                    <span>{authError}</span>
                  </div>
                )}
                <div key="login" style={{ animation: 'ax-rise .5s cubic-bezier(.16,1,.3,1) both' }}>
                  <form onSubmit={onLogin}>
                    <div className="ax-field">
                      <label className="ax-label ax-mono">EMAIL</label>
                      <input required type="email" className="ax-input" placeholder="you@acme.com" value={loginEmail} onChange={e => setLoginEmail(e.target.value)} />
                    </div>
                    <div className="ax-field" style={{ marginBottom: 26 }}>
                      <label className="ax-label ax-mono">PASSWORD</label>
                      <input required type="password" className="ax-input" placeholder="Your password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} />
                    </div>
                    <button type="submit" disabled={authLoading} className="ax-submit">
                      {authLoading ? <><LogoMark size={16} mode="loop" color="currentColor" style={{ display: 'inline-block', verticalAlign: '-3px', marginRight: 9 }} />Signing in…</> : 'Sign In  →'}
                    </button>
                  </form>
                </div>
                <p style={{ marginTop: 24, marginBottom: 0, textAlign: 'center', fontSize: 13, color: 'var(--shell-text-muted)' }}>
                  Don't have an account?{' '}
                  <button className="ax-switch" onClick={() => switchView('register')}>Create one →</button>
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
              <div key="free" style={{ animation: 'ax-rise .5s cubic-bezier(.16,1,.3,1) both' }}>
                <div className="ax-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'var(--ax-green-tint)', border: '1px solid var(--ax-green-border)', borderRadius: 999, padding: '6px 14px', fontSize: 10, fontWeight: 700, color: 'var(--shell-green)', letterSpacing: 1.6, marginBottom: 18 }}>
                  FREE AUDIT · NO CARD
                </div>
                <h2 style={{ fontSize: 21, fontWeight: 700, color: 'var(--shell-text-strong)', margin: '0 0 6px' }}>
                  Get your free AI-readiness audit
                </h2>
                <p style={{ fontSize: 13, color: 'var(--shell-text-muted)', lineHeight: 1.6, margin: '0 0 20px' }}>
                  We'll crawl your site and score how citable it is by AI engines. See your top issues free — unlock the full report any time.
                </p>
                {authError && (
                  <div className="ax-error">
                    <span className="ax-mono" style={{ fontWeight: 700, flexShrink: 0 }}>ERR</span>
                    <span>{authError}</span>
                  </div>
                )}
                <form onSubmit={onFreeSubmit}>
                  <div className="ax-field">
                    <label className="ax-label ax-mono">WEBSITE URL</label>
                    <input required className="ax-input" placeholder="yourcompany.com" value={freeUrl} onChange={e => setFreeUrl(e.target.value)} />
                  </div>
                  <div className="ax-field">
                    <label className="ax-label ax-mono">COMPANY NAME</label>
                    <input required className="ax-input" placeholder="Acme Inc." value={freeCompany} onChange={e => setFreeCompany(e.target.value)} />
                  </div>
                  <div className="ax-field">
                    <label className="ax-label ax-mono">EMAIL</label>
                    <input required type="email" className="ax-input" placeholder="you@acme.com" value={freeEmail} onChange={e => setFreeEmail(e.target.value)} />
                  </div>
                  <div className="ax-field" style={{ marginBottom: 24 }}>
                    <label className="ax-label ax-mono">PASSWORD</label>
                    <input required type="password" minLength={6} className="ax-input" placeholder="Create a password" value={freePassword} onChange={e => setFreePassword(e.target.value)} />
                  </div>
                  <button type="submit" disabled={freeSending} className="ax-submit">
                    {freeSending
                      ? <><LogoMark size={16} mode="loop" color="currentColor" style={{ display: 'inline-block', verticalAlign: '-3px', marginRight: 9 }} />Sending code…</>
                      : 'Continue  →'}
                  </button>
                </form>
                <p style={{ marginTop: 20, marginBottom: 0, textAlign: 'center', fontSize: 13, color: 'var(--shell-text-muted)' }}>
                  Want the full platform?{' '}
                  <button className="ax-switch" onClick={() => { setFreeMode(false); setAuthError(null); }}>See paid plans →</button>
                </p>
              </div>
              )
            ) : (
              <>
                <RegisterFlow
                  initialPlan={initialPlan}
                  initialBilling={initialBilling}
                  initialCoupon={initialCoupon}
                  loading={authLoading || paying}
                  loadingLabel={authLoading ? 'Creating account…' : 'Opening checkout…'}
                  error={authError}
                  onSubmit={handleRegisterSubmit}
                  onSwitchToLogin={() => switchView('login')}
                />
                <p style={{ marginTop: 18, marginBottom: 0, textAlign: 'center', fontSize: 13, color: 'var(--shell-text-muted)' }}>
                  Not ready to pay?{' '}
                  <button className="ax-switch" onClick={() => { setFreeMode(true); setAuthError(null); }}>Try a free audit →</button>
                </p>
              </>
            )}
            </>
            )}
          </div>
        </div>

        {/* footer strip */}
        <div className="ax-mono" style={{ position: 'relative', zIndex: 2, textAlign: 'center', padding: '0 28px 22px', fontSize: 10, letterSpacing: 1.4, color: 'var(--shell-text-faint)' }}>
          SECURE CHECKOUT · POWERED BY RAZORPAY
        </div>
      </div>
    </>
  );
}
