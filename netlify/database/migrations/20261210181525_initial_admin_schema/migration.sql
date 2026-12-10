CREATE TABLE "admin_bootstrap_challenges" (
	"token_hash" text PRIMARY KEY,
	"username" text NOT NULL,
	"email" text NOT NULL,
	"full_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"totp_secret" text NOT NULL,
	"expires_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_login_logs" (
	"id" text PRIMARY KEY,
	"admin_id" text DEFAULT '',
	"username_attempted" text NOT NULL,
	"ip_address" text DEFAULT '' NOT NULL,
	"user_agent" text DEFAULT '' NOT NULL,
	"success" integer DEFAULT 0 NOT NULL,
	"failure_reason" text DEFAULT '',
	"suspicious" integer DEFAULT 0 NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_marketplace_offers" (
	"id" text PRIMARY KEY,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"operator" text DEFAULT '',
	"price" bigint DEFAULT 0 NOT NULL,
	"image_url" text DEFAULT '',
	"description" text DEFAULT '' NOT NULL,
	"features_json" text DEFAULT '[]',
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_sessions" (
	"id" text PRIMARY KEY,
	"admin_id" text NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"ip_address" text DEFAULT '' NOT NULL,
	"user_agent" text DEFAULT '' NOT NULL,
	"expires_at" bigint NOT NULL,
	"revoked" integer DEFAULT 0 NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" text PRIMARY KEY,
	"username" text NOT NULL UNIQUE,
	"email" text NOT NULL UNIQUE,
	"full_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text NOT NULL,
	"responsibilities" text DEFAULT '' NOT NULL,
	"totp_secret" text NOT NULL,
	"totp_enabled" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" bigint DEFAULT 0 NOT NULL,
	"last_login_at" text DEFAULT '',
	"created_by" text NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" text PRIMARY KEY,
	"actor_type" text NOT NULL,
	"actor_id" text NOT NULL,
	"actor_label" text NOT NULL,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"details" text NOT NULL,
	"severity" text DEFAULT 'INFO' NOT NULL,
	"ip_address" text DEFAULT '',
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "balance_operations" (
	"id" text PRIMARY KEY,
	"reference" text NOT NULL UNIQUE,
	"user_id" text NOT NULL,
	"direction" text NOT NULL,
	"fund_category" text NOT NULL,
	"environment" text DEFAULT 'production' NOT NULL,
	"amount" bigint NOT NULL,
	"balance_before" bigint DEFAULT 0 NOT NULL,
	"balance_after" bigint DEFAULT 0 NOT NULL,
	"reason" text NOT NULL,
	"requires_dual_approval" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'EXECUTED' NOT NULL,
	"reversal_of_id" text DEFAULT '',
	"requested_by_admin_id" text NOT NULL,
	"approved_by_admin_id" text DEFAULT '',
	"created_at" text NOT NULL,
	"resolved_at" text DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE "beneficiaries" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"phone" text DEFAULT '',
	"iban" text DEFAULT '',
	"bank_name" text DEFAULT '',
	"rahim_tag" text DEFAULT '',
	"channel" text NOT NULL,
	"is_favorite" integer DEFAULT 0 NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "budgets" (
	"user_id" text PRIMARY KEY,
	"monthly_limit" bigint DEFAULT 300000 NOT NULL,
	"alert_threshold_pct" integer DEFAULT 80 NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "config_history" (
	"id" text PRIMARY KEY,
	"changed_by_admin_id" text NOT NULL,
	"changed_by_username" text NOT NULL,
	"changes_json" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deletion_requests" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"ledger_retained" integer DEFAULT 1 NOT NULL,
	"processed_by_admin_id" text DEFAULT '',
	"notes" text DEFAULT '',
	"created_at" text NOT NULL,
	"processed_at" text DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE "deposit_requests" (
	"id" text PRIMARY KEY,
	"reference" text NOT NULL UNIQUE,
	"user_id" text NOT NULL,
	"operator" text NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'XOF' NOT NULL,
	"target_account" text NOT NULL,
	"provider_tx_ref" text NOT NULL,
	"proof_image_data" text DEFAULT '',
	"proof_filename" text DEFAULT '',
	"status" text DEFAULT 'EN_ATTENTE' NOT NULL,
	"verification_notes" text DEFAULT '',
	"reviewed_by_admin_id" text DEFAULT '',
	"credited_tx_id" text DEFAULT '',
	"credited_at" text DEFAULT '',
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "financial_adjustments" (
	"id" text PRIMARY KEY,
	"target_user_id" text NOT NULL,
	"adjustment_type" text NOT NULL,
	"amount" bigint NOT NULL,
	"reason" text NOT NULL,
	"reference" text NOT NULL UNIQUE,
	"status" text DEFAULT 'PENDING_SECOND_APPROVAL' NOT NULL,
	"requested_by_admin_id" text NOT NULL,
	"approved_by_admin_id" text DEFAULT '',
	"created_at" text NOT NULL,
	"resolved_at" text DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE "iban_history" (
	"id" text PRIMARY KEY,
	"iban_id" text NOT NULL,
	"user_id" text NOT NULL,
	"action" text NOT NULL,
	"previous_iban" text DEFAULT '',
	"new_iban" text DEFAULT '',
	"previous_status" text DEFAULT '',
	"new_status" text DEFAULT '',
	"reason" text NOT NULL,
	"actor_admin_id" text NOT NULL,
	"actor_username" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kyc_verifications" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"rahim_id" text NOT NULL,
	"phone_otp_verified" integer DEFAULT 0 NOT NULL,
	"personal_info_valid" integer DEFAULT 0 NOT NULL,
	"duplicate_check_passed" integer DEFAULT 1 NOT NULL,
	"document_type" text DEFAULT 'none' NOT NULL,
	"document_number_hash" text DEFAULT '',
	"document_number_masked" text DEFAULT '',
	"partner_kyc_status" text DEFAULT 'NOT_SUBMITTED' NOT NULL,
	"inconsistencies_json" text DEFAULT '[]' NOT NULL,
	"risk_score" integer DEFAULT 20 NOT NULL,
	"decision" text DEFAULT 'EN_ATTENTE' NOT NULL,
	"reviewed_by_admin_id" text DEFAULT '',
	"review_notes" text DEFAULT '',
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" text PRIMARY KEY,
	"tx_ref" text NOT NULL,
	"wallet_user_id" text NOT NULL,
	"account_code" text NOT NULL,
	"entry_type" text NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'XOF' NOT NULL,
	"description" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"category" text DEFAULT 'system' NOT NULL,
	"is_read" integer DEFAULT 0 NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_methods" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"institution_name" text NOT NULL,
	"institution_code" text DEFAULT '',
	"account_masked" text NOT NULL,
	"iban" text DEFAULT '',
	"status" text DEFAULT 'pending_partner' NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pispi_profiles" (
	"user_id" text PRIMARY KEY,
	"pispi_id" text NOT NULL UNIQUE,
	"primary_alias" text NOT NULL,
	"alias_type" text DEFAULT 'SHID' NOT NULL,
	"participant_code" text DEFAULT 'RAHIMCI' NOT NULL,
	"participant_name" text DEFAULT 'RAHIM MONEY UEMOA' NOT NULL,
	"enrollment_status" text DEFAULT 'SANDBOX_ACTIVE' NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pispi_requests" (
	"id" text PRIMARY KEY,
	"requester_user_id" text NOT NULL,
	"requester_name" text NOT NULL,
	"requester_alias" text NOT NULL,
	"payer_alias" text NOT NULL,
	"payer_name" text DEFAULT '' NOT NULL,
	"amount" bigint NOT NULL,
	"motif" text DEFAULT '' NOT NULL,
	"environment" text DEFAULT 'sandbox' NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"reference" text NOT NULL UNIQUE,
	"tx_reference" text DEFAULT '',
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "referrals" (
	"id" text PRIMARY KEY,
	"referrer_user_id" text DEFAULT '',
	"referred_user_id" text NOT NULL,
	"referral_code" text NOT NULL,
	"promo_code" text DEFAULT '',
	"bonus_amount" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending_verification' NOT NULL,
	"fraud_check_passed" integer DEFAULT 0 NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "savings_goals" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"target_amount" bigint NOT NULL,
	"current_amount" bigint DEFAULT 0 NOT NULL,
	"environment" text DEFAULT 'sandbox' NOT NULL,
	"schedule_frequency" text DEFAULT 'none' NOT NULL,
	"schedule_amount" bigint DEFAULT 0 NOT NULL,
	"next_run_date" text DEFAULT '',
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_tickets" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"user_rahim_id" text DEFAULT '' NOT NULL,
	"subject" text NOT NULL,
	"category" text NOT NULL,
	"message" text NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"assigned_admin_id" text DEFAULT '',
	"admin_response" text DEFAULT '',
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_configs" (
	"id" text PRIMARY KEY,
	"transfer_fee_pct" real DEFAULT 1 NOT NULL,
	"pispi_fee_fixed" bigint DEFAULT 150 NOT NULL,
	"bill_fee_fixed" bigint DEFAULT 100 NOT NULL,
	"daily_transfer_limit" bigint DEFAULT 200000 NOT NULL,
	"monthly_transfer_limit" bigint DEFAULT 1000000 NOT NULL,
	"withdrawal_limit" bigint DEFAULT 500000 NOT NULL,
	"payment_limit" bigint DEFAULT 500000 NOT NULL,
	"auto_kyc_max_risk_score" integer DEFAULT 30 NOT NULL,
	"service_status_json" text DEFAULT '{}' NOT NULL,
	"orange_money_receiver" text DEFAULT '+225 0712629007' NOT NULL,
	"wave_payment_url" text DEFAULT 'https://pay.wave.com/m/M_ci_AZuHMwU5nfB4/c/ci/' NOT NULL,
	"wave_link_verified" integer DEFAULT 0 NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" text PRIMARY KEY,
	"reference" text NOT NULL UNIQUE,
	"idempotency_key" text NOT NULL UNIQUE,
	"user_id" text NOT NULL,
	"tx_type" text NOT NULL,
	"channel" text NOT NULL,
	"environment" text DEFAULT 'production' NOT NULL,
	"direction" text NOT NULL,
	"amount" bigint NOT NULL,
	"fee" bigint DEFAULT 0 NOT NULL,
	"total_amount" bigint NOT NULL,
	"currency" text DEFAULT 'XOF' NOT NULL,
	"status" text NOT NULL,
	"provider_status" text NOT NULL,
	"provider_name" text NOT NULL,
	"recipient_name" text NOT NULL,
	"recipient_identifier" text NOT NULL,
	"description" text NOT NULL,
	"category" text DEFAULT 'Transferts' NOT NULL,
	"flagged_suspicious" integer DEFAULT 0 NOT NULL,
	"flag_reason" text DEFAULT '',
	"reviewed_by" text DEFAULT '',
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_auth" (
	"user_id" text PRIMARY KEY,
	"email" text NOT NULL UNIQUE,
	"password_hash" text NOT NULL,
	"pin_hash" text DEFAULT '' NOT NULL,
	"pin_length" integer DEFAULT 0 NOT NULL,
	"failed_pin_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" bigint DEFAULT 0 NOT NULL,
	"phone_verified" integer DEFAULT 0 NOT NULL,
	"two_factor_enabled" integer DEFAULT 1 NOT NULL,
	"referral_code" text DEFAULT '' NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_devices" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"device_name" text NOT NULL,
	"platform" text NOT NULL,
	"browser" text NOT NULL,
	"ip_address" text DEFAULT '',
	"trusted" integer DEFAULT 1 NOT NULL,
	"last_active_at" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_ibans" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"iban" text NOT NULL UNIQUE,
	"bic" text DEFAULT '' NOT NULL,
	"bank_code" text DEFAULT '' NOT NULL,
	"bank_name" text NOT NULL,
	"account_holder" text NOT NULL,
	"status" text DEFAULT 'PENDING_VERIFICATION' NOT NULL,
	"assigned_by_admin_id" text DEFAULT '',
	"notes" text DEFAULT '',
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_login_logs" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"email" text NOT NULL,
	"ip_address" text DEFAULT '' NOT NULL,
	"device_name" text DEFAULT '' NOT NULL,
	"success" integer DEFAULT 1 NOT NULL,
	"suspicious" integer DEFAULT 0 NOT NULL,
	"failure_reason" text DEFAULT '',
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"ip_address" text DEFAULT '' NOT NULL,
	"user_agent" text DEFAULT '' NOT NULL,
	"expires_at" bigint NOT NULL,
	"revoked" integer DEFAULT 0 NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY,
	"rahim_id" text NOT NULL UNIQUE,
	"firebase_uid" text UNIQUE,
	"rahim_tag" text NOT NULL UNIQUE,
	"first_name" text DEFAULT '' NOT NULL,
	"last_name" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '',
	"email" text DEFAULT '',
	"city" text DEFAULT 'Abidjan' NOT NULL,
	"country" text DEFAULT 'Côte d''Ivoire' NOT NULL,
	"date_of_birth" text DEFAULT '',
	"kyc_status" text DEFAULT 'EN_ATTENTE' NOT NULL,
	"kyc_level" integer DEFAULT 1 NOT NULL,
	"account_status" text DEFAULT 'ACTIVE' NOT NULL,
	"risk_score" integer DEFAULT 15 NOT NULL,
	"last_login_at" text,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "virtual_cards" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"card_type" text NOT NULL,
	"partner_bank" text NOT NULL,
	"status" text DEFAULT 'kyc_required' NOT NULL,
	"masked_pan" text DEFAULT '•••• •••• •••• ----' NOT NULL,
	"issuer_card_token" text DEFAULT '' NOT NULL,
	"expiry_label" text DEFAULT 'En attente' NOT NULL,
	"card_balance" bigint DEFAULT 0 NOT NULL,
	"sandbox_card_balance" bigint DEFAULT 0 NOT NULL,
	"daily_limit" bigint DEFAULT 250000 NOT NULL,
	"monthly_limit" bigint DEFAULT 1500000 NOT NULL,
	"is_frozen" integer DEFAULT 0 NOT NULL,
	"kyc_verified" integer DEFAULT 0 NOT NULL,
	"issued_by_admin_id" text DEFAULT '',
	"notes" text DEFAULT '',
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"user_id" text PRIMARY KEY,
	"available_balance" bigint DEFAULT 0 NOT NULL,
	"vault_balance" bigint DEFAULT 0 NOT NULL,
	"sandbox_balance" bigint DEFAULT 0 NOT NULL,
	"sandbox_vault_balance" bigint DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'XOF' NOT NULL,
	"daily_limit" bigint DEFAULT 200000 NOT NULL,
	"monthly_limit" bigint DEFAULT 1000000 NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "withdrawal_requests" (
	"id" text PRIMARY KEY,
	"reference" text NOT NULL UNIQUE,
	"idempotency_key" text NOT NULL UNIQUE,
	"user_id" text NOT NULL,
	"operator" text NOT NULL,
	"destination_phone" text NOT NULL,
	"amount" bigint NOT NULL,
	"fee" bigint DEFAULT 0 NOT NULL,
	"net_amount" bigint NOT NULL,
	"status" text DEFAULT 'EN_ATTENTE' NOT NULL,
	"payout_reference" text DEFAULT '',
	"review_notes" text DEFAULT '',
	"reviewed_by_admin_id" text DEFAULT '',
	"paid_at" text DEFAULT '',
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_id_admin_users_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admin_users"("id");--> statement-breakpoint
ALTER TABLE "balance_operations" ADD CONSTRAINT "balance_operations_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "beneficiaries" ADD CONSTRAINT "beneficiaries_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "deposit_requests" ADD CONSTRAINT "deposit_requests_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "pispi_profiles" ADD CONSTRAINT "pispi_profiles_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "pispi_requests" ADD CONSTRAINT "pispi_requests_requester_user_id_users_id_fkey" FOREIGN KEY ("requester_user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referred_user_id_users_id_fkey" FOREIGN KEY ("referred_user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "user_auth" ADD CONSTRAINT "user_auth_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "user_ibans" ADD CONSTRAINT "user_ibans_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "virtual_cards" ADD CONSTRAINT "virtual_cards_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "withdrawal_requests" ADD CONSTRAINT "withdrawal_requests_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
INSERT INTO "system_configs" ("id", "service_status_json", "updated_at")
VALUES ('active', '{"transfers":true,"pispi":true,"bills":true,"vault":true,"cards":true}',
        to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
ON CONFLICT ("id") DO NOTHING;
