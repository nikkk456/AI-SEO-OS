import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AdminAuthProvider, useAdminAuth } from './contexts/AdminAuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ThemeStyles } from './components/shell';
import LandingPage  from './pages/LandingPage';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import AgencyPage from './pages/AgencyPage';
import InvitePage from './pages/InvitePage';
import AdminLoginPage from './pages/admin/AdminLoginPage';
import AdminOverviewPage from './pages/admin/AdminOverviewPage';
import AdminWebsitePage from './pages/admin/AdminWebsitePage';
import GscCallbackPage from './pages/GscCallbackPage';
import PricingPage from './pages/PricingPage';
import AboutPage from './pages/AboutPage';
import BlogIndexPage from './pages/BlogIndexPage';
import BlogPostPage from './pages/BlogPostPage';
import SolutionPage from './pages/SolutionPage';
import AuthorPage from './pages/AuthorPage';
import { solutions } from './lib/solutions';
import { authors } from './lib/authors';
import ContactPage from './pages/ContactPage';
import TermsPage from './pages/legal/TermsPage';
import PrivacyPolicyPage from './pages/legal/PrivacyPolicyPage';
import RefundPolicyPage from './pages/legal/RefundPolicyPage';
import NotFoundPage from './pages/NotFoundPage';
import { ScreenshotGuard } from './components/ScreenshotGuard';
import { DevToolsGuard } from './components/DevToolsGuard';
import { PromoBanner } from './components/PromoBanner';
import { LogoLoader } from './components/LogoLoader';
import { BrandThemeProvider } from './components/BrandThemeProvider';
import { isAgencyTier, orgTier, workspaceActive } from './lib/featureTiers';
import './App.css';

function AppRoutes() {
  const { token, currentUser, org, authChecking } = useAuth();
  const { isAdmin, adminChecking } = useAdminAuth();
  const location = useLocation();

  // Admin routes must wait for the session-cookie probe before deciding, or a
  // page refresh would bounce a signed-in admin back to the login screen.
  const onAdminRoute = location.pathname.startsWith('/admin');

  if (authChecking || (onAdminRoute && adminChecking)) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        minHeight: '100vh',
        backgroundColor: 'var(--shell-bg, #050608)',
      }}>
        <LogoLoader size={64} label="Loading…" />
      </div>
    );
  }

  const isAuthenticated = !!(token && currentUser);
  // Payment gate: the dashboard is only reachable once a subscription is active.
  // Reads the ORG, not the user: an agency's plan never lands on the user row,
  // so gating on it locked a paid agency out of the product it had just bought.
  const isActive = workspaceActive(currentUser, org);
  // Agency-plan orgs live on the portfolio; everyone else on the single-site
  // dashboard. Decided here, once, so every existing navigate('/dashboard')
  // (login, signup, payment, GSC callback) lands an agency in the right place
  // without each call site having to know. This is a UX redirect only — the
  // /agency endpoints enforce the plan server-side.
  const isAgency = isAgencyTier(orgTier(org));
  // A client viewer sits INSIDE an agency-tier org, so plan alone would route
  // them into the agency's own shell — portfolio, Team, seat counts and all.
  // Role wins over plan here: they only ever get the read-only dashboard.
  const isClientViewer = org?.role === 'client_viewer';

  return (
    <>
    <ScreenshotGuard />
    <DevToolsGuard />
    <PromoBanner />
    <Routes>
      {/* Public */}
      <Route path="/"        element={<LandingPage />} />
      <Route path="/pricing"  element={<PricingPage />} />
      <Route path="/about"    element={<AboutPage />} />
      <Route path="/blog"     element={<BlogIndexPage />} />
      <Route path="/blog/:slug" element={<BlogPostPage />} />
      {/* Category landing pages live at the root (/ai-visibility-tracker, …),
          generated from content/solutions so adding a page needs no route. */}
      {solutions.map(s => (
        <Route key={s.slug} path={`/${s.slug}`} element={<SolutionPage slug={s.slug} />} />
      ))}
      {authors.map(a => (
        <Route key={a.slug} path={`/authors/${a.slug}`} element={<AuthorPage slug={a.slug} />} />
      ))}
      <Route path="/contact"  element={<ContactPage />} />
      <Route path="/terms"          element={<TermsPage />} />
      <Route path="/privacy"        element={<PrivacyPolicyPage />} />
      <Route path="/refund-policy"  element={<RefundPolicyPage />} />
      {/* Only an ACTIVE (paid) account skips the auth page; pending-payment users
          stay on /auth to complete checkout. */}
      <Route path="/auth"     element={isAuthenticated && isActive ? <Navigate to="/dashboard" replace /> : <AuthPage />} />

      {/* Client dashboard — requires an active subscription */}
      <Route path="/dashboard" element={
        !(isAuthenticated && isActive) ? <Navigate to="/auth" replace />
          : isAgency && !isClientViewer ? <Navigate to="/agency" replace />
          : <DashboardPage />
      } />

      {/* Agency — portfolio across every client site, and the per-site view.
          Tier gating is enforced server-side (the /agency endpoints return 403
          for a single-site plan); these routes only check authentication, so
          the UI never has to be the security boundary. */}
      <Route path="/agency" element={
        !(isAuthenticated && isActive) ? <Navigate to="/auth" replace />
          : isClientViewer || !isAgency ? <Navigate to="/dashboard" replace />
          : <AgencyPage />
      } />
      <Route path="/agency/site/:websiteId" element={
        !(isAuthenticated && isActive) ? <Navigate to="/auth" replace />
          : isClientViewer ? <Navigate to="/dashboard" replace />
          : <DashboardPage />
      } />

      {/* Team invitation link — public: the recipient usually has no account
          yet, and the token in the URL is the only credential they need. */}
      <Route path="/invite" element={<InvitePage />} />

      {/* GSC OAuth callback — must be public so Google can redirect here */}
      <Route path="/gsc/callback" element={<GscCallbackPage />} />

      {/* Admin — login */}
      <Route path="/admin" element={isAdmin ? <Navigate to="/admin/dashboard" replace /> : <AdminLoginPage />} />

      {/* Admin — protected */}
      <Route path="/admin/dashboard" element={isAdmin ? <AdminOverviewPage /> : <Navigate to="/admin" replace />} />
      {/* Promotions folded into a dashboard tab; keep the old link working. */}
      <Route path="/admin/promotions" element={<Navigate to="/admin/dashboard" replace />} />
      <Route path="/admin/websites/:id" element={isAdmin ? <AdminWebsitePage /> : <Navigate to="/admin" replace />} />

      {/* Same page nginx serves as 404.html. Redirecting home here instead
          would flash that page and then hide it once the app booted. */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ThemeStyles />
      <AdminAuthProvider>
        <AuthProvider>
          <BrowserRouter>
            {/* Inside the router (scopes branding to app routes) and inside
                AuthProvider (reads the org's branding from /me). */}
            <BrandThemeProvider>
              <AppRoutes />
            </BrandThemeProvider>
          </BrowserRouter>
        </AuthProvider>
      </AdminAuthProvider>
    </ThemeProvider>
  );
}
