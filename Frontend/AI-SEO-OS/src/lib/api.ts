const API_BASE = '/api/v1/websites';
const AUTH_BASE = '/api/v1/auth';

// Public read of the site-wide screenshot-ban flag (no auth). Returns false on
// any error so a backend hiccup never blacks out the site.
export async function getScreenshotBanEnabled(): Promise<boolean> {
  try {
    const res = await fetch('/api/v1/screenshot-ban');
    if (!res.ok) return false;
    return (await res.json()).enabled === true;
  } catch {
    return false;
  }
}

// Public read of the site-wide devtools/inspect-ban flag (no auth). Returns
// false on any error so a backend hiccup never blacks out the site.
export async function getDevtoolsBanEnabled(): Promise<boolean> {
  try {
    const res = await fetch('/api/v1/devtools-ban');
    if (!res.ok) return false;
    return (await res.json()).enabled === true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------

export function getToken(): string | null {
  return localStorage.getItem('aiseo_token');
}

function authHeaders(): Record<string, string> {
  // Normal users authenticate with the bearer token. The admin panel reuses
  // these client endpoints to inspect any site, but authenticates via its
  // httpOnly admin-session cookie (scoped to /api/v1) — sent automatically on
  // these same-origin requests; require_feature recognises it and bypasses
  // entitlement gating. So no admin token is ever held in JS.
  const token = getToken();
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

// ---------------------------------------------------------------------------
// Auth interfaces
// ---------------------------------------------------------------------------

export interface AuthUser {
  id: string;
  email: string;
  company_name: string;
  // Billing gate — set once payment activates the account.
  subscription_status?: 'pending_payment' | 'active' | 'past_due' | 'cancelled';
  plan_tier?: string | null;
}

// Paid tiers (internal ids; public names: pro = "Growth", agency = "PRO"). `audit`
// is the ₹1499/mo Audit plan (monthly only); `agency` is custom-priced (sold via
// contact form). `free` is not a purchasable PlanTier — it's the default when
// plan_tier is null/"free".
export type PlanTier =
  | 'audit' | 'starter' | 'pro'
  /** Legacy agency id, retained so existing rows keep resolving. Not sellable. */
  | 'agency'
  | 'agency_studio' | 'agency_pro' | 'agency_network';
export type BillingPeriod = 'monthly' | 'annual';

export interface RegisterRequest {
  company_name: string;
  email: string;
  password: string;
  /** Null for an agency signup — they add client sites after payment. */
  website_url: string | null;
  plan_tier: PlanTier;
  billing_period: BillingPeriod;
  coupon_code?: string | null;
}

export interface RegisterFreeRequest {
  company_name: string;
  email: string;
  password: string;
  website_url: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
  /** Present on /login. Absent on /register, where the org exists but the
   *  response predates the session payload. */
  org?: Org;
  orgs?: OrgSummary[];
  websites?: OrgWebsite[];
  website_id: string | null;
  crawl_job_id?: string;
  already_crawled?: boolean;
  message?: string;
  // Present on register — used to open Razorpay Checkout.
  subscription_id?: string;
  razorpay_key_id?: string;
}

/** A website inside the caller's organization. */
export interface OrgWebsite {
  id: string;
  domain: string;
  /** Which client folder it belongs to. null for personal (single-site) orgs. */
  client_id: string | null;
  /** Pitch-mode prospect audit — does not consume a paid client slot. */
  is_pitch: boolean;
}

/** Agency white-labelling. Applied by overriding the --shell-green family. */
export interface OrgBranding {
  /** Branding APPLIES: switched on AND still included in the org's plan.
   *  Resolved server-side — this is the only flag the UI should key on. */
  active: boolean;
  /** The agency's own switch, kept even while a downgrade makes it inactive. */
  enabled: boolean;
  /** Display name (falls back to the org name server-side). */
  name: string | null;
  logo_url: string | null;
  accent_hex: string | null;
}

/** The account that owns websites, billing and branding. Every user has one. */
export interface Org {
  id: string;
  name: string;
  slug: string;
  kind: 'personal' | 'agency';
  plan_tier: string | null;
  subscription_status: string;
  /** The caller's role IN this org: owner | admin | strategist | client_viewer. */
  role: OrgRole | null;
  branding: OrgBranding;
}

export type OrgRole = 'owner' | 'admin' | 'strategist' | 'client_viewer';

export interface MeResponse {
  user: AuthUser;
  /** The organization this session is currently acting in. */
  org: Org;
  /** Every organization the user belongs to — drives the switcher. */
  orgs?: OrgSummary[];
  websites: OrgWebsite[];
  /**
   * @deprecated Use `websites`. Still returned for one release so the previous
   * build keeps working through the deploy; it is the org's first website,
   * which is correct for every single-site account and meaningless for an
   * agency. See AGENCY_MODE_BUILD_PLAN.md §13.
   */
  website_id: string | null;
}

export interface BillingStatus {
  subscription_status: AuthUser['subscription_status'];
  plan_tier: string | null;
  billing_period: BillingPeriod | null;
  current_period_end: string | null;
  subscription_id: string | null;
  razorpay_key_id: string;
}

// ---------------------------------------------------------------------------
// Auth API functions
// ---------------------------------------------------------------------------

export async function registerUser(data: RegisterRequest): Promise<AuthResponse> {
  const res = await fetch(`${AUTH_BASE}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Registration failed: ${res.statusText}`);
  }
  return res.json();
}

/** Free signup — no payment. Starts a depth-capped crawl and lands on the free
 *  tier (teaser audit). The Audit Unlock is purchased later via the upgrade modal. */
export async function registerFree(data: RegisterFreeRequest): Promise<AuthResponse> {
  const res = await fetch(`${AUTH_BASE}/register-free`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Sign-up failed: ${res.statusText}`);
  }
  return res.json();
}

/** Step 1 of signup — validate the business email + email a 6-digit code.
 *  Throws with the server's message on a non-business email / cooldown / etc. */
export async function requestSignupOtp(
  data: { email: string; company_name?: string },
): Promise<{ status: string; email: string }> {
  const res = await fetch(`${AUTH_BASE}/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Could not send code: ${res.statusText}`);
  }
  return res.json();
}

/** Public "Contact us" form — sends an enquiry; backend emails the team + an
 *  acknowledgement to the visitor. `website` is a hidden honeypot (leave blank). */
export interface ContactRequest {
  name: string;
  email: string;
  company?: string;
  topic: string;
  message: string;
  website?: string; // honeypot
}

export async function submitContactForm(data: ContactRequest): Promise<{ status: string }> {
  const res = await fetch('/api/v1/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    // FastAPI validation errors come back as an array under `detail`.
    const detail = Array.isArray(err.detail)
      ? err.detail[0]?.msg
      : err.detail;
    throw new Error(detail || `Couldn't send your message: ${res.statusText}`);
  }
  return res.json();
}

/** Step 2 of signup — confirm the code; unlocks register/register-free. */
export async function verifySignupOtp(
  data: { email: string; code: string },
): Promise<{ status: string; email: string }> {
  const res = await fetch(`${AUTH_BASE}/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Verification failed: ${res.statusText}`);
  }
  return res.json();
}

export async function loginUser(data: LoginRequest): Promise<AuthResponse> {
  const res = await fetch(`${AUTH_BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Login failed: ${res.statusText}`);
  }
  return res.json();
}

export async function getMe(): Promise<MeResponse> {
  const res = await fetch(`${AUTH_BASE}/me`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Not authenticated');
  return res.json();
}

// ---------------------------------------------------------------------------
// Billing (Razorpay Subscriptions)
// ---------------------------------------------------------------------------

const BILLING_BASE = '/api/v1/billing';

export interface VerifyPaymentRequest {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}

export async function verifyPayment(data: VerifyPaymentRequest): Promise<{
  status: string; subscription_status: string; crawl_job_id: string | null;
}> {
  const res = await fetch(`${BILLING_BASE}/verify`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Payment verification failed');
  }
  return res.json();
}

export async function getBillingStatus(): Promise<BillingStatus> {
  const res = await fetch(`${BILLING_BASE}/status`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Could not load billing status');
  return res.json();
}

// --- Coupons -----------------------------------------------------------------

export interface CouponResult {
  valid: boolean;
  code?: string;
  label?: string | null;
  discount_type?: 'percent' | 'flat';
  discount_value?: number;
  message?: string;  // present when invalid
}

/** Validate a coupon code for a plan (no auth — works pre-signup). The server
 *  never returns the Razorpay offer id; only display info. */
export async function validateCoupon(
  data: { code: string; plan_tier: PlanTier; billing_period: BillingPeriod },
): Promise<CouponResult> {
  const res = await fetch(`${BILLING_BASE}/validate-coupon`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) return { valid: false, message: 'Could not check coupon' };
  return res.json();
}

/** Discounted per-month price for display, given a coupon. Razorpay applies the
 *  real discount via the offer; this is purely cosmetic on the order summary. */
export function applyCouponToPrice(price: number, c: CouponResult | null): number {
  if (!c || !c.valid || !c.discount_value) return price;
  const off = c.discount_type === 'flat' ? c.discount_value : Math.round(price * c.discount_value / 100);
  return Math.max(0, price - off);
}

// --- Promotional banner (FOMO) -----------------------------------------------

export interface ActiveOffer {
  enabled: boolean;
  id?: string;
  headline?: string;
  subtext?: string | null;
  coupon_code?: string | null;
  image_url?: string | null;
  cta_text?: string | null;
  cta_link?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
}

/** The currently-live promo banner (no auth). Returns {enabled:false} on any
 *  error so a backend hiccup never breaks the marketing pages. */
export async function getActiveOffer(): Promise<ActiveOffer> {
  try {
    const res = await fetch('/api/v1/active-offer');
    if (!res.ok) return { enabled: false };
    return res.json();
  } catch {
    return { enabled: false };
  }
}

// ---------------------------------------------------------------------------
// Web Push — "your analysis is ready" notifications
// ---------------------------------------------------------------------------

const PUSH_BASE = '/api/v1/push';

export interface VapidKeyResponse {
  public_key: string | null;
  enabled: boolean;
}

/** Public VAPID key the browser needs to subscribe. `enabled` is false when the
 *  server has no keypair configured (push off — caller falls back to email). */
export async function getVapidPublicKey(): Promise<VapidKeyResponse> {
  const res = await fetch(`${PUSH_BASE}/vapid-public-key`);
  if (!res.ok) return { public_key: null, enabled: false };
  return res.json();
}

export interface PushSubscriptionPayload {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  user_agent?: string;
}

/** Persist this browser's push subscription against the signed-in user. */
export async function savePushSubscription(payload: PushSubscriptionPayload): Promise<void> {
  const res = await fetch(`${PUSH_BASE}/subscribe`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Could not save notification subscription');
}

/** Drop a push subscription (user disabled notifications). Best-effort. */
export async function removePushSubscription(endpoint: string): Promise<void> {
  await fetch(`${PUSH_BASE}/unsubscribe`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ endpoint }),
  }).catch(() => {});
}

