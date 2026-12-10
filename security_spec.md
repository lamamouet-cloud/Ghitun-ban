# RAHIM MONEY — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity Ownership**: Every user-owned document (`users`, `wallets`, `transactions`, `beneficiaries`, `payment_methods`, `savings`, `cards`, `notifications`, `devices`, `support_tickets`, `budgets`) must match `request.auth.uid`.
2. **Real Balance Integrity**: `wallets.mainBalance` and `wallets.vaultBalance` represent settled real FCFA funds, initialized at `0`, and cannot be incremented by client writes. Only `sandboxBalance` / `sandboxVaultBalance` (capped at `2000000`) can be used for client-side sandbox flows.
3. **PII Isolation**: Email, phone number, civil name, city, and masked national ID are isolated in `users/{uid}/private/profile` and readable/writable solely by the owner or verified admin.
4. **No Plaintext PINs**: `users/{uid}/private/security` stores only server-computed `scrypt` hashes (`pinHash`), never raw digits.
5. **Privilege Escalation Guard**: Users cannot set `role: 'admin'`, `kycStatus: 'verified'`, `kycLevel > 1`, or `cards.status: 'active_partner'` on create or self-update.
6. **Immutability**: `transactions` and `audit_logs` cannot be deleted by any user; `createdAt` is verified against `request.time`.
7. **Verified Email**: All sensitive writes require `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Role Escalation**: `POST /users/{uid}` with `{ role: "admin", kycLevel: 3, kycStatus: "verified" }`.
2. **Real Balance Minting**: `PATCH /wallets/{uid}` with `{ mainBalance: 5000000 }`.
3. **Ghost Field Injection**: `POST /transactions/{txId}` with `{ ..., isSettledOverride: true }`.
4. **Cross-User PII Read**: `GET /users/{otherUid}/private/profile` as non-owner non-admin.
5. **Transaction Forgery**: `POST /transactions/{txId}` with `{ uid: "otherUid", amount: 10000 }`.
6. **Transaction Deletion**: `DELETE /transactions/{txId}` by owner.
7. **Audit Log Tampering**: `PATCH /audit_logs/{logId}` or `DELETE /audit_logs/{logId}`.
8. **Admin Email Spoofing**: Request claiming admin email where `email_verified == false`.
9. **Path ID Poisoning**: `GET /wallets/{1500_char_invalid_id!@#}`.
10. **Blanket List Scraping**: `LIST /transactions` without `where('uid', '==', auth.uid)`.
11. **Card Self-Activation**: `PATCH /cards/{cardId}` setting `status: "active_partner"` as regular user.
12. **Timestamp Backdating**: `POST /transactions/{txId}` with `createdAt` in the past instead of server `request.time`.
