/**
 * Small pieces shared by AuthPage, RegisterFlow and OtpStep. They rely on the
 * `au-*` classes AuthPage defines, so they only render inside that page.
 */
import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { LogoMark } from '../../components/LogoMark';

/** A problem with the form. Ink with an icon, not red: these pages use two colours only. */
export function AuthError({ children }: { children: ReactNode }) {
  return (
    <div className="au-error" role="alert">
      <AlertCircle size={17} strokeWidth={2.2} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

/** Button content while a request is running: the animated brand mark and a label. */
export function Busy({ label }: { label: string }) {
  return (
    <>
      <LogoMark size={16} mode="loop" color="currentColor" style={{ display: 'inline-block' }} />
      {label}
    </>
  );
}