/** Create a new subscription for the logged-in user (in-dashboard plan change).
 *  Returns the Razorpay subscription id + key to drive Checkout. */
export async function createSubscription(
  data: { plan_tier: PlanTier; billing_period: BillingPeriod; coupon_code?: string | null },
): Promise<{ subscription_id: string; razorpay_key_id: string }> {
  const res = await fetch(`${BILLING_BASE}/subscribe`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Could not start checkout');
  }
  return res.json();
}

// ── Razorpay Checkout (hosted) ──────────────────────────────────────────────

declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void }; }
}

const RAZORPAY_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

/** Inject the Razorpay Checkout script once; resolves when window.Razorpay is ready. */
export function loadRazorpayCheckout(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${RAZORPAY_SCRIPT}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay')));
      return;
    }
    const s = document.createElement('script');
    s.src = RAZORPAY_SCRIPT;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Failed to load Razorpay'));
    document.body.appendChild(s);
  });
}

export interface OpenCheckoutArgs {
  keyId: string;
  subscriptionId: string;
  name: string;
  email: string;
  companyName?: string;
  onSuccess: (resp: VerifyPaymentRequest) => void;
  onDismiss?: () => void;
}

/** Open Razorpay Checkout for a subscription. Loads the script if needed. */
export async function openRazorpayCheckout(args: OpenCheckoutArgs): Promise<void> {
  await loadRazorpayCheckout();
  if (!window.Razorpay) throw new Error('Razorpay unavailable');
  const rzp = new window.Razorpay({
    key: args.keyId,
    subscription_id: args.subscriptionId,
    name: 'OPSYRA',
    description: 'Subscription activation',
    prefill: { name: args.name, email: args.email },
    notes: { company: args.companyName ?? '' },
    theme: { color: '#00d97e' },
    handler: (resp: {
      razorpay_payment_id: string;
      razorpay_subscription_id: string;
      razorpay_signature: string;
    }) => args.onSuccess({
      razorpay_payment_id: resp.razorpay_payment_id,
      razorpay_subscription_id: resp.razorpay_subscription_id,
      razorpay_signature: resp.razorpay_signature,
    }),
    modal: { ondismiss: () => args.onDismiss?.() },
  });
  rzp.open();
}

// ---------------------------------------------------------------------------
// Phase 1 & 2 interfaces
// ---------------------------------------------------------------------------

export interface WebsiteInfo {
  id: string;
  domain: string;
  root_url: string;
  created_at: string;
}

export interface CrawlJobInfo {
  id: string;
  website_id: string;
  status: string;
  total_pages_found: number;
  total_pages_crawled: number;
  created_at: string;
}

export interface SubmitResponse {
  website: WebsiteInfo;
  crawl_job: CrawlJobInfo;
  message: string;
}

export interface ClassifyResponse {
  website_id: string;
  total_classified: number;
  categories: Record<string, number>;
}

export interface ExtractResponse {
  website_id: string;
  total_pages: number;
  extracted_count: number;
  total_words: number;
  avg_words_per_page: number;
  common_blocks_removed: number;
}

export interface WebsiteSummary {
  website: {
    id: string;
    domain: string;
    root_url: string;
  };
  crawl_job: {
    id: string | null;
    status: string | null;
    total_pages_found: number;
    total_pages_crawled: number;
  };
  summary: {
    total_pages: number;
    total_words: number;
    avg_words_per_page: number;
    pages_with_content: number;
    classifications: Record<string, number>;
  };
}

export interface EntityItem {
  name: string;
  description: string | null;
  confidence: number;
  page_count: number;
}

export interface Competitor {
  name: string;
  url: string;
  why_competitor: string;
}

export interface BusinessUnderstanding {
  business_model: string | null;
  target_audience: string | null;
  pain_points: string[];
  monetization_model: string | null;
  brand_tone: string | null;
  conversion_goals: string[];
  core_offers: string[];
  // Phase 3 — AEO/GEO fields (spec Module 2)
  entity_type: string | null;
  ai_search_query_types: string[];
  citation_content_types: string[];
  brand_entity_strength: 'weak' | 'medium' | 'strong' | null;
  brand_entity_strength_reason: string | null;
  ai_protected_query_types: string[];
  competitors: Competitor[];
  raw_analysis: Record<string, unknown>;
}

export interface IntelligenceData {
  website_id: string;
  analysis_ready: boolean;
  business_understanding: BusinessUnderstanding | null;
  entities: Record<string, EntityItem[]>;
  entity_count: number;
  intent_distribution: Record<string, number>;
  funnel_distribution: Record<string, number>;
}

export interface TopicItem {
  id: string;
  name: string;
  description: string | null;
  page_count: number;
  subtopics: Array<{
    id: string;
    name: string;
    description: string | null;
    page_count: number;
  }>;
}

export interface TopicsData {
  website_id: string;
  total_topics: number;
  topics: TopicItem[];
}

export type PipelineStageName =
  | 'analysis' | 'authority' | 'gaps' | 'links' | 'strategy' | 'planning';

export type PipelineStageStatus =
  | 'pending' | 'queued' | 'in_progress' | 'completed' | 'skipped'
  | 'failed' | 'stalled';

export interface PipelineStageState {
  stage: PipelineStageName;
  status: PipelineStageStatus;
  error_message: string | null;
}

export interface PipelineStatus {
  website_id: string;
  crawl: {
    job_id: string | null;
    status: string;            // pending | in_progress | completed | failed | cancelled
    pages_crawled: number;
    pages_found: number;
  };
  stages: PipelineStageState[];
  current_stage: 'crawl' | PipelineStageName | null;
  all_complete: boolean;
  failed_stage: PipelineStageName | null;
  first_run: boolean;
}

export interface ResumeResponse {
  resumed_from: string;
  steps_run: string[];
  analysis_queued: boolean;
  current_stage?: string | null;
  message: string;
}

// ---------------------------------------------------------------------------
// Phase 3 interfaces
// ---------------------------------------------------------------------------

export interface AuthorityScore {
  topic_id: string | null;
  topic_name: string;
  coverage_score: number;
  depth_score: number;
  overall_score: number;
  page_count: number;
  avg_word_count: number;
  funnel_balance: { tofu: number; mofu: number; bofu: number };
  expected_subtopics: string[];
  found_subtopics: string[];
  missing_subtopics: string[];
  weak_pages: string[];
  llm_assessment: string | null;
  // Phase 3 Module 4 — Zone Matrix
  zone: 'A' | 'B' | 'C' | 'D' | null;
  zone_reason: string | null;
  citability_potential: 'high' | 'medium' | 'low' | null;
  action_priority: number | null;
  computed_at: string | null;
}

export interface ZoneMatrixSummary {
  computed: boolean;
  counts: { A: number; B: number; C: number; D: number };
}

export interface AuthorityData {
  website_id: string;
  topics_scored: number;
  zone_matrix?: ZoneMatrixSummary;
  authority_scores: AuthorityScore[];
}

export interface ContentGapItem {
  id: string;
  topic: string;
  subtopic: string | null;
  gap_type: string;
  intent: string;
  funnel_stage: string;
  priority: string;
  reason: string | null;
  is_addressed: boolean;
  created_at: string;
}

export interface ContentGapsData {
  website_id: string;
  total_gaps: number;
  /** Items a Pro+ account would see (before the tier cap). */
  total_available?: number;
  /** True when the tier cap is hiding items — drives the upgrade CTA. */
  capped?: boolean;
  content_gaps: ContentGapItem[];
}

// ---------------------------------------------------------------------------
// Phase 3 Module 8 — Strategic Content Gaps (LLM, 3 buckets)
// ---------------------------------------------------------------------------

