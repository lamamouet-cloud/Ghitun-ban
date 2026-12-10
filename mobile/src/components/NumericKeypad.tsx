import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useColorScheme } from 'react-native';
import { Delete, Fingerprint } from 'lucide-react-native';
import { COLORS } from '../constants/colors';
import { useWalletStore } from '../store/useWalletStore';
import { generateRandomKeypad } from '../utils/security';

interface NumericKeypadProps {
  pinValue: string;
  maxDigits?: number;
  onDigitPress: (digit: string) => void;
  onDeletePress: () => void;
  onBiometricPress?: () => void;
  showBiometrics?: boolean;
}

export function NumericKeypad({
  pinValue,
  maxDigits = 4,
  onDigitPress,
  onDeletePress,
  onBiometricPress,
  showBiometrics = true,
}: NumericKeypadProps) {
  const systemScheme = useColorScheme();
  const themeMode = useWalletStore((s) => s.preferences.themeMode);
  const isDark = themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  // Ordre aléatoire généré à chaque montage pour contrer le keylogging visuel
  const scrambledDigits = useMemo(() => generateRandomKeypad(), []);

  // Grille 3x4 classique
  const row1 = scrambledDigits.slice(0, 3);
  const row2 = scrambledDigits.slice(3, 6);
  const row3 = scrambledDigits.slice(6, 9);
  const lastDigit = scrambledDigits[9];

  return (
    <View style={styles.container}>
      {/* Indicateur de saisie PIN à 4 points */}
      <View style={styles.dotsRow}>
        {Array.from({ length: maxDigits }).map((_, idx) => {
          const isFilled = idx < pinValue.length;
          return (
            <View
              key={idx}
              style={[
                styles.dot,
                {
                  backgroundColor: isFilled ? colors.primary : 'transparent',
                  borderColor: isFilled ? colors.primary : colors.border,
                },
              ]}
            />
          );
        })}
      </View>

      {/* Pavé 3x4 */}
      <View style={styles.keypadGrid}>
        {/* Ligne 1 */}
        <View style={styles.row}>
          {row1.map((d) => (
            <TouchableOpacity
              key={d}
              style={[styles.keyButton, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => onDigitPress(d)}
              activeOpacity={0.7}
            >
              <Text style={[styles.keyText, { color: colors.text }]}>{d}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Ligne 2 */}
        <View style={styles.row}>
          {row2.map((d) => (
            <TouchableOpacity
              key={d}
              style={[styles.keyButton, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => onDigitPress(d)}
              activeOpacity={0.7}
            >
              <Text style={[styles.keyText, { color: colors.text }]}>{d}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Ligne 3 */}
        <View style={styles.row}>
          {row3.map((d) => (
            <TouchableOpacity
              key={d}
              style={[styles.keyButton, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => onDigitPress(d)}
              activeOpacity={0.7}
            >
              <Text style={[styles.keyText, { color: colors.text }]}>{d}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Ligne 4 : [Biométrie] [Dernier chiffre] [Supprimer] */}
        <View style={styles.row}>
          {showBiometrics && onBiometricPress ? (
            <TouchableOpacity
              style={[styles.keyButtonSpecial, { backgroundColor: colors.cardSecondary }]}
              onPress={onBiometricPress}
              activeOpacity={0.7}
            >
              <Fingerprint size={28} color={colors.primary} />
            </TouchableOpacity>
          ) : (
            <View style={styles.emptySlot} />
          )}

          <TouchableOpacity
            style={[styles.keyButton, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => onDigitPress(lastDigit)}
            activeOpacity={0.7}
          >
            <Text style={[styles.keyText, { color: colors.text }]}>{lastDigit}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.keyButtonSpecial, { backgroundColor: colors.cardSecondary }]}
            onPress={onDeletePress}
            activeOpacity={0.7}
          >
            <Delete size={24} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    width: '100%',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 16,
    marginVertical: 24,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  keypadGrid: {
    width: '100%',
    maxWidth: 320,
    gap: 14,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  keyButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  keyButtonSpecial: {
    width: 76,
    height: 76,
    borderRadius: 38,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptySlot: {
    width: 76,
    height: 76,
  },
  keyText: {
    fontSize: 28,
    fontWeight: '700',
  },
});
