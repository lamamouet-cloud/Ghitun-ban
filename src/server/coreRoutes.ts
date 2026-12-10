import express from 'express';
import crypto from 'node:crypto';
import { dbQuery, getDbDriver, withDbTransaction } from './db.ts';
import { verifyPinAssertion } from './pinToken.ts';
import {
  buildPispiQrPayload,
  createPispiInstructionRef,
  getPispiConnectorStatus,
  resolvePispiAlias,
} from './pispiConnector.ts';
import { generateImmutableRahimId, runRahimVerifyEngine } from './rahimVerify.ts';
import {
  DEFAULT_ORANGE_MONEY_RECEIVER,
  DEFAULT_WAVE_PAYMENT_URL,
  getOrangeMoneyConnectorStatus,
  getWaveConnectorStatus,
} from './operatorConnectors.ts';
import { validateIvorianPhone } from '../services/uemoa.ts';
import {
  clearUserSessionCookie,
  createUserSession,
  hashSecretScrypt,
  requireUserSession,
  setUserSessionCookie,
  verifySecretScrypt,
  type AuthRequest,
} from './userAuth.ts';

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function mapKycStatusToClient(serverStatus: string): 'unverified' | 'pending' | 'verified' | 'rejected' {
  if (serverStatus === 'VERIFIE') return 'verified';
  if (serverStatus === 'REFUSE') return 'rejected';
  if (serverStatus === 'EXAMEN_MANUEL') return 'pending';
  return 'unverified';
}

function makePispiId(rahimId: string): string {
  const suffix = rahimId.replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase();
  return `PSPI-CI-${suffix}`;
}

function generateRandomDigitsCode(): { code: string; length: number } {
  const length = crypto.randomInt(6, 9); // 6, 7 or 8 digits
  let digits = '';
  for (let i = 0; i < length; i++) {
    digits += String(crypto.randomInt(0, 10));
  }
  return { code: digits, length };
}

function validateSafeImageDataUrl(dataUrl: string, maxLen = 2900000): boolean {
  if (!dataUrl || dataUrl.length > maxLen) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(dataUrl);
}

async function issueAuthVerificationCode(params: {
  userId: string;
  identifier: string;
  purpose: 'auth' | 'password_reset';
}): Promise<{ challengeId: string; code: string; codeLength: number; expiresAt: number }> {
  const { code, length } = generateRandomDigitsCode();
  const challengeId = `avc_${crypto.randomBytes(8).toString('hex')}`;
  const expiresAt = Date.now() + 15 * 60 * 1000;
  const now = new Date().toISOString();
  const codeHash = hashSecretScrypt(`${challengeId}:${code}`);

  await dbQuery(
    `INSERT INTO auth_verification_codes (id, user_id, identifier, purpose, code_hash, code_length, attempts, expires_at, consumed, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 0, $7, 0, $8)`,
    [challengeId, params.userId, params.identifier, params.purpose, codeHash, length, expiresAt, now]
  );

  return { challengeId, code, codeLength: length, expiresAt };
}

async function verifyAuthVerificationCode(params: {
  challengeId: string;
  code: string;
  purpose: 'auth' | 'password_reset';
}): Promise<{ ok: true; userId: string; identifier: string } | { ok: false; status: number; error: string }> {
  const challengeId = params.challengeId.trim();
  const code = params.code.trim();
  if (!challengeId || !/^\d{6,8}$/.test(code)) {
    return { ok: false, status: 400, error: 'Code d’authentification à 6–8 chiffres requis.' };
  }

  const rowRes = await dbQuery<{
    id: string;
    user_id: string;
    identifier: string;
    purpose: string;
    code_hash: string;
    attempts: number;
    expires_at: number;
    consumed: number;
  }>(`SELECT * FROM auth_verification_codes WHERE id = $1 LIMIT 1`, [challengeId]);

  if (rowRes.rows.length === 0) {
    return { ok: false, status: 400, error: 'Session de vérification introuvable.' };
  }
  const row = rowRes.rows[0];
  if (row.purpose !== params.purpose) {
    return { ok: false, status: 400, error: 'Type de code invalide.' };
  }
  if (Number(row.consumed) === 1) {
    return { ok: false, status: 400, error: 'Ce code a déjà été utilisé.' };
  }
  if (Date.now() > Number(row.expires_at)) {
    return { ok: false, status: 400, error: 'Code expiré. Demandez un nouveau code.' };
  }
  if (Number(row.attempts) >= 5) {
    return { ok: false, status: 429, error: 'Trop de tentatives. Demandez un nouveau code.' };
  }

  const nextAttempts = Number(row.attempts) + 1;
  if (!verifySecretScrypt(`${challengeId}:${code}`, row.code_hash)) {
    await dbQuery(`UPDATE auth_verification_codes SET attempts = $1 WHERE id = $2`, [nextAttempts, challengeId]);
    return { ok: false, status: 400, error: `Code incorrect (${nextAttempts}/5 tentatives).` };
  }

  await dbQuery(`UPDATE auth_verification_codes SET consumed = 1, attempts = $1 WHERE id = $2`, [nextAttempts, challengeId]);
  return { ok: true, userId: String(row.user_id), identifier: String(row.identifier) };
}

