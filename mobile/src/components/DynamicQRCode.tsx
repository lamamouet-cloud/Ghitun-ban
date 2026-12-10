import React from 'react';
import { StyleSheet, Text, View, useColorScheme } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { COLORS } from '../constants/colors';
import { useWalletStore } from '../store/useWalletStore';

export function DynamicQRCode() {
  const systemScheme = useColorScheme();
  const { user, preferences } = useWalletStore();
  const isDark = preferences.themeMode === 'system' ? systemScheme === 'dark' : preferences.themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  // Encodage standard d'interopérabilité UEMOA
  const qrPayload = JSON.stringify({
    app: 'RAHIM_MONEY',
    version: '1.0',
    uid: user?.uid || 'anon',
    phone: user?.phone || '',
    tag: user?.rahimTag || '@client',
    type: 'P2P_RECEIVE',
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.textSecondary }]}>
        Scannez pour me payer
      </Text>

      <View style={styles.qrWrapper}>
        <QRCode
          value={qrPayload}
          size={140}
          color="#0F172A"
          backgroundColor="#FFFFFF"
          quietZone={8}
        />
      </View>

      <View style={styles.badge}>
        <Text style={[styles.badgeText, { color: colors.primary }]}>
          {user?.rahimTag || '@client'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    borderRadius: 24,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
  },
  title: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 14,
  },
  qrWrapper: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  badge: {
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#E8F0FE',
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
