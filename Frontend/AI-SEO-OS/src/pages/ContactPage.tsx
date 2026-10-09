/**
 * ContactPage: the public "Contact us" page.
 *
 * Contact details on one side, a validated message form on the other.
 * Submitting POSTs to /api/v1/contact, which (via Brevo) emails the team the
 * enquiry and sends the visitor a thank-you. Fields are length-validated
 * client-side (mirroring the server limits), and a hidden honeypot deters bots.
 * The support address is always shown so nobody depends on the form.
 */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, Building2, Check, Clock, Mail } from 'lucide-react';
import { Seo } from '../components/Seo';
import { SitePage, Crumbs, Label } from '../components/SiteKit';
import { LogoMark } from '../components/LogoMark';
import { SUPPORT_EMAIL } from './_shared';
import { submitContactForm } from '../lib/api';

/* Field limits, kept in lock-step with the backend Pydantic model. */
const LIMITS = { name: 80, email: 160, company: 120, message: 2000 } as const;
const MESSAGE_MIN = 10;
/* Must match ALLOWED_TOPICS in apps/api/routes/contact.py; unknown values become "General enquiry". */
const SUBJECTS = ['General enquiry', 'Sales & plans', 'Technical support', 'Billing', 'Partnership'];

const CSS = `
  .ct-grid { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 24px; align-items: start; }
  .ct-info { padding: 26px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .ct-row { display: flex; gap: 14px; padding: 16px 0; border-bottom: 1px solid var(--line); }
  .ct-row:first-of-type { padding-top: 4px; }
  .ct-row:last-of-type { border-bottom: 0; padding-bottom: 4px; }
  .ct-ic { width: 38px; height: 38px; border-radius: 10px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: var(--soft); color: var(--ink); }
  .ct-row h2 { margin: 0 0 2px; font-size: 13.5px; font-weight: 600; color: var(--ink-3); }
  .ct-row p { margin: 0; font-size: 15px; line-height: 1.5; color: var(--ink); }
  .ct-form { padding: 28px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .ct-two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .ct-field { margin-bottom: 16px; }
  .ct-field label { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 6px; font-size: 14px; font-weight: 600; color: var(--ink); }
  .ct-field label span { font-weight: 400; color: var(--ink-3); }
  .ct-input {
    width: 100%; height: 46px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: #fff;
    font: inherit; font-size: 15px; color: var(--ink); outline: none; transition: border-color .15s, box-shadow .15s;
  }
  textarea.ct-input { height: auto; min-height: 140px; padding: 12px 14px; line-height: 1.6; resize: vertical; }
  select.ct-input { cursor: pointer; }
  .ct-input::placeholder { color: var(--ink-4); }
  .ct-input:focus { border-color: var(--ink); box-shadow: 0 0 0 3px rgba(13,15,14,.08); }
  .ct-input.is-err { border: 1.5px solid var(--ink); }
  .ct-err { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 13.5px; color: var(--ink); }
  .ct-alert { display: flex; gap: 10px; margin-bottom: 16px; padding: 12px 14px; border-radius: 10px; background: var(--soft); border: 1px solid var(--line-2); border-left: 3px solid var(--ink); font-size: 14px; color: var(--ink); }
  .ct-alert svg { flex-shrink: 0; margin-top: 1px; }
  .ct-form .st-btn { width: 100%; }
  .ct-fine { margin: 14px 0 0; text-align: center; font-size: 13px; color: var(--ink-3); }
  .ct-done { padding: 20px 8px; text-align: center; }
  .ct-done-ic { width: 52px; height: 52px; margin: 0 auto 18px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--green); color: #fff; }
  .ct-done h2 { margin: 0 0 10px; font-size: 22px; font-weight: 600; color: var(--ink); }
  .ct-done p { max-width: 420px; margin: 0 auto 22px; font-size: 15.5px; line-height: 1.6; color: var(--ink-2); }
  .ct-done .st-btn { width: auto; }
  .ct-hp { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
  .st select option { background-color: #fff; color: #0d0f0e; }
  .st select option:checked, .st select option:hover { background-color: #f0f1ee; color: #0d0f0e; }
  @media (max-width: 860px) { .ct-grid { grid-template-columns: 1fr; } }
  @media (max-width: 520px) { .ct-two { grid-template-columns: 1fr; gap: 0; } .ct-form { padding: 22px 18px; } }
`;

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <div className="ct-err" role="alert"><AlertCircle size={14} strokeWidth={2.4} aria-hidden="true" />{message}</div>;
}

