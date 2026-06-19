const ADMIN_BASE = '/api/v1/admin';

// The admin session lives in an httpOnly cookie (never readable by JS), so every
// admin request must send credentials. Mutations additionally carry the CSRF
// token from the readable `admin_csrf` cookie (double-submit pattern).

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

/** Headers for a read (GET) — cookie auth carries identity, no CSRF needed. */
function adminHeaders(): Record<string, string> {
  return { 'Content-Type': 'application/json' };
}

/** Headers for a mutating request — adds the double-submit CSRF token. */
function adminMutHeaders(): Record<string, string> {
  const csrf = readCookie('admin_csrf');
  return csrf
    ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }
    : { 'Content-Type': 'application/json' };
}

/** All admin fetches include cookies (same-origin + cross-subdomain in prod). */
const CREDS: RequestCredentials = 'include';

export type AdminTier = 'free' | 'audit' | 'starter' | 'pro' | 'agency';

export interface AdminWebsiteStat {
  id: string;
  domain: string;
  root_url: string;
  created_at: string;
  user: {
    email: string;
    company_name: string;
    tier: AdminTier;
    plan_tier: string | null;
    subscription_status: string | null;
  };
  stats: {
    pages_crawled: number;
    entities: number;
    analyzed: boolean;
    phase3_done: boolean;
    audit_score: number | null;
    audit_pages: number | null;
  };
}

export interface AdminWebsiteListResponse {
  total: number;
  websites: AdminWebsiteStat[];
}

async function adminError(res: Response, fallback: string): Promise<never> {
  const err = await res.json().catch(() => ({}));
  throw new Error((err as { detail?: string }).detail || fallback);
}

export interface AdminSession {
  email: string;
  last_login_at: string | null;
  last_login_ip?: string | null;
  last_login_ua?: string | null;
}

/** Step 1 — email + password. On success the server sets a short-lived MFA
 *  cookie and expects the TOTP code next. */
export async function adminLoginPassword(email: string, password: string): Promise<{ status: string }> {
  const res = await fetch(`${ADMIN_BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: CREDS,
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) await adminError(res, 'Invalid credentials');
  return res.json();
}

/** Step 2 — 6-digit Authenticator code (or a one-time backup code). On success
 *  the server sets the httpOnly session cookie + readable CSRF cookie. */
export async function adminLoginTotp(code: string): Promise<{ status: string; email: string; last_login_at: string }> {
  const res = await fetch(`${ADMIN_BASE}/login/totp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: CREDS,
    body: JSON.stringify({ code }),
  });
  if (!res.ok) await adminError(res, 'Invalid authentication code');
  return res.json();
}

/** Current session + last-login telemetry. Throws UNAUTHORIZED when not signed in. */
export async function adminMe(): Promise<AdminSession> {
  const res = await fetch(`${ADMIN_BASE}/me`, { headers: adminHeaders(), credentials: CREDS });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('Failed to load session');
  return res.json();
}

export async function adminLogout(): Promise<void> {
  await fetch(`${ADMIN_BASE}/logout`, {
    method: 'POST', headers: adminMutHeaders(), credentials: CREDS,
  }).catch(() => undefined);
}

export interface AdminLoginLog {
  email: string;
  ip: string | null;
  user_agent: string | null;
  outcome: string;
  created_at: string | null;
}

export async function listLoginLogs(): Promise<AdminLoginLog[]> {
  const res = await fetch(`${ADMIN_BASE}/login-logs`, { headers: adminHeaders(), credentials: CREDS });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('Failed to load login logs');
  return (await res.json()).logs;
}

export async function listAllWebsites(): Promise<AdminWebsiteListResponse> {
  const res = await fetch(`${ADMIN_BASE}/websites`, { headers: adminHeaders(), credentials: CREDS });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('Failed to fetch websites');
  return res.json();
}

// --- Platform-wide stats (Overview tab) --------------------------------------

export interface AdminStats {
  users: {
    total: number;
    active: number;
    new_30d: number;
    by_tier: Record<string, number>;   // free | audit | starter | pro | agency
    by_status: Record<string, number>; // pending_payment | active | past_due | cancelled
    signups_daily: { date: string; count: number }[];
  };
  pipeline: {
    websites: number;
    crawled: number;
    analyzed: number;
    strategy: number;
  };
  content: {
    pages: number;
    entities: number;
  };
}

export async function getAdminStats(): Promise<AdminStats> {
  const res = await fetch(`${ADMIN_BASE}/stats`, { headers: adminHeaders(), credentials: CREDS });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('Failed to fetch stats');
  return res.json();
}

// --- Screenshot ban toggle (TEMPORARY) ---------------------------------------

export async function getScreenshotBan(): Promise<boolean> {
  const res = await fetch(`${ADMIN_BASE}/screenshot-ban`, { headers: adminHeaders(), credentials: CREDS });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('Failed to fetch screenshot-ban state');
  return (await res.json()).enabled;
}

