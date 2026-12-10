import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Transaction, User, UserPreferences, VaultGoal, VirtualCard, Wallet } from '../types';

// Clés sécurisées matérielles (Keystore Android / Keychain iOS)
const SECURE_KEYS = {
  PIN_HASH: 'rm_secure_pin_hash',
  USER_SALT: 'rm_secure_user_salt',
  BIOMETRICS_TOKEN: 'rm_secure_bio_token',
  SESSION_TOKEN: 'rm_secure_session_token',
};

// Clés AsyncStorage pour persistance des données
const STORAGE_KEYS = {
  USER_PROFILE: 'rm_user_profile',
  WALLET_DATA: 'rm_wallet_data',
  TRANSACTIONS: 'rm_transactions_list',
  VAULT_GOALS: 'rm_vault_goals',
  VIRTUAL_CARDS: 'rm_virtual_cards',
  PREFERENCES: 'rm_user_preferences',
};

export const StorageService = {
  // ---- SECURE STORE (Clés matérielles) ----
  async savePinHash(pinHash: string, salt: string): Promise<void> {
    await SecureStore.setItemAsync(SECURE_KEYS.PIN_HASH, pinHash);
    await SecureStore.setItemAsync(SECURE_KEYS.USER_SALT, salt);
  },

  async getPinHash(): Promise<{ hash: string | null; salt: string | null }> {
    const hash = await SecureStore.getItemAsync(SECURE_KEYS.PIN_HASH);
    const salt = await SecureStore.getItemAsync(SECURE_KEYS.USER_SALT);
    return { hash, salt };
  },

  async saveSessionToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(SECURE_KEYS.SESSION_TOKEN, token);
  },

  async getSessionToken(): Promise<string | null> {
    return await SecureStore.getItemAsync(SECURE_KEYS.SESSION_TOKEN);
  },

  async clearSecureCredentials(): Promise<void> {
    await SecureStore.deleteItemAsync(SECURE_KEYS.PIN_HASH);
    await SecureStore.deleteItemAsync(SECURE_KEYS.USER_SALT);
    await SecureStore.deleteItemAsync(SECURE_KEYS.SESSION_TOKEN);
    await SecureStore.deleteItemAsync(SECURE_KEYS.BIOMETRICS_TOKEN);
  },

  // ---- ASYNC STORAGE (Données & Cache Réel) ----
  async saveUser(user: User): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(user));
  },

  async getUser(): Promise<User | null> {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.USER_PROFILE);
    return data ? JSON.parse(data) : null;
  },

  async saveWallet(wallet: Wallet): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.WALLET_DATA, JSON.stringify(wallet));
  },

  async getWallet(): Promise<Wallet | null> {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.WALLET_DATA);
    return data ? JSON.parse(data) : null;
  },

  async saveTransactions(transactions: Transaction[]): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(transactions));
  },

  async getTransactions(): Promise<Transaction[]> {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.TRANSACTIONS);
    return data ? JSON.parse(data) : []; // Liste vide par défaut, NO MOCK
  },

  async saveVaultGoals(goals: VaultGoal[]): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.VAULT_GOALS, JSON.stringify(goals));
  },

  async getVaultGoals(): Promise<VaultGoal[]> {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.VAULT_GOALS);
    return data ? JSON.parse(data) : [];
  },

  async saveVirtualCards(cards: VirtualCard[]): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.VIRTUAL_CARDS, JSON.stringify(cards));
  },

  async getVirtualCards(): Promise<VirtualCard[]> {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.VIRTUAL_CARDS);
    return data ? JSON.parse(data) : [];
  },

  async savePreferences(prefs: UserPreferences): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.PREFERENCES, JSON.stringify(prefs));
  },

  async getPreferences(): Promise<UserPreferences> {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.PREFERENCES);
    return data
      ? JSON.parse(data)
      : {
          biometricsEnabled: true,
          hideBalance: false,
          themeMode: 'system',
        };
  },

  async clearAllData(): Promise<void> {
    await this.clearSecureCredentials();
    await AsyncStorage.multiRemove([
      STORAGE_KEYS.USER_PROFILE,
      STORAGE_KEYS.WALLET_DATA,
      STORAGE_KEYS.TRANSACTIONS,
      STORAGE_KEYS.VAULT_GOALS,
      STORAGE_KEYS.VIRTUAL_CARDS,
    ]);
  },
};
