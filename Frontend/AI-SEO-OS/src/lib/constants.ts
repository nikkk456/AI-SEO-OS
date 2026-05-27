export const ENTITY_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  product:    { bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
  service:    { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
  technology: { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
  brand:      { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c' },
  pain_point: { bg: '#fef2f2', border: '#fecaca', text: '#b91c1c' },
  industry:   { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1' },
  feature:    { bg: '#fefce8', border: '#fef08a', text: '#854d0e' },
  competitor: { bg: '#fff1f2', border: '#fecdd3', text: '#be123c' },
  audience:   { bg: '#f0fdfa', border: '#99f6e4', text: '#0f766e' },
};

export const PRIORITY_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  critical: { bg: '#fef2f2', border: '#fecaca', text: '#b91c1c' },
  high:     { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c' },
  medium:   { bg: '#fefce8', border: '#fef08a', text: '#854d0e' },
  low:      { bg: '#f8fafc', border: '#e2e8f0', text: '#64748b' },
};

export const FUNNEL_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  TOFU: { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1' },
  MOFU: { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
  BOFU: { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
};

export const GAP_TYPE_COLORS: Record<string, string> = {
  subtopic:     '#2563eb',
  funnel:       '#7c3aed',
  faq:          '#0891b2',
  entity:       '#b45309',
  thin_cluster: '#64748b',
};

export const REC_TYPE_COLORS: Record<string, string> = {
  content_gap:   '#2563eb',
  internal_link: '#0891b2',
  authority:     '#7c3aed',
  refresh:       '#b45309',
  funnel:        '#15803d',
  news_driven:   '#0ea5e9',
  event_driven:  '#8b5cf6',
};

export const BRAND_GREEN = '#00d97e';
