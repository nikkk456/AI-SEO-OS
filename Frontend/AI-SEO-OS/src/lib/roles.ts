/**
 * Role capabilities — frontend mirror of modules/agency/permissions.py.
 *
 * UI ONLY. The backend is the security boundary: every mutation re-checks the
 * role and returns 403 `insufficient_role`. This exists so we can hide a
 * button the user cannot use, not to decide whether they may.
 *
 * Keep ROLE_CAPS and ASSIGNABLE_BY identical to the Python table.
 */
import type { OrgRole } from './api';

export const CAP = {
  VIEW: 'view',
  MANAGE_SITES: 'manage_sites',
  RUN_ANALYSIS: 'run_analysis',
  GENERATE: 'generate',
  EXPORT: 'export',
  MANAGE_CLIENTS: 'manage_clients',
  MANAGE_MEMBERS: 'manage_members',
  MANAGE_BRANDING: 'manage_branding',
  BILLING: 'billing',
  DELETE_ORG: 'delete_org',
} as const;

export type Capability = (typeof CAP)[keyof typeof CAP];

const ALL: Capability[] = Object.values(CAP);

export const ROLE_CAPS: Record<OrgRole, Capability[]> = {
  owner: ALL,
  admin: [
    CAP.VIEW, CAP.MANAGE_SITES, CAP.RUN_ANALYSIS, CAP.GENERATE, CAP.EXPORT,
    CAP.MANAGE_CLIENTS, CAP.MANAGE_MEMBERS, CAP.MANAGE_BRANDING,
  ],
  strategist: [CAP.VIEW, CAP.RUN_ANALYSIS, CAP.GENERATE, CAP.EXPORT],
  // Read-only. No write capability at all — this is what makes the client
  // portal safe to hand to the agency's own customer.
  client_viewer: [CAP.VIEW, CAP.EXPORT],
};

/** Roles a member may grant. `admin` deliberately cannot mint an `owner`. */
export const ASSIGNABLE_BY: Partial<Record<OrgRole, OrgRole[]>> = {
  owner: ['owner', 'admin', 'strategist', 'client_viewer'],
  admin: ['admin', 'strategist', 'client_viewer'],
};

export function can(role: OrgRole | null | undefined, capability: Capability): boolean {
  if (!role) return false;
  return (ROLE_CAPS[role] ?? []).includes(capability);
}

export function canAssign(
  actor: OrgRole | null | undefined,
  target: OrgRole,
): boolean {
  if (!actor) return false;
  return (ASSIGNABLE_BY[actor] ?? []).includes(target);
}

/** Staff consume a paid seat; client viewers are free and unlimited. */
export function isStaffRole(role: OrgRole): boolean {
  return role === 'owner' || role === 'admin' || role === 'strategist';
}

export const ROLE_LABELS: Record<OrgRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  strategist: 'Strategist',
  client_viewer: 'Client viewer',
};

export const ROLE_BLURBS: Record<OrgRole, string> = {
  owner: 'Full access, including billing and deleting the organization.',
  admin: 'Everything except billing — can manage people, clients and branding.',
  strategist: 'Does the work: crawls, generation, exports. No people or billing.',
  client_viewer: 'Read-only, limited to one client. Free — never uses a seat.',
};
