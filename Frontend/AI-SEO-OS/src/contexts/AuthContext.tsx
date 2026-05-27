import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import type { AuthUser } from '../lib/api';
import { getMe, getToken, registerUser, loginUser } from '../lib/api';

interface RegisterPayload {
  company_name: string;
  email: string;
  password: string;
  website_url: string;
}

interface RegisterResult {
  token: string;
  user: AuthUser;
  website_id: string | null;
  crawl_job_id?: string | null;
  already_crawled?: boolean;
}

interface LoginResult {
  token: string;
  user: AuthUser;
  website_id: string | null;
}

interface AuthContextValue {
  token: string | null;
  currentUser: AuthUser | null;
  authChecking: boolean;
  authView: 'login' | 'register';
  setAuthView: (v: 'login' | 'register') => void;
  authLoading: boolean;
  authError: string | null;
  setAuthError: (e: string | null) => void;
  handleRegister: (data: RegisterPayload) => Promise<RegisterResult>;
  handleLogin: (email: string, password: string) => Promise<LoginResult>;
  handleLogout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('aiseo_token'));
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authView, setAuthView] = useState<'login' | 'register'>('login');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const storedToken = getToken();
    if (!storedToken) { setAuthChecking(false); return; }
    getMe()
      .then(({ user }) => { setCurrentUser(user); setAuthChecking(false); })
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

  const handleLogin = async (email: string, password: string): Promise<LoginResult> => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await loginUser({ email, password });
      localStorage.setItem('aiseo_token', res.token);
      setToken(res.token);
      setCurrentUser(res.user);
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
  };

  return (
    <AuthContext.Provider value={{
      token, currentUser, authChecking,
      authView, setAuthView,
      authLoading, authError, setAuthError,
      handleRegister, handleLogin, handleLogout,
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
