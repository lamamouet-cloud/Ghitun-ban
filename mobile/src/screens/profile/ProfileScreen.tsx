import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
  useColorScheme,
  Alert,
} from 'react-native';
import {
  ArrowLeft,
  ShieldCheck,
  CreditCard,
  Moon,
  Fingerprint,
  LogOut,
  ChevronRight,
} from 'lucide-react-native';
import { ScreenContainer } from '../../components/ScreenContainer';
import { COLORS } from '../../constants/colors';
import { useWalletStore } from '../../store/useWalletStore';
import { formatFCFA } from '../../utils/formatters';

interface ProfileScreenProps {
  onBack: () => void;
  onNavigateKYC: () => void;
  onNavigateCard: () => void;
  onLogout: () => void;
}

export function ProfileScreen({
  onBack,
  onNavigateKYC,
  onNavigateCard,
  onLogout,
}: ProfileScreenProps) {
  const systemScheme = useColorScheme();
  const { user, wallet, preferences, setBiometricsEnabled, setThemeMode, logout } = useWalletStore();
  const isDark = preferences.themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const handleConfirmLogout = () => {
    Alert.alert(
      'Déconnexion',
      'Êtes-vous sûr de vouloir vous déconnecter de RAHIM MONEY ?',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Déconnexion',
          style: 'destructive',
          onPress: () => {
            logout();
            onLogout();
          },
        },
      ]
    );
  };

  return (
    <ScreenContainer>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Mon Profil & Sécurité</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* En-tête profil */}
        <View style={[styles.profileCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.avatar, { backgroundColor: colors.primaryLight }]}>
            <Text style={[styles.avatarText, { color: colors.primary }]}>
              {user?.firstName?.[0] || 'C'}
              {user?.lastName?.[0] || 'R'}
            </Text>
          </View>
          <Text style={[styles.userName, { color: colors.text }]}>
            {user ? `${user.firstName} ${user.lastName}` : 'Client RAHIM'}
          </Text>
          <Text style={[styles.userTag, { color: colors.primary }]}>
            {user?.rahimTag || '@client'}
          </Text>
          <Text style={[styles.userPhone, { color: colors.textSecondary }]}>
            {user?.phone || '+225 00 00 00 00 00'}
          </Text>

          <View style={styles.kycBadgeRow}>
            <View
              style={[
                styles.kycBadge,
                { backgroundColor: user?.kycStatus === 'VERIFIED' ? '#ECFDF5' : '#FFFBEB' },
              ]}
            >
              <ShieldCheck
                size={14}
                color={user?.kycStatus === 'VERIFIED' ? '#10B981' : '#F59E0B'}
              />
              <Text
                style={[
                  styles.kycBadgeText,
                  { color: user?.kycStatus === 'VERIFIED' ? '#10B981' : '#F59E0B' },
                ]}
              >
                {user?.kycStatus === 'VERIFIED' ? 'Niveau 2 · Vérifié' : 'Niveau 1 · Plafond Standard'}
              </Text>
            </View>
          </View>
        </View>

        {/* Plafonds actuels */}
        <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Plafonds de transaction</Text>
          <View style={styles.limitRow}>
            <Text style={{ fontSize: 13, color: colors.textSecondary }}>Limite quotidienne</Text>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
              {formatFCFA(wallet.dailyLimit)}
            </Text>
          </View>
          <View style={styles.limitRow}>
            <Text style={{ fontSize: 13, color: colors.textSecondary }}>Limite mensuelle</Text>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
              {formatFCFA(wallet.monthlyLimit)}
            </Text>
          </View>
        </View>

        {/* Actions Services */}
        <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity style={styles.rowItem} onPress={onNavigateKYC}>
            <View style={styles.rowLeft}>
              <ShieldCheck size={20} color={colors.primary} />
              <Text style={[styles.rowLabel, { color: colors.text }]}>Vérification d’identité (KYC)</Text>
            </View>
            <ChevronRight size={18} color={colors.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.rowItem, { borderTopWidth: 1, borderTopColor: colors.border }]} onPress={onNavigateCard}>
            <View style={styles.rowLeft}>
              <CreditCard size={20} color={colors.primary} />
              <Text style={[styles.rowLabel, { color: colors.text }]}>Gérer ma Carte Virtuelle</Text>
            </View>
            <ChevronRight size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Sécurité & Thème */}
        <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Préférences & Sécurité</Text>

          <View style={styles.rowItem}>
            <View style={styles.rowLeft}>
              <Fingerprint size={20} color={colors.primary} />
              <Text style={[styles.rowLabel, { color: colors.text }]}>Déverrouillage biométrique</Text>
            </View>
            <Switch
              value={preferences.biometricsEnabled}
              onValueChange={setBiometricsEnabled}
              trackColor={{ false: '#94A3B8', true: colors.primary }}
            />
          </View>

          <View style={[styles.rowItem, { borderTopWidth: 1, borderTopColor: colors.border }]}>
            <View style={styles.rowLeft}>
              <Moon size={20} color={colors.primary} />
              <Text style={[styles.rowLabel, { color: colors.text }]}>Mode Sombre</Text>
            </View>
            <Switch
              value={isDark}
              onValueChange={(val) => setThemeMode(val ? 'dark' : 'light')}
              trackColor={{ false: '#94A3B8', true: colors.primary }}
            />
          </View>
        </View>

        {/* Bouton Déconnexion */}
        <TouchableOpacity
          style={[styles.logoutBtn, { backgroundColor: isDark ? '#7F1D1D' : '#FEF2F2' }]}
          onPress={handleConfirmLogout}
        >
          <LogOut size={18} color="#EF4444" />
          <Text style={styles.logoutBtnText}>Se déconnecter</Text>
        </TouchableOpacity>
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
  content: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  profileCard: {
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '900',
  },
  userName: {
    fontSize: 18,
    fontWeight: '800',
  },
  userTag: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  userPhone: {
    fontSize: 12,
    marginTop: 2,
  },
  kycBadgeRow: {
    marginTop: 12,
  },
  kycBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  kycBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  sectionCard: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  limitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  rowItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  logoutBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    height: 50,
    borderRadius: 16,
    marginTop: 8,
  },
  logoutBtnText: {
    color: '#EF4444',
    fontSize: 14,
    fontWeight: '800',
  },
});