export interface AiCitationGap {
  topic: string;
  why_ai_cites_this: string;
  recommended_format: string;
  schema_to_use: string[];
  citability_potential: 'high' | 'medium';
  priority: 'high' | 'medium' | 'low';
}

export interface ClickWorthyGap {
  topic: string;
  why_this_drives_clicks: string;
  zero_click_risk: 'low' | 'medium';
  recommended_format: string;
  priority: 'high' | 'medium' | 'low';
  keyword_data: null;
}

export interface QuickWinGap {
  existing_page_url: string;
  gap_within_page: string;
  fix: string;
  effort: 'low' | 'medium' | 'high';
}

export interface StrategicContentGapsData {
  website_id: string;
  computed: boolean;
  summary: string;
  ai_citation_gaps: AiCitationGap[];
  click_worthy_gaps: ClickWorthyGap[];
  quick_win_gaps: QuickWinGap[];
  computed_at: string | null;
}

// ---------------------------------------------------------------------------
// Competitor Gap (DataForSEO Domain Intersection vs #1 competitor)
// ---------------------------------------------------------------------------

export interface CompetitorGapItem {
  keyword: string;
  search_volume: number;
  keyword_difficulty: number | null;
  cpc: number;
  competitor_position: number | null;
  our_position: number | null;
  priority: 'high' | 'medium' | 'low';
  is_easy_win: boolean;
  opportunity_type: 'easy_win' | 'high_volume' | 'standard';
}

export interface CompetitorGapData {
  website_id: string;
  computed: boolean;
  competitor_domain: string | null;
  competitor_name: string | null;
  summary: string;
  total_gaps_found: number;
  gaps: CompetitorGapItem[];
  computed_at: string | null;
}

// ---------------------------------------------------------------------------
// Signal-Validated Gap Architecture — validated gaps + content briefs
// ---------------------------------------------------------------------------

export interface ContentBrief {
  topic: string;
  entity_cluster?: string[];
  primary_keyword?: string;
  search_volume?: number | null;
  keyword_difficulty?: number | null;
  data_confidence?: 'high' | 'medium' | 'low';
  content_format?: string;
  aeo_classification?: { type: 'citation' | 'click_protection'; reason: string };
  answer_first_opening?: string;
  schema_to_implement?: string;
  funnel_stage?: 'TOFU' | 'MOFU' | 'BOFU';
  conversion_logic?: string;
  entity_cluster_coverage_instruction?: string;
  rationale?: string;
}

export interface ValidatedGap {
  topic_id: string;
  rank: number;
  topic: string;
  unified_score: number | null;
  signals: string[];
  brief: ContentBrief | null;
}

export interface EnhancementGap {
  topic: string;
  intent: string | null;
  max_page_similarity: number | null;
  signals: string[];
}

export interface ValidatedGapsData {
  website_id: string;
  computed: boolean;
  /** True when the tier cap is hiding gaps — drives the upgrade CTA. */
  capped?: boolean;
  /** Total gaps a Pro+ account would unlock (brief + reserve), before the cap. */
  total_available?: number;
  top_gaps: ValidatedGap[];
  reserve_gaps: ValidatedGap[];
  enhancement_gaps: EnhancementGap[];
  counts: { top: number; reserve: number; enhancement: number };
}

export interface LinkSuggestion {
  id: string;
  source_page: { id: string; url: string; title: string | null };
  target_page: { id: string; url: string | null; title: string | null };
  anchor_text: string;
  relevance_score: number;
  reason: string | null;
  status: string;
}

export interface LinkSuggestionsData {
  website_id: string;
  total_suggestions: number;
  link_suggestions: LinkSuggestion[];
}

export interface FeaturedSnippetOpportunity {
  viable: boolean;
  snippet_type: 'definition' | 'numbered_list' | 'table' | 'paragraph' | 'none';
  approach: string | null;
}

export interface SeoRecommendation {
  id: string;
  type: string;
  priority: string;
  title: string;
  description: string | null;
  payload: Record<string, unknown> | null;
  status: string;
  created_at: string;
  // enriched fields from payload
  urgency?: string;
  funnel_stage?: string;
  target_segment?: string;
  news_hook?: string | null;
  event_hook?: string | null;
  target_audience_fit?: string;
  estimated_impact?: string;
  // AEO fields
  zero_click_risk?: 'high' | 'medium' | 'low' | null;
  zero_click_risk_reason?: string | null;
  recommended_angle?: string | null;
  content_format?: string | null;
  schema_to_implement?: string[];
  citation_vs_clicks?: 'optimise_for_citation' | 'optimise_for_clicks' | 'both' | null;
  // New — keyword + snippet + content mix type
  content_mix_type?: 'trending' | 'long_tail' | 'aeo_driven' | 'authority' | null;
  target_keyword?: string | null;
  search_volume?: number | null;
  keyword_difficulty?: number | null;
  long_tail_variants?: string[];
  featured_snippet_opportunity?: FeaturedSnippetOpportunity | null;
}

// Phase 3 Module 11 — Monthly content mix recommendation
export interface MonthlyContentMix {
  citation_optimised_content: string;
  click_protected_content: string;
  conversion_content: string;
  mix_reasoning: string;
}

export interface BusinessDeepDive {
  business_model_summary: string;
  core_value_proposition: string;
  competitive_position: string;
}

export interface PersonaSegment {
  segment_name: string;
  persona_name: string;
  segment_size: string;
  age_range: string;
  occupation: string;
  income_range: string;
  location_profile: string;
  economic_class: string;
  identity_motivations: string[];
  social_behaviour: string[];
  aspirations: string[];
  status_drivers: string[];
  emotional_triggers: string[];
  real_pain_points: string[];
  content_preference: string;
  ideal_content_length: string;
  search_behaviour: string;
  platforms: string[];
  sharing_behaviour: string;
  purchase_style: string;
  trust_signals: string[];
  content_opportunity: string;
}

export interface IndustryAnalysis {
  industry_name: string;
  market_maturity: string;
  key_trends: string[];
  seasonal_patterns: string;
  competitive_intensity: string;
  best_content_formats: string[];
  ideal_content_style: string;
}

export interface NewsInsight {
  headline: string;
  source_url: string | null;
  relevance_to_business: string;
  content_opportunity: string;
}

export interface CalendarOpportunity {
  event: string;
  date: string;
  content_angle: string;
  funnel_stage: string;
  urgency: string;
}

export interface FunnelDistribution {
  tofu: number;
  mofu: number;
  bofu: number;
  reasoning: string;
}

export interface SeoStrategyData {
  website_id: string;
  total_recommendations: number;
  /** Recommendations a Pro+ account would see (before the tier cap). */
  total_available?: number;
  /** True when the tier cap is hiding recommendations — drives the upgrade CTA. */
  capped?: boolean;
  strategic_summary: string | null;
  focus_areas: string[];
  business_deep_dive: BusinessDeepDive | null;
  audience_personas: PersonaSegment[];
  industry_analysis: IndustryAnalysis | null;
  news_insights: NewsInsight[];
  calendar_opportunities: CalendarOpportunity[];
  funnel_distribution: FunnelDistribution | null;
  // Phase 3 Module 11 — Monthly Content Mix
  recommended_monthly_mix?: MonthlyContentMix | null;
  recommendations: SeoRecommendation[];
}

export interface FaqQA {
  question: string;
  answer: string;
}

export interface ContentPlanItem {
  id: string;
  topic_id?: string;                  // set when item comes from validated-gap architecture
  content_title: string;
  content_type: string;
  target_topic: string;
  target_funnel_stage: string;
  target_intent: string;
  priority: number;
  rationale: string | null;
  status: string;
  target_keyword: string | null;
  search_volume: number | null;
  keyword_difficulty: number | null;
  cpc: number | null;
  trend_score: number | null;
  related_keywords: string[];
  keyword_source: string | null;
  // Phase 3 Module 12 — AEO/GEO fields per content piece
  aeo_content_format?: string | null;
  zero_click_risk?: 'high' | 'medium' | 'low' | null;
  schema_to_implement?: string[];
  answer_first_opening_suggestion?: string | null;
  faq_questions_to_include?: FaqQA[];
  author_signal_needed?: boolean | null;
  author_signal_reason?: string | null;
  estimated_citability_score_target?: number | null;
}

export interface ContentPlanData {
  website_id: string;
  source?: 'validated_gaps' | 'content_plan_engine';
  total_items: number;
  /** Roadmap items a Pro+ account would see (before the tier cap). */
  total_available?: number;
  /** True when the tier cap is hiding roadmap items — drives the upgrade CTA. */
  capped?: boolean;
  weeks: Array<{ week_number: number; items: ContentPlanItem[] }>;
}

// ---------------------------------------------------------------------------
// Phase 1 & 2 API functions
// ---------------------------------------------------------------------------

export async function submitWebsite(url: string): Promise<SubmitResponse> {
  const res = await fetch(`${API_BASE}/submit`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ url }),
  });
  if (!res.ok) throw new Error(`Submit failed: ${res.statusText}`);
  return res.json();
}

