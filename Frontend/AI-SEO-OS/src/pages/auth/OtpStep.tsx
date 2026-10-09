/**
 * OtpStep: the email-confirmation step shared by the paid and free signup
 * flows. On mount it can request a 6-digit code for `email`; the user enters it
 * and on a successful check we call `onVerified` (the parent then runs the
 * actual register + checkout, or the free audit).
 *
 * Styled by the `au-*` classes AuthPage defines, so it renders inside that page.
 */
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { requestSignupOtp, verifySignupOtp } from '../../lib/api';
import { AuthError, Busy } from './ui';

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
   * the business-email check surfaces on the form, not on this screen); we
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
  // parent already sent it (sendOnMount=false); the cooldown still runs.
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
      setError(e instanceof Error ? e.message : 'We could not send the code. Please try again.');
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
      setError(err instanceof Error ? err.message : 'That code did not work. Please check it and try again.');
    } finally {
      setVerifying(false);
    }
  };

  const disabled = sending || verifying || busy;

  return (
    <div>
      <h1 className="au-title">Check your email</h1>
      <p className="au-sub">
        We sent a 6-digit code to <strong>{email}</strong>. Enter it below to continue.
        It can take a minute to arrive, so check your spam folder too.
      </p>

      {error && <AuthError>{error}</AuthError>}

      <form onSubmit={submit}>
        <div className="au-field">
          <label htmlFor="au-otp">Your 6-digit code</label>
          <input
            id="au-otp"
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            className="au-input au-code"
            placeholder="000000"
            value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </div>

        <button type="submit" disabled={disabled || code.length < 6} className="au-btn">
          {busy
            ? <Busy label={busyLabel || 'Just a moment…'} />
            : verifying
              ? <Busy label="Checking your code…" />
              : <>Verify and continue <ArrowRight size={16} strokeWidth={2.2} /></>}
        </button>
      </form>

      <div className="au-otp-row">
        <button type="button" className="au-back" onClick={onBack} disabled={disabled}>
          <ArrowLeft size={15} /> Edit details
        </button>
        {cooldown > 0
          ? <span>Resend in {cooldown}s</span>
          : (
            <button type="button" className="au-link" onClick={() => sendCode()} disabled={disabled}>
              {sending ? 'Sending…' : 'Resend code'}
            </button>
          )}
      </div>
    </div>
  );
}
