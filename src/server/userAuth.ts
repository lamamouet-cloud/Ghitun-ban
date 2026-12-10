import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { dbQuery } from './db.ts';

export interface SessionUser {
  uid: string;
  email: string;
  rahimId: string;
  accountStatus: string;
}

export interface AuthRequest extends Request {
  user?: SessionUser;
  userSessionId?: string;
}

const USER_COOKIE_NAME = 'rahim_user_sess';

export function hashSecretScrypt(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifySecretScrypt(secret: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  const cand = crypto.scryptSync(secret, salt, 64);
  const orig = Buffer.from(hex, 'hex');
  return cand.length === orig.length && crypto.timingSafeEqual(cand, orig);
}

export function sha256Token(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function parseCookies(header: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!header) return map;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      map[k] = decodeURIComponent(v);
    }
  }
  return map;
}

export function setUserSessionCookie(req: Request, res: Response, token: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const maxAge = 7 * 24 * 3600;
  const parts = [
    `${USER_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/api',
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearUserSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${USER_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/api',
    'Max-Age=0',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export async function createUserSession(userId: string, ipAddress: string, userAgent: string): Promise<string> {
  const sessionId = `uses_${crypto.randomBytes(8).toString('hex')}`;
  const rawToken = crypto.randomBytes(32).toString('hex');
  const now = new Date().toISOString();
  const expiresAt = Date.now() + 7 * 24 * 3600 * 1000;

  await dbQuery(
    `INSERT INTO user_sessions (id, user_id, token_hash, ip_address, user_agent, expires_at, revoked, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 0, $7)`,
    [sessionId, userId, sha256Token(rawToken), ipAddress.slice(0, 64), userAgent.slice(0, 160), expiresAt, now]
  );

  return rawToken;
}

export const requireUserSession = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  let rawToken = '';
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[USER_COOKIE_NAME]) {
      rawToken = cookies[USER_COOKIE_NAME];
      usedCookie = true;
    }
  }

  if (!rawToken) {
    res.status(401).json({ error: 'Non autorisé : session utilisateur manquante.' });
    return;
  }

  // CSRF check for cookie-authenticated mutations
  if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    const hasCustomHeader = req.headers['x-requested-with'] === 'RAHIM-SPA';
    const origin = req.headers.origin;
    const expectedHost = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    let originMatches = false;
    if (origin && expectedHost) {
      try {
        originMatches = new URL(origin).host === expectedHost;
      } catch {
        originMatches = false;
      }
    }
    if (!hasCustomHeader && !originMatches) {
      res.status(403).json({ error: 'Requête refusée (protection CSRF).' });
      return;
    }
  }

  try {
    const tokenHash = sha256Token(rawToken);
    const sessRes = await dbQuery<{ id: string; user_id: string; expires_at: number; revoked: number }>(
      `SELECT id, user_id, expires_at, revoked FROM user_sessions WHERE token_hash = $1 LIMIT 1`,
      [tokenHash]
    );
    if (sessRes.rows.length === 0) {
      res.status(401).json({ error: 'Session utilisateur invalide.' });
      return;
    }
    const sess = sessRes.rows[0];
    if (Number(sess.revoked) === 1 || Number(sess.expires_at) < Date.now()) {
      res.status(401).json({ error: 'Session expirée ou révoquée. Reconnectez-vous.' });
      return;
    }

    const uRes = await dbQuery<{ id: string; email: string; rahim_id: string; account_status: string }>(
      `SELECT id, email, rahim_id, account_status FROM users WHERE id = $1 LIMIT 1`,
      [sess.user_id]
    );
    if (uRes.rows.length === 0) {
      res.status(401).json({ error: 'Compte utilisateur introuvable.' });
      return;
    }

    const u = uRes.rows[0];
    req.user = {
      uid: u.id,
      email: u.email,
      rahimId: u.rahim_id,
      accountStatus: u.account_status,
    };
    req.userSessionId = sess.id;
    next();
  } catch {
    res.status(401).json({ error: 'Erreur de vérification de session.' });
  }
};
