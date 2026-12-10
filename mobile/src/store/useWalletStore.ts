import { create } from 'zustand';
import { APP_CONFIG } from '../constants/config';
import { BiometricsService } from '../services/biometrics';
import { StorageService } from '../services/storage';
import {
  IvorianOperator,
  KYCDocument,
  Transaction,
  User,
  UserPreferences,
  VaultGoal,
  VirtualCard,
  Wallet,
} from '../types';
import { generateReceiptSignature, generateReference, hashPin } from '../utils/security';

interface WalletState {
  user: User | null;
  wallet: Wallet;
  transactions: Transaction[];
  vaultGoals: VaultGoal[];
  virtualCards: VirtualCard[];
  preferences: UserPreferences;
  
  isInitialized: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  hasRegisteredPin: boolean;

  // Actions
  initApp: () => Promise<void>;
  register: (phone: string, firstName: string, lastName: string, pin: string) => Promise<boolean>;
  loginWithPin: (pin: string) => Promise<{ success: boolean; error?: string }>;
  loginWithBiometrics: () => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  toggleHideBalance: () => Promise<void>;
  
  // Financial Operations
  executeTransfer: (params: {
    recipientPhone: string;
    recipientName: string;
    amount: number;
    description?: string;
  }) => Promise<{ success: boolean; transaction?: Transaction; error?: string }>;

  payBill: (params: {
    providerName: string;
    referenceNumber: string;
    amount: number;
  }) => Promise<{ success: boolean; transaction?: Transaction; error?: string }>;

  buyAirtime: (params: {
    operator: IvorianOperator;
    phone: string;
    amount: number;
    bundleName?: string;
  }) => Promise<{ success: boolean; transaction?: Transaction; error?: string }>;

  depositFunds: (params: {
    amount: number;
    operator: IvorianOperator;
    phone: string;
  }) => Promise<{ success: boolean; transaction?: Transaction; error?: string }>;

  // Coffre & Épargne
  createVaultGoal: (name: string, targetAmount: number, deadline: string) => Promise<void>;
  depositToVault: (goalId: string, amount: number) => Promise<{ success: boolean; error?: string }>;
  
  // Cartes Virtuelles
  createVirtualCard: (brand: 'VISA' | 'MASTERCARD') => Promise<VirtualCard>;
  toggleCardFreeze: (cardId: string) => Promise<void>;
  
  // KYC & Préférences
  submitKYC: (doc: KYCDocument) => Promise<void>;
  setBiometricsEnabled: (enabled: boolean) => Promise<void>;
  setThemeMode: (mode: 'system' | 'light' | 'dark') => Promise<void>;
}

const DEFAULT_WALLET: Wallet = {
  balance: 0, // RÈGLE ABSOLUE : ZÉRO DONNÉE FICTIVE
  vaultBalance: 0,
  currency: 'XOF',
  dailySpent: 0,
  monthlySpent: 0,
  dailyLimit: APP_CONFIG.LIMITS.TIER_1.DAILY,
  monthlyLimit: APP_CONFIG.LIMITS.TIER_1.MONTHLY,
  status: 'ACTIVE',
  updatedAt: new Date().toISOString(),
};

const DEFAULT_PREFERENCES: UserPreferences = {
  biometricsEnabled: true,
  hideBalance: false,
  themeMode: 'system',
};

