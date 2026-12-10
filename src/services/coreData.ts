import { apiFetch, getUserSessionToken, setUserSessionToken } from './api';
import type {
  BeneficiaryDoc,
  BudgetDoc,
  CreditOptionDoc,
  CreditRequestDoc,
  DepositChannelsDoc,
  DepositOperator,
  DepositRequestDoc,
  DeviceDoc,
  EnvironmentMode,
  InsuranceOptionDoc,
  InsuranceRequestDoc,
  MarketplaceCategoryDoc,
  MarketplaceProductDoc,
  NotificationDoc,
  PaymentMethodDoc,
  PispiProfileDoc,
  PispiRequestDoc,
  ReferralDoc,
  SavingsGoalDoc,
  SupportTicketDoc,
  TransactionDoc,
  TxStatus,
  TxType,
  UserAccount,
  UserIbanDoc,
  UserLoginLogDoc,
  UserPrivateProfile,
  UserPrivateSecurity,
  UserSessionDoc,
  VirtualCardDoc,
  WalletDoc,
  WithdrawalOperator,
  WithdrawalRequestDoc,
} from '../types/rahim';

export interface CoreHydrationPayload {
  dbDriver: 'postgresql' | 'sqlite_preview';
  account: UserAccount;
  profile: UserPrivateProfile;
  security: UserPrivateSecurity;
  wallet: WalletDoc;
  iban: UserIbanDoc | null;
  pispiProfile: PispiProfileDoc | null;
  pispiRequests: PispiRequestDoc[];
  transactions: TransactionDoc[];
  beneficiaries: BeneficiaryDoc[];
  paymentMethods: PaymentMethodDoc[];
  goals: SavingsGoalDoc[];
  cards: VirtualCardDoc[];
  notifications: NotificationDoc[];
  referrals: ReferralDoc[];
  tickets: SupportTicketDoc[];
  budget: BudgetDoc | null;
  devices: DeviceDoc[];
  userSessions: UserSessionDoc[];
  loginLogs: UserLoginLogDoc[];
  depositRequests: DepositRequestDoc[];
  withdrawalRequests: WithdrawalRequestDoc[];
  depositChannels: DepositChannelsDoc;
  insuranceOptions: InsuranceOptionDoc[];
  insuranceRequests: InsuranceRequestDoc[];
  creditOptions: CreditOptionDoc[];
  creditRequests: CreditRequestDoc[];
  salesCategories: MarketplaceCategoryDoc[];
  salesProducts: MarketplaceProductDoc[];
  mySalesProducts: MarketplaceProductDoc[];
}

export interface PispiConnectorStatusPayload {
  environment: EnvironmentMode;
  sandboxReady: boolean;
  productionActivated: boolean;
  missingCredentials: string[];
  protocol: string;
  participantCode: string;
}

export interface PispiResolvedAliasPayload {
  resolved: {
    alias: string;
    aliasType: 'MBNO' | 'IBAN' | 'SHID';
    holderHint: string;
    participantCode: string;
    participantName: string;
    country: string;
    verified: boolean;
    source: 'sandbox_directory' | 'bceao_pispi_directory' | 'awaiting_activation';
  };
  qrPayload: string;
}

const changeListeners = new Set<() => void>();

export function subscribeCoreChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

export function notifyCoreChange() {
  changeListeners.forEach((fn) => fn());
}

export function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function detectDeviceMetadata() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Web';
  const platform = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iPhone / iOS'
      : /Mac/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : 'Linux / Web';

  const browser = /Chrome/i.test(ua)
    ? 'Chrome'
    : /Safari/i.test(ua)
      ? 'Safari'
      : /Firefox/i.test(ua)
        ? 'Firefox'
        : 'Navigateur Web';

  return {
    deviceName: `${platform} (${browser})`,
    platform,
    browser,
  };
}

export interface AuthCodeChallengeResponse {
  requiresCode: boolean;
  challengeId: string;
  codeLength: number;
  verificationCode: string;
  expiresAt: number;
  userId: string;
  rahimId?: string;
  accountHint?: string;
}

export async function registerUserAccount(params: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  city?: string;
}): Promise<AuthCodeChallengeResponse> {
  const dev = detectDeviceMetadata();
  return apiFetch<AuthCodeChallengeResponse>('/api/core/auth/register', {
    method: 'POST',
    body: JSON.stringify({ ...params, ...dev }),
  });
}

