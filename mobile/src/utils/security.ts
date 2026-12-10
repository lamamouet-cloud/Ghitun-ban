import * as Crypto from 'expo-crypto';

/**
 * Génère un ordre aléatoire des chiffres 0 à 9 pour le pavé numérique sécurisé.
 * Bloque les attaques par keylogger d'écran ou traces de doigts.
 */
export function generateRandomKeypad(): string[] {
  const digits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  // Algorithme de mélange de Fisher-Yates
  for (let i = digits.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [digits[i], digits[j]] = [digits[j], digits[i]];
  }
  return digits;
}

/**
 * Hachage cryptographique SHA-256 du code PIN avec sel utilisateur
 */
export async function hashPin(pin: string, salt: string): Promise<string> {
  const input = `RAHIM_SALT_${salt}_PIN_${pin}`;
  return await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    input
  );
}

/**
 * Génère une référence bancaire unique traçable (ex: RM-20261208-F4B1)
 */
export function generateReference(prefix: string = 'RM'): string {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const randomHex = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${dateStr}-${randomHex}`;
}

/**
 * Génère une signature d'intégrité de reçu pour éviter toute falsification
 */
export async function generateReceiptSignature(
  reference: string,
  amount: number,
  timestamp: string
): Promise<string> {
  const payload = `RECEIPT:${reference}:${amount}:${timestamp}:SECURE_UEMOA`;
  const hash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    payload
  );
  return hash.slice(0, 24).toUpperCase();
}
