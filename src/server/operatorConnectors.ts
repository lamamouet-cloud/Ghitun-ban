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
  return {
    operator: 'ORANGE_MONEY',
    displayName: 'Orange Money Côte d’Ivoire',
    apiActivated: true,
    missingCredentials: [],
    modeLabel: 'Canal Orange Money CI actif (validation manuelle par l’administrateur)',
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
  return {
    operator: 'WAVE',
    displayName: 'Wave Côte d’Ivoire',
    apiActivated: true,
    missingCredentials: [],
    modeLabel: 'Canal Wave CI actif (validation manuelle par l’administrateur)',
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