export async function getCrawlJobs(websiteId: string): Promise<CrawlJobInfo[]> {
  const res = await fetch(`${API_BASE}/${websiteId}/crawl-jobs`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch crawl jobs`);
  return res.json();
}

// Re-crawl an already-registered website: re-runs the full pipeline and refreshes
// every score (incl. Progress vs Baseline). Returns the new (or already-active)
// crawl job so the caller can poll it like a first crawl.
// NOTE: the manual trigger backing this is a TEMPORARY pre-production fallback;
// the permanent path is the automatic 14-day re-crawl on the backend.
export interface RecrawlStatus {
  /** Whether this tier may manually re-crawl at all (Pro+). */
  allowed: boolean;
  /** Lifetime manual re-crawl cap; null = unlimited (Agency). */
  limit: number | null;
  /** Manual re-crawls already used on this website. */
  used: number;
  /** Re-crawls left; null = unlimited. */
  remaining: number | null;
}

// Error thrown when the manual re-crawl cap is hit (HTTP 403 upgrade_required).
export class RecrawlLimitError extends Error {
  constructor(message: string) { super(message); this.name = 'RecrawlLimitError'; }
}

export async function getRecrawlStatus(websiteId: string): Promise<RecrawlStatus> {
  const res = await fetch(`${API_BASE}/${websiteId}/recrawl-status`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to fetch re-crawl status');
  return res.json();
}

export async function recrawlWebsite(websiteId: string): Promise<CrawlJobInfo> {
  const res = await fetch(`${API_BASE}/${websiteId}/recrawl`, { method: 'POST', headers: authHeaders() });
  if (res.status === 403) {
    let msg = 'You have used all the manual re-crawls included in your plan.';
    try {
      const body = await res.json();
      if (body?.detail?.message) msg = body.detail.message;
    } catch { /* keep default */ }
    throw new RecrawlLimitError(msg);
  }
  if (!res.ok) throw new Error(`Re-crawl failed`);
  return res.json();
}

export async function classifyPages(websiteId: string): Promise<ClassifyResponse> {
  const res = await fetch(`${API_BASE}/${websiteId}/classify`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) throw new Error(`Classification failed`);
  return res.json();
}

export async function extractContent(websiteId: string): Promise<ExtractResponse> {
  const res = await fetch(`${API_BASE}/${websiteId}/extract`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) throw new Error(`Extraction failed`);
  return res.json();
}

export async function getWebsiteSummary(websiteId: string): Promise<WebsiteSummary> {
  const res = await fetch(`${API_BASE}/${websiteId}/summary`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch summary`);
  return res.json();
}

/**
 * Download the full dashboard report as a PDF. The server compiles every
 * section the account can access into a branded document; we stream the blob
 * and trigger a browser download. Gated to the `exports` feature server-side.
 */
export async function exportReportPdf(websiteId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/${websiteId}/export/pdf`, { headers: authHeaders() });
  if (res.status === 403) throw new Error('Upgrade your plan to export PDF reports.');
  if (!res.ok) throw new Error('Could not generate the PDF report. Please try again.');

  const blob = await res.blob();
  // Prefer the server-provided filename; fall back to a sensible default.
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || 'opsyra-report.pdf';

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function getIntelligence(websiteId: string): Promise<IntelligenceData> {
  const res = await fetch(`${API_BASE}/${websiteId}/intelligence`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch intelligence`);
  return res.json();
}

export async function getTopics(websiteId: string): Promise<TopicsData> {
  const res = await fetch(`${API_BASE}/${websiteId}/topics`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch topics`);
  return res.json();
}

export async function getPipelineStatus(websiteId: string): Promise<PipelineStatus> {
  const res = await fetch(`${API_BASE}/${websiteId}/pipeline-status`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch pipeline status`);
  return res.json();
}

