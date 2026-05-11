const API_BASE = '/api/v1/websites';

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
  chunks: {
    total: number;
    with_embeddings: number;
    total_tokens: number;
  };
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

export interface SearchResult {
  content: string;
  heading: string | null;
  url: string;
  title: string | null;
  classification: string | null;
  intent: string | null;
  funnel_stage: string | null;
  similarity: number;
}

export interface SearchResponse {
  query: string;
  results: SearchResult[];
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
    chunks: number;
  };
}

export interface ResumeResponse {
  resumed_from: string;
  steps_run: string[];
  analysis_queued: boolean;
  message: string;
}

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

export async function searchContent(websiteId: string, query: string, limit = 5): Promise<SearchResponse> {
  const res = await fetch(`${API_BASE}/${websiteId}/search?q=${encodeURIComponent(query)}&limit=${limit}`);
  if (!res.ok) throw new Error(`Search failed`);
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

