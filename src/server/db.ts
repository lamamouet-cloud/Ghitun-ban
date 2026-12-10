import { Pool, type PoolClient } from 'pg';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export type DbDriver = 'postgresql' | 'sqlite_preview';

export interface DbClient {
  query: <T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ) => Promise<{ rows: T[]; rowCount: number }>;
}

const PG_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  rahim_id TEXT NOT NULL UNIQUE,
  firebase_uid TEXT UNIQUE,
  rahim_tag TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  city TEXT NOT NULL DEFAULT 'Abidjan',
  country TEXT NOT NULL DEFAULT 'Côte d''Ivoire',
  date_of_birth TEXT DEFAULT '',
  kyc_status TEXT NOT NULL DEFAULT 'EN_ATTENTE',
  kyc_level INTEGER NOT NULL DEFAULT 1,
  account_status TEXT NOT NULL DEFAULT 'ACTIVE',
  risk_score INTEGER NOT NULL DEFAULT 15,
  last_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wallets (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  available_balance BIGINT NOT NULL DEFAULT 0,
  vault_balance BIGINT NOT NULL DEFAULT 0,
  sandbox_balance BIGINT NOT NULL DEFAULT 0,
  sandbox_vault_balance BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'XOF',
  daily_limit BIGINT NOT NULL DEFAULT 200000,
  monthly_limit BIGINT NOT NULL DEFAULT 1000000,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT PRIMARY KEY,
  tx_ref TEXT NOT NULL,
  wallet_user_id TEXT NOT NULL,
  account_code TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  amount BIGINT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'XOF',
  description TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  tx_type TEXT NOT NULL,
  channel TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'production',
  direction TEXT NOT NULL,
  amount BIGINT NOT NULL,
  fee BIGINT NOT NULL DEFAULT 0,
  total_amount BIGINT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'XOF',
  status TEXT NOT NULL,
  provider_status TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_identifier TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Transferts',
  flagged_suspicious INTEGER NOT NULL DEFAULT 0,
  flag_reason TEXT DEFAULT '',
  reviewed_by TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS financial_adjustments (
  id TEXT PRIMARY KEY,
  target_user_id TEXT NOT NULL,
  adjustment_type TEXT NOT NULL,
  amount BIGINT NOT NULL,
  reason TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING_SECOND_APPROVAL',
  requested_by_admin_id TEXT NOT NULL,
  approved_by_admin_id TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  resolved_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS kyc_verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  rahim_id TEXT NOT NULL,
  phone_otp_verified INTEGER NOT NULL DEFAULT 0,
  personal_info_valid INTEGER NOT NULL DEFAULT 0,
  duplicate_check_passed INTEGER NOT NULL DEFAULT 1,
  document_type TEXT NOT NULL DEFAULT 'none',
  document_number_hash TEXT DEFAULT '',
  document_number_masked TEXT DEFAULT '',
  partner_kyc_status TEXT NOT NULL DEFAULT 'NOT_SUBMITTED',
  inconsistencies_json TEXT NOT NULL DEFAULT '[]',
  risk_score INTEGER NOT NULL DEFAULT 20,
  decision TEXT NOT NULL DEFAULT 'EN_ATTENTE',
  reviewed_by_admin_id TEXT DEFAULT '',
  review_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  responsibilities TEXT NOT NULL DEFAULT '',
  totp_secret TEXT NOT NULL,
  totp_enabled INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until BIGINT NOT NULL DEFAULT 0,
  last_login_at TEXT DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admin_users(id),
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  expires_at BIGINT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_login_logs (
  id TEXT PRIMARY KEY,
  admin_id TEXT DEFAULT '',
  username_attempted TEXT NOT NULL,
  ip_address TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  success INTEGER NOT NULL DEFAULT 0,
  failure_reason TEXT DEFAULT '',
  suspicious INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_configs (
  id TEXT PRIMARY KEY,
  transfer_fee_pct REAL NOT NULL DEFAULT 1.0,
  pispi_fee_fixed BIGINT NOT NULL DEFAULT 150,
  bill_fee_fixed BIGINT NOT NULL DEFAULT 100,
  daily_transfer_limit BIGINT NOT NULL DEFAULT 200000,
  monthly_transfer_limit BIGINT NOT NULL DEFAULT 1000000,
  withdrawal_limit BIGINT NOT NULL DEFAULT 500000,
  payment_limit BIGINT NOT NULL DEFAULT 500000,
  auto_kyc_max_risk_score INTEGER NOT NULL DEFAULT 30,
  service_status_json TEXT NOT NULL DEFAULT '{}',
  orange_money_receiver TEXT NOT NULL DEFAULT '+225 0712629007',
  wave_payment_url TEXT NOT NULL DEFAULT 'https://pay.wave.com/m/M_ci_AZuHMwU5nfB4/c/ci/',
  wave_link_verified INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS config_history (
  id TEXT PRIMARY KEY,
  changed_by_admin_id TEXT NOT NULL,
  changed_by_username TEXT NOT NULL,
  changes_json TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  platform TEXT NOT NULL,
  browser TEXT NOT NULL,
  ip_address TEXT DEFAULT '',
  trusted INTEGER NOT NULL DEFAULT 1,
  last_active_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_rahim_id TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'OPEN',
  assigned_admin_id TEXT DEFAULT '',
  admin_response TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deletion_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  ledger_retained INTEGER NOT NULL DEFAULT 1,
  processed_by_admin_id TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  processed_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS user_auth (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  pin_hash TEXT NOT NULL DEFAULT '',
  pin_length INTEGER NOT NULL DEFAULT 0,
  failed_pin_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until BIGINT NOT NULL DEFAULT 0,
  phone_verified INTEGER NOT NULL DEFAULT 0,
  two_factor_enabled INTEGER NOT NULL DEFAULT 1,
  biometric_enabled INTEGER NOT NULL DEFAULT 0,
  biometric_credential_id TEXT NOT NULL DEFAULT '',
  photo_lock_enabled INTEGER NOT NULL DEFAULT 0,
  photo_lock_data TEXT NOT NULL DEFAULT '',
  referral_code TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  expires_at BIGINT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS beneficiaries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  iban TEXT DEFAULT '',
  bank_name TEXT DEFAULT '',
  rahim_tag TEXT DEFAULT '',
  channel TEXT NOT NULL,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  institution_name TEXT NOT NULL,
  institution_code TEXT DEFAULT '',
  account_masked TEXT NOT NULL,
  iban TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_partner',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS savings_goals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  target_amount BIGINT NOT NULL,
  current_amount BIGINT NOT NULL DEFAULT 0,
  environment TEXT NOT NULL DEFAULT 'sandbox',
  schedule_frequency TEXT NOT NULL DEFAULT 'none',
  schedule_amount BIGINT NOT NULL DEFAULT 0,
  next_run_date TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS virtual_cards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  card_type TEXT NOT NULL,
  partner_bank TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'kyc_required',
  masked_pan TEXT NOT NULL DEFAULT '•••• •••• •••• ----',
  issuer_card_token TEXT NOT NULL DEFAULT '',
  expiry_label TEXT NOT NULL DEFAULT 'En attente',
  card_balance BIGINT NOT NULL DEFAULT 0,
  sandbox_card_balance BIGINT NOT NULL DEFAULT 0,
  daily_limit BIGINT NOT NULL DEFAULT 250000,
  monthly_limit BIGINT NOT NULL DEFAULT 1500000,
  is_frozen INTEGER NOT NULL DEFAULT 0,
  kyc_verified INTEGER NOT NULL DEFAULT 0,
  issued_by_admin_id TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_ibans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  iban TEXT NOT NULL UNIQUE,
  bic TEXT NOT NULL DEFAULT '',
  bank_code TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL,
  account_holder TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',
  assigned_by_admin_id TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS iban_history (
  id TEXT PRIMARY KEY,
  iban_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_iban TEXT DEFAULT '',
  new_iban TEXT DEFAULT '',
  previous_status TEXT DEFAULT '',
  new_status TEXT DEFAULT '',
  reason TEXT NOT NULL,
  actor_admin_id TEXT NOT NULL,
  actor_username TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pispi_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  pispi_id TEXT NOT NULL UNIQUE,
  primary_alias TEXT NOT NULL,
  alias_type TEXT NOT NULL DEFAULT 'SHID',
  participant_code TEXT NOT NULL DEFAULT 'RAHIMCI',
  participant_name TEXT NOT NULL DEFAULT 'RAHIM MONEY UEMOA',
  enrollment_status TEXT NOT NULL DEFAULT 'SANDBOX_ACTIVE',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pispi_requests (
  id TEXT PRIMARY KEY,
  requester_user_id TEXT NOT NULL REFERENCES users(id),
  requester_name TEXT NOT NULL,
  requester_alias TEXT NOT NULL,
  payer_alias TEXT NOT NULL,
  payer_name TEXT NOT NULL DEFAULT '',
  amount BIGINT NOT NULL,
  motif TEXT NOT NULL DEFAULT '',
  environment TEXT NOT NULL DEFAULT 'sandbox',
  status TEXT NOT NULL DEFAULT 'PENDING',
  reference TEXT NOT NULL UNIQUE,
  tx_reference TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_login_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  ip_address TEXT NOT NULL DEFAULT '',
  device_name TEXT NOT NULL DEFAULT '',
  success INTEGER NOT NULL DEFAULT 1,
  suspicious INTEGER NOT NULL DEFAULT 0,
  failure_reason TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'system',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  referrer_user_id TEXT DEFAULT '',
  referred_user_id TEXT NOT NULL REFERENCES users(id),
  referral_code TEXT NOT NULL,
  promo_code TEXT DEFAULT '',
  bonus_amount BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_verification',
  fraud_check_passed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS budgets (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  monthly_limit BIGINT NOT NULL DEFAULT 300000,
  alert_threshold_pct INTEGER NOT NULL DEFAULT 80,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_label TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'INFO',
  ip_address TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deposit_requests (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id),
  operator TEXT NOT NULL,
  amount BIGINT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'XOF',
  target_account TEXT NOT NULL,
  provider_tx_ref TEXT NOT NULL,
  proof_image_data TEXT DEFAULT '',
  proof_filename TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'EN_ATTENTE',
  verification_notes TEXT DEFAULT '',
  reviewed_by_admin_id TEXT DEFAULT '',
  credited_tx_id TEXT DEFAULT '',
  credited_at TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id),
  operator TEXT NOT NULL,
  destination_phone TEXT NOT NULL,
  amount BIGINT NOT NULL,
  fee BIGINT NOT NULL DEFAULT 0,
  net_amount BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'EN_ATTENTE',
  payout_reference TEXT DEFAULT '',
  review_notes TEXT DEFAULT '',
  reviewed_by_admin_id TEXT DEFAULT '',
  paid_at TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS balance_operations (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id),
  direction TEXT NOT NULL,
  fund_category TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'production',
  amount BIGINT NOT NULL,
  balance_before BIGINT NOT NULL DEFAULT 0,
  balance_after BIGINT NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  requires_dual_approval INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'EXECUTED',
  reversal_of_id TEXT DEFAULT '',
  requested_by_admin_id TEXT NOT NULL,
  approved_by_admin_id TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  resolved_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS admin_marketplace_offers (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  operator TEXT DEFAULT '',
  price BIGINT NOT NULL DEFAULT 0,
  image_url TEXT DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  features_json TEXT DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_verification_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT DEFAULT '',
  identifier TEXT NOT NULL,
  purpose TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  code_length INTEGER NOT NULL DEFAULT 6,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at BIGINT NOT NULL,
  consumed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS insurance_options (
  id TEXT PRIMARY KEY,
  family TEXT NOT NULL,
  sub_option TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  monthly_premium BIGINT NOT NULL,
  coverage_amount BIGINT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT DEFAULT 'system',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS insurance_requests (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id),
  option_id TEXT NOT NULL,
  family TEXT NOT NULL,
  sub_option TEXT NOT NULL,
  title TEXT NOT NULL,
  monthly_premium BIGINT NOT NULL,
  beneficiary_details TEXT DEFAULT '',
  asset_details TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'EN_ATTENTE',
  admin_notes TEXT DEFAULT '',
  reviewed_by_admin_id TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credit_options (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  min_amount BIGINT NOT NULL,
  max_amount BIGINT NOT NULL,
  duration_months INTEGER NOT NULL,
  interest_rate_pct REAL NOT NULL DEFAULT 5.0,
  description TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT DEFAULT 'system',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credit_requests (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id),
  option_id TEXT DEFAULT '',
  amount BIGINT NOT NULL,
  duration_months INTEGER NOT NULL DEFAULT 6,
  invoice_number TEXT NOT NULL,
  invoice_photo_data TEXT NOT NULL,
  id_number TEXT NOT NULL,
  id_photo_data TEXT NOT NULL,
  whatsapp_phone TEXT NOT NULL,
  personal_phone TEXT NOT NULL,
  email TEXT NOT NULL,
  purpose TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'EN_ATTENTE',
  admin_notes TEXT DEFAULT '',
  reviewed_by_admin_id TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS marketplace_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT DEFAULT 'system',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS marketplace_products (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  seller_user_id TEXT NOT NULL REFERENCES users(id),
  seller_name TEXT NOT NULL,
  category_id TEXT NOT NULL,
  category_name TEXT NOT NULL,
  title TEXT NOT NULL,
  price BIGINT NOT NULL,
  description TEXT NOT NULL,
  images_json TEXT NOT NULL,
  seller_phone TEXT NOT NULL,
  seller_whatsapp TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'EN_ATTENTE',
  admin_notes TEXT DEFAULT '',
  reviewed_by_admin_id TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

let pgPool: Pool | null = null;
let sqliteDb: DatabaseSync | null = null;
let schemaInitialized = false;

function getDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL?.trim() || '';
  if (!raw || raw === 'MY_DATABASE_URL') return '';
  return raw;
}

export function getDbDriver(): DbDriver {
  return getDatabaseUrl() ? 'postgresql' : 'sqlite_preview';
}

function getPool(): Pool {
  if (!pgPool) {
    const connectionString = getDatabaseUrl();
    const isLocal = connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    pgPool = new Pool({
      connectionString,
      max: 10,
      connectionTimeoutMillis: 12000,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
    pgPool.on('error', (err) => {
      console.error('Erreur pool PostgreSQL:', err.message);
    });
  }
  return pgPool;
}

function getSqlite(): DatabaseSync {
  if (!sqliteDb) {
    const dir = '/tmp/rahim_money_data';
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    sqliteDb = new DatabaseSync(path.join(dir, 'rahim_core.sqlite'));
    sqliteDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  }
  return sqliteDb;
}

function convertPlaceholders(sql: string, params: unknown[]): { sql: string; params: unknown[] } {
  // Replace $1, $2 ... with ? in order of occurrence for SQLite
  const orderedParams: unknown[] = [];
  const converted = sql.replace(/\$(\d+)/g, (_m, idxStr) => {
    const idx = Number(idxStr) - 1;
    orderedParams.push(params[idx]);
    return '?';
  });
  return { sql: converted, params: orderedParams };
}

function splitSqlStatements(ddl: string): string[] {
  return ddl
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export async function ensureSchema(): Promise<void> {
  if (schemaInitialized) return;
  const driver = getDbDriver();
  const statements = splitSqlStatements(PG_SCHEMA_SQL);
  if (driver === 'postgresql') {
    const pool = getPool();
    for (const stmt of statements) {
      await pool.query(stmt);
    }
  } else {
    const sqlite = getSqlite();
    for (const stmt of statements) {
      sqlite.exec(stmt);
    }
  }

  schemaInitialized = true;

  // Safe idempotent column migrations for existing databases
  const alterMigrations = [
    `ALTER TABLE virtual_cards ADD COLUMN issuer_card_token TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE virtual_cards ADD COLUMN card_balance BIGINT NOT NULL DEFAULT 0`,
    `ALTER TABLE virtual_cards ADD COLUMN sandbox_card_balance BIGINT NOT NULL DEFAULT 0`,
    `ALTER TABLE virtual_cards ADD COLUMN issued_by_admin_id TEXT DEFAULT ''`,
    `ALTER TABLE virtual_cards ADD COLUMN notes TEXT DEFAULT ''`,
    `ALTER TABLE system_configs ADD COLUMN orange_money_receiver TEXT NOT NULL DEFAULT '+225 0712629007'`,
    `ALTER TABLE system_configs ADD COLUMN wave_payment_url TEXT NOT NULL DEFAULT 'https://pay.wave.com/m/M_ci_AZuHMwU5nfB4/c/ci/'`,
    `ALTER TABLE system_configs ADD COLUMN wave_link_verified INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE admin_users ADD COLUMN phone TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE user_auth ADD COLUMN biometric_enabled INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE user_auth ADD COLUMN biometric_credential_id TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE user_auth ADD COLUMN photo_lock_enabled INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE user_auth ADD COLUMN photo_lock_data TEXT NOT NULL DEFAULT ''`,
  ];
  for (const mig of alterMigrations) {
    try {
      if (driver === 'postgresql') {
        await getPool().query(mig.replace('ADD COLUMN ', 'ADD COLUMN IF NOT EXISTS '));
      } else {
        getSqlite().exec(mig);
      }
    } catch {
      // Column already exists in SQLite
    }
  }

  const now = new Date().toISOString();

  // One-time v7.3 major update reset of client & admin accounts/sessions
  const migCheck = await dbQuery<{ id: string }>(
    `SELECT id FROM app_migrations WHERE id = 'v7_3_reset' LIMIT 1`
  );
  if (migCheck.rows.length === 0) {
    const tablesToReset = [
      'admin_sessions',
      'admin_login_logs',
      'admin_users',
      'user_sessions',
      'user_login_logs',
      'user_devices',
      'user_auth',
      'auth_verification_codes',
      'wallets',
      'ledger_entries',
      'transactions',
      'financial_adjustments',
      'kyc_verifications',
      'support_tickets',
      'deletion_requests',
      'beneficiaries',
      'payment_methods',
      'savings_goals',
      'virtual_cards',
      'iban_history',
      'user_ibans',
      'pispi_requests',
      'pispi_profiles',
      'notifications',
      'referrals',
      'budgets',
      'deposit_requests',
      'withdrawal_requests',
      'balance_operations',
      'insurance_requests',
      'credit_requests',
      'marketplace_products',
      'users',
    ];
    for (const tbl of tablesToReset) {
      await dbQuery(`DELETE FROM ${tbl}`).catch(() => {});
    }
    await dbQuery(
      `INSERT INTO app_migrations (id, applied_at) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
      ['v7_3_reset', now]
    );
  }

  // Ensure default system_configs row exists
  await dbQuery(
    `INSERT INTO system_configs (id, transfer_fee_pct, pispi_fee_fixed, bill_fee_fixed, daily_transfer_limit, monthly_transfer_limit, withdrawal_limit, payment_limit, auto_kyc_max_risk_score, service_status_json, updated_by, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     ON CONFLICT (id) DO NOTHING`,
    [
      'active',
      1.0,
      150,
      100,
      200000,
      1000000,
      500000,
      500000,
      30,
      JSON.stringify({ transfers: true, pispi: true, bills: true, vault: true, cards: true }),
      'system',
      now,
    ]
  );

  // Seed default marketplace offers if empty
  const countRes = await dbQuery<{ c: number | string }>(`SELECT COUNT(*) AS c FROM admin_marketplace_offers`);
  if (Number(countRes.rows[0]?.c ?? 0) === 0) {
    const seedOffers = [
      ['off_mtn_1', 'airtime_bundle', 'Pass MTN 2Go + 50min', 'MTN', 2000, '', '2 Go d’internet 4G valable 7 jours + 50 min d’appels.', JSON.stringify(['2 Go Internet', '50 min tous réseaux', 'Valable 7 jours'])],
      ['off_orange_1', 'airtime_bundle', 'Pass Orange Maxy 5Go', 'Orange', 5000, '', '5 Go d’internet haut débit + SMS illimités 30 jours.', JSON.stringify(['5 Go Internet', 'SMS Illimités', 'Valable 30 jours'])],
      ['off_moov_1', 'airtime_bundle', 'Pass Moov Sika Illimité', 'Moov', 3000, '', 'Appels illimités Moov + 3Go internet 30 jours.', JSON.stringify(['Appels illimités Moov', '3 Go Internet', 'Valable 30 jours'])],
      ['off_crypto_1', 'crypto_token', 'RMI Token & Crypto Fraction', 'Crypto', 10000, '', 'Acquisition de jetons RMI adossés à l’écosystème UEMOA ou fractions Bitcoin.', JSON.stringify(['Sécurisé blockchain', 'Liquidité instantanée', 'Rendement estimé'])],
      ['off_phone_1', 'phone_credit', 'Smartphone à Crédit Échelonné', 'Crédit', 850000, '', 'Smartphone acquis à crédit échelonné sur 6 ou 12 mois.', JSON.stringify(['Apport 30%', 'Échelonnement 6 ou 12 mois', 'Garantie constructeur'])],
      ['off_house_1', 'house_credit', 'Villa 4 Pièces Bassam (Crédit Immo)', 'Immobilier', 35000000, '', 'Programme d’accession à la propriété immobilière à crédit long terme (jusqu’à 15 ans).', JSON.stringify(['Taux préférentiel UEMOA', 'Titre foncier individuel', 'Jusqu’à 15 ans'])]
    ];
    for (const off of seedOffers) {
      await dbQuery(
        `INSERT INTO admin_marketplace_offers (id, category, title, operator, price, image_url, description, features_json, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ACTIVE', $9, $9)
         ON CONFLICT (id) DO NOTHING`,
        [off[0], off[1], off[2], off[3], off[4], off[5], off[6], off[7], now]
      );
    }
  }

  // Seed default Insurance Options (all 5 requested categories & sub-options)
  const insCountRes = await dbQuery<{ c: number | string }>(`SELECT COUNT(*) AS c FROM insurance_options`);
  if (Number(insCountRes.rows[0]?.c ?? 0) === 0) {
    const seedInsurance = [
      ['ins_route_personne', 'Assurance accident de route', 'Personne', 'Accident de route — Protection Personne', 'Prise en charge médicale, hospitalisation et indemnités en cas d’accident de la route individuel.', 5000, 1500000],
      ['ins_route_vehicule', 'Assurance accident de route', 'Véhicule', 'Accident de route — Couverture Véhicule', 'Dommages matériels, dépannage 24h/24 et responsabilité civile automobile ou deux-roues.', 12500, 5000000],
      ['ins_route_famille', 'Assurance accident de route', 'Famille', 'Accident de route — Pack Famille', 'Protection complète de tous les membres du foyer lors de leurs déplacements quotidiens.', 18000, 6000000],
      ['ins_maison_basse', 'Assurance maison', 'Maison basse', 'Assurance Maison — Maison basse', 'Couverture incendie, dégâts des eaux, vol et bris de glace pour maison basse.', 7500, 4000000],
      ['ins_maison_location', 'Assurance maison', 'Maison en location', 'Assurance Maison — Maison en location', 'Protection multirisque locataire, mobilier et recours des voisins.', 6000, 3000000],
      ['ins_maison_villa', 'Assurance maison', 'Villa', 'Assurance Maison — Villa', 'Protection étendue du bâti, équipements, piscine et dépendances de votre villa.', 20000, 15000000],
      ['ins_maison_manoir', 'Assurance maison', 'Manoir', 'Assurance Maison — Manoir', 'Couverture prestige haute valeur pour résidences d’exception et biens précieux.', 45000, 50000000],
      ['ins_risque_naturel', 'Assurance risque naturel', 'Catastrophes & Climat', 'Assurance Risque Naturel', 'Indemnisation inondations, tempêtes, glissements de terrain et événements climatiques.', 8500, 10000000],
      ['ins_scolaire', 'Assurance scolaire', 'Élève & Étudiant', 'Assurance Scolaire', 'Couverture trajets domicile-école, activités sportives et frais médicaux scolaires.', 3500, 1000000],
      ['ins_tout_risque', 'Assurance tout risque', 'Couverture Intégrale', 'Assurance Tout Risque', 'Protection maximale personne, biens, mobilité et responsabilité civile globale.', 28000, 25000000],
    ];
    for (const item of seedInsurance) {
      await dbQuery(
        `INSERT INTO insurance_options (id, family, sub_option, title, description, monthly_premium, coverage_amount, is_active, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 1, 'system', $8, $8)
         ON CONFLICT (id) DO NOTHING`,
        [item[0], item[1], item[2], item[3], item[4], item[5], item[6], now]
      );
    }
  }

  // Seed default Credit Options (5 000 FCFA à 815 000 FCFA)
  const credCountRes = await dbQuery<{ c: number | string }>(`SELECT COUNT(*) AS c FROM credit_options`);
  if (Number(credCountRes.rows[0]?.c ?? 0) === 0) {
    const seedCredits = [
      ['cred_express', 'Crédit Express Facture', 5000, 100000, 3, 4.5, 'Financement rapide de factures et besoins urgents (5 000 à 100 000 FCFA).'],
      ['cred_pro', 'Crédit Activité & Commerce', 100000, 450000, 6, 5.5, 'Soutien de trésorerie pour commerçants et entrepreneurs (100 000 à 450 000 FCFA).'],
      ['cred_max', 'Crédit Plafond Intégral', 5000, 815000, 12, 6.0, 'Financement flexible sur dossier complet de 5 000 FCFA jusqu’à 815 000 FCFA.'],
    ];
    for (const c of seedCredits) {
      await dbQuery(
        `INSERT INTO credit_options (id, title, min_amount, max_amount, duration_months, interest_rate_pct, description, is_active, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 1, 'system', $8, $8)
         ON CONFLICT (id) DO NOTHING`,
        [c[0], c[1], c[2], c[3], c[4], c[5], c[6], now]
      );
    }
  }

  // Seed default Marketplace Categories
  const catCountRes = await dbQuery<{ c: number | string }>(`SELECT COUNT(*) AS c FROM marketplace_categories`);
  if (Number(catCountRes.rows[0]?.c ?? 0) === 0) {
    const seedCats = [
      ['cat_elec', 'Électronique & Téléphones', 'Smartphones, ordinateurs, accessoires et audio'],
      ['cat_mode', 'Mode & Vêtements', 'Vêtements, chaussures, montres et maroquinerie'],
      ['cat_maison', 'Maison & Électroménager', 'Meubles, cuisine, climatisation et décoration'],
      ['cat_auto', 'Véhicules & Motos', 'Voitures, motos, pièces détachées et mobilité'],
      ['cat_alim', 'Alimentation & Agro', 'Produits vivriers, épices et paniers locaux'],
      ['cat_serv', 'Services & Divers', 'Prestations professionnelles et articles divers'],
    ];
    for (const cat of seedCats) {
      await dbQuery(
        `INSERT INTO marketplace_categories (id, name, description, is_active, created_by, created_at)
         VALUES ($1, $2, $3, 1, 'system', $4)
         ON CONFLICT (id) DO NOTHING`,
        [cat[0], cat[1], cat[2], now]
      );
    }
  }

  schemaInitialized = true;
}

export async function dbQuery<T extends Record<string, unknown> = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<{ rows: T[]; rowCount: number }> {
  if (!schemaInitialized && !sql.includes('system_configs')) {
    await ensureSchema();
  }
  const driver = getDbDriver();
  if (driver === 'postgresql') {
    const res = await getPool().query(sql, params);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }

  const sqlite = getSqlite();
  const { sql: qSql, params: qParams } = convertPlaceholders(sql, params);
  const normalized = qSql.trim().toUpperCase();
  const stmt = sqlite.prepare(qSql);
  const bindable = qParams.map((v) =>
    v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v
  ) as (string | number | null | Uint8Array)[];

  if (normalized.startsWith('SELECT') || normalized.includes('RETURNING')) {
    const rows = stmt.all(...bindable) as T[];
    return { rows, rowCount: rows.length };
  }
  const info = stmt.run(...bindable);
  return { rows: [], rowCount: Number(info.changes ?? 0) };
}

export async function withDbTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
  await ensureSchema();
  const driver = getDbDriver();

  if (driver === 'postgresql') {
    const pgClient: PoolClient = await getPool().connect();
    try {
      await pgClient.query('BEGIN');
      const wrapped: DbClient = {
        query: async <R extends Record<string, unknown> = Record<string, unknown>>(
          sql: string,
          params: unknown[] = []
        ) => {
          const res = await pgClient.query(sql, params);
          return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
        },
      };
      const out = await fn(wrapped);
      await pgClient.query('COMMIT');
      return out;
    } catch (err) {
      await pgClient.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      pgClient.release();
    }
  }

  const sqlite = getSqlite();
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const wrapped: DbClient = {
      query: async <R extends Record<string, unknown> = Record<string, unknown>>(
        sql: string,
        params: unknown[] = []
      ) => {
        const { sql: qSql, params: qParams } = convertPlaceholders(sql, params);
        const normalized = qSql.trim().toUpperCase();
        const stmt = sqlite.prepare(qSql);
        const bindable = qParams.map((v) =>
          v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v
        ) as (string | number | null | Uint8Array)[];
        if (normalized.startsWith('SELECT') || normalized.includes('RETURNING')) {
          const rows = stmt.all(...bindable) as R[];
          return { rows, rowCount: rows.length };
        }
        const info = stmt.run(...bindable);
        return { rows: [], rowCount: Number(info.changes ?? 0) };
      },
    };
    const out = await fn(wrapped);
    sqlite.exec('COMMIT');
    return out;
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}
