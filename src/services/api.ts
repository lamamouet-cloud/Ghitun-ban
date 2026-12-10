// Held strictly in JS/React memory (complemented by HttpOnly partitioned cookie set by server)
let userSessionToken = '';

const DEFAULT_NATIVE_API_BASE = 'https://ais-pre-h6wsyhdwxcumsrsyfauolf-759319391975.europe-west1.run.app';

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return (
    host === 'appassets.androidplatform.net' ||
    window.location.protocol === 'capacitor:' ||
    Boolean((window as unknown as { RahimNative?: unknown }).RahimNative)
  );
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  if (isNativeAndroidApp()) {
    const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined) || DEFAULT_NATIVE_API_BASE;
    const cleanBase = configured.replace(/\/$/, '');
    return `${cleanBase}${path.startsWith('/') ? path : `/${path}`}`;
  }
  return path;
}

export function setUserSessionToken(token: string) {
  userSessionToken = token;
}

export function getUserSessionToken(): string {
  return userSessionToken;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('X-Requested-With', 'RAHIM-SPA');

  if (userSessionToken) {
    headers.set('Authorization', `Bearer ${userSessionToken}`);
  }

  const res = await fetch(resolveApiUrl(path), {
    ...options,
    credentials: 'include',
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && userSessionToken) {
      setUserSessionToken('');
    }
    throw new Error(data?.error || `Erreur serveur (${res.status})`);
  }
  return data as T;
}
