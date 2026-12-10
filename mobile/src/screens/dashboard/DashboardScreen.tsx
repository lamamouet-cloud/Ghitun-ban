import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useColorScheme,
} from 'react-native';
import { User, QrCode, Share2, X, ShieldCheck } from 'lucide-react-native';
import { ScreenContainer } from '../../components/ScreenContainer';
import { BalanceCard } from '../../components/BalanceCard';
import { DynamicQRCode } from '../../components/DynamicQRCode';
import { QuickActions } from '../../components/QuickActions';
import { TransactionItem } from '../../components/TransactionItem';
import { EmptyState } from '../../components/EmptyState';
import { COLORS } from '../../constants/colors';
import { useWalletStore } from '../../store/useWalletStore';
import { Transaction } from '../../types';
import { formatFCFA, formatTransactionDate } from '../../utils/formatters';
import { ReceiptService } from '../../services/receiptGenerator';

interface DashboardScreenProps {
  onNavigateTransfer: () => void;
  onNavigatePayments: () => void;
  onNavigateTelecom: () => void;
  onNavigateVault: () => void;
  onNavigateProfile: () => void;
  onNavigateScanner: () => void;
  onNavigateDeposit: () => void;
}

export function DashboardScreen({
  onNavigateTransfer,
  onNavigatePayments,
  onNavigateTelecom,
  onNavigateVault,
  onNavigateProfile,
  onNavigateScanner,
  onNavigateDeposit,
}: DashboardScreenProps) {
  const systemScheme = useColorScheme();
  const { transactions, user, preferences } = useWalletStore();
  const isDark = preferences.themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  const handleShareReceipt = async () => {
    if (selectedTx) {
      await ReceiptService.shareReceiptPdf(selectedTx);
    }
  };

  return (
    <ScreenContainer>
      {/* Barre supérieure Wave */}
      <View style={styles.navBar}>
        <TouchableOpacity
          style={[styles.profileBtn, { backgroundColor: colors.cardSecondary }]}
          onPress={onNavigateProfile}
          activeOpacity={0.8}
        >
          <User size={20} color={colors.text} />
        </TouchableOpacity>

        <Text style={[styles.brandLogo, { color: colors.primary }]}>RAHIM MONEY</Text>

        <TouchableOpacity
          style={[styles.scannerBtn, { backgroundColor: colors.cardSecondary }]}
          onPress={onNavigateScanner}
          activeOpacity={0.8}
        >
          <QrCode size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      {/* Liste principale FlatList (Dashboard Wave) */}
      <FlatList
        data={transactions}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TransactionItem
            transaction={item}
            onPress={() => setSelectedTx(item)}
          />
        )}
        ListHeaderComponent={
          <View style={styles.headerComponent}>
            {/* 1. Carte de Solde Wave avec œil toggle */}
            <BalanceCard
              onDepositPress={onNavigateDeposit}
              onSendPress={onNavigateTransfer}
            />

            {/* 2. Centre : QR Code dynamique unique */}
            <DynamicQRCode />

            {/* 3. 4 Actions rapides : Transfert, Factures, Télécom, Coffre */}
            <QuickActions
              onTransfer={onNavigateTransfer}
              onPayments={onNavigatePayments}
              onTelecom={onNavigateTelecom}
              onVault={onNavigateVault}
            />

            {/* Titre section Historique */}
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Dernières opérations
              </Text>
              <Text style={[styles.countBadge, { color: colors.textSecondary }]}>
                {transactions.length} opération{transactions.length > 1 ? 's' : ''}
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          // État vide propre : 0 fausse donnée
          <EmptyState
            title="Aucune transaction"
            subtitle="Votre solde démarre à 0 FCFA. Effectuez un rechargement ou recevez un transfert pour démarrer."
          />
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      {/* Modal Reçu de Transaction & Partage PDF */}
      <Modal
        visible={Boolean(selectedTx)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedTx(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHeader}>
              <View style={styles.badgeRow}>
                <ShieldCheck size={18} color="#10B981" />
                <Text style={styles.badgeText}>Reçu Certifié UEMOA</Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedTx(null)}>
                <X size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {selectedTx && (
              <View style={styles.modalBody}>
                <Text style={[styles.modalAmount, { color: colors.text }]}>
                  {formatFCFA(selectedTx.amount)}
                </Text>
                <Text style={[styles.modalDate, { color: colors.textSecondary }]}>
                  {formatTransactionDate(selectedTx.timestamp)}
                </Text>

                <View style={[styles.detailTable, { backgroundColor: colors.cardSecondary }]}>
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Référence</Text>
                    <Text style={[styles.detailVal, { color: colors.text }]}>{selectedTx.reference}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Destinataire / Tiers</Text>
                    <Text style={[styles.detailVal, { color: colors.text }]}>
                      {selectedTx.recipientName || selectedTx.recipientPhone || '—'}
                    </Text>
                  </View>
                  {selectedTx.fee > 0 && (
                    <View style={styles.detailRow}>
                      <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Frais de service (1%)</Text>
                      <Text style={[styles.detailVal, { color: colors.text }]}>{formatFCFA(selectedTx.fee)}</Text>
                    </View>
                  )}
                  <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                    <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Total débité</Text>
                    <Text style={[styles.detailVal, { color: colors.primary, fontWeight: '800' }]}>
                      {formatFCFA(selectedTx.totalAmount)}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.shareBtn, { backgroundColor: colors.primary }]}
                  onPress={handleShareReceipt}
                  activeOpacity={0.8}
                >
                  <Share2 size={18} color="#FFFFFF" />
                  <Text style={styles.shareBtnText}>Partager le reçu PDF</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  navBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  profileBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandLogo: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  scannerBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerComponent: {
    paddingBottom: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    marginTop: 18,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  countBadge: {
    fontSize: 12,
    fontWeight: '600',
  },
  listContent: {
    paddingBottom: 40,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#10B981',
  },
  modalBody: {
    alignItems: 'center',
  },
  modalAmount: {
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  modalDate: {
    fontSize: 12,
    marginTop: 4,
    marginBottom: 20,
  },
  detailTable: {
    width: '100%',
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  detailLabel: {
    fontSize: 13,
  },
  detailVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  shareBtn: {
    width: '100%',
    height: 52,
    borderRadius: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 20,
  },
  shareBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
