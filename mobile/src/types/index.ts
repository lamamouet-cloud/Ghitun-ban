export type KycStatus = 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface User {
  uid: string;
  phone: string; // Format ivoirien e.g. +2250712345678
  firstName: string;
  lastName: string;
  rahimTag: string; // e.g. @amadou.k
  kycLevel: 1 | 2;
  kycStatus: KycStatus;
  createdAt: string;
  lastLoginAt: string;
}

export interface Wallet {
  balance: number; // Toujours 0 FCFA par défaut (NO MOCK)
  vaultBalance: number;
  currency: 'XOF';
  dailySpent: number;
  monthlySpent: number;
  dailyLimit: number; // 200 000 FCFA (Niveau 1) ou 2 000 000 FCFA (Niveau 2)
  monthlyLimit: number; // 1 000 000 FCFA (Niveau 1) ou 10 000 000 FCFA (Niveau 2)
  status: 'ACTIVE' | 'FROZEN';
  updatedAt: string;
}

export type TransactionType =
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'BILL_PAYMENT'
  | 'AIRTIME_PURCHASE'
  | 'VAULT_DEPOSIT'
  | 'VAULT_WITHDRAW'
  | 'DEPOSIT_MOBILE_MONEY'
  | 'WITHDRAWAL_MOBILE_MONEY';

export type TransactionStatus = 'COMPLETED' | 'PENDING' | 'FAILED' | 'REJECTED';

export interface Transaction {
  id: string;
  reference: string;
  type: TransactionType;
  amount: number;
  fee: number; // Exactement 1% pour les transferts
  totalAmount: number;
  currency: 'XOF';
  recipientPhone?: string;
  recipientName: string;
  senderPhone?: string;
  senderName?: string;
  description: string;
  category: 'Transfert' | 'Facture' | 'Télécom' | 'Épargne' | 'Dépôt' | 'Retrait';
  status: TransactionStatus;
  timestamp: string; // new Date().toISOString()
  receiptSignature: string;
}

export interface VaultGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string;
  status: 'ACTIVE' | 'LOCKED' | 'COMPLETED';
  createdAt: string;
}

export interface VirtualCard {
  id: string;
  cardHolder: string;
  maskedPan: string; // e.g. "•••• •••• •••• 4219"
  panEncrypted: string; // Chiffré, révélé uniquement après FaceID / TouchID
  expiryDate: string; // MM/YY
  cvvEncrypted: string;
  balance: number;
  isFrozen: boolean;
  brand: 'VISA' | 'MASTERCARD';
  dailyLimit: number;
  monthlyLimit: number;
  createdAt: string;
}

export type IvorianOperator = 'ORANGE' | 'MTN' | 'MOOV';

export interface AirtimePackage {
  id: string;
  operator: IvorianOperator;
  name: string;
  price: number;
  dataAllowance?: string;
  callMinutes?: string;
  validityDays: number;
}

export interface BillProvider {
  id: 'CIE' | 'SODECI' | 'CANAL_PLUS' | 'STARTIMES';
  name: string;
  fieldLabel: string; // e.g. "Numéro de compteur" ou "Numéro d'abonné"
  placeholder: string;
}

export interface KYCDocument {
  idType: 'CNI_CI' | 'PASSEPORT' | 'ATTESTATION_IDENTITE';
  documentNumber: string;
  frontUri?: string;
  backUri?: string;
  selfieUri?: string;
  submittedAt: string;
  status: KycStatus;
}

export interface UserPreferences {
  biometricsEnabled: boolean;
  hideBalance: boolean;
  themeMode: 'system' | 'light' | 'dark';
}
