/**
 * entry-ssg.tsx — the server-side render entry used by scripts/prerender.mjs.
 *
 * Why this is a separate tree from App.tsx
 * ----------------------------------------
 * App.tsx wraps everything in AuthProvider / AdminAuthProvider, which probe the
 * API on mount, and pulls in the dashboard and admin bundles. None of that can
 * or should run during a static build. This entry mounts ONLY the public
 * marketing pages, under StaticRouter and the two providers they genuinely
 * need (theme tokens and brand styling).
 *
 * The public pages are SSR-safe by inspection: they use useNavigate and read
 * `window` only inside useEffect, which never fires during renderToString.
 *
 * What the browser does with the output
 * -------------------------------------
 * main.tsx still calls createRoot(), so React discards this markup and mounts
 * the full interactive app over it. The prerendered HTML is there for crawlers
 * and for first paint — it is not hydrated, which is why no hydration-mismatch
 * warnings appear and why interactivity is unaffected.
 */
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
// React Router 7 dropped the "react-router-dom/server" entry point and moved
// StaticRouter into the react-router core package.
import { StaticRouter } from 'react-router';

import { ThemeProvider } from './contexts/ThemeContext';
import { ThemeStyles } from './components/shell';
import { Routes, Route } from 'react-router-dom';

import LandingPage from './pages/LandingPage';
import AeoGeoPage from './pages/AeoGeoPage';
import PricingPage from './pages/PricingPage';
import ContactPage from './pages/ContactPage';
import AboutPage from './pages/AboutPage';
import BlogIndexPage from './pages/BlogIndexPage';
import BlogPostPage from './pages/BlogPostPage';
import NotFoundPage from './pages/NotFoundPage';
import SolutionPage from './pages/SolutionPage';
import AuthorPage from './pages/AuthorPage';
import { solutions } from './lib/solutions';
import { authors } from './lib/authors';
import TermsPage from './pages/legal/TermsPage';
import PrivacyPolicyPage from './pages/legal/PrivacyPolicyPage';
import RefundPolicyPage from './pages/legal/RefundPolicyPage';

import './App.css';

function PublicRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/aeo-geo" element={<AeoGeoPage />} />
      <Route path="/pricing" element={<PricingPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/blog" element={<BlogIndexPage />} />
      <Route path="/blog/:slug" element={<BlogPostPage />} />
      {solutions.map(s => (
        <Route key={s.slug} path={`/${s.slug}`} element={<SolutionPage slug={s.slug} />} />
      ))}
      {authors.map(a => (
        <Route key={a.slug} path={`/authors/${a.slug}`} element={<AuthorPage slug={a.slug} />} />
      ))}
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/privacy" element={<PrivacyPolicyPage />} />
      <Route path="/refund-policy" element={<RefundPolicyPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

/** Render one route to an HTML string for <div id="root">. */
export function render(url: string): string {
  return renderToString(
    <StrictMode>
      <StaticRouter location={url}>
        <ThemeProvider>
          <ThemeStyles />
          <PublicRoutes />
        </ThemeProvider>
      </StaticRouter>
    </StrictMode>,
  );
}

export { seoRoutes, seoFor } from './lib/seoRoutes';
export { buildHead } from './lib/seoHead';
export { posts } from './lib/blog';
