import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useColorScheme } from 'react-native';
import { ArrowDownLeft, ArrowUpRight, FileText, Smartphone, Lock, PlusCircle } from 'lucide-react-native';
import { COLORS } from '../constants/colors';
import { useWalletStore } from '../store/useWalletStore';
import { Transaction } from '../types';
import { formatFCFA, formatTransactionDate } from '../utils/formatters';

interface TransactionItemProps {
  transaction: Transaction;
  onPress: () => void;
}

export function TransactionItem({ transaction, onPress }: TransactionItemProps) {
  const systemScheme = useColorScheme();
  const themeMode = useWalletStore((s) => s.preferences.themeMode);
  const isDark = themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const isCredit = transaction.type === 'TRANSFER_IN' || transaction.type === 'DEPOSIT_MOBILE_MONEY';

  const renderIcon = () => {
    switch (transaction.type) {
      case 'TRANSFER_IN':
        return <ArrowDownLeft size={18} color="#10B981" />;
      case 'TRANSFER_OUT':
        return <ArrowUpRight size={18} color="#EF4444" />;
      case 'BILL_PAYMENT':
        return <FileText size={18} color="#0057FF" />;
      case 'AIRTIME_PURCHASE':
        return <Smartphone size={18} color="#F59E0B" />;
      case 'VAULT_DEPOSIT':
      case 'VAULT_WITHDRAW':
        return <Lock size={18} color="#8B5CF6" />;
      default:
        return <PlusCircle size={18} color="#10B981" />;
    }
  };

  return (
    <TouchableOpacity
      style={[styles.row, { borderBottomColor: colors.border }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={[styles.iconCircle, { backgroundColor: colors.cardSecondary }]}>
        {renderIcon()}
      </View>

      <View style={styles.centerCol}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {transaction.recipientName || transaction.description}
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {formatTransactionDate(transaction.timestamp)} · {transaction.category}
        </Text>
      </View>

      <View style={styles.amountCol}>
        <Text
          style={[
            styles.amount,
            { color: isCredit ? colors.success : colors.text },
          ]}
        >
          {isCredit ? `+ ${formatFCFA(transaction.amount)}` : `- ${formatFCFA(transaction.totalAmount)}`}
        </Text>
        {transaction.fee > 0 && (
          <Text style={[styles.feeText, { color: colors.textMuted }]}>
            Frais : {formatFCFA(transaction.fee)}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  centerCol: {
    flex: 1,
    paddingRight: 8,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  amountCol: {
    alignItems: 'flex-end',
  },
  amount: {
    fontSize: 14,
    fontWeight: '800',
  },
  feeText: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
  },
});