export async function resumePipeline(websiteId: string): Promise<ResumeResponse> {
  const res = await fetch(`${API_BASE}/${websiteId}/resume`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) throw new Error(`Resume failed`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Phase 3 API functions
// ---------------------------------------------------------------------------

export async function getAuthorityScores(websiteId: string): Promise<AuthorityData> {
  const res = await fetch(`${API_BASE}/${websiteId}/authority`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch authority scores`);
  return res.json();
}

export async function getContentGaps(
  websiteId: string,
  params?: { priority?: string; funnel_stage?: string; gap_type?: string }
): Promise<ContentGapsData> {
  const qs = new URLSearchParams();
  if (params?.priority) qs.set('priority', params.priority);
  if (params?.funnel_stage) qs.set('funnel_stage', params.funnel_stage);
  if (params?.gap_type) qs.set('gap_type', params.gap_type);
  const res = await fetch(`${API_BASE}/${websiteId}/content-gaps?${qs}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch content gaps`);
  return res.json();
}

export async function getStrategicContentGaps(websiteId: string): Promise<StrategicContentGapsData | null> {
  const res = await fetch(`${API_BASE}/${websiteId}/strategic-content-gaps`, { headers: authHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to fetch strategic content gaps`);
  return res.json();
}

export async function getCompetitorGaps(websiteId: string): Promise<CompetitorGapData | null> {
  const res = await fetch(`${API_BASE}/${websiteId}/competitor-gaps`, { headers: authHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to fetch competitor gaps`);
  return res.json();
}

export async function getValidatedGaps(websiteId: string): Promise<ValidatedGapsData | null> {
  const res = await fetch(`${API_BASE}/${websiteId}/validated-gaps`, { headers: authHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to fetch validated gaps`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Phase 3 Module 7 — Funnel Risk Report
// ---------------------------------------------------------------------------

export interface FunnelRiskStats {
  total_tofu_pages: number;
  total_mofu_pages: number;
  total_bofu_pages: number;
  high_risk_tofu_pages: number;
  tofu_citation_ready: number;
  tofu_neither_citable_nor_click_worthy: number;
}

export interface TofuActionPlan {
  optimise_for_citation: string[];
  add_unique_data_to_protect_clicks: string[];
  rebuild_as_comparison: string[];
  consolidate_or_remove: string[];
}

export interface FunnelRiskData {
  website_id: string;
  computed: boolean;
  stats: FunnelRiskStats;
  urgent_message: string;
  tofu_action_plan: TofuActionPlan;
  mofu_bofu_protection_score: 'high' | 'medium' | 'low' | null;
  mofu_bofu_reasoning: string;
  computed_at: string | null;
}

export async function getFunnelRisk(websiteId: string): Promise<FunnelRiskData | null> {
  const res = await fetch(`${API_BASE}/${websiteId}/funnel-risk`, { headers: authHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to fetch funnel risk`);
  return res.json();
}


export async function getLinkSuggestions(
  websiteId: string,
  minRelevance = 0.5
): Promise<LinkSuggestionsData> {
  const res = await fetch(`${API_BASE}/${websiteId}/link-suggestions?min_relevance=${minRelevance}&limit=100`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch link suggestions`);
  return res.json();
}

export async function getSeoStrategy(websiteId: string): Promise<SeoStrategyData> {
  const res = await fetch(`${API_BASE}/${websiteId}/seo-strategy`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch SEO strategy`);
  return res.json();
}

export async function getContentRoadmap(websiteId: string): Promise<ContentPlanData | null> {
  const res = await fetch(`${API_BASE}/${websiteId}/content-roadmap`, { headers: authHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Failed to fetch content roadmap');
  return res.json();
}

export async function getContentPlan(websiteId: string): Promise<ContentPlanData> {
  const res = await fetch(`${API_BASE}/${websiteId}/content-plan`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch content plan`);
  return res.json();
}

export async function runPhase3(websiteId: string): Promise<{ status: string; message: string }> {
  const res = await fetch(`${API_BASE}/${websiteId}/run-phase3`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to trigger Phase 3`);
  return res.json();
}

// ---------------------------------------------------------------------------
// AI Readiness interfaces (spec Modules 5, 10, 12, 13)
// ---------------------------------------------------------------------------

export interface CitabilitySummary {
  computed: boolean;
  pages_scored: number;
  avg_score: number;
  band_counts: Record<string, number>;
  pages_above_80: number;
  pages_below_30: number;
}

export interface EEATPlanItem {
  title: string;
  description: string;
  target_signal: string;
  effort: 'low' | 'medium' | 'high';
  impact_points: number;
}

export interface EEATImprovementPlan {
  critical_fixes: EEATPlanItem[];
  quick_wins: EEATPlanItem[];
  long_term: EEATPlanItem[];
  estimated_score_lift: number;
  summary: string;
}

export interface EEATReport {
  score: number;
  band: string;
  breakdown: Record<string, number>;
  signals: Record<string, unknown>;
  improvement_plan: EEATImprovementPlan | null;
  computed_at: string | null;
}

export interface GeneratedSchemaBlock {
  schema_type: string;
  jsonld: Record<string, unknown>;
  html_snippet: string;
  notes: string[];
}

export interface SchemaAuditReport {
  summary: {
    total_pages: number;
    pages_with_valid_schema: number;
    pages_needing_faq_schema: number;
    pages_needing_article_schema: number;
    schema_coverage_percent: number;
  };
  pages_with_schema_errors: Array<{ url: string; errors: unknown[] }>;
  priority_pages_to_fix: Array<{
    url: string;
    page_classification: string | null;
    citability_score: number | null;
    recommended_schema: string[];
    schema_code_available: boolean;
    generated_schema?: GeneratedSchemaBlock[];
  }>;
}

export interface ZeroClickSummary {
  computed: boolean;
  counts: { high: number; medium: number; low: number };
  high_risk_pages: Array<{
    page_id: string;
    url: string;
    title: string | null;
    query_type: string | null;
    reasoning: string | null;
  }>;
}

export interface CitabilityFix {
  area: string;
  title: string;
  instruction: string;
  example: string;
}

export interface CitabilityFixPlan {
  fix_priority: 'critical' | 'high' | 'medium';
  estimated_lift: number;
  fixes: CitabilityFix[];
}

export interface AiReadinessProgress {
  baseline_date: string | null;
  current_date: string | null;
  improvements: Record<string, { before: unknown; after: unknown; change: string }>;
}

export interface CitabilityPage {
  page_id: string;
  url: string;
  title: string | null;
  page_classification: string | null;
  word_count: number | null;
  citability_score: number;
  citability_band: string;
  citability_breakdown: Record<string, number>;
  citability_profile: string | null;
  schema_types_found: string[];
  has_faq_schema: boolean;
  has_article_schema: boolean;
  has_answer_first_format: boolean;
  question_headings_count: number;
  has_author_byline: boolean;
  outbound_authority_links: number;
  // Phase 2
  zero_click_risk: 'high' | 'medium' | 'low' | null;
  zero_click_query_type: string | null;
  zero_click_reasoning: string | null;
  citability_fix_plan: CitabilityFixPlan | null;
}

export interface ExcludedSummary {
  total: number;
  counts: Record<string, number>;
  /** band key → plain-English reason (e.g. "duplicates of another page") */
  labels: Record<string, string>;
}

/** A single worst-page entry shown in the free teaser (no fix plan attached). */
export interface AiReadinessTopIssue {
  url: string;
  title: string | null;
  citability_score: number;
  citability_band: string;
}

export interface AiReadinessData {
  website_id: string;
  computed: boolean;
  // True when this is the free-tier TEASER. The heavy blocks below are returned
  // as empty stubs (so the response shape stays stable) and `top_issues` carries
  // the 5 worst pages; the dashboard renders the teaser view and locks the rest.
  locked?: boolean;
  top_issues?: AiReadinessTopIssue[];
  citability_summary: CitabilitySummary;
  excluded_summary?: ExcludedSummary;
  zero_click_summary?: ZeroClickSummary;
  eeat: EEATReport | null;
  schema_audit: SchemaAuditReport;
  progress: AiReadinessProgress | null;
  /** Per-tier cap on AI page restructures. Absent on the free teaser payload. */
  restructure_quota?: RestructureQuota;
  pages: CitabilityPage[];
}

export interface RestructureQuota {
  /** Max pages this tier may restructure. null = unlimited (Agency). */
  limit: number | null;
  /** How many distinct pages have already been restructured. */
  used: number;
  /** page_ids that already have a restructure record (count toward the cap). */
  page_ids: string[];
}

export async function getAiReadiness(websiteId: string): Promise<AiReadinessData | null> {
  const res = await fetch(`${API_BASE}/${websiteId}/ai-readiness`, { headers: authHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to fetch AI readiness`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Phase 3 — Module 3: Entity Optimization
// ---------------------------------------------------------------------------

export interface MissingEntity {
  entity_name: string;
  entity_type: string;
  why_it_matters: string;
  suggested_page_type: string;
  priority: 'high' | 'medium' | 'low';
}

export interface WeakEntity {
  entity_name: string;
  current_state: string;
  what_to_add: string;
  priority: 'high' | 'medium' | 'low';
}

export interface EntityGapAnalysis {
  missing_entities: MissingEntity[];
  weakly_defined_entities: WeakEntity[];
  summary: string;
}

export interface BrandRecommendation {
  action: string;
  category: 'schema' | 'sameAs' | 'about_page' | 'knowledge_graph' | 'external_mentions' | 'content';
  priority: 'critical' | 'high' | 'medium' | 'low';
  reason: string;
  implementation: string;
  effort: 'low' | 'medium' | 'high';
}

export interface BrandEntityPlan {
  strength: 'weak' | 'medium' | 'strong' | null;
  summary: string;
  recommendations: BrandRecommendation[];
  sameAs_links_to_add: string[];
}

export interface HomepageOrgSchema {
  schema_type: string;
  jsonld: Record<string, unknown>;
  html_snippet: string;
  notes: string[];
}

export interface EntityOptimizationData {
  website_id: string;
  computed: boolean;
  entity_gaps: EntityGapAnalysis;
  brand_plan: BrandEntityPlan;
  homepage_org_schema: HomepageOrgSchema | null;
  computed_at: string | null;
}

export async function getEntityOptimization(websiteId: string): Promise<EntityOptimizationData | null> {
  const res = await fetch(`${API_BASE}/${websiteId}/entity-optimization`, { headers: authHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to fetch entity optimization`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Google Search Console
// ---------------------------------------------------------------------------

const GSC_BASE = '/api/v1/gsc';

export interface GscStatus {
  connected: boolean;
  oauth_done: boolean;       // token saved but property not yet chosen
  property_url: string | null;
  connected_at: string | null;
  last_synced_at: string | null;
}

export interface GscQuickWin {
  page_url: string;
  keyword: string;
  position: number;
  impressions: number;
  clicks: number;
  ctr: number;
  leverage_score: number;
  recommended_action: string;
}

export interface GscBleedingPage {
  page_url: string;
  top_keyword: string;
  position: number;
  impressions: number;
  clicks: number;
  ctr: number;
  recommended_action: string;
}

export interface GscCtrCitabilityRow {
  page_url: string;
  citability_score: number;
  avg_ctr: number;
  total_impressions: number;
  label: 'at_risk' | 'zero_click_confirmed' | 'performing' | 'needs_work';
  note: string;
}

export interface GscInsights {
  connected: boolean;
  quick_wins: GscQuickWin[];
  bleeding_pages: GscBleedingPage[];
  ctr_vs_citability: GscCtrCitabilityRow[];
  roadmap_enrichment: Record<string, {
    position: number;
    impressions: number;
    ctr: number;
    page_url: string;
    urgency_boost: 'quick_win' | 'tracking';
  }>;
  summary: {
    total_keywords: number;
    total_pages_tracked: number;
    quick_win_count: number;
    bleeding_count: number;
  };
}

export async function getGscStatus(): Promise<GscStatus> {
  const res = await fetch(`${GSC_BASE}/status`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to fetch GSC status');
  return res.json();
}

export async function getGscAuthUrl(): Promise<{ auth_url: string }> {
  const res = await fetch(`${GSC_BASE}/auth-url`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to get GSC auth URL');
  return res.json();
}

export async function getGscProperties(): Promise<{ properties: string[]; connected: boolean }> {
  const res = await fetch(`${GSC_BASE}/properties`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to fetch GSC properties');
  return res.json();
}

export async function connectGscProperty(propertyUrl: string): Promise<{ status: string; message: string }> {
  const res = await fetch(`${GSC_BASE}/connect`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ property_url: propertyUrl }),
  });
  if (!res.ok) throw new Error('Failed to connect GSC property');
  return res.json();
}

export async function disconnectGsc(): Promise<{ status: string }> {
  const res = await fetch(`${GSC_BASE}/disconnect`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to disconnect GSC');
  return res.json();
}

export async function triggerGscSync(): Promise<{ status: string; task_id?: string }> {
  const res = await fetch(`${GSC_BASE}/sync`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to trigger GSC sync');
  return res.json();
}

export async function getGscInsights(): Promise<GscInsights> {
  const res = await fetch(`${GSC_BASE}/insights`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to fetch GSC insights');
  return res.json();
}

// ---------------------------------------------------------------------------
// Article Draft Generator
// ---------------------------------------------------------------------------

const DRAFT_BASE = '/api/v1/content-generation';

export interface ArticleDraftMeta {
  title_tag: string;
  meta_description: string;
  slug: string;
  estimated_word_count: number;
  estimated_citability_score: number;
}

export interface ArticleSection {
  heading: string;
  content: string;
}

export interface ArticleFaq {
  question: string;
  answer: string;
}

export interface ArticleContent {
  h1: string;
  introduction: string;
  sections: ArticleSection[];
  faq: ArticleFaq[];
  conclusion: string;
  author_note: string;
}

export type PublishRecommendation = 'publish' | 'review' | 'regenerate';

export interface PublishScore {
  coverage_score: number;
  citability_score: number;
  structural_score: number;
  business_integration_score: number;
  composite: number;
  recommendation: PublishRecommendation;
  blockers: string[];
}

export interface ArticleDraft {
  draft_id: string;
  plan_id: string;
  status: 'not_started' | 'generating' | 'ready' | 'failed';
  model_used?: string;
  generated_at?: string;
  meta?: ArticleDraftMeta;
  article?: ArticleContent;
  schema_jsonld?: Record<string, unknown>;
  publish_score?: PublishScore;
  publish_recommendation?: PublishRecommendation;
  audit_report?: Record<string, unknown>;
  error?: string;
}

export async function generateDraft(planId: string): Promise<ArticleDraft> {
  const res = await fetch(`${DRAFT_BASE}/drafts/${planId}`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to start draft generation');
  return res.json();
}

export async function getDraft(planId: string): Promise<ArticleDraft> {
  const res = await fetch(`${DRAFT_BASE}/drafts/${planId}`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to fetch draft');
  return res.json();
}

// Generate an article from a validated-gap topic (Gap Analysis → top-5 cards).
export async function generateDraftFromTopic(topicId: string): Promise<ArticleDraft & { topic_id?: string }> {
  const res = await fetch(`${DRAFT_BASE}/drafts/from-topic/${topicId}`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to start draft generation from topic');
  return res.json();
}

export async function getDraftByTopic(topicId: string): Promise<ArticleDraft & { topic_id?: string }> {
  const res = await fetch(`${DRAFT_BASE}/drafts/by-topic/${topicId}`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to fetch draft by topic');
  return res.json();
}

// Generate an article from a strategy-driven Content Schedule item.
// Builds a ContentPlan + full Phase-0 brief server-side, then runs the same
// multi-stage pipeline. Returns the plan_id to poll via getDraft().
export async function generateDraftFromCalendar(
  itemId: string,
): Promise<ArticleDraft & { item_id?: string; plan_id: string }> {
  const res = await fetch(`${DRAFT_BASE}/drafts/from-calendar/${itemId}`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to start draft generation from calendar item');
  return res.json();
}

// ---------------------------------------------------------------------------
// Page Restructure — Feature 3
// ---------------------------------------------------------------------------

const RESTRUCTURE_BASE = '/api/v1/page-restructure';

export interface RestructureSection {
  type: 'introduction' | 'heading_section' | 'faq' | 'conclusion' | 'schema_note';
  heading: string | null;
  content: string | null;
  items: { question: string; answer: string }[] | null;
  change_type: 'preserved' | 'modified' | 'new' | 'reordered';
  change_note: string | null;
}

export interface PageAnalysis {
  page_type: string;
  primary_intent: string;
  primary_topic: string | null;
  target_query: string | null;
  content_quality: 'poor' | 'fair' | 'good' | 'excellent';
  existing_structure_quality: 'poor' | 'fair' | 'good' | 'excellent';
}

export interface RecommendedChange {
  fix: string;
  status: 'apply' | 'optional';
  reason: string;
  points_at_stake?: number;   // rubric points this fix can win on this page
  escalated?: boolean;        // forced apply: deterministic audit overruled a skip
}

export interface SkippedChange {
  fix: string;
  reason: string;
  points_at_stake?: number;   // rubric points forfeited by this skip
}

export interface EstimatedImpact {
  ai_extractability: 'improved' | 'unchanged';
  seo_risk: 'none' | 'low' | 'medium' | 'high';
  citation_potential: 'higher' | 'unchanged';
  effort: 'low' | 'medium' | 'high';
  score_before?: number;      // deterministic citability before restructure
  score_after?: number;       // same audit re-run on the restructured page
  points_forfeited?: number;
  summary: string | null;
}

export interface FixDecision {
  fix: string;
  status: 'apply' | 'optional' | 'skip';
  reason: string;
  target_section_idx: number | null;
  mandate: string | null;
}

export interface RestructureValidation {
  fix_verified: string[];
  fix_failed: string[];
  before_audit: Record<string, unknown>;
  after_audit: Record<string, unknown>;
}

export interface PageRestructure {
  page_id: string;
  status: 'generating' | 'ready' | 'failed';
  error: string | null;
  page_title: string | null;
  page_url: string | null;
  original_text: string;
  current_citability_score: number;
  page_analysis: PageAnalysis | Record<string, never>;
  recommended_changes: RecommendedChange[];
  changes_to_skip: SkippedChange[];
  estimated_impact: EstimatedImpact | Record<string, never>;
  fix_decisions: FixDecision[];
  competitor_gaps: string[];
  competitor_context: Record<string, unknown> | null;
  validation: RestructureValidation | Record<string, never>;
  estimated_citability_score?: number | null;
  meta_description?: string | null;
  restructured_sections: RestructureSection[];
  schema_jsonld: Record<string, unknown> | null;
  estimated_word_count: number | null;
  fixes_applied: string[];
  model_used: string | null;
  generated_at: string | null;
}

export async function triggerRestructure(pageId: string): Promise<{ status: string }> {
  const res = await fetch(`${RESTRUCTURE_BASE}/${pageId}`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to start restructure');
  return res.json();
}

export async function getRestructure(pageId: string): Promise<PageRestructure> {
  const res = await fetch(`${RESTRUCTURE_BASE}/${pageId}`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to fetch restructure');
  return res.json();
}

// ---------------------------------------------------------------------------
// Content Calendar (4-week monthly calendar)
// ---------------------------------------------------------------------------

export interface CalendarItem {
  id: string;
  week_number: number;
  week_start_date: string | null;
  month_year: string | null;
  source: 'strategy' | 'gap';
  source_priority: number;
  title: string;
  content_type: string | null;
  content_format: string | null;
  funnel_stage: string;
  target_segment: string | null;
  target_keyword: string | null;
  search_volume: number | null;
  keyword_difficulty: number | null;
  long_tail_variants: string[];
  zero_click_risk: 'high' | 'medium' | 'low' | null;
  schema_to_implement: string[];
  citation_vs_clicks: string | null;
  content_mix_type: 'trending' | 'long_tail' | 'aeo_driven' | 'authority' | null;
  recommended_angle: string | null;
  featured_snippet_viable: boolean | null;
  featured_snippet_type: string | null;
  featured_snippet_approach: string | null;
  urgency: 'publish_now' | 'this_month' | 'evergreen' | null;
  reason: string | null;
  news_hook: string | null;
  event_hook: string | null;
  estimated_impact: string | null;
  article_draft_id: string | null;
  status: 'planned' | 'generating' | 'draft_ready' | 'published';
}

export interface CalendarWeek {
  week_number: number;
  items: CalendarItem[];
}

export interface ContentCalendarData {
  website_id: string;
  month: string;
  total_items: number;
  strategy_items: number;
  gap_items: number;
  weeks: CalendarWeek[];
}

export async function getContentCalendar(websiteId: string): Promise<ContentCalendarData> {
  const res = await fetch(`${API_BASE}/${websiteId}/content-calendar`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to fetch content calendar');
  return res.json();
}

export async function rebuildCalendar(websiteId: string): Promise<{ status: string; total_items: number }> {
  const res = await fetch(`${API_BASE}/${websiteId}/content-calendar/rebuild`, {
    method: 'POST', headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to rebuild calendar');
  return res.json();
}

export async function updateCalendarItemStatus(
  websiteId: string,
  itemId: string,
  status: string,
): Promise<{ id: string; status: string }> {
  const res = await fetch(`${API_BASE}/${websiteId}/content-calendar/${itemId}/status`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error('Failed to update calendar item status');
  return res.json();
}

// ---------------------------------------------------------------------------
// AI Visibility tracker — measured AI-engine citations
// ---------------------------------------------------------------------------

export interface AiVisibilityEngineInfo {
  engine: string;
  label: string;
  available: boolean;
}

export interface AiVisibilityLeaderboardEntry {
  domain: string;
  /** Attribution display name; for app-store citations this is the listed app
   *  ("cricheroes · Google Play"), not the store domain. */
  label?: string;
  citations: number;
  queries: number;
  is_competitor: boolean;
  is_platform: boolean;
  /** How many engine answers NAMED this source in their text. */
  mentioned_in_answers?: number;
  sample_url: string;
}

export interface AiVisibilityEngineBreakdown {
  label: string;
  answers: number;
  cited: number;
  brand_mentions: number;
  failed: number;
}

export interface AiVisibilityRecommendation {
  title: string;
  why: string;
  how: string;
  priority: 'high' | 'medium' | 'low';
  effort: 'low' | 'medium' | 'high';
}

export interface AiVisibilityRun {
  run_id: string;
  status: string;
  engines: string[];
  queries_total: number;
  queries_cited: number;
  share_of_voice: number | null;
  brand_recognized: boolean | null;
  competitor_leaderboard: AiVisibilityLeaderboardEntry[];
  engine_breakdown: Record<string, AiVisibilityEngineBreakdown>;
  category_breakdown: Record<string, { queries: number; cited: number }>;
  recommendations: AiVisibilityRecommendation[];
  error: string | null;
  started_at: string | null;
  completed_at: string | null;
}

export interface AiVisibilityCitation {
  domain: string;
  url: string;
}

export interface AiVisibilityEngineResult {
  engine: string;
  engine_label: string;
  cited: boolean;
  cite_position: number | null;
  brand_mentioned: boolean;
  answer_text: string | null;
  citations: AiVisibilityCitation[];
  error: string | null;
}

export interface AiVisibilityQueryRow {
  query_id: string;
  query: string;
  category: 'brand' | 'category' | 'informational' | 'comparison';
  source: string;
  cited_by_any: boolean;
  results: AiVisibilityEngineResult[];
}

export interface AiVisibilityTrendPoint {
  run_id: string;
  completed_at: string | null;
  share_of_voice: number | null;
  queries_cited: number;
  queries_total: number;
}

export interface AiVisibilityData {
  website_id: string;
  computed: boolean;
  running: boolean;
  /** True when the caller's tier can't see the fix recommendations (free). */
  recommendations_locked?: boolean;
  engines_available: AiVisibilityEngineInfo[];
  latest_run: AiVisibilityRun | null;
  queries: AiVisibilityQueryRow[];
  trend: AiVisibilityTrendPoint[];
}

export async function getAiVisibility(websiteId: string): Promise<AiVisibilityData | null> {
  const res = await fetch(`${API_BASE}/${websiteId}/ai-visibility`, { headers: authHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Failed to fetch AI visibility');
  return res.json();
}

export async function runAiVisibility(
  websiteId: string,
  rebuildPanel = false,
): Promise<{ status: string }> {
  const res = await fetch(`${API_BASE}/${websiteId}/ai-visibility/run`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ rebuild_panel: rebuildPanel }),
  });
  if (!res.ok) {
    // Surface the server's reason (e.g. the cost-control cooldown message).
    const detail = await res.json().then(d => d?.detail).catch(() => null);
    throw new Error(typeof detail === 'string' ? detail : 'Failed to start AI visibility run');
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// Agency — portfolio, usage, clients
// ---------------------------------------------------------------------------
// Every one of these is ORGANIZATION-scoped server-side. None of them takes an
// org id: the server decides what you can see from your session, so there is
// no id in the URL for anyone to change. See AGENCY_MODE_BUILD_PLAN.md §5.

const AGENCY_BASE = '/api/v1/agency';

export interface PortfolioSite {
  website_id: string;
  domain: string;
  client_id: string | null;
  client_name: string | null;
  is_pitch: boolean;
  /** Site-average AI citability, 0–100. null until the first analysis lands. */
  aeo_score: number | null;
  /** Change vs the previous analysis run. null when there is only one. */
  score_delta: number | null;
  eeat_score: number | null;
  pages_scored: number | null;
  last_analysed_at: string | null;
  crawl_status: string | null;
  last_crawled_at: string | null;
  /** Live progress, so a newly added client reads as "working" not "broken". */
  analysis: {
    state: 'not_started' | 'queued' | 'crawling' | 'analysing' | 'ready' | 'failed';
    stages_done: number;
    stages_total: number;
    current_stage: string | null;
  };
  open_gaps: number;
  ai_visibility: {
    cited: number | null;
    total: number | null;
    share_of_voice: number | null;
  };
}

export type AlertKind =
  | 'score_drop' | 'crawl_failed' | 'stale' | 'no_citations' | 'never_analysed';

export interface PortfolioAlert {
  website_id: string;
  domain: string;
  kind: AlertKind;
  severity: 'high' | 'medium' | 'low';
  message: string;
  value: number | null;
}

export interface PortfolioTotals {
  total_sites: number;
  /** Sites currently crawling or analysing. */
  in_progress: number;
  pitch_sites: number;
  analysed_sites: number;
  avg_aeo_score: number | null;
  improving: number;
  declining: number;
  needs_attention: number;
  open_gaps: number;
}

export interface PortfolioResponse {
  totals: PortfolioTotals;
  sites: PortfolioSite[];
  alerts: PortfolioAlert[];
  limits: { websites: number; seats: number | null };
}

export async function getPortfolio(clientId?: string): Promise<PortfolioResponse> {
  const qs = clientId ? `?client_id=${encodeURIComponent(clientId)}` : '';
  const res = await fetch(`${AGENCY_BASE}/portfolio${qs}`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to load portfolio');
  return res.json();
}

export interface QuotaMeter {
  used: number;
  limit: number | null;      // null = unlimited
  remaining: number | null;
}

export interface UsageResponse {
  period_start: string;
  tier: string;
  metrics: Record<string, QuotaMeter>;
}

export async function getAgencyUsage(): Promise<UsageResponse> {
  const res = await fetch(`${AGENCY_BASE}/usage`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to load usage');
  return res.json();
}

export interface AgencyClient {
  id: string;
  name: string;
  contact_email: string | null;
  notes: string | null;
  archived: boolean;
  site_count: number;
  created_at: string | null;
}

export async function getAgencyClients(
  includeArchived = false,
): Promise<{ clients: AgencyClient[] }> {
  const qs = includeArchived ? '?include_archived=true' : '';
  const res = await fetch(`${AGENCY_BASE}/clients${qs}`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to load clients');
  return res.json();
}

// ---------------------------------------------------------------------------
// Agency — team, roles and invitations
// ---------------------------------------------------------------------------

export interface TeamMember {
  user_id: string;
  email: string;
  name: string | null;
  role: OrgRole;
  status: string;
  client_id: string | null;
  /** Staff occupy a paid seat; client viewers are free. */
  consumes_seat: boolean;
  joined_at: string | null;
}

export interface TeamInvitation {
  id: string;
  email: string;
  role: OrgRole;
  client_id: string | null;
  consumes_seat: boolean;
  expires_at: string;
  created_at: string | null;
}

export interface TeamResponse {
  members: TeamMember[];
  invitations: TeamInvitation[];
  /** `limit`/`remaining` are null when the plan has unlimited seats. */
  seats: { used: number; limit: number | null; remaining: number | null };
  your_role: OrgRole | null;
  assignable_roles: OrgRole[];
}

export async function getTeam(): Promise<TeamResponse> {
  const res = await fetch(`${AGENCY_BASE}/team`, { headers: authHeaders() });
  if (!res.ok) throw await agencyError(res, 'Failed to load the team');
  return res.json();
}

export interface InviteResult {
  id: string;
  email: string;
  role: OrgRole;
  expires_at: string;
  /** False when the invite was created but the email could not be delivered. */
  email_sent: boolean;
  /** Always returned so the UI can offer "copy link" if the email failed. */
  accept_url: string;
}

export async function inviteMember(
  email: string, role: OrgRole, clientId?: string,
): Promise<InviteResult> {
  const res = await fetch(`${AGENCY_BASE}/team/invites`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ email, role, client_id: clientId ?? null }),
  });
  if (!res.ok) throw await agencyError(res, 'Could not send the invitation');
  return res.json();
}

export async function cancelInvitation(invitationId: string): Promise<void> {
  const res = await fetch(`${AGENCY_BASE}/team/invites/${invitationId}`, {
    method: 'DELETE', headers: authHeaders(),
  });
  if (!res.ok) throw await agencyError(res, 'Could not cancel the invitation');
}

export async function changeMemberRole(userId: string, role: OrgRole): Promise<void> {
  const res = await fetch(`${AGENCY_BASE}/team/members/${userId}`, {
    method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ role }),
  });
  if (!res.ok) throw await agencyError(res, 'Could not change that role');
}

export async function removeMember(userId: string): Promise<void> {
  const res = await fetch(`${AGENCY_BASE}/team/members/${userId}`, {
    method: 'DELETE', headers: authHeaders(),
  });
  if (!res.ok) throw await agencyError(res, 'Could not remove that member');
}

/**
 * Surface the server's own message. These endpoints return a structured
 * `detail` ({error, message, ...}) whose message is already written for the
 * user — replacing it with a generic string would throw away the useful part
 * ("Your plan includes 3 team seats…").
 */
async function agencyError(res: Response, fallback: string): Promise<Error> {
  const detail = await res.json().then(d => d?.detail).catch(() => null);
  if (detail && typeof detail === 'object' && detail.message) {
    const err = new Error(detail.message) as Error & { code?: string };
    err.code = detail.error;
    return err;
  }
  return new Error(typeof detail === 'string' ? detail : fallback);
}

// ---------------------------------------------------------------------------
// Invitation acceptance (public — the recipient may have no account yet)
// ---------------------------------------------------------------------------

export interface InvitePreview {
  email: string;
  role: OrgRole;
  organization: string;
  expires_at: string;
  /** True when they must choose a password; false if the account exists. */
  needs_account: boolean;
  /** The agency's white-label — the join page is branded as theirs. */
  branding?: OrgBranding;
}

export async function peekInvite(token: string): Promise<InvitePreview> {
  const res = await fetch(`${AUTH_BASE}/invite?token=${encodeURIComponent(token)}`);
  if (!res.ok) throw await agencyError(res, 'This invitation link is not valid');
  return res.json();
}

export async function acceptInvite(
  token: string, password?: string,
): Promise<{ token: string; user: AuthUser; org: { id: string; name: string; role: OrgRole } }> {
  const res = await fetch(`${AUTH_BASE}/invite/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, password: password ?? null }),
  });
  if (!res.ok) throw await agencyError(res, 'Could not accept the invitation');
  return res.json();
}

/** An organization this user belongs to (own account, plus any agency). */
export interface OrgSummary {
  id: string;
  name: string;
  slug: string;
  kind: 'personal' | 'agency';
  role: OrgRole;
}

/**
 * Move the session into another organization the user belongs to.
 * Returns a NEW token carrying that org — the caller must adopt it (see
 * AuthContext.applySession) or the next request reverts to the previous org.
 */
export async function switchOrg(orgId: string): Promise<{
  token: string; user: AuthUser; org: Org; websites: OrgWebsite[]; orgs: OrgSummary[];
}> {
  const res = await fetch(`${AUTH_BASE}/switch-org`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ org_id: orgId }),
  });
  if (!res.ok) throw new Error('Could not switch organization');
  return res.json();
}

export interface ClientsResponse {
  clients: AgencyClient[];
  /** Live site usage — archived clients' sites do not count. */
  site_usage: { used: number; limit: number };
}

export async function listClients(includeArchived = false): Promise<ClientsResponse> {
  const qs = includeArchived ? '?include_archived=true' : '';
  const res = await fetch(`${AGENCY_BASE}/clients${qs}`, { headers: authHeaders() });
  if (!res.ok) throw await agencyError(res, 'Failed to load clients');
  return res.json();
}

export async function createClient(
  name: string, contactEmail?: string, notes?: string,
): Promise<{ id: string; name: string }> {
  const res = await fetch(`${AGENCY_BASE}/clients`, {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({ name, contact_email: contactEmail ?? null, notes: notes ?? null }),
  });
  if (!res.ok) throw await agencyError(res, 'Could not create the client');
  return res.json();
}

export async function renameClient(clientId: string, name: string): Promise<void> {
  const res = await fetch(`${AGENCY_BASE}/clients/${clientId}`, {
    method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ name }),
  });
  if (!res.ok) throw await agencyError(res, 'Could not rename the client');
}

/** Archive keeps the history and frees the paid site slot; restore reverses it. */
export async function setClientArchived(
  clientId: string, archived: boolean,
): Promise<void> {
  const action = archived ? 'archive' : 'restore';
  const res = await fetch(`${AGENCY_BASE}/clients/${clientId}/${action}`, {
    method: 'POST', headers: authHeaders(),
  });
  if (!res.ok) throw await agencyError(res, `Could not ${action} the client`);
}

/** Move a site into a client folder, or out of one with null. */
export async function assignWebsiteToClient(
  websiteId: string, clientId: string | null,
): Promise<void> {
  const res = await fetch(`${AGENCY_BASE}/websites/${websiteId}/client`, {
    method: 'PATCH', headers: authHeaders(),
    body: JSON.stringify({ client_id: clientId }),
  });
  if (!res.ok) throw await agencyError(res, 'Could not move that site');
}

export interface AddSiteResult {
  website_id: string;
  domain: string;
  client_id: string | null;
  crawl_job_id: string | null;
  already_tracked: boolean;
  message: string;
}

/**
 * Add a client's website and start its first crawl — the agency's onboarding
 * action. Distinct from `submitWebsite`, which is the personal signup form and
 * asks for "your website".
 */
export async function addClientSite(
  url: string, clientId?: string | null,
): Promise<AddSiteResult> {
  const res = await fetch(`${AGENCY_BASE}/websites`, {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({ url, client_id: clientId ?? null }),
  });
  if (!res.ok) throw await agencyError(res, 'Could not add that site');
  return res.json();
}


// ─── White-labelling (Phase 6) ────────────────────────────────────────────────

/** The five accent variables, per theme, as computed by the backend. */
export type AccentVars = Record<
  '--shell-green' | '--shell-green-soft' | '--shell-green-softer' | '--shell-green-faded' | '--on-green',
  string
>;

export interface BrandingSettings extends OrgBranding {
  palette: { dark: AccentVars; light: AccentVars } | null;
  /** Whether this member's role may edit (owner/admin). UI only. */
  can_edit: boolean;
}

export async function getBranding(): Promise<BrandingSettings> {
  const res = await fetch(`${AGENCY_BASE}/branding`, { headers: authHeaders() });
  if (!res.ok) throw await agencyError(res, 'Could not load branding');
  return res.json();
}

/** Only the fields passed are changed; pass `null` to clear one. */
export async function updateBranding(patch: {
  enabled?: boolean; name?: string | null; accent_hex?: string | null;
}): Promise<BrandingSettings> {
  const res = await fetch(`${AGENCY_BASE}/branding`, {
    method: 'PATCH', headers: authHeaders(), body: JSON.stringify(patch),
  });
  if (!res.ok) throw await agencyError(res, 'Could not save branding');
  return res.json();
}

/** Upload a logo (PNG / WebP / JPEG, ≤ 512 KB). The server re-encodes it. */
export async function uploadBrandLogo(file: File): Promise<BrandingSettings> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read that file'));
    reader.readAsDataURL(file);
  });
  const res = await fetch(`${AGENCY_BASE}/branding/logo`, {
    method: 'PUT', headers: authHeaders(), body: JSON.stringify({ data_base64: dataUrl }),
  });
  if (!res.ok) throw await agencyError(res, 'Could not upload the logo');
  return res.json();
}

