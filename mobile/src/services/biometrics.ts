import * as LocalAuthentication from 'expo-local-authentication';

export interface BiometricsCapabilities {
  hasHardware: boolean;
  isEnrolled: boolean;
  biometryType: 'FACIAL_RECOGNITION' | 'FINGERPRINT' | 'IRIS' | 'NONE';
}

export const BiometricsService = {
  /**
   * Vérifie la disponibilité du matériel biométrique (Face ID, Touch ID, Biométrie Android)
   */
  async checkCapabilities(): Promise<BiometricsCapabilities> {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      const supportedTypes = await LocalAuthentication.supportedAuthenticationTypesAsync();

      let biometryType: BiometricsCapabilities['biometryType'] = 'NONE';
      if (supportedTypes.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
        biometryType = 'FACIAL_RECOGNITION';
      } else if (supportedTypes.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
        biometryType = 'FINGERPRINT';
      } else if (supportedTypes.includes(LocalAuthentication.AuthenticationType.IRIS)) {
        biometryType = 'IRIS';
      }

      return {
        hasHardware,
        isEnrolled,
        biometryType,
      };
    } catch {
      return {
        hasHardware: false,
        isEnrolled: false,
        biometryType: 'NONE',
      };
    }
  },

  /**
   * Invite l'utilisateur à s'authentifier par biométrie
   */
  async authenticate(promptMessage: string = 'Confirmez votre identité pour RAHIM MONEY'): Promise<boolean> {
    try {
      const capabilities = await this.checkCapabilities();
      if (!capabilities.hasHardware || !capabilities.isEnrolled) {
        return false;
      }

      const result = await LocalAuthentication.authenticateAsync({
        promptMessage,
        cancelLabel: 'Annuler',
        fallbackLabel: 'Utiliser le code PIN',
        disableDeviceFallback: false,
      });

      return result.success;
    } catch {
      return false;
    }
  },
};
