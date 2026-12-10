import { bigint, integer, pgTable, real, text } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text().primaryKey(),
  rahim_id: text().notNull().unique(),
  firebase_uid: text().unique(),
  rahim_tag: text().notNull().unique(),
  first_name: text().notNull().default(""),
  last_name: text().notNull().default(""),
  phone: text().default(""),
  email: text().default(""),
  city: text().notNull().default("Abidjan"),
  country: text().notNull().default("Côte d'Ivoire"),
  date_of_birth: text().default(""),
  kyc_status: text().notNull().default("EN_ATTENTE"),
  kyc_level: integer().notNull().default(1),
  account_status: text().notNull().default("ACTIVE"),
  risk_score: integer().notNull().default(15),
  last_login_at: text(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const wallets = pgTable('wallets', {
  user_id: text().primaryKey().references(() => users.id),
  available_balance: bigint({ mode: 'number' }).notNull().default(0),
  vault_balance: bigint({ mode: 'number' }).notNull().default(0),
  sandbox_balance: bigint({ mode: 'number' }).notNull().default(0),
  sandbox_vault_balance: bigint({ mode: 'number' }).notNull().default(0),
  currency: text().notNull().default("XOF"),
  daily_limit: bigint({ mode: 'number' }).notNull().default(200000),
  monthly_limit: bigint({ mode: 'number' }).notNull().default(1000000),
  status: text().notNull().default("ACTIVE"),
  updated_at: text().notNull(),
});

export const ledger_entries = pgTable('ledger_entries', {
  id: text().primaryKey(),
  tx_ref: text().notNull(),
  wallet_user_id: text().notNull(),
  account_code: text().notNull(),
  entry_type: text().notNull(),
  amount: bigint({ mode: 'number' }).notNull(),
  currency: text().notNull().default("XOF"),
  description: text().notNull(),
  created_by: text().notNull(),
  created_at: text().notNull(),
});

export const transactions = pgTable('transactions', {
  id: text().primaryKey(),
  reference: text().notNull().unique(),
  idempotency_key: text().notNull().unique(),
  user_id: text().notNull(),
  tx_type: text().notNull(),
  channel: text().notNull(),
  environment: text().notNull().default("production"),
  direction: text().notNull(),
  amount: bigint({ mode: 'number' }).notNull(),
  fee: bigint({ mode: 'number' }).notNull().default(0),
  total_amount: bigint({ mode: 'number' }).notNull(),
  currency: text().notNull().default("XOF"),
  status: text().notNull(),
  provider_status: text().notNull(),
  provider_name: text().notNull(),
  recipient_name: text().notNull(),
  recipient_identifier: text().notNull(),
  description: text().notNull(),
  category: text().notNull().default("Transferts"),
  flagged_suspicious: integer().notNull().default(0),
  flag_reason: text().default(""),
  reviewed_by: text().default(""),
  created_at: text().notNull(),
});

export const financial_adjustments = pgTable('financial_adjustments', {
  id: text().primaryKey(),
  target_user_id: text().notNull(),
  adjustment_type: text().notNull(),
  amount: bigint({ mode: 'number' }).notNull(),
  reason: text().notNull(),
  reference: text().notNull().unique(),
  status: text().notNull().default("PENDING_SECOND_APPROVAL"),
  requested_by_admin_id: text().notNull(),
  approved_by_admin_id: text().default(""),
  created_at: text().notNull(),
  resolved_at: text().default(""),
});

export const kyc_verifications = pgTable('kyc_verifications', {
  id: text().primaryKey(),
  user_id: text().notNull(),
  rahim_id: text().notNull(),
  phone_otp_verified: integer().notNull().default(0),
  personal_info_valid: integer().notNull().default(0),
  duplicate_check_passed: integer().notNull().default(1),
  document_type: text().notNull().default("none"),
  document_number_hash: text().default(""),
  document_number_masked: text().default(""),
  partner_kyc_status: text().notNull().default("NOT_SUBMITTED"),
  inconsistencies_json: text().notNull().default("[]"),
  risk_score: integer().notNull().default(20),
  decision: text().notNull().default("EN_ATTENTE"),
  reviewed_by_admin_id: text().default(""),
  review_notes: text().default(""),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const admin_users = pgTable('admin_users', {
  id: text().primaryKey(),
  username: text().notNull().unique(),
  email: text().notNull().unique(),
  full_name: text().notNull(),
  password_hash: text().notNull(),
  role: text().notNull(),
  responsibilities: text().notNull().default(""),
  totp_secret: text().notNull(),
  totp_enabled: integer().notNull().default(1),
  status: text().notNull().default("ACTIVE"),
  failed_attempts: integer().notNull().default(0),
  locked_until: bigint({ mode: 'number' }).notNull().default(0),
  last_login_at: text().default(""),
  created_by: text().notNull(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const admin_sessions = pgTable('admin_sessions', {
  id: text().primaryKey(),
  admin_id: text().notNull().references(() => admin_users.id),
  token_hash: text().notNull().unique(),
  ip_address: text().notNull().default(""),
  user_agent: text().notNull().default(""),
  expires_at: bigint({ mode: 'number' }).notNull(),
  revoked: integer().notNull().default(0),
  created_at: text().notNull(),
});

export const admin_bootstrap_challenges = pgTable('admin_bootstrap_challenges', {
  token_hash: text().primaryKey(),
  username: text().notNull(),
  email: text().notNull(),
  full_name: text().notNull(),
  password_hash: text().notNull(),
  totp_secret: text().notNull(),
  expires_at: bigint({ mode: 'number' }).notNull(),
});

export const admin_login_logs = pgTable('admin_login_logs', {
  id: text().primaryKey(),
  admin_id: text().default(""),
  username_attempted: text().notNull(),
  ip_address: text().notNull().default(""),
  user_agent: text().notNull().default(""),
  success: integer().notNull().default(0),
  failure_reason: text().default(""),
  suspicious: integer().notNull().default(0),
  created_at: text().notNull(),
});

export const system_configs = pgTable('system_configs', {
  id: text().primaryKey(),
  transfer_fee_pct: real().notNull().default(1.0),
  pispi_fee_fixed: bigint({ mode: 'number' }).notNull().default(150),
  bill_fee_fixed: bigint({ mode: 'number' }).notNull().default(100),
  daily_transfer_limit: bigint({ mode: 'number' }).notNull().default(200000),
  monthly_transfer_limit: bigint({ mode: 'number' }).notNull().default(1000000),
  withdrawal_limit: bigint({ mode: 'number' }).notNull().default(500000),
  payment_limit: bigint({ mode: 'number' }).notNull().default(500000),
  auto_kyc_max_risk_score: integer().notNull().default(30),
  service_status_json: text().notNull().default("{}"),
  orange_money_receiver: text().notNull().default("+225 0712629007"),
  wave_payment_url: text().notNull().default("https://pay.wave.com/m/M_ci_AZuHMwU5nfB4/c/ci/"),
  wave_link_verified: integer().notNull().default(0),
  updated_by: text().notNull().default("system"),
  updated_at: text().notNull(),
});

export const config_history = pgTable('config_history', {
  id: text().primaryKey(),
  changed_by_admin_id: text().notNull(),
  changed_by_username: text().notNull(),
  changes_json: text().notNull(),
  reason: text().notNull(),
  created_at: text().notNull(),
});

export const user_devices = pgTable('user_devices', {
  id: text().primaryKey(),
  user_id: text().notNull(),
  device_name: text().notNull(),
  platform: text().notNull(),
  browser: text().notNull(),
  ip_address: text().default(""),
  trusted: integer().notNull().default(1),
  last_active_at: text().notNull(),
  created_at: text().notNull(),
});

export const support_tickets = pgTable('support_tickets', {
  id: text().primaryKey(),
  user_id: text().notNull(),
  user_rahim_id: text().notNull().default(""),
  subject: text().notNull(),
  category: text().notNull(),
  message: text().notNull(),
  priority: text().notNull().default("normal"),
  status: text().notNull().default("OPEN"),
  assigned_admin_id: text().default(""),
  admin_response: text().default(""),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const deletion_requests = pgTable('deletion_requests', {
  id: text().primaryKey(),
  user_id: text().notNull(),
  reason: text().notNull(),
  status: text().notNull().default("PENDING"),
  ledger_retained: integer().notNull().default(1),
  processed_by_admin_id: text().default(""),
  notes: text().default(""),
  created_at: text().notNull(),
  processed_at: text().default(""),
});

export const user_auth = pgTable('user_auth', {
  user_id: text().primaryKey().references(() => users.id),
  email: text().notNull().unique(),
  password_hash: text().notNull(),
  pin_hash: text().notNull().default(""),
  pin_length: integer().notNull().default(0),
  failed_pin_attempts: integer().notNull().default(0),
  locked_until: bigint({ mode: 'number' }).notNull().default(0),
  phone_verified: integer().notNull().default(0),
  two_factor_enabled: integer().notNull().default(1),
  referral_code: text().notNull().default(""),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const user_sessions = pgTable('user_sessions', {
  id: text().primaryKey(),
  user_id: text().notNull().references(() => users.id),
  token_hash: text().notNull().unique(),
  ip_address: text().notNull().default(""),
  user_agent: text().notNull().default(""),
  expires_at: bigint({ mode: 'number' }).notNull(),
  revoked: integer().notNull().default(0),
  created_at: text().notNull(),
});

export const beneficiaries = pgTable('beneficiaries', {
  id: text().primaryKey(),
  user_id: text().notNull().references(() => users.id),
  name: text().notNull(),
  phone: text().default(""),
  iban: text().default(""),
  bank_name: text().default(""),
  rahim_tag: text().default(""),
  channel: text().notNull(),
  is_favorite: integer().notNull().default(0),
  created_at: text().notNull(),
});

export const payment_methods = pgTable('payment_methods', {
  id: text().primaryKey(),
  user_id: text().notNull().references(() => users.id),
  type: text().notNull(),
  institution_name: text().notNull(),
  institution_code: text().default(""),
  account_masked: text().notNull(),
  iban: text().default(""),
  status: text().notNull().default("pending_partner"),
  created_at: text().notNull(),
});

export const savings_goals = pgTable('savings_goals', {
  id: text().primaryKey(),
  user_id: text().notNull().references(() => users.id),
  title: text().notNull(),
  target_amount: bigint({ mode: 'number' }).notNull(),
  current_amount: bigint({ mode: 'number' }).notNull().default(0),
  environment: text().notNull().default("sandbox"),
  schedule_frequency: text().notNull().default("none"),
  schedule_amount: bigint({ mode: 'number' }).notNull().default(0),
  next_run_date: text().default(""),
  status: text().notNull().default("active"),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const virtual_cards = pgTable('virtual_cards', {
  id: text().primaryKey(),
  user_id: text().notNull().references(() => users.id),
  card_type: text().notNull(),
  partner_bank: text().notNull(),
  status: text().notNull().default("kyc_required"),
  masked_pan: text().notNull().default("•••• •••• •••• ----"),
  issuer_card_token: text().notNull().default(""),
  expiry_label: text().notNull().default("En attente"),
  card_balance: bigint({ mode: 'number' }).notNull().default(0),
  sandbox_card_balance: bigint({ mode: 'number' }).notNull().default(0),
  daily_limit: bigint({ mode: 'number' }).notNull().default(250000),
  monthly_limit: bigint({ mode: 'number' }).notNull().default(1500000),
  is_frozen: integer().notNull().default(0),
  kyc_verified: integer().notNull().default(0),
  issued_by_admin_id: text().default(""),
  notes: text().default(""),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const user_ibans = pgTable('user_ibans', {
  id: text().primaryKey(),
  user_id: text().notNull().references(() => users.id),
  iban: text().notNull().unique(),
  bic: text().notNull().default(""),
  bank_code: text().notNull().default(""),
  bank_name: text().notNull(),
  account_holder: text().notNull(),
  status: text().notNull().default("PENDING_VERIFICATION"),
  assigned_by_admin_id: text().default(""),
  notes: text().default(""),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const iban_history = pgTable('iban_history', {
  id: text().primaryKey(),
  iban_id: text().notNull(),
  user_id: text().notNull(),
  action: text().notNull(),
  previous_iban: text().default(""),
  new_iban: text().default(""),
  previous_status: text().default(""),
  new_status: text().default(""),
  reason: text().notNull(),
  actor_admin_id: text().notNull(),
  actor_username: text().notNull(),
  created_at: text().notNull(),
});

export const pispi_profiles = pgTable('pispi_profiles', {
  user_id: text().primaryKey().references(() => users.id),
  pispi_id: text().notNull().unique(),
  primary_alias: text().notNull(),
  alias_type: text().notNull().default("SHID"),
  participant_code: text().notNull().default("RAHIMCI"),
  participant_name: text().notNull().default("RAHIM MONEY UEMOA"),
  enrollment_status: text().notNull().default("SANDBOX_ACTIVE"),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const pispi_requests = pgTable('pispi_requests', {
  id: text().primaryKey(),
  requester_user_id: text().notNull().references(() => users.id),
  requester_name: text().notNull(),
  requester_alias: text().notNull(),
  payer_alias: text().notNull(),
  payer_name: text().notNull().default(""),
  amount: bigint({ mode: 'number' }).notNull(),
  motif: text().notNull().default(""),
  environment: text().notNull().default("sandbox"),
  status: text().notNull().default("PENDING"),
  reference: text().notNull().unique(),
  tx_reference: text().default(""),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const user_login_logs = pgTable('user_login_logs', {
  id: text().primaryKey(),
  user_id: text().notNull(),
  email: text().notNull(),
  ip_address: text().notNull().default(""),
  device_name: text().notNull().default(""),
  success: integer().notNull().default(1),
  suspicious: integer().notNull().default(0),
  failure_reason: text().default(""),
  created_at: text().notNull(),
});

export const notifications = pgTable('notifications', {
  id: text().primaryKey(),
  user_id: text().notNull().references(() => users.id),
  title: text().notNull(),
  body: text().notNull(),
  category: text().notNull().default("system"),
  is_read: integer().notNull().default(0),
  created_at: text().notNull(),
});

export const referrals = pgTable('referrals', {
  id: text().primaryKey(),
  referrer_user_id: text().default(""),
  referred_user_id: text().notNull().references(() => users.id),
  referral_code: text().notNull(),
  promo_code: text().default(""),
  bonus_amount: bigint({ mode: 'number' }).notNull().default(0),
  status: text().notNull().default("pending_verification"),
  fraud_check_passed: integer().notNull().default(0),
  created_at: text().notNull(),
});

export const budgets = pgTable('budgets', {
  user_id: text().primaryKey().references(() => users.id),
  monthly_limit: bigint({ mode: 'number' }).notNull().default(300000),
  alert_threshold_pct: integer().notNull().default(80),
  updated_at: text().notNull(),
});

export const audit_logs = pgTable('audit_logs', {
  id: text().primaryKey(),
  actor_type: text().notNull(),
  actor_id: text().notNull(),
  actor_label: text().notNull(),
  action: text().notNull(),
  target_type: text().notNull(),
  target_id: text().notNull(),
  details: text().notNull(),
  severity: text().notNull().default("INFO"),
  ip_address: text().default(""),
  created_at: text().notNull(),
});

export const deposit_requests = pgTable('deposit_requests', {
  id: text().primaryKey(),
  reference: text().notNull().unique(),
  user_id: text().notNull().references(() => users.id),
  operator: text().notNull(),
  amount: bigint({ mode: 'number' }).notNull(),
  currency: text().notNull().default("XOF"),
  target_account: text().notNull(),
  provider_tx_ref: text().notNull(),
  proof_image_data: text().default(""),
  proof_filename: text().default(""),
  status: text().notNull().default("EN_ATTENTE"),
  verification_notes: text().default(""),
  reviewed_by_admin_id: text().default(""),
  credited_tx_id: text().default(""),
  credited_at: text().default(""),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const withdrawal_requests = pgTable('withdrawal_requests', {
  id: text().primaryKey(),
  reference: text().notNull().unique(),
  idempotency_key: text().notNull().unique(),
  user_id: text().notNull().references(() => users.id),
  operator: text().notNull(),
  destination_phone: text().notNull(),
  amount: bigint({ mode: 'number' }).notNull(),
  fee: bigint({ mode: 'number' }).notNull().default(0),
  net_amount: bigint({ mode: 'number' }).notNull(),
  status: text().notNull().default("EN_ATTENTE"),
  payout_reference: text().default(""),
  review_notes: text().default(""),
  reviewed_by_admin_id: text().default(""),
  paid_at: text().default(""),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const balance_operations = pgTable('balance_operations', {
  id: text().primaryKey(),
  reference: text().notNull().unique(),
  user_id: text().notNull().references(() => users.id),
  direction: text().notNull(),
  fund_category: text().notNull(),
  environment: text().notNull().default("production"),
  amount: bigint({ mode: 'number' }).notNull(),
  balance_before: bigint({ mode: 'number' }).notNull().default(0),
  balance_after: bigint({ mode: 'number' }).notNull().default(0),
  reason: text().notNull(),
  requires_dual_approval: integer().notNull().default(0),
  status: text().notNull().default("EXECUTED"),
  reversal_of_id: text().default(""),
  requested_by_admin_id: text().notNull(),
  approved_by_admin_id: text().default(""),
  created_at: text().notNull(),
  resolved_at: text().default(""),
});

export const admin_marketplace_offers = pgTable('admin_marketplace_offers', {
  id: text().primaryKey(),
  category: text().notNull(),
  title: text().notNull(),
  operator: text().default(""),
  price: bigint({ mode: 'number' }).notNull().default(0),
  image_url: text().default(""),
  description: text().notNull().default(""),
  features_json: text().default("[]"),
  status: text().notNull().default("ACTIVE"),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});