export async function loginUserAccount(params: {
  email: string;
  password: string;
}): Promise<AuthCodeChallengeResponse> {
  const dev = detectDeviceMetadata();
  return apiFetch<AuthCodeChallengeResponse>('/api/core/auth/login', {
    method: 'POST',
    body: JSON.stringify({ ...params, ...dev }),
  });
}

export async function verifyUserAuthCode(params: { challengeId: string; code: string }) {
  const dev = detectDeviceMetadata();
  const res = await apiFetch<{ sessionToken: string; userId: string }>('/api/core/auth/code/verify', {
    method: 'POST',
    body: JSON.stringify({ ...params, ...dev }),
  });
  setUserSessionToken(res.sessionToken);
  return res;
}

export async function resendUserAuthCode(challengeId: string) {
  return apiFetch<{ challengeId: string; codeLength: number; verificationCode: string; expiresAt: number }>(
    '/api/core/auth/code/resend',
    {
      method: 'POST',
      body: JSON.stringify({ challengeId }),
    }
  );
}

export async function requestClientPasswordReset(identifier: string) {
  return apiFetch<{
    challengeId: string;
    codeLength: number;
    verificationCode: string;
    expiresAt: number;
    accountHint: string;
  }>('/api/core/auth/forgot-password/request', {
    method: 'POST',
    body: JSON.stringify({ identifier }),
  });
}

