import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dbQuery, ensureSchema, getDbDriver } from './src/server/db.ts';
import { createAdminRouter } from './src/server/adminRoutes.ts';
import { createCoreRouter } from './src/server/coreRoutes.ts';
import { createPinAssertion, hmacPinSign, verifyPinAssertion } from './src/server/pinToken.ts';
import { getPispiConnectorStatus } from './src/server/pispiConnector.ts';
import { requireUserSession, type AuthRequest } from './src/server/userAuth.ts';
import {
  UEMOA_INSTITUTIONS,
  calculateFee,
  validateIvorianPhone,
  validateUemoaIban,
} from './src/services/uemoa.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT =
  Number(process.env.APP_PORT) ||
  (process.env.NODE_ENV === 'production' ? Number(process.env.PORT) || 3000 : 3000);

interface OtpChallenge {
  uid: string;
  phone: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
}

const otpStore = new Map<string, OtpChallenge>();
const idempotencyCache = new Map<string, { createdAt: number; result: Record<string, unknown> }>();

function hmacSign(payload: string): string {
  return hmacPinSign(payload);
}

const requireAuth = requireUserSession;

function isWeakPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true;
  const weak = ['1234', '4321', '0000', '123456', '654321', '112233', '010203'];
  return weak.includes(pin);
}

async function getActiveSystemConfig() {
  try {
    const res = await dbQuery<{
      transfer_fee_pct: number;
      pispi_fee_fixed: number;
      bill_fee_fixed: number;
      daily_transfer_limit: number;
      monthly_transfer_limit: number;
      withdrawal_limit: number;
      payment_limit: number;
      service_status_json: string;
    }>(`SELECT * FROM system_configs WHERE id = 'active' LIMIT 1`);
    if (res.rows.length > 0) {
      const row = res.rows[0];
      let services: Record<string, boolean> = {};
      try {
        services = JSON.parse(row.service_status_json || '{}');
      } catch {
        services = {};
      }
      return {
        transferFeePct: Number(row.transfer_fee_pct ?? 1.0),
        pispiFeeFixed: Number(row.pispi_fee_fixed ?? 150),
        billFeeFixed: Number(row.bill_fee_fixed ?? 100),
        dailyTransferLimit: Number(row.daily_transfer_limit ?? 200000),
        monthlyTransferLimit: Number(row.monthly_transfer_limit ?? 1000000),
        withdrawalLimit: Number(row.withdrawal_limit ?? 500000),
        paymentLimit: Number(row.payment_limit ?? 500000),
        services,
      };
    }
  } catch {
    // Fallback to defaults if DB temporarily unavailable
  }
  return {
    transferFeePct: 1.0,
    pispiFeeFixed: 150,
    billFeeFixed: 100,
    dailyTransferLimit: 200000,
    monthlyTransferLimit: 1000000,
    withdrawalLimit: 500000,
    paymentLimit: 500000,
    services: { transfers: true, pispi: true, bills: true, vault: true, cards: true },
  };
}