export async function setScreenshotBan(enabled: boolean): Promise<boolean> {
  const res = await fetch(`${ADMIN_BASE}/screenshot-ban`, {
    method: 'POST',
    headers: adminMutHeaders(),
    credentials: CREDS,
    body: JSON.stringify({ enabled }),
  });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('Failed to update screenshot-ban state');
  return (await res.json()).enabled;
}

// --- DevTools / inspect ban toggle (TEMPORARY) -------------------------------

export async function getDevtoolsBan(): Promise<boolean> {
  const res = await fetch(`${ADMIN_BASE}/devtools-ban`, { headers: adminHeaders(), credentials: CREDS });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('Failed to fetch devtools-ban state');
  return (await res.json()).enabled;
}

export async function setDevtoolsBan(enabled: boolean): Promise<boolean> {
  const res = await fetch(`${ADMIN_BASE}/devtools-ban`, {
    method: 'POST',
    headers: adminMutHeaders(),
    credentials: CREDS,
    body: JSON.stringify({ enabled }),
  });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('Failed to update devtools-ban state');
  return (await res.json()).enabled;
}

// --- Coupons (admin CRUD) ----------------------------------------------------

export interface Coupon {
  id: string;
  code: string;
  label: string | null;
  razorpay_offer_id: string | null;
  discount_type: 'percent' | 'flat';
  discount_value: number;
  applies_to_tiers: string[] | null;
  max_redemptions: number | null;
  times_redeemed: number;
  valid_from: string | null;
  valid_until: string | null;
  active: boolean;
  created_at: string | null;
}

export type CouponInput = Partial<Omit<Coupon, 'id' | 'times_redeemed' | 'created_at'>> & { code: string };

async function adminJson<T>(res: Response, errMsg: string): Promise<T> {
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { detail?: string }).detail || errMsg);
  }
  return res.json();
}

export async function listCoupons(): Promise<Coupon[]> {
  const res = await fetch(`${ADMIN_BASE}/coupons`, { headers: adminHeaders(), credentials: CREDS });
  return (await adminJson<{ coupons: Coupon[] }>(res, 'Failed to load coupons')).coupons;
}

export async function createCoupon(data: CouponInput): Promise<Coupon> {
  const res = await fetch(`${ADMIN_BASE}/coupons`, {
    method: 'POST', headers: adminMutHeaders(), credentials: CREDS, body: JSON.stringify(data),
  });
  return adminJson<Coupon>(res, 'Failed to create coupon');
}

export async function updateCoupon(id: string, data: Partial<CouponInput>): Promise<Coupon> {
  const res = await fetch(`${ADMIN_BASE}/coupons/${id}`, {
    method: 'PATCH', headers: adminMutHeaders(), credentials: CREDS, body: JSON.stringify(data),
  });
  return adminJson<Coupon>(res, 'Failed to update coupon');
}

export async function deleteCoupon(id: string): Promise<void> {
  const res = await fetch(`${ADMIN_BASE}/coupons/${id}`, {
    method: 'DELETE', headers: adminMutHeaders(), credentials: CREDS,
  });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok && res.status !== 204) throw new Error('Failed to delete coupon');
}

// --- Promo banners (admin CRUD) ----------------------------------------------

export interface PromoBanner {
  id: string;
  enabled: boolean;
  headline: string;
  subtext: string | null;
  coupon_code: string | null;
  image_url: string | null;
  cta_text: string | null;
  cta_link: string | null;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string | null;
}

export type PromoBannerInput = Partial<Omit<PromoBanner, 'id' | 'created_at'>> & { headline: string };

export async function listPromoBanners(): Promise<PromoBanner[]> {
  const res = await fetch(`${ADMIN_BASE}/promo-banners`, { headers: adminHeaders(), credentials: CREDS });
  return (await adminJson<{ banners: PromoBanner[] }>(res, 'Failed to load banners')).banners;
}

export async function createPromoBanner(data: PromoBannerInput): Promise<PromoBanner> {
  const res = await fetch(`${ADMIN_BASE}/promo-banners`, {
    method: 'POST', headers: adminMutHeaders(), credentials: CREDS, body: JSON.stringify(data),
  });
  return adminJson<PromoBanner>(res, 'Failed to create banner');
}

export async function updatePromoBanner(id: string, data: Partial<PromoBannerInput>): Promise<PromoBanner> {
  const res = await fetch(`${ADMIN_BASE}/promo-banners/${id}`, {
    method: 'PATCH', headers: adminMutHeaders(), credentials: CREDS, body: JSON.stringify(data),
  });
  return adminJson<PromoBanner>(res, 'Failed to update banner');
}

export async function deletePromoBanner(id: string): Promise<void> {
  const res = await fetch(`${ADMIN_BASE}/promo-banners/${id}`, {
    method: 'DELETE', headers: adminMutHeaders(), credentials: CREDS,
  });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok && res.status !== 204) throw new Error('Failed to delete banner');
}

