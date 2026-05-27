import { createContext, useContext, useState, type ReactNode } from 'react';
import { adminLogin, getAdminToken } from '../lib/adminApi';

interface AdminAuthContextValue {
  adminToken: string | null;
  adminLoading: boolean;
  adminError: string | null;
  setAdminError: (e: string | null) => void;
  handleAdminLogin: (password: string) => Promise<void>;
  handleAdminLogout: () => void;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [adminToken, setAdminToken] = useState<string | null>(() => getAdminToken());
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  const handleAdminLogin = async (password: string) => {
    setAdminError(null);
    setAdminLoading(true);
    try {
      const res = await adminLogin(password);
      localStorage.setItem('aiseo_admin_token', res.token);
      setAdminToken(res.token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setAdminError(msg);
      throw err;
    } finally {
      setAdminLoading(false);
    }
  };

  const handleAdminLogout = () => {
    localStorage.removeItem('aiseo_admin_token');
    setAdminToken(null);
  };

  return (
    <AdminAuthContext.Provider value={{
      adminToken, adminLoading, adminError, setAdminError,
      handleAdminLogin, handleAdminLogout,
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
