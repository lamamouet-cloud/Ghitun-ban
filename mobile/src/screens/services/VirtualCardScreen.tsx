import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useColorScheme,
  Alert,
} from 'react-native';
import { ArrowLeft, CreditCard, ShieldCheck, Eye, EyeOff, Snowflake, Plus } from 'lucide-react-native';
import { ScreenContainer } from '../../components/ScreenContainer';
import { COLORS } from '../../constants/colors';
import { BiometricsService } from '../../services/biometrics';
import { useWalletStore } from '../../store/useWalletStore';
import { formatFCFA } from '../../utils/formatters';

interface VirtualCardScreenProps {
  onBack: () => void;
}

export function VirtualCardScreen({ onBack }: VirtualCardScreenProps) {
  const systemScheme = useColorScheme();
  const { virtualCards, createVirtualCard, toggleCardFreeze, preferences } = useWalletStore();
  const isDark = preferences.themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const [revealed, setRevealed] = useState(false);

  const activeCard = virtualCards.length > 0 ? virtualCards[0] : null;

  const handleRevealSensitiveData = async () => {
    if (revealed) {
      setRevealed(false);
      return;
    }

    const ok = await BiometricsService.authenticate(
      'Vérification biométrique pour afficher les coordonnées de votre carte'
    );
    if (ok) {
      setRevealed(true);
      // Masquer automatiquement après 30 secondes
      setTimeout(() => setRevealed(false), 30000);
    } else {
      Alert.alert('Authentification requise', 'Authentification biométrique requise pour afficher le numéro complet.');
    }
  };

  const handleCreateNewCard = async () => {
    await createVirtualCard('VISA');
    Alert.alert('Carte émise', 'Votre nouvelle carte virtuelle Visa UEMOA est prête.');
  };

  return (
    <ScreenContainer>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Carte Virtuelle</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={styles.content}>
        {activeCard ? (
          <View style={styles.cardContainer}>
            {/* Visuel Carte Bancaire */}
            <View
              style={[
                styles.cardVisual,
                { backgroundColor: activeCard.isFrozen ? '#334155' : '#0F172A' },
              ]}
            >
              <View style={styles.cardTop}>
                <Text style={styles.cardIssuer}>RAHIM MONEY</Text>
                <Text style={styles.cardBrand}>{activeCard.brand}</Text>
              </View>

              <View style={styles.chipRow}>
                <View style={styles.emvChip} />
                {activeCard.isFrozen && (
                  <View style={styles.frozenBadge}>
                    <Snowflake size={14} color="#38BDF8" />
                    <Text style={styles.frozenText}>CARTE GELÉE</Text>
                  </View>
                )}
              </View>

              <Text style={styles.cardNumber}>
                {revealed ? activeCard.panEncrypted : activeCard.maskedPan}
              </Text>

              <View style={styles.cardBottom}>
                <View>
                  <Text style={styles.cardHolderLabel}>TITULAIRE</Text>
                  <Text style={styles.cardHolderName}>{activeCard.cardHolder}</Text>
                </View>

                <View style={{ alignItems: 'center' }}>
                  <Text style={styles.cardHolderLabel}>EXP</Text>
                  <Text style={styles.cardHolderName}>{activeCard.expiryDate}</Text>
                </View>

                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.cardHolderLabel}>CVV</Text>
                  <Text style={styles.cardHolderName}>
                    {revealed ? activeCard.cvvEncrypted : '•••'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Actions de sécurité */}
            <View style={styles.cardActionsRow}>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                onPress={handleRevealSensitiveData}
              >
                {revealed ? <EyeOff size={18} color={colors.primary} /> : <Eye size={18} color={colors.primary} />}
                <Text style={[styles.actionBtnText, { color: colors.text }]}>
                  {revealed ? 'Masquer' : 'Voir CVV/Numéro'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                onPress={() => toggleCardFreeze(activeCard.id)}
              >
                <Snowflake size={18} color={activeCard.isFrozen ? '#38BDF8' : colors.textSecondary} />
                <Text style={[styles.actionBtnText, { color: colors.text }]}>
                  {activeCard.isFrozen ? 'Dégeler' : 'Geler la carte'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Plafonds de la carte */}
            <View style={[styles.limitsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.limitsTitle, { color: colors.text }]}>Plafonds de paiement</Text>
              <View style={styles.limitRow}>
                <Text style={{ fontSize: 13, color: colors.textSecondary }}>Plafond journalier</Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                  {formatFCFA(activeCard.dailyLimit)}
                </Text>
              </View>
              <View style={styles.limitRow}>
                <Text style={{ fontSize: 13, color: colors.textSecondary }}>Plafond mensuel</Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                  {formatFCFA(activeCard.monthlyLimit)}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.noCardContainer}>
            <View style={[styles.iconCircle, { backgroundColor: colors.primaryLight }]}>
              <CreditCard size={36} color={colors.primary} />
            </View>
            <Text style={[styles.noCardTitle, { color: colors.text }]}>Aucune carte active</Text>
            <Text style={[styles.noCardSub, { color: colors.textSecondary }]}>
              Activez votre carte virtuelle Visa internationale pour payer en ligne et sur les plateformes e-commerce.
            </Text>
            <TouchableOpacity
              style={[styles.createCardBtn, { backgroundColor: colors.primary }]}
              onPress={handleCreateNewCard}
            >
              <Plus size={18} color="#FFFFFF" />
              <Text style={styles.createCardBtnText}>Activer ma carte Visa</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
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
  content: {
    padding: 16,
    flex: 1,
  },
  cardContainer: {
    gap: 16,
  },
  cardVisual: {
    width: '100%',
    height: 210,
    borderRadius: 20,
    padding: 22,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 4,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardIssuer: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1,
  },
  cardBrand: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  emvChip: {
    width: 42,
    height: 32,
    borderRadius: 6,
    backgroundColor: '#FCD34D',
  },
  frozenBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
  },
  frozenText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '800',
  },
  cardNumber: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 2,
    fontFamily: 'monospace',
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardHolderLabel: {
    color: '#94A3B8',
    fontSize: 9,
    fontWeight: '700',
  },
  cardHolderName: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  cardActionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  actionBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  limitsCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  limitsTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  limitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  noCardContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  noCardTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
  },
  noCardSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
    marginBottom: 24,
  },
  createCardBtn: {
    height: 50,
    paddingHorizontal: 24,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  createCardBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
