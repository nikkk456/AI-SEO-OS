const API_BASE = '/api/v1/websites';
const AUTH_BASE = '/api/v1/auth';

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------

export function getToken(): string | null {
  return localStorage.getItem('aiseo_token');
}

function authHeaders(): Record<string, string> {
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
}

export interface RegisterRequest {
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
  website_id: string | null;
  crawl_job_id?: string;
  already_crawled?: boolean;
  message?: string;
}

export interface MeResponse {
  user: AuthUser;
  website_id: string | null;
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

export interface BusinessUnderstanding {
  business_model: string | null;
  target_audience: string | null;
  pain_points: string[];
  monetization_model: string | null;
  brand_tone: string | null;
  conversion_goals: string[];
  core_offers: string[];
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
  chunks: {
    total: number;
    with_embeddings: number;
    total_tokens: number;
  };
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

export interface PipelineStatus {
  website_id: string;
  crawl_job_id: string | null;
  crawl_job_status: string | null;
  steps: {
    crawl: boolean;
    classify: boolean;
    extract: boolean;
    analyze: boolean;
    intent: boolean;
  };
  counts: {
    total_pages: number;
    classified: number;
    extracted: number;
  };
}

export interface ResumeResponse {
  resumed_from: string;
  steps_run: string[];
  analysis_queued: boolean;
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
  computed_at: string | null;
}

export interface AuthorityData {
  website_id: string;
  topics_scored: number;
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
  content_gaps: ContentGapItem[];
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
  strategic_summary: string | null;
  focus_areas: string[];
  business_deep_dive: BusinessDeepDive | null;
  audience_personas: PersonaSegment[];
  industry_analysis: IndustryAnalysis | null;
  news_insights: NewsInsight[];
  calendar_opportunities: CalendarOpportunity[];
  funnel_distribution: FunnelDistribution | null;
  recommendations: SeoRecommendation[];
}

export interface ContentPlanItem {
  id: string;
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
}

export interface ContentPlanData {
  website_id: string;
  total_items: number;
  weeks: Array<{ week_number: number; items: ContentPlanItem[] }>;
}

// ---------------------------------------------------------------------------
// Phase 1 & 2 API functions
// ---------------------------------------------------------------------------

export async function submitWebsite(url: string): Promise<SubmitResponse> {
  const res = await fetch(`${API_BASE}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) throw new Error(`Submit failed: ${res.statusText}`);
  return res.json();
}

export async function getCrawlJobs(websiteId: string): Promise<CrawlJobInfo[]> {
  const res = await fetch(`${API_BASE}/${websiteId}/crawl-jobs`);
  if (!res.ok) throw new Error(`Failed to fetch crawl jobs`);
  return res.json();
}

export async function classifyPages(websiteId: string): Promise<ClassifyResponse> {
  const res = await fetch(`${API_BASE}/${websiteId}/classify`, { method: 'POST' });
  if (!res.ok) throw new Error(`Classification failed`);
  return res.json();
}

export async function extractContent(websiteId: string): Promise<ExtractResponse> {
  const res = await fetch(`${API_BASE}/${websiteId}/extract`, { method: 'POST' });
  if (!res.ok) throw new Error(`Extraction failed`);
  return res.json();
}

export async function getWebsiteSummary(websiteId: string): Promise<WebsiteSummary> {
  const res = await fetch(`${API_BASE}/${websiteId}/summary`);
  if (!res.ok) throw new Error(`Failed to fetch summary`);
  return res.json();
}

export async function getIntelligence(websiteId: string): Promise<IntelligenceData> {
  const res = await fetch(`${API_BASE}/${websiteId}/intelligence`);
  if (!res.ok) throw new Error(`Failed to fetch intelligence`);
  return res.json();
}

export async function getTopics(websiteId: string): Promise<TopicsData> {
  const res = await fetch(`${API_BASE}/${websiteId}/topics`);
  if (!res.ok) throw new Error(`Failed to fetch topics`);
  return res.json();
}

export async function getPipelineStatus(websiteId: string): Promise<PipelineStatus> {
  const res = await fetch(`${API_BASE}/${websiteId}/pipeline-status`);
  if (!res.ok) throw new Error(`Failed to fetch pipeline status`);
  return res.json();
}

export async function resumePipeline(websiteId: string): Promise<ResumeResponse> {
  const res = await fetch(`${API_BASE}/${websiteId}/resume`, { method: 'POST' });
  if (!res.ok) throw new Error(`Resume failed`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Phase 3 API functions
// ---------------------------------------------------------------------------

export async function getAuthorityScores(websiteId: string): Promise<AuthorityData> {
  const res = await fetch(`${API_BASE}/${websiteId}/authority`);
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
  const res = await fetch(`${API_BASE}/${websiteId}/content-gaps?${qs}`);
  if (!res.ok) throw new Error(`Failed to fetch content gaps`);
  return res.json();
}

export async function getLinkSuggestions(
  websiteId: string,
  minRelevance = 0.5
): Promise<LinkSuggestionsData> {
  const res = await fetch(`${API_BASE}/${websiteId}/link-suggestions?min_relevance=${minRelevance}&limit=100`);
  if (!res.ok) throw new Error(`Failed to fetch link suggestions`);
  return res.json();
}

export async function getSeoStrategy(websiteId: string): Promise<SeoStrategyData> {
  const res = await fetch(`${API_BASE}/${websiteId}/seo-strategy`);
  if (!res.ok) throw new Error(`Failed to fetch SEO strategy`);
  return res.json();
}

export async function getContentPlan(websiteId: string): Promise<ContentPlanData> {
  const res = await fetch(`${API_BASE}/${websiteId}/content-plan`);
  if (!res.ok) throw new Error(`Failed to fetch content plan`);
  return res.json();
}

export async function runPhase3(websiteId: string): Promise<{ status: string; message: string }> {
  const res = await fetch(`${API_BASE}/${websiteId}/run-phase3`, { method: 'POST' });
  if (!res.ok) throw new Error(`Failed to trigger Phase 3`);
  return res.json();
}

// ---------------------------------------------------------------------------
// SEO Audit interfaces
// ---------------------------------------------------------------------------

export interface AuditCheck {
  check_id: string;
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  current_value: string | null;
  details: string;
  current_html?: string;
  fix_html?: string | null;
  fix_explanation?: string | null;
  fix_impact?: string | null;
}

export interface AuditFix {
  check_id: string;
  title: string;
  severity: string;
  current_html: string;
  fix_html: string | null;
  explanation: string | null;
  impact: string | null;
}

export interface PageAuditSummary {
  id: string;
  page_id: string;
  url: string;
  title: string | null;
  page_classification: string | null;
  seo_score: number;
  performance_score: number | null;
  accessibility_score: number | null;
  best_practices_score: number | null;
  psi_audited: boolean;
  ai_fixes_status: string;
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  failed_checks: AuditCheck[];
  ai_fixes: AuditFix[];
  audited_at: string | null;
}

export interface TopIssue {
  check_id: string;
  title: string;
  severity: string;
  affected_pages: number;
}

export interface SeoAuditData {
  website_id: string;
  pages_audited: number;
  pages_with_issues: number;
  avg_seo_score: number;
  critical_issues_count: number;
  high_issues_count: number;
  top_issues: TopIssue[];
  ai_site_summary: string | null;
  computed_at: string | null;
  pages: PageAuditSummary[];
}

// ---------------------------------------------------------------------------
// SEO Audit API functions
// ---------------------------------------------------------------------------

export async function runSeoAudit(websiteId: string): Promise<{ status: string; message: string }> {
  const res = await fetch(`${API_BASE}/${websiteId}/run-audit`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to trigger SEO audit`);
  return res.json();
}

export async function getSeoAudit(websiteId: string): Promise<SeoAuditData | null> {
  const res = await fetch(`${API_BASE}/${websiteId}/audit`, { headers: authHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to fetch SEO audit`);
  return res.json();
}
