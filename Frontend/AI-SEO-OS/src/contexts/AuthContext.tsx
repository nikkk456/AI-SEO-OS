import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import type { AuthUser, PlanTier, BillingPeriod, Org, OrgWebsite } from '../lib/api';
import { getMe, getToken, registerUser, registerFree, loginUser } from '../lib/api';

interface RegisterPayload {
  company_name: string;
  email: string;
  password: string;
  website_url: string;
  plan_tier: PlanTier;
  billing_period: BillingPeriod;
}

interface RegisterResult {
  token: string;
  user: AuthUser;
  website_id: string | null;
  subscription_id?: string;
  razorpay_key_id?: string;
}

interface RegisterFreePayload {
  company_name: string;
  email: string;
  password: string;
  website_url: string;
}

interface LoginResult {
  token: string;
  user: AuthUser;
  website_id: string | null;
}

interface AuthContextValue {
  token: string | null;
  currentUser: AuthUser | null;
  /**
   * The organization the session is acting in. Every account has one — a solo
   * customer is an org of one. Null only before /me resolves.
   * See AGENCY_MODE_BUILD_PLAN.md §3.
   */
  org: Org | null;
  /** Every website in that org. Single-site accounts have exactly one. */
  websites: OrgWebsite[];
  authChecking: boolean;
  authView: 'login' | 'register';
  setAuthView: (v: 'login' | 'register') => void;
  authLoading: boolean;
  authError: string | null;
  setAuthError: (e: string | null) => void;
  handleRegister: (data: RegisterPayload) => Promise<RegisterResult>;
  handleRegisterFree: (data: RegisterFreePayload) => Promise<LoginResult>;
  handleLogin: (email: string, password: string) => Promise<LoginResult>;
  handleLogout: () => void;
  refreshUser: () => Promise<AuthUser | null>;
  /**
   * Adopt a session minted outside the login form (today: accepting a team
   * invitation). Writing the token straight to localStorage is NOT enough —
   * `token` is read into state once at mount, so the route guards would still
   * see a logged-out user and bounce to /auth.
   */
  applySession: (token: string, user: AuthUser) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('aiseo_token'));
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [org, setOrg] = useState<Org | null>(null);
  const [websites, setWebsites] = useState<OrgWebsite[]>([]);
  const [authChecking, setAuthChecking] = useState(true);
  const [authView, setAuthView] = useState<'login' | 'register'>('login');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const storedToken = getToken();
    if (!storedToken) { setAuthChecking(false); return; }
    getMe()
      .then(({ user, org: o, websites: ws }) => {
        setCurrentUser(user);
        setOrg(o ?? null);
        setWebsites(ws ?? []);
        setAuthChecking(false);
      })
      .catch(() => {
        localStorage.removeItem('aiseo_token');
        setToken(null);
        setAuthChecking(false);
      });
  }, []);

  const handleRegister = async (data: RegisterPayload): Promise<RegisterResult> => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await registerUser(data);
      localStorage.setItem('aiseo_token', res.token);
      setToken(res.token);
      setCurrentUser(res.user);
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration failed';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegisterFree = async (data: RegisterFreePayload): Promise<LoginResult> => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await registerFree(data);
      localStorage.setItem('aiseo_token', res.token);
      setToken(res.token);
      setCurrentUser(res.user);
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-up failed';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (email: string, password: string): Promise<LoginResult> => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await loginUser({ email, password });
      localStorage.setItem('aiseo_token', res.token);
      setToken(res.token);
      setCurrentUser(res.user);
      if (res.org) setOrg(res.org);
      if (res.websites) setWebsites(res.websites);
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('aiseo_token');
    setToken(null);
    setCurrentUser(null);
    setOrg(null);
    setWebsites([]);
  };

  const applySession = async (newToken: string, user: AuthUser): Promise<void> => {
    localStorage.setItem('aiseo_token', newToken);
    setToken(newToken);
    setCurrentUser(user);
    // Pull org + websites so the destination screen renders populated instead
    // of flashing empty while it fetches.
    try {
      const me = await getMe();
      setCurrentUser(me.user);
      setOrg(me.org ?? null);
      setWebsites(me.websites ?? []);
    } catch {
      /* the token is already set; the destination screen will retry */
    }
  };

  // Re-fetch the current user (e.g. after payment flips subscription_status to active).
  const refreshUser = async (): Promise<AuthUser | null> => {
    try {
      const { user, org: o, websites: ws } = await getMe();
      setCurrentUser(user);
      setOrg(o ?? null);
      setWebsites(ws ?? []);
      return user;
    } catch {
      return null;
    }
  };

  return (
    <AuthContext.Provider value={{
      token, currentUser, org, websites, authChecking,
      authView, setAuthView,
      authLoading, authError, setAuthError,
      handleRegister, handleRegisterFree, handleLogin, handleLogout, refreshUser,
      applySession,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
