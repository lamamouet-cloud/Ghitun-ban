import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import { dbQuery, getDbDriver, withDbTransaction } from './db.ts';
import { buildTotpUri, generateTotpSecret, verifyTotpCode } from './totp.ts';
import {
  DEFAULT_ORANGE_MONEY_RECEIVER,
  DEFAULT_WAVE_PAYMENT_URL,
  getOrangeMoneyConnectorStatus,
  getWaveConnectorStatus,
} from './operatorConnectors.ts';
import { UEMOA_INSTITUTIONS, validateUemoaIban } from '../services/uemoa.ts';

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

const ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  SUPER_ADMIN: [
    'ADMIN_MANAGE_TEAM',
    'ADMIN_VIEW_USERS',
    'ADMIN_VIEW_PII',
    'ADMIN_MANAGE_USERS',
    'ADMIN_VERIFY_KYC',
    'ADMIN_FINANCE_VIEW',
    'ADMIN_FINANCE_ADJUST',
    'ADMIN_CONFIG_EDIT',
    'ADMIN_TICKETS',
    'ADMIN_AUDIT_LOGS',
    'ADMIN_DELETION_PROCESS',
    'ADMIN_MANAGE_CARDS',
    'ADMIN_MANAGE_IBANS',
  ],
  ADMIN: [
    'ADMIN_VIEW_USERS',
    'ADMIN_VIEW_PII',
    'ADMIN_MANAGE_USERS',
    'ADMIN_VERIFY_KYC',
    'ADMIN_FINANCE_VIEW',
    'ADMIN_FINANCE_ADJUST',
    'ADMIN_TICKETS',
    'ADMIN_AUDIT_LOGS',
    'ADMIN_DELETION_PROCESS',
    'ADMIN_MANAGE_CARDS',
    'ADMIN_MANAGE_IBANS',
  ],
  VERIFICATION_AGENT: [
    'ADMIN_VIEW_USERS',
    'ADMIN_VIEW_PII',
    'ADMIN_VERIFY_KYC',
  ],
  SUPPORT_AGENT: [
    'ADMIN_VIEW_USERS',
    'ADMIN_TICKETS',
  ],
};

interface AdminUserRow extends Record<string, unknown> {
  id: string;
  username: string;
  email: string;
  phone: string;
  full_name: string;
  password_hash: string;
  role: AdminRole;
  responsibilities: string;
  totp_secret: string;
  totp_enabled: number;
  status: 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
  failed_attempts: number;
  locked_until: number;
  last_login_at: string;
}

interface AdminRequest extends Request {
  admin?: AdminUserRow;
  adminSessionId?: string;
  adminPermissions?: AdminPermission[];
}

interface PendingBootstrap {
  username: string;
  email: string;
  phone: string;
  fullName: string;
  passwordHash: string;
  totpSecret: string;
  expiresAt: number;
}

const pendingBootstraps = new Map<string, PendingBootstrap>();

function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPasswordScrypt(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  const cand = crypto.scryptSync(password, salt, 64);
  const orig = Buffer.from(hex, 'hex');
  return cand.length === orig.length && crypto.timingSafeEqual(cand, orig);
}

function sha256(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function maskPhone(phone: string): string {
  if (!phone) return '—';
  if (phone.length <= 6) return '••••';
  return `${phone.slice(0, 6)} •• •• ${phone.slice(-2)}`;
}

function maskEmail(email: string): string {
  if (!email || !email.includes('@')) return '—';
  const [name, dom] = email.split('@');
  return `${name.slice(0, 2)}***@${dom}`;
}

async function writeAuditLog(params: {
  actorType: 'ADMIN' | 'USER' | 'SYSTEM';
  actorId: string;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  severity?: 'INFO' | 'WARNING' | 'CRITICAL';
  ipAddress?: string;
}) {
  const id = `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  await dbQuery(
    `INSERT INTO audit_logs (id, actor_type, actor_id, actor_label, action, target_type, target_id, details, severity, ip_address, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      id,
      params.actorType,
      params.actorId,
      params.actorLabel,
      params.action,
      params.targetType,
      params.targetId,
      params.details.slice(0, 400),
      params.severity || 'INFO',
      params.ipAddress || '',
      new Date().toISOString(),
    ]
  );
}

const requireAdminSession = async (req: AdminRequest, res: Response, next: NextFunction) => {
  const header = req.headers['x-admin-session'] || req.headers.authorization;
  const raw = typeof header === 'string'
    ? header.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : header.trim()
    : '';
  if (!raw) {
    res.status(401).json({ error: 'Session administrateur requise.' });
    return;
  }

  const tokenHash = sha256(raw);
  const sessRes = await dbQuery<{ id: string; admin_id: string; expires_at: number; revoked: number }>(
    `SELECT id, admin_id, expires_at, revoked FROM admin_sessions WHERE token_hash = $1 LIMIT 1`,
    [tokenHash]
  );

  if (sessRes.rows.length === 0) {
    res.status(401).json({ error: 'Session administrateur invalide.' });
    return;
  }
  const sess = sessRes.rows[0];
  if (Number(sess.revoked) === 1) {
    res.status(401).json({ error: 'Session administrateur déconnectée manuellement.' });
    return;
  }

  const adminRes = await dbQuery<AdminUserRow>(
    `SELECT * FROM admin_users WHERE id = $1 LIMIT 1`,
    [sess.admin_id]
  );
  if (adminRes.rows.length === 0 || adminRes.rows[0].status !== 'ACTIVE') {
    res.status(403).json({ error: 'Compte administrateur suspendu ou révoqué.' });
    return;
  }

  req.admin = adminRes.rows[0];
  req.adminSessionId = sess.id;
  req.adminPermissions = ROLE_PERMISSIONS[adminRes.rows[0].role] || [];
  next();
};

function requirePermission(perm: AdminPermission) {
  return (req: AdminRequest, res: Response, next: NextFunction) => {
    if (!req.adminPermissions?.includes(perm)) {
      res.status(403).json({ error: `Permission insuffisante (${perm} requise).` });
      return;
    }
    next();
  };
}

