import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useColorScheme } from 'react-native';
import { ArrowLeftRight, FileText, Smartphone, Lock } from 'lucide-react-native';
import { COLORS } from '../constants/colors';
import { useWalletStore } from '../store/useWalletStore';

interface QuickActionsProps {
  onTransfer: () => void;
  onPayments: () => void;
  onTelecom: () => void;
  onVault: () => void;
}

export function QuickActions({
  onTransfer,
  onPayments,
  onTelecom,
  onVault,
}: QuickActionsProps) {
  const systemScheme = useColorScheme();
  const themeMode = useWalletStore((s) => s.preferences.themeMode);
  const isDark = themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const actions = [
    {
      id: 'transfer',
      title: 'Transfert',
      icon: <ArrowLeftRight size={22} color={colors.primary} />,
      onPress: onTransfer,
      bg: isDark ? '#1E293B' : '#E8F0FE',
    },
    {
      id: 'payments',
      title: 'Factures',
      icon: <FileText size={22} color="#10B981" />,
      onPress: onPayments,
      bg: isDark ? '#064E3B' : '#ECFDF5',
    },
    {
      id: 'telecom',
      title: 'Crédit/Pass',
      icon: <Smartphone size={22} color="#F59E0B" />,
      onPress: onTelecom,
      bg: isDark ? '#78350F' : '#FFFBEB',
    },
    {
      id: 'vault',
      title: 'Coffre',
      icon: <Lock size={22} color="#8B5CF6" />,
      onPress: onVault,
      bg: isDark ? '#3B1E78' : '#F3E8FF',
    },
  ];

  return (
    <View style={styles.container}>
      {actions.map((act) => (
        <TouchableOpacity
          key={act.id}
          style={styles.actionItem}
          onPress={act.onPress}
          activeOpacity={0.7}
        >
          <View style={[styles.iconCircle, { backgroundColor: act.bg }]}>
            {act.icon}
          </View>
          <Text style={[styles.label, { color: colors.text }]}>{act.title}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginVertical: 14,
  },
  actionItem: {
    alignItems: 'center',
    flex: 1,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
});
