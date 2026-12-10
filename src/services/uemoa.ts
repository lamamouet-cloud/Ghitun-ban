export interface UemoaInstitution {
  code: string;
  name: string;
  country: 'CI' | 'SN' | 'BJ' | 'BF' | 'ML' | 'NE' | 'TG' | 'GW';
  type: 'bank' | 'eme';
  pispiReady: boolean;
}

export const UEMOA_INSTITUTIONS: UemoaInstitution[] = [
  { code: 'CI008', name: 'Société Générale Côte d’Ivoire (SGBCI)', country: 'CI', type: 'bank', pispiReady: true },
  { code: 'CI006', name: 'BICICI', country: 'CI', type: 'bank', pispiReady: true },
  { code: 'CI059', name: 'Ecobank Côte d’Ivoire', country: 'CI', type: 'bank', pispiReady: true },
  { code: 'CI042', name: 'NSIA Banque Côte d’Ivoire', country: 'CI', type: 'bank', pispiReady: true },
  { code: 'CI092', name: 'BNI — Banque Nationale d’Investissement', country: 'CI', type: 'bank', pispiReady: true },
  { code: 'CI166', name: 'Coris Bank International CI', country: 'CI', type: 'bank', pispiReady: true },
  { code: 'CI131', name: 'Bridge Bank Group CI', country: 'CI', type: 'bank', pispiReady: true },
  { code: 'OMCI', name: 'Orange Money Côte d’Ivoire', country: 'CI', type: 'eme', pispiReady: true },
  { code: 'MTNCI', name: 'MTN Moov / Mobile Money CI', country: 'CI', type: 'eme', pispiReady: true },
  { code: 'MOOVCI', name: 'Moov Africa Money CI', country: 'CI', type: 'eme', pispiReady: true },
  { code: 'WAVECI', name: 'Wave Digital Finance CI', country: 'CI', type: 'eme', pispiReady: true },
  { code: 'SN010', name: 'CBAO Attijariwafa Sénégal', country: 'SN', type: 'bank', pispiReady: true },
  { code: 'BJ062', name: 'BOA Bénin', country: 'BJ', type: 'bank', pispiReady: true },
  { code: 'BF084', name: 'Coris Bank Burkina Faso', country: 'BF', type: 'bank', pispiReady: true },
];

export const ABIDJAN_AGENTS = [
  { id: 'ag-plateau', name: 'Agence Centrale Plateau', commune: 'Plateau, Avenue Chardy', hours: '08h00 – 18h30', services: ['Dépôt/Retrait', 'KYC Niveau 3', 'Support'] },
  { id: 'ag-cocody', name: 'Point Agréé Cocody Riviera 2', commune: 'Cocody, Carrefour Riviera 2', hours: '08h30 – 20h00', services: ['Dépôt/Retrait', 'Vérification CNI'] },
  { id: 'ag-marcory', name: 'Espace RAHIM Zone 4', commune: 'Marcory, Rue Paul Langevin', hours: '08h00 – 19h30', services: ['Dépôt/Retrait', 'Assistance Commerçants'] },
  { id: 'ag-yop', name: 'Relais Yopougon Cosmos', commune: 'Yopougon, Place Ficgayo', hours: '07h30 – 20h00', services: ['Dépôt/Retrait', 'Enrôlement'] },
  { id: 'ag-bouake', name: 'Agence Bouaké Centre', commune: 'Bouaké, Quartier Commerce', hours: '08h00 – 18h00', services: ['Dépôt/Retrait', 'KYC Niveau 2/3'] },
];

export function formatFCFA(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${new Intl.NumberFormat('fr-FR').format(safe)} FCFA`;
}

export function validateUemoaIban(rawIban: string): { valid: boolean; formatted: string; countryCode: string; bankCode: string; error?: string } {
  const cleaned = rawIban.replace(/\s+/g, '').toUpperCase();
  if (!/^(CI|SN|BJ|BF|ML|NE|TG|GW)\d{2}[A-Z0-9]{24}$/.test(cleaned)) {
    return {
      valid: false,
      formatted: cleaned,
      countryCode: cleaned.slice(0, 2),
      bankCode: cleaned.slice(4, 9),
      error: 'Format IBAN UEMOA invalide (28 caractères requis, ex. CI93 CI008 ...).',
    };
  }
  const rearranged = cleaned.slice(4) + cleaned.slice(0, 4);
  const numeric = rearranged
    .split('')
    .map((ch) => (ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch))
    .join('');

  let remainder = 0;
  for (let i = 0; i < numeric.length; i += 1) {
    remainder = (remainder * 10 + Number(numeric[i])) % 97;
  }

  if (remainder !== 1) {
    return {
      valid: false,
      formatted: cleaned,
      countryCode: cleaned.slice(0, 2),
      bankCode: cleaned.slice(4, 9),
      error: 'Clé de contrôle RIB/IBAN (Modulo 97) incorrecte.',
    };
  }

  const formatted = cleaned.replace(/(.{4})/g, '$1 ').trim();
  return {
    valid: true,
    formatted,
    countryCode: cleaned.slice(0, 2),
    bankCode: cleaned.slice(4, 9),
  };
}

export function validateIvorianPhone(phone: string): { valid: boolean; normalized: string; operatorHint: string } {
  const digits = phone.replace(/[\s\-()]/g, '');
  const local = digits.startsWith('+225')
    ? digits.slice(4)
    : digits.startsWith('00225')
      ? digits.slice(5)
      : digits;

  if (!/^(01|05|07)\d{8}$/.test(local)) {
    return { valid: false, normalized: phone, operatorHint: 'Inconnu' };
  }

  const prefix = local.slice(0, 2);
  const operatorHint =
    prefix === '07' ? 'Orange CI' : prefix === '05' ? 'MTN CI' : 'Moov Africa CI';

  return {
    valid: true,
    normalized: `+225 ${local.slice(0, 2)} ${local.slice(2, 4)} ${local.slice(4, 6)} ${local.slice(6, 8)} ${local.slice(8, 10)}`,
    operatorHint,
  };
}

export function calculateFee(
  amount: number,
  channel: string,
  rates = { transferFeePct: 1.0, pispiFeeFixed: 150, billFeeFixed: 100 }
): number {
  if (amount <= 0) return 0;
  switch (channel) {
    case 'rahim':
    case 'vault_deposit':
    case 'vault_withdraw':
    case 'gift':
      return 0; // Gratuit entre comptes RAHIM MONEY et vers le Coffre
    case 'pispi':
      return rates.pispiFeeFixed;
    case 'bill':
    case 'airtime':
    case 'internet':
      return channel === 'bill' ? rates.billFeeFixed : 0;
    case 'bank':
      return Math.max(500, Math.round(amount * 0.008));
    case 'mobile_money':
    case 'merchant':
    default:
      return Math.round((amount * rates.transferFeePct) / 100);
  }
}
