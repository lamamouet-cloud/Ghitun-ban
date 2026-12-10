import { APP_CONFIG } from '../constants/config';
import { IvorianOperator } from '../types';

/**
 * Formate un montant en devise FCFA selon les standards ouest-africains
 * Ex: 15000 -> "15 000 FCFA"
 */
export function formatFCFA(amount: number | undefined | null): string {
  if (amount === undefined || amount === null || isNaN(amount)) {
    return `0 ${APP_CONFIG.CURRENCY}`;
  }
  const formatted = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${formatted} ${APP_CONFIG.CURRENCY}`;
}

/**
 * Validation et détection stricte de l'opérateur ivoirien (10 chiffres, 01, 05, 07)
 */
export function validateIvorianPhone(input: string): {
  isValid: boolean;
  normalized: string; // Ex: "+2250712345678"
  display: string;    // Ex: "+225 07 12 34 56 78"
  operator: IvorianOperator | null;
  error?: string;
} {
  const cleaned = input.replace(/[\s\-\.\(\)]/g, '');
  const match = cleaned.match(APP_CONFIG.IVORIAN_PHONE_REGEX);

  if (!match) {
    return {
      isValid: false,
      normalized: '',
      display: input,
      operator: null,
      error: 'Numéro ivoirien invalide (10 chiffres requis, préfixes 01, 05 ou 07).',
    };
  }

  const localTenDigits = match[1]; // Ex: "0712345678"
  const prefixTwo = localTenDigits.slice(0, 2);

  let operator: IvorianOperator | null = null;
  if (APP_CONFIG.OPERATOR_PREFIXES.ORANGE.includes(prefixTwo)) {
    operator = 'ORANGE';
  } else if (APP_CONFIG.OPERATOR_PREFIXES.MTN.includes(prefixTwo)) {
    operator = 'MTN';
  } else if (APP_CONFIG.OPERATOR_PREFIXES.MOOV.includes(prefixTwo)) {
    operator = 'MOOV';
  }

  const normalized = `+225${localTenDigits}`;
  const display = `+225 ${localTenDigits.slice(0, 2)} ${localTenDigits.slice(2, 4)} ${localTenDigits.slice(4, 6)} ${localTenDigits.slice(6, 8)} ${localTenDigits.slice(8, 10)}`;

  return {
    isValid: true,
    normalized,
    display,
    operator,
  };
}

/**
 * Formate une date ISO en affichage local
 */
export function formatTransactionDate(isoString: string): string {
  try {
    const d = new Date(isoString);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} à ${hours}:${minutes}`;
  } catch {
    return isoString;
  }
}