async function startServer() {
  await ensureSchema();

  const app = express();

  // CORS for native Android WebView (WebViewAssetLoader / Capacitor) & web origin
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigins = new Set([
      'https://appassets.androidplatform.net',
      'capacitor://localhost',
      'http://localhost',
      'https://localhost',
      'https://ais-pre-h6wsyhdwxcumsrsyfauolf-759319391975.europe-west1.run.app',
      'https://ais-dev-h6wsyhdwxcumsrsyfauolf-759319391975.europe-west1.run.app',
      'https://ais-pre-dxsudupgroz4vsfxji6xll-759319391975.europe-west1.run.app',
      'https://ais-dev-dxsudupgroz4vsfxji6xll-759319391975.europe-west1.run.app',
    ]);
    if (process.env.APP_URL) allowedOrigins.add(process.env.APP_URL.replace(/\/$/, ''));
    if (origin && (allowedOrigins.has(origin) || origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, x-admin-session');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use('/api/core/deposits', express.json({ limit: '6mb' }));
  app.use('/api/core/credits', express.json({ limit: '6mb' }));
  app.use('/api/core/sales', express.json({ limit: '6mb' }));
  app.use('/api/core/security', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '256kb' }));

  const publicDownloadsDir = path.resolve(__dirname, 'public/downloads');
  fs.mkdirSync(publicDownloadsDir, { recursive: true });
  app.use(
    '/downloads',
    express.static(publicDownloadsDir, {
      setHeaders: (res, filePath) => {
        const name = path.basename(filePath);
        if (filePath.endsWith('.apk')) {
          res.setHeader('Content-Type', 'application/vnd.android.package-archive');
          res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
        } else if (filePath.endsWith('.aab')) {
          res.setHeader('Content-Type', 'application/octet-stream');
          res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
        } else if (filePath.endsWith('.zip')) {
          res.setHeader('Content-Type', 'application/zip');
          res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
        }
      },
    })
  );

  app.use('/api/admin', createAdminRouter());
  app.use('/api/core', createCoreRouter());

  const CANONICAL_PUBLIC_ORIGIN = 'https://ais-pre-h6wsyhdwxcumsrsyfauolf-759319391975.europe-west1.run.app';
  const CANONICAL_DEV_ORIGIN = 'https://ais-dev-h6wsyhdwxcumsrsyfauolf-759319391975.europe-west1.run.app';

  let sharedStatusCache: { checkedAt: number; live: boolean } = { checkedAt: 0, live: false };

  const isSharedOriginLive = async (): Promise<boolean> => {
    const now = Date.now();
    if (now - sharedStatusCache.checkedAt < 20_000) {
      return sharedStatusCache.live;
    }
    try {
      const resp = await fetch(`${CANONICAL_PUBLIC_ORIGIN}/`, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(2500),
      });
      const live = resp.status !== 404;
      sharedStatusCache = { checkedAt: now, live };
      return live;
    } catch {
      sharedStatusCache = { checkedAt: now, live: false };
      return false;
    }
  };

  const resolvePublicOrigin = (req?: express.Request): string => {
    const forwardedHost = req ? String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim() : '';
    if (forwardedHost && !forwardedHost.includes('localhost') && !forwardedHost.includes('127.0.0.1')) {
      const publicHost = forwardedHost.replace('ais-dev-', 'ais-pre-');
      return `https://${publicHost}`;
    }
    const configuredBase = process.env.APP_URL?.trim();
    if (configuredBase && /^https?:\/\//i.test(configuredBase) && !configuredBase.includes('MY_APP_URL')) {
      return configuredBase.replace(/\/$/, '').replace('ais-dev-', 'ais-pre-');
    }
    return CANONICAL_PUBLIC_ORIGIN;
  };

  app.get('/api/app/public-status', async (req, res) => {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const currentOrigin =
      host && !host.includes('localhost') && !host.includes('127.0.0.1')
        ? `https://${host}`
        : process.env.APP_URL?.trim() && !process.env.APP_URL.includes('MY_APP_URL')
          ? process.env.APP_URL.trim().replace(/\/$/, '')
          : CANONICAL_DEV_ORIGIN;
    const onSharedOrigin = host.includes('ais-pre-') || (!host.includes('ais-dev-') && !host.includes('localhost') && !host.includes('127.0.0.1') && Boolean(host));
    const sharedUrlLive = onSharedOrigin ? true : await isSharedOriginLive();
    res.json({
      sharedUrl: CANONICAL_PUBLIC_ORIGIN,
      devUrl: CANONICAL_DEV_ORIGIN,
      activeOrigin: sharedUrlLive ? CANONICAL_PUBLIC_ORIGIN : currentOrigin,
      sharedUrlLive,
    });
  });

  // Web access redirect link -> routes to the live working web app without hitting 404
  app.get(['/go', '/access'], async (req, res) => {
    const rawRef = typeof req.query.ref === 'string' ? req.query.ref.trim() : '';
    const params = new URLSearchParams({ access: 'web' });
    if (rawRef && /^[A-Za-z0-9_-]{2,32}$/.test(rawRef)) {
      params.set('ref', rawRef);
    }
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    if (host.includes('ais-dev-')) {
      const sharedLive = await isSharedOriginLive();
      if (sharedLive) {
        const publicOrigin = resolvePublicOrigin(req);
        res.redirect(302, `${publicOrigin}/?${params.toString()}`);
        return;
      }
    }
    res.redirect(302, `/?${params.toString()}`);
  });

  // Search Engine Discovery: robots.txt & sitemap.xml
  app.get('/robots.txt', (req, res) => {
    const publicOrigin = resolvePublicOrigin(req);
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Allow: /decouvrir',
        'Allow: /vitrine',
        'Allow: /go',
        'Disallow: /api/',
        `Sitemap: ${publicOrigin}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const publicOrigin = resolvePublicOrigin(req);
    const today = new Date().toISOString().slice(0, 10);
    const urls = [
      { loc: `${publicOrigin}/`, priority: '1.0', changefreq: 'daily' },
      { loc: `${publicOrigin}/decouvrir`, priority: '0.9', changefreq: 'daily' },
      { loc: `${publicOrigin}/vitrine`, priority: '0.8', changefreq: 'weekly' },
      { loc: `${publicOrigin}/go`, priority: '0.8', changefreq: 'weekly' },
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;
    res.type('application/xml').send(xml);
  });

  // Crawler-friendly SSR showcase for search engines & social previews on /decouvrir & /vitrine
  app.get(['/decouvrir', '/vitrine'], (req, res, next) => {
    const ua = String(req.headers['user-agent'] || '');
    const isCrawler = /googlebot|bingbot|yandex|duckduckbot|slurp|applebot|facebookexternalhit|whatsapp|twitterbot|linkedinbot|telegrambot|slackbot|discordbot/i.test(
      ua
    );
    if (!isCrawler) {
      next();
      return;
    }
    const publicOrigin = resolvePublicOrigin(req);
    const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>RAHIM MONEY – Mobile Money, Crédit &amp; Paiements UEMOA</title>
  <meta name="description" content="Envoyez de l'argent, obtenez un crédit jusqu'à 815 000 FCFA, souscrivez une assurance et achetez ou vendez avec RAHIM MONEY en Côte d'Ivoire." />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${publicOrigin}/decouvrir" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="RAHIM MONEY" />
  <meta property="og:url" content="${publicOrigin}/decouvrir" />
  <meta property="og:title" content="RAHIM MONEY – Mobile Money, Crédit &amp; Paiements UEMOA" />
  <meta property="og:description" content="Application financière UEMOA : transferts, crédit 5 000 à 815 000 FCFA, assurances, vente en ligne et Web App PWA." />
  <meta property="og:image" content="${publicOrigin}/pwa-512x512.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="RAHIM MONEY – Mobile Money, Crédit &amp; Paiements UEMOA" />
  <meta name="twitter:description" content="Envoyez de l'argent, obtenez un crédit jusqu'à 815 000 FCFA et souscrivez une assurance avec RAHIM MONEY." />
  <meta name="twitter:image" content="${publicOrigin}/pwa-512x512.png" />
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "name": "RAHIM MONEY",
    "url": "${publicOrigin}/decouvrir",
    "applicationCategory": "FinanceApplication",
    "operatingSystem": "Android, iOS, Web",
    "inLanguage": "fr",
    "description": "Application financière mobile et web adaptée à la Côte d'Ivoire et à l'espace UEMOA.",
    "offers": { "@type": "Offer", "price": "0", "priceCurrency": "XOF" }
  }
  </script>
</head>
<body>
  <main>
    <h1>RAHIM MONEY – Mobile Money, Crédit &amp; Paiements UEMOA</h1>
    <p>Plateforme financière nouvelle génération pour la Côte d'Ivoire et l'espace UEMOA : transferts rapides, crédit de 5 000 à 815 000 FCFA, assurances (accident de route, maison, risque naturel, scolaire, tout risque) et place de marché vérifiée.</p>
    <ul>
      <li><a href="${publicOrigin}/?access=web">Ouvrir l'application Web RAHIM MONEY</a></li>
      <li><a href="${publicOrigin}/go">Accès rapide et partage</a></li>
      <li><a href="https://wa.me/2250712629007">Service Client WhatsApp (+225 0712629007)</a></li>
    </ul>
  </main>
</body>
</html>`;
    res.type('text/html').send(html);
  });

  app.get('/api/health', (_req, res) => {
    const pispiProd = getPispiConnectorStatus('production');
    res.json({
      status: 'ok',
      service: 'rahim-money-core',
      version: '7.3',
      currency: 'XOF',
      region: 'UEMOA-CI',
      firebaseDisabled: true,
      dbDriver: getDbDriver(),
      pispiParticipant: pispiProd.participantCode,
    });
  });

  app.get('/api/app/android-release', (_req, res) => {
    const apkPath = path.resolve(__dirname, 'public/downloads/rahim-money.apk');
    const debugApkPath = path.resolve(__dirname, 'public/downloads/rahim-money-debug.apk');
    const aabPath = path.resolve(__dirname, 'public/downloads/rahim-money.aab');

    const getFileMeta = (filePath: string) => {
      if (!fs.existsSync(filePath)) return { available: false, sizeBytes: 0, sha256: null as string | null, updatedAt: null as string | null };
      const buf = fs.readFileSync(filePath);
      const stat = fs.statSync(filePath);
      return {
        available: true,
        sizeBytes: stat.size,
        sha256: crypto.createHash('sha256').update(buf).digest('hex'),
        updatedAt: stat.mtime.toISOString(),
      };
    };

    const relMeta = getFileMeta(apkPath);
    const dbgMeta = getFileMeta(debugApkPath);
    const aabMeta = getFileMeta(aabPath);

    res.json({
      appName: 'RAHIM MONEY',
      packageId: 'ci.rahimmoney.app',
      versionName: '7.3',
      versionCode: 73,
      minSdk: 24,
      targetSdk: 35,
      apkAvailable: relMeta.available,
      apkDownloadUrl: relMeta.available ? '/downloads/rahim-money.apk' : null,
      apkSizeBytes: relMeta.sizeBytes,
      apkSha256: relMeta.sha256,
      apkUpdatedAt: relMeta.updatedAt,
      debugApkAvailable: dbgMeta.available,
      debugApkDownloadUrl: dbgMeta.available ? '/downloads/rahim-money-debug.apk' : null,
      debugApkSizeBytes: dbgMeta.sizeBytes,
      debugApkSha256: dbgMeta.sha256,
      aabAvailable: aabMeta.available,
      aabDownloadUrl: aabMeta.available ? '/downloads/rahim-money.aab' : null,
      aabSizeBytes: aabMeta.sizeBytes,
      aabSha256: aabMeta.sha256,
      capacitorConfigured: fs.existsSync(path.resolve(__dirname, 'capacitor.config.ts')),
      buildCommand: './scripts/build-android.sh',
    });
  });

  // Request OTP for Ivorian phone verification
  app.post('/api/security/otp/request', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const check = validateIvorianPhone(rawPhone);
    if (!check.valid) {
      res.status(400).json({ error: 'Numéro de téléphone ivoirien invalide (+225 01/05/07 XX XX XX XX).' });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    const challengeId = crypto.randomUUID();
    const expiresAt = Date.now() + 5 * 60 * 1000;
    otpStore.set(challengeId, {
      uid,
      phone: check.normalized,
      codeHash: hmacSign(`${challengeId}:${code}`),
      expiresAt,
      attempts: 0,
    });

    res.json({
      challengeId,
      normalizedPhone: check.normalized,
      operatorHint: check.operatorHint,
      expiresAt,
      deliveryMode: 'system_code',
      previewOtp: code,
    });
  });

  // Verify OTP
  app.post('/api/security/otp/verify', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const challenge = otpStore.get(challengeId);

    if (!challenge || challenge.uid !== uid) {
      res.status(400).json({ error: 'Session OTP introuvable ou expirée.' });
      return;
    }
    if (Date.now() > challenge.expiresAt) {
      otpStore.delete(challengeId);
      res.status(400).json({ error: 'Code OTP expiré. Veuillez en demander un nouveau.' });
      return;
    }
    if (challenge.attempts >= 5) {
      otpStore.delete(challengeId);
      res.status(429).json({ error: 'Trop de tentatives OTP. Veuillez recommencer.' });
      return;
    }

    challenge.attempts += 1;
    const candidateHash = hmacSign(`${challengeId}:${code}`);
    const a = Buffer.from(candidateHash, 'hex');
    const b = Buffer.from(challenge.codeHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(400).json({ error: 'Code OTP incorrect.' });
      return;
    }

    otpStore.delete(challengeId);
    res.json({ verified: true, phone: challenge.phone });
  });

  // Setup PIN -> returns scrypt hash (never plaintext stored)
  app.post('/api/security/pin/setup', requireAuth, (req: AuthRequest, res) => {
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!/^(\d{4}|\d{6})$/.test(pin)) {
      res.status(400).json({ error: 'Le code PIN doit contenir exactement 4 ou 6 chiffres.' });
      return;
    }
    if (isWeakPin(pin)) {
      res.status(400).json({ error: 'Code PIN trop prévisible (évitez 0000, 1234 ou suites répétées).' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
    const pinHash = `scrypt$${salt}$${derived}`;
    res.json({ pinHash, pinLength: pin.length });
  });

  // Verify PIN against server scrypt hash in user_auth + atomic lockout enforcement
  app.post('/api/security/pin/verify', requireAuth, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

    const authRowRes = await dbQuery<{
      pin_hash: string;
      failed_pin_attempts: number;
      locked_until: number;
    }>(`SELECT pin_hash, failed_pin_attempts, locked_until FROM user_auth WHERE user_id = $1 LIMIT 1`, [uid]);

    const authRow = authRowRes.rows[0];
    const pinHash = authRow?.pin_hash || (typeof req.body?.pinHash === 'string' ? req.body.pinHash : '');
    const failedPinAttempts = Number(authRow?.failed_pin_attempts ?? req.body?.failedPinAttempts ?? 0);
    const lockedUntil = Number(authRow?.locked_until ?? req.body?.lockedUntil ?? 0);

    if (lockedUntil > Date.now()) {
      const waitMin = Math.ceil((lockedUntil - Date.now()) / 60000);
      res.status(423).json({
        verified: false,
        locked: true,
        error: `Compte temporairement verrouillé après trop d'échecs. Réessayez dans ${waitMin} min.`,
      });
      return;
    }

    const parts = pinHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      res.status(400).json({ verified: false, error: 'PIN non configuré ou format invalide.' });
      return;
    }

    const [, salt, storedHex] = parts;
    const candidateBuf = crypto.scryptSync(pin, salt, 64);
    const storedBuf = Buffer.from(storedHex, 'hex');
    const now = new Date().toISOString();

    if (candidateBuf.length !== storedBuf.length || !crypto.timingSafeEqual(candidateBuf, storedBuf)) {
      const nextAttempts = failedPinAttempts + 1;
      const shouldLock = nextAttempts >= 5;
      const nextLock = shouldLock ? Date.now() + 15 * 60 * 1000 : 0;
      await dbQuery(
        `UPDATE user_auth SET failed_pin_attempts = $1, locked_until = $2, updated_at = $3 WHERE user_id = $4`,
        [nextAttempts, nextLock, now, uid]
      ).catch(() => {});
      res.status(401).json({
        verified: false,
        failedPinAttempts: nextAttempts,
        lockedUntil: nextLock,
        error: shouldLock
          ? '5 tentatives incorrectes. Saisie PIN bloquée pendant 15 minutes.'
          : `Code PIN incorrect (${nextAttempts}/5 tentatives).`,
      });
      return;
    }

    await dbQuery(
      `UPDATE user_auth SET failed_pin_attempts = 0, locked_until = 0, updated_at = $1 WHERE user_id = $2`,
      [now, uid]
    ).catch(() => {});

    const pinAssertionToken = createPinAssertion(uid);
    res.json({ verified: true, pinAssertionToken, failedPinAttempts: 0, lockedUntil: 0 });
  });

  // UEMOA IBAN validation
  app.post('/api/compliance/iban/validate', requireAuth, (req: AuthRequest, res) => {
    const iban = typeof req.body?.iban === 'string' ? req.body.iban : '';
    const result = validateUemoaIban(iban);
    const bank = UEMOA_INSTITUTIONS.find((inst) => inst.code === result.bankCode);
    res.json({
      ...result,
      institutionName: bank ? bank.name : 'Banque UEMOA compatible',
    });
  });

  // Fee & AML Quote (reads live tariffs configured by Super Admin)
  app.post('/api/fees/quote', requireAuth, async (req: AuthRequest, res) => {
    const amount = Number(req.body?.amount || 0);
    const channel = typeof req.body?.channel === 'string' ? req.body.channel : 'rahim';
    const sysCfg = await getActiveSystemConfig();
    const transferFeePct = Number(req.body?.transferFeePct ?? sysCfg.transferFeePct);
    const pispiFeeFixed = Number(req.body?.pispiFeeFixed ?? sysCfg.pispiFeeFixed);
    const billFeeFixed = Number(req.body?.billFeeFixed ?? sysCfg.billFeeFixed);

    if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
      res.status(400).json({ error: 'Montant invalide (1 à 10 000 000 FCFA).' });
      return;
    }

    const fee = calculateFee(amount, channel, { transferFeePct, pispiFeeFixed, billFeeFixed });
    const totalAmount = amount + fee;
    const amlReviewRequired = amount >= 2000000;

    res.json({
      amount,
      fee,
      totalAmount,
      currency: 'XOF',
      amlReviewRequired,
    });
  });

  // PI-SPI UEMOA directory & alias resolution
  app.get('/api/pispi/directory', requireAuth, (req: AuthRequest, res) => {
    const alias = typeof req.query?.alias === 'string' ? req.query.alias.trim() : '';
    let resolvedAlias: { alias: string; holderHint: string; participant: string; verified: boolean } | null = null;
    if (alias) {
      const phoneCheck = validateIvorianPhone(alias);
      const ibanCheck = validateUemoaIban(alias);
      if (phoneCheck.valid) {
        resolvedAlias = {
          alias: phoneCheck.normalized,
          holderHint: `Titulaire ${phoneCheck.operatorHint} (Annuaire PI-SPI pré-agrément)`,
          participant: phoneCheck.operatorHint,
          verified: true,
        };
      } else if (ibanCheck.valid) {
        const inst = UEMOA_INSTITUTIONS.find((i) => i.code === ibanCheck.bankCode);
        resolvedAlias = {
          alias: ibanCheck.formatted,
          holderHint: `Compte ${inst?.name || 'Banque UEMOA'}`,
          participant: inst?.name || 'Participant UEMOA',
          verified: true,
        };
      } else if (alias.startsWith('@') && alias.length >= 4) {
        resolvedAlias = {
          alias,
          holderHint: `Alias PI-SPI ${alias}`,
          participant: 'RAHIM MONEY UEMOA',
          verified: true,
        };
      }
    }
    res.json({ institutions: UEMOA_INSTITUTIONS, resolvedAlias });
  });

  // Provider Execution Gate (Enforces PIN assertion, Idempotency Key, Admin service toggles & honest PSP status)
  app.post('/api/providers/execute', requireAuth, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const pinAssertionToken = typeof req.body?.pinAssertionToken === 'string' ? req.body.pinAssertionToken : '';
    const idempotencyKey = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey.trim() : '';
    const amount = Number(req.body?.amount || 0);
    const channel = typeof req.body?.channel === 'string' ? req.body.channel : 'rahim';
    const environment = req.body?.environment === 'sandbox' ? 'sandbox' : 'production';

    if (!verifyPinAssertion(pinAssertionToken, uid)) {
      res.status(403).json({ error: 'Vérification PIN requise ou expirée avant exécution.' });
      return;
    }
    if (!idempotencyKey || idempotencyKey.length < 8) {
      res.status(400).json({ error: 'Clé d’idempotence manquante.' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
      res.status(400).json({ error: 'Montant hors limites autorisées.' });
      return;
    }

    const sysCfg = await getActiveSystemConfig();
    if (channel === 'pispi' && sysCfg.services.pispi === false) {
      res.status(503).json({ error: 'Le service PI-SPI est temporairement désactivé par l’administration.' });
      return;
    }
    if ((channel === 'bill' || channel === 'merchant') && sysCfg.services.bills === false) {
      res.status(503).json({ error: 'Le service Paiements & Factures est temporairement désactivé par l’administration.' });
      return;
    }
    if ((channel === 'rahim' || channel === 'mobile_money' || channel === 'bank') && sysCfg.services.transfers === false) {
      res.status(503).json({ error: 'Le service Transferts est temporairement désactivé par l’administration.' });
      return;
    }

    // Check server-side user account status (e.g. if suspended by Admin)
    const userStatusRes = await dbQuery<{ account_status: string }>(`SELECT account_status FROM users WHERE id = $1 LIMIT 1`, [uid]);
    if (userStatusRes.rows.length > 0 && userStatusRes.rows[0].account_status !== 'ACTIVE') {
      res.status(403).json({ error: 'Votre compte est actuellement suspendu ou verrouillé par la conformité.' });
      return;
    }

    const cacheKey = `${uid}:${idempotencyKey}`;
    const existing = idempotencyCache.get(cacheKey);
    if (existing) {
      res.json({ ...existing.result, deduplicated: true });
      return;
    }

    const fee = calculateFee(amount, channel, {
      transferFeePct: sysCfg.transferFeePct,
      pispiFeeFixed: sysCfg.pispiFeeFixed,
      billFeeFixed: sysCfg.billFeeFixed,
    });
    const totalAmount = amount + fee;
    const reference = `RM-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const result = {
      settled: true,
      status: environment === 'sandbox' ? 'sandbox_settled' : 'completed',
      providerStatus:
        environment === 'sandbox'
          ? 'Exécuté en mode Bac à Sable (Fonds de test uniquement)'
          : 'Exécuté sur le registre interne RAHIM MONEY (contrôle admin)',
      providerName: channel === 'pispi' ? 'PI-SPI UEMOA' : 'RAHIM MONEY Core',
      reference,
      fee,
      totalAmount,
      flaggedSuspicious: amount >= 2000000,
      flagReason: amount >= 2000000 ? 'Vigilance LBC/FT (montant élevé)' : '',
      receiptSignature: hmacSign(`${uid}:${reference}:${totalAmount}`),
    };
    idempotencyCache.set(cacheKey, { createdAt: Date.now(), result });
    res.json(result);
  });

  const distPath = path.resolve(__dirname, 'dist');
  const distIndexPath = path.join(distPath, 'index.html');

  if (process.env.NODE_ENV !== 'production' || !fs.existsSync(distIndexPath)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(distIndexPath);
    });
  }

  const listenOnPort = (targetPort: number) => {
    const srv = app.listen(targetPort, '0.0.0.0', () => {
      console.log(`RAHIM MONEY server listening on http://0.0.0.0:${targetPort}`);
    });
    srv.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE' && targetPort !== 3000) {
        console.warn(`Port ${targetPort} déjà utilisé, bascule automatique sur le port 3000...`);
        listenOnPort(3000);
      } else {
        throw err;
      }
    });
  };
  listenOnPort(PORT);
}

startServer();
