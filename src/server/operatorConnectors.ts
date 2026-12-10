export interface OperatorConnectorStatus {
  operator: 'ORANGE_MONEY' | 'WAVE';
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

export const DEFAULT_ORANGE_MONEY_RECEIVER = '+225 0712629007';
export const DEFAULT_WAVE_PAYMENT_URL = 'https://pay.wave.com/m/M_ci_AZuHMwU5nfB4/c/ci/';

export function getOrangeMoneyConnectorStatus(receiverAccount = DEFAULT_ORANGE_MONEY_RECEIVER): OperatorConnectorStatus {
  const missing: string[] = [];
  if (!process.env.ORANGE_MONEY_MERCHANT_CODE?.trim()) missing.push('ORANGE_MONEY_MERCHANT_CODE');
  if (!process.env.ORANGE_MONEY_CLIENT_ID?.trim()) missing.push('ORANGE_MONEY_CLIENT_ID');
  if (!process.env.ORANGE_MONEY_CLIENT_SECRET?.trim()) missing.push('ORANGE_MONEY_CLIENT_SECRET');

  const apiActivated = missing.length === 0;
  return {
    operator: 'ORANGE_MONEY',
    displayName: 'Orange Money Côte d’Ivoire',
    apiActivated,
    missingCredentials: missing,
    modeLabel: apiActivated
      ? 'API Marchande Orange Money CI active'
      : 'En attente d’activation API marchande (validation manuelle admin requise)',
    manualChannel: {
      active: true,
      targetLabel: 'Numéro de réception Orange Money',
      receiverAccount,
    },
  };
}

export function getWaveConnectorStatus(
  wavePaymentUrl = DEFAULT_WAVE_PAYMENT_URL,
  waveLinkVerified = false
): OperatorConnectorStatus {
  const missing: string[] = [];
  if (!process.env.WAVE_API_KEY?.trim()) missing.push('WAVE_API_KEY');
  if (!process.env.WAVE_WEBHOOK_SECRET?.trim()) missing.push('WAVE_WEBHOOK_SECRET');

  const apiActivated = missing.length === 0;
  return {
    operator: 'WAVE',
    displayName: 'Wave Côte d’Ivoire',
    apiActivated,
    missingCredentials: missing,
    modeLabel: apiActivated
      ? 'API Wave Business active'
      : 'En attente d’activation Wave Business API (validation manuelle admin requise)',
    manualChannel: {
      active: true,
      targetLabel: 'Lien de paiement Wave (destinataire affiché : YANGO PAY)',
      receiverAccount: wavePaymentUrl,
      complianceWarning: waveLinkVerified
        ? 'Lien Wave autorisé par l’administration après vérification du destinataire affiché (YANGO PAY).'
        : 'AVERTISSEMENT DE CONFORMITÉ : Le lien Wave configuré affiche le destinataire « YANGO PAY ». Il doit être vérifié par l’administration avant toute présentation comme compte marchand officiel RAHIM MONEY.',
    },
  };
}