export async function confirmClientPasswordReset(params: {
  challengeId: string;
  code: string;
  newPassword: string;
}) {
  return apiFetch<{ ok: boolean }>('/api/core/auth/forgot-password/reset', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function logoutUserAccount() {
  await apiFetch('/api/core/auth/logout', { method: 'POST' }).catch(() => {});
  setUserSessionToken('');
  notifyCoreChange();
}

export async function fetchCoreSnapshot(): Promise<CoreHydrationPayload | null> {
  // Always attempt /api/core/auth/me so HttpOnly session cookies restore seamlessly after page reload
  try {
    return await apiFetch<CoreHydrationPayload>('/api/core/auth/me');
  } catch {
    if (!getUserSessionToken()) return null;
    return null;
  }
}

export async function savePhoneAndPinSetup(params: {
  uid: string;
  phone: string;
  pinHash: string;
  pinLength: number;
  firstName?: string;
  lastName?: string;
  city?: string;
}) {
  await apiFetch('/api/core/onboarding/complete', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
}

export async function activateSandboxTestFunds(_uid: string, amountToAdd = 250000) {
  await apiFetch('/api/core/sandbox/credit', {
    method: 'POST',
    body: JSON.stringify({ amount: amountToAdd }),
  });
  notifyCoreChange();
}

export async function recordFinancialTransaction(params: {
  uid: string;
  type: TxType;
  channel: string;
  environment: EnvironmentMode;
  direction: 'debit' | 'credit' | 'internal';
  amount: number;
  fee: number;
  totalAmount: number;
  status: TxStatus;
  providerStatus: string;
  providerName: string;
  recipientName: string;
  recipientIdentifier: string;
  reference: string;
  idempotencyKey: string;
  description: string;
  category: string;
  flaggedSuspicious: boolean;
  flagReason?: string;
}): Promise<string> {
  const res = await apiFetch<{ id: string }>('/api/core/transactions/record', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res.id;
}

// PI-SPI Helpers
export async function fetchPispiStatus(environment: EnvironmentMode) {
  return apiFetch<PispiConnectorStatusPayload>(`/api/core/pispi/status?env=${environment}`);
}

export async function lookupPispiAlias(alias: string, environment: EnvironmentMode) {
  return apiFetch<PispiResolvedAliasPayload>('/api/core/pispi/alias/lookup', {
    method: 'POST',
    body: JSON.stringify({ alias, environment }),
  });
}

export async function createPispiMoneyRequest(params: {
  payerAlias: string;
  payerName?: string;
  amount: number;
  motif: string;
  environment: EnvironmentMode;
}) {
  const res = await apiFetch<{ id: string; reference: string; status: string }>('/api/core/pispi/requests', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res;
}

export async function respondToPispiRequest(params: {
  requestId: string;
  action: 'PAY' | 'DECLINE' | 'CANCEL';
  pinAssertionToken?: string;
}) {
  const res = await apiFetch<{ ok: boolean; status: string; txReference?: string }>(
    `/api/core/pispi/requests/${encodeURIComponent(params.requestId)}/respond`,
    {
      method: 'POST',
      body: JSON.stringify({ action: params.action, pinAssertionToken: params.pinAssertionToken }),
    }
  );
  notifyCoreChange();
  return res;
}

// Beneficiaries
export async function addBeneficiary(params: {
  uid: string;
  name: string;
  phone?: string;
  iban?: string;
  bankName?: string;
  rahimTag?: string;
  channel: 'rahim' | 'mobile_money' | 'bank' | 'pispi';
  isFavorite?: boolean;
}) {
  const res = await apiFetch<{ id: string }>('/api/core/beneficiaries', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res.id;
}

export async function toggleBeneficiaryFavorite(id: string, isFavorite: boolean) {
  await apiFetch(`/api/core/beneficiaries/${encodeURIComponent(id)}/favorite`, {
    method: 'PATCH',
    body: JSON.stringify({ isFavorite }),
  });
  notifyCoreChange();
}

export async function removeBeneficiary(id: string) {
  await apiFetch(`/api/core/beneficiaries/${encodeURIComponent(id)}`, { method: 'DELETE' });
  notifyCoreChange();
}

// Savings Goals
export async function createVaultGoal(params: {
  uid: string;
  title: string;
  targetAmount: number;
  environment: EnvironmentMode;
  scheduleFrequency: 'none' | 'daily' | 'weekly' | 'monthly';
  scheduleAmount: number;
}) {
  const res = await apiFetch<{ id: string }>('/api/core/savings', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res.id;
}

export async function updateVaultGoalProgress(goalId: string, nextAmount: number, targetAmount: number) {
  await apiFetch(`/api/core/savings/${encodeURIComponent(goalId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ nextAmount, targetAmount }),
  });
  notifyCoreChange();
}

// Payment Methods
export async function linkPaymentMethod(params: {
  uid: string;
  type: 'uemoa_bank' | 'mobile_money';
  institutionName: string;
  institutionCode?: string;
  accountMasked: string;
  iban?: string;
  status: 'pending_partner' | 'linked_sandbox';
}) {
  const res = await apiFetch<{ id: string }>('/api/core/payment-methods', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res.id;
}

export async function unlinkPaymentMethod(id: string) {
  await apiFetch(`/api/core/payment-methods/${encodeURIComponent(id)}`, { method: 'DELETE' });
  notifyCoreChange();
}

// Virtual Cards
export async function requestVirtualCard(params: {
  uid: string;
  cardType: 'virtual_uemoa_visa' | 'virtual_mastercard';
  partnerBank: string;
  kycVerified: boolean;
  dailyLimit: number;
  monthlyLimit: number;
}) {
  const res = await apiFetch<{ id: string }>('/api/core/cards', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res.id;
}

export async function updateCardControls(
  cardId: string,
  patch: { isFrozen?: boolean; dailyLimit?: number; monthlyLimit?: number }
) {
  await apiFetch(`/api/core/cards/${encodeURIComponent(cardId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  notifyCoreChange();
}

export async function topUpVirtualCard(params: {
  cardId: string;
  amount: number;
  environment: EnvironmentMode;
  pinAssertionToken: string;
}) {
  const res = await apiFetch<{ ok: boolean; reference: string; status: string; providerStatus: string }>(
    `/api/core/cards/${encodeURIComponent(params.cardId)}/topup`,
    {
      method: 'POST',
      body: JSON.stringify({
        amount: params.amount,
        environment: params.environment,
        pinAssertionToken: params.pinAssertionToken,
      }),
    }
  );
  notifyCoreChange();
  return res;
}

export async function testSandboxCardPayment(params: {
  cardId: string;
  merchant: string;
  amount: number;
  pinAssertionToken: string;
}) {
  const res = await apiFetch<{ ok: boolean; reference: string }>(
    `/api/core/cards/${encodeURIComponent(params.cardId)}/sandbox-payment`,
    {
      method: 'POST',
      body: JSON.stringify({
        merchant: params.merchant,
        amount: params.amount,
        pinAssertionToken: params.pinAssertionToken,
      }),
    }
  );
  notifyCoreChange();
  return res;
}

// Support, Budget, Limits, Notifications, Sessions & Devices
export async function createSupportTicket(params: {
  uid: string;
  subject: string;
  category: 'transfer' | 'kyc' | 'card' | 'pispi' | 'fraud' | 'other';
  message: string;
  priority: 'normal' | 'high' | 'urgent';
}) {
  const res = await apiFetch<{ id: string }>('/api/core/tickets', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res.id;
}

export async function savePersonalBudget(_uid: string, monthlyLimit: number, alertThresholdPct: number) {
  await apiFetch('/api/core/budget', {
    method: 'PUT',
    body: JSON.stringify({ monthlyLimit, alertThresholdPct }),
  });
  notifyCoreChange();
}

export async function updateCustomWalletLimits(dailyLimit: number, monthlyLimit: number) {
  const res = await apiFetch<{ ok: boolean; dailyLimit: number; monthlyLimit: number }>('/api/core/wallet/limits', {
    method: 'PATCH',
    body: JSON.stringify({ dailyLimit, monthlyLimit }),
  });
  notifyCoreChange();
  return res;
}

export async function submitReferralOrPromo(_uid: string, code: string, isPromo = false) {
  const res = await apiFetch<{ id: string }>('/api/core/referrals', {
    method: 'POST',
    body: JSON.stringify({ code, isPromo }),
  });
  notifyCoreChange();
  return res.id;
}

export async function markNotificationRead(notifId: string) {
  await apiFetch(`/api/core/notifications/${encodeURIComponent(notifId)}/read`, { method: 'POST' });
  notifyCoreChange();
}

export async function markAllNotificationsRead() {
  await apiFetch('/api/core/notifications/read-all', { method: 'POST' });
  notifyCoreChange();
}

export async function lookupRahimDirectory(searchTerm: string) {
  const clean = searchTerm.trim();
  if (!clean) return [];
  const res = await apiFetch<{ results: { ownerUid: string; displayName: string; rahimTag: string }[] }>(
    `/api/core/directory?q=${encodeURIComponent(clean)}`
  );
  return res.results;
}

export async function fetchUserDevices(_uid: string): Promise<DeviceDoc[]> {
  const snap = await fetchCoreSnapshot();
  return snap?.devices || [];
}

export async function revokeUserDevice(deviceId: string) {
  await apiFetch(`/api/core/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' });
  notifyCoreChange();
}

export async function revokeUserSession(sessionId: string) {
  await apiFetch(`/api/core/sessions/${encodeURIComponent(sessionId)}/revoke`, { method: 'POST' });
  notifyCoreChange();
}

export async function submitDepositRequest(params: {
  operator: DepositOperator;
  amount: number;
  providerTxRef: string;
  proofImageData?: string;
  proofFilename?: string;
}) {
  const res = await apiFetch<{ id: string; reference: string; status: string }>('/api/core/deposits', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res;
}

export async function submitWithdrawalRequest(params: {
  operator: WithdrawalOperator;
  destinationPhone: string;
  amount: number;
  idempotencyKey: string;
  pinAssertionToken: string;
}) {
  const res = await apiFetch<{ id: string; reference: string; status: string; deduplicated?: boolean }>(
    '/api/core/withdrawals',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
  notifyCoreChange();
  return res;
}

export async function saveBiometricEnrollment(enabled: boolean, credentialId = '') {
  const res = await apiFetch<{ ok: boolean; biometricEnabled: boolean }>('/api/core/security/biometric', {
    method: 'POST',
    body: JSON.stringify({ enabled, credentialId }),
  });
  notifyCoreChange();
  return res;
}

export async function savePhotoLockEnrollment(enabled: boolean, photoData = '') {
  const res = await apiFetch<{ ok: boolean; photoLockEnabled: boolean }>('/api/core/security/photo-lock', {
    method: 'POST',
    body: JSON.stringify({ enabled, photoData }),
  });
  notifyCoreChange();
  return res;
}

export async function applyForInsurance(params: {
  optionId: string;
  beneficiaryDetails: string;
  assetDetails: string;
  phone: string;
}) {
  const res = await apiFetch<{ id: string; reference: string; status: string }>('/api/core/insurance/apply', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res;
}

export async function applyForCredit(params: {
  optionId: string;
  amount: number;
  durationMonths: number;
  invoiceNumber: string;
  invoicePhotoData: string;
  idNumber: string;
  idPhotoData: string;
  whatsappPhone: string;
  personalPhone: string;
  email: string;
  purpose: string;
}) {
  const res = await apiFetch<{ id: string; reference: string; status: string }>('/api/core/credits/apply', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res;
}

export async function publishMarketplaceProduct(params: {
  categoryId: string;
  title: string;
  price: number;
  description: string;
  images: string[];
  sellerPhone: string;
  sellerWhatsapp: string;
}) {
  const res = await apiFetch<{ id: string; reference: string; status: string }>('/api/core/sales/products', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  notifyCoreChange();
  return res;
}

export async function deleteMyMarketplaceProduct(productId: string) {
  await apiFetch(`/api/core/sales/products/${encodeURIComponent(productId)}`, { method: 'DELETE' });
  notifyCoreChange();
}

