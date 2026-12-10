import { resolveApiUrl } from './api';

export type AdminRole = 'SUPER_ADMIN' | 'ADMIN' | 'VERIFICATION_AGENT' | 'SUPPORT_AGENT';

export type AdminPermission =
  | 'ADMIN_MANAGE_TEAM'
  | 'ADMIN_VIEW_USERS'
  | 'ADMIN_VIEW_PII'
  | 'ADMIN_MANAGE_USERS'
  | 'ADMIN_VERIFY_KYC'
  | 'ADMIN_FINANCE_VIEW'
  | 'ADMIN_FINANCE_ADJUST'
  | 'ADMIN_CONFIG_EDIT'
  | 'ADMIN_TICKETS'
  | 'ADMIN_AUDIT_LOGS'
  | 'ADMIN_DELETION_PROCESS'
  | 'ADMIN_MANAGE_CARDS'
  | 'ADMIN_MANAGE_IBANS';

export interface AdminProfile {
  id: string;
  username: string;
  email: string;
  phone?: string;
  fullName: string;
  role: AdminRole;
  responsibilities?: string;
  permissions: AdminPermission[];
  sessionId?: string;
}

// Held strictly in React memory (never persisted to localStorage)
let currentAdminToken = '';

export function setAdminSessionToken(token: string) {
  currentAdminToken = token;
}

export function getAdminSessionToken(): string {
  return currentAdminToken;
}

export async function adminApiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('X-Requested-With', 'RAHIM-SPA');
  if (currentAdminToken) {
    headers.set('x-admin-session', currentAdminToken);
  }

  const res = await fetch(resolveApiUrl(path), {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Erreur serveur admin (${res.status})`);
  }
  return data as T;
}
