/**
 * ContactPage — public "Contact us" page.
 *
 * Professional split layout: contact details on the left, a validated message
 * form on the right. Submitting POSTs to /api/v1/contact, which (via Brevo)
 * emails the team the enquiry and sends the visitor a thank-you. The form is
 * length-validated client-side (mirroring the server limits) with live
 * character counters and a hidden honeypot to deter bots. The support address
 * is also shown directly so visitors can always reach us without the form.
 */
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, SectionTag, PageNav, PageFooter, SUPPORT_EMAIL } from './_shared';
import { Reveal, REVEAL_CSS } from '../lib/anim';
import { submitContactForm } from '../lib/api';
import { Mail, Clock, MessageSquare, ArrowRight, Check, ArrowLeft, Loader2, AlertCircle } from 'lucide-react';
import { Seo } from '../components/Seo';

/* Field limits — kept in lock-step with the backend Pydantic model. */
const LIMITS = { name: 80, email: 160, company: 120, message: 2000 } as const;
const MESSAGE_MIN = 10;

/* ─────────────────────────────────────────────────────────────────────────
   Styles — reuse the landing/pricing visual tokens
   ───────────────────────────────────────────────────────────────────────── */
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;700&display=swap');

  .ct-root {
    background: var(--lx-bg);
    color: var(--shell-text-primary);
    font-family: 'Space Grotesk', system-ui, sans-serif;
    min-height: 100vh;
    overflow-x: hidden;
  }
  .ct-mono { font-family: 'JetBrains Mono', monospace; }

  :root {
    --lx-bg:           #050608;
    --lx-bg-alt:       #08090c;
    --lx-grid:         rgba(255,255,255,.032);
    --lx-glow-a:       rgba(0,217,126,.15);
    --lx-glow-b:       rgba(34,211,238,.09);
    --lx-glow-c:       rgba(167,139,250,.11);
    --lx-card-bg:      rgba(255,255,255,.025);
    --lx-card-border:  rgba(255,255,255,.07);
    --lx-card-hover:   rgba(0,217,126,.38);
    --lx-green-tint:   rgba(0,217,126,.07);
    --lx-green-border: rgba(0,217,126,.22);
    --lx-input-bg:     rgba(255,255,255,.03);
    --lx-input-border: rgba(255,255,255,.10);
    --lx-btn-glow:     0 0 0 1px rgba(0,217,126,.38), 0 8px 32px rgba(0,217,126,.3);
    --lx-btn-glow-h:   0 0 0 1px rgba(0,217,126,.55), 0 12px 48px rgba(0,217,126,.46);
  }
  :root[data-theme="light"] {
    --lx-bg:           #f7f9fc;
    --lx-bg-alt:       #eef2f8;
    --lx-grid:         rgba(15,23,42,.04);
    --lx-glow-a:       rgba(16,185,129,.13);
    --lx-glow-b:       rgba(14,165,233,.10);
    --lx-glow-c:       rgba(139,92,246,.08);
    --lx-card-bg:      rgba(255,255,255,.85);
    --lx-card-border:  rgba(15,23,42,.08);
    --lx-card-hover:   rgba(21,128,61,.4);
    --lx-green-tint:   rgba(21,128,61,.06);
    --lx-green-border: rgba(21,128,61,.25);
    --lx-input-bg:     #ffffff;
    --lx-input-border: rgba(15,23,42,.14);
    --lx-btn-glow:     0 0 0 1px rgba(21,128,61,.32), 0 8px 28px rgba(21,128,61,.28);
    --lx-btn-glow-h:   0 0 0 1px rgba(21,128,61,.5), 0 12px 40px rgba(21,128,61,.38);
  }

  ${REVEAL_CSS}

  /* ── Background ─────────────────────────────────────────────────── */
  .ct-orb {
    position: absolute; border-radius: 50%; filter: blur(90px);
    pointer-events: none; will-change: transform;
  }
  .ct-gridbg {
    position: absolute; inset: 0; pointer-events: none;
    background-image:
      linear-gradient(var(--lx-grid) 1px, transparent 1px),
      linear-gradient(90deg, var(--lx-grid) 1px, transparent 1px);
    background-size: 56px 56px;
    mask-image: radial-gradient(ellipse 90% 80% at 50% 10%, #000 30%, transparent 75%);
    -webkit-mask-image: radial-gradient(ellipse 90% 80% at 50% 10%, #000 30%, transparent 75%);
  }

  /* ── Cards ──────────────────────────────────────────────────────── */
  .ct-card {
    border-radius: 20px; padding: 32px;
    background: var(--lx-card-bg); border: 1px solid var(--lx-card-border);
    backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  }
  :root[data-theme="light"] .ct-card { box-shadow: 0 2px 12px rgba(15,23,42,.06); }

  .ct-info-row {
    display: flex; gap: 14px; align-items: flex-start;
    padding: 16px 0; border-bottom: 1px solid var(--lx-card-border);
  }
  .ct-info-row:last-child { border-bottom: none; }
  .ct-info-icon {
    flex-shrink: 0; width: 40px; height: 40px; border-radius: 11px;
    display: flex; align-items: center; justify-content: center;
    background: var(--lx-green-tint); border: 1px solid var(--lx-green-border);
    color: var(--shell-green);
  }

  /* ── Form fields ────────────────────────────────────────────────── */
  .ct-label {
    display: block; font-size: 12px; font-weight: 600;
    color: var(--shell-text-muted); margin-bottom: 7px; letter-spacing: .02em;
  }
  .ct-input, .ct-textarea, .ct-select {
    width: 100%; box-sizing: border-box;
    background: var(--lx-input-bg); border: 1px solid var(--lx-input-border);
    border-radius: 11px; padding: 12px 14px; font-size: 14px;
    color: var(--shell-text-primary); font-family: 'Space Grotesk', inherit;
    transition: border-color .18s, box-shadow .18s;
    outline: none;
  }
  .ct-textarea { resize: vertical; min-height: 130px; line-height: 1.6; }
  .ct-input:focus, .ct-textarea:focus, .ct-select:focus {
    border-color: var(--shell-green);
    box-shadow: 0 0 0 3px var(--lx-green-tint);
  }
  .ct-input::placeholder, .ct-textarea::placeholder { color: var(--shell-text-faint); }
  .ct-field-err { border-color: #f87171 !important; }
  .ct-err-msg { font-size: 11.5px; color: #f87171; margin-top: 5px; }

  /* ── Button ─────────────────────────────────────────────────────── */
  .ct-btn-primary {
    position: relative; overflow: hidden;
    background: var(--shell-green); color: #03130b;
    font-weight: 700; border: none; cursor: pointer;
    font-family: 'Space Grotesk', inherit; border-radius: 12px;
    box-shadow: var(--lx-btn-glow);
    transition: transform .2s cubic-bezier(.16,1,.3,1), box-shadow .25s;
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  }
  .ct-btn-primary:hover { transform: translateY(-2px); box-shadow: var(--lx-btn-glow-h); }
  :root[data-theme="light"] .ct-btn-primary { color: #fff; }

  .ct-mail-link {
    color: var(--shell-green); text-decoration: none; font-weight: 600;
    transition: opacity .15s;
  }
  .ct-mail-link:hover { opacity: .8; text-decoration: underline; }
  .ct-btn-primary:disabled { transform: none; opacity: .75; }
  @keyframes ct-spin { to { transform: rotate(360deg); } }
`;

const SUBJECTS = ['General enquiry', 'Sales & plans', 'Technical support', 'Billing', 'Partnership'];

/* ─────────────────────────────────────────────────────────────────────────
   Component
   ───────────────────────────────────────────────────────────────────────── */
export default function ContactPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot — must stay empty
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [sent, setSent] = useState(false);

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    const n = name.trim();
    if (!n) e.name = 'Please enter your name.';
    else if (n.length < 2) e.name = 'That name looks too short.';
    else if (n.length > LIMITS.name) e.name = `Please keep your name under ${LIMITS.name} characters.`;

    if (!email.trim()) e.email = 'Please enter your email.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = 'Please enter a valid email.';

    if (company.trim().length > LIMITS.company) e.company = `Please keep this under ${LIMITS.company} characters.`;

    const m = message.trim();
    if (!m) e.message = 'Please tell us how we can help.';
    else if (m.length < MESSAGE_MIN) e.message = `Please add a little more detail (at least ${MESSAGE_MIN} characters).`;
    else if (m.length > LIMITS.message) e.message = `Please keep your message under ${LIMITS.message} characters.`;

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    setSubmitError('');
    if (!validate()) return;

    setSending(true);
    try {
      await submitContactForm({
        name: name.trim(),
        email: email.trim(),
        company: company.trim() || undefined,
        topic: subject,
        message: message.trim(),
        website, // honeypot
      });
      setSent(true);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const resetForm = () => {
    setName(''); setEmail(''); setCompany(''); setSubject(SUBJECTS[0]);
    setMessage(''); setErrors({}); setSubmitError(''); setSent(false);
  };

  return (
    <div className="ct-root">
      <style>{SHARED_CSS + CSS}</style>
      <Seo />
      <PageNav active="contact" />

      <section style={{ position: 'relative', padding: '96px 28px 88px', overflow: 'hidden' }}>
        <div className="ct-orb" style={{ width: 640, height: 460, top: -120, left: '50%', transform: 'translateX(-50%)', background: 'var(--lx-glow-a)', opacity: .65 }} />
        <div className="ct-orb" style={{ width: 380, height: 380, top: 120, left: '12%', background: 'var(--lx-glow-b)', opacity: .45 }} />
        <div className="ct-orb" style={{ width: 340, height: 340, top: 80, right: '10%', background: 'var(--lx-glow-c)', opacity: .4 }} />
        <div className="ct-gridbg" />

        <div style={{ position: 'relative', maxWidth: 1060, margin: '0 auto' }}>
          {/* Header */}
          <Reveal dir="up">
            <div style={{ textAlign: 'center', marginBottom: 56 }}>
              <SectionTag>// CONTACT</SectionTag>
              <h1 style={{ fontSize: 'clamp(34px, 5vw, 58px)', fontWeight: 800, letterSpacing: '-2.4px', margin: '0 0 18px', lineHeight: 1.04, color: T.textStrong }}>
                Let's talk
              </h1>
              <p style={{ fontSize: 16, color: T.textMuted, margin: '0 auto', maxWidth: 520, lineHeight: 1.8 }}>
                Questions about plans, a demo, or need a hand getting set up? Send us a note and the team will get back to you — usually within one business day.
              </p>
            </div>
          </Reveal>

          {/* Split layout */}
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>

            {/* Left — contact details */}
            <Reveal dir="up" style={{ flex: '1 1 300px', maxWidth: 380 }}>
              <div className="ct-card">
                <div style={{ fontSize: 17, fontWeight: 700, color: T.textStrong, marginBottom: 4 }}>Get in touch</div>
                <div style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.65, marginBottom: 12 }}>
                  Prefer email? Reach us directly — we read every message.
                </div>

                <div className="ct-info-row">
                  <div className="ct-info-icon"><Mail size={18} /></div>
                  <div>
                    <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 3 }}>Email us</div>
                    <a href={`mailto:${SUPPORT_EMAIL}`} className="ct-mail-link" style={{ fontSize: 14.5 }}>{SUPPORT_EMAIL}</a>
                  </div>
                </div>

                <div className="ct-info-row">
                  <div className="ct-info-icon"><Clock size={18} /></div>
                  <div>
                    <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 3 }}>Response time</div>
                    <div style={{ fontSize: 14, color: T.textPrimary, fontWeight: 500 }}>Within 1 business day</div>
                  </div>
                </div>

                <div className="ct-info-row">
                  <div className="ct-info-icon"><MessageSquare size={18} /></div>
                  <div>
                    <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 3 }}>Sales &amp; demos</div>
                    <div style={{ fontSize: 14, color: T.textPrimary, fontWeight: 500 }}>Mention your site &amp; goals</div>
                  </div>
                </div>
              </div>
            </Reveal>

            {/* Right — form / success */}
            <Reveal dir="up" delay={80} style={{ flex: '1 1 460px', minWidth: 320 }}>
              <div className="ct-card">
                {sent ? (
                  <div style={{ textAlign: 'center', padding: '24px 8px' }}>
                    <div style={{
                      width: 60, height: 60, borderRadius: 16, margin: '0 auto 20px',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: 'var(--lx-green-tint)', border: '1px solid var(--lx-green-border)',
                    }}>
                      <Check size={28} strokeWidth={2.5} style={{ color: T.green }} />
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: T.textStrong, marginBottom: 10 }}>
                      Thanks — your message is on its way
                    </div>
                    <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.7, maxWidth: 400, margin: '0 auto 24px' }}>
                      We've sent a confirmation to <strong style={{ color: T.textPrimary }}>{email}</strong> and our team
                      will get back to you, usually within one business day. Prefer email? Reach us anytime at{' '}
                      <a href={`mailto:${SUPPORT_EMAIL}`} className="ct-mail-link">{SUPPORT_EMAIL}</a>.
                    </p>
                    <button
                      onClick={resetForm}
                      className="ct-btn-primary"
                      style={{ padding: '12px 28px', fontSize: 14 }}
                    >
                      <ArrowLeft size={15} strokeWidth={2.5} /> Send another message
                    </button>
                  </div>
                ) : (
                  <form onSubmit={onSubmit} noValidate>
                    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
                      <div style={{ flex: '1 1 180px' }}>
                        <label className="ct-label" htmlFor="ct-name">Name *</label>
                        <input
                          id="ct-name" className={`ct-input${errors.name ? ' ct-field-err' : ''}`}
                          value={name} onChange={e => setName(e.target.value)}
                          placeholder="Jane Doe" autoComplete="name" maxLength={LIMITS.name}
                        />
                        {errors.name && <div className="ct-err-msg">{errors.name}</div>}
                      </div>
                      <div style={{ flex: '1 1 180px' }}>
                        <label className="ct-label" htmlFor="ct-email">Email *</label>
                        <input
                          id="ct-email" type="email" className={`ct-input${errors.email ? ' ct-field-err' : ''}`}
                          value={email} onChange={e => setEmail(e.target.value)}
                          placeholder="you@company.com" autoComplete="email" maxLength={LIMITS.email}
                        />
                        {errors.email && <div className="ct-err-msg">{errors.email}</div>}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
                      <div style={{ flex: '1 1 180px' }}>
                        <label className="ct-label" htmlFor="ct-company">
                          Company <span style={{ color: T.textFaint, fontWeight: 400 }}>(optional)</span>
                        </label>
                        <input
                          id="ct-company" className={`ct-input${errors.company ? ' ct-field-err' : ''}`}
                          value={company} onChange={e => setCompany(e.target.value)}
                          placeholder="Acme Inc." autoComplete="organization" maxLength={LIMITS.company}
                        />
                        {errors.company && <div className="ct-err-msg">{errors.company}</div>}
                      </div>
                      <div style={{ flex: '1 1 180px' }}>
                        <label className="ct-label" htmlFor="ct-subject">Topic</label>
                        <select
                          id="ct-subject" className="ct-select"
                          value={subject} onChange={e => setSubject(e.target.value)}
                        >
                          {SUBJECTS.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </div>
                    </div>

                    <div style={{ marginBottom: 22 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                        <label className="ct-label" htmlFor="ct-message">How can we help? *</label>
                        <span style={{ fontSize: 11, color: message.length > LIMITS.message ? '#f87171' : T.textFaint, fontVariantNumeric: 'tabular-nums' }}>
                          {message.length}/{LIMITS.message}
                        </span>
                      </div>
                      <textarea
                        id="ct-message" className={`ct-textarea${errors.message ? ' ct-field-err' : ''}`}
                        value={message} onChange={e => setMessage(e.target.value)}
                        placeholder="Tell us a bit about your site and what you're looking for…"
                        maxLength={LIMITS.message}
                      />
                      {errors.message && <div className="ct-err-msg">{errors.message}</div>}
                    </div>

                    {/* Honeypot — hidden from real users; bots fill it and get silently dropped. */}
                    <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}>
                      <label htmlFor="ct-website">Website</label>
                      <input
                        id="ct-website" type="text" tabIndex={-1} autoComplete="off"
                        value={website} onChange={e => setWebsite(e.target.value)}
                      />
                    </div>

                    {submitError && (
                      <div style={{
                        display: 'flex', alignItems: 'flex-start', gap: 9, marginBottom: 16,
                        padding: '11px 14px', borderRadius: 11, fontSize: 13, lineHeight: 1.55,
                        background: 'rgba(248,113,113,.09)', border: '1px solid rgba(248,113,113,.35)', color: '#f87171',
                      }}>
                        <AlertCircle size={16} strokeWidth={2.3} style={{ flexShrink: 0, marginTop: 1 }} />
                        <span>{submitError}</span>
                      </div>
                    )}

                    <button
                      type="submit" className="ct-btn-primary" disabled={sending}
                      style={{ width: '100%', padding: '14px 0', fontSize: 15, opacity: sending ? .75 : 1, cursor: sending ? 'wait' : 'pointer' }}
                    >
                      {sending ? (
                        <>
                          <Loader2 size={16} strokeWidth={2.5} style={{ animation: 'ct-spin 1s linear infinite' }} />
                          Sending…
                        </>
                      ) : (
                        <>
                          Send message
                          <ArrowRight size={16} strokeWidth={2.5} />
                        </>
                      )}
                    </button>

                    <p style={{ fontSize: 11.5, color: T.textFaint, textAlign: 'center', margin: '14px 0 0', lineHeight: 1.6 }}>
                      By sending you agree to be contacted at the email provided. We never share your details.
                    </p>
                  </form>
                )}
              </div>
            </Reveal>
          </div>

          {/* Secondary CTA */}
          <Reveal dir="up">
            <div style={{ textAlign: 'center', marginTop: 56 }}>
              <span style={{ fontSize: 14, color: T.textMuted }}>Just exploring? </span>
              <button
                onClick={() => navigate('/pricing')}
                style={{ background: 'none', border: 'none', color: T.green, fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}
              >
                See pricing →
              </button>
            </div>
          </Reveal>
        </div>
      </section>

      <PageFooter />
    </div>
  );
}