// ---------------------------------------------------------------------------
// Website inspector — read-only, full-fidelity DB dump per website.
//
// These hit the hardened /api/v1/admin/websites/{id}/... control plane (cookie
// auth, separate from the client API). Rows are raw serialized DB rows, so the
// shapes are intentionally loose — the admin UI renders them generically.
// ---------------------------------------------------------------------------

/** One serialized DB row — keys mirror the table's columns (embeddings stripped). */
export type DbRow = Record<string, unknown>;

const WS_BASE = `${ADMIN_BASE}/websites`;

async function getWs<T>(websiteId: string, path: string, errMsg: string): Promise<T> {
  const res = await fetch(`${WS_BASE}/${websiteId}/${path}`, {
    headers: adminHeaders(), credentials: CREDS,
  });
  return adminJson<T>(res, errMsg);
}

export interface AdminWebsiteOverview {
  website: DbRow;
  owner: (DbRow & { tier: AdminTier }) | null;
  counts: Record<string, number>;
  crawl_jobs: DbRow[];
  crawl_errors: DbRow[];
  pipeline_runs: DbRow[];
  analysis_snapshots: DbRow[];
  business_understanding: DbRow | null;
}

export const getAdminWebsiteOverview = (id: string) =>
  getWs<AdminWebsiteOverview>(id, 'overview', 'Failed to load website overview');

export interface AdminPagesResponse {
  total: number;
  limit: number;
  offset: number;
  pages: DbRow[];
}

export const getAdminWebsitePages = (id: string, limit = 500, offset = 0) =>
  getWs<AdminPagesResponse>(id, `pages?limit=${limit}&offset=${offset}`, 'Failed to load pages');

export interface AdminPageDetail {
  page: DbRow;            // full row incl. raw_html + extracted_text
  restructure: DbRow | null;
}

export const getAdminWebsitePageDetail = (id: string, pageId: string) =>
  getWs<AdminPageDetail>(id, `pages/${pageId}`, 'Failed to load page detail');

export const getAdminWebsiteEntities = (id: string) =>
  getWs<{ total: number; entities: DbRow[] }>(id, 'entities', 'Failed to load entities');

export const getAdminWebsiteTopics = (id: string) =>
  getWs<{ total: number; topics: DbRow[]; page_topics: DbRow[] }>(id, 'topics', 'Failed to load topics');

export const getAdminWebsiteAuthority = (id: string) =>
  getWs<{ total: number; authority_scores: DbRow[] }>(id, 'authority', 'Failed to load authority');

export const getAdminWebsiteGaps = (id: string) =>
  getWs<{ content_gaps: DbRow[]; strategic_content_gaps: DbRow[]; competitor_gap_analyses: DbRow[] }>(
    id, 'gaps', 'Failed to load gaps');

export const getAdminWebsiteStrategy = (id: string) =>
  getWs<{ seo_recommendations: DbRow[]; content_refresh_recommendations: DbRow[]; funnel_risk_reports: DbRow[] }>(
    id, 'strategy', 'Failed to load strategy');

export const getAdminWebsiteLinks = (id: string) =>
  getWs<{ total: number; internal_link_suggestions: DbRow[]; page_urls: Record<string, { url: string; title: string | null }> }>(
    id, 'links', 'Failed to load internal links');

export const getAdminWebsiteAiReadiness = (id: string) =>
  getWs<{ eeat_scores: DbRow[]; entity_optimization_plans: DbRow[]; analysis_snapshots: DbRow[]; page_audit: DbRow[] }>(
    id, 'ai-readiness', 'Failed to load AI readiness');

export const getAdminWebsiteAiVisibility = (id: string) =>
  getWs<{ runs: DbRow[]; queries: DbRow[]; results: DbRow[] }>(id, 'ai-visibility', 'Failed to load AI visibility');

export const getAdminWebsiteArticles = (id: string) =>
  getWs<{ content_plans: DbRow[]; article_drafts: DbRow[]; article_performance: DbRow[] }>(
    id, 'articles', 'Failed to load articles');

export const getAdminWebsiteCalendar = (id: string) =>
  getWs<{ total: number; calendar_items: DbRow[] }>(id, 'calendar', 'Failed to load calendar');

export const getAdminWebsiteRestructures = (id: string) =>
  getWs<{ total: number; restructures: DbRow[] }>(id, 'restructures', 'Failed to load restructures');

export const getAdminWebsiteGsc = (id: string) =>
  getWs<{ total: number; gsc_snapshots: DbRow[] }>(id, 'gsc', 'Failed to load GSC data');

/** Uncapped admin re-crawl. CSRF-protected. */
export async function adminRecrawl(id: string): Promise<{ crawl_job_id: string; status: string; message: string }> {
  const res = await fetch(`${WS_BASE}/${id}/recrawl`, {
    method: 'POST', headers: adminMutHeaders(), credentials: CREDS,
  });
  return adminJson(res, 'Failed to dispatch re-crawl');
}
