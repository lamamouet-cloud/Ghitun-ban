import { BillProvider, IvorianOperator } from '../types';

export const APP_CONFIG = {
  APP_NAME: 'RAHIM MONEY',
  VERSION: '1.0.0',
  CURRENCY: 'FCFA',
  CURRENCY_CODE: 'XOF',
  COUNTRY_CODE: '+225',
  
  // RÈGLE BANCAIRE & COMMISSIONS
  TRANSFER_FEE_PERCENTAGE: 0.01, // 1% fixe
  MIN_TRANSFER_AMOUNT: 100, // 100 FCFA
  
  // Plafonds réglementaires BCEAO / UEMOA
  LIMITS: {
    TIER_1: {
      DAILY: 200000,
      MONTHLY: 1000000,
    },
    TIER_2: {
      DAILY: 2000000,
      MONTHLY: 10000000,
    },
  },

  // Expressions régulières Télécom Côte d'Ivoire (10 chiffres, préfixes 01, 05, 07)
  IVORIAN_PHONE_REGEX: /^(?:\+225\s?|225\s?|00225\s?)?(0[157]\d{8})$/,
  
  // Détection d'opérateur mobile CI
  OPERATOR_PREFIXES: {
    ORANGE: ['07'],
    MTN: ['05'],
    MOOV: ['01'],
  } as Record<IvorianOperator, string[]>,

  BILL_PROVIDERS: [
    {
      id: 'CIE',
      name: 'CIE Électricité',
      fieldLabel: 'Numéro de compteur / Facture',
      placeholder: 'Ex: 01429582103',
    },
    {
      id: 'SODECI',
      name: 'SODECI Eau potable',
      fieldLabel: 'Numéro de contrat / Police',
      placeholder: 'Ex: 28491029',
    },
    {
      id: 'CANAL_PLUS',
      name: 'Canal+ Côte d’Ivoire',
      fieldLabel: 'Numéro de réassort / Décodeur',
      placeholder: 'Ex: 14 chiffres décodeur',
    },
    {
      id: 'STARTIMES',
      name: 'StarTimes CI',
      fieldLabel: 'Numéro de carte à puce',
      placeholder: 'Ex: 11 chiffres carte',
    },
  ] as BillProvider[],
};
