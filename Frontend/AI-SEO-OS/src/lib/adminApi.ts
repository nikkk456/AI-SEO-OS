const ADMIN_BASE = '/api/v1/admin';

export function getAdminToken(): string | null {
  return localStorage.getItem('aiseo_admin_token');
}

function adminHeaders(): Record<string, string> {
  const token = getAdminToken();
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

export interface AdminWebsiteStat {
  id: string;
  domain: string;
  root_url: string;
  created_at: string;
  user: { email: string; company_name: string };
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

export async function adminLogin(password: string): Promise<{ token: string; message: string }> {
  const res = await fetch(`${ADMIN_BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { detail?: string }).detail || 'Invalid password');
  }
  return res.json();
}

export async function listAllWebsites(): Promise<AdminWebsiteListResponse> {
  const res = await fetch(`${ADMIN_BASE}/websites`, { headers: adminHeaders() });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('Failed to fetch websites');
  return res.json();
}
