import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useColorScheme,
  Alert,
} from 'react-native';
import { ArrowLeft, QrCode, Zap, Droplets, Tv, CheckCircle } from 'lucide-react-native';
import { ScreenContainer } from '../../components/ScreenContainer';
import { APP_CONFIG } from '../../constants/config';
import { COLORS } from '../../constants/colors';
import { useWalletStore } from '../../store/useWalletStore';
import { IvorianOperator } from '../../types';
import { formatFCFA } from '../../utils/formatters';

interface PaymentsHubScreenProps {
  initialTab?: 'BILLS' | 'TELECOM' | 'DEPOSIT';
  onBack: () => void;
  onOpenScanner: () => void;
}

export function PaymentsHubScreen({
  initialTab = 'BILLS',
  onBack,
  onOpenScanner,
}: PaymentsHubScreenProps) {
  const systemScheme = useColorScheme();
  const { wallet, payBill, buyAirtime, depositFunds, preferences } = useWalletStore();
  const isDark = preferences.themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const [activeTab, setActiveTab] = useState<'BILLS' | 'TELECOM' | 'DEPOSIT'>(initialTab);

  // Formulaire Factures
  const [selectedProvider, setSelectedProvider] = useState(APP_CONFIG.BILL_PROVIDERS[0]);
  const [billReference, setBillReference] = useState('');
  const [billAmount, setBillAmount] = useState('');

  // Formulaire Télécom
  const [selectedOperator, setSelectedOperator] = useState<IvorianOperator>('ORANGE');
  const [telecomPhone, setTelecomPhone] = useState('');
  const [telecomAmount, setTelecomAmount] = useState('');

  // Formulaire Rechargement Dépôt
  const [depositOperator, setDepositOperator] = useState<IvorianOperator>('ORANGE');
  const [depositPhone, setDepositPhone] = useState('');
  const [depositAmount, setDepositAmount] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handlePayBill = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const amt = Number(billAmount);
    if (!billReference.trim() || amt <= 0) {
      setErrorMsg('Veuillez renseigner le numéro de contrat/compteur et le montant.');
      return;
    }
    const res = await payBill({
      providerName: selectedProvider.name,
      referenceNumber: billReference.trim(),
      amount: amt,
    });
    if (res.success) {
      setSuccessMsg(`Facture ${selectedProvider.name} réglée avec succès (${formatFCFA(amt)}).`);
      setBillReference('');
      setBillAmount('');
    } else {
      setErrorMsg(res.error || 'Erreur paiement facture.');
    }
  };

  const handleBuyAirtime = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const amt = Number(telecomAmount);
    if (!telecomPhone.trim() || amt <= 0) {
      setErrorMsg('Veuillez renseigner le numéro et le montant.');
      return;
    }
    const res = await buyAirtime({
      operator: selectedOperator,
      phone: telecomPhone.trim(),
      amount: amt,
    });
    if (res.success) {
      setSuccessMsg(`Crédit ${selectedOperator} acheté avec succès (${formatFCFA(amt)}).`);
      setTelecomPhone('');
      setTelecomAmount('');
    } else {
      setErrorMsg(res.error || 'Erreur achat crédit.');
    }
  };

  const handleDeposit = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const amt = Number(depositAmount);
    if (!depositPhone.trim() || amt <= 0) {
      setErrorMsg('Veuillez renseigner le numéro et le montant du rechargement.');
      return;
    }
    const res = await depositFunds({
      amount: amt,
      operator: depositOperator,
      phone: depositPhone.trim(),
    });
    if (res.success) {
      setSuccessMsg(`Compte rechargé avec succès de ${formatFCFA(amt)}.`);
      setDepositPhone('');
      setDepositAmount('');
    } else {
      setErrorMsg(res.error || 'Erreur rechargement.');
    }
  };

  return (
    <ScreenContainer>
      {/* Header */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Services & Paiements</Text>
        <TouchableOpacity onPress={onOpenScanner} style={styles.scannerBtn}>
          <QrCode size={22} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <View style={styles.tabsRow}>
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'BILLS' && { borderBottomColor: colors.primary, borderBottomWidth: 3 }]}
          onPress={() => setActiveTab('BILLS')}
        >
          <Text style={[styles.tabText, { color: activeTab === 'BILLS' ? colors.primary : colors.textSecondary }]}>
            Factures
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'TELECOM' && { borderBottomColor: colors.primary, borderBottomWidth: 3 }]}
          onPress={() => setActiveTab('TELECOM')}
        >
          <Text style={[styles.tabText, { color: activeTab === 'TELECOM' ? colors.primary : colors.textSecondary }]}>
            Télécom
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'DEPOSIT' && { borderBottomColor: colors.primary, borderBottomWidth: 3 }]}
          onPress={() => setActiveTab('DEPOSIT')}
        >
          <Text style={[styles.tabText, { color: activeTab === 'DEPOSIT' ? colors.primary : colors.textSecondary }]}>
            Recharger
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {errorMsg ? <Text style={styles.errorBanner}>{errorMsg}</Text> : null}
        {successMsg ? (
          <View style={styles.successBanner}>
            <CheckCircle size={16} color="#10B981" />
            <Text style={styles.successText}>{successMsg}</Text>
          </View>
        ) : null}

        {/* 1. FACTURES (CIE, SODECI, Canal+, StarTimes) */}
        {activeTab === 'BILLS' && (
          <View style={styles.tabSection}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Sélectionnez votre facturier</Text>
            <View style={styles.providersGrid}>
              {APP_CONFIG.BILL_PROVIDERS.map((prov) => {
                const isSelected = selectedProvider.id === prov.id;
                return (
                  <TouchableOpacity
                    key={prov.id}
                    style={[
                      styles.providerCard,
                      {
                        backgroundColor: colors.card,
                        borderColor: isSelected ? colors.primary : colors.border,
                        borderWidth: isSelected ? 2 : 1,
                      },
                    ]}
                    onPress={() => setSelectedProvider(prov)}
                  >
                    <Text style={[styles.providerName, { color: colors.text }]}>{prov.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>{selectedProvider.fieldLabel}</Text>
              <TextInput
                style={[styles.inputBox, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                placeholder={selectedProvider.placeholder}
                placeholderTextColor={colors.textMuted}
                value={billReference}
                onChangeText={setBillReference}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Montant à payer (FCFA)</Text>
              <TextInput
                style={[styles.inputBox, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                placeholder="Ex: 12500"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={billAmount}
                onChangeText={setBillAmount}
              />
            </View>

            <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.primary }]} onPress={handlePayBill}>
              <Text style={styles.submitBtnText}>Payer la facture ({formatFCFA(Number(billAmount) || 0)})</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 2. TÉLÉCOM (Orange, MTN, Moov) */}
        {activeTab === 'TELECOM' && (
          <View style={styles.tabSection}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Choisissez l'opérateur</Text>
            <View style={styles.operatorRow}>
              {(['ORANGE', 'MTN', 'MOOV'] as IvorianOperator[]).map((op) => {
                const isSelected = selectedOperator === op;
                return (
                  <TouchableOpacity
                    key={op}
                    style={[
                      styles.operatorBtn,
                      {
                        backgroundColor: isSelected ? colors.primary : colors.card,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={() => setSelectedOperator(op)}
                  >
                    <Text style={[styles.operatorBtnText, { color: isSelected ? '#FFFFFF' : colors.text }]}>
                      {op} CI
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Numéro de téléphone bénéficiaire</Text>
              <TextInput
                style={[styles.inputBox, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                placeholder="Ex: 07 12 34 56 78"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                value={telecomPhone}
                onChangeText={setTelecomPhone}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Montant du crédit (FCFA)</Text>
              <TextInput
                style={[styles.inputBox, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                placeholder="Ex: 1000"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={telecomAmount}
                onChangeText={setTelecomAmount}
              />
            </View>

            <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.primary }]} onPress={handleBuyAirtime}>
              <Text style={styles.submitBtnText}>Acheter le crédit ({formatFCFA(Number(telecomAmount) || 0)})</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 3. DÉPÔT / RECHARGEMENT MOBILE MONEY */}
        {activeTab === 'DEPOSIT' && (
          <View style={styles.tabSection}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Recharger depuis un compte Mobile Money</Text>
            <View style={styles.operatorRow}>
              {(['ORANGE', 'MTN', 'MOOV'] as IvorianOperator[]).map((op) => {
                const isSelected = depositOperator === op;
                return (
                  <TouchableOpacity
                    key={op}
                    style={[
                      styles.operatorBtn,
                      {
                        backgroundColor: isSelected ? colors.primary : colors.card,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={() => setDepositOperator(op)}
                  >
                    <Text style={[styles.operatorBtnText, { color: isSelected ? '#FFFFFF' : colors.text }]}>
                      {op} Money
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Numéro émetteur</Text>
              <TextInput
                style={[styles.inputBox, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                placeholder="Numéro Mobile Money débité"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                value={depositPhone}
                onChangeText={setDepositPhone}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Montant du rechargement (FCFA)</Text>
              <TextInput
                style={[styles.inputBox, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                placeholder="Ex: 5000"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={depositAmount}
                onChangeText={setDepositAmount}
              />
            </View>

            <TouchableOpacity style={[styles.submitBtn, { backgroundColor: '#10B981' }]} onPress={handleDeposit}>
              <Text style={styles.submitBtnText}>Recharger mon portefeuille</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    padding: 6,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  scannerBtn: {
    padding: 6,
  },
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  tabItem: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '700',
  },
  content: {
    padding: 16,
    gap: 16,
  },
  tabSection: {
    gap: 14,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  providersGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  providerCard: {
    width: '48%',
    padding: 14,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerName: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  operatorRow: {
    flexDirection: 'row',
    gap: 10,
  },
  operatorBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  operatorBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputBox: {
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: '600',
  },
  submitBtn: {
    height: 52,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  errorBanner: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '700',
    backgroundColor: '#FEF2F2',
    padding: 10,
    borderRadius: 10,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    padding: 12,
    borderRadius: 12,
  },
  successText: {
    color: '#10B981',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
});
