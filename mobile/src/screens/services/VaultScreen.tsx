import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useColorScheme,
  Alert,
} from 'react-native';
import { ArrowLeft, Lock, Plus, CheckCircle, PiggyBank } from 'lucide-react-native';
import { ScreenContainer } from '../../components/ScreenContainer';
import { EmptyState } from '../../components/EmptyState';
import { COLORS } from '../../constants/colors';
import { useWalletStore } from '../../store/useWalletStore';
import { VaultGoal } from '../../types';
import { formatFCFA } from '../../utils/formatters';

interface VaultScreenProps {
  onBack: () => void;
}

export function VaultScreen({ onBack }: VaultScreenProps) {
  const systemScheme = useColorScheme();
  const { wallet, vaultGoals, createVaultGoal, depositToVault, preferences } = useWalletStore();
  const isDark = preferences.themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [targetAmountStr, setTargetAmountStr] = useState('');
  const [deadlineStr, setDeadlineStr] = useState('31/12/2026');

  // Modal de versement
  const [depositModalVisible, setDepositModalVisible] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState<VaultGoal | null>(null);
  const [depositAmountStr, setDepositAmountStr] = useState('');

  const handleCreate = async () => {
    const target = Number(targetAmountStr);
    if (!goalName.trim() || target <= 0) {
      Alert.alert('Champs invalides', 'Veuillez saisir un nom et un montant cible.');
      return;
    }

    await createVaultGoal(goalName.trim(), target, deadlineStr);
    setCreateModalVisible(false);
    setGoalName('');
    setTargetAmountStr('');
  };

  const handleDepositToGoal = async () => {
    if (!selectedGoal) return;
    const amt = Number(depositAmountStr);
    if (amt <= 0) {
      Alert.alert('Montant invalide', 'Veuillez saisir un montant supérieur à 0 FCFA.');
      return;
    }

    const res = await depositToVault(selectedGoal.id, amt);
    if (res.success) {
      Alert.alert('Versement réussi', `${formatFCFA(amt)} ont été transférés dans votre coffre.`);
      setDepositModalVisible(false);
      setDepositAmountStr('');
      setSelectedGoal(null);
    } else {
      Alert.alert('Erreur', res.error || 'Solde insuffisant.');
    }
  };

  return (
    <ScreenContainer>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Coffre & Épargne</Text>
        <TouchableOpacity onPress={() => setCreateModalVisible(true)} style={styles.addBtn}>
          <Plus size={22} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <FlatList
        data={vaultGoals}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={[styles.heroCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.iconCircle, { backgroundColor: '#F3E8FF' }]}>
              <PiggyBank size={28} color="#8B5CF6" />
            </View>
            <Text style={[styles.heroLabel, { color: colors.textSecondary }]}>Épargne totale sécurisée</Text>
            <Text style={[styles.heroBalance, { color: colors.text }]}>
              {formatFCFA(wallet.vaultBalance)}
            </Text>
            <Text style={[styles.heroSub, { color: colors.textMuted }]}>
              Fonds protégés contre les dépenses impulsives
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const progress = Math.min(1, item.targetAmount > 0 ? item.currentAmount / item.targetAmount : 0);
          return (
            <View style={[styles.goalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.goalTop}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.goalName, { color: colors.text }]}>{item.name}</Text>
                  <Text style={[styles.goalDeadline, { color: colors.textSecondary }]}>
                    Échéance : {item.deadline}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.depositBtn, { backgroundColor: colors.primary }]}
                  onPress={() => {
                    setSelectedGoal(item);
                    setDepositModalVisible(true);
                  }}
                >
                  <Text style={styles.depositBtnText}>+ Alimenter</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.progressContainer}>
                <View style={[styles.progressBarBg, { backgroundColor: colors.cardSecondary }]}>
                  <View style={[styles.progressBarFill, { width: `${progress * 100}%`, backgroundColor: colors.primary }]} />
                </View>
                <View style={styles.progressLabels}>
                  <Text style={[styles.currentText, { color: colors.text }]}>
                    {formatFCFA(item.currentAmount)}
                  </Text>
                  <Text style={[styles.targetText, { color: colors.textSecondary }]}>
                    Cible : {formatFCFA(item.targetAmount)} ({(progress * 100).toFixed(0)}%)
                  </Text>
                </View>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            title="Aucun coffre créé"
            subtitle="Créez votre premier objectif d'épargne (projet, urgence, loyer) pour bloquer vos fonds en toute sécurité."
          />
        }
        contentContainerStyle={{ paddingBottom: 40 }}
      />

      {/* Modal Création Objectif */}
      <Modal visible={createModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Créer un nouvel objectif</Text>
            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Nom de l'objectif</Text>
              <TextInput
                style={[styles.inputBox, { backgroundColor: colors.cardSecondary, color: colors.text }]}
                placeholder="Ex: Épargne Loyer / Moto"
                placeholderTextColor={colors.textMuted}
                value={goalName}
                onChangeText={setGoalName}
              />
            </View>
            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Montant cible (FCFA)</Text>
              <TextInput
                style={[styles.inputBox, { backgroundColor: colors.cardSecondary, color: colors.text }]}
                placeholder="Ex: 500000"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={targetAmountStr}
                onChangeText={setTargetAmountStr}
              />
            </View>
            <View style={styles.modalBtns}>
              <TouchableOpacity onPress={() => setCreateModalVisible(false)} style={styles.cancelBtn}>
                <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>Annuler</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleCreate} style={[styles.confirmBtn, { backgroundColor: colors.primary }]}>
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Créer le coffre</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Versement vers le Coffre */}
      <Modal visible={depositModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Alimenter : {selectedGoal?.name}
            </Text>
            <Text style={{ fontSize: 13, color: colors.textSecondary, marginBottom: 16 }}>
              Solde disponible à transférer : {formatFCFA(wallet.balance)}
            </Text>
            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Montant à verser (FCFA)</Text>
              <TextInput
                style={[styles.inputBox, { backgroundColor: colors.cardSecondary, color: colors.text }]}
                placeholder="Ex: 25000"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={depositAmountStr}
                onChangeText={setDepositAmountStr}
                autoFocus
              />
            </View>
            <View style={styles.modalBtns}>
              <TouchableOpacity onPress={() => setDepositModalVisible(false)} style={styles.cancelBtn}>
                <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>Annuler</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleDepositToGoal} style={[styles.confirmBtn, { backgroundColor: '#8B5CF6' }]}>
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Confirmer le versement</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  addBtn: {
    padding: 6,
  },
  heroCard: {
    margin: 16,
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  heroLabel: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  heroBalance: {
    fontSize: 32,
    fontWeight: '900',
    marginTop: 4,
  },
  heroSub: {
    fontSize: 12,
    marginTop: 4,
  },
  goalCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
  },
  goalTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  goalName: {
    fontSize: 15,
    fontWeight: '800',
  },
  goalDeadline: {
    fontSize: 12,
    marginTop: 2,
  },
  depositBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  depositBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  progressContainer: {
    marginTop: 14,
  },
  progressBarBg: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  currentText: {
    fontSize: 12,
    fontWeight: '700',
  },
  targetText: {
    fontSize: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 14,
  },
  inputGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  inputBox: {
    height: 50,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: '600',
  },
  modalBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 12,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  confirmBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    justifyContent: 'center',
  },
});