export async function deleteBrandLogo(): Promise<BrandingSettings> {
  const res = await fetch(`${AGENCY_BASE}/branding/logo`, {
    method: 'DELETE', headers: authHeaders(),
  });
  if (!res.ok) throw await agencyError(res, 'Could not remove the logo');
  return res.json();
}


// ─── Agency billing: plan, usage, add-ons and top-ups (Phase 7) ──────────────

export interface QuotaMeter {
  used: number;
  /** null = unlimited on this plan. */
  limit: number | null;
  remaining: number | null;
  /** Bought top-up credits, spent only after the monthly allowance runs out. */
  credits: number;
}

export interface AgencyAddon {
  id: string;
  kind: 'extra_sites' | 'extra_seats';
  label: string;
  quantity: number;
  status: string;
  live: boolean;
  cancel_requested: boolean;
  current_period_end: string | null;
  monthly_ex_gst: number;
  created_at: string | null;
}

export interface AddonCatalogue {
  recurring: {
    kind: 'extra_sites' | 'extra_seats';
    label: string; unit: string;
    price_ex_gst: number; price_gross: number; max_quantity: number;
  }[];
  packs: {
    metric: string; label: string; units_per_pack: number;
    price_ex_gst: number; price_gross: number; max_packs: number;
  }[];
  gst_rate: number;
}

