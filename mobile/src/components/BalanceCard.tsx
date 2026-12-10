import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useColorScheme } from 'react-native';
import { Eye, EyeOff, PlusCircle, ArrowUpRight } from 'lucide-react-native';
import { COLORS } from '../constants/colors';
import { useWalletStore } from '../store/useWalletStore';
import { formatFCFA } from '../utils/formatters';

interface BalanceCardProps {
  onDepositPress: () => void;
  onSendPress: () => void;
}

export function BalanceCard({ onDepositPress, onSendPress }: BalanceCardProps) {
  const systemScheme = useColorScheme();
  const { wallet, user, preferences, toggleHideBalance } = useWalletStore();
  const isDark = preferences.themeMode === 'system' ? systemScheme === 'dark' : preferences.themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const isHidden = preferences.hideBalance;
  const displayAmount = isHidden ? '••••••' : formatFCFA(wallet.balance);

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.topRow}>
        <View>
          <Text style={[styles.greeting, { color: colors.textSecondary }]}>
            {user ? `${user.firstName} ${user.lastName}` : 'Portefeuille'}
          </Text>
          <Text style={[styles.tag, { color: colors.primary }]}>
            {user?.rahimTag || '@client'}
          </Text>
        </View>

        <TouchableOpacity
          onPress={toggleHideBalance}
          style={[styles.eyeButton, { backgroundColor: colors.cardSecondary }]}
          accessibilityLabel="Masquer ou afficher le solde"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          {isHidden ? (
            <EyeOff size={20} color={colors.textSecondary} />
          ) : (
            <Eye size={20} color={colors.textSecondary} />
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.balanceSection}>
        <Text style={[styles.balanceLabel, { color: colors.textMuted }]}>Solde disponible</Text>
        <Text style={[styles.balanceAmount, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
          {displayAmount}
        </Text>
      </View>

      <View style={styles.actionButtonsRow}>
        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: colors.primary }]}
          onPress={onDepositPress}
          activeOpacity={0.8}
        >
          <PlusCircle size={18} color="#FFFFFF" />
          <Text style={styles.actionBtnText}>Recharger</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: colors.cardSecondary }]}
          onPress={onSendPress}
          activeOpacity={0.8}
        >
          <ArrowUpRight size={18} color={colors.text} />
          <Text style={[styles.actionBtnTextSecondary, { color: colors.text }]}>Envoyer</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    padding: 22,
    marginHorizontal: 16,
    marginVertical: 12,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 3,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  greeting: {
    fontSize: 13,
    fontWeight: '600',
  },
  tag: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  eyeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  balanceSection: {
    marginVertical: 18,
  },
  balanceLabel: {
    fontSize: 12,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  balanceAmount: {
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginTop: 4,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    height: 46,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  actionBtnTextSecondary: {
    fontWeight: '700',
    fontSize: 14,
  },
});
