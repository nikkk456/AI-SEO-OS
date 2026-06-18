/**
 * OtpStep — the email-verification step shared by the paid and free signup
 * flows. On mount it requests a 6-digit code for `email`; the user enters it and
 * on a successful verify we call `onVerified` (the parent then runs the actual
 * register + checkout / free crawl).
 *
 * Reuses the global `ax-*` auth styles, so it must be rendered inside AuthPage.
 */
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { requestSignupOtp, verifySignupOtp } from '../../lib/api';
import { LogoMark } from '../../components/LogoMark';

interface OtpStepProps {
  email: string;
  company?: string;
  /** Called once the code is verified. May run async (register + checkout). */
  onVerified: () => void;
  /** Go back to edit the details. */
  onBack: () => void;
  /** Parent is busy (registering / opening checkout) after verification. */
  busy?: boolean;
  busyLabel?: string;
  /**
   * Whether to request the first code on mount. Defaults to true. Pass false
   * when the parent already sent the code as part of validating the form (so
   * the business-email check surfaces on the form, not on this screen) — we
   * then just start the resend cooldown without re-sending.
   */
  sendOnMount?: boolean;
}

const RESEND_SECONDS = 60;

export function OtpStep({ email, company, onVerified, onBack, busy, busyLabel, sendOnMount = true }: OtpStepProps) {
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(sendOnMount);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);
  const sentOnce = useRef(false);

  // Send the first code on mount (StrictMode-safe: only once). Skipped when the
  // parent already sent it (sendOnMount=false) — the cooldown still runs.
  useEffect(() => {
    if (!sendOnMount || sentOnce.current) return;
    sentOnce.current = true;
    void sendCode(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resend cooldown ticker.
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown(c => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  async function sendCode(initial = false) {
    setSending(true);
    setError(null);
    try {
      await requestSignupOtp({ email, company_name: company });
      setCooldown(RESEND_SECONDS);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the code.');
      if (initial) sentOnce.current = false; // allow a retry if the first send failed
    } finally {
      setSending(false);
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.length < 6) return;
    setVerifying(true);
    setError(null);
    try {
      await verifySignupOtp({ email, code });
      onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const disabled = sending || verifying || busy;

  return (
    <div style={{ animation: 'ax-rise .45s cubic-bezier(.16,1,.3,1) both' }}>
      <div className="rx-step-head" style={{ marginBottom: 18 }}>
        <h2 className="rx-step-title" style={{ fontSize: 19, fontWeight: 700, margin: '0 0 5px', color: 'var(--shell-text-strong)' }}>
          Verify your email
        </h2>
        <p className="rx-step-sub" style={{ fontSize: 13, color: 'var(--shell-text-muted)', margin: 0, lineHeight: 1.55 }}>
          We sent a 6-digit code to <strong style={{ color: 'var(--shell-text-primary)' }}>{email}</strong>.
          Enter it below to continue.
        </p>
      </div>

      {error && (
        <div className="ax-error">
          <span className="ax-mono" style={{ fontWeight: 700, flexShrink: 0 }}>ERR</span>
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={submit}>
        <div className="ax-field" style={{ marginBottom: 22 }}>
          <label className="ax-label ax-mono">VERIFICATION CODE</label>
          <input
            autoFocus
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            className="ax-input"
            placeholder="123456"
            value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            style={{ letterSpacing: 8, fontSize: 20, textAlign: 'center', fontWeight: 700 }}
          />
        </div>

        <button type="submit" disabled={disabled || code.length < 6} className="ax-submit">
          {busy
            ? <><LogoMark size={16} mode="loop" color="currentColor" style={{ display: 'inline-block', verticalAlign: '-3px', marginRight: 9 }} />{busyLabel || 'Continuing…'}</>
            : verifying
              ? <><LogoMark size={16} mode="loop" color="currentColor" style={{ display: 'inline-block', verticalAlign: '-3px', marginRight: 9 }} />Verifying…</>
              : 'Verify & continue  →'}
        </button>
      </form>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 }}>
        <button type="button" className="ax-switch" onClick={onBack} disabled={disabled}>
          ← Edit details
        </button>
        <button
          type="button"
          className="ax-switch"
          onClick={() => sendCode()}
          disabled={disabled || cooldown > 0}
          style={{ opacity: cooldown > 0 ? 0.5 : 1 }}
        >
          {sending ? 'Sending…' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
        </button>
      </div>
    </div>
  );
}