export interface AgencyBilling {
  plan: {
    tier: string;
    status: string | null;
    billing_period: string | null;
    current_period_end: string | null;
    subscription_id: string | null;
  };
  limits: { websites: number | null; seats: number | null };
  usage: Record<string, QuotaMeter>;
  addons: AgencyAddon[];
  credits: Record<string, number>;
  purchases: {
    id: string; metric: string; label: string; units: number;
    amount_inr: number; payment_id: string | null; purchased_at: string | null;
  }[];
  catalogue: AddonCatalogue;
  /** UI only — the endpoints enforce the same rule server-side. */
  can_buy: boolean;
  razorpay_key_id: string;
}

const AGENCY_BILLING = `${AGENCY_BASE}/billing`;

export async function getAgencyBilling(): Promise<AgencyBilling> {
  const res = await fetch(AGENCY_BILLING, { headers: authHeaders() });
  if (!res.ok) throw await agencyError(res, 'Could not load billing');
  return res.json();
}

export async function buyAddon(
  kind: 'extra_sites' | 'extra_seats', quantity: number,
): Promise<{ addon_id: string; subscription_id: string; razorpay_key_id: string; monthly_gross: number }> {
  const res = await fetch(`${AGENCY_BILLING}/addons`, {
    method: 'POST', headers: authHeaders(), body: JSON.stringify({ kind, quantity }),
  });
  if (!res.ok) throw await agencyError(res, 'Could not start checkout');
  return res.json();
}