export function createCoreRouter() {
  const router = express.Router();

  // 1. Register independent RAHIM MONEY user account (PostgreSQL / SQLite fallback, no Firebase)
  router.post('/auth/register', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const firstName = String(req.body?.firstName || '').trim().slice(0, 60);
      const lastName = String(req.body?.lastName || '').trim().slice(0, 60);
      const city = String(req.body?.city || 'Abidjan').trim().slice(0, 60) || 'Abidjan';
      const deviceName = String(req.body?.deviceName || 'Web').slice(0, 80);
      const platform = String(req.body?.platform || 'Web').slice(0, 40);
      const browser = String(req.body?.browser || 'Navigateur').slice(0, 60);

      if (!email.includes('@') || email.length < 5) {
        res.status(400).json({ error: 'Adresse e-mail valide requise.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Mot de passe requis (8 caractères minimum).' });
        return;
      }

      const existing = await dbQuery(`SELECT user_id FROM user_auth WHERE email = $1 LIMIT 1`, [email]);
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'Un compte existe déjà avec cette adresse e-mail.' });
        return;
      }

      const userId = `usr_${crypto.randomBytes(8).toString('hex')}`;
      const rahimId = generateImmutableRahimId();
      const baseTag =
        `${firstName}${lastName}`
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 14) ||
        email
          .split('@')[0]
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 12) ||
        'client';
      const rahimTag = `${baseTag}.${userId.slice(-4)}`;
      const referralCode = `RM-${rahimId.slice(-6)}`;
      const pispiId = makePispiId(rahimId);
      const now = new Date().toISOString();
      const ip = getClientIp(req);
      const passwordHash = hashSecretScrypt(password);

      await withDbTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO users (id, rahim_id, firebase_uid, rahim_tag, first_name, last_name, phone, email, city, country, kyc_status, kyc_level, account_status, risk_score, last_login_at, created_at, updated_at)
           VALUES ($1, $2, NULL, $3, $4, $5, '', $6, $7, 'Côte d''Ivoire', 'EN_ATTENTE', 1, 'ACTIVE', 15, $8, $8, $8)`,
          [userId, rahimId, rahimTag, firstName || 'Client', lastName || 'RAHIM', email, city, now]
        );

        await tx.query(
          `INSERT INTO user_auth (user_id, email, password_hash, pin_hash, pin_length, failed_pin_attempts, locked_until, phone_verified, two_factor_enabled, biometric_enabled, biometric_credential_id, photo_lock_enabled, photo_lock_data, referral_code, created_at, updated_at)
           VALUES ($1, $2, $3, '', 0, 0, 0, 0, 1, 0, '', 0, '', $4, $5, $5)`,
          [userId, email, passwordHash, referralCode, now]
        );

        await tx.query(
          `INSERT INTO wallets (user_id, available_balance, vault_balance, sandbox_balance, sandbox_vault_balance, currency, daily_limit, monthly_limit, status, updated_at)
           VALUES ($1, 0, 0, 0, 0, 'XOF', 200000, 1000000, 'ACTIVE', $2)`,
          [userId, now]
        );

        await tx.query(
          `INSERT INTO pispi_profiles (user_id, pispi_id, primary_alias, alias_type, participant_code, participant_name, enrollment_status, created_at, updated_at)
           VALUES ($1, $2, $3, 'SHID', 'RAHIMCI', 'RAHIM MONEY UEMOA', 'SANDBOX_ACTIVE', $4, $4)`,
          [userId, pispiId, `@${rahimTag}`, now]
        );

        await tx.query(
          `INSERT INTO user_devices (id, user_id, device_name, platform, browser, ip_address, trusted, last_active_at, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $7)`,
          [`dev_${crypto.randomBytes(6).toString('hex')}`, userId, deviceName, platform, browser, ip, now]
        );

        await tx.query(
          `INSERT INTO user_login_logs (id, user_id, email, ip_address, device_name, success, suspicious, failure_reason, created_at)
           VALUES ($1, $2, $3, $4, $5, 1, 0, '', $6)`,
          [`ull_${crypto.randomBytes(6).toString('hex')}`, userId, email, ip, deviceName, now]
        );

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'security', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            userId,
            'Bienvenue sur RAHIM MONEY v7.3',
            'Votre compte est protégé à vie contre toute suppression. Finalisez votre vérification et votre code PIN.',
            now,
          ]
        );
      });

      const challenge = await issueAuthVerificationCode({ userId, identifier: email, purpose: 'auth' });
      res.json({
        requiresCode: true,
        challengeId: challenge.challengeId,
        codeLength: challenge.codeLength,
        verificationCode: challenge.code,
        expiresAt: challenge.expiresAt,
        userId,
        rahimId,
        accountHint: email,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur création compte.' });
    }
  });

  // 2. Login with email + password -> issues 6-8 digit system validation code
  router.post('/auth/login', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const deviceName = String(req.body?.deviceName || 'Web').slice(0, 80);
      const ip = getClientIp(req);
      const now = new Date().toISOString();

      const authRes = await dbQuery<{ user_id: string; password_hash: string }>(
        `SELECT user_id, password_hash FROM user_auth WHERE email = $1 LIMIT 1`,
        [email]
      );
      if (authRes.rows.length === 0 || !verifySecretScrypt(password, authRes.rows[0].password_hash)) {
        if (authRes.rows.length > 0) {
          const targetUid = authRes.rows[0].user_id;
          await dbQuery(
            `INSERT INTO user_login_logs (id, user_id, email, ip_address, device_name, success, suspicious, failure_reason, created_at)
             VALUES ($1, $2, $3, $4, $5, 0, 1, 'Mot de passe incorrect', $6)`,
            [`ull_${crypto.randomBytes(6).toString('hex')}`, targetUid, email, ip, deviceName, now]
          );
          const recentFails = await dbQuery<{ c: number }>(
            `SELECT COUNT(*) AS c FROM user_login_logs WHERE user_id = $1 AND success = 0 AND created_at >= $2`,
            [targetUid, new Date(Date.now() - 30 * 60 * 1000).toISOString()]
          );
          if (Number(recentFails.rows[0]?.c ?? 0) >= 3) {
            await dbQuery(
              `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
               VALUES ($1, $2, 'Alerte sécurité : échecs de connexion', $3, 'security', 0, $4)`,
              [
                `ntf_${crypto.randomBytes(6).toString('hex')}`,
                targetUid,
                `Plusieurs tentatives de connexion infructueuses détectées depuis ${deviceName} (${ip}).`,
                now,
              ]
            );
          }
        }
        res.status(401).json({ error: 'E-mail ou mot de passe incorrect.' });
        return;
      }

      const userId = authRes.rows[0].user_id;
      const challenge = await issueAuthVerificationCode({ userId, identifier: email, purpose: 'auth' });
      res.json({
        requiresCode: true,
        challengeId: challenge.challengeId,
        codeLength: challenge.codeLength,
        verificationCode: challenge.code,
        expiresAt: challenge.expiresAt,
        userId,
        accountHint: email,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur connexion.' });
    }
  });

  // 2b. Verify 6-8 digit login/registration code & create persistent session
  router.post('/auth/code/verify', async (req, res) => {
    try {
      const challengeId = String(req.body?.challengeId || '');
      const code = String(req.body?.code || '');
      const deviceName = String(req.body?.deviceName || 'Web').slice(0, 80);
      const platform = String(req.body?.platform || 'Web').slice(0, 40);
      const browser = String(req.body?.browser || 'Navigateur').slice(0, 60);

      const check = await verifyAuthVerificationCode({ challengeId, code, purpose: 'auth' });
      if (check.ok === false) {
        res.status(check.status).json({ error: check.error });
        return;
      }

      const userId = check.userId;
      const email = check.identifier;
      const ip = getClientIp(req);
      const now = new Date().toISOString();

      const prevLogs = await dbQuery<{ ip_address: string; device_name: string }>(
        `SELECT ip_address, device_name FROM user_login_logs WHERE user_id = $1 AND success = 1 ORDER BY created_at DESC LIMIT 5`,
        [userId]
      );
      const isNewContext =
        prevLogs.rows.length > 0 &&
        !prevLogs.rows.some((l) => l.device_name === deviceName && l.ip_address === ip);

      await dbQuery(`UPDATE users SET last_login_at = $1, updated_at = $1 WHERE id = $2`, [now, userId]);

      const devCheck = await dbQuery(
        `SELECT id FROM user_devices WHERE user_id = $1 AND device_name = $2 LIMIT 1`,
        [userId, deviceName]
      );
      if (devCheck.rows.length === 0) {
        await dbQuery(
          `INSERT INTO user_devices (id, user_id, device_name, platform, browser, ip_address, trusted, last_active_at, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $7)`,
          [`dev_${crypto.randomBytes(6).toString('hex')}`, userId, deviceName, platform, browser, ip, now]
        );
      } else {
        await dbQuery(`UPDATE user_devices SET last_active_at = $1, ip_address = $2 WHERE id = $3`, [
          now,
          ip,
          String(devCheck.rows[0].id),
        ]);
      }

      await dbQuery(
        `INSERT INTO user_login_logs (id, user_id, email, ip_address, device_name, success, suspicious, failure_reason, created_at)
         VALUES ($1, $2, $3, $4, $5, 1, $6, '', $7)`,
        [`ull_${crypto.randomBytes(6).toString('hex')}`, userId, email, ip, deviceName, isNewContext ? 1 : 0, now]
      );

      if (isNewContext) {
        await dbQuery(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, 'Nouvelle connexion détectée', $3, 'security', 0, $4)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            userId,
            `Connexion validée par code sur ${deviceName} (${ip}).`,
            now,
          ]
        );
      }

      const sessionToken = await createUserSession(userId, ip, String(req.headers['user-agent'] || ''));
      setUserSessionCookie(req, res, sessionToken);
      res.json({ sessionToken, userId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur validation code.' });
    }
  });

  // 2c. Resend fresh 6-8 digit auth code
  router.post('/auth/code/resend', async (req, res) => {
    try {
      const challengeId = String(req.body?.challengeId || '').trim();
      const prev = await dbQuery<{ user_id: string; identifier: string; purpose: string }>(
        `SELECT user_id, identifier, purpose FROM auth_verification_codes WHERE id = $1 LIMIT 1`,
        [challengeId]
      );
      if (prev.rows.length === 0) {
        res.status(404).json({ error: 'Challenge introuvable.' });
        return;
      }
      const p = prev.rows[0];
      const next = await issueAuthVerificationCode({
        userId: String(p.user_id),
        identifier: String(p.identifier),
        purpose: p.purpose === 'password_reset' ? 'password_reset' : 'auth',
      });
      res.json({
        challengeId: next.challengeId,
        codeLength: next.codeLength,
        verificationCode: next.code,
        expiresAt: next.expiresAt,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur renvoi du code.' });
    }
  });

  // 2d. Forgot Password - Request 6-8 digit reset code by email or phone
  router.post('/auth/forgot-password/request', async (req, res) => {
    try {
      const rawIdentifier = String(req.body?.identifier || '').trim();
      if (!rawIdentifier) {
        res.status(400).json({ error: 'Indiquez votre adresse e-mail ou numéro de téléphone.' });
        return;
      }

      let foundUserId = '';
      let foundEmail = '';
      if (rawIdentifier.includes('@')) {
        const resAuth = await dbQuery<{ user_id: string; email: string }>(
          `SELECT user_id, email FROM user_auth WHERE email = $1 LIMIT 1`,
          [rawIdentifier.toLowerCase()]
        );
        if (resAuth.rows.length > 0) {
          foundUserId = String(resAuth.rows[0].user_id);
          foundEmail = String(resAuth.rows[0].email);
        }
      } else {
        const digits = rawIdentifier.replace(/\D/g, '').slice(-10);
        const resUsers = await dbQuery<{ id: string; email: string; phone: string }>(
          `SELECT id, email, phone FROM users WHERE phone <> '' LIMIT 200`
        );
        const matched = resUsers.rows.find((u) => String(u.phone).replace(/\D/g, '').endsWith(digits) && digits.length >= 8);
        if (matched) {
          foundUserId = String(matched.id);
          foundEmail = String(matched.email);
        }
      }

      if (!foundUserId) {
        res.status(404).json({ error: 'Aucun compte client correspondant trouvé.' });
        return;
      }

      const challenge = await issueAuthVerificationCode({
        userId: foundUserId,
        identifier: foundEmail || rawIdentifier,
        purpose: 'password_reset',
      });

      res.json({
        challengeId: challenge.challengeId,
        codeLength: challenge.codeLength,
        verificationCode: challenge.code,
        expiresAt: challenge.expiresAt,
        accountHint: foundEmail,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur demande réinitialisation.' });
    }
  });

  // 2e. Forgot Password - Verify code & update password
  router.post('/auth/forgot-password/reset', async (req, res) => {
    try {
      const challengeId = String(req.body?.challengeId || '');
      const code = String(req.body?.code || '');
      const newPassword = String(req.body?.newPassword || '');

      if (newPassword.length < 8) {
        res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
        return;
      }

      const check = await verifyAuthVerificationCode({ challengeId, code, purpose: 'password_reset' });
      if (check.ok === false) {
        res.status(check.status).json({ error: check.error });
        return;
      }

      const now = new Date().toISOString();
      const newHash = hashSecretScrypt(newPassword);
      await dbQuery(`UPDATE user_auth SET password_hash = $1, updated_at = $2 WHERE user_id = $3`, [
        newHash,
        now,
        check.userId,
      ]);
      await dbQuery(
        `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
         VALUES ($1, $2, 'Mot de passe réinitialisé', 'Votre mot de passe RAHIM MONEY a été modifié avec succès.', 'security', 0, $3)`,
        [`ntf_${crypto.randomBytes(6).toString('hex')}`, check.userId, now]
      );

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur réinitialisation mot de passe.' });
    }
  });

  // 3. Logout
  router.post('/auth/logout', requireUserSession, async (req: AuthRequest, res) => {
    await dbQuery(`UPDATE user_sessions SET revoked = 1 WHERE id = $1`, [req.userSessionId]);
    clearUserSessionCookie(req, res);
    res.json({ ok: true });
  });

  // 4. Hydrate complete client workspace from PostgreSQL/SQL
  router.get('/auth/me', requireUserSession, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const [
      uRes,
      aRes,
      wRes,
      txRes,
      benRes,
      pmRes,
      goalRes,
      cardRes,
      ntfRes,
      refRes,
      tktRes,
      bdgRes,
      devRes,
      kycRes,
      ibanRes,
      pispiRes,
      sessRes,
      loginLogsRes,
      depositsRes,
      withdrawalsRes,
      sysCfgRes,
      insOptRes,
      insReqRes,
      credOptRes,
      credReqRes,
      salesCatRes,
      salesPubRes,
      salesMyRes,
    ] = await Promise.all([
      dbQuery(`SELECT * FROM users WHERE id = $1 LIMIT 1`, [uid]),
      dbQuery(`SELECT * FROM user_auth WHERE user_id = $1 LIMIT 1`, [uid]),
      dbQuery(`SELECT * FROM wallets WHERE user_id = $1 LIMIT 1`, [uid]),
      dbQuery(`SELECT * FROM transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 120`, [uid]),
      dbQuery(`SELECT * FROM beneficiaries WHERE user_id = $1 ORDER BY is_favorite DESC, created_at DESC LIMIT 60`, [uid]),
      dbQuery(`SELECT * FROM payment_methods WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`, [uid]),
      dbQuery(`SELECT * FROM savings_goals WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`, [uid]),
      dbQuery(`SELECT * FROM virtual_cards WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`, [uid]),
      dbQuery(`SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`, [uid]),
      dbQuery(`SELECT * FROM referrals WHERE referred_user_id = $1 ORDER BY created_at DESC LIMIT 20`, [uid]),
      dbQuery(`SELECT * FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`, [uid]),
      dbQuery(`SELECT * FROM budgets WHERE user_id = $1 LIMIT 1`, [uid]),
      dbQuery(`SELECT * FROM user_devices WHERE user_id = $1 ORDER BY last_active_at DESC LIMIT 20`, [uid]),
      dbQuery(`SELECT document_type, document_number_masked FROM kyc_verifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`, [uid]),
      dbQuery(`SELECT * FROM user_ibans WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`, [uid]),
      dbQuery(`SELECT * FROM pispi_profiles WHERE user_id = $1 LIMIT 1`, [uid]),
      dbQuery(`SELECT id, ip_address, user_agent, expires_at, revoked, created_at FROM user_sessions WHERE user_id = $1 AND revoked = 0 ORDER BY created_at DESC LIMIT 15`, [uid]),
      dbQuery(`SELECT id, ip_address, device_name, success, suspicious, failure_reason, created_at FROM user_login_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`, [uid]),
      dbQuery(`SELECT id, reference, operator, amount, currency, target_account, provider_tx_ref, proof_filename, status, verification_notes, credited_tx_id, credited_at, created_at, updated_at FROM deposit_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`, [uid]),
      dbQuery(`SELECT id, reference, operator, destination_phone, amount, fee, net_amount, status, payout_reference, review_notes, paid_at, created_at, updated_at FROM withdrawal_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`, [uid]),
      dbQuery(`SELECT orange_money_receiver, wave_payment_url, wave_link_verified FROM system_configs WHERE id = 'active' LIMIT 1`),
      dbQuery(`SELECT * FROM insurance_options WHERE is_active = 1 ORDER BY family ASC, created_at ASC`),
      dbQuery(`SELECT * FROM insurance_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40`, [uid]),
      dbQuery(`SELECT * FROM credit_options WHERE is_active = 1 ORDER BY min_amount ASC, created_at ASC`),
      dbQuery(`SELECT id, reference, option_id, amount, duration_months, invoice_number, id_number, whatsapp_phone, personal_phone, email, purpose, status, admin_notes, created_at, updated_at FROM credit_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`, [uid]),
      dbQuery(`SELECT * FROM marketplace_categories WHERE is_active = 1 ORDER BY name ASC`),
      dbQuery(`SELECT * FROM marketplace_products WHERE status = 'VALIDE' ORDER BY created_at DESC LIMIT 80`),
      dbQuery(`SELECT * FROM marketplace_products WHERE seller_user_id = $1 ORDER BY created_at DESC LIMIT 40`, [uid]),
    ]);

    const u = uRes.rows[0];
    const authRow = aRes.rows[0];
    const w = wRes.rows[0];
    if (!u || !authRow || !w) {
      res.status(404).json({ error: 'Données utilisateur introuvables.' });
      return;
    }

    // Ensure PI-SPI profile exists for legacy accounts
    let pispiRow = pispiRes.rows[0];
    if (!pispiRow) {
      const now = new Date().toISOString();
      const pispiId = makePispiId(String(u.rahim_id));
      const primaryAlias = `@${String(u.rahim_tag)}`;
      await dbQuery(
        `INSERT INTO pispi_profiles (user_id, pispi_id, primary_alias, alias_type, participant_code, participant_name, enrollment_status, created_at, updated_at)
         VALUES ($1, $2, $3, 'SHID', 'RAHIMCI', 'RAHIM MONEY UEMOA', 'SANDBOX_ACTIVE', $4, $4)
         ON CONFLICT (user_id) DO NOTHING`,
        [uid, pispiId, primaryAlias, now]
      );
      const reloaded = await dbQuery(`SELECT * FROM pispi_profiles WHERE user_id = $1 LIMIT 1`, [uid]);
      pispiRow = reloaded.rows[0];
    }

    const primaryAlias = pispiRow ? String(pispiRow.primary_alias) : `@${String(u.rahim_tag)}`;
    const pispiId = pispiRow ? String(pispiRow.pispi_id) : makePispiId(String(u.rahim_id));
    const userPhone = String(u.phone || '');

    const pispiReqRes = await dbQuery(
      `SELECT * FROM pispi_requests
       WHERE requester_user_id = $1 OR payer_alias = $2 OR payer_alias = $3 OR ($4 <> '' AND payer_alias = $4)
       ORDER BY created_at DESC LIMIT 40`,
      [uid, primaryAlias, pispiId, userPhone]
    );

    const todayPrefix = new Date().toISOString().slice(0, 10);
    const monthPrefix = new Date().toISOString().slice(0, 7);

    const settledDebits = txRes.rows.filter(
      (t) => t.direction === 'debit' && (t.status === 'sandbox_settled' || t.status === 'completed')
    );
    const totalDebited = settledDebits.reduce((acc, t) => acc + Number(t.total_amount || 0), 0);
    const dailySpent = settledDebits
      .filter((t) => String(t.created_at || '').startsWith(todayPrefix))
      .reduce((acc, t) => acc + Number(t.total_amount || 0), 0);
    const monthlySpent = settledDebits
      .filter((t) => String(t.created_at || '').startsWith(monthPrefix))
      .reduce((acc, t) => acc + Number(t.total_amount || 0), 0);

    const serverKyc = String(u.kyc_status || 'EN_ATTENTE') as 'VERIFIE' | 'EN_ATTENTE' | 'REFUSE' | 'EXAMEN_MANUEL';
    const ibanRow = ibanRes.rows[0];
    const cfgRow = sysCfgRes.rows[0];
    const omReceiver = String(cfgRow?.orange_money_receiver || DEFAULT_ORANGE_MONEY_RECEIVER);
    const waveUrl = String(cfgRow?.wave_payment_url || DEFAULT_WAVE_PAYMENT_URL);
    const waveLinkVerified = Number(cfgRow?.wave_link_verified ?? 0) === 1;

    res.json({
      dbDriver: getDbDriver(),
      account: {
        uid: String(u.id),
        rahimId: String(u.rahim_id),
        displayName: `${String(u.first_name || '')} ${String(u.last_name || '')}`.trim() || 'Client RAHIM',
        rahimTag: String(u.rahim_tag),
        kycLevel: Number(u.kyc_level || 1),
        kycStatus: mapKycStatusToClient(serverKyc),
        serverKycStatus: serverKyc,
        accountStatus: u.account_status === 'SUSPENDED' || u.account_status === 'LOCKED_TEMP' ? 'suspended' : 'active',
        referralCode: String(authRow.referral_code || `RM-${String(u.rahim_id).slice(-6)}`),
        role: 'user',
      },
      profile: {
        uid: String(u.id),
        email: String(u.email || ''),
        phone: userPhone,
        firstName: String(u.first_name || ''),
        lastName: String(u.last_name || ''),
        city: String(u.city || 'Abidjan'),
        country: String(u.country || "Côte d'Ivoire"),
        idType: (kycRes.rows[0]?.document_type as string) || 'none',
        idNumberMasked: (kycRes.rows[0]?.document_number_masked as string) || '',
        birthDate: String(u.date_of_birth || ''),
      },
      security: {
        uid: String(u.id),
        pinHash: String(authRow.pin_hash || ''),
        pinLength: Number(authRow.pin_length || 0),
        failedPinAttempts: Number(authRow.failed_pin_attempts || 0),
        lockedUntil: Number(authRow.locked_until || 0),
        phoneVerified: Number(authRow.phone_verified) === 1,
        twoFactorEnabled: Number(authRow.two_factor_enabled) === 1,
        biometricEnabled: Number(authRow.biometric_enabled || 0) === 1,
        biometricCredentialId: String(authRow.biometric_credential_id || ''),
        photoLockEnabled: Number(authRow.photo_lock_enabled || 0) === 1,
        photoLockData: String(authRow.photo_lock_data || ''),
      },
      wallet: {
        uid: String(u.id),
        mainBalance: Number(w.available_balance || 0),
        vaultBalance: Number(w.vault_balance || 0),
        sandboxBalance: Number(w.sandbox_balance || 0),
        sandboxVaultBalance: Number(w.sandbox_vault_balance || 0),
        currency: 'XOF',
        totalCredited: Number(w.sandbox_balance || 0) + Number(w.available_balance || 0),
        totalDebited,
        dailySpent,
        monthlySpent,
        dailyLimit: Number(w.daily_limit || 200000),
        monthlyLimit: Number(w.monthly_limit || 1000000),
        status: w.status === 'FROZEN' ? 'frozen' : 'active',
      },
      iban: ibanRow
        ? {
            id: String(ibanRow.id),
            uid: String(ibanRow.user_id),
            iban: String(ibanRow.iban),
            bic: String(ibanRow.bic || ''),
            bankCode: String(ibanRow.bank_code || ''),
            bankName: String(ibanRow.bank_name),
            accountHolder: String(ibanRow.account_holder),
            status: String(ibanRow.status) as 'PENDING_VERIFICATION' | 'VERIFIED' | 'SUSPENDED',
            notes: String(ibanRow.notes || ''),
            createdAt: String(ibanRow.created_at),
            updatedAt: String(ibanRow.updated_at),
          }
        : null,
      pispiProfile: pispiRow
        ? {
            uid: String(pispiRow.user_id),
            pispiId: String(pispiRow.pispi_id),
            primaryAlias: String(pispiRow.primary_alias),
            aliasType: String(pispiRow.alias_type),
            participantCode: String(pispiRow.participant_code),
            participantName: String(pispiRow.participant_name),
            enrollmentStatus: String(pispiRow.enrollment_status),
          }
        : null,
      pispiRequests: pispiReqRes.rows.map((r) => ({
        id: String(r.id),
        requesterUid: String(r.requester_user_id),
        requesterName: String(r.requester_name),
        requesterAlias: String(r.requester_alias),
        payerAlias: String(r.payer_alias),
        payerName: String(r.payer_name || ''),
        amount: Number(r.amount || 0),
        motif: String(r.motif || ''),
        environment: r.environment === 'production' ? 'production' : 'sandbox',
        status: String(r.status),
        reference: String(r.reference),
        txReference: String(r.tx_reference || ''),
        createdAt: String(r.created_at),
      })),
      transactions: txRes.rows.map((t) => ({
        id: String(t.id),
        uid: String(t.user_id),
        type: String(t.tx_type),
        channel: String(t.channel),
        environment: t.environment === 'sandbox' ? 'sandbox' : 'production',
        direction: String(t.direction),
        amount: Number(t.amount || 0),
        fee: Number(t.fee || 0),
        totalAmount: Number(t.total_amount || 0),
        currency: 'XOF',
        status: String(t.status),
        providerStatus: String(t.provider_status),
        providerName: String(t.provider_name),
        recipientName: String(t.recipient_name),
        recipientIdentifier: String(t.recipient_identifier),
        reference: String(t.reference),
        idempotencyKey: String(t.idempotency_key),
        description: String(t.description),
        category: String(t.category),
        flaggedSuspicious: Number(t.flagged_suspicious) === 1,
        flagReason: String(t.flag_reason || ''),
        createdAt: String(t.created_at),
      })),
      beneficiaries: benRes.rows.map((b) => ({
        id: String(b.id),
        uid: String(b.user_id),
        name: String(b.name),
        phone: String(b.phone || ''),
        iban: String(b.iban || ''),
        bankName: String(b.bank_name || ''),
        rahimTag: String(b.rahim_tag || ''),
        channel: String(b.channel),
        isFavorite: Number(b.is_favorite) === 1,
      })),
      paymentMethods: pmRes.rows.map((p) => ({
        id: String(p.id),
        uid: String(p.user_id),
        type: String(p.type),
        institutionName: String(p.institution_name),
        institutionCode: String(p.institution_code || ''),
        accountMasked: String(p.account_masked),
        iban: String(p.iban || ''),
        status: String(p.status),
      })),
      goals: goalRes.rows.map((g) => ({
        id: String(g.id),
        uid: String(g.user_id),
        title: String(g.title),
        targetAmount: Number(g.target_amount || 0),
        currentAmount: Number(g.current_amount || 0),
        environment: g.environment === 'sandbox' ? 'sandbox' : 'production',
        scheduleFrequency: String(g.schedule_frequency),
        scheduleAmount: Number(g.schedule_amount || 0),
        nextRunDate: String(g.next_run_date || ''),
        status: String(g.status),
      })),
      cards: cardRes.rows.map((c) => ({
        id: String(c.id),
        uid: String(c.user_id),
        cardType: String(c.card_type),
        partnerBank: String(c.partner_bank),
        status: String(c.status),
        maskedPan: String(c.masked_pan),
        issuerCardToken: String(c.issuer_card_token || ''),
        expiryLabel: String(c.expiry_label),
        cardBalance: Number(c.card_balance || 0),
        sandboxCardBalance: Number(c.sandbox_card_balance || 0),
        dailyLimit: Number(c.daily_limit || 250000),
        monthlyLimit: Number(c.monthly_limit || 1500000),
        isFrozen: Number(c.is_frozen) === 1,
        kycVerified: Number(c.kyc_verified) === 1,
        notes: String(c.notes || ''),
      })),
      notifications: ntfRes.rows.map((n) => ({
        id: String(n.id),
        uid: String(n.user_id),
        title: String(n.title),
        body: String(n.body),
        category: String(n.category),
        isRead: Number(n.is_read) === 1,
        createdAt: String(n.created_at),
      })),
      referrals: refRes.rows.map((r) => ({
        id: String(r.id),
        referredUid: String(r.referred_user_id),
        referralCode: String(r.referral_code),
        promoCode: String(r.promo_code || ''),
        bonusAmount: Number(r.bonus_amount || 0),
        status: String(r.status),
        fraudCheckPassed: Number(r.fraud_check_passed) === 1,
      })),
      tickets: tktRes.rows.map((t) => ({
        id: String(t.id),
        uid: String(t.user_id),
        subject: String(t.subject),
        category: String(t.category),
        message: String(t.message),
        priority: String(t.priority),
        status: String(t.status).toLowerCase(),
        adminResponse: String(t.admin_response || ''),
        createdAt: String(t.created_at),
      })),
      budget: bdgRes.rows[0]
        ? {
            uid: String(bdgRes.rows[0].user_id),
            monthlyLimit: Number(bdgRes.rows[0].monthly_limit || 300000),
            alertThresholdPct: Number(bdgRes.rows[0].alert_threshold_pct || 80),
          }
        : null,
      devices: devRes.rows.map((d) => ({
        id: String(d.id),
        uid: String(d.user_id),
        deviceName: String(d.device_name),
        platform: String(d.platform),
        browser: String(d.browser),
        ipHash: String(d.ip_address || ''),
        trusted: Number(d.trusted) === 1,
        lastActiveAt: String(d.last_active_at),
      })),
      userSessions: sessRes.rows.map((s) => ({
        id: String(s.id),
        ipAddress: String(s.ip_address || ''),
        userAgent: String(s.user_agent || ''),
        expiresAt: Number(s.expires_at),
        revoked: Number(s.revoked) === 1,
        createdAt: String(s.created_at),
        isCurrent: String(s.id) === req.userSessionId,
      })),
      loginLogs: loginLogsRes.rows.map((l) => ({
        id: String(l.id),
        ipAddress: String(l.ip_address || ''),
        deviceName: String(l.device_name || ''),
        success: Number(l.success) === 1,
        suspicious: Number(l.suspicious) === 1,
        failureReason: String(l.failure_reason || ''),
        createdAt: String(l.created_at),
      })),
      depositRequests: depositsRes.rows.map((d) => ({
        id: String(d.id),
        reference: String(d.reference),
        operator: String(d.operator) as 'ORANGE_MONEY' | 'WAVE',
        amount: Number(d.amount || 0),
        currency: 'XOF' as const,
        targetAccount: String(d.target_account),
        providerTxRef: String(d.provider_tx_ref),
        proofFilename: String(d.proof_filename || ''),
        status: String(d.status) as 'EN_ATTENTE' | 'EN_VERIFICATION' | 'VALIDE' | 'REFUSE',
        verificationNotes: String(d.verification_notes || ''),
        creditedTxId: String(d.credited_tx_id || ''),
        creditedAt: String(d.credited_at || ''),
        createdAt: String(d.created_at),
        updatedAt: String(d.updated_at),
      })),
      withdrawalRequests: withdrawalsRes.rows.map((wRow) => ({
        id: String(wRow.id),
        reference: String(wRow.reference),
        operator: String(wRow.operator) as 'ORANGE_MONEY' | 'WAVE' | 'MTN_MOMO' | 'MOOV_MONEY',
        destinationPhone: String(wRow.destination_phone),
        amount: Number(wRow.amount || 0),
        fee: Number(wRow.fee || 0),
        netAmount: Number(wRow.net_amount || 0),
        status: String(wRow.status) as 'EN_ATTENTE' | 'EN_VERIFICATION' | 'PAYE' | 'REFUSE',
        payoutReference: String(wRow.payout_reference || ''),
        reviewNotes: String(wRow.review_notes || ''),
        paidAt: String(wRow.paid_at || ''),
        createdAt: String(wRow.created_at),
        updatedAt: String(wRow.updated_at),
      })),
      depositChannels: {
        orangeMoney: getOrangeMoneyConnectorStatus(omReceiver),
        wave: getWaveConnectorStatus(waveUrl, waveLinkVerified),
        orangeMoneyReceiver: omReceiver,
        wavePaymentUrl: waveUrl,
        waveLinkVerified,
      },
      insuranceOptions: insOptRes.rows.map((o) => ({
        id: String(o.id),
        family: String(o.family),
        subOption: String(o.sub_option),
        title: String(o.title),
        description: String(o.description),
        monthlyPremium: Number(o.monthly_premium || 0),
        coverageAmount: Number(o.coverage_amount || 0),
      })),
      insuranceRequests: insReqRes.rows.map((r) => ({
        id: String(r.id),
        reference: String(r.reference),
        optionId: String(r.option_id),
        family: String(r.family),
        subOption: String(r.sub_option),
        title: String(r.title),
        monthlyPremium: Number(r.monthly_premium || 0),
        beneficiaryDetails: String(r.beneficiary_details || ''),
        assetDetails: String(r.asset_details || ''),
        phone: String(r.phone || ''),
        status: String(r.status),
        adminNotes: String(r.admin_notes || ''),
        createdAt: String(r.created_at),
      })),
      creditOptions: credOptRes.rows.map((c) => ({
        id: String(c.id),
        title: String(c.title),
        minAmount: Number(c.min_amount || 5000),
        maxAmount: Number(c.max_amount || 815000),
        durationMonths: Number(c.duration_months || 6),
        interestRatePct: Number(c.interest_rate_pct || 5),
        description: String(c.description || ''),
      })),
      creditRequests: credReqRes.rows.map((r) => ({
        id: String(r.id),
        reference: String(r.reference),
        optionId: String(r.option_id || ''),
        amount: Number(r.amount || 0),
        durationMonths: Number(r.duration_months || 6),
        invoiceNumber: String(r.invoice_number),
        idNumber: String(r.id_number),
        whatsappPhone: String(r.whatsapp_phone),
        personalPhone: String(r.personal_phone),
        email: String(r.email),
        purpose: String(r.purpose || ''),
        status: String(r.status),
        adminNotes: String(r.admin_notes || ''),
        createdAt: String(r.created_at),
      })),
      salesCategories: salesCatRes.rows.map((c) => ({
        id: String(c.id),
        name: String(c.name),
        description: String(c.description || ''),
      })),
      salesProducts: salesPubRes.rows.map((p) => {
        let images: string[] = [];
        try {
          images = JSON.parse(String(p.images_json || '[]'));
        } catch {
          images = [];
        }
        return {
          id: String(p.id),
          reference: String(p.reference),
          sellerUserId: String(p.seller_user_id),
          sellerName: String(p.seller_name),
          categoryId: String(p.category_id),
          categoryName: String(p.category_name),
          title: String(p.title),
          price: Number(p.price || 0),
          description: String(p.description),
          images: Array.isArray(images) ? images : [],
          sellerPhone: String(p.seller_phone),
          sellerWhatsapp: String(p.seller_whatsapp),
          status: String(p.status),
          adminNotes: String(p.admin_notes || ''),
          createdAt: String(p.created_at),
        };
      }),
      mySalesProducts: salesMyRes.rows.map((p) => {
        let images: string[] = [];
        try {
          images = JSON.parse(String(p.images_json || '[]'));
        } catch {
          images = [];
        }
        return {
          id: String(p.id),
          reference: String(p.reference),
          sellerUserId: String(p.seller_user_id),
          sellerName: String(p.seller_name),
          categoryId: String(p.category_id),
          categoryName: String(p.category_name),
          title: String(p.title),
          price: Number(p.price || 0),
          description: String(p.description),
          images: Array.isArray(images) ? images : [],
          sellerPhone: String(p.seller_phone),
          sellerWhatsapp: String(p.seller_whatsapp),
          status: String(p.status),
          adminNotes: String(p.admin_notes || ''),
          createdAt: String(p.created_at),
        };
      }),
    });
  });

  // 5. Save phone OTP verified + scrypt PIN setup
  router.post('/onboarding/complete', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const phone = String(req.body?.phone || '').trim().slice(0, 24);
      const pinHash = String(req.body?.pinHash || '').trim();
      const pinLength = Number(req.body?.pinLength || 4);
      const firstName = String(req.body?.firstName || '').trim().slice(0, 60);
      const lastName = String(req.body?.lastName || '').trim().slice(0, 60);
      const city = String(req.body?.city || '').trim().slice(0, 60);
      const now = new Date().toISOString();

      if (!pinHash.startsWith('scrypt$')) {
        res.status(400).json({ error: 'Format de hachage PIN invalide.' });
        return;
      }

      await withDbTransaction(async (tx) => {
        await tx.query(
          `UPDATE user_auth SET pin_hash = $1, pin_length = $2, failed_pin_attempts = 0, locked_until = 0, phone_verified = 1, updated_at = $3 WHERE user_id = $4`,
          [pinHash, pinLength, now, uid]
        );
        await tx.query(
          `UPDATE users SET
            phone = COALESCE(NULLIF($1, ''), phone),
            first_name = COALESCE(NULLIF($2, ''), first_name),
            last_name = COALESCE(NULLIF($3, ''), last_name),
            city = COALESCE(NULLIF($4, ''), city),
            updated_at = $5
           WHERE id = $6`,
          [phone, firstName, lastName, city, now, uid]
        );
        await tx.query(
          `INSERT INTO audit_logs (id, actor_type, actor_id, actor_label, action, target_type, target_id, details, severity, created_at)
           VALUES ($1, 'USER', $2, $3, 'SECURITY_PIN_CONFIGURED', 'user_auth', $2, $4, 'INFO', $5)`,
          [
            `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
            uid,
            req.user!.rahimId,
            `Code PIN ${pinLength} chiffres configuré (scrypt) et numéro vérifié.`,
            now,
          ]
        );
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur configuration sécurité.' });
    }
  });

  // 6. Trigger RAHIM VERIFY 8-step evaluation
  router.post('/verify/evaluate', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const uRes = await dbQuery<{ rahim_id: string; phone: string }>(
        `SELECT rahim_id, phone FROM users WHERE id = $1 LIMIT 1`,
        [uid]
      );
      if (uRes.rows.length === 0) {
        res.status(404).json({ error: 'Profil utilisateur introuvable.' });
        return;
      }

      const firstName = String(req.body?.firstName || '').trim().slice(0, 60);
      const lastName = String(req.body?.lastName || '').trim().slice(0, 60);
      const city = String(req.body?.city || 'Abidjan').trim().slice(0, 60);
      const dateOfBirth = String(req.body?.dateOfBirth || '').trim().slice(0, 20);
      const now = new Date().toISOString();

      if (firstName || lastName || city || dateOfBirth) {
        await dbQuery(
          `UPDATE users SET
            first_name = COALESCE(NULLIF($1, ''), first_name),
            last_name = COALESCE(NULLIF($2, ''), last_name),
            city = COALESCE(NULLIF($3, ''), city),
            date_of_birth = COALESCE(NULLIF($4, ''), date_of_birth),
            updated_at = $5
           WHERE id = $6`,
          [firstName, lastName, city, dateOfBirth, now, uid]
        );
      }

      const result = await runRahimVerifyEngine({
        userId: uid,
        rahimId: uRes.rows[0].rahim_id,
        phone: String(req.body?.phone || uRes.rows[0].phone || ''),
        phoneOtpVerified: Boolean(req.body?.phoneOtpVerified),
        firstName,
        lastName,
        city,
        dateOfBirth,
        documentType: String(req.body?.documentType || 'none'),
        documentNumber: String(req.body?.documentNumber || ''),
      });

      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur moteur RAHIM VERIFY.' });
    }
  });

  // 7. Record user transaction into SQL + double-entry ledger + wallets + anomaly detection + notification
  router.post('/transactions/record', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const reference = String(req.body?.reference || '').trim();
      const idempotencyKey = String(req.body?.idempotencyKey || '').trim();
      const txType = String(req.body?.type || 'transfer');
      const channel = String(req.body?.channel || 'rahim');
      const environment = req.body?.environment === 'sandbox' ? 'sandbox' : 'production';
      const direction = String(req.body?.direction || 'debit');
      const amount = Math.round(Number(req.body?.amount || 0));
      const fee = Math.round(Number(req.body?.fee || 0));
      const totalAmount = Math.round(Number(req.body?.totalAmount || amount + fee));
      const status = String(req.body?.status || 'awaiting_provider');
      const providerStatus = String(req.body?.providerStatus || '');
      const providerName = String(req.body?.providerName || '');
      const recipientName = String(req.body?.recipientName || '').slice(0, 100);
      const recipientIdentifier = String(req.body?.recipientIdentifier || '').slice(0, 100);
      const description = String(req.body?.description || '').slice(0, 240);
      const category = String(req.body?.category || 'Transferts').slice(0, 40);
      let flaggedSuspicious = req.body?.flaggedSuspicious ? 1 : 0;
      let flagReason = String(req.body?.flagReason || '').slice(0, 200);

      if (!reference || !idempotencyKey || amount <= 0) {
        res.status(400).json({ error: 'Données transactionnelles invalides.' });
        return;
      }

      const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();

      await withDbTransaction(async (tx) => {
        const dup = await tx.query(`SELECT id FROM transactions WHERE idempotency_key = $1 LIMIT 1`, [idempotencyKey]);
        if (dup.rows.length > 0) return;

        const wRes = await tx.query<{
          available_balance: number;
          vault_balance: number;
          sandbox_balance: number;
          sandbox_vault_balance: number;
          daily_limit: number;
        }>(
          `SELECT available_balance, vault_balance, sandbox_balance, sandbox_vault_balance, daily_limit FROM wallets WHERE user_id = $1 LIMIT 1`,
          [uid]
        );
        if (wRes.rows.length === 0) throw new Error('Portefeuille introuvable.');
        const w = wRes.rows[0];

        // Server-side unusual activity detection (velocity + AML threshold + daily cap)
        const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
        const velocityRes = await tx.query<{ c: number }>(
          `SELECT COUNT(*) AS c FROM transactions WHERE user_id = $1 AND created_at >= $2`,
          [uid, tenMinAgo]
        );
        const recentCount = Number(velocityRes.rows[0]?.c ?? 0);
        if (recentCount >= 5 && !flaggedSuspicious) {
          flaggedSuspicious = 1;
          flagReason = 'Vélocité inhabituelle (≥ 5 opérations en 10 minutes)';
        } else if (amount >= 2000000 && !flaggedSuspicious) {
          flaggedSuspicious = 1;
          flagReason = 'Seuil de vigilance LBC/FT BCEAO (≥ 2 000 000 FCFA)';
        } else if (direction === 'debit' && totalAmount > Number(w.daily_limit || 200000) && !flaggedSuspicious) {
          flaggedSuspicious = 1;
          flagReason = `Dépassement du plafond journalier configuré (${Number(w.daily_limit).toLocaleString('fr-FR')} FCFA)`;
        }

        if (environment === 'sandbox' && status === 'sandbox_settled') {
          let sBal = Number(w.sandbox_balance || 0);
          let svBal = Number(w.sandbox_vault_balance || 0);
          if (txType === 'vault_deposit') {
            if (sBal < amount) throw new Error('Solde Bac à Sable insuffisant pour ce dépôt Coffre.');
            sBal -= amount;
            svBal = Math.min(2000000, svBal + amount);
          } else if (txType === 'vault_withdraw') {
            if (svBal < amount) throw new Error('Solde Coffre Bac à Sable insuffisant.');
            svBal -= amount;
            sBal = Math.min(2000000, sBal + amount);
          } else if (direction === 'debit') {
            if (sBal < totalAmount) throw new Error('Solde Bac à Sable insuffisant pour cette opération.');
            sBal -= totalAmount;
          } else if (direction === 'credit') {
            sBal = Math.min(2000000, sBal + amount);
          }
          await tx.query(
            `UPDATE wallets SET sandbox_balance = $1, sandbox_vault_balance = $2, updated_at = $3 WHERE user_id = $4`,
            [sBal, svBal, now, uid]
          );
        }

        await tx.query(
          `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'XOF', $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
          [
            txId,
            reference,
            idempotencyKey,
            uid,
            txType,
            channel,
            environment,
            direction,
            amount,
            fee,
            totalAmount,
            status,
            providerStatus,
            providerName,
            recipientName,
            recipientIdentifier,
            description,
            category,
            flaggedSuspicious,
            flagReason,
            now,
          ]
        );

        if (status === 'sandbox_settled' || status === 'completed') {
          const sourceAcc = environment === 'sandbox' ? 'SANDBOX_POOL' : 'USER_MAIN';
          const destAcc = txType === 'vault_deposit' ? 'USER_VAULT' : 'SETTLEMENT_CLEARING';
          await tx.query(
            `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
             VALUES ($1, $2, $3, $4, 'DEBIT', $5, 'XOF', $6, $7, $8)`,
            [`ldg_${crypto.randomBytes(6).toString('hex')}`, reference, uid, sourceAcc, totalAmount, description, uid, now]
          );
          await tx.query(
            `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
             VALUES ($1, $2, $3, $4, 'CREDIT', $5, 'XOF', $6, $7, $8)`,
            [`ldg_${crypto.randomBytes(6).toString('hex')}`, reference, uid, destAcc, totalAmount, description, uid, now]
          );
        }

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            uid,
            `${recipientName} · ${amount.toLocaleString('fr-FR')} FCFA`,
            `${description} — Statut : ${providerStatus}`,
            now,
          ]
        );

        if (flaggedSuspicious) {
          await tx.query(
            `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
             VALUES ($1, $2, 'Alerte transaction inhabituelle', $3, 'security', 0, $4)`,
            [
              `ntf_${crypto.randomBytes(6).toString('hex')}`,
              uid,
              `L'opération ${reference} (${amount.toLocaleString('fr-FR')} FCFA) a été signalée : ${flagReason}.`,
              now,
            ]
          );
        }

        await tx.query(
          `INSERT INTO audit_logs (id, actor_type, actor_id, actor_label, action, target_type, target_id, details, severity, created_at)
           VALUES ($1, 'USER', $2, $3, $4, 'transactions', $5, $6, $7, $8)`,
          [
            `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
            uid,
            req.user!.rahimId,
            `TX_${txType.toUpperCase()}`,
            txId,
            `${reference} (${environment}) — ${totalAmount} FCFA (${status})`,
            flaggedSuspicious ? 'WARNING' : 'INFO',
            now,
          ]
        );
      });

      res.json({ ok: true, id: txId, reference, flaggedSuspicious: Boolean(flaggedSuspicious), flagReason });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur enregistrement transaction.' });
    }
  });

  // 8. Sandbox test funds allocation
  router.post('/sandbox/credit', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const amount = Math.min(500000, Math.max(1000, Math.round(Number(req.body?.amount || 250000))));
      const now = new Date().toISOString();
      await withDbTransaction(async (tx) => {
        const wRes = await tx.query<{ sandbox_balance: number }>(
          `SELECT sandbox_balance FROM wallets WHERE user_id = $1 LIMIT 1`,
          [uid]
        );
        if (wRes.rows.length > 0) {
          const next = Math.min(2000000, Number(wRes.rows[0].sandbox_balance || 0) + amount);
          await tx.query(`UPDATE wallets SET sandbox_balance = $1, updated_at = $2 WHERE user_id = $3`, [next, now, uid]);
          await tx.query(
            `INSERT INTO audit_logs (id, actor_type, actor_id, actor_label, action, target_type, target_id, details, severity, created_at)
             VALUES ($1, 'USER', $2, $3, 'SANDBOX_FUNDS_ALLOCATED', 'wallets', $2, $4, 'INFO', $5)`,
            [
              `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
              uid,
              req.user!.rahimId,
              `Allocation Bac à Sable de ${amount} FCFA (fonds de démonstration uniquement).`,
              now,
            ]
          );
        }
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur crédit bac à sable.' });
    }
  });

  // 9. Directory lookup (no PII)
  router.get('/directory', requireUserSession, async (req, res) => {
    const q = String(req.query?.q || '').trim().toLowerCase().replace(/^@/, '');
    if (!q) {
      res.json({ results: [] });
      return;
    }
    const rows = await dbQuery<{ id: string; first_name: string; last_name: string; rahim_tag: string }>(
      `SELECT id, first_name, last_name, rahim_tag FROM users WHERE account_status = 'ACTIVE' LIMIT 50`
    );
    const hits = rows.rows
      .filter((u) => {
        const full = `${u.first_name} ${u.last_name}`.toLowerCase();
        return u.rahim_tag.toLowerCase().includes(q) || full.includes(q);
      })
      .slice(0, 15)
      .map((u) => ({
        ownerUid: u.id,
        displayName: `${u.first_name} ${u.last_name}`.trim(),
        rahimTag: u.rahim_tag,
      }));
    res.json({ results: hits });
  });

  // 9b. PI-SPI BCEAO Connector Status, Alias Resolution, QR & Request-to-Pay
  router.get('/pispi/status', requireUserSession, (req, res) => {
    const env = req.query?.env === 'production' ? 'production' : 'sandbox';
    res.json(getPispiConnectorStatus(env));
  });

  router.post('/pispi/alias/lookup', requireUserSession, async (req, res) => {
    const alias = String(req.body?.alias || '').trim();
    const environment = req.body?.environment === 'production' ? 'production' : 'sandbox';
    if (!alias) {
      res.status(400).json({ error: 'Alias, numéro +225, IBAN ou identifiant PI-SPI requis.' });
      return;
    }

    const cleanTag = alias.replace(/^@/, '').toLowerCase();
    const localUsers = await dbQuery<{
      first_name: string;
      last_name: string;
      rahim_tag: string;
      phone: string;
      pispi_id: string;
    }>(
      `SELECT u.first_name, u.last_name, u.rahim_tag, u.phone, p.pispi_id
       FROM users u LEFT JOIN pispi_profiles p ON p.user_id = u.id
       WHERE LOWER(u.rahim_tag) = $1 OR UPPER(COALESCE(p.pispi_id, '')) = $2 OR u.phone = $3 LIMIT 1`,
      [cleanTag, alias.toUpperCase(), alias]
    );

    const localMatch = localUsers.rows[0]
      ? {
          displayName: `${localUsers.rows[0].first_name} ${localUsers.rows[0].last_name}`.trim(),
          rahimTag: localUsers.rows[0].rahim_tag,
          pispiId: localUsers.rows[0].pispi_id,
        }
      : null;

    const resolved = await resolvePispiAlias({ alias, environment, localMatch });
    if (!resolved) {
      res.status(404).json({ error: 'Format d’alias PI-SPI non reconnu (+225..., IBAN UEMOA, @tag ou PSPI-CI-...).' });
      return;
    }

    res.json({
      resolved,
      qrPayload: buildPispiQrPayload({
        pispiId: localMatch?.pispiId || resolved.alias,
        alias: resolved.alias,
        holderName: resolved.holderHint,
      }),
    });
  });

  router.post('/pispi/requests', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const payerAlias = String(req.body?.payerAlias || '').trim().slice(0, 80);
      const payerName = String(req.body?.payerName || payerAlias).trim().slice(0, 80);
      const amount = Math.round(Number(req.body?.amount || 0));
      const motif = String(req.body?.motif || 'Demande de paiement PI-SPI').trim().slice(0, 120);
      const environment = req.body?.environment === 'production' ? 'production' : 'sandbox';

      if (!payerAlias || !Number.isFinite(amount) || amount < 100 || amount > 5000000) {
        res.status(400).json({ error: 'Alias payeur et montant valide (100 à 5 000 000 FCFA) requis.' });
        return;
      }

      const meRes = await dbQuery<{ first_name: string; last_name: string; rahim_tag: string }>(
        `SELECT first_name, last_name, rahim_tag FROM users WHERE id = $1 LIMIT 1`,
        [uid]
      );
      const me = meRes.rows[0];
      const requesterName = me ? `${me.first_name} ${me.last_name}`.trim() : 'Client RAHIM';
      const requesterAlias = me ? `@${me.rahim_tag}` : req.user!.rahimId;

      const id = `prq_${crypto.randomBytes(6).toString('hex')}`;
      const reference = createPispiInstructionRef('PAIN013');
      const now = new Date().toISOString();
      const status =
        environment === 'production' && !getPispiConnectorStatus('production').productionActivated
          ? 'AWAITING_PROVIDER'
          : 'PENDING';

      await dbQuery(
        `INSERT INTO pispi_requests (id, requester_user_id, requester_name, requester_alias, payer_alias, payer_name, amount, motif, environment, status, reference, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)`,
        [id, uid, requesterName, requesterAlias, payerAlias, payerName, amount, motif, environment, status, reference, now]
      );

      // Notify target user if local RAHIM account matches payerAlias
      const cleanPayerTag = payerAlias.replace(/^@/, '').toLowerCase();
      const targetRes = await dbQuery<{ id: string }>(
        `SELECT u.id FROM users u LEFT JOIN pispi_profiles p ON p.user_id = u.id
         WHERE LOWER(u.rahim_tag) = $1 OR UPPER(COALESCE(p.pispi_id, '')) = $2 OR u.phone = $3 LIMIT 1`,
        [cleanPayerTag, payerAlias.toUpperCase(), payerAlias]
      );
      if (targetRes.rows.length > 0 && targetRes.rows[0].id !== uid) {
        await dbQuery(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, 'Demande de paiement PI-SPI reçue', $3, 'transaction', 0, $4)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            targetRes.rows[0].id,
            `${requesterName} (${requesterAlias}) vous demande ${amount.toLocaleString('fr-FR')} FCFA : ${motif}.`,
            now,
          ]
        );
      }

      res.json({ id, reference, status });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur création demande PI-SPI.' });
    }
  });

  router.post('/pispi/requests/:id/respond', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const reqId = req.params.id;
      const action = String(req.body?.action || '');
      const pinAssertionToken = String(req.body?.pinAssertionToken || '');

      if (!['PAY', 'DECLINE', 'CANCEL'].includes(action)) {
        res.status(400).json({ error: 'Action PI-SPI non reconnue.' });
        return;
      }

      if (action === 'PAY' && !verifyPinAssertion(pinAssertionToken, uid)) {
        res.status(403).json({ error: 'Vérification du code PIN requise pour régler cette demande.' });
        return;
      }

      const now = new Date().toISOString();
      let outStatus = '';
      let outTxRef = '';

      await withDbTransaction(async (tx) => {
        const rqRes = await tx.query<{
          id: string;
          requester_user_id: string;
          requester_name: string;
          requester_alias: string;
          payer_alias: string;
          amount: number;
          motif: string;
          environment: 'sandbox' | 'production';
          status: string;
          reference: string;
        }>(`SELECT * FROM pispi_requests WHERE id = $1 LIMIT 1`, [reqId]);
        if (rqRes.rows.length === 0) throw new Error('Demande PI-SPI introuvable.');
        const rq = rqRes.rows[0];

        if (rq.status !== 'PENDING' && rq.status !== 'AWAITING_PROVIDER') {
          throw new Error('Cette demande PI-SPI a déjà été clôturée.');
        }

        if (action === 'CANCEL') {
          if (rq.requester_user_id !== uid) throw new Error('Seul le demandeur peut annuler cette demande.');
          outStatus = 'CANCELLED';
          await tx.query(`UPDATE pispi_requests SET status = 'CANCELLED', updated_at = $1 WHERE id = $2`, [now, reqId]);
          return;
        }

        if (action === 'DECLINE') {
          outStatus = 'DECLINED';
          await tx.query(`UPDATE pispi_requests SET status = 'DECLINED', updated_at = $1 WHERE id = $2`, [now, reqId]);
          await tx.query(
            `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
             VALUES ($1, $2, 'Demande PI-SPI refusée', $3, 'transaction', 0, $4)`,
            [
              `ntf_${crypto.randomBytes(6).toString('hex')}`,
              rq.requester_user_id,
              `Votre demande de ${Number(rq.amount).toLocaleString('fr-FR')} FCFA (${rq.reference}) a été déclinée.`,
              now,
            ]
          );
          return;
        }

        // PAY action
        const amt = Number(rq.amount);
        const pispiProdReady = getPispiConnectorStatus('production').productionActivated;
        if (rq.environment === 'production' && !pispiProdReady) {
          outStatus = 'AWAITING_PROVIDER';
          outTxRef = createPispiInstructionRef('PACS008');
          await tx.query(
            `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, created_at)
             VALUES ($1, $2, $3, $4, 'pispi', 'pispi', 'production', 'debit', $5, 150, $6, 'XOF', 'awaiting_provider', 'En attente activation certificats BCEAO PI-SPI', 'Passerelle PI-SPI BCEAO', $7, $8, $9, 'PI-SPI', 0, '', $10)`,
            [
              `tx_${crypto.randomBytes(6).toString('hex')}`,
              outTxRef,
              `pispi_pay_${reqId}_${Date.now()}`,
              uid,
              amt,
              amt + 150,
              rq.requester_name,
              rq.requester_alias,
              `Règlement demande PI-SPI (${rq.motif})`,
              now,
            ]
          );
          await tx.query(
            `UPDATE pispi_requests SET status = 'AWAITING_PROVIDER', tx_reference = $1, updated_at = $2 WHERE id = $3`,
            [outTxRef, now, reqId]
          );
          return;
        }

        // Sandbox execution (or live Production when accredited BCEAO keys configured)
        const fee = 150;
        const total = amt + fee;
        const wRes = await tx.query<{ sandbox_balance: number; available_balance: number }>(
          `SELECT sandbox_balance, available_balance FROM wallets WHERE user_id = $1 LIMIT 1`,
          [uid]
        );
        if (wRes.rows.length === 0) throw new Error('Portefeuille introuvable.');
        if (rq.environment === 'sandbox') {
          if (Number(wRes.rows[0].sandbox_balance) < total) {
            throw new Error('Solde Bac à Sable insuffisant pour régler cette demande PI-SPI.');
          }
          await tx.query(
            `UPDATE wallets SET sandbox_balance = sandbox_balance - $1, updated_at = $2 WHERE user_id = $3`,
            [total, now, uid]
          );
          if (rq.requester_user_id !== uid) {
            await tx.query(
              `UPDATE wallets SET sandbox_balance = LEAST(2000000, sandbox_balance + $1), updated_at = $2 WHERE user_id = $3`,
              [amt, now, rq.requester_user_id]
            ).catch(async () => {
              // SQLite lacks LEAST()
              const rW = await tx.query<{ sandbox_balance: number }>(
                `SELECT sandbox_balance FROM wallets WHERE user_id = $1 LIMIT 1`,
                [rq.requester_user_id]
              );
              if (rW.rows.length > 0) {
                const nextBal = Math.min(2000000, Number(rW.rows[0].sandbox_balance) + amt);
                await tx.query(`UPDATE wallets SET sandbox_balance = $1, updated_at = $2 WHERE user_id = $3`, [
                  nextBal,
                  now,
                  rq.requester_user_id,
                ]);
              }
            });
          }
        } else {
          if (Number(wRes.rows[0].available_balance) < total) {
            throw new Error('Solde disponible insuffisant.');
          }
          await tx.query(
            `UPDATE wallets SET available_balance = available_balance - $1, updated_at = $2 WHERE user_id = $3`,
            [total, now, uid]
          );
        }

        outStatus = 'PAID';
        outTxRef = createPispiInstructionRef('PACS008');
        const txStatus = rq.environment === 'sandbox' ? 'sandbox_settled' : 'completed';
        const providerStatus =
          rq.environment === 'sandbox'
            ? 'Exécuté en mode Bac à Sable PI-SPI (Fonds de test uniquement)'
            : 'Confirmé par passerelle BCEAO PI-SPI';

        await tx.query(
          `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, created_at)
           VALUES ($1, $2, $3, $4, 'pispi', 'pispi', $5, 'debit', $6, $7, $8, 'XOF', $9, $10, 'PI-SPI Sandbox BCEAO', $11, $12, $13, 'PI-SPI', 0, '', $14)`,
          [
            `tx_${crypto.randomBytes(6).toString('hex')}`,
            outTxRef,
            `pispi_pay_${reqId}`,
            uid,
            rq.environment,
            amt,
            fee,
            total,
            txStatus,
            providerStatus,
            rq.requester_name,
            rq.requester_alias,
            `Paiement demande PI-SPI · ${rq.motif}`,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, $4, 'DEBIT', $5, 'XOF', $6, $3, $7)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            outTxRef,
            uid,
            rq.environment === 'sandbox' ? 'SANDBOX_POOL' : 'USER_MAIN',
            total,
            `PI-SPI Request-to-Pay ${rq.reference}`,
            now,
          ]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'PISPI_CLEARING', 'CREDIT', $4, 'XOF', $5, $3, $6)`,
          [
            `ldg_${crypto.randomBytes(6).toString('hex')}`,
            outTxRef,
            uid,
            total,
            `PI-SPI Request-to-Pay ${rq.reference}`,
            now,
          ]
        );

        await tx.query(
          `UPDATE pispi_requests SET status = 'PAID', tx_reference = $1, updated_at = $2 WHERE id = $3`,
          [outTxRef, now, reqId]
        );

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, 'Paiement PI-SPI reçu', $3, 'transaction', 0, $4)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            rq.requester_user_id,
            `Votre demande PI-SPI de ${amt.toLocaleString('fr-FR')} FCFA (${rq.reference}) a été réglée.`,
            now,
          ]
        );
      });

      res.json({ ok: true, status: outStatus, txReference: outTxRef });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur traitement demande PI-SPI.' });
    }
  });

  // 10. Beneficiaries CRUD + Favorite toggle
  router.post('/beneficiaries', requireUserSession, async (req: AuthRequest, res) => {
    const id = `ben_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    await dbQuery(
      `INSERT INTO beneficiaries (id, user_id, name, phone, iban, bank_name, rahim_tag, channel, is_favorite, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        id,
        req.user!.uid,
        String(req.body?.name || '').slice(0, 80),
        String(req.body?.phone || '').slice(0, 24),
        String(req.body?.iban || '').slice(0, 40),
        String(req.body?.bankName || '').slice(0, 60),
        String(req.body?.rahimTag || '').slice(0, 40),
        String(req.body?.channel || 'rahim'),
        req.body?.isFavorite ? 1 : 0,
        now,
      ]
    );
    res.json({ id });
  });

  router.patch('/beneficiaries/:id/favorite', requireUserSession, async (req: AuthRequest, res) => {
    const isFav = Boolean(req.body?.isFavorite);
    await dbQuery(
      `UPDATE beneficiaries SET is_favorite = $1 WHERE id = $2 AND user_id = $3`,
      [isFav ? 1 : 0, req.params.id, req.user!.uid]
    );
    res.json({ ok: true, isFavorite: isFav });
  });

  router.delete('/beneficiaries/:id', requireUserSession, async (req: AuthRequest, res) => {
    await dbQuery(`DELETE FROM beneficiaries WHERE id = $1 AND user_id = $2`, [req.params.id, req.user!.uid]);
    res.json({ ok: true });
  });

  // 11. Savings Goals
  router.post('/savings', requireUserSession, async (req: AuthRequest, res) => {
    const id = `sav_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const freq = String(req.body?.scheduleFrequency || 'none');
    await dbQuery(
      `INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, environment, schedule_frequency, schedule_amount, next_run_date, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8, 'active', $9, $9)`,
      [
        id,
        req.user!.uid,
        String(req.body?.title || '').slice(0, 80),
        Math.max(1000, Math.round(Number(req.body?.targetAmount || 1000))),
        req.body?.environment === 'production' ? 'production' : 'sandbox',
        freq,
        Math.max(0, Math.round(Number(req.body?.scheduleAmount || 0))),
        freq === 'none' ? '' : new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        now,
      ]
    );
    res.json({ id });
  });

  router.patch('/savings/:id', requireUserSession, async (req: AuthRequest, res) => {
    const nextAmount = Math.max(0, Math.round(Number(req.body?.nextAmount || 0)));
    const targetAmount = Math.max(1, Math.round(Number(req.body?.targetAmount || 1)));
    const status = nextAmount >= targetAmount ? 'completed' : 'active';
    await dbQuery(
      `UPDATE savings_goals SET current_amount = $1, status = $2, updated_at = $3 WHERE id = $4 AND user_id = $5`,
      [nextAmount, status, new Date().toISOString(), req.params.id, req.user!.uid]
    );
    res.json({ ok: true });
  });

  // 12. Payment Methods (Banks)
  router.post('/payment-methods', requireUserSession, async (req: AuthRequest, res) => {
    const id = `pm_${crypto.randomBytes(6).toString('hex')}`;
    await dbQuery(
      `INSERT INTO payment_methods (id, user_id, type, institution_name, institution_code, account_masked, iban, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        id,
        req.user!.uid,
        String(req.body?.type || 'uemoa_bank'),
        String(req.body?.institutionName || '').slice(0, 80),
        String(req.body?.institutionCode || '').slice(0, 24),
        String(req.body?.accountMasked || '').slice(0, 40),
        String(req.body?.iban || '').slice(0, 40),
        String(req.body?.status || 'pending_partner'),
        new Date().toISOString(),
      ]
    );
    res.json({ id });
  });

  router.delete('/payment-methods/:id', requireUserSession, async (req: AuthRequest, res) => {
    await dbQuery(`DELETE FROM payment_methods WHERE id = $1 AND user_id = $2`, [req.params.id, req.user!.uid]);
    res.json({ ok: true });
  });

  // 13. Virtual Cards (Request, Controls, Wallet->Card Topup, Sandbox Test Payment)
  router.post('/cards', requireUserSession, async (req: AuthRequest, res) => {
    const id = `crd_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const kycVerified = Boolean(req.body?.kycVerified);
    await dbQuery(
      `INSERT INTO virtual_cards (id, user_id, card_type, partner_bank, status, masked_pan, issuer_card_token, expiry_label, card_balance, sandbox_card_balance, daily_limit, monthly_limit, is_frozen, kyc_verified, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, '•••• •••• •••• ----', '', 'En attente', 0, 0, $6, $7, 0, $8, $9, $9)`,
      [
        id,
        req.user!.uid,
        String(req.body?.cardType || 'virtual_uemoa_visa'),
        String(req.body?.partnerBank || '').slice(0, 80),
        kycVerified ? 'awaiting_issuer' : 'kyc_required',
        Math.round(Number(req.body?.dailyLimit || 250000)),
        Math.round(Number(req.body?.monthlyLimit || 1500000)),
        kycVerified ? 1 : 0,
        now,
      ]
    );
    res.json({ id });
  });

  router.patch('/cards/:id', requireUserSession, async (req: AuthRequest, res) => {
    const now = new Date().toISOString();
    if (typeof req.body?.isFrozen === 'boolean') {
      await dbQuery(
        `UPDATE virtual_cards SET is_frozen = $1, updated_at = $2 WHERE id = $3 AND user_id = $4`,
        [req.body.isFrozen ? 1 : 0, now, req.params.id, req.user!.uid]
      );
    }
    if (req.body?.dailyLimit !== undefined && req.body?.monthlyLimit !== undefined) {
      const dailyLimit = Math.min(2000000, Math.max(25000, Math.round(Number(req.body.dailyLimit))));
      const monthlyLimit = Math.min(5000000, Math.max(dailyLimit, Math.round(Number(req.body.monthlyLimit))));
      await dbQuery(
        `UPDATE virtual_cards SET daily_limit = $1, monthly_limit = $2, updated_at = $3 WHERE id = $4 AND user_id = $5`,
        [dailyLimit, monthlyLimit, now, req.params.id, req.user!.uid]
      );
    }
    res.json({ ok: true });
  });

  router.post('/cards/:id/topup', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const cardId = req.params.id;
      const amount = Math.round(Number(req.body?.amount || 0));
      const environment = req.body?.environment === 'production' ? 'production' : 'sandbox';
      const pinAssertionToken = String(req.body?.pinAssertionToken || '');

      if (!verifyPinAssertion(pinAssertionToken, uid)) {
        res.status(403).json({ error: 'Vérification du code PIN requise ou expirée.' });
        return;
      }
      if (!Number.isFinite(amount) || amount < 500 || amount > 1000000) {
        res.status(400).json({ error: 'Montant de recharge invalide (500 à 1 000 000 FCFA).' });
        return;
      }

      const now = new Date().toISOString();
      const reference = `CRD-TOP-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      let txStatus: 'sandbox_settled' | 'completed' | 'awaiting_provider' = 'sandbox_settled';
      let providerStatus = 'Recharge carte exécutée en mode Bac à Sable (Fonds de test)';

      await withDbTransaction(async (tx) => {
        const cRes = await tx.query<{
          id: string;
          status: string;
          is_frozen: number;
          masked_pan: string;
          partner_bank: string;
          sandbox_card_balance: number;
          card_balance: number;
          daily_limit: number;
        }>(`SELECT * FROM virtual_cards WHERE id = $1 AND user_id = $2 LIMIT 1`, [cardId, uid]);
        if (cRes.rows.length === 0) throw new Error('Carte introuvable.');
        const card = cRes.rows[0];
        if (card.status !== 'active_partner') {
          throw new Error('Cette carte n’est pas encore activée par l’administration ou l’émetteur partenaire.');
        }
        if (Number(card.is_frozen) === 1) {
          throw new Error('Carte gelée : débloquez votre carte avant de la recharger.');
        }
        if (amount > Number(card.daily_limit)) {
          throw new Error(`Le montant dépasse le plafond journalier de la carte (${Number(card.daily_limit).toLocaleString('fr-FR')} FCFA).`);
        }

        const wRes = await tx.query<{ sandbox_balance: number; available_balance: number }>(
          `SELECT sandbox_balance, available_balance FROM wallets WHERE user_id = $1 LIMIT 1`,
          [uid]
        );
        if (wRes.rows.length === 0) throw new Error('Portefeuille introuvable.');

        if (environment === 'sandbox') {
          if (Number(wRes.rows[0].sandbox_balance) < amount) {
            throw new Error('Solde portefeuille Bac à Sable insuffisant.');
          }
          await tx.query(
            `UPDATE wallets SET sandbox_balance = sandbox_balance - $1, updated_at = $2 WHERE user_id = $3`,
            [amount, now, uid]
          );
          await tx.query(
            `UPDATE virtual_cards SET sandbox_card_balance = sandbox_card_balance + $1, updated_at = $2 WHERE id = $3`,
            [amount, now, cardId]
          );
        } else {
          if (Number(wRes.rows[0].available_balance) < amount) {
            throw new Error('Solde portefeuille disponible insuffisant.');
          }
          txStatus = 'completed';
          providerStatus = 'Recharge carte confirmée';
          await tx.query(
            `UPDATE wallets SET available_balance = available_balance - $1, updated_at = $2 WHERE user_id = $3`,
            [amount, now, uid]
          );
          await tx.query(
            `UPDATE virtual_cards SET card_balance = card_balance + $1, updated_at = $2 WHERE id = $3`,
            [amount, now, cardId]
          );
        }

        const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
        await tx.query(
          `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, created_at)
           VALUES ($1, $2, $3, $4, 'card_topup', 'card', $5, 'debit', $6, 0, $6, 'XOF', $7, $8, $9, $10, $11, $12, 'Carte bancaire', 0, '', $13)`,
          [
            txId,
            reference,
            `card_topup_${cardId}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            uid,
            environment,
            amount,
            txStatus,
            providerStatus,
            card.partner_bank || 'Émetteur Carte UEMOA',
            `Carte ${card.masked_pan}`,
            cardId,
            `Recharge carte depuis portefeuille RAHIM (${card.masked_pan})`,
            now,
          ]
        );

        if (txStatus === 'sandbox_settled' || txStatus === 'completed') {
          await tx.query(
            `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
             VALUES ($1, $2, $3, $4, 'DEBIT', $5, 'XOF', $6, $3, $7)`,
            [
              `ldg_${crypto.randomBytes(6).toString('hex')}`,
              reference,
              uid,
              environment === 'sandbox' ? 'SANDBOX_POOL' : 'USER_MAIN',
              amount,
              `Recharge carte ${card.masked_pan}`,
              now,
            ]
          );
          await tx.query(
            `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
             VALUES ($1, $2, $3, 'USER_CARD', 'CREDIT', $4, 'XOF', $5, $3, $6)`,
            [`ldg_${crypto.randomBytes(6).toString('hex')}`, reference, uid, amount, `Recharge carte ${card.masked_pan}`, now]
          );
        }

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            uid,
            `Recharge carte · ${amount.toLocaleString('fr-FR')} FCFA`,
            `${card.masked_pan} — ${providerStatus}`,
            now,
          ]
        );
      });

      res.json({ ok: true, reference, status: txStatus, providerStatus });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur recharge carte.' });
    }
  });

  router.post('/cards/:id/sandbox-payment', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const cardId = req.params.id;
      const merchant = String(req.body?.merchant || 'E-Commerce UEMOA').trim().slice(0, 80);
      const amount = Math.round(Number(req.body?.amount || 0));
      const pinAssertionToken = String(req.body?.pinAssertionToken || '');

      if (!verifyPinAssertion(pinAssertionToken, uid)) {
        res.status(403).json({ error: 'Vérification du code PIN requise.' });
        return;
      }
      if (!Number.isFinite(amount) || amount < 500 || amount > 500000) {
        res.status(400).json({ error: 'Montant invalide (500 à 500 000 FCFA).' });
        return;
      }

      const now = new Date().toISOString();
      const reference = `CRD-PAY-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      await withDbTransaction(async (tx) => {
        const cRes = await tx.query<{
          id: string;
          status: string;
          is_frozen: number;
          masked_pan: string;
          partner_bank: string;
          sandbox_card_balance: number;
          daily_limit: number;
        }>(`SELECT * FROM virtual_cards WHERE id = $1 AND user_id = $2 LIMIT 1`, [cardId, uid]);
        if (cRes.rows.length === 0) throw new Error('Carte introuvable.');
        const card = cRes.rows[0];
        if (card.status !== 'active_partner') throw new Error('Carte non active.');
        if (Number(card.is_frozen) === 1) throw new Error('Carte bloquée : débloquez-la avant tout paiement.');
        if (Number(card.sandbox_card_balance) < amount) {
          throw new Error('Solde carte Bac à Sable insuffisant. Rechargez votre carte depuis votre portefeuille.');
        }
        if (amount > Number(card.daily_limit)) {
          throw new Error('Plafond journalier de la carte dépassé.');
        }

        await tx.query(
          `UPDATE virtual_cards SET sandbox_card_balance = sandbox_card_balance - $1, updated_at = $2 WHERE id = $3`,
          [amount, now, cardId]
        );

        await tx.query(
          `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, created_at)
           VALUES ($1, $2, $3, $4, 'card_payment', 'card', 'sandbox', 'debit', $5, 0, $5, 'XOF', 'sandbox_settled', 'Paiement carte Bac à Sable validé', $6, $7, $8, $9, 'Carte bancaire', 0, '', $10)`,
          [
            `tx_${crypto.randomBytes(6).toString('hex')}`,
            reference,
            `card_pay_${cardId}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            uid,
            amount,
            card.partner_bank || 'Réseau Carte Sandbox',
            merchant,
            card.masked_pan,
            `Achat carte ${card.masked_pan} chez ${merchant}`,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'USER_CARD', 'DEBIT', $4, 'XOF', $5, $3, $6)`,
          [`ldg_${crypto.randomBytes(6).toString('hex')}`, reference, uid, amount, `Paiement carte ${merchant}`, now]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'CARD_MERCHANT_CLEARING', 'CREDIT', $4, 'XOF', $5, $3, $6)`,
          [`ldg_${crypto.randomBytes(6).toString('hex')}`, reference, uid, amount, `Paiement carte ${merchant}`, now]
        );

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            uid,
            `Paiement carte · ${amount.toLocaleString('fr-FR')} FCFA`,
            `${merchant} (${card.masked_pan}) — Bac à Sable`,
            now,
          ]
        );
      });

      res.json({ ok: true, reference });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur paiement carte.' });
    }
  });

  // 14. Notifications, Referrals, Budget, Wallet Limits, Sessions & Devices
  router.post('/notifications/:id/read', requireUserSession, async (req: AuthRequest, res) => {
    await dbQuery(`UPDATE notifications SET is_read = 1 WHERE id = $1 AND user_id = $2`, [req.params.id, req.user!.uid]);
    res.json({ ok: true });
  });

  router.post('/notifications/read-all', requireUserSession, async (req: AuthRequest, res) => {
    await dbQuery(`UPDATE notifications SET is_read = 1 WHERE user_id = $1`, [req.user!.uid]);
    res.json({ ok: true });
  });

  router.patch('/wallet/limits', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const uRes = await dbQuery<{ kyc_level: number }>(`SELECT kyc_level FROM users WHERE id = $1 LIMIT 1`, [uid]);
      const kycLevel = Number(uRes.rows[0]?.kyc_level ?? 1);
      const maxDaily = kycLevel >= 2 ? 500000 : 200000;
      const maxMonthly = kycLevel >= 2 ? 2000000 : 1000000;

      const dailyLimit = Math.round(Number(req.body?.dailyLimit || 0));
      const monthlyLimit = Math.round(Number(req.body?.monthlyLimit || 0));

      if (dailyLimit < 10000 || dailyLimit > maxDaily) {
        res.status(400).json({
          error: `Plafond journalier autorisé pour KYC Niveau ${kycLevel} : 10 000 à ${maxDaily.toLocaleString('fr-FR')} FCFA.`,
        });
        return;
      }
      if (monthlyLimit < dailyLimit || monthlyLimit > maxMonthly) {
        res.status(400).json({
          error: `Plafond mensuel autorisé pour KYC Niveau ${kycLevel} : ${dailyLimit.toLocaleString('fr-FR')} à ${maxMonthly.toLocaleString('fr-FR')} FCFA.`,
        });
        return;
      }

      const now = new Date().toISOString();
      await dbQuery(`UPDATE wallets SET daily_limit = $1, monthly_limit = $2, updated_at = $3 WHERE user_id = $4`, [
        dailyLimit,
        monthlyLimit,
        now,
        uid,
      ]);
      await dbQuery(
        `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
         VALUES ($1, $2, 'Plafonds mis à jour', $3, 'security', 0, $4)`,
        [
          `ntf_${crypto.randomBytes(6).toString('hex')}`,
          uid,
          `Nouveaux plafonds : ${dailyLimit.toLocaleString('fr-FR')} FCFA/jour · ${monthlyLimit.toLocaleString('fr-FR')} FCFA/mois.`,
          now,
        ]
      );
      res.json({ ok: true, dailyLimit, monthlyLimit });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur mise à jour plafonds.' });
    }
  });

  router.post('/referrals', requireUserSession, async (req: AuthRequest, res) => {
    const clean = String(req.body?.code || '').trim().toUpperCase().slice(0, 24);
    const isPromo = Boolean(req.body?.isPromo);
    if (!clean) {
      res.status(400).json({ error: 'Code invalide.' });
      return;
    }
    const existing = await dbQuery<{ c: number }>(`SELECT COUNT(*) AS c FROM referrals WHERE referred_user_id = $1`, [req.user!.uid]);
    if (Number(existing.rows[0]?.c ?? 0) >= 3) {
      res.status(400).json({ error: 'Règle anti-fraude : nombre maximal de codes promotionnels atteint sur ce compte.' });
      return;
    }
    const id = `ref_${crypto.randomBytes(6).toString('hex')}`;
    await dbQuery(
      `INSERT INTO referrals (id, referrer_user_id, referred_user_id, referral_code, promo_code, bonus_amount, status, fraud_check_passed, created_at)
       VALUES ($1, '', $2, $3, $4, 0, 'pending_verification', 0, $5)`,
      [id, req.user!.uid, isPromo ? 'PROMO' : clean, isPromo ? clean : '', new Date().toISOString()]
    );
    res.json({ id });
  });

  router.put('/budget', requireUserSession, async (req: AuthRequest, res) => {
    const monthlyLimit = Math.max(10000, Math.round(Number(req.body?.monthlyLimit || 300000)));
    const alertThresholdPct = Math.min(100, Math.max(10, Math.round(Number(req.body?.alertThresholdPct || 80))));
    const now = new Date().toISOString();
    await dbQuery(
      `INSERT INTO budgets (user_id, monthly_limit, alert_threshold_pct, updated_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id) DO UPDATE SET monthly_limit = EXCLUDED.monthly_limit, alert_threshold_pct = EXCLUDED.alert_threshold_pct, updated_at = EXCLUDED.updated_at`,
      [req.user!.uid, monthlyLimit, alertThresholdPct, now]
    );
    res.json({ ok: true });
  });

  router.delete('/devices/:id', requireUserSession, async (req: AuthRequest, res) => {
    await dbQuery(`DELETE FROM user_devices WHERE id = $1 AND user_id = $2`, [req.params.id, req.user!.uid]);
    res.json({ ok: true });
  });

  router.post('/sessions/:id/revoke', requireUserSession, async (req: AuthRequest, res) => {
    await dbQuery(`UPDATE user_sessions SET revoked = 1 WHERE id = $1 AND user_id = $2`, [
      req.params.id,
      req.user!.uid,
    ]);
    res.json({ ok: true });
  });

  // 15. Support Tickets & Account Deletion Requests
  router.post('/tickets', requireUserSession, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const subject = String(req.body?.subject || '').trim();
    const category = String(req.body?.category || 'other');
    const message = String(req.body?.message || '').trim();
    const priority = String(req.body?.priority || 'normal');
    if (subject.length < 3 || message.length < 5) {
      res.status(400).json({ error: 'Objet et message détaillé requis.' });
      return;
    }

    const id = `tkt_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    await dbQuery(
      `INSERT INTO support_tickets (id, user_id, user_rahim_id, subject, category, message, priority, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'OPEN', $8, $8)`,
      [id, uid, req.user!.rahimId, subject.slice(0, 120), category, message.slice(0, 1000), priority, now]
    );
    res.json({ id, status: 'OPEN' });
  });

  router.post('/deletion-request', requireUserSession, async (_req: AuthRequest, res) => {
    res.status(403).json({
      error: 'Sécurité RAHIM MONEY : votre compte utilisateur est protégé à vie contre toute suppression.',
    });
  });

  // Biometric & Photo Unlock enrollment
  router.post('/security/biometric', requireUserSession, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const enabled = Boolean(req.body?.enabled);
    const credentialId = String(req.body?.credentialId || '').trim().slice(0, 256);
    const now = new Date().toISOString();

    if (enabled && !credentialId) {
      res.status(400).json({ error: 'Identifiant biométrique manquant.' });
      return;
    }

    await dbQuery(
      `UPDATE user_auth SET biometric_enabled = $1, biometric_credential_id = $2, updated_at = $3 WHERE user_id = $4`,
      [enabled ? 1 : 0, enabled ? credentialId : '', now, uid]
    );
    res.json({ ok: true, biometricEnabled: enabled });
  });

  router.post('/security/photo-lock', requireUserSession, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const enabled = Boolean(req.body?.enabled);
    const photoData = typeof req.body?.photoData === 'string' ? req.body.photoData.trim() : '';
    const now = new Date().toISOString();

    if (enabled && !validateSafeImageDataUrl(photoData, 2600000)) {
      res.status(400).json({ error: 'Photo de sécurité invalide (PNG/JPEG/WebP, 2 Mo max).' });
      return;
    }

    await dbQuery(
      `UPDATE user_auth SET photo_lock_enabled = $1, photo_lock_data = $2, updated_at = $3 WHERE user_id = $4`,
      [enabled ? 1 : 0, enabled ? photoData : '', now, uid]
    );
    res.json({ ok: true, photoLockEnabled: enabled });
  });

  // 18. Insurance Catalog & Subscription Application (Manual Admin Validation)
  router.get('/insurance/catalog', requireUserSession, async (_req, res) => {
    const rows = await dbQuery(`SELECT * FROM insurance_options WHERE is_active = 1 ORDER BY family ASC, created_at ASC`);
    res.json({ options: rows.rows });
  });

  router.post('/insurance/apply', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const optionId = String(req.body?.optionId || '').trim();
      const beneficiaryDetails = String(req.body?.beneficiaryDetails || '').trim().slice(0, 300);
      const assetDetails = String(req.body?.assetDetails || '').trim().slice(0, 300);
      const phone = String(req.body?.phone || '').trim().slice(0, 40);

      const optRes = await dbQuery<{
        id: string;
        family: string;
        sub_option: string;
        title: string;
        monthly_premium: number;
      }>(`SELECT id, family, sub_option, title, monthly_premium FROM insurance_options WHERE id = $1 AND is_active = 1 LIMIT 1`, [optionId]);

      if (optRes.rows.length === 0) {
        res.status(404).json({ error: 'Option d’assurance introuvable ou inactive.' });
        return;
      }
      if (beneficiaryDetails.length < 3 || phone.length < 8) {
        res.status(400).json({ error: 'Veuillez renseigner le bénéficiaire et votre numéro de téléphone.' });
        return;
      }

      const opt = optRes.rows[0];
      const id = `insr_${crypto.randomBytes(6).toString('hex')}`;
      const reference = `ASS-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();

      await withDbTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO insurance_requests (id, reference, user_id, option_id, family, sub_option, title, monthly_premium, beneficiary_details, asset_details, phone, status, admin_notes, reviewed_by_admin_id, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'EN_ATTENTE', '', '', $12, $12)`,
          [id, reference, uid, opt.id, opt.family, opt.sub_option, opt.title, Number(opt.monthly_premium), beneficiaryDetails, assetDetails, phone, now]
        );
        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'system', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            uid,
            `Demande d’assurance enregistrée · ${opt.title}`,
            `Référence ${reference} — Soumise pour évaluation et validation manuelle par l’administrateur.`,
            now,
          ]
        );
      });

      res.json({ id, reference, status: 'EN_ATTENTE' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur souscription assurance.' });
    }
  });

  // 19. Credit (5 000 FCFA à 815 000 FCFA) with Invoice + ID photos & Admin Evaluation
  router.get('/credits/catalog', requireUserSession, async (_req, res) => {
    const rows = await dbQuery(`SELECT * FROM credit_options WHERE is_active = 1 ORDER BY min_amount ASC`);
    res.json({ options: rows.rows });
  });

  router.post('/credits/apply', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const optionId = String(req.body?.optionId || '').trim();
      const amount = Math.round(Number(req.body?.amount || 0));
      const durationMonths = Math.max(1, Math.min(36, Math.round(Number(req.body?.durationMonths || 6))));
      const invoiceNumber = String(req.body?.invoiceNumber || '').trim().slice(0, 80);
      const invoicePhotoData = typeof req.body?.invoicePhotoData === 'string' ? req.body.invoicePhotoData.trim() : '';
      const idNumber = String(req.body?.idNumber || '').trim().slice(0, 80);
      const idPhotoData = typeof req.body?.idPhotoData === 'string' ? req.body.idPhotoData.trim() : '';
      const whatsappPhone = String(req.body?.whatsappPhone || '').trim().slice(0, 32);
      const personalPhone = String(req.body?.personalPhone || '').trim().slice(0, 32);
      const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
      const purpose = String(req.body?.purpose || '').trim().slice(0, 240);

      if (!Number.isFinite(amount) || amount < 5000 || amount > 815000) {
        res.status(400).json({ error: 'Le montant du crédit doit être compris entre 5 000 FCFA et 815 000 FCFA.' });
        return;
      }
      if (invoiceNumber.length < 3 || idNumber.length < 4) {
        res.status(400).json({ error: 'Numéro de facture et numéro de pièce d’identité obligatoires.' });
        return;
      }
      if (!validateSafeImageDataUrl(invoicePhotoData, 2900000)) {
        res.status(400).json({ error: 'Photo de la facture obligatoire (PNG, JPEG ou WebP, 2 Mo max).' });
        return;
      }
      if (!validateSafeImageDataUrl(idPhotoData, 2900000)) {
        res.status(400).json({ error: 'Photo de la pièce d’identité obligatoire (PNG, JPEG ou WebP, 2 Mo max).' });
        return;
      }
      if (whatsappPhone.replace(/\D/g, '').length < 8 || personalPhone.replace(/\D/g, '').length < 8) {
        res.status(400).json({ error: 'Numéro WhatsApp et numéro de téléphone personnel valides obligatoires.' });
        return;
      }
      if (!email.includes('@') || email.length < 5) {
        res.status(400).json({ error: 'Adresse e-mail valide obligatoire.' });
        return;
      }

      const id = `crd_${crypto.randomBytes(6).toString('hex')}`;
      const reference = `CRD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();

      await withDbTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO credit_requests (id, reference, user_id, option_id, amount, duration_months, invoice_number, invoice_photo_data, id_number, id_photo_data, whatsapp_phone, personal_phone, email, purpose, status, admin_notes, reviewed_by_admin_id, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'EN_ATTENTE', '', '', $15, $15)`,
          [id, reference, uid, optionId, amount, durationMonths, invoiceNumber, invoicePhotoData, idNumber, idPhotoData, whatsappPhone, personalPhone, email, purpose, now]
        );
        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'system', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            uid,
            `Demande de crédit enregistrée · ${amount.toLocaleString('fr-FR')} FCFA`,
            `Dossier ${reference} (Facture ${invoiceNumber}) en attente d’évaluation manuelle par l’administrateur.`,
            now,
          ]
        );
      });

      res.json({ id, reference, status: 'EN_ATTENTE' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur soumission demande de crédit.' });
    }
  });

  // 20. Vente / Marketplace User Listings (Subject to Admin image & description verification)
  router.get('/sales/catalog', requireUserSession, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const [cats, pub, mine] = await Promise.all([
      dbQuery(`SELECT * FROM marketplace_categories WHERE is_active = 1 ORDER BY name ASC`),
      dbQuery(`SELECT * FROM marketplace_products WHERE status = 'VALIDE' ORDER BY created_at DESC LIMIT 80`),
      dbQuery(`SELECT * FROM marketplace_products WHERE seller_user_id = $1 ORDER BY created_at DESC LIMIT 40`, [uid]),
    ]);
    res.json({ categories: cats.rows, products: pub.rows, myProducts: mine.rows });
  });

  router.post('/sales/products', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const categoryId = String(req.body?.categoryId || '').trim();
      const title = String(req.body?.title || '').trim().slice(0, 120);
      const price = Math.round(Number(req.body?.price || 0));
      const description = String(req.body?.description || '').trim().slice(0, 1200);
      const sellerPhone = String(req.body?.sellerPhone || '').trim().slice(0, 32);
      const sellerWhatsapp = String(req.body?.sellerWhatsapp || '').trim().slice(0, 32);
      const rawImages = Array.isArray(req.body?.images) ? req.body.images : [];

      const catRes = await dbQuery<{ id: string; name: string }>(
        `SELECT id, name FROM marketplace_categories WHERE id = $1 AND is_active = 1 LIMIT 1`,
        [categoryId]
      );
      if (catRes.rows.length === 0) {
        res.status(400).json({ error: 'Catégorie de produit invalide.' });
        return;
      }
      if (title.length < 3 || description.length < 8 || !Number.isFinite(price) || price < 100) {
        res.status(400).json({ error: 'Titre, description (8 car. min) et prix valide (≥ 100 FCFA) requis.' });
        return;
      }
      if (sellerPhone.replace(/\D/g, '').length < 8 || sellerWhatsapp.replace(/\D/g, '').length < 8) {
        res.status(400).json({ error: 'Contact téléphonique et WhatsApp vendeur obligatoires.' });
        return;
      }

      const validImages: string[] = [];
      for (const img of rawImages.slice(0, 3)) {
        if (typeof img === 'string' && validateSafeImageDataUrl(img.trim(), 2200000)) {
          validImages.push(img.trim());
        }
      }
      if (validImages.length === 0) {
        res.status(400).json({ error: 'Ajoutez au moins 1 image valide du produit (PNG, JPEG ou WebP).' });
        return;
      }

      const uRes = await dbQuery<{ first_name: string; last_name: string }>(
        `SELECT first_name, last_name FROM users WHERE id = $1 LIMIT 1`,
        [uid]
      );
      const sellerName = uRes.rows[0]
        ? `${uRes.rows[0].first_name} ${uRes.rows[0].last_name}`.trim()
        : req.user!.rahimId;

      const id = `prd_${crypto.randomBytes(6).toString('hex')}`;
      const reference = `VNT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();

      await withDbTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO marketplace_products (id, reference, seller_user_id, seller_name, category_id, category_name, title, price, description, images_json, seller_phone, seller_whatsapp, status, admin_notes, reviewed_by_admin_id, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'EN_ATTENTE', '', '', $13, $13)`,
          [id, reference, uid, sellerName, catRes.rows[0].id, catRes.rows[0].name, title, price, description, JSON.stringify(validImages), sellerPhone, sellerWhatsapp, now]
        );
        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'system', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            uid,
            `Produit soumis à vérification · ${title}`,
            `Référence ${reference} — L’administrateur va vérifier l’image et la description avant mise en ligne.`,
            now,
          ]
        );
      });

      res.json({ id, reference, status: 'EN_ATTENTE' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur publication produit.' });
    }
  });

  router.delete('/sales/products/:id', requireUserSession, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const prodId = req.params.id;
    await dbQuery(`DELETE FROM marketplace_products WHERE id = $1 AND seller_user_id = $2`, [prodId, uid]);
    res.json({ ok: true });
  });

  // 16. User Deposit Requests (Orange Money & Wave — NEVER auto-credits wallet)
  router.post('/deposits', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const operator = String(req.body?.operator || '').toUpperCase();
      const amount = Math.round(Number(req.body?.amount || 0));
      const providerTxRef = String(req.body?.providerTxRef || '').trim().slice(0, 64);
      const proofImageData = typeof req.body?.proofImageData === 'string' ? req.body.proofImageData.trim() : '';
      const proofFilename = String(req.body?.proofFilename || '').trim().slice(0, 80);

      if (operator !== 'ORANGE_MONEY' && operator !== 'WAVE') {
        res.status(400).json({ error: 'Opérateur de recharge non pris en charge (ORANGE_MONEY ou WAVE).' });
        return;
      }
      if (!Number.isFinite(amount) || amount < 500 || amount > 5000000) {
        res.status(400).json({ error: 'Montant invalide (500 à 5 000 000 FCFA).' });
        return;
      }
      if (!/^[A-Za-z0-9._-]{4,64}$/.test(providerTxRef)) {
        res.status(400).json({ error: 'Référence de transaction opérateur invalide (4 à 64 caractères alphanumériques).' });
        return;
      }

      if (proofImageData) {
        const isSafeImage = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(proofImageData);
        if (!isSafeImage) {
          res.status(400).json({ error: 'Format de justificatif refusé (PNG, JPEG ou WebP uniquement).' });
          return;
        }
        if (proofImageData.length > 2900000) {
          res.status(400).json({ error: 'Capture trop volumineuse (2 Mo maximum).' });
          return;
        }
      }

      const uCheck = await dbQuery<{ account_status: string }>(`SELECT account_status FROM users WHERE id = $1 LIMIT 1`, [uid]);
      if (uCheck.rows[0]?.account_status && uCheck.rows[0].account_status !== 'ACTIVE') {
        res.status(403).json({ error: 'Compte suspendu ou restreint : recharge impossible.' });
        return;
      }

      const cfgRes = await dbQuery<{ orange_money_receiver: string; wave_payment_url: string }>(
        `SELECT orange_money_receiver, wave_payment_url FROM system_configs WHERE id = 'active' LIMIT 1`
      );
      const targetAccount =
        operator === 'ORANGE_MONEY'
          ? String(cfgRes.rows[0]?.orange_money_receiver || DEFAULT_ORANGE_MONEY_RECEIVER)
          : String(cfgRes.rows[0]?.wave_payment_url || DEFAULT_WAVE_PAYMENT_URL);

      const normalizedRef = providerTxRef.toUpperCase();
      const dupRes = await dbQuery<{ id: string; status: string }>(
        `SELECT id, status FROM deposit_requests WHERE operator = $1 AND UPPER(provider_tx_ref) = $2 AND status <> 'REFUSE' LIMIT 1`,
        [operator, normalizedRef]
      );
      if (dupRes.rows.length > 0) {
        res.status(409).json({
          error: `Cette référence opérateur (${normalizedRef}) a déjà été soumise et ne peut pas être réutilisée.`,
        });
        return;
      }

      const id = `dep_${crypto.randomBytes(6).toString('hex')}`;
      const reference = `DEP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();

      await withDbTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO deposit_requests (id, reference, user_id, operator, amount, currency, target_account, provider_tx_ref, proof_image_data, proof_filename, status, verification_notes, reviewed_by_admin_id, credited_tx_id, credited_at, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'XOF', $6, $7, $8, $9, 'EN_ATTENTE', '', '', '', '', $10, $10)`,
          [id, reference, uid, operator, amount, targetAccount, normalizedRef, proofImageData, proofFilename, now]
        );

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            uid,
            `Recharge ${operator === 'ORANGE_MONEY' ? 'Orange Money' : 'Wave'} enregistrée · ${amount.toLocaleString('fr-FR')} FCFA`,
            `Référence ${reference} (TX opérateur ${normalizedRef}) — Statut : EN ATTENTE de vérification administrative.`,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO audit_logs (id, actor_type, actor_id, actor_label, action, target_type, target_id, details, severity, created_at)
           VALUES ($1, 'USER', $2, $3, 'DEPOSIT_REQUEST_SUBMITTED', 'deposit_requests', $4, $5, 'INFO', $6)`,
          [
            `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
            uid,
            req.user!.rahimId,
            id,
            `Demande recharge ${operator} de ${amount} FCFA (Ref opérateur ${normalizedRef}). Solde non crédité avant validation.`,
            now,
          ]
        );
      });

      res.json({ id, reference, status: 'EN_ATTENTE' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur soumission demande de recharge.' });
    }
  });

  // 17. User Withdrawal Requests (Real balance ONLY — atomic balance reservation)
  router.post('/withdrawals', requireUserSession, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const pinAssertionToken = String(req.body?.pinAssertionToken || '');
      const idempotencyKey = String(req.body?.idempotencyKey || '').trim().slice(0, 64);
      const operator = String(req.body?.operator || '').toUpperCase();
      const rawPhone = String(req.body?.destinationPhone || '').trim();
      const amount = Math.round(Number(req.body?.amount || 0));

      if (!verifyPinAssertion(pinAssertionToken, uid)) {
        res.status(403).json({ error: 'Vérification du code PIN requise avant toute demande de retrait.' });
        return;
      }
      if (!idempotencyKey || idempotencyKey.length < 8) {
        res.status(400).json({ error: 'Clé d’idempotence manquante.' });
        return;
      }
      if (!['ORANGE_MONEY', 'WAVE', 'MTN_MOMO', 'MOOV_MONEY'].includes(operator)) {
        res.status(400).json({ error: 'Opérateur de retrait invalide.' });
        return;
      }
      const phoneCheck = validateIvorianPhone(rawPhone);
      if (!phoneCheck.valid) {
        res.status(400).json({ error: 'Numéro de réception ivoirien invalide (+225 01/05/07 XX XX XX XX).' });
        return;
      }
      if (!Number.isFinite(amount) || amount < 1000 || amount > 2000000) {
        res.status(400).json({ error: 'Montant de retrait invalide (1 000 à 2 000 000 FCFA).' });
        return;
      }

      const uCheck = await dbQuery<{ account_status: string }>(`SELECT account_status FROM users WHERE id = $1 LIMIT 1`, [uid]);
      if (uCheck.rows[0]?.account_status && uCheck.rows[0].account_status !== 'ACTIVE') {
        res.status(403).json({ error: 'Compte suspendu ou restreint : retrait impossible.' });
        return;
      }

      // Deduplicate by idempotencyKey
      const dupIdem = await dbQuery<{ id: string; reference: string; status: string }>(
        `SELECT id, reference, status FROM withdrawal_requests WHERE idempotency_key = $1 LIMIT 1`,
        [idempotencyKey]
      );
      if (dupIdem.rows.length > 0) {
        res.json({ ...dupIdem.rows[0], deduplicated: true });
        return;
      }

      // Guard against rapid duplicate pending requests for the same destination & amount
      const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const repeatRes = await dbQuery<{ id: string }>(
        `SELECT id FROM withdrawal_requests
         WHERE user_id = $1 AND operator = $2 AND destination_phone = $3 AND amount = $4
           AND status IN ('EN_ATTENTE', 'EN_VERIFICATION') AND created_at >= $5 LIMIT 1`,
        [uid, operator, phoneCheck.normalized, amount, tenMinAgo]
      );
      if (repeatRes.rows.length > 0) {
        res.status(409).json({
          error: 'Une demande de retrait identique est déjà en cours de traitement pour ce numéro.',
        });
        return;
      }

      const id = `wdr_${crypto.randomBytes(6).toString('hex')}`;
      const reference = `RET-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();

      await withDbTransaction(async (tx) => {
        const wRes = await tx.query<{ available_balance: number; status: string }>(
          `SELECT available_balance, status FROM wallets WHERE user_id = $1 LIMIT 1`,
          [uid]
        );
        if (wRes.rows.length === 0) throw new Error('Portefeuille introuvable.');
        if (wRes.rows[0].status === 'FROZEN') throw new Error('Portefeuille gelé par la conformité.');
        const available = Number(wRes.rows[0].available_balance || 0);
        if (available < amount) {
          throw new Error(
            'Solde disponible réel insuffisant (les fonds du mode Bac à Sable ne sont jamais retirables).'
          );
        }

        const upd = await tx.query(
          `UPDATE wallets SET available_balance = available_balance - $1, updated_at = $2 WHERE user_id = $3 AND available_balance >= $1`,
          [amount, now, uid]
        );
        if (upd.rowCount === 0) {
          throw new Error('Conflit de solde : veuillez réessayer.');
        }

        await tx.query(
          `INSERT INTO withdrawal_requests (id, reference, idempotency_key, user_id, operator, destination_phone, amount, fee, net_amount, status, payout_reference, review_notes, reviewed_by_admin_id, paid_at, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $7, 'EN_ATTENTE', '', '', '', '', $8, $8)`,
          [id, reference, idempotencyKey, uid, operator, phoneCheck.normalized, amount, now]
        );

        await tx.query(
          `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, created_at)
           VALUES ($1, $2, $3, $4, 'withdrawal', $5, 'production', 'debit', $6, 0, $6, 'XOF', 'awaiting_provider', 'Fonds réservés — en attente de versement administrateur', $7, $8, $9, $10, 'Retrait', 0, '', $11)`,
          [
            `tx_${crypto.randomBytes(6).toString('hex')}`,
            reference,
            `tx_${idempotencyKey}`,
            uid,
            operator.toLowerCase(),
            amount,
            operator.replace('_', ' '),
            `Retrait ${operator.replace('_', ' ')}`,
            phoneCheck.normalized,
            `Retrait vers ${phoneCheck.normalized} (Fonds réservés)`,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'USER_MAIN', 'DEBIT', $4, 'XOF', $5, $3, $6)`,
          [`ldg_${crypto.randomBytes(6).toString('hex')}`, reference, uid, amount, `Réservation retrait ${operator} (${phoneCheck.normalized})`, now]
        );
        await tx.query(
          `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
           VALUES ($1, $2, $3, 'USER_WITHDRAWAL_RESERVE', 'CREDIT', $4, 'XOF', $5, $3, $6)`,
          [`ldg_${crypto.randomBytes(6).toString('hex')}`, reference, uid, amount, `Réservation retrait ${operator} (${phoneCheck.normalized})`, now]
        );

        await tx.query(
          `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
          [
            `ntf_${crypto.randomBytes(6).toString('hex')}`,
            uid,
            `Demande de retrait enregistrée · ${amount.toLocaleString('fr-FR')} FCFA`,
            `Référence ${reference} vers ${phoneCheck.normalized} — Fonds réservés, statut EN ATTENTE.`,
            now,
          ]
        );

        await tx.query(
          `INSERT INTO audit_logs (id, actor_type, actor_id, actor_label, action, target_type, target_id, details, severity, created_at)
           VALUES ($1, 'USER', $2, $3, 'WITHDRAWAL_REQUESTED', 'withdrawal_requests', $4, $5, 'INFO', $6)`,
          [
            `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
            uid,
            req.user!.rahimId,
            id,
            `Retrait ${operator} de ${amount} FCFA vers ${phoneCheck.normalized} (fonds réservés).`,
            now,
          ]
        );
      });

      res.json({ id, reference, status: 'EN_ATTENTE' });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur demande de retrait.' });
    }
  });

  // Marketplace offers & subscription endpoints
  router.get('/marketplace/offers', requireUserSession, async (_req, res) => {
    const rows = await dbQuery(`SELECT * FROM admin_marketplace_offers WHERE status = 'ACTIVE' ORDER BY created_at DESC`);
    res.json({ offers: rows.rows });
  });

  router.post('/marketplace/subscribe', requireUserSession, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const offerId = String(req.body?.offerId || '');
    const environment = req.body?.environment === 'sandbox' ? 'sandbox' : 'production';
    const now = new Date().toISOString();

    const offerRes = await dbQuery<{ id: string; category: string; title: string; operator: string; price: number; description: string }>(
      `SELECT * FROM admin_marketplace_offers WHERE id = $1 AND status = 'ACTIVE' LIMIT 1`,
      [offerId]
    );
    if (offerRes.rows.length === 0) {
      res.status(404).json({ error: 'Offre introuvable ou inactive.' });
      return;
    }
    const offer = offerRes.rows[0];
    const amount = Number(offer.price);

    const walletRes = await dbQuery<{ available_balance: number; sandbox_balance: number }>(
      `SELECT available_balance, sandbox_balance FROM wallets WHERE user_id = $1 LIMIT 1`,
      [uid]
    );
    if (walletRes.rows.length === 0) {
      res.status(404).json({ error: 'Portefeuille introuvable.' });
      return;
    }

    const bal = environment === 'sandbox' ? Number(walletRes.rows[0].sandbox_balance) : Number(walletRes.rows[0].available_balance);
    if (bal < amount) {
      res.status(400).json({ error: `Solde insuffisant (${bal.toLocaleString('fr-FR')} FCFA disponibles pour ${amount.toLocaleString('fr-FR')} FCFA requis).` });
      return;
    }

    const reference = `RM-MKT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;

    await withDbTransaction(async (tx) => {
      if (environment === 'sandbox') {
        await tx.query(`UPDATE wallets SET sandbox_balance = sandbox_balance - $1, updated_at = $2 WHERE user_id = $3`, [amount, now, uid]);
      } else {
        await tx.query(`UPDATE wallets SET available_balance = available_balance - $1, total_debited = total_debited + $1, updated_at = $2 WHERE user_id = $3`, [amount, now, uid]);
      }

      await tx.query(
        `INSERT INTO transactions (id, reference, idempotency_key, user_id, tx_type, channel, environment, direction, amount, fee, total_amount, currency, status, provider_status, provider_name, recipient_name, recipient_identifier, description, category, flagged_suspicious, flag_reason, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'debit', $8, 0, $8, 'XOF', $9, $10, $11, $12, $13, $14, $15, 0, '', $16)`,
        [
          txId,
          reference,
          `mkt_${offerId}_${Date.now()}`,
          uid,
          offer.category,
          offer.operator.toLowerCase() || 'marketplace',
          environment,
          amount,
          environment === 'sandbox' ? 'sandbox_settled' : 'completed',
          'Souscription validée et réglée par le portefeuille',
          `Partenaire ${offer.operator || 'RAHIM MARKETPLACE'}`,
          offer.title,
          offer.operator || 'Offre Officielle',
          `Achat / Souscription : ${offer.title}`,
          'Marketplace & Offres',
          now,
        ]
      );

      await tx.query(
        `INSERT INTO ledger_entries (id, tx_ref, wallet_user_id, account_code, entry_type, amount, currency, description, created_by, created_at)
         VALUES ($1, $2, $3, 'USER_MAIN', 'DEBIT', $4, 'XOF', $5, $3, $6)`,
        [`ldg_${crypto.randomBytes(6).toString('hex')}`, reference, uid, amount, `Souscription offre : ${offer.title}`, now]
      );

      await tx.query(
        `INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
         VALUES ($1, $2, $3, $4, 'transaction', 0, $5)`,
        [
          `ntf_${crypto.randomBytes(6).toString('hex')}`,
          uid,
          `Souscription réussie · ${offer.title}`,
          `Votre paiement de ${amount.toLocaleString('fr-FR')} FCFA pour « ${offer.title} » a été validé. Réf: ${reference}`,
          now,
        ]
      );
    });

    res.json({ ok: true, reference, txId, title: offer.title, amount });
  });

  return router;
}
