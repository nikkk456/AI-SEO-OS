import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  adminLoginPassword, adminLoginTotp, adminMe, adminLogout,
  type AdminSession,
} from '../lib/adminApi';

interface AdminAuthContextValue {
  isAdmin: boolean;             // a verified admin session exists
  adminChecking: boolean;      // initial session probe in flight
  session: AdminSession | null; // identity + last-login telemetry
  mfaPending: boolean;         // password accepted, awaiting TOTP code
  adminLoading: boolean;       // a login request is in flight
  adminError: string | null;
  setAdminError: (e: string | null) => void;
  loginPassword: (email: string, password: string) => Promise<void>;
  loginTotp: (code: string) => Promise<void>;
  resetLogin: () => void;       // back to the email/password step
  handleAdminLogout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminChecking, setAdminChecking] = useState(true);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [mfaPending, setMfaPending] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  // On mount, ask the server whether the httpOnly session cookie is still valid.
  useEffect(() => {
    let cancelled = false;
    adminMe()
      .then(s => { if (!cancelled) { setSession(s); setIsAdmin(true); } })
      .catch(() => { if (!cancelled) { setIsAdmin(false); setSession(null); } })
      .finally(() => { if (!cancelled) setAdminChecking(false); });
    return () => { cancelled = true; };
  }, []);

  const loginPassword = async (email: string, password: string) => {
    setAdminError(null);
    setAdminLoading(true);
    try {
      await adminLoginPassword(email, password);
      setMfaPending(true);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Login failed');
      throw err;
    } finally {
      setAdminLoading(false);
    }
  };

  const loginTotp = async (code: string) => {
    setAdminError(null);
    setAdminLoading(true);
    try {
      const res = await adminLoginTotp(code);
      setSession({ email: res.email, last_login_at: res.last_login_at });
      setIsAdmin(true);
      setMfaPending(false);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Verification failed');
      throw err;
    } finally {
      setAdminLoading(false);
    }
  };

  const resetLogin = () => {
    setMfaPending(false);
    setAdminError(null);
  };

  const handleAdminLogout = async () => {
    await adminLogout();
    setIsAdmin(false);
    setSession(null);
    setMfaPending(false);
  };

  return (
    <AdminAuthContext.Provider value={{
      isAdmin, adminChecking, session, mfaPending,
      adminLoading, adminError, setAdminError,
      loginPassword, loginTotp, resetLogin, handleAdminLogout,
    }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used within AdminAuthProvider');
  return ctx;
}