export default function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot, must stay empty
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
    <SitePage>
      <style>{CSS}</style>
      <Seo />

      <section className="st-hero">
        <div className="st-wrap">
          <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'Contact' }]} />
          <Label>Contact</Label>
          <h1 className="st-h1">Talk to us</h1>
          <p className="st-lead">
            Questions about plans, agency pricing or getting set up? Send us a note and we will get back to you,
            usually within one business day.
          </p>
        </div>
      </section>

      <section className="st-sec is-tight">
        <div className="st-wrap ct-grid">
          <aside className="ct-info">
            <div className="ct-row">
              <span className="ct-ic"><Mail size={18} /></span>
              <div>
                <h2>Email us</h2>
                <p><a href={`mailto:${SUPPORT_EMAIL}`} className="st-link">{SUPPORT_EMAIL}</a></p>
              </div>
            </div>
            <div className="ct-row">
              <span className="ct-ic"><Clock size={18} /></span>
              <div>
                <h2>Response time</h2>
                <p>Usually within one business day</p>
              </div>
            </div>
            <div className="ct-row">
              <span className="ct-ic"><Building2 size={18} /></span>
              <div>
                <h2>Agencies</h2>
                <p>Tell us how many client websites you manage, and we will set up the right plan with you.</p>
              </div>
            </div>
            <div className="ct-row">
              <span className="ct-ic"><ArrowRight size={18} /></span>
              <div>
                <h2>Rather try it first?</h2>
                <p><Link to="/auth?plan=free" className="st-link">Start a free audit</Link>, no card needed.</p>
              </div>
            </div>
          </aside>

          <div className="ct-form">
            {sent ? (
              <div className="ct-done" role="status">
                <div className="ct-done-ic"><Check size={26} strokeWidth={2.6} /></div>
                <h2>Thanks, your message is on its way</h2>
                <p>
                  We have sent a confirmation to <strong>{email}</strong> and will get back to you, usually within one
                  business day. You can also email us any time at{' '}
                  <a href={`mailto:${SUPPORT_EMAIL}`} className="st-link">{SUPPORT_EMAIL}</a>.
                </p>
                <button type="button" onClick={resetForm} className="st-btn st-btn-line">
                  <ArrowLeft size={15} strokeWidth={2.2} /> Send another message
                </button>
              </div>
            ) : (
              <form onSubmit={onSubmit} noValidate>
                <div className="ct-two">
                  <div className="ct-field">
                    <label htmlFor="ct-name">Name</label>
                    <input id="ct-name" className={`ct-input${errors.name ? ' is-err' : ''}`} value={name} onChange={e => setName(e.target.value)} placeholder="Your name" autoComplete="name" maxLength={LIMITS.name} aria-invalid={!!errors.name} />
                    <FieldError message={errors.name} />
                  </div>
                  <div className="ct-field">
                    <label htmlFor="ct-email">Email</label>
                    <input id="ct-email" type="email" className={`ct-input${errors.email ? ' is-err' : ''}`} value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" autoComplete="email" maxLength={LIMITS.email} aria-invalid={!!errors.email} />
                    <FieldError message={errors.email} />
                  </div>
                </div>

                <div className="ct-two">
                  <div className="ct-field">
                    <label htmlFor="ct-company">Company <span>Optional</span></label>
                    <input id="ct-company" className={`ct-input${errors.company ? ' is-err' : ''}`} value={company} onChange={e => setCompany(e.target.value)} placeholder="Your company" autoComplete="organization" maxLength={LIMITS.company} aria-invalid={!!errors.company} />
                    <FieldError message={errors.company} />
                  </div>
                  <div className="ct-field">
                    <label htmlFor="ct-subject">Topic</label>
                    <select id="ct-subject" className="ct-input" value={subject} onChange={e => setSubject(e.target.value)}>
                      {SUBJECTS.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                </div>

                <div className="ct-field">
                  <label htmlFor="ct-message">How can we help? <span>{message.length}/{LIMITS.message}</span></label>
                  <textarea id="ct-message" className={`ct-input${errors.message ? ' is-err' : ''}`} value={message} onChange={e => setMessage(e.target.value)} placeholder="Tell us a little about your website and what you are looking for" maxLength={LIMITS.message} aria-invalid={!!errors.message} />
                  <FieldError message={errors.message} />
                </div>

                {/* Honeypot: hidden from people; bots fill it and are silently dropped. */}
                <div aria-hidden="true" className="ct-hp">
                  <label htmlFor="ct-website">Website</label>
                  <input id="ct-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} />
                </div>

                {submitError && (
                  <div className="ct-alert" role="alert"><AlertCircle size={17} strokeWidth={2.2} aria-hidden="true" /><span>{submitError}</span></div>
                )}

                <button type="submit" className="st-btn st-btn-dark" disabled={sending}>
                  {sending
                    ? <><LogoMark size={16} mode="loop" color="currentColor" style={{ display: 'inline-block' }} />Sending…</>
                    : <>Send message <ArrowRight size={16} strokeWidth={2.2} /></>}
                </button>
                <p className="ct-fine">By sending this, you agree that we can contact you at this email. We never share your details.</p>
              </form>
            )}
          </div>
        </div>
      </section>
    </SitePage>
  );
}