export function createAdminRouter() {
  const router = express.Router();

  // 0. Reset all admin sessions and delete all admin users (allows fresh bootstrap)
  router.post('/auth/reset-all', async (_req, res) => {
    try {
      pendingBootstraps.clear();
      await dbQuery(`DELETE FROM admin_sessions`);
      await dbQuery(`DELETE FROM admin_users`);
      await dbQuery(`DELETE FROM admin_login_logs`);
      res.json({
        ok: true,
        message: 'Toutes les sessions et comptes administrateurs ont été réinitialisés avec succès. Vous pouvez maintenant configurer un nouveau Super Administrateur.',
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur réinitialisation admin.' });
    }
  });

  // 1. Check whether initial Super Admin bootstrap is needed
  router.get('/auth/bootstrap-status', async (_req, res) => {
    try {
      const existing = await dbQuery<{ count: number | string }>(
        `SELECT COUNT(*) AS count FROM admin_users WHERE role = 'SUPER_ADMIN'`
      );
      const count = Number(existing.rows[0]?.count ?? 0);
      res.json({
        needsBootstrap: count === 0,
        dbDriver: getDbDriver(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur vérification bootstrap.' });
    }
  });

  // 2. Initialize Super Admin bootstrap (only when 0 SUPER_ADMIN exist)
  router.post('/auth/bootstrap/init', async (req, res) => {
    try {
      const existing = await dbQuery<{ count: number | string }>(
        `SELECT COUNT(*) AS count FROM admin_users WHERE role = 'SUPER_ADMIN'`
      );
      if (Number(existing.rows[0]?.count ?? 0) > 0) {
        res.status(403).json({ error: 'Le Super Administrateur initial a déjà été configuré.' });
        return;
      }

      const username = String(req.body?.username || '').trim().toLowerCase();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const phone = String(req.body?.phone || '').trim().slice(0, 32);
      const fullName = String(req.body?.fullName || '').trim();
      const password = String(req.body?.password || '');

      if (!/^[a-z0-9._-]{4,32}$/.test(username)) {
        res.status(400).json({ error: 'Identifiant invalide (4–32 caractères alphanumériques).' });
        return;
      }
      if (!email.includes('@') || fullName.length < 3 || password.length < 10) {
        res.status(400).json({ error: 'E-mail valide, nom complet et mot de passe d’au moins 10 caractères requis.' });
        return;
      }
      if (phone && normalizePhoneDigits(phone).length < 8) {
        res.status(400).json({ error: 'Numéro de téléphone administrateur invalide (8 chiffres min).' });
        return;
      }

      const totpSecret = generateTotpSecret();
      const challengeToken = crypto.randomBytes(24).toString('hex');
      pendingBootstraps.set(challengeToken, {
        username,
        email,
        phone,
        fullName,
        passwordHash: hashPasswordScrypt(password),
        totpSecret,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });

      res.json({
        challengeToken,
        totpSecret,
        totpUri: buildTotpUri(username, totpSecret),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur initialisation Super Admin.' });
    }
  });

  // 3. Confirm 2FA TOTP & atomically create first Super Admin
  router.post('/auth/bootstrap/confirm', async (req, res) => {
    try {
      const challengeToken = String(req.body?.challengeToken || '');
      const totpCode = String(req.body?.totpCode || '');
      const pending = pendingBootstraps.get(challengeToken);

      if (!pending || Date.now() > pending.expiresAt) {
        pendingBootstraps.delete(challengeToken);
        res.status(400).json({ error: 'Session d’initialisation expirée. Recommencez.' });
        return;
      }
      if (!verifyTotpCode(pending.totpSecret, totpCode)) {
        res.status(400).json({ error: 'Code 2FA TOTP invalide. Vérifiez l’heure de votre application d’authentification.' });
        return;
      }

      const ip = getClientIp(req);
      const ua = String(req.headers['user-agent'] || '').slice(0, 160);
      const adminId = `adm_${crypto.randomBytes(6).toString('hex')}`;
      const sessionId = `ses_${crypto.randomBytes(8).toString('hex')}`;
      const rawSessionToken = crypto.randomBytes(32).toString('hex');
      const now = new Date().toISOString();

      await withDbTransaction(async (tx) => {
        const countRes = await tx.query<{ count: number | string }>(
          `SELECT COUNT(*) AS count FROM admin_users WHERE role = 'SUPER_ADMIN'`
        );
        if (Number(countRes.rows[0]?.count ?? 0) > 0) {
          throw new Error('Un Super Administrateur existe déjà.');
        }

        await tx.query(
          `INSERT INTO admin_users (id, username, email, phone, full_name, password_hash, role, responsibilities, totp_secret, totp_enabled, status, failed_attempts, locked_until, last_login_at, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'SUPER_ADMIN', $7, $8, 1, 'ACTIVE', 0, 0, $9, 'bootstrap', $10, $11)`,
          [
            adminId,
            pending.username,
            pending.email,
            pending.phone || '',
            pending.fullName,
            pending.passwordHash,
            'Gouvernance globale, gestion des administrateurs, tarifs et double approbation financière.',
            pending.totpSecret,
            now,
            now,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO admin_sessions (id, admin_id, token_hash, ip_address, user_agent, expires_at, revoked, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 0, $7)`,
          [sessionId, adminId, sha256(rawSessionToken), ip, ua, Date.now() + 100 * 365 * 24 * 3600 * 1000, now]
        );
      });

      pendingBootstraps.delete(challengeToken);
      await writeAuditLog({
        actorType: 'ADMIN',
        actorId: adminId,
        actorLabel: pending.username,
        action: 'SUPER_ADMIN_BOOTSTRAPPED',
        targetType: 'admin_users',
        targetId: adminId,
        details: 'Premier compte Super Administrateur initialisé avec 2FA TOTP.',
        severity: 'CRITICAL',
        ipAddress: ip,
      });

      res.json({
        sessionToken: rawSessionToken,
        admin: {
          id: adminId,
          username: pending.username,
          email: pending.email,
          phone: pending.phone || '',
          fullName: pending.fullName,
          role: 'SUPER_ADMIN',
          permissions: ROLE_PERMISSIONS.SUPER_ADMIN,
        },
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Échec confirmation Super Admin.' });
    }
  });

  // 4. Admin Login (username/email/phone + password + Google Authenticator 2FA TOTP)
  router.post('/auth/login', async (req, res) => {
    try {
      const rawIdentifier = String(req.body?.identifier || '').trim();
      const identifier = rawIdentifier.toLowerCase();
      const password = String(req.body?.password || '');
      const totpCode = String(req.body?.totpCode || '').trim();
      const ip = getClientIp(req);
      const ua = String(req.headers['user-agent'] || '').slice(0, 160);
      const now = new Date().toISOString();

      let found = await dbQuery<AdminUserRow>(
        `SELECT * FROM admin_users WHERE username = $1 OR email = $1 OR phone = $2 LIMIT 1`,
        [identifier, rawIdentifier]
      );

      if (found.rows.length === 0) {
        const digits = normalizePhoneDigits(rawIdentifier);
        if (digits.length >= 8) {
          const allAdmins = await dbQuery<AdminUserRow>(`SELECT * FROM admin_users WHERE phone <> ''`);
          const tail = digits.slice(-10);
          const phoneMatch = allAdmins.rows.find((a) => {
            const ad = normalizePhoneDigits(String(a.phone || ''));
            return ad.length >= 8 && (ad === digits || ad.endsWith(tail) || digits.endsWith(ad.slice(-10)));
          });
          if (phoneMatch) {
            found = { rows: [phoneMatch], rowCount: 1 };
          }
        }
      }

      if (found.rows.length === 0) {
        await dbQuery(
          `INSERT INTO admin_login_logs (id, admin_id, username_attempted, ip_address, user_agent, success, failure_reason, suspicious, created_at)
           VALUES ($1, '', $2, $3, $4, 0, 'Identifiant inconnu', 1, $5)`,
          [`log_${crypto.randomBytes(6).toString('hex')}`, identifier, ip, ua, now]
        );
        res.status(401).json({ error: 'Identifiants, téléphone ou code 2FA invalides.' });
        return;
      }

      const admin = found.rows[0];
      if (admin.status !== 'ACTIVE') {
        res.status(403).json({ error: 'Ce compte administrateur est suspendu ou révoqué.' });
        return;
      }
      if (Number(admin.locked_until) > Date.now()) {
        res.status(423).json({ error: 'Compte administrateur temporairement verrouillé suite à plusieurs échecs.' });
        return;
      }

      const pwdOk = verifyPasswordScrypt(password, admin.password_hash);
      const totpOk = verifyTotpCode(admin.totp_secret, totpCode);

      if (!pwdOk || !totpOk) {
        const nextFails = Number(admin.failed_attempts || 0) + 1;
        const lockUntil = nextFails >= 5 ? Date.now() + 15 * 60 * 1000 : 0;
        await dbQuery(
          `UPDATE admin_users SET failed_attempts = $1, locked_until = $2, updated_at = $3 WHERE id = $4`,
          [nextFails, lockUntil, now, admin.id]
        );
        await dbQuery(
          `INSERT INTO admin_login_logs (id, admin_id, username_attempted, ip_address, user_agent, success, failure_reason, suspicious, created_at)
           VALUES ($1, $2, $3, $4, $5, 0, $6, $7, $8)`,
          [
            `log_${crypto.randomBytes(6).toString('hex')}`,
            admin.id,
            identifier,
            ip,
            ua,
            !pwdOk ? 'Mot de passe erroné' : 'Code 2FA erroné',
            nextFails >= 3 ? 1 : 0,
            now,
          ]
        );
        res.status(401).json({
          error: lockUntil ? 'Trop d’échecs : compte verrouillé 15 min.' : 'Identifiants ou code 2FA invalides.',
        });
        return;
      }

      // Check if IP changed from prior successful login (suspicious connection notice)
      const prevSuccess = await dbQuery<{ ip_address: string }>(
        `SELECT ip_address FROM admin_login_logs WHERE admin_id = $1 AND success = 1 ORDER BY created_at DESC LIMIT 1`,
        [admin.id]
      );
      const isNewIp = prevSuccess.rows.length > 0 && prevSuccess.rows[0].ip_address !== ip;

      const sessionId = `ses_${crypto.randomBytes(8).toString('hex')}`;
      const rawSessionToken = crypto.randomBytes(32).toString('hex');

      await dbQuery(
        `UPDATE admin_users SET failed_attempts = 0, locked_until = 0, last_login_at = $1, updated_at = $1 WHERE id = $2`,
        [now, admin.id]
      );
      await dbQuery(
        `INSERT INTO admin_sessions (id, admin_id, token_hash, ip_address, user_agent, expires_at, revoked, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 0, $7)`,
        [sessionId, admin.id, sha256(rawSessionToken), ip, ua, Date.now() + 100 * 365 * 24 * 3600 * 1000, now]
      );
      await dbQuery(
        `INSERT INTO admin_login_logs (id, admin_id, username_attempted, ip_address, user_agent, success, failure_reason, suspicious, created_at)
         VALUES ($1, $2, $3, $4, $5, 1, '', $6, $7)`,
        [`log_${crypto.randomBytes(6).toString('hex')}`, admin.id, identifier, ip, ua, isNewIp ? 1 : 0, now]
      );

      if (isNewIp) {
        await writeAuditLog({
          actorType: 'ADMIN',
          actorId: admin.id,
          actorLabel: admin.username,
          action: 'ADMIN_NEW_IP_LOGIN',
          targetType: 'admin_sessions',
          targetId: sessionId,
          details: `Connexion depuis une nouvelle adresse IP (${ip}).`,
          severity: 'WARNING',
          ipAddress: ip,
        });
      }

      res.json({
        sessionToken: rawSessionToken,
        admin: {
          id: admin.id,
          username: admin.username,
          email: admin.email,
          phone: admin.phone || '',
          fullName: admin.full_name,
          role: admin.role,
          responsibilities: admin.responsibilities,
          permissions: ROLE_PERMISSIONS[admin.role],
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur connexion admin.' });
    }
  });

  // 4b. Admin Forgot Password (verified via Google Authenticator 2FA TOTP)
  router.post('/auth/forgot-password', async (req, res) => {
    try {
      const rawIdentifier = String(req.body?.identifier || '').trim();
      const identifier = rawIdentifier.toLowerCase();
      const totpCode = String(req.body?.totpCode || '').trim();
      const newPassword = String(req.body?.newPassword || '');

      if (!rawIdentifier || !/^\d{6}$/.test(totpCode) || newPassword.length < 10) {
        res.status(400).json({
          error: 'Identifiant/téléphone, code Google Authenticator (6 chiffres) et nouveau mot de passe (10 car. min) requis.',
        });
        return;
      }

      let found = await dbQuery<AdminUserRow>(
        `SELECT * FROM admin_users WHERE username = $1 OR email = $1 OR phone = $2 LIMIT 1`,
        [identifier, rawIdentifier]
      );
      if (found.rows.length === 0) {
        const digits = normalizePhoneDigits(rawIdentifier);
        if (digits.length >= 8) {
          const allAdmins = await dbQuery<AdminUserRow>(`SELECT * FROM admin_users WHERE phone <> ''`);
          const tail = digits.slice(-10);
          const phoneMatch = allAdmins.rows.find((a) => normalizePhoneDigits(String(a.phone || '')).endsWith(tail));
          if (phoneMatch) found = { rows: [phoneMatch], rowCount: 1 };
        }
      }

      if (found.rows.length === 0) {
        res.status(404).json({ error: 'Compte administrateur introuvable.' });
        return;
      }

      const admin = found.rows[0];
      if (!verifyTotpCode(admin.totp_secret, totpCode)) {
        res.status(401).json({ error: 'Code Google Authenticator 2FA invalide.' });
        return;
      }

      const now = new Date().toISOString();
      await dbQuery(
        `UPDATE admin_users SET password_hash = $1, failed_attempts = 0, locked_until = 0, updated_at = $2 WHERE id = $3`,
        [hashPasswordScrypt(newPassword), now, admin.id]
      );

      await writeAuditLog({
        actorType: 'ADMIN',
        actorId: admin.id,
        actorLabel: admin.username,
        action: 'ADMIN_PASSWORD_RESET_2FA',
        targetType: 'admin_users',
        targetId: admin.id,
        details: 'Mot de passe administrateur réinitialisé après vérification Google Authenticator 2FA.',
        severity: 'CRITICAL',
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur réinitialisation mot de passe admin.' });
    }
  });

  router.get('/auth/me', requireAdminSession, (req: AdminRequest, res) => {
    const a = req.admin!;
    res.json({
      id: a.id,
      username: a.username,
      email: a.email,
      phone: a.phone || '',
      fullName: a.full_name,
      role: a.role,
      responsibilities: a.responsibilities,
      permissions: req.adminPermissions,
      sessionId: req.adminSessionId,
    });
  });

  router.post('/auth/logout', requireAdminSession, async (req: AdminRequest, res) => {
    await dbQuery(`UPDATE admin_sessions SET revoked = 1 WHERE id = $1`, [req.adminSessionId]);
    res.json({ ok: true });
  });

  router.get('/auth/sessions', requireAdminSession, async (req: AdminRequest, res) => {
    const isSuper = req.admin!.role === 'SUPER_ADMIN';
    const rows = isSuper
      ? await dbQuery(
          `SELECT s.id, s.admin_id, a.username, a.role, s.ip_address, s.user_agent, s.expires_at, s.revoked, s.created_at
           FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_id ORDER BY s.created_at DESC LIMIT 40`
        )
      : await dbQuery(
          `SELECT id, admin_id, ip_address, user_agent, expires_at, revoked, created_at
           FROM admin_sessions WHERE admin_id = $1 ORDER BY created_at DESC LIMIT 20`,
          [req.admin!.id]
        );
    res.json({ sessions: rows.rows });
  });

  router.post('/auth/sessions/:id/revoke', requireAdminSession, async (req: AdminRequest, res) => {
    const id = req.params.id;
    if (req.admin!.role !== 'SUPER_ADMIN') {
      await dbQuery(`UPDATE admin_sessions SET revoked = 1 WHERE id = $1 AND admin_id = $2`, [id, req.admin!.id]);
    } else {
      await dbQuery(`UPDATE admin_sessions SET revoked = 1 WHERE id = $1`, [id]);
    }
    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'ADMIN_SESSION_REVOKED',
      targetType: 'admin_sessions',
      targetId: id,
      details: `Session ${id} révoquée.`,
      severity: 'WARNING',
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  });

  router.get('/auth/login-logs', requireAdminSession, requirePermission('ADMIN_AUDIT_LOGS'), async (_req, res) => {
    const logs = await dbQuery(
      `SELECT * FROM admin_login_logs ORDER BY created_at DESC LIMIT 60`
    );
    res.json({ loginLogs: logs.rows });
  });

  // 5. Dashboard Statistics (Real SQL aggregations)
  router.get('/stats', requireAdminSession, async (_req, res) => {
    const weekAgo = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
    const [
      uTotal,
      uNew,
      uVerified,
      uPending,
      uSuspended,
      uManual,
      txStats,
      txFailed,
      txSuspicious,
      tktPending,
      adjPending,
      depPending,
      wdrPending,
      balOpPending,
      ledgerSum,
      insPending,
      credPending,
      salesPending,
    ] = await Promise.all([
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM users`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM users WHERE created_at >= $1`, [weekAgo]),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM users WHERE kyc_status = 'VERIFIE'`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM users WHERE kyc_status = 'EN_ATTENTE'`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM users WHERE account_status = 'SUSPENDED'`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM users WHERE kyc_status = 'EXAMEN_MANUEL'`),
      dbQuery<{ c: number; v: number }>(`SELECT COUNT(*) AS c, COALESCE(SUM(amount), 0) AS v FROM transactions`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM transactions WHERE status IN ('failed', 'rejected')`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM transactions WHERE flagged_suspicious = 1`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM support_tickets WHERE status IN ('OPEN', 'IN_REVIEW')`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM financial_adjustments WHERE status = 'PENDING_SECOND_APPROVAL'`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM deposit_requests WHERE status IN ('EN_ATTENTE', 'EN_VERIFICATION')`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM withdrawal_requests WHERE status IN ('EN_ATTENTE', 'EN_VERIFICATION')`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM balance_operations WHERE status = 'PENDING_SECOND_APPROVAL'`),
      dbQuery<{ entry_type: string; total: number }>(`SELECT entry_type, COALESCE(SUM(amount), 0) AS total FROM ledger_entries GROUP BY entry_type`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM insurance_requests WHERE status IN ('EN_ATTENTE', 'EN_EXAMEN')`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM credit_requests WHERE status IN ('EN_ATTENTE', 'EN_EXAMEN')`),
      dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM marketplace_products WHERE status = 'EN_ATTENTE'`),
    ]);

    const debits = Number(ledgerSum.rows.find((r) => r.entry_type === 'DEBIT')?.total ?? 0);
    const credits = Number(ledgerSum.rows.find((r) => r.entry_type === 'CREDIT')?.total ?? 0);

    res.json({
      dbDriver: getDbDriver(),
      totalUsers: Number(uTotal.rows[0]?.c ?? 0),
      newUsers7d: Number(uNew.rows[0]?.c ?? 0),
      verifiedUsers: Number(uVerified.rows[0]?.c ?? 0),
      pendingUsers: Number(uPending.rows[0]?.c ?? 0),
      suspendedUsers: Number(uSuspended.rows[0]?.c ?? 0),
      manualReviewUsers: Number(uManual.rows[0]?.c ?? 0),
      totalTransactions: Number(txStats.rows[0]?.c ?? 0),
      totalVolumeXof: Number(txStats.rows[0]?.v ?? 0),
      failedTransactions: Number(txFailed.rows[0]?.c ?? 0),
      suspiciousTransactions: Number(txSuspicious.rows[0]?.c ?? 0),
      pendingTickets: Number(tktPending.rows[0]?.c ?? 0),
      pendingAdjustments: Number(adjPending.rows[0]?.c ?? 0),
      pendingDeposits: Number(depPending.rows[0]?.c ?? 0),
      pendingWithdrawals: Number(wdrPending.rows[0]?.c ?? 0),
      pendingBalanceOps: Number(balOpPending.rows[0]?.c ?? 0),
      pendingInsuranceRequests: Number(insPending.rows[0]?.c ?? 0),
      pendingCreditRequests: Number(credPending.rows[0]?.c ?? 0),
      pendingSalesProducts: Number(salesPending.rows[0]?.c ?? 0),
      ledgerBalanced: debits === credits,
      ledgerDebits: debits,
      ledgerCredits: credits,
    });
  });

  // 6. Admin Team Management (SUPER_ADMIN only)
  router.get('/team', requireAdminSession, requirePermission('ADMIN_MANAGE_TEAM'), async (_req, res) => {
    const team = await dbQuery(
      `SELECT id, username, email, phone, full_name, role, responsibilities, totp_enabled, status, last_login_at, created_by, created_at
       FROM admin_users ORDER BY created_at ASC`
    );
    res.json({ team: team.rows });
  });

  router.post('/team', requireAdminSession, requirePermission('ADMIN_MANAGE_TEAM'), async (req: AdminRequest, res) => {
    const username = String(req.body?.username || '').trim().toLowerCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim().slice(0, 32);
    const fullName = String(req.body?.fullName || '').trim();
    const password = String(req.body?.password || '');
    const role = String(req.body?.role || 'SUPPORT_AGENT') as AdminRole;
    const responsibilities = String(req.body?.responsibilities || '').trim();

    if (!['SUPER_ADMIN', 'ADMIN', 'VERIFICATION_AGENT', 'SUPPORT_AGENT'].includes(role)) {
      res.status(400).json({ error: 'Rôle administrateur invalide.' });
      return;
    }
    if (!/^[a-z0-9._-]{4,32}$/.test(username) || !email.includes('@') || password.length < 10) {
      res.status(400).json({ error: 'Paramètres invalides (mot de passe 10 caractères min).' });
      return;
    }

    const id = `adm_${crypto.randomBytes(6).toString('hex')}`;
    const totpSecret = generateTotpSecret();
    const now = new Date().toISOString();

    try {
      await dbQuery(
        `INSERT INTO admin_users (id, username, email, phone, full_name, password_hash, role, responsibilities, totp_secret, totp_enabled, status, failed_attempts, locked_until, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, 'ACTIVE', 0, 0, $10, $11, $12)`,
        [id, username, email, phone, fullName || username, hashPasswordScrypt(password), role, responsibilities, totpSecret, req.admin!.id, now, now]
      );

      await writeAuditLog({
        actorType: 'ADMIN',
        actorId: req.admin!.id,
        actorLabel: req.admin!.username,
        action: 'ADMIN_CREATED',
        targetType: 'admin_users',
        targetId: id,
        details: `Administrateur ${username} créé avec rôle ${role}.`,
        severity: 'CRITICAL',
        ipAddress: getClientIp(req),
      });

      res.json({
        adminId: id,
        username,
        phone,
        role,
        totpSecret,
        totpUri: buildTotpUri(username, totpSecret),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Identifiant ou e-mail déjà utilisé.' });
    }
  });

  router.patch('/team/:id', requireAdminSession, requirePermission('ADMIN_MANAGE_TEAM'), async (req: AdminRequest, res) => {
    const targetId = req.params.id;
    if (targetId === req.admin!.id && req.body?.status && req.body.status !== 'ACTIVE') {
      res.status(400).json({ error: 'Vous ne pouvez pas suspendre ou révoquer votre propre compte.' });
      return;
    }

    const role = req.body?.role as AdminRole | undefined;
    const status = req.body?.status as 'ACTIVE' | 'SUSPENDED' | 'REVOKED' | undefined;
    const responsibilities = typeof req.body?.responsibilities === 'string' ? req.body.responsibilities : undefined;
    const now = new Date().toISOString();

    const current = await dbQuery<AdminUserRow>(`SELECT * FROM admin_users WHERE id = $1 LIMIT 1`, [targetId]);
    if (current.rows.length === 0) {
      res.status(404).json({ error: 'Administrateur introuvable.' });
      return;
    }
    const prev = current.rows[0];
    const nextRole = role && ROLE_PERMISSIONS[role] ? role : prev.role;
    const nextStatus = status && ['ACTIVE', 'SUSPENDED', 'REVOKED'].includes(status) ? status : prev.status;
    const nextResp = responsibilities !== undefined ? responsibilities : prev.responsibilities;

    await dbQuery(
      `UPDATE admin_users SET role = $1, status = $2, responsibilities = $3, updated_at = $4 WHERE id = $5`,
      [nextRole, nextStatus, nextResp, now, targetId]
    );

    if (nextStatus !== 'ACTIVE') {
      await dbQuery(`UPDATE admin_sessions SET revoked = 1 WHERE admin_id = $1`, [targetId]);
    }

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'ADMIN_UPDATED',
      targetType: 'admin_users',
      targetId,
      details: `Rôle=${nextRole}, Statut=${nextStatus}, Responsabilités mises à jour.`,
      severity: 'CRITICAL',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  router.delete('/team/:id', requireAdminSession, requirePermission('ADMIN_MANAGE_TEAM'), async (req: AdminRequest, res) => {
    const targetId = req.params.id;
    if (targetId === req.admin!.id) {
      res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte administrateur.' });
      return;
    }

    const targetRes = await dbQuery<AdminUserRow>(`SELECT * FROM admin_users WHERE id = $1 LIMIT 1`, [targetId]);
    if (targetRes.rows.length === 0) {
      res.status(404).json({ error: 'Administrateur introuvable.' });
      return;
    }
    const target = targetRes.rows[0];

    if (target.role === 'SUPER_ADMIN') {
      const superCountRes = await dbQuery<{ count: number | string }>(`SELECT COUNT(*) AS count FROM admin_users WHERE role = 'SUPER_ADMIN'`);
      if (Number(superCountRes.rows[0]?.count ?? 0) <= 1) {
        res.status(400).json({ error: 'Impossible de supprimer le dernier Super Administrateur de la plateforme.' });
        return;
      }
    }

    await dbQuery(`DELETE FROM admin_sessions WHERE admin_id = $1`, [targetId]);
    await dbQuery(`DELETE FROM admin_users WHERE id = $1`, [targetId]);

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'ADMIN_DELETED',
      targetType: 'admin_users',
      targetId,
      details: `Administrateur ${target.username} (${target.role}) supprimé définitivement.`,
      severity: 'CRITICAL',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  router.get('/team/:id/activity', requireAdminSession, requirePermission('ADMIN_MANAGE_TEAM'), async (req, res) => {
    const logs = await dbQuery(
      `SELECT * FROM audit_logs WHERE actor_id = $1 ORDER BY created_at DESC LIMIT 40`,
      [req.params.id]
    );
    res.json({ activity: logs.rows });
  });

  // 7. Users Management (with role-based PII masking + logged views)
  router.get('/users', requireAdminSession, requirePermission('ADMIN_VIEW_USERS'), async (req: AdminRequest, res) => {
    const q = String(req.query?.q || '').trim().toLowerCase();
    const canViewPii = req.adminPermissions!.includes('ADMIN_VIEW_PII');

    const rows = await dbQuery<Record<string, unknown>>(
      `SELECT u.*, w.available_balance, w.vault_balance, w.sandbox_balance, w.sandbox_vault_balance, w.daily_limit, w.monthly_limit
       FROM users u LEFT JOIN wallets w ON w.user_id = u.id
       ORDER BY u.created_at DESC LIMIT 100`
    );

    const filtered = rows.rows.filter((u) => {
      if (!q) return true;
      const hay = `${u.rahim_id} ${u.first_name} ${u.last_name} ${u.phone} ${u.email} ${u.rahim_tag}`.toLowerCase();
      return hay.includes(q);
    });

    const formatted = filtered.map((u) => ({
      ...u,
      phone: canViewPii ? u.phone : maskPhone(String(u.phone || '')),
      email: canViewPii ? u.email : maskEmail(String(u.email || '')),
      date_of_birth: canViewPii ? u.date_of_birth : '••••-••-••',
      piiMasked: !canViewPii,
    }));

    res.json({ users: formatted });
  });

  router.get('/users/:id', requireAdminSession, requirePermission('ADMIN_VIEW_USERS'), async (req: AdminRequest, res) => {
    const userId = req.params.id;
    const canViewPii = req.adminPermissions!.includes('ADMIN_VIEW_PII');

    const [uRes, wRes, txRes, devRes, kycRes, delRes, cardRes, ibanRes] = await Promise.all([
      dbQuery(`SELECT * FROM users WHERE id = $1 LIMIT 1`, [userId]),
      dbQuery(`SELECT * FROM wallets WHERE user_id = $1 LIMIT 1`, [userId]),
      dbQuery(`SELECT * FROM transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`, [userId]),
      dbQuery(`SELECT * FROM user_devices WHERE user_id = $1 ORDER BY last_active_at DESC LIMIT 15`, [userId]),
      dbQuery(`SELECT * FROM kyc_verifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 5`, [userId]),
      dbQuery(`SELECT * FROM deletion_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 5`, [userId]),
      dbQuery(`SELECT * FROM virtual_cards WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`, [userId]),
      dbQuery(`SELECT * FROM user_ibans WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`, [userId]),
    ]);

    if (uRes.rows.length === 0) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'USER_PROFILE_CONSULTED',
      targetType: 'users',
      targetId: userId,
      details: `Consultation dossier utilisateur (PII=${canViewPii ? 'clair' : 'masqué'}).`,
      severity: 'INFO',
      ipAddress: getClientIp(req),
    });

    const u = uRes.rows[0];
    res.json({
      user: {
        ...u,
        phone: canViewPii ? u.phone : maskPhone(String(u.phone || '')),
        email: canViewPii ? u.email : maskEmail(String(u.email || '')),
        date_of_birth: canViewPii ? u.date_of_birth : '••••-••-••',
        piiMasked: !canViewPii,
      },
      wallet: wRes.rows[0] || null,
      transactions: txRes.rows,
      devices: devRes.rows,
      kycHistory: kycRes.rows,
      deletionRequests: delRes.rows,
      cards: cardRes.rows,
      iban: ibanRes.rows[0] || null,
    });
  });

  router.post('/users/:id/action', requireAdminSession, requirePermission('ADMIN_MANAGE_USERS'), async (req: AdminRequest, res) => {
    const userId = req.params.id;
    const action = String(req.body?.action || '');
    const reason = String(req.body?.reason || '').trim();
    const now = new Date().toISOString();

    if (!['VALIDATE', 'SUSPEND', 'REACTIVATE', 'LOCK_TEMP', 'EXAMINE'].includes(action)) {
      res.status(400).json({ error: 'Action utilisateur non reconnue.' });
      return;
    }

    if (action === 'VALIDATE') {
      await dbQuery(`UPDATE users SET kyc_status = 'VERIFIE', kyc_level = 2, account_status = 'ACTIVE', updated_at = $1 WHERE id = $2`, [now, userId]);
    } else if (action === 'SUSPEND') {
      await dbQuery(`UPDATE users SET account_status = 'SUSPENDED', updated_at = $1 WHERE id = $2`, [now, userId]);
    } else if (action === 'REACTIVATE') {
      await dbQuery(`UPDATE users SET account_status = 'ACTIVE', updated_at = $1 WHERE id = $2`, [now, userId]);
    } else if (action === 'LOCK_TEMP') {
      await dbQuery(`UPDATE users SET account_status = 'LOCKED_TEMP', updated_at = $1 WHERE id = $2`, [now, userId]);
    } else if (action === 'EXAMINE') {
      await dbQuery(`UPDATE users SET kyc_status = 'EXAMEN_MANUEL', updated_at = $1 WHERE id = $2`, [now, userId]);
    }

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: `USER_${action}`,
      targetType: 'users',
      targetId: userId,
      details: reason || `Action ${action} appliquée.`,
      severity: action === 'SUSPEND' || action === 'LOCK_TEMP' ? 'WARNING' : 'INFO',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  router.post('/users', requireAdminSession, requirePermission('ADMIN_MANAGE_USERS'), async (req: AdminRequest, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const firstName = String(req.body?.firstName || '').trim() || 'Client';
    const lastName = String(req.body?.lastName || '').trim() || 'RAHIM';
    const city = String(req.body?.city || 'Abidjan').trim();
    const password = String(req.body?.password || 'Rahim1234!');

    if (!email.includes('@') || phone.length < 8) {
      res.status(400).json({ error: 'E-mail valide et numéro de téléphone requis.' });
      return;
    }

    const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
    const rahimId = `RM-CI-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const rahimTag = `${firstName.toLowerCase().replace(/[^a-z]/g, '')}_${crypto.randomBytes(2).toString('hex')}`;
    const referralCode = `RM${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();

    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    const passwordHash = `scrypt$${salt}$${derived}`;

    try {
      await withDbTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO users (id, rahim_id, email, phone, first_name, last_name, city, country, rahim_tag, kyc_level, kyc_status, account_status, referralCode, role, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'Côte d’Ivoire', $8, 1, 'VERIFIE', 'ACTIVE', $9, 'user', $10, $10)`,
          [userId, rahimId, email, phone, firstName, lastName, city, rahimTag, referralCode, now]
        );
        await tx.query(
          `INSERT INTO user_auth (user_id, password_hash, pin_hash, pin_length, failed_pin_attempts, locked_until, phone_verified, two_factor_enabled, updated_at)
           VALUES ($1, $2, '', 4, 0, 0, 1, 0, $3)`,
          [userId, passwordHash, now]
        );
        await tx.query(
          `INSERT INTO wallets (user_id, available_balance, vault_balance, sandbox_balance, sandbox_vault_balance, currency, total_credited, total_debited, daily_spent, monthly_spent, daily_limit, monthly_limit, status, updated_at)
           VALUES ($1, 50000, 0, 500000, 100000, 'XOF', 50000, 0, 0, 0, 200000, 1000000, 'active', $2)`,
          [userId, now]
        );
      });

      await writeAuditLog({
        actorType: 'ADMIN',
        actorId: req.admin!.id,
        actorLabel: req.admin!.username,
        action: 'USER_CREATED_BY_ADMIN',
        targetType: 'users',
        targetId: userId,
        details: `Compte utilisateur ${rahimId} (${firstName} ${lastName}) créé par administrateur.`,
        severity: 'CRITICAL',
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true, userId, rahimId });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur création utilisateur.' });
    }
  });

  router.delete('/users/:id', requireAdminSession, requirePermission('ADMIN_MANAGE_USERS'), async (_req: AdminRequest, res) => {
    res.status(403).json({
      error: 'Sécurité RAHIM MONEY : tous les comptes utilisateurs sont protégés à vie contre toute suppression.',
    });
  });

  // Deletion requests (Lifetime account protection enforced)
  router.get('/deletion-requests', requireAdminSession, requirePermission('ADMIN_VIEW_USERS'), async (_req, res) => {
    const rows = await dbQuery(
      `SELECT d.*, u.rahim_id, u.account_status FROM deletion_requests d JOIN users u ON u.id = d.user_id ORDER BY d.created_at DESC LIMIT 40`
    );
    res.json({ deletionRequests: rows.rows });
  });

  router.post('/deletion-requests/:id/process', requireAdminSession, requirePermission('ADMIN_DELETION_PROCESS'), async (req: AdminRequest, res) => {
    const reqId = req.params.id;
    const notes = String(req.body?.notes || '').trim() || 'Compte protégé à vie contre toute suppression.';
    const now = new Date().toISOString();

    await dbQuery(
      `UPDATE deletion_requests SET status = 'REJECTED_RETENTION', processed_by_admin_id = $1, notes = $2, processed_at = $3 WHERE id = $4`,
      [req.admin!.id, notes, now, reqId]
    );

    res.json({ ok: true, enforcedLifetimeProtection: true });
  });

  // 8. RAHIM VERIFY Manual Queue & Decisions
  router.get('/verify/queue', requireAdminSession, requirePermission('ADMIN_VERIFY_KYC'), async (_req, res) => {
    const rows = await dbQuery(
      `SELECT k.*, u.first_name, u.last_name, u.phone, u.city, u.kyc_status AS user_kyc_status
       FROM kyc_verifications k JOIN users u ON u.id = k.user_id
       ORDER BY k.created_at DESC LIMIT 60`
    );
    res.json({ verifications: rows.rows });
  });

  router.post('/verify/:id/decision', requireAdminSession, requirePermission('ADMIN_VERIFY_KYC'), async (req: AdminRequest, res) => {
    const verId = req.params.id;
    const decision = String(req.body?.decision || '');
    const notes = String(req.body?.notes || '').trim();
    if (!['VERIFIE', 'REFUSE', 'EXAMEN_MANUEL'].includes(decision)) {
      res.status(400).json({ error: 'Statut RAHIM VERIFY invalide.' });
      return;
    }

    const verRes = await dbQuery<{ user_id: string }>(`SELECT user_id FROM kyc_verifications WHERE id = $1 LIMIT 1`, [verId]);
    if (verRes.rows.length === 0) {
      res.status(404).json({ error: 'Dossier introuvable.' });
      return;
    }
    const userId = verRes.rows[0].user_id;
    const now = new Date().toISOString();

    await withDbTransaction(async (tx) => {
      await tx.query(
        `UPDATE kyc_verifications SET decision = $1, reviewed_by_admin_id = $2, review_notes = $3, updated_at = $4 WHERE id = $5`,
        [decision, req.admin!.id, notes, now, verId]
      );
      await tx.query(
        `UPDATE users SET kyc_status = $1, kyc_level = $2, updated_at = $3 WHERE id = $4`,
        [decision, decision === 'VERIFIE' ? 2 : 1, now, userId]
      );
      if (decision === 'VERIFIE') {
        await tx.query(
          `UPDATE wallets SET daily_limit = 500000, monthly_limit = 2000000, updated_at = $1 WHERE user_id = $2`,
          [now, userId]
        );
      }
    });

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: `RAHIM_VERIFY_${decision}`,
      targetType: 'kyc_verifications',
      targetId: verId,
      details: notes || `Décision manuelle ${decision} sur dossier ${verId}.`,
      severity: 'WARNING',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // 9. Financial Control, Double-Entry Ledger & Dual-Approval Adjustments
  router.get('/finance/overview', requireAdminSession, requirePermission('ADMIN_FINANCE_VIEW'), async (_req, res) => {
    const [wallets, transactions, ledger, adjustments] = await Promise.all([
      dbQuery(
        `SELECT w.*, u.rahim_id, u.first_name, u.last_name FROM wallets w JOIN users u ON u.id = w.user_id ORDER BY w.updated_at DESC LIMIT 60`
      ),
      dbQuery(`SELECT * FROM transactions ORDER BY created_at DESC LIMIT 80`),
      dbQuery(`SELECT * FROM ledger_entries ORDER BY created_at DESC LIMIT 80`),
      dbQuery(`SELECT * FROM financial_adjustments ORDER BY created_at DESC LIMIT 40`),
    ]);

    res.json({
      wallets: wallets.rows,
      transactions: transactions.rows,
      ledgerEntries: ledger.rows,
      adjustments: adjustments.rows,
    });
  });

  router.post('/finance/transactions/:id/flag', requireAdminSession, requirePermission('ADMIN_FINANCE_VIEW'), async (req: AdminRequest, res) => {
    const txId = req.params.id;
    const flagged = Boolean(req.body?.flagged);
    const reason = String(req.body?.reason || '').trim();
    await dbQuery(
      `UPDATE transactions SET flagged_suspicious = $1, flag_reason = $2, reviewed_by = $3 WHERE id = $4`,
      [flagged ? 1 : 0, reason, req.admin!.id, txId]
    );
    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: flagged ? 'TX_FLAGGED_AML' : 'TX_UNFLAGGED_AML',
      targetType: 'transactions',
      targetId: txId,
      details: reason || 'Revue LBC/FT effectuée.',
      severity: flagged ? 'WARNING' : 'INFO',
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  });

  // Step 1 of Dual Control: Request Refund / Balanced Accounting Adjustment
  router.post('/finance/adjustments', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    const targetUserId = String(req.body?.targetUserId || '').trim();
    const adjustmentType = String(req.body?.adjustmentType || 'REFUND');
    const amount = Math.round(Number(req.body?.amount || 0));
    const reason = String(req.body?.reason || '').trim();

    if (!targetUserId || !['REFUND', 'CREDIT_CORRECTION', 'DEBIT_CORRECTION'].includes(adjustmentType)) {
      res.status(400).json({ error: 'Paramètres d’ajustement invalides.' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || reason.length < 5) {
      res.status(400).json({ error: 'Montant positif et motif détaillé (5+ caractères) obligatoires.' });
      return;
    }

    const id = `adj_${crypto.randomBytes(6).toString('hex')}`;
    const reference = `ADJ-${Date.now().toString().slice(-8)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();

    await dbQuery(
      `INSERT INTO financial_adjustments (id, target_user_id, adjustment_type, amount, reason, reference, status, requested_by_admin_id, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'PENDING_SECOND_APPROVAL', $7, $8)`,
      [id, targetUserId, adjustmentType, amount, reason, reference, req.admin!.id, now]
    );

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'ADJUSTMENT_REQUESTED',
      targetType: 'financial_adjustments',
      targetId: id,
      details: `Demande ${adjustmentType} de ${amount} FCFA pour ${targetUserId} : ${reason}`,
      severity: 'CRITICAL',
      ipAddress: getClientIp(req),
    });

    res.json({ id, reference, status: 'PENDING_SECOND_APPROVAL' });
  });

  // Step 2 of Dual Control: Second Admin Approves -> Balanced Double-Entry Ledger Write
  router.post('/finance/adjustments/:id/resolve', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    const adjId = req.params.id;
    const approve = Boolean(req.body?.approve);
    const now = new Date().toISOString();

    try {
      await withDbTransaction(async (tx) => {
        const adjRes = await tx.query<{
          id: string;
          target_user_id: string;
          adjustment_type: string;
          amount: number;
          reason: string;
          reference: string;
          status: string;
          requested_by_admin_id: string;
        }>(`SELECT * FROM financial_adjustments WHERE id = $1 LIMIT 1`, [adjId]);

        if (adjRes.rows.length === 0) throw new Error('Ajustement introuvable.');
        const adj = adjRes.rows[0];
        if (adj.status !== 'PENDING_SECOND_APPROVAL') {
          throw new Error('Cet ajustement a déjà été traité.');
        }
        if (approve && adj.requested_by_admin_id === req.admin!.id) {
          throw new Error('Double contrôle requis : un second administrateur différent doit approuver cette opération.');
        }

        if (!approve) {
          await tx.query(
            `UPDATE financial_adjustments SET status = 'REJECTED', approved_by_admin_id = $1, resolved_at = $2 WHERE id = $3`,
            [req.admin!.id, now, adjId]
          );
          return;
        }

        const wRes = await tx.query<{ available_balance: number }>(
          `SELECT available_balance FROM wallets WHERE user_id = $1 LIMIT 1`,
          [adj.target_user_id]
        );
        if (wRes.rows.length === 0) throw new Error('Portefeuille cible introuvable.');
        const currentBal = Number(wRes.rows[0].available_balance);
        const amt = Number(adj.amount);

        const isCredit = adj.adjustment_type === 'REFUND' || adj.adjustment_type === 'CREDIT_CORRECTION';
        if (!isCredit && currentBal < amt) {
          throw new Error('Solde disponible insuffisant pour cette correction débitrice.');
        }

        const nextBal = isCredit ? currentBal + amt : currentBal - amt;
        await tx.query(
          `UPDATE wallets SET available_balance = $1, updated_at = $2 WHERE user_id = $3`,
          [nextBal, now, adj.target_user_id]
        );

        // Balanced Double-Entry Accounting (DEBIT + CREDIT)
        const e1 = `ldg_${crypto.randomBytes(6).toString('hex')}`;
        const e2 = `ldg_${crypto.randomBytes(6).toString('hex')}`;
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'XOF', $7, $8, $9)`,
          [
            e1,
            adj.reference,
            adj.target_user_id,
            'USER_MAIN',
            isCredit ? 'CREDIT' : 'DEBIT',
            amt,
            `${adj.adjustment_type} : ${adj.reason}`,
            req.admin!.id,
            now,
          ]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'XOF', $7, $8, $9)`,
          [
            e2,
            adj.reference,
            adj.target_user_id,
            'ADJUSTMENT_CONTRA',
            isCredit ? 'DEBIT' : 'CREDIT',
            amt,
            `Contrepartie ${adj.adjustment_type} : ${adj.reason}`,
            req.admin!.id,
            now,
          ]
        );

        await tx.query(
          `UPDATE financial_adjustments SET status = 'APPROVED_EXECUTED', approved_by_admin_id = $1, resolved_at = $2 WHERE id = $3`,
          [req.admin!.id, now, adjId]
        );
      });

      await writeAuditLog({
        actorType: 'ADMIN',
        actorId: req.admin!.id,
        actorLabel: req.admin!.username,
        action: approve ? 'ADJUSTMENT_APPROVED_EXECUTED' : 'ADJUSTMENT_REJECTED',
        targetType: 'financial_adjustments',
        targetId: adjId,
        details: approve ? 'Seconde approbation accordée — écritures comptables équilibrées inscrites.' : 'Demande rejetée.',
        severity: 'CRITICAL',
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur résolution ajustement.' });
    }
  });

  // 10. System Config & History (SUPER_ADMIN only)
  router.get('/config', requireAdminSession, requirePermission('ADMIN_FINANCE_VIEW'), async (_req, res) => {
    const [cfg, hist] = await Promise.all([
      dbQuery(`SELECT * FROM system_configs WHERE id = 'active' LIMIT 1`),
      dbQuery(`SELECT * FROM config_history ORDER BY created_at DESC LIMIT 30`),
    ]);
    res.json({ config: cfg.rows[0] || null, history: hist.rows });
  });

  router.put('/config', requireAdminSession, requirePermission('ADMIN_CONFIG_EDIT'), async (req: AdminRequest, res) => {
    const now = new Date().toISOString();
    const reason = String(req.body?.reason || 'Mise à jour tarifaire et limites').trim();
    const payload = {
      transfer_fee_pct: Number(req.body?.transfer_fee_pct ?? 1.0),
      pispi_fee_fixed: Math.round(Number(req.body?.pispi_fee_fixed ?? 150)),
      bill_fee_fixed: Math.round(Number(req.body?.bill_fee_fixed ?? 100)),
      daily_transfer_limit: Math.round(Number(req.body?.daily_transfer_limit ?? 200000)),
      monthly_transfer_limit: Math.round(Number(req.body?.monthly_transfer_limit ?? 1000000)),
      withdrawal_limit: Math.round(Number(req.body?.withdrawal_limit ?? 500000)),
      payment_limit: Math.round(Number(req.body?.payment_limit ?? 500000)),
      auto_kyc_max_risk_score: Math.round(Number(req.body?.auto_kyc_max_risk_score ?? 30)),
      service_status_json: JSON.stringify(req.body?.services || { transfers: true, pispi: true, bills: true, vault: true, cards: false }),
    };

    await withDbTransaction(async (tx) => {
      await tx.query(
        `UPDATE system_configs SET
          transfer_fee_pct = $1, pispi_fee_fixed = $2, bill_fee_fixed = $3,
          daily_transfer_limit = $4, monthly_transfer_limit = $5, withdrawal_limit = $6,
          payment_limit = $7, auto_kyc_max_risk_score = $8, service_status_json = $9,
          updated_by = $10, updated_at = $11
         WHERE id = 'active'`,
        [
          payload.transfer_fee_pct,
          payload.pispi_fee_fixed,
          payload.bill_fee_fixed,
          payload.daily_transfer_limit,
          payload.monthly_transfer_limit,
          payload.withdrawal_limit,
          payload.payment_limit,
          payload.auto_kyc_max_risk_score,
          payload.service_status_json,
          req.admin!.username,
          now,
        ]
      );

      await tx.query(
        `INSERT INTO config_history (id, changed_by_admin_id, changed_by_username, changes_json, reason, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [`cfg_${crypto.randomBytes(6).toString('hex')}`, req.admin!.id, req.admin!.username, JSON.stringify(payload), reason, now]
      );
    });

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'SYSTEM_CONFIG_CHANGED',
      targetType: 'system_configs',
      targetId: 'active',
      details: reason,
      severity: 'CRITICAL',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // 11. Support Tickets
  router.get('/tickets', requireAdminSession, requirePermission('ADMIN_TICKETS'), async (_req, res) => {
    const rows = await dbQuery(`SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 60`);
    res.json({ tickets: rows.rows });
  });

  router.patch('/tickets/:id', requireAdminSession, requirePermission('ADMIN_TICKETS'), async (req: AdminRequest, res) => {
    const status = String(req.body?.status || 'IN_REVIEW');
    const adminResponse = String(req.body?.adminResponse || '').trim();
    const now = new Date().toISOString();
    await dbQuery(
      `UPDATE support_tickets SET status = $1, admin_response = $2, assigned_admin_id = $3, updated_at = $4 WHERE id = $5`,
      [status, adminResponse, req.admin!.id, now, req.params.id]
    );
    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'TICKET_UPDATED',
      targetType: 'support_tickets',
      targetId: req.params.id,
      details: `Statut=${status}`,
      severity: 'INFO',
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  });

  // 12. Audit Logs & Backup Snapshot
  router.get('/audit-logs', requireAdminSession, requirePermission('ADMIN_AUDIT_LOGS'), async (_req, res) => {
    const logs = await dbQuery(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 120`);
    res.json({ auditLogs: logs.rows });
  });

  router.get('/backup/snapshot', requireAdminSession, requirePermission('ADMIN_MANAGE_TEAM'), async (req: AdminRequest, res) => {
    const [users, wallets, txs, ledger, configs] = await Promise.all([
      dbQuery(`SELECT id, rahim_id, rahim_tag, kyc_status, kyc_level, account_status, created_at FROM users`),
      dbQuery(`SELECT * FROM wallets`),
      dbQuery(`SELECT * FROM transactions`),
      dbQuery(`SELECT * FROM ledger_entries`),
      dbQuery(`SELECT * FROM system_configs`),
    ]);

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'SYSTEM_BACKUP_EXPORTED',
      targetType: 'database',
      targetId: getDbDriver(),
      details: 'Export JSON de sauvegarde comptable généré par Super Administrateur.',
      severity: 'CRITICAL',
      ipAddress: getClientIp(req),
    });

    res.json({
      exportedAt: new Date().toISOString(),
      driver: getDbDriver(),
      counts: {
        users: users.rows.length,
        wallets: wallets.rows.length,
        transactions: txs.rows.length,
        ledgerEntries: ledger.rows.length,
      },
      data: {
        users: users.rows,
        wallets: wallets.rows,
        transactions: txs.rows,
        ledgerEntries: ledger.rows,
        configs: configs.rows,
      },
    });
  });

  // 13. Admin Virtual Card Management (Tokenized — NEVER accepts or stores raw PAN/CVV)
  router.get('/cards', requireAdminSession, requirePermission('ADMIN_MANAGE_CARDS'), async (_req, res) => {
    const [cardsRes, cardTxsRes] = await Promise.all([
      dbQuery(
        `SELECT c.*, u.rahim_id, u.first_name, u.last_name, u.kyc_status, u.kyc_level, u.account_status
         FROM virtual_cards c JOIN users u ON u.id = c.user_id
         ORDER BY c.updated_at DESC LIMIT 100`
      ),
      dbQuery(
        `SELECT t.*, u.rahim_id FROM transactions t JOIN users u ON u.id = t.user_id
         WHERE t.tx_type IN ('card_topup', 'card_payment')
         ORDER BY t.created_at DESC LIMIT 60`
      ),
    ]);
    res.json({ cards: cardsRes.rows, cardTransactions: cardTxsRes.rows });
  });

  router.post('/cards/assign', requireAdminSession, requirePermission('ADMIN_MANAGE_CARDS'), async (req: AdminRequest, res) => {
    // PCI-DSS guardrail: never accept full PAN or CVV
    if (req.body?.pan !== undefined || req.body?.cardNumber !== undefined || req.body?.cvv !== undefined || req.body?.cvc !== undefined) {
      res.status(400).json({
        error: 'Conformité PCI-DSS : ne saisissez jamais un numéro PAN complet ou un CVV. Utilisez uniquement la référence tokenisée de l’émetteur et les 4 derniers chiffres.',
      });
      return;
    }

    const userId = String(req.body?.userId || '').trim();
    const cardId = String(req.body?.cardId || '').trim();
    const cardType = String(req.body?.cardType || 'virtual_uemoa_visa');
    const partnerBank = String(req.body?.partnerBank || 'Banque Émettrice UEMOA').trim().slice(0, 80);
    const last4 = String(req.body?.last4 || '').trim();
    const expiryLabel = String(req.body?.expiryLabel || '').trim().slice(0, 12);
    const issuerCardToken = String(req.body?.issuerCardToken || '').trim().slice(0, 80);
    const dailyLimit = Math.min(2000000, Math.max(25000, Math.round(Number(req.body?.dailyLimit || 250000))));
    const monthlyLimit = Math.min(5000000, Math.max(dailyLimit, Math.round(Number(req.body?.monthlyLimit || 1500000))));
    const notes = String(req.body?.notes || '').trim().slice(0, 240);

    if (!userId || !/^\d{4}$/.test(last4)) {
      res.status(400).json({ error: 'Utilisateur et 4 derniers chiffres valides (ex: 4829) requis.' });
      return;
    }
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiryLabel)) {
      res.status(400).json({ error: 'Date d’expiration invalide (format MM/AA requis).' });
      return;
    }
    if (issuerCardToken.length < 8) {
      res.status(400).json({ error: 'Référence tokenisée de l’émetteur requise (8 caractères minimum).' });
      return;
    }

    const uCheck = await dbQuery<{ id: string }>(`SELECT id FROM users WHERE id = $1 LIMIT 1`, [userId]);
    if (uCheck.rows.length === 0) {
      res.status(404).json({ error: 'Utilisateur cible introuvable.' });
      return;
    }

    const maskedPan = `•••• •••• •••• ${last4}`;
    const now = new Date().toISOString();
    let targetCardId = cardId;

    await withDbTransaction(async (tx) => {
      if (targetCardId) {
        await tx.query(
          `UPDATE virtual_cards SET
            card_type = $1, partner_bank = $2, status = 'active_partner',
            masked_pan = $3, issuer_card_token = $4, expiry_label = $5,
            daily_limit = $6, monthly_limit = $7, is_frozen = 0, kyc_verified = 1,
            issued_by_admin_id = $8, notes = $9, updated_at = $10
           WHERE id = $11 AND user_id = $12`,
          [cardType, partnerBank, maskedPan, issuerCardToken, expiryLabel, dailyLimit, monthlyLimit, req.admin!.id, notes, now, targetCardId, userId]
        );
      } else {
        targetCardId = `crd_${crypto.randomBytes(6).toString('hex')}`;
        await tx.query(
          `INSERT INTO virtual_cards (id, user_id, card_type, partner_bank, status, masked_pan, issuer_card_token, expiry_label, card_balance, sandbox_card_balance, daily_limit, monthly_limit, is_frozen, kyc_verified, issued_by_admin_id, notes, created_at, updated_at)
           VALUES ($1, $2, $3, $4, 'active_partner', $5, $6, $7, 0, 0, $8, $9, 0, 1, $10, $11, $12, $12)`,
          [targetCardId, userId, cardType, partnerBank, maskedPan, issuerCardToken, expiryLabel, dailyLimit, monthlyLimit, req.admin!.id, notes, now]
        );
      }

      await tx.query(
        `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
         VALUES ($1, $2, 'Carte RAHIM activée', $3, 'system', 0, $4)`,
        [
          `ntf_${crypto.randomBytes(6).toString('hex')}`,
          userId,
          `Votre carte ${maskedPan} (${partnerBank}) a été activée et liée à votre compte. Vous pouvez maintenant la recharger.`,
          now,
        ]
      );
    });

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'CARD_PARTNER_ASSIGNED',
      targetType: 'virtual_cards',
      targetId: targetCardId,
      details: `Carte ${maskedPan} (token ${issuerCardToken.slice(0, 6)}...) attribuée à ${userId}.`,
      severity: 'CRITICAL',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, id: targetCardId });
  });

  router.patch('/cards/:id', requireAdminSession, requirePermission('ADMIN_MANAGE_CARDS'), async (req: AdminRequest, res) => {
    const cardId = req.params.id;
    const status = req.body?.status ? String(req.body.status) : undefined;
    const dailyLimit = req.body?.dailyLimit !== undefined ? Math.round(Number(req.body.dailyLimit)) : undefined;
    const monthlyLimit = req.body?.monthlyLimit !== undefined ? Math.round(Number(req.body.monthlyLimit)) : undefined;
    const isFrozen = typeof req.body?.isFrozen === 'boolean' ? (req.body.isFrozen ? 1 : 0) : undefined;
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 240) : undefined;
    const reason = String(req.body?.reason || 'Mise à jour carte par administration').trim();

    if (status && !['kyc_required', 'awaiting_issuer', 'active_partner', 'suspended', 'disabled'].includes(status)) {
      res.status(400).json({ error: 'Statut carte invalide.' });
      return;
    }

    const prevRes = await dbQuery<{
      user_id: string;
      status: string;
      daily_limit: number;
      monthly_limit: number;
      is_frozen: number;
      notes: string;
      masked_pan: string;
    }>(`SELECT * FROM virtual_cards WHERE id = $1 LIMIT 1`, [cardId]);
    if (prevRes.rows.length === 0) {
      res.status(404).json({ error: 'Carte introuvable.' });
      return;
    }
    const prev = prevRes.rows[0];
    const now = new Date().toISOString();

    const nextStatus = status || prev.status;
    const nextDaily = dailyLimit ?? Number(prev.daily_limit);
    const nextMonthly = monthlyLimit ?? Number(prev.monthly_limit);
    const nextFrozen = isFrozen ?? Number(prev.is_frozen);
    const nextNotes = notes ?? prev.notes;

    await dbQuery(
      `UPDATE virtual_cards SET status = $1, daily_limit = $2, monthly_limit = $3, is_frozen = $4, notes = $5, updated_at = $6 WHERE id = $7`,
      [nextStatus, nextDaily, nextMonthly, nextFrozen, nextNotes, now, cardId]
    );

    await dbQuery(
      `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
       VALUES ($1, $2, 'Mise à jour de votre carte', $3, 'security', 0, $4)`,
      [
        `ntf_${crypto.randomBytes(6).toString('hex')}`,
        prev.user_id,
        `Carte ${prev.masked_pan} — Statut : ${nextStatus}. Motif : ${reason}.`,
        now,
      ]
    );

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'CARD_ADMIN_UPDATED',
      targetType: 'virtual_cards',
      targetId: cardId,
      details: `Statut=${nextStatus}, PlafondJ=${nextDaily}, Gel=${nextFrozen}. Motif : ${reason}`,
      severity: nextStatus === 'suspended' || nextStatus === 'disabled' ? 'WARNING' : 'INFO',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // 14. Admin IBAN Management & Audit History
  router.get('/ibans', requireAdminSession, requirePermission('ADMIN_MANAGE_IBANS'), async (_req, res) => {
    const [ibansRes, histRes] = await Promise.all([
      dbQuery(
        `SELECT i.*, u.rahim_id, u.first_name, u.last_name, u.kyc_status, u.account_status
         FROM user_ibans i JOIN users u ON u.id = i.user_id
         ORDER BY i.updated_at DESC LIMIT 100`
      ),
      dbQuery(`SELECT * FROM iban_history ORDER BY created_at DESC LIMIT 80`),
    ]);
    res.json({ ibans: ibansRes.rows, ibanHistory: histRes.rows });
  });

  router.post('/ibans', requireAdminSession, requirePermission('ADMIN_MANAGE_IBANS'), async (req: AdminRequest, res) => {
    const userId = String(req.body?.userId || '').trim();
    const rawIban = String(req.body?.iban || '').trim();
    const bic = String(req.body?.bic || '').trim().toUpperCase().slice(0, 16);
    const bankNameInput = String(req.body?.bankName || '').trim().slice(0, 100);
    const accountHolder = String(req.body?.accountHolder || '').trim().slice(0, 100);
    const status = String(req.body?.status || 'VERIFIED');
    const notes = String(req.body?.notes || '').trim().slice(0, 240);

    const check = validateUemoaIban(rawIban);
    if (!check.valid) {
      res.status(400).json({ error: check.error || 'Format IBAN UEMOA invalide.' });
      return;
    }
    if (!['PENDING_VERIFICATION', 'VERIFIED', 'SUSPENDED'].includes(status)) {
      res.status(400).json({ error: 'Statut IBAN invalide.' });
      return;
    }

    const uRes = await dbQuery<{ id: string; first_name: string; last_name: string }>(
      `SELECT id, first_name, last_name FROM users WHERE id = $1 LIMIT 1`,
      [userId]
    );
    if (uRes.rows.length === 0) {
      res.status(404).json({ error: 'Utilisateur cible introuvable.' });
      return;
    }

    const existingForIban = await dbQuery<{ id: string }>(`SELECT id FROM user_ibans WHERE iban = $1 LIMIT 1`, [check.formatted]);
    if (existingForIban.rows.length > 0) {
      res.status(409).json({ error: 'Cet IBAN est déjà associé à un autre compte.' });
      return;
    }

    const existingForUser = await dbQuery<{ id: string }>(`SELECT id FROM user_ibans WHERE user_id = $1 LIMIT 1`, [userId]);
    if (existingForUser.rows.length > 0) {
      res.status(409).json({ error: 'Cet utilisateur possède déjà un IBAN attribué. Modifiez l’association existante pour conserver la traçabilité.' });
      return;
    }

    const inst = UEMOA_INSTITUTIONS.find((i) => i.code === check.bankCode);
    const bankName = bankNameInput || inst?.name || 'Banque Partenaire UEMOA';
    const holder = accountHolder || `${uRes.rows[0].first_name} ${uRes.rows[0].last_name}`.trim();
    const id = `ibn_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();

    await withDbTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO user_ibans (id, user_id, iban, bic, bank_code, bank_name, account_holder, status, assigned_by_admin_id, notes, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)`,
        [id, userId, check.formatted, bic || `${check.bankCode}CIAB`, check.bankCode, bankName, holder, status, req.admin!.id, notes, now]
      );

      await tx.query(
        `INSERT INTO iban_history (id, iban_id, user_id, action, previous_iban, new_iban, previous_status, new_status, reason, actor_admin_id, actor_username, created_at)
         VALUES ($1, $2, $3, 'ASSIGNED', '', $4, '', $5, $6, $7, $8, $9)`,
        [
          `ibh_${crypto.randomBytes(6).toString('hex')}`,
          id,
          userId,
          check.formatted,
          status,
          notes || 'Attribution initiale de l’IBAN partenaire',
          req.admin!.id,
          req.admin!.username,
          now,
        ]
      );

      await tx.query(
        `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
         VALUES ($1, $2, 'IBAN associé à votre compte', $3, 'system', 0, $4)`,
        [
          `ntf_${crypto.randomBytes(6).toString('hex')}`,
          userId,
          `Votre IBAN ${check.formatted} (${bankName}) a été associé avec le statut ${status}.`,
          now,
        ]
      );
    });

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'IBAN_ASSIGNED',
      targetType: 'user_ibans',
      targetId: id,
      details: `IBAN ${check.formatted} attribué à ${userId} (${status}).`,
      severity: 'CRITICAL',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, id, iban: check.formatted });
  });

  router.patch('/ibans/:id', requireAdminSession, requirePermission('ADMIN_MANAGE_IBANS'), async (req: AdminRequest, res) => {
    const ibanId = req.params.id;
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 4) {
      res.status(400).json({ error: 'Un motif détaillé (4 caractères min.) est obligatoire pour toute modification IBAN.' });
      return;
    }

    const prevRes = await dbQuery<{
      id: string;
      user_id: string;
      iban: string;
      bic: string;
      bank_code: string;
      bank_name: string;
      account_holder: string;
      status: string;
      notes: string;
    }>(`SELECT * FROM user_ibans WHERE id = $1 LIMIT 1`, [ibanId]);

    if (prevRes.rows.length === 0) {
      res.status(404).json({ error: 'Association IBAN introuvable.' });
      return;
    }
    const prev = prevRes.rows[0];

    let nextIban = prev.iban;
    let nextBankCode = prev.bank_code;
    if (typeof req.body?.iban === 'string' && req.body.iban.trim() && req.body.iban.trim() !== prev.iban) {
      const check = validateUemoaIban(req.body.iban);
      if (!check.valid) {
        res.status(400).json({ error: check.error || 'Nouvel IBAN UEMOA invalide.' });
        return;
      }
      const dup = await dbQuery<{ id: string }>(`SELECT id FROM user_ibans WHERE iban = $1 AND id <> $2 LIMIT 1`, [
        check.formatted,
        ibanId,
      ]);
      if (dup.rows.length > 0) {
        res.status(409).json({ error: 'Cet IBAN est déjà attribué à un autre utilisateur.' });
        return;
      }
      nextIban = check.formatted;
      nextBankCode = check.bankCode;
    }

    const nextStatus = req.body?.status ? String(req.body.status) : prev.status;
    if (!['PENDING_VERIFICATION', 'VERIFIED', 'SUSPENDED'].includes(nextStatus)) {
      res.status(400).json({ error: 'Statut IBAN invalide.' });
      return;
    }

    const nextBic = typeof req.body?.bic === 'string' && req.body.bic.trim() ? req.body.bic.trim().toUpperCase() : prev.bic;
    const nextBankName = typeof req.body?.bankName === 'string' && req.body.bankName.trim() ? req.body.bankName.trim() : prev.bank_name;
    const nextHolder = typeof req.body?.accountHolder === 'string' && req.body.accountHolder.trim() ? req.body.accountHolder.trim() : prev.account_holder;
    const nextNotes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : prev.notes;
    const now = new Date().toISOString();

    await withDbTransaction(async (tx) => {
      await tx.query(
        `UPDATE user_ibans SET iban = $1, bic = $2, bank_code = $3, bank_name = $4, account_holder = $5, status = $6, notes = $7, updated_at = $8 WHERE id = $9`,
        [nextIban, nextBic, nextBankCode, nextBankName, nextHolder, nextStatus, nextNotes, now, ibanId]
      );

      await tx.query(
        `INSERT INTO iban_history (id, iban_id, user_id, action, previous_iban, new_iban, previous_status, new_status, reason, actor_admin_id, actor_username, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          `ibh_${crypto.randomBytes(6).toString('hex')}`,
          ibanId,
          prev.user_id,
          nextStatus === 'SUSPENDED' ? 'SUSPENDED' : prev.iban !== nextIban ? 'REASSIGNED' : 'STATUS_UPDATED',
          prev.iban,
          nextIban,
          prev.status,
          nextStatus,
          reason,
          req.admin!.id,
          req.admin!.username,
          now,
        ]
      );

      await tx.query(
        `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
         VALUES ($1, $2, 'Modification de votre IBAN', $3, 'security', 0, $4)`,
        [
          `ntf_${crypto.randomBytes(6).toString('hex')}`,
          prev.user_id,
          `IBAN ${nextIban} — Statut : ${nextStatus}. Motif : ${reason}.`,
          now,
        ]
      );
    });

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'IBAN_MODIFIED',
      targetType: 'user_ibans',
      targetId: ibanId,
      details: `${prev.iban} (${prev.status}) -> ${nextIban} (${nextStatus}). Motif : ${reason}`,
      severity: 'CRITICAL',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // 15. CENTRE DE GESTION FINANCIÈRE (Soldes, Recharges Orange Money/Wave, Retraits & Réconciliation)
  router.get('/finance-center/overview', requireAdminSession, requirePermission('ADMIN_FINANCE_VIEW'), async (req: AdminRequest, res) => {
    const q = String(req.query?.q || '').trim().toLowerCase();
    const canViewPii = req.adminPermissions!.includes('ADMIN_VIEW_PII');

    const [usersRes, opsRes, depsRes, wdrsRes, ledgerSum, cfgRes, walletsSum] = await Promise.all([
      dbQuery<Record<string, unknown>>(
        `SELECT u.id, u.rahim_id, u.rahim_tag, u.first_name, u.last_name, u.phone, u.email, u.kyc_status, u.account_status,
                w.available_balance, w.vault_balance, w.sandbox_balance, w.sandbox_vault_balance, w.status AS wallet_status
         FROM users u LEFT JOIN wallets w ON w.user_id = u.id
         ORDER BY u.created_at DESC LIMIT 120`
      ),
      dbQuery<Record<string, unknown>>(
        `SELECT b.*, u.rahim_id, u.first_name, u.last_name, u.phone, u.email,
                ra.username AS requested_by_username, aa.username AS approved_by_username
         FROM balance_operations b
         JOIN users u ON u.id = b.user_id
         LEFT JOIN admin_users ra ON ra.id = b.requested_by_admin_id
         LEFT JOIN admin_users aa ON aa.id = b.approved_by_admin_id
         ORDER BY b.created_at DESC LIMIT 120`
      ),
      dbQuery<Record<string, unknown>>(
        `SELECT d.*, u.rahim_id, u.first_name, u.last_name, u.phone, u.email,
                ra.username AS reviewed_by_username
         FROM deposit_requests d
         JOIN users u ON u.id = d.user_id
         LEFT JOIN admin_users ra ON ra.id = d.reviewed_by_admin_id
         ORDER BY d.created_at DESC LIMIT 120`
      ),
      dbQuery<Record<string, unknown>>(
        `SELECT w.*, u.rahim_id, u.first_name, u.last_name, u.phone, u.email,
                ra.username AS reviewed_by_username
         FROM withdrawal_requests w
         JOIN users u ON u.id = w.user_id
         LEFT JOIN admin_users ra ON ra.id = w.reviewed_by_admin_id
         ORDER BY w.created_at DESC LIMIT 120`
      ),
      dbQuery<{ entry_type: string; total: number }>(
        `SELECT entry_type, COALESCE(SUM(amount), 0) AS total FROM ledger_entries GROUP BY entry_type`
      ),
      dbQuery<{ orange_money_receiver: string; wave_payment_url: string; wave_link_verified: number }>(
        `SELECT orange_money_receiver, wave_payment_url, wave_link_verified FROM system_configs WHERE id = 'active' LIMIT 1`
      ),
      dbQuery<{
        avail: number;
        vault: number;
        s_avail: number;
        s_vault: number;
      }>(
        `SELECT COALESCE(SUM(available_balance), 0) AS avail,
                COALESCE(SUM(vault_balance), 0) AS vault,
                COALESCE(SUM(sandbox_balance), 0) AS s_avail,
                COALESCE(SUM(sandbox_vault_balance), 0) AS s_vault
         FROM wallets`
      ),
    ]);

    const filteredUsers = usersRes.rows
      .filter((u) => {
        if (!q) return true;
        const hay = `${u.rahim_id} ${u.first_name} ${u.last_name} ${u.phone} ${u.email} ${u.rahim_tag}`.toLowerCase();
        return hay.includes(q);
      })
      .map((u) => ({
        ...u,
        phone: canViewPii ? u.phone : maskPhone(String(u.phone || '')),
        email: canViewPii ? u.email : maskEmail(String(u.email || '')),
      }));

    const debits = Number(ledgerSum.rows.find((r) => r.entry_type === 'DEBIT')?.total ?? 0);
    const credits = Number(ledgerSum.rows.find((r) => r.entry_type === 'CREDIT')?.total ?? 0);
    const cfgRow = cfgRes.rows[0];
    const omReceiver = String(cfgRow?.orange_money_receiver || DEFAULT_ORANGE_MONEY_RECEIVER);
    const waveUrl = String(cfgRow?.wave_payment_url || DEFAULT_WAVE_PAYMENT_URL);
    const waveLinkVerified = Number(cfgRow?.wave_link_verified ?? 0) === 1;

    const totalValidatedDeposits = depsRes.rows
      .filter((d) => d.status === 'VALIDE')
      .reduce((acc, d) => acc + Number(d.amount || 0), 0);
    const totalPendingDeposits = depsRes.rows
      .filter((d) => d.status === 'EN_ATTENTE' || d.status === 'EN_VERIFICATION')
      .reduce((acc, d) => acc + Number(d.amount || 0), 0);
    const totalPaidWithdrawals = wdrsRes.rows
      .filter((w) => w.status === 'PAYE')
      .reduce((acc, w) => acc + Number(w.amount || 0), 0);
    const totalReservedWithdrawals = wdrsRes.rows
      .filter((w) => w.status === 'EN_ATTENTE' || w.status === 'EN_VERIFICATION')
      .reduce((acc, w) => acc + Number(w.amount || 0), 0);
    const executedOps = opsRes.rows.filter((o) => o.status === 'EXECUTED');
    const totalRealCreditsAdmin = executedOps
      .filter((o) => o.environment === 'production' && o.direction === 'CREDIT')
      .reduce((acc, o) => acc + Number(o.amount || 0), 0);
    const totalRealDebitsAdmin = executedOps
      .filter((o) => o.environment === 'production' && o.direction === 'DEBIT')
      .reduce((acc, o) => acc + Number(o.amount || 0), 0);
    const totalSandboxAdjustmentsAdmin = executedOps
      .filter((o) => o.environment === 'sandbox')
      .reduce((acc, o) => acc + Number(o.amount || 0), 0);

    res.json({
      users: filteredUsers,
      balanceOperations: opsRes.rows,
      depositRequests: depsRes.rows,
      withdrawalRequests: wdrsRes.rows,
      channels: {
        orangeMoney: getOrangeMoneyConnectorStatus(omReceiver),
        wave: getWaveConnectorStatus(waveUrl, waveLinkVerified),
        orangeMoneyReceiver: omReceiver,
        wavePaymentUrl: waveUrl,
        waveLinkVerified,
      },
      reconciliation: {
        totalUserRealAvailable: Number(walletsSum.rows[0]?.avail ?? 0),
        totalUserRealVault: Number(walletsSum.rows[0]?.vault ?? 0),
        totalUserSandbox: Number(walletsSum.rows[0]?.s_avail ?? 0) + Number(walletsSum.rows[0]?.s_vault ?? 0),
        totalValidatedDeposits,
        totalPendingDeposits,
        totalPaidWithdrawals,
        totalReservedWithdrawals,
        totalRealCreditsAdmin,
        totalRealDebitsAdmin,
        totalSandboxAdjustmentsAdmin,
        ledgerDebits: debits,
        ledgerCredits: credits,
        ledgerBalanced: debits === credits,
      },
    });
  });

  function getFundCategoryContraAccount(fundCategory: string): string {
    if (fundCategory === 'AJUSTEMENT_TEST') return 'SANDBOX_CONTRA';
    if (fundCategory === 'CREDIT_COMMERCIAL') return 'MARKETING_PROMO_BUDGET';
    if (fundCategory === 'CORRECTION_ECRITURE') return 'LEDGER_CORRECTION_CONTRA';
    return 'TREASURY_REAL_FUNDING';
  }

  // Execute or queue a manual balance operation (Credit / Debit) with mandatory reason, unique ref & double-entry ledger
  router.post('/finance-center/balance-operations', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    try {
      const userId = String(req.body?.userId || '').trim();
      const direction = String(req.body?.direction || '').toUpperCase();
      const fundCategory = String(req.body?.fundCategory || '').toUpperCase();
      const amount = Math.round(Number(req.body?.amount || 0));
      const reason = String(req.body?.reason || '').trim().slice(0, 280);

      if (!userId || (direction !== 'CREDIT' && direction !== 'DEBIT')) {
        res.status(400).json({ error: 'Utilisateur cible et sens (CREDIT ou DEBIT) requis.' });
        return;
      }
      if (!['FONDS_REELS_RECUS', 'CREDIT_COMMERCIAL', 'AJUSTEMENT_TEST'].includes(fundCategory)) {
        res.status(400).json({ error: 'Catégorie de fonds invalide.' });
        return;
      }
      if (!Number.isFinite(amount) || amount < 100 || amount > 50000000) {
        res.status(400).json({ error: 'Montant invalide (100 à 50 000 000 FCFA).' });
        return;
      }
      if (reason.length < 5) {
        res.status(400).json({ error: 'Motif détaillé obligatoire (5 caractères minimum).' });
        return;
      }

      const environment: 'production' | 'sandbox' = fundCategory === 'AJUSTEMENT_TEST' ? 'sandbox' : 'production';
      // Dual approval mandatory for sensitive real-money operations (>= 50 000 FCFA or any real-money DEBIT)
      const requiresDualApproval = environment === 'production' && (amount >= 50000 || direction === 'DEBIT');

      const id = `bop_${crypto.randomBytes(6).toString('hex')}`;
      const reference = `CGF-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();

      let balanceBefore = 0;
      let balanceAfter = 0;

      await withDbTransaction(async (tx) => {
        const wRes = await tx.query<{ available_balance: number; sandbox_balance: number }>(
          `SELECT available_balance, sandbox_balance FROM wallets WHERE user_id = $1 LIMIT 1`,
          [userId]
        );
        if (wRes.rows.length === 0) throw new Error('Portefeuille client introuvable.');

        balanceBefore =
          environment === 'sandbox'
            ? Number(wRes.rows[0].sandbox_balance || 0)
            : Number(wRes.rows[0].available_balance || 0);

        if (direction === 'DEBIT' && balanceBefore < amount) {
          throw new Error(
            `Solde ${environment === 'sandbox' ? 'Bac à Sable' : 'disponible réel'} insuffisant (${balanceBefore.toLocaleString('fr-FR')} FCFA).`
          );
        }

        if (requiresDualApproval) {
          balanceAfter = direction === 'CREDIT' ? balanceBefore + amount : balanceBefore - amount;
          await tx.query(
            `INSERT INTO balance_operations (id, reference, user_id, direction, fund_category, environment, amount, balance_before, balance_after, reason, requires_dual_approval, status, reversal_of_id, requested_by_admin_id, approved_by_admin_id, created_at, resolved_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, 'PENDING_SECOND_APPROVAL', '', $11, '', $12, '')`,
            [id, reference, userId, direction, fundCategory, environment, amount, balanceBefore, balanceAfter, reason, req.admin!.id, now]
          );
          return;
        }

        balanceAfter = direction === 'CREDIT' ? balanceBefore + amount : balanceBefore - amount;
        if (environment === 'sandbox') {
          await tx.query(`UPDATE wallets SET sandbox_balance = $1, updated_at = $2 WHERE user_id = $3`, [
            balanceAfter,
            now,
            userId,
          ]);
        } else {
          await tx.query(`UPDATE wallets SET available_balance = $1, updated_at = $2 WHERE user_id = $3`, [
            balanceAfter,
            now,
            userId,
          ]);
        }

        await tx.query(
          `INSERT INTO balance_operations (id, reference, user_id, direction, fund_category, environment, amount, balance_before, balance_after, reason, requires_dual_approval, status, reversal_of_id, requested_by_admin_id, approved_by_admin_id, created_at, resolved_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, 'EXECUTED', '', $11, $11, $12, $12)`,
          [id, reference, userId, direction, fundCategory, environment, amount, balanceBefore, balanceAfter, reason, req.admin!.id, now]
        );

        const userAcc = environment === 'sandbox' ? 'SANDBOX_POOL' : 'USER_MAIN';
        const contraAcc = getFundCategoryContraAccount(fundCategory);
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'XOF', $7, $8, $9)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            reference,
            userId,
            userAcc,
            direction,
            amount,
            `[CGF ${fundCategory}] ${reason}`,
            req.admin!.id,
            now,
          ]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'XOF', $7, $8, $9)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            reference,
            userId,
            contraAcc,
            direction === 'CREDIT' ? 'DEBIT' : 'CREDIT',
            amount,
            `Contrepartie [CGF ${fundCategory}] ${reason}`,
            req.admin!.id,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, reviewed_by, created_at)
           VALUES ($1, $2, $3, $4, 'admin_adjustment', $5, $6, $7, $8, 0, $8, 'XOF', $9, $10, 'RAHIM MONEY Centre Financier', $11, $12, $13, 'Administration', 0, '', $14, $15)`,
          [
            `tx_${crypto.randomBytes(6).toString('hex')}`,
            reference,
            `cgf_${id}`,
            userId,
            fundCategory.toLowerCase(),
            environment,
            direction.toLowerCase(),
            amount,
            environment === 'sandbox' ? 'sandbox_settled' : 'completed',
            `${fundCategory} exécuté par ${req.admin!.username}`,
            direction === 'CREDIT' ? 'Crédit Centre Financier' : 'Débit Centre Financier',
            reference,
            reason,
            req.admin!.id,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            userId,
            `${direction === 'CREDIT' ? 'Crédit' : 'Débit'} ${fundCategory === 'AJUSTEMENT_TEST' ? '(Test)' : ''} · ${amount.toLocaleString('fr-FR')} FCFA`,
            `Réf. ${reference} — Motif : ${reason}. Nouveau solde : ${balanceAfter.toLocaleString('fr-FR')} FCFA.`,
            now,
          ]
        );
      });

      await writeAuditLog({
        actorType: 'ADMIN',
        actorId: req.admin!.id,
        actorLabel: req.admin!.username,
        action: requiresDualApproval ? 'CGF_BALANCE_OP_QUEUED' : 'CGF_BALANCE_OP_EXECUTED',
        targetType: 'balance_operations',
        targetId: id,
        details: `${reference} · ${direction} ${amount} FCFA (${fundCategory}/${environment}) · ${reason}`,
        severity: 'CRITICAL',
        ipAddress: getClientIp(req),
      });

      res.json({
        id,
        reference,
        status: requiresDualApproval ? 'PENDING_SECOND_APPROVAL' : 'EXECUTED',
        requiresDualApproval,
        balanceBefore,
        balanceAfter,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur opération financière.' });
    }
  });

  // Second admin approval / rejection for sensitive balance operations
  router.post('/finance-center/balance-operations/:id/resolve', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    const opId = req.params.id;
    const approve = Boolean(req.body?.approve);
    const now = new Date().toISOString();

    try {
      let resultRef = '';
      await withDbTransaction(async (tx) => {
        const opRes = await tx.query<{
          id: string;
          reference: string;
          user_id: string;
          direction: string;
          fund_category: string;
          environment: string;
          amount: number;
          reason: string;
          status: string;
          requested_by_admin_id: string;
        }>(`SELECT * FROM balance_operations WHERE id = $1 LIMIT 1`, [opId]);

        if (opRes.rows.length === 0) throw new Error('Opération financière introuvable.');
        const op = opRes.rows[0];
        resultRef = op.reference;
        if (op.status !== 'PENDING_SECOND_APPROVAL') {
          throw new Error('Cette opération a déjà été traitée.');
        }
        if (approve && op.requested_by_admin_id === req.admin!.id) {
          throw new Error('Double approbation requise : un autre administrateur doit valider cette opération sensible.');
        }

        if (!approve) {
          await tx.query(
            `UPDATE balance_operations SET status = 'REJECTED', approved_by_admin_id = $1, resolved_at = $2 WHERE id = $3`,
            [req.admin!.id, now, opId]
          );
          return;
        }

        const wRes = await tx.query<{ available_balance: number; sandbox_balance: number }>(
          `SELECT available_balance, sandbox_balance FROM wallets WHERE user_id = $1 LIMIT 1`,
          [op.user_id]
        );
        if (wRes.rows.length === 0) throw new Error('Portefeuille client introuvable.');
        const currentBal =
          op.environment === 'sandbox'
            ? Number(wRes.rows[0].sandbox_balance || 0)
            : Number(wRes.rows[0].available_balance || 0);
        const amt = Number(op.amount);

        if (op.direction === 'DEBIT' && currentBal < amt) {
          throw new Error('Solde client insuffisant pour exécuter ce débit.');
        }

        const nextBal = op.direction === 'CREDIT' ? currentBal + amt : currentBal - amt;
        if (op.environment === 'sandbox') {
          await tx.query(`UPDATE wallets SET sandbox_balance = $1, updated_at = $2 WHERE user_id = $3`, [
            nextBal,
            now,
            op.user_id,
          ]);
        } else {
          await tx.query(`UPDATE wallets SET available_balance = $1, updated_at = $2 WHERE user_id = $3`, [
            nextBal,
            now,
            op.user_id,
          ]);
        }

        await tx.query(
          `UPDATE balance_operations
           SET balance_before = $1, balance_after = $2, status = 'EXECUTED', approved_by_admin_id = $3, resolved_at = $4
           WHERE id = $5`,
          [currentBal, nextBal, req.admin!.id, now, opId]
        );

        const userAcc = op.environment === 'sandbox' ? 'SANDBOX_POOL' : 'USER_MAIN';
        const contraAcc = getFundCategoryContraAccount(op.fund_category);
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'XOF', $7, $8, $9)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            op.reference,
            op.user_id,
            userAcc,
            op.direction,
            amt,
            `[CGF ${op.fund_category}] ${op.reason}`,
            req.admin!.id,
            now,
          ]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'XOF', $7, $8, $9)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            op.reference,
            op.user_id,
            contraAcc,
            op.direction === 'CREDIT' ? 'DEBIT' : 'CREDIT',
            amt,
            `Contrepartie [CGF ${op.fund_category}] ${op.reason}`,
            req.admin!.id,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, reviewed_by, created_at)
           VALUES ($1, $2, $3, $4, 'admin_adjustment', $5, $6, $7, $8, 0, $8, 'XOF', $9, $10, 'RAHIM MONEY Centre Financier', $11, $12, $13, 'Administration', 0, '', $14, $15)`,
          [
            `tx_${crypto.randomBytes(6).toString('hex')}`,
            op.reference,
            `cgf_${op.id}`,
            op.user_id,
            op.fund_category.toLowerCase(),
            op.environment,
            op.direction.toLowerCase(),
            amt,
            op.environment === 'sandbox' ? 'sandbox_settled' : 'completed',
            `Validé double contrôle par ${req.admin!.username}`,
            op.direction === 'CREDIT' ? 'Crédit Centre Financier' : 'Débit Centre Financier',
            op.reference,
            op.reason,
            req.admin!.id,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            op.user_id,
            `${op.direction === 'CREDIT' ? 'Crédit' : 'Débit'} validé · ${amt.toLocaleString('fr-FR')} FCFA`,
            `Réf. ${op.reference} — ${op.reason}. Nouveau solde : ${nextBal.toLocaleString('fr-FR')} FCFA.`,
            now,
          ]
        );
      });

      await writeAuditLog({
        actorType: 'ADMIN',
        actorId: req.admin!.id,
        actorLabel: req.admin!.username,
        action: approve ? 'CGF_BALANCE_OP_APPROVED' : 'CGF_BALANCE_OP_REJECTED',
        targetType: 'balance_operations',
        targetId: opId,
        details: `${resultRef} ${approve ? 'approuvée par double contrôle' : 'rejetée'}.`,
        severity: 'CRITICAL',
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur résolution opération.' });
    }
  });

  // Traceable inverse entry (Contre-passation) — NEVER edits or deletes ledger entries
  router.post('/finance-center/balance-operations/:id/reverse', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    const originalId = req.params.id;
    const reason = String(req.body?.reason || '').trim().slice(0, 240);
    if (reason.length < 5) {
      res.status(400).json({ error: 'Un motif de correction détaillé (5+ caractères) est obligatoire.' });
      return;
    }

    try {
      const revId = `bop_${crypto.randomBytes(6).toString('hex')}`;
      const revRef = `REV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();
      let requiresDual = false;

      await withDbTransaction(async (tx) => {
        const origRes = await tx.query<{
          id: string;
          reference: string;
          user_id: string;
          direction: string;
          fund_category: string;
          environment: string;
          amount: number;
          status: string;
        }>(`SELECT * FROM balance_operations WHERE id = $1 LIMIT 1`, [originalId]);

        if (origRes.rows.length === 0) throw new Error('Opération d’origine introuvable.');
        const orig = origRes.rows[0];
        if (orig.status !== 'EXECUTED') {
          throw new Error('Seule une opération exécutée peut être contre-passée.');
        }

        const existingRev = await tx.query<{ id: string }>(
          `SELECT id FROM balance_operations WHERE reversal_of_id = $1 AND status IN ('EXECUTED', 'PENDING_SECOND_APPROVAL') LIMIT 1`,
          [originalId]
        );
        if (existingRev.rows.length > 0) {
          throw new Error('Cette écriture a déjà fait l’objet d’une contre-passation.');
        }

        const inverseDirection = orig.direction === 'CREDIT' ? 'DEBIT' : 'CREDIT';
        const amt = Number(orig.amount);
        requiresDual = orig.environment === 'production' && (amt >= 50000 || inverseDirection === 'DEBIT');

        const wRes = await tx.query<{ available_balance: number; sandbox_balance: number }>(
          `SELECT available_balance, sandbox_balance FROM wallets WHERE user_id = $1 LIMIT 1`,
          [orig.user_id]
        );
        if (wRes.rows.length === 0) throw new Error('Portefeuille client introuvable.');
        const balBefore =
          orig.environment === 'sandbox'
            ? Number(wRes.rows[0].sandbox_balance || 0)
            : Number(wRes.rows[0].available_balance || 0);

        if (inverseDirection === 'DEBIT' && balBefore < amt) {
          throw new Error('Solde insuffisant pour contre-passer ce crédit.');
        }

        const balAfter = inverseDirection === 'CREDIT' ? balBefore + amt : balBefore - amt;
        const fullReason = `Contre-passation de ${orig.reference} : ${reason}`;

        if (requiresDual) {
          await tx.query(
            `INSERT INTO balance_operations (id, reference, user_id, direction, fund_category, environment, amount, balance_before, balance_after, reason, requires_dual_approval, status, reversal_of_id, requested_by_admin_id, approved_by_admin_id, created_at, resolved_at)
             VALUES ($1, $2, $3, $4, 'CORRECTION_ECRITURE', $5, $6, $7, $8, $9, 1, 'PENDING_SECOND_APPROVAL', $10, $11, '', $12, '')`,
            [revId, revRef, orig.user_id, inverseDirection, orig.environment, amt, balBefore, balAfter, fullReason, originalId, req.admin!.id, now]
          );
          return;
        }

        if (orig.environment === 'sandbox') {
          await tx.query(`UPDATE wallets SET sandbox_balance = $1, updated_at = $2 WHERE user_id = $3`, [
            balAfter,
            now,
            orig.user_id,
          ]);
        } else {
          await tx.query(`UPDATE wallets SET available_balance = $1, updated_at = $2 WHERE user_id = $3`, [
            balAfter,
            now,
            orig.user_id,
          ]);
        }

        await tx.query(
          `INSERT INTO balance_operations (id, reference, user_id, direction, fund_category, environment, amount, balance_before, balance_after, reason, requires_dual_approval, status, reversal_of_id, requested_by_admin_id, approved_by_admin_id, created_at, resolved_at)
           VALUES ($1, $2, $3, $4, 'CORRECTION_ECRITURE', $5, $6, $7, $8, $9, 0, 'EXECUTED', $10, $11, $11, $12, $12)`,
          [revId, revRef, orig.user_id, inverseDirection, orig.environment, amt, balBefore, balAfter, fullReason, originalId, req.admin!.id, now]
        );

        const userAcc = orig.environment === 'sandbox' ? 'SANDBOX_POOL' : 'USER_MAIN';
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'XOF', $7, $8, $9)`,
          [`ldg_${crypto.randomBytes(6).toString('hex')}`, revRef, orig.user_id, userAcc, inverseDirection, amt, fullReason, req.admin!.id, now]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'LEDGER_CORRECTION_CONTRA', $4, $5, 'XOF', $6, $7, $8)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            revRef,
            orig.user_id,
            inverseDirection === 'CREDIT' ? 'DEBIT' : 'CREDIT',
            amt,
            `Contrepartie ${fullReason}`,
            req.admin!.id,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, reviewed_by, created_at)
           VALUES ($1, $2, $3, $4, 'admin_reversal', 'correction_ecriture', $5, $6, $7, 0, $7, 'XOF', $8, $9, 'RAHIM MONEY Centre Financier', 'Écriture inverse comptable', $10, $11, 'Correction', 0, '', $12, $13)`,
          [
            `tx_${crypto.randomBytes(6).toString('hex')}`,
            revRef,
            `rev_${revId}`,
            orig.user_id,
            orig.environment,
            inverseDirection.toLowerCase(),
            amt,
            orig.environment === 'sandbox' ? 'sandbox_settled' : 'completed',
            `Contre-passation exécutée par ${req.admin!.username}`,
            orig.reference,
            fullReason,
            req.admin!.id,
            now,
          ]
        );
      });

      await writeAuditLog({
        actorType: 'ADMIN',
        actorId: req.admin!.id,
        actorLabel: req.admin!.username,
        action: 'CGF_BALANCE_REVERSAL',
        targetType: 'balance_operations',
        targetId: revId,
        details: `${revRef} contre-passation de ${originalId} : ${reason}`,
        severity: 'CRITICAL',
        ipAddress: getClientIp(req),
      });

      res.json({ id: revId, reference: revRef, requiresDualApproval: requiresDual });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur contre-passation.' });
    }
  });

  // Review Orange Money / Wave deposit requests (single atomic credit only on verified payment)
  router.post('/finance-center/deposits/:id/review', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    const depId = req.params.id;
    const action = String(req.body?.action || '').toUpperCase();
    const notes = String(req.body?.notes || '').trim().slice(0, 240);
    const now = new Date().toISOString();

    if (!['MARK_VERIFYING', 'APPROVE', 'REJECT'].includes(action)) {
      res.status(400).json({ error: 'Action de revue recharge invalide.' });
      return;
    }
    if (action === 'REJECT' && notes.length < 4) {
      res.status(400).json({ error: 'Un motif de refus (4 caractères min.) est obligatoire.' });
      return;
    }

    try {
      let txIdCreated = '';
      let depRef = '';

      await withDbTransaction(async (tx) => {
        const dRes = await tx.query<{
          id: string;
          reference: string;
          user_id: string;
          operator: string;
          amount: number;
          target_account: string;
          provider_tx_ref: string;
          status: string;
          credited_at: string;
        }>(`SELECT * FROM deposit_requests WHERE id = $1 LIMIT 1`, [depId]);

        if (dRes.rows.length === 0) throw new Error('Demande de recharge introuvable.');
        const dep = dRes.rows[0];
        depRef = dep.reference;

        if (dep.status === 'VALIDE' || dep.status === 'REFUSE') {
          throw new Error(`Cette demande a déjà été clôturée (${dep.status}).`);
        }

        if (action === 'MARK_VERIFYING') {
          await tx.query(
            `UPDATE deposit_requests SET status = 'EN_VERIFICATION', verification_notes = $1, reviewed_by_admin_id = $2, updated_at = $3 WHERE id = $4`,
            [notes || 'Vérification du paiement opérateur en cours', req.admin!.id, now, depId]
          );
          return;
        }

        if (action === 'REJECT') {
          await tx.query(
            `UPDATE deposit_requests SET status = 'REFUSE', verification_notes = $1, reviewed_by_admin_id = $2, updated_at = $3 WHERE id = $4 AND status IN ('EN_ATTENTE', 'EN_VERIFICATION')`,
            [notes, req.admin!.id, now, depId]
          );
          await tx.query(
            `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
             VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
            [
              `ntf_${crypto.randomBytes(6).toString('hex')}`,
              dep.user_id,
              `Recharge ${dep.operator === 'ORANGE_MONEY' ? 'Orange Money' : 'Wave'} refusée`,
              `Demande ${dep.reference} (${Number(dep.amount).toLocaleString('fr-FR')} FCFA) refusée : ${notes}.`,
              now,
            ]
          );
          return;
        }

        // APPROVE: enforce single atomic credit + unique provider_tx_ref check
        if (dep.credited_at) {
          throw new Error('Cette demande a déjà donné lieu à un crédit.');
        }
        const dupVal = await tx.query<{ id: string }>(
          `SELECT id FROM deposit_requests WHERE operator = $1 AND UPPER(provider_tx_ref) = $2 AND status = 'VALIDE' AND id <> $3 LIMIT 1`,
          [dep.operator, dep.provider_tx_ref.toUpperCase(), depId]
        );
        if (dupVal.rows.length > 0) {
          throw new Error('Doublon détecté : cette référence opérateur a déjà été créditée sur une autre demande.');
        }

        const amt = Number(dep.amount);
        txIdCreated = `tx_${crypto.randomBytes(6).toString('hex')}`;

        const lockUpd = await tx.query(
          `UPDATE deposit_requests
           SET status = 'VALIDE', verification_notes = $1, reviewed_by_admin_id = $2, credited_tx_id = $3, credited_at = $4, updated_at = $4
           WHERE id = $5 AND status IN ('EN_ATTENTE', 'EN_VERIFICATION') AND credited_at = ''`,
          [notes || `Paiement ${dep.operator} vérifié et crédité`, req.admin!.id, txIdCreated, now, depId]
        );
        if (lockUpd.rowCount === 0) {
          throw new Error('Conflit de validation : cette recharge a déjà été traitée.');
        }

        await tx.query(`UPDATE wallets SET available_balance = available_balance + $1, updated_at = $2 WHERE user_id = $3`, [
          amt,
          now,
          dep.user_id,
        ]);

        const opLabel = dep.operator === 'ORANGE_MONEY' ? 'Orange Money' : 'Wave';
        await tx.query(
          `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, reviewed_by, created_at)
           VALUES ($1, $2, $3, $4, 'deposit', $5, 'production', 'credit', $6, 0, $6, 'XOF', 'completed', $7, $8, $9, $10, $11, 'Recharge', 0, '', $12, $13)`,
          [
            txIdCreated,
            dep.reference,
            `dep_${dep.id}`,
            dep.user_id,
            dep.operator.toLowerCase(),
            amt,
            `Recharge ${opLabel} validée par ${req.admin!.username}`,
            opLabel,
            `Recharge ${opLabel}`,
            dep.provider_tx_ref,
            `Dépôt ${opLabel} vérifié (Réf. ${dep.provider_tx_ref})`,
            req.admin!.id,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, $4, 'DEBIT', $5, 'XOF', $6, $7, $8)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            dep.reference,
            dep.user_id,
            `TREASURY_${dep.operator}_IN`,
            amt,
            `Encaissement réel ${opLabel} (${dep.provider_tx_ref})`,
            req.admin!.id,
            now,
          ]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'USER_MAIN', 'CREDIT', $4, 'XOF', $5, $6, $7)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            dep.reference,
            dep.user_id,
            amt,
            `Crédit recharge ${opLabel} (${dep.provider_tx_ref})`,
            req.admin!.id,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            dep.user_id,
            `Recharge ${opLabel} validée · +${amt.toLocaleString('fr-FR')} FCFA`,
            `Votre recharge ${dep.reference} (TX ${dep.provider_tx_ref}) a été validée et créditée sur votre solde disponible.`,
            now,
          ]
        );
      });

      await writeAuditLog({
        actorType: 'ADMIN',
        actorId: req.admin!.id,
        actorLabel: req.admin!.username,
        action: `DEPOSIT_${action}`,
        targetType: 'deposit_requests',
        targetId: depId,
        details: `${depRef} · ${action}${notes ? ` (${notes})` : ''}`,
        severity: action === 'APPROVE' ? 'CRITICAL' : 'INFO',
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true, creditedTxId: txIdCreated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur revue recharge.' });
    }
  });

  // Review Client Withdrawal Requests (Confirm payout with reference, or reject & refund reserved funds)
  router.post('/finance-center/withdrawals/:id/review', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    const wdrId = req.params.id;
    const action = String(req.body?.action || '').toUpperCase();
    const payoutReference = String(req.body?.payoutReference || '').trim().slice(0, 64);
    const notes = String(req.body?.notes || '').trim().slice(0, 240);
    const now = new Date().toISOString();

    if (!['MARK_VERIFYING', 'MARK_PAID', 'REJECT'].includes(action)) {
      res.status(400).json({ error: 'Action de revue retrait invalide.' });
      return;
    }
    if (action === 'MARK_PAID' && payoutReference.length < 4) {
      res.status(400).json({ error: 'Saisissez la référence du virement opérateur confirmé (4 caractères min.).' });
      return;
    }
    if (action === 'REJECT' && notes.length < 4) {
      res.status(400).json({ error: 'Un motif de refus (4 caractères min.) est obligatoire.' });
      return;
    }

    try {
      let wdrRef = '';
      await withDbTransaction(async (tx) => {
        const wRes = await tx.query<{
          id: string;
          reference: string;
          user_id: string;
          operator: string;
          destination_phone: string;
          amount: number;
          status: string;
        }>(`SELECT * FROM withdrawal_requests WHERE id = $1 LIMIT 1`, [wdrId]);

        if (wRes.rows.length === 0) throw new Error('Demande de retrait introuvable.');
        const wdr = wRes.rows[0];
        wdrRef = wdr.reference;

        if (wdr.status === 'PAYE' || wdr.status === 'REFUSE') {
          throw new Error(`Ce retrait est déjà clôturé (${wdr.status}).`);
        }

        if (action === 'MARK_VERIFYING') {
          await tx.query(
            `UPDATE withdrawal_requests SET status = 'EN_VERIFICATION', review_notes = $1, reviewed_by_admin_id = $2, updated_at = $3 WHERE id = $4`,
            [notes || 'Vérification conformité et préparation du versement', req.admin!.id, now, wdrId]
          );
          return;
        }

        const amt = Number(wdr.amount);

        if (action === 'MARK_PAID') {
          const lockUpd = await tx.query(
            `UPDATE withdrawal_requests
             SET status = 'PAYE', payout_reference = $1, review_notes = $2, reviewed_by_admin_id = $3, paid_at = $4, updated_at = $4
             WHERE id = $5 AND status IN ('EN_ATTENTE', 'EN_VERIFICATION')`,
            [payoutReference, notes || `Payé vers ${wdr.destination_phone}`, req.admin!.id, now, wdrId]
          );
          if (lockUpd.rowCount === 0) throw new Error('Conflit de statut retrait.');

          await tx.query(
            `UPDATE transactions SET status = 'completed', provider_status = $1, reviewed_by = $2 WHERE reference = $3`,
            [`Versé vers ${wdr.destination_phone} (Réf. ${payoutReference})`, req.admin!.id, wdr.reference]
          );

          await tx.query(
            `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
             VALUES ($1, $2, $3, 'USER_WITHDRAWAL_RESERVE', 'DEBIT', $4, 'XOF', $5, $6, $7)`,
            [
              `ldg_${crypto.randomBytes(6).toString('hex')}`,
              wdr.reference,
              wdr.user_id,
              amt,
              `Décaissement retrait ${wdr.operator} (Réf. ${payoutReference})`,
              req.admin!.id,
              now,
            ]
          );
          await tx.query(
            `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
             VALUES ($1, $2, $3, 'PAYOUT_OPERATOR_SETTLED', 'CREDIT', $4, 'XOF', $5, $6, $7)`,
            [
              `ldg_${crypto.randomBytes(6).toString('hex')}`,
              wdr.reference,
              wdr.user_id,
              amt,
              `Versement ${wdr.operator} vers ${wdr.destination_phone} (Réf. ${payoutReference})`,
              req.admin!.id,
              now,
            ]
          );

          await tx.query(
            `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
             VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
            [
              `ntf_${crypto.randomBytes(6).toString('hex')}`,
              wdr.user_id,
              `Retrait payé · ${amt.toLocaleString('fr-FR')} FCFA`,
              `Votre retrait ${wdr.reference} vers ${wdr.destination_phone} a été versé (Réf. opérateur : ${payoutReference}).`,
              now,
            ]
          );
          return;
        }

        // REJECT -> refund reserved funds atomically back to available_balance
        const lockUpd = await tx.query(
          `UPDATE withdrawal_requests
           SET status = 'REFUSE', review_notes = $1, reviewed_by_admin_id = $2, updated_at = $3
           WHERE id = $4 AND status IN ('EN_ATTENTE', 'EN_VERIFICATION')`,
          [notes, req.admin!.id, now, wdrId]
        );
        if (lockUpd.rowCount === 0) throw new Error('Conflit de statut retrait.');

        await tx.query(`UPDATE wallets SET available_balance = available_balance + $1, updated_at = $2 WHERE user_id = $3`, [
          amt,
          now,
          wdr.user_id,
        ]);

        await tx.query(
          `UPDATE transactions SET status = 'rejected', provider_status = $1, reviewed_by = $2 WHERE reference = $3`,
          [`Retrait refusé — fonds recrédités (${notes})`, req.admin!.id, wdr.reference]
        );

        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'USER_WITHDRAWAL_RESERVE', 'DEBIT', $4, 'XOF', $5, $6, $7)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            wdr.reference,
            wdr.user_id,
            amt,
            `Annulation réserve retrait ${wdr.reference} : ${notes}`,
            req.admin!.id,
            now,
          ]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'USER_MAIN', 'CREDIT', $4, 'XOF', $5, $6, $7)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            wdr.reference,
            wdr.user_id,
            amt,
            `Restitution solde retrait refusé ${wdr.reference} : ${notes}`,
            req.admin!.id,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            wdr.user_id,
            `Retrait refusé — Fonds recrédités`,
            `Votre retrait ${wdr.reference} (${amt.toLocaleString('fr-FR')} FCFA) a été refusé (${notes}). Le montant a été restitué sur votre solde disponible.`,
            now,
          ]
        );
      });

      await writeAuditLog({
        actorType: 'ADMIN',
        actorId: req.admin!.id,
        actorLabel: req.admin!.username,
        action: `WITHDRAWAL_${action}`,
        targetType: 'withdrawal_requests',
        targetId: wdrId,
        details: `${wdrRef} · ${action}${payoutReference ? ` · Ref=${payoutReference}` : ''}${notes ? ` (${notes})` : ''}`,
        severity: action === 'MARK_PAID' ? 'CRITICAL' : 'WARNING',
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur traitement retrait.' });
    }
  });

  // Super Admin verification flag for Wave link (YANGO PAY compliance check)
  router.patch('/finance-center/wave-link-status', requireAdminSession, requirePermission('ADMIN_CONFIG_EDIT'), async (req: AdminRequest, res) => {
    const verified = Boolean(req.body?.verified);
    const reason = String(req.body?.reason || '').trim().slice(0, 200);
    if (reason.length < 4) {
      res.status(400).json({ error: 'Motif de vérification du lien Wave obligatoire (4+ caractères).' });
      return;
    }

    const now = new Date().toISOString();
    await dbQuery(
      `UPDATE system_configs SET wave_link_verified = $1, updated_by = $2, updated_at = $3 WHERE id = 'active'`,
      [verified ? 1 : 0, req.admin!.username, now]
    );

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: verified ? 'WAVE_LINK_VERIFIED' : 'WAVE_LINK_MARKED_UNVERIFIED',
      targetType: 'system_configs',
      targetId: 'active',
      details: `${reason} (Destinataire affiché : YANGO PAY)`,
      severity: 'CRITICAL',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, waveLinkVerified: verified });
  });

  // Marketplace offers management by Admin (Airtime MTN/Orange/Moov, Crypto, Phone Credit, House Credit)
  router.get('/marketplace/offers', requireAdminSession, async (_req, res) => {
    const rows = await dbQuery(`SELECT * FROM admin_marketplace_offers ORDER BY created_at DESC`);
    res.json({ offers: rows.rows });
  });

  router.post('/marketplace/offers', requireAdminSession, requirePermission('ADMIN_CONFIG_EDIT'), async (req: AdminRequest, res) => {
    const category = String(req.body?.category || 'airtime_bundle');
    const title = String(req.body?.title || '').trim();
    const operator = String(req.body?.operator || '').trim();
    const price = Math.round(Number(req.body?.price || 0));
    const imageUrl = String(req.body?.imageUrl || '').trim();
    const description = String(req.body?.description || '').trim();
    const features = Array.isArray(req.body?.features) ? req.body.features : [];

    if (!title || price <= 0) {
      res.status(400).json({ error: 'Titre et prix valide obligatoires.' });
      return;
    }

    const offerId = `off_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();

    await dbQuery(
      `INSERT INTO admin_marketplace_offers (id, category, title, operator, price, image_url, description, features_json, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ACTIVE', $9, $9)`,
      [offerId, category, title, operator, price, imageUrl, description, JSON.stringify(features), now]
    );

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'MARKETPLACE_OFFER_CREATED',
      targetType: 'admin_marketplace_offers',
      targetId: offerId,
      details: `Offre ${title} (${category}, ${price} FCFA) créée.`,
      severity: 'WARNING',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, offerId });
  });

  router.patch('/marketplace/offers/:id', requireAdminSession, requirePermission('ADMIN_CONFIG_EDIT'), async (req: AdminRequest, res) => {
    const offerId = req.params.id;
    const title = String(req.body?.title || '').trim();
    const operator = String(req.body?.operator || '').trim();
    const price = Math.round(Number(req.body?.price || 0));
    const imageUrl = String(req.body?.imageUrl || '').trim();
    const description = String(req.body?.description || '').trim();
    const status = String(req.body?.status || 'ACTIVE');
    const now = new Date().toISOString();

    await dbQuery(
      `UPDATE admin_marketplace_offers SET title = $1, operator = $2, price = $3, image_url = $4, description = $5, status = $6, updated_at = $7 WHERE id = $8`,
      [title, operator, price, imageUrl, description, status, now, offerId]
    );

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'MARKETPLACE_OFFER_UPDATED',
      targetType: 'admin_marketplace_offers',
      targetId: offerId,
      details: `Offre ${offerId} mise à jour.`,
      severity: 'INFO',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  router.delete('/marketplace/offers/:id', requireAdminSession, requirePermission('ADMIN_CONFIG_EDIT'), async (req: AdminRequest, res) => {
    const offerId = req.params.id;
    await dbQuery(`DELETE FROM admin_marketplace_offers WHERE id = $1`, [offerId]);

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'MARKETPLACE_OFFER_DELETED',
      targetType: 'admin_marketplace_offers',
      targetId: offerId,
      details: `Offre ${offerId} supprimée.`,
      severity: 'WARNING',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // 21. Insurance Admin Overview, Dynamic Option Creation & Request Validation
  router.get('/insurance/overview', requireAdminSession, requirePermission('ADMIN_VERIFY_KYC'), async (_req, res) => {
    const [options, requests] = await Promise.all([
      dbQuery(`SELECT * FROM insurance_options ORDER BY family ASC, created_at DESC`),
      dbQuery(
        `SELECT r.*, u.rahim_id, u.first_name, u.last_name, u.email
         FROM insurance_requests r
         LEFT JOIN users u ON u.id = r.user_id
         ORDER BY r.created_at DESC LIMIT 100`
      ),
    ]);
    res.json({ options: options.rows, requests: requests.rows });
  });

  router.post('/insurance/options', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    const family = String(req.body?.family || '').trim();
    const subOption = String(req.body?.subOption || '').trim();
    const title = String(req.body?.title || '').trim();
    const description = String(req.body?.description || '').trim();
    const monthlyPremium = Math.round(Number(req.body?.monthlyPremium || 0));
    const coverageAmount = Math.round(Number(req.body?.coverageAmount || 0));

    if (!family || !subOption || !title || monthlyPremium <= 0 || coverageAmount <= 0) {
      res.status(400).json({ error: 'Famille, sous-option, titre, prime mensuelle et couverture obligatoires.' });
      return;
    }

    const id = `ins_opt_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    await dbQuery(
      `INSERT INTO insurance_options (id, family, sub_option, title, description, monthly_premium, coverage_amount, is_active, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8, $9, $9)`,
      [id, family, subOption, title, description || title, monthlyPremium, coverageAmount, req.admin!.username, now]
    );
    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'INSURANCE_OPTION_CREATED',
      targetType: 'insurance_options',
      targetId: id,
      details: `Option assurance ajoutée : ${family} / ${subOption} (${monthlyPremium} FCFA/mois).`,
      severity: 'INFO',
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true, id });
  });

  router.delete('/insurance/options/:id', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    await dbQuery(`DELETE FROM insurance_options WHERE id = $1`, [req.params.id]);
    res.json({ ok: true });
  });

  router.post('/insurance/requests/:id/review', requireAdminSession, requirePermission('ADMIN_VERIFY_KYC'), async (req: AdminRequest, res) => {
    const reqId = req.params.id;
    const status = String(req.body?.status || '').toUpperCase();
    const adminNotes = String(req.body?.adminNotes || '').trim();
    if (!['VALIDE', 'REFUSE', 'EN_EXAMEN'].includes(status)) {
      res.status(400).json({ error: 'Décision assurance invalide.' });
      return;
    }

    const existing = await dbQuery<{ user_id: string; title: string; reference: string }>(
      `SELECT user_id, title, reference FROM insurance_requests WHERE id = $1 LIMIT 1`,
      [reqId]
    );
    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'Demande d’assurance introuvable.' });
      return;
    }

    const row = existing.rows[0];
    const now = new Date().toISOString();
    await withDbTransaction(async (tx) => {
      await tx.query(
        `UPDATE insurance_requests SET status = $1, admin_notes = $2, reviewed_by_admin_id = $3, updated_at = $4 WHERE id = $5`,
        [status, adminNotes, req.admin!.id, now, reqId]
      );
      await tx.query(
        `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
         VALUES ($1, $2, $3, $4, 'system', 0, $5)`,
        [
          `ntf_${crypto.randomBytes(6).toString('hex')}`,
          row.user_id,
          `Assurance ${status === 'VALIDE' ? 'validée' : status === 'REFUSE' ? 'refusée' : 'en examen'} · ${row.reference}`,
          `${row.title} : décision ${status}${adminNotes ? ` (${adminNotes})` : ''}.`,
          now,
        ]
      );
    });

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: `INSURANCE_${status}`,
      targetType: 'insurance_requests',
      targetId: reqId,
      details: `Demande ${row.reference} marquée ${status}.`,
      severity: status === 'VALIDE' ? 'WARNING' : 'INFO',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // 22. Credit Admin Overview, Dynamic Option Creation & Photo-Verified Approval
  router.get('/credits/overview', requireAdminSession, requirePermission('ADMIN_VERIFY_KYC'), async (_req, res) => {
    const [options, requests] = await Promise.all([
      dbQuery(`SELECT * FROM credit_options ORDER BY min_amount ASC, created_at DESC`),
      dbQuery(
        `SELECT c.*, u.rahim_id, u.first_name, u.last_name
         FROM credit_requests c
         LEFT JOIN users u ON u.id = c.user_id
         ORDER BY c.created_at DESC LIMIT 80`
      ),
    ]);
    res.json({ options: options.rows, requests: requests.rows });
  });

  router.post('/credits/options', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    const title = String(req.body?.title || '').trim();
    const minAmount = Math.round(Number(req.body?.minAmount || 5000));
    const maxAmount = Math.round(Number(req.body?.maxAmount || 815000));
    const durationMonths = Math.max(1, Math.round(Number(req.body?.durationMonths || 6)));
    const interestRatePct = Number(req.body?.interestRatePct || 5);
    const description = String(req.body?.description || '').trim();

    if (!title || minAmount < 5000 || maxAmount > 815000 || minAmount > maxAmount) {
      res.status(400).json({ error: 'Titre et fourchette valide entre 5 000 FCFA et 815 000 FCFA requis.' });
      return;
    }

    const id = `crd_opt_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    await dbQuery(
      `INSERT INTO credit_options (id, title, min_amount, max_amount, duration_months, interest_rate_pct, description, is_active, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8, $9, $9)`,
      [id, title, minAmount, maxAmount, durationMonths, interestRatePct, description || title, req.admin!.username, now]
    );
    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'CREDIT_OPTION_CREATED',
      targetType: 'credit_options',
      targetId: id,
      details: `Option crédit ${title} (${minAmount}-${maxAmount} FCFA) ajoutée.`,
      severity: 'INFO',
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true, id });
  });

  router.delete('/credits/options/:id', requireAdminSession, requirePermission('ADMIN_FINANCE_ADJUST'), async (req: AdminRequest, res) => {
    await dbQuery(`DELETE FROM credit_options WHERE id = $1`, [req.params.id]);
    res.json({ ok: true });
  });

  router.post('/credits/requests/:id/review', requireAdminSession, requirePermission('ADMIN_VERIFY_KYC'), async (req: AdminRequest, res) => {
    const reqId = req.params.id;
    const status = String(req.body?.status || '').toUpperCase();
    const adminNotes = String(req.body?.adminNotes || '').trim();
    const disburseToWallet = Boolean(req.body?.disburseToWallet);

    if (!['VALIDE', 'REFUSE', 'EN_EXAMEN'].includes(status)) {
      res.status(400).json({ error: 'Décision crédit invalide.' });
      return;
    }

    const existing = await dbQuery<{ user_id: string; reference: string; amount: number; status: string }>(
      `SELECT user_id, reference, amount, status FROM credit_requests WHERE id = $1 LIMIT 1`,
      [reqId]
    );
    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'Demande de crédit introuvable.' });
      return;
    }
    const row = existing.rows[0];
    const now = new Date().toISOString();

    await withDbTransaction(async (tx) => {
      await tx.query(
        `UPDATE credit_requests SET status = $1, admin_notes = $2, reviewed_by_admin_id = $3, updated_at = $4 WHERE id = $5`,
        [status, adminNotes, req.admin!.id, now, reqId]
      );

      if (status === 'VALIDE' && disburseToWallet && row.status !== 'VALIDE') {
        const amt = Number(row.amount || 0);
        await tx.query(
          `UPDATE wallets SET available_balance = available_balance + $1, updated_at = $2 WHERE user_id = $3`,
          [amt, now, row.user_id]
        );
        await tx.query(
          `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, created_at)
           VALUES ($1, $2, $3, $4, 'credit_disbursement', 'rahim', 'production', 'credit', $5, 0, $5, 'XOF', 'completed', 'Crédit validé et versé par l’administration', 'RAHIM Crédit', 'Crédit Client', $6, $7, 'Crédit', 0, '', $8)`,
          [
            `tx_${crypto.randomBytes(6).toString('hex')}`,
            `${row.reference}-PAY`,
            `crd_pay_${reqId}`,
            row.user_id,
            amt,
            row.reference,
            `Déblocage crédit ${row.reference}`,
            now,
          ]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'RAHIM_CREDIT_POOL', 'DEBIT', $4, 'XOF', $5, $6, $7)`,
          [`ldg_${crypto.randomBytes(6).toString('hex')}`, row.reference, row.user_id, amt, `Déblocage crédit ${row.reference}`, req.admin!.username, now]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'USER_MAIN', 'CREDIT', $4, 'XOF', $5, $6, $7)`,
          [`ldg_${crypto.randomBytes(6).toString('hex')}`, row.reference, row.user_id, amt, `Crédit reçu ${row.reference}`, req.admin!.username, now]
        );
      }

      await tx.query(
        `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
         VALUES ($1, $2, $3, $4, 'system', 0, $5)`,
        [
          `ntf_${crypto.randomBytes(6).toString('hex')}`,
          row.user_id,
          `Crédit ${status === 'VALIDE' ? 'validé' : status === 'REFUSE' ? 'refusé' : 'en examen'} · ${row.reference}`,
          `Montant ${Number(row.amount).toLocaleString('fr-FR')} FCFA : ${status}${status === 'VALIDE' && disburseToWallet ? ' (fonds versés sur votre portefeuille)' : ''}${adminNotes ? ` — ${adminNotes}` : ''}.`,
          now,
        ]
      );
    });

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: `CREDIT_${status}`,
      targetType: 'credit_requests',
      targetId: reqId,
      details: `Dossier crédit ${row.reference} (${row.amount} FCFA) marqué ${status}${disburseToWallet ? ' avec versement' : ''}.`,
      severity: 'CRITICAL',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // 23. Marketplace Vente Admin Overview, Categories & Product Verification
  router.get('/sales/overview', requireAdminSession, requirePermission('ADMIN_VERIFY_KYC'), async (_req, res) => {
    const [categories, products] = await Promise.all([
      dbQuery(`SELECT * FROM marketplace_categories ORDER BY name ASC`),
      dbQuery(
        `SELECT p.*, u.rahim_id
         FROM marketplace_products p
         LEFT JOIN users u ON u.id = p.seller_user_id
         ORDER BY p.created_at DESC LIMIT 100`
      ),
    ]);
    res.json({ categories: categories.rows, products: products.rows });
  });

  router.post('/sales/categories', requireAdminSession, requirePermission('ADMIN_VERIFY_KYC'), async (req: AdminRequest, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const description = String(req.body?.description || '').trim().slice(0, 200);
    if (name.length < 2) {
      res.status(400).json({ error: 'Nom de catégorie valide requis.' });
      return;
    }
    const id = `cat_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    try {
      await dbQuery(
        `INSERT INTO marketplace_categories (id, name, description, is_active, created_by, created_at)
         VALUES ($1, $2, $3, 1, $4, $5)`,
        [id, name, description, req.admin!.username, now]
      );
      res.json({ ok: true, id });
    } catch {
      res.status(409).json({ error: 'Cette catégorie existe déjà.' });
    }
  });

  router.delete('/sales/categories/:id', requireAdminSession, requirePermission('ADMIN_VERIFY_KYC'), async (req: AdminRequest, res) => {
    await dbQuery(`DELETE FROM marketplace_categories WHERE id = $1`, [req.params.id]);
    res.json({ ok: true });
  });

  router.post('/sales/products/:id/review', requireAdminSession, requirePermission('ADMIN_VERIFY_KYC'), async (req: AdminRequest, res) => {
    const prodId = req.params.id;
    const status = String(req.body?.status || '').toUpperCase();
    const adminNotes = String(req.body?.adminNotes || '').trim();
    if (!['VALIDE', 'REFUSE'].includes(status)) {
      res.status(400).json({ error: 'Décision produit invalide (VALIDE ou REFUSE).' });
      return;
    }

    const existing = await dbQuery<{ seller_user_id: string; title: string; reference: string }>(
      `SELECT seller_user_id, title, reference FROM marketplace_products WHERE id = $1 LIMIT 1`,
      [prodId]
    );
    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    const prod = existing.rows[0];
    const now = new Date().toISOString();

    await withDbTransaction(async (tx) => {
      await tx.query(
        `UPDATE marketplace_products SET status = $1, admin_notes = $2, reviewed_by_admin_id = $3, updated_at = $4 WHERE id = $5`,
        [status, adminNotes, req.admin!.id, now, prodId]
      );
      await tx.query(
        `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
         VALUES ($1, $2, $3, $4, 'system', 0, $5)`,
        [
          `ntf_${crypto.randomBytes(6).toString('hex')}`,
          prod.seller_user_id,
          `Annonce ${status === 'VALIDE' ? 'publiée' : 'refusée'} · ${prod.title}`,
          `Référence ${prod.reference} : ${status === 'VALIDE' ? 'votre produit est visible par tous les acheteurs.' : `refusé par la modération${adminNotes ? ` (${adminNotes})` : ''}.`}`,
          now,
        ]
      );
    });

    await writeAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: `MARKETPLACE_PRODUCT_${status}`,
      targetType: 'marketplace_products',
      targetId: prodId,
      details: `Produit ${prod.reference} (${prod.title}) : ${status}.`,
      severity: 'INFO',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  return router;
}
