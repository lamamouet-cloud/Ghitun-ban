const PUBLIC_WEB_ORIGIN = 'https://ais-pre-h6wsyhdwxcumsrsyfauolf-759319391975.europe-west1.run.app';

export interface PublicOriginStatus {
  sharedUrl: string;
  devUrl: string;
  activeOrigin: string;
  sharedUrlLive: boolean;
}

let cachedPublicStatus: PublicOriginStatus | null = null;
let statusPromise: Promise<PublicOriginStatus> | null = null;

export function getSharedPublicOrigin(): string {
  return PUBLIC_WEB_ORIGIN;
}

export async function fetchPublicOriginStatus(): Promise<PublicOriginStatus> {
  if (cachedPublicStatus) return cachedPublicStatus;
  if (statusPromise) return statusPromise;
  statusPromise = (async () => {
    try {
      const res = await fetch('/api/app/public-status', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as PublicOriginStatus;
        cachedPublicStatus = data;
        return data;
      }
    } catch {
      // Fallback below
    }
    const fallbackOrigin =
      typeof window !== 'undefined' &&
      !window.location.origin.includes('localhost') &&
      !window.location.origin.includes('127.0.0.1') &&
      !window.location.origin.includes('appassets.androidplatform.net') &&
      window.location.protocol !== 'capacitor:'
        ? window.location.origin
        : PUBLIC_WEB_ORIGIN;
    const fallback: PublicOriginStatus = {
      sharedUrl: PUBLIC_WEB_ORIGIN,
      devUrl: fallbackOrigin,
      activeOrigin: fallbackOrigin,
      sharedUrlLive: fallbackOrigin.includes('ais-pre-'),
    };
    cachedPublicStatus = fallback;
    return fallback;
  })();
  return statusPromise;
}

if (typeof window !== 'undefined') {
  void fetchPublicOriginStatus();
}

export function getPublicWebOrigin(): string {
  if (typeof window === 'undefined') return PUBLIC_WEB_ORIGIN;
  if (cachedPublicStatus?.sharedUrlLive) {
    return cachedPublicStatus.sharedUrl.replace(/\/$/, '');
  }
  const origin = window.location.origin;
  if (
    origin.includes('localhost') ||
    origin.includes('127.0.0.1') ||
    origin.includes('appassets.androidplatform.net') ||
    window.location.protocol === 'capacitor:'
  ) {
    return PUBLIC_WEB_ORIGIN;
  }
  return origin;
}

export function generateWebAccessLink(options?: {
  referralCode?: string | null;
  includeRef?: boolean;
  nonce?: string;
}): string {
  const origin = getPublicWebOrigin().replace(/\/$/, '');
  const params = new URLSearchParams();
  if (options?.includeRef && options.referralCode) {
    params.set('ref', options.referralCode);
  }
  if (options?.nonce) {
    params.set('v', options.nonce);
  }
  const qs = params.toString();
  return `${origin}/go${qs ? `?${qs}` : ''}`;
}

export function getDirectWebAppUrl(referralCode?: string | null): string {
  const origin = getPublicWebOrigin().replace(/\/$/, '');
  if (referralCode) {
    return `${origin}/?access=web&ref=${encodeURIComponent(referralCode)}`;
  }
  return `${origin}/?access=web`;
}

export function generateSearchShowcaseLink(referralCode?: string | null): string {
  const origin = getPublicWebOrigin().replace(/\/$/, '');
  if (referralCode) {
    return `${origin}/decouvrir?ref=${encodeURIComponent(referralCode)}`;
  }
  return `${origin}/decouvrir`;
}

export async function copyShareUrl(url: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      // fallback below
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export async function triggerNativeAppShare(params: {
  url: string;
  title?: string;
  text?: string;
}): Promise<'native' | 'copied' | 'manual'> {
  const title = params.title || 'RAHIM MONEY — Finance UEMOA';
  const text =
    params.text ||
    "Accédez à l'application web RAHIM MONEY en un clic :";

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title,
        text,
        url: params.url,
      });
      return 'native';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'manual';
      }
    }
  }

  const copied = await copyShareUrl(params.url);
  return copied ? 'copied' : 'manual';
}