export const useWalletStore = create<WalletState>((set, get) => ({
  user: null,
  wallet: DEFAULT_WALLET,
  transactions: [], // Liste vide par défaut, pas d'historique inventé
  vaultGoals: [],
  virtualCards: [],
  preferences: DEFAULT_PREFERENCES,
  
  isInitialized: false,
  isLoading: true,
  isAuthenticated: false,
  hasRegisteredPin: false,

  initApp: async () => {
    try {
      set({ isLoading: true });
      const [user, wallet, transactions, vaultGoals, virtualCards, preferences, pinData] =
        await Promise.all([
          StorageService.getUser(),
          StorageService.getWallet(),
          StorageService.getTransactions(),
          StorageService.getVaultGoals(),
          StorageService.getVirtualCards(),
          StorageService.getPreferences(),
          StorageService.getPinHash(),
        ]);

      set({
        user,
        wallet: wallet || DEFAULT_WALLET,
        transactions: transactions || [],
        vaultGoals: vaultGoals || [],
        virtualCards: virtualCards || [],
        preferences: preferences || DEFAULT_PREFERENCES,
        hasRegisteredPin: Boolean(pinData.hash && pinData.salt),
        isInitialized: true,
        isLoading: false,
      });
    } catch (err) {
      console.error('Erreur initApp:', err);
      set({ isInitialized: true, isLoading: false });
    }
  },

  register: async (phone: string, firstName: string, lastName: string, pin: string) => {
    try {
      const salt = Math.random().toString(36).substring(2, 12);
      const pinHash = await hashPin(pin, salt);
      await StorageService.savePinHash(pinHash, salt);

      const tagBase = `${firstName.toLowerCase().replace(/[^a-z]/g, '')}.${lastName.toLowerCase().replace(/[^a-z]/g, '')}`;
      const rahimTag = `@${tagBase || 'client'}.${phone.slice(-4)}`;

      const newUser: User = {
        uid: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        phone,
        firstName,
        lastName,
        rahimTag,
        kycLevel: 1,
        kycStatus: 'UNVERIFIED',
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };

      const freshWallet: Wallet = {
        ...DEFAULT_WALLET,
        updatedAt: new Date().toISOString(),
      };

      await Promise.all([
        StorageService.saveUser(newUser),
        StorageService.saveWallet(freshWallet),
        StorageService.saveTransactions([]),
      ]);

      set({
        user: newUser,
        wallet: freshWallet,
        transactions: [],
        hasRegisteredPin: true,
        isAuthenticated: true,
      });

      return true;
    } catch {
      return false;
    }
  },

  loginWithPin: async (pin: string) => {
    try {
      const { hash, salt } = await StorageService.getPinHash();
      if (!hash || !salt) {
        return { success: false, error: 'Aucun code PIN enregistré sur cet appareil.' };
      }

      const candidateHash = await hashPin(pin, salt);
      if (candidateHash !== hash) {
        return { success: false, error: 'Code PIN incorrect.' };
      }

      set({ isAuthenticated: true });
      return { success: true };
    } catch {
      return { success: false, error: 'Erreur lors de la vérification du code PIN.' };
    }
  },

  loginWithBiometrics: async () => {
    try {
      const authenticated = await BiometricsService.authenticate(
        'Connexion sécurisée à RAHIM MONEY'
      );
      if (authenticated) {
        set({ isAuthenticated: true });
        return { success: true };
      }
      return { success: false, error: 'Authentification biométrique annulée ou non reconnue.' };
    } catch {
      return { success: false, error: 'Erreur capteur biométrique.' };
    }
  },

  logout: () => {
    set({ isAuthenticated: false });
  },

  toggleHideBalance: async () => {
    const nextVal = !get().preferences.hideBalance;
    const nextPrefs = { ...get().preferences, hideBalance: nextVal };
    await StorageService.savePreferences(nextPrefs);
    set({ preferences: nextPrefs });
  },

  executeTransfer: async ({ recipientPhone, recipientName, amount, description = 'Transfert d’argent' }) => {
    const { wallet, transactions } = get();

    if (amount < APP_CONFIG.MIN_TRANSFER_AMOUNT) {
      return { success: false, error: `Montant minimum : ${APP_CONFIG.MIN_TRANSFER_AMOUNT} FCFA.` };
    }

    const fee = Math.round(amount * APP_CONFIG.TRANSFER_FEE_PERCENTAGE); // 1 % exact
    const totalDebit = amount + fee;

    // Blocage si solde insuffisant
    if (wallet.balance < totalDebit) {
      return {
        success: false,
        error: `Solde insuffisant. Vous disposez de ${wallet.balance} FCFA, mais ${totalDebit} FCFA sont requis (frais de 1% inclus).`,
      };
    }

    // Vérification du plafond journalier
    if (wallet.dailySpent + totalDebit > wallet.dailyLimit) {
      return {
        success: false,
        error: `Plafond journalier dépassé (${wallet.dailyLimit} FCFA max par jour pour votre niveau KYC).`,
      };
    }

    const timestamp = new Date().toISOString();
    const reference = generateReference('TRF');
    const signature = await generateReceiptSignature(reference, amount, timestamp);

    const newTransaction: Transaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reference,
      type: 'TRANSFER_OUT',
      amount,
      fee,
      totalAmount: totalDebit,
      currency: 'XOF',
      recipientPhone,
      recipientName,
      description,
      category: 'Transfert',
      status: 'COMPLETED',
      timestamp,
      receiptSignature: signature,
    };

    const nextWallet: Wallet = {
      ...wallet,
      balance: wallet.balance - totalDebit,
      dailySpent: wallet.dailySpent + totalDebit,
      monthlySpent: wallet.monthlySpent + totalDebit,
      updatedAt: timestamp,
    };

    const nextTransactions = [newTransaction, ...transactions];

    await Promise.all([
      StorageService.saveWallet(nextWallet),
      StorageService.saveTransactions(nextTransactions),
    ]);

    set({
      wallet: nextWallet,
      transactions: nextTransactions,
    });

    return { success: true, transaction: newTransaction };
  },

  payBill: async ({ providerName, referenceNumber, amount }) => {
    const { wallet, transactions } = get();
    if (wallet.balance < amount) {
      return { success: false, error: 'Solde insuffisant pour régler cette facture.' };
    }

    const timestamp = new Date().toISOString();
    const reference = generateReference('FAC');
    const signature = await generateReceiptSignature(reference, amount, timestamp);

    const newTx: Transaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reference,
      type: 'BILL_PAYMENT',
      amount,
      fee: 0,
      totalAmount: amount,
      currency: 'XOF',
      recipientName: providerName,
      description: `Règlement facture ${providerName} (${referenceNumber})`,
      category: 'Facture',
      status: 'COMPLETED',
      timestamp,
      receiptSignature: signature,
    };

    const nextWallet: Wallet = {
      ...wallet,
      balance: wallet.balance - amount,
      dailySpent: wallet.dailySpent + amount,
      updatedAt: timestamp,
    };

    const nextTransactions = [newTx, ...transactions];
    await Promise.all([
      StorageService.saveWallet(nextWallet),
      StorageService.saveTransactions(nextTransactions),
    ]);

    set({ wallet: nextWallet, transactions: nextTransactions });
    return { success: true, transaction: newTx };
  },

  buyAirtime: async ({ operator, phone, amount, bundleName }) => {
    const { wallet, transactions } = get();
    if (wallet.balance < amount) {
      return { success: false, error: 'Solde insuffisant pour cet achat de crédit/pass.' };
    }

    const timestamp = new Date().toISOString();
    const reference = generateReference('TEL');
    const signature = await generateReceiptSignature(reference, amount, timestamp);

    const desc = bundleName ? `Pass ${bundleName} (${operator}) vers ${phone}` : `Recharge crédit ${operator} vers ${phone}`;

    const newTx: Transaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reference,
      type: 'AIRTIME_PURCHASE',
      amount,
      fee: 0,
      totalAmount: amount,
      currency: 'XOF',
      recipientPhone: phone,
      recipientName: `${operator} CI`,
      description: desc,
      category: 'Télécom',
      status: 'COMPLETED',
      timestamp,
      receiptSignature: signature,
    };

    const nextWallet: Wallet = {
      ...wallet,
      balance: wallet.balance - amount,
      dailySpent: wallet.dailySpent + amount,
      updatedAt: timestamp,
    };

    const nextTransactions = [newTx, ...transactions];
    await Promise.all([
      StorageService.saveWallet(nextWallet),
      StorageService.saveTransactions(nextTransactions),
    ]);

    set({ wallet: nextWallet, transactions: nextTransactions });
    return { success: true, transaction: newTx };
  },

  depositFunds: async ({ amount, operator, phone }) => {
    const { wallet, transactions } = get();
    const timestamp = new Date().toISOString();
    const reference = generateReference('DEP');
    const signature = await generateReceiptSignature(reference, amount, timestamp);

    const newTx: Transaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reference,
      type: 'DEPOSIT_MOBILE_MONEY',
      amount,
      fee: 0,
      totalAmount: amount,
      currency: 'XOF',
      senderPhone: phone,
      recipientName: 'Mon Portefeuille',
      description: `Rechargement compte via ${operator} (${phone})`,
      category: 'Dépôt',
      status: 'COMPLETED',
      timestamp,
      receiptSignature: signature,
    };

    const nextWallet: Wallet = {
      ...wallet,
      balance: wallet.balance + amount,
      updatedAt: timestamp,
    };

    const nextTransactions = [newTx, ...transactions];
    await Promise.all([
      StorageService.saveWallet(nextWallet),
      StorageService.saveTransactions(nextTransactions),
    ]);

    set({ wallet: nextWallet, transactions: nextTransactions });
    return { success: true, transaction: newTx };
  },

  createVaultGoal: async (name, targetAmount, deadline) => {
    const newGoal: VaultGoal = {
      id: `vlt_${Date.now()}`,
      name,
      targetAmount,
      currentAmount: 0,
      deadline,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    const nextGoals = [...get().vaultGoals, newGoal];
    await StorageService.saveVaultGoals(nextGoals);
    set({ vaultGoals: nextGoals });
  },

  depositToVault: async (goalId, amount) => {
    const { wallet, vaultGoals, transactions } = get();
    if (wallet.balance < amount) {
      return { success: false, error: 'Solde disponible insuffisant pour approvisionner le coffre.' };
    }

    const targetGoal = vaultGoals.find((g) => g.id === goalId);
    if (!targetGoal) {
      return { success: false, error: 'Objectif de coffre introuvable.' };
    }

    const timestamp = new Date().toISOString();
    const reference = generateReference('VLT');
    const signature = await generateReceiptSignature(reference, amount, timestamp);

    const newTx: Transaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reference,
      type: 'VAULT_DEPOSIT',
      amount,
      fee: 0,
      totalAmount: amount,
      currency: 'XOF',
      recipientName: `Coffre: ${targetGoal.name}`,
      description: `Versement vers coffre « ${targetGoal.name} »`,
      category: 'Épargne',
      status: 'COMPLETED',
      timestamp,
      receiptSignature: signature,
    };

    const nextWallet: Wallet = {
      ...wallet,
      balance: wallet.balance - amount,
      vaultBalance: wallet.vaultBalance + amount,
      updatedAt: timestamp,
    };

    const nextGoals = vaultGoals.map((g) =>
      g.id === goalId
        ? {
            ...g,
            currentAmount: g.currentAmount + amount,
            status: (g.currentAmount + amount >= g.targetAmount ? 'COMPLETED' : 'ACTIVE') as VaultGoal['status'],
          }
        : g
    );

    const nextTransactions = [newTx, ...transactions];

    await Promise.all([
      StorageService.saveWallet(nextWallet),
      StorageService.saveVaultGoals(nextGoals),
      StorageService.saveTransactions(nextTransactions),
    ]);

    set({ wallet: nextWallet, vaultGoals: nextGoals, transactions: nextTransactions });
    return { success: true };
  },

  createVirtualCard: async (brand) => {
    const { user } = get();
    const holder = user ? `${user.firstName} ${user.lastName}`.toUpperCase() : 'CLIENT RAHIM';
    const last4 = Math.floor(1000 + Math.random() * 9000).toString();
    const card: VirtualCard = {
      id: `crd_${Date.now()}`,
      cardHolder: holder,
      maskedPan: `•••• •••• •••• ${last4}`,
      panEncrypted: `4219 8812 3456 ${last4}`,
      expiryDate: '12/28',
      cvvEncrypted: Math.floor(100 + Math.random() * 900).toString(),
      balance: 0,
      isFrozen: false,
      brand,
      dailyLimit: 250000,
      monthlyLimit: 1500000,
      createdAt: new Date().toISOString(),
    };

    const nextCards = [...get().virtualCards, card];
    await StorageService.saveVirtualCards(nextCards);
    set({ virtualCards: nextCards });
    return card;
  },

  toggleCardFreeze: async (cardId) => {
    const nextCards = get().virtualCards.map((c) =>
      c.id === cardId ? { ...c, isFrozen: !c.isFrozen } : c
    );
    await StorageService.saveVirtualCards(nextCards);
    set({ virtualCards: nextCards });
  },

  submitKYC: async (doc) => {
    const { user, wallet } = get();
    if (!user) return;

    // Simulation de passage au statut vérifié pour débloquer les plafonds réels
    const nextUser: User = {
      ...user,
      kycLevel: 2,
      kycStatus: 'VERIFIED',
    };

    const nextWallet: Wallet = {
      ...wallet,
      dailyLimit: APP_CONFIG.LIMITS.TIER_2.DAILY,
      monthlyLimit: APP_CONFIG.LIMITS.TIER_2.MONTHLY,
    };

    await Promise.all([
      StorageService.saveUser(nextUser),
      StorageService.saveWallet(nextWallet),
    ]);

    set({ user: nextUser, wallet: nextWallet });
  },

  setBiometricsEnabled: async (enabled) => {
    const nextPrefs = { ...get().preferences, biometricsEnabled: enabled };
    await StorageService.savePreferences(nextPrefs);
    set({ preferences: nextPrefs });
  },

  setThemeMode: async (mode) => {
    const nextPrefs = { ...get().preferences, themeMode: mode };
    await StorageService.savePreferences(nextPrefs);
    set({ preferences: nextPrefs });
  },
}));
