import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AdminAuthProvider, useAdminAuth } from './contexts/AdminAuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ThemeStyles } from './components/shell';
import LandingPage  from './pages/LandingPage';
import AeoGeoPage   from './pages/AeoGeoPage';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import AdminLoginPage from './pages/admin/AdminLoginPage';
import AdminOverviewPage from './pages/admin/AdminOverviewPage';
import AdminWebsitePage from './pages/admin/AdminWebsitePage';
import GscCallbackPage from './pages/GscCallbackPage';
import PricingPage from './pages/PricingPage';
import ContactPage from './pages/ContactPage';
import './App.css';

function AppRoutes() {
  const { token, currentUser, authChecking } = useAuth();
  const { adminToken } = useAdminAuth();

  if (authChecking) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ textAlign: 'center', color: '#64748b' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div>
          <div>Loading...</div>
        </div>
      </div>
    );
  }

  const isAuthenticated = !!(token && currentUser);
  // Payment gate: the dashboard is only reachable once a subscription is active.
  const isActive = currentUser?.subscription_status === 'active';
  const isAdmin = !!adminToken;

  return (
    <Routes>
      {/* Public */}
      <Route path="/"        element={<LandingPage />} />
      <Route path="/aeo-geo"  element={<AeoGeoPage />} />
      <Route path="/pricing"  element={<PricingPage />} />
      <Route path="/contact"  element={<ContactPage />} />
      {/* Only an ACTIVE (paid) account skips the auth page; pending-payment users
          stay on /auth to complete checkout. */}
      <Route path="/auth"     element={isAuthenticated && isActive ? <Navigate to="/dashboard" replace /> : <AuthPage />} />

      {/* Client dashboard — requires an active subscription */}
      <Route path="/dashboard" element={isAuthenticated && isActive ? <DashboardPage /> : <Navigate to="/auth" replace />} />

      {/* GSC OAuth callback — must be public so Google can redirect here */}
      <Route path="/gsc/callback" element={<GscCallbackPage />} />

      {/* Admin — login */}
      <Route path="/admin" element={isAdmin ? <Navigate to="/admin/dashboard" replace /> : <AdminLoginPage />} />

      {/* Admin — protected */}
      <Route path="/admin/dashboard" element={isAdmin ? <AdminOverviewPage /> : <Navigate to="/admin" replace />} />
      <Route path="/admin/websites/:id" element={isAdmin ? <AdminWebsitePage /> : <Navigate to="/admin" replace />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ThemeStyles />
      <AdminAuthProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </AdminAuthProvider>
    </ThemeProvider>
  );
}
