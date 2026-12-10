export type KycStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type AccountStatus = 'active' | 'suspended';
export type EnvironmentMode = 'production' | 'sandbox';
export type TxType =
  | 'transfer'
  | 'payment'
  | 'vault_deposit'
  | 'vault_withdraw'
  | 'pispi'
  | 'gift'
  | 'airtime'
  | 'internet'
  | 'bill'
  | 'insurance'
  | 'card_payment'
  | 'card_topup'
  | 'deposit'
  | 'withdrawal'
  | 'admin_adjustment'
  | 'admin_reversal';

export type TxStatus = 'awaiting_provider' | 'sandbox_settled' | 'completed' | 'failed' | 'rejected';

export interface UserAccount {
  uid: string;
  rahimId?: string;
  displayName: string;
  rahimTag: string;
  kycLevel: number;
  kycStatus: KycStatus;
  serverKycStatus?: 'VERIFIE' | 'EN_ATTENTE' | 'REFUSE' | 'EXAMEN_MANUEL';
  accountStatus: AccountStatus;
  referralCode: string;
  referredBy?: string | null;
  role: 'user' | 'admin';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateProfile {
  uid: string;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  city: string;
  country: string;
  idType: 'none' | 'cni_ci' | 'passeport' | 'attestation' | 'carte_consulaire';
  idNumberMasked?: string;
  birthDate?: string;
  updatedAt?: unknown;
}

export interface UserPrivateSecurity {
  uid: string;
  pinHash: string;
  pinLength: number;
  failedPinAttempts: number;
  lockedUntil: number;
  phoneVerified: boolean;
  twoFactorEnabled: boolean;
  biometricEnabled?: boolean;
  biometricCredentialId?: string;
  photoLockEnabled?: boolean;
  photoLockData?: string;
  updatedAt?: unknown;
}

export interface WalletDoc {
  uid: string;
  mainBalance: number;
  vaultBalance: number;
  sandboxBalance: number;
  sandboxVaultBalance: number;
  currency: 'XOF';
  totalCredited: number;
  totalDebited: number;
  dailySpent: number;
  monthlySpent: number;
  dailyLimit: number;
  monthlyLimit: number;
  status: 'active' | 'frozen';
  updatedAt?: unknown;
}

export interface TransactionDoc {
  id: string;
  uid: string;
  type: TxType;
  channel: string;
  environment: EnvironmentMode;
  direction: 'debit' | 'credit' | 'internal';
  amount: number;
  fee: number;
  totalAmount: number;
  currency: 'XOF';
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
  createdAt?: unknown;
}

export interface BeneficiaryDoc {
  id: string;
  uid: string;
  name: string;
  phone?: string;
  iban?: string;
  bankName?: string;
  rahimTag?: string;
  channel: 'rahim' | 'mobile_money' | 'bank' | 'pispi';
  isFavorite: boolean;
  createdAt?: unknown;
}

export interface PaymentMethodDoc {
  id: string;
  uid: string;
  type: 'uemoa_bank' | 'mobile_money';
  institutionName: string;
  institutionCode?: string;
  accountMasked: string;
  iban?: string;
  status: 'pending_partner' | 'linked_sandbox' | 'verified';
  createdAt?: unknown;
}

export interface SavingsGoalDoc {
  id: string;
  uid: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  environment: EnvironmentMode;
  scheduleFrequency: 'none' | 'daily' | 'weekly' | 'monthly';
  scheduleAmount: number;
  nextRunDate?: string;
  status: 'active' | 'completed' | 'paused';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VirtualCardDoc {
  id: string;
  uid: string;
  cardType: 'virtual_uemoa_visa' | 'virtual_mastercard';
  partnerBank: string;
  status: 'kyc_required' | 'awaiting_issuer' | 'active_partner' | 'suspended' | 'disabled';
  maskedPan: string;
  issuerCardToken?: string;
  expiryLabel: string;
  cardBalance: number;
  sandboxCardBalance: number;
  dailyLimit: number;
  monthlyLimit: number;
  isFrozen: boolean;
  kycVerified: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserIbanDoc {
  id: string;
  uid: string;
  iban: string;
  bic: string;
  bankCode: string;
  bankName: string;
  accountHolder: string;
  status: 'PENDING_VERIFICATION' | 'VERIFIED' | 'SUSPENDED';
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PispiProfileDoc {
  uid: string;
  pispiId: string;
  primaryAlias: string;
  aliasType: string;
  participantCode: string;
  participantName: string;
  enrollmentStatus: 'SANDBOX_ACTIVE' | 'AWAITING_BCEAO_ACTIVATION' | 'ACTIVE';
}

export interface PispiRequestDoc {
  id: string;
  requesterUid: string;
  requesterName: string;
  requesterAlias: string;
  payerAlias: string;
  payerName: string;
  amount: number;
  motif: string;
  environment: EnvironmentMode;
  status: 'PENDING' | 'PAID' | 'DECLINED' | 'CANCELLED' | 'AWAITING_PROVIDER';
  reference: string;
  txReference?: string;
  createdAt: string;
}

export interface UserLoginLogDoc {
  id: string;
  ipAddress: string;
  deviceName: string;
  success: boolean;
  suspicious: boolean;
  failureReason?: string;
  createdAt: string;
}

export interface UserSessionDoc {
  id: string;
  ipAddress: string;
  userAgent: string;
  expiresAt: number;
  revoked: boolean;
  createdAt: string;
  isCurrent?: boolean;
}

export interface NotificationDoc {
  id: string;
  uid: string;
  title: string;
  body: string;
  category: 'security' | 'transaction' | 'budget' | 'promo' | 'system';
  isRead: boolean;
  createdAt?: unknown;
}

export interface ReferralDoc {
  id: string;
  referrerUid?: string;
  referredUid: string;
  referralCode: string;
  promoCode?: string;
  bonusAmount: number;
  status: 'pending_verification' | 'qualified' | 'rejected_fraud';
  fraudCheckPassed: boolean;
  createdAt?: unknown;
}

export interface DeviceDoc {
  id: string;
  uid: string;
  deviceName: string;
  platform: string;
  browser: string;
  ipHash?: string;
  trusted: boolean;
  lastActiveAt?: unknown;
  createdAt?: unknown;
}

export interface SupportTicketDoc {
  id: string;
  uid: string;
  subject: string;
  category: 'transfer' | 'kyc' | 'card' | 'pispi' | 'fraud' | 'other';
  message: string;
  priority: 'normal' | 'high' | 'urgent';
  status: 'open' | 'in_review' | 'resolved' | 'closed';
  adminResponse?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BudgetDoc {
  uid: string;
  monthlyLimit: number;
  alertThresholdPct: number;
  updatedAt?: unknown;
}

export interface AuditLogDoc {
  id: string;
  actorUid: string;
  actorRole: 'user' | 'admin';
  action: string;
  targetCollection: string;
  targetId: string;
  details: string;
  severity: 'info' | 'warning' | 'critical';
  createdAt?: unknown;
}

export interface SystemConfigDoc {
  id: string;
  transferFeePct: number;
  pispiFeeFixed: number;
  billFeeFixed: number;
  kyc1Limit: number;
  kyc2Limit: number;
  kyc3Limit: number;
  activePromoCode: string;
  activePromoBonus: number;
  updatedBy: string;
  updatedAt?: unknown;
}

export type DepositOperator = 'ORANGE_MONEY' | 'WAVE';
export type DepositStatus = 'EN_ATTENTE' | 'EN_VERIFICATION' | 'VALIDE' | 'REFUSE';

export type WithdrawalOperator = 'ORANGE_MONEY' | 'WAVE' | 'MTN_MOMO' | 'MOOV_MONEY';
export type WithdrawalStatus = 'EN_ATTENTE' | 'EN_VERIFICATION' | 'PAYE' | 'REFUSE';

export interface DepositRequestDoc {
  id: string;
  reference: string;
  operator: DepositOperator;
  amount: number;
  currency: 'XOF';
  targetAccount: string;
  providerTxRef: string;
  proofFilename?: string;
  status: DepositStatus;
  verificationNotes?: string;
  creditedTxId?: string;
  creditedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WithdrawalRequestDoc {
  id: string;
  reference: string;
  operator: WithdrawalOperator;
  destinationPhone: string;
  amount: number;
  fee: number;
  netAmount: number;
  status: WithdrawalStatus;
  payoutReference?: string;
  reviewNotes?: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OperatorChannelConnectorDoc {
  operator: DepositOperator;
  displayName: string;
  apiActivated: boolean;
  missingCredentials: string[];
  modeLabel: string;
  manualChannel: {
    active: boolean;
    targetLabel: string;
    receiverAccount: string;
    complianceWarning?: string;
  };
}

export interface DepositChannelsDoc {
  orangeMoney: OperatorChannelConnectorDoc;
  wave: OperatorChannelConnectorDoc;
  orangeMoneyReceiver: string;
  wavePaymentUrl: string;
  waveLinkVerified: boolean;
}

export interface InsuranceOptionDoc {
  id: string;
  family: string;
  subOption: string;
  title: string;
  description: string;
  monthlyPremium: number;
  coverageAmount: number;
}

export interface InsuranceRequestDoc {
  id: string;
  reference: string;
  optionId: string;
  family: string;
  subOption: string;
  title: string;
  monthlyPremium: number;
  beneficiaryDetails: string;
  assetDetails: string;
  phone: string;
  status: 'EN_ATTENTE' | 'EN_EXAMEN' | 'VALIDE' | 'REFUSE' | string;
  adminNotes: string;
  createdAt: string;
}

export interface CreditOptionDoc {
  id: string;
  title: string;
  minAmount: number;
  maxAmount: number;
  durationMonths: number;
  interestRatePct: number;
  description: string;
}

export interface CreditRequestDoc {
  id: string;
  reference: string;
  optionId: string;
  amount: number;
  durationMonths: number;
  invoiceNumber: string;
  idNumber: string;
  whatsappPhone: string;
  personalPhone: string;
  email: string;
  purpose: string;
  status: 'EN_ATTENTE' | 'EN_EXAMEN' | 'VALIDE' | 'REFUSE' | string;
  adminNotes: string;
  createdAt: string;
}

export interface MarketplaceCategoryDoc {
  id: string;
  name: string;
  description: string;
}

export interface MarketplaceProductDoc {
  id: string;
  reference: string;
  sellerUserId: string;
  sellerName: string;
  categoryId: string;
  categoryName: string;
  title: string;
  price: number;
  description: string;
  images: string[];
  sellerPhone: string;
  sellerWhatsapp: string;
  status: 'EN_ATTENTE' | 'VALIDE' | 'REFUSE' | string;
  adminNotes: string;
  createdAt: string;
}

export type AppSection =
  | 'home'
  | 'topup'
  | 'transfer'
  | 'payments'
  | 'vault'
  | 'gifts'
  | 'cards'
  | 'insurance'
  | 'credit'
  | 'sales'
  | 'pispi'
  | 'more'
  | 'bank'
  | 'expenses'
  | 'history'
  | 'airtime'
  | 'internet'
  | 'bills'
  | 'support'
  | 'settings'
  | 'share'
  | 'admin';