export async function verifyAddon(payload: {
  razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string;
}): Promise<{ status: string; limits: { websites: number | null; seats: number | null } }> {
  const res = await fetch(`${AGENCY_BILLING}/addons/verify`, {
    method: 'POST', headers: authHeaders(), body: JSON.stringify(payload),
  });
  if (!res.ok) throw await agencyError(res, 'Payment could not be verified');
  return res.json();
}

/** Stops the add-on renewing; the capacity stays until the cycle ends. */
export async function cancelAddon(addonId: string): Promise<void> {
  const res = await fetch(`${AGENCY_BILLING}/addons/${addonId}`, {
    method: 'DELETE', headers: authHeaders(),
  });
  if (!res.ok) throw await agencyError(res, 'Could not cancel that add-on');
}

export async function buyCredits(
  metric: string, packs: number,
): Promise<{ purchase_id: string; order_id: string; amount: number; units: number; razorpay_key_id: string }> {
  const res = await fetch(`${AGENCY_BILLING}/credits`, {
    method: 'POST', headers: authHeaders(), body: JSON.stringify({ metric, packs }),
  });
  if (!res.ok) throw await agencyError(res, 'Could not start checkout');
  return res.json();
}

export async function verifyCredits(payload: {
  razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string;
}): Promise<{ status: string; granted: boolean; units: number; balance: number }> {
  const res = await fetch(`${AGENCY_BILLING}/credits/verify`, {
    method: 'POST', headers: authHeaders(), body: JSON.stringify(payload),
  });
  if (!res.ok) throw await agencyError(res, 'Payment could not be verified');
  return res.json();
}

interface OpenOrderCheckoutArgs {
  keyId: string;
  orderId: string;
  amount: number;          // paise, for display only — Razorpay uses the order
  description: string;
  name?: string;
  email?: string;
  onSuccess: (r: {
    razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string;
  }) => void;
  onDismiss?: () => void;
}

/**
 * Checkout for a ONE-OFF payment (credit top-ups).
 *
 * Separate from `openRazorpayCheckout`, which passes `subscription_id`: an
 * order and a subscription are different Razorpay objects and their success
 * callbacks carry different fields, so one function cannot serve both without
 * quietly dropping the id the verify endpoint needs.
 */
export async function openRazorpayOrderCheckout(args: OpenOrderCheckoutArgs): Promise<void> {
  await loadRazorpayCheckout();
  if (!window.Razorpay) throw new Error('Razorpay unavailable');
  const rzp = new window.Razorpay({
    key: args.keyId,
    order_id: args.orderId,
    amount: args.amount,
    currency: 'INR',
    name: 'OPSYRA',
    description: args.description,
    prefill: { name: args.name, email: args.email },
    theme: { color: '#00d97e' },
    handler: (resp: {
      razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string;
    }) => args.onSuccess(resp),
    modal: { ondismiss: () => args.onDismiss?.() },
  });
  rzp.open();
}
