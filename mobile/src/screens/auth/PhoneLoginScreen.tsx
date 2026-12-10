import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useColorScheme,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Smartphone, CheckCircle, ArrowRight } from 'lucide-react-native';
import { ScreenContainer } from '../../components/ScreenContainer';
import { COLORS } from '../../constants/colors';
import { useWalletStore } from '../../store/useWalletStore';
import { validateIvorianPhone } from '../../utils/formatters';

interface PhoneLoginScreenProps {
  onSuccessPhone: (phone: string, firstName?: string, lastName?: string) => void;
}

export function PhoneLoginScreen({ onSuccessPhone }: PhoneLoginScreenProps) {
  const systemScheme = useColorScheme();
  const themeMode = useWalletStore((s) => s.preferences.themeMode);
  const isDark = themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const { hasRegisteredPin, user } = useWalletStore();

  const [rawPhone, setRawPhone] = useState(user?.phone ? user.phone.replace('+225', '') : '');
  const [firstName, setFirstName] = useState(user?.firstName || '');
  const [lastName, setLastName] = useState(user?.lastName || '');
  const [errorMessage, setErrorMessage] = useState('');

  const phoneCheck = validateIvorianPhone(rawPhone);

  const handleContinue = () => {
    setErrorMessage('');
    if (!phoneCheck.isValid) {
      setErrorMessage(phoneCheck.error || 'Veuillez saisir un numéro ivoirien valide.');
      return;
    }

    if (!hasRegisteredPin) {
      if (!firstName.trim() || !lastName.trim()) {
        setErrorMessage('Veuillez renseigner votre prénom et votre nom.');
        return;
      }
    }

    onSuccessPhone(phoneCheck.normalized, firstName.trim(), lastName.trim());
  };

  return (
    <ScreenContainer>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <View style={[styles.iconCircle, { backgroundColor: colors.primaryLight }]}>
              <Smartphone size={32} color={colors.primary} />
            </View>
            <Text style={[styles.brandTitle, { color: colors.primary }]}>RAHIM MONEY</Text>
            <Text style={[styles.title, { color: colors.text }]}>
              {hasRegisteredPin ? 'Bon retour parmi nous' : 'Créer votre compte'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Entrez votre numéro de téléphone mobile de Côte d'Ivoire (+225) à 10 chiffres.
            </Text>
          </View>

          <View style={styles.formCard}>
            {/* Si premier enregistrement, demander Prénom et Nom */}
            {!hasRegisteredPin && (
              <View style={styles.nameRow}>
                <View style={styles.inputCol}>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Prénom</Text>
                  <TextInput
                    style={[styles.textInput, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                    placeholder="Ex: Amadou"
                    placeholderTextColor={colors.textMuted}
                    value={firstName}
                    onChangeText={setFirstName}
                    autoCapitalize="words"
                  />
                </View>
                <View style={styles.inputCol}>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Nom</Text>
                  <TextInput
                    style={[styles.textInput, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                    placeholder="Ex: Koné"
                    placeholderTextColor={colors.textMuted}
                    value={lastName}
                    onChangeText={setLastName}
                    autoCapitalize="characters"
                  />
                </View>
              </View>
            )}

            {/* Saisie numéro téléphone ivoirien */}
            <View style={styles.phoneSection}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Numéro de téléphone</Text>
              <View style={[styles.phoneInputRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={[styles.countryPrefix, { backgroundColor: colors.cardSecondary }]}>
                  <Text style={[styles.countryText, { color: colors.text }]}>🇨🇮 +225</Text>
                </View>
                <TextInput
                  style={[styles.phoneTextInput, { color: colors.text }]}
                  placeholder="07 00 00 00 00"
                  placeholderTextColor={colors.textMuted}
                  value={rawPhone}
                  onChangeText={(text) => {
                    setErrorMessage('');
                    setRawPhone(text);
                  }}
                  keyboardType="phone-pad"
                  maxLength={14}
                  autoFocus
                />
              </View>

              {/* Badge opérateur détecté en direct */}
              {phoneCheck.isValid && phoneCheck.operator && (
                <View style={styles.operatorBadgeRow}>
                  <CheckCircle size={14} color="#10B981" />
                  <Text style={[styles.operatorText, { color: colors.textSecondary }]}>
                    Opérateur détecté :{' '}
                    <Text style={{ fontWeight: '800', color: colors.primary }}>
                      {phoneCheck.operator} Côte d'Ivoire
                    </Text>
                  </Text>
                </View>
              )}
            </View>

            {errorMessage ? (
              <Text style={styles.errorText}>{errorMessage}</Text>
            ) : null}

            <TouchableOpacity
              style={[
                styles.submitBtn,
                { backgroundColor: phoneCheck.isValid ? colors.primary : colors.cardSecondary },
              ]}
              onPress={handleContinue}
              disabled={!phoneCheck.isValid}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.submitBtnText,
                  { color: phoneCheck.isValid ? '#FFFFFF' : colors.textMuted },
                ]}
              >
                Continuer
              </Text>
              <ArrowRight size={18} color={phoneCheck.isValid ? '#FFFFFF' : colors.textMuted} />
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 24,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 28,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: 6,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
  formCard: {
    gap: 16,
  },
  nameRow: {
    flexDirection: 'row',
    gap: 12,
  },
  inputCol: {
    flex: 1,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  textInput: {
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: '600',
  },
  phoneSection: {
    marginTop: 4,
  },
  phoneInputRow: {
    flexDirection: 'row',
    height: 54,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
  },
  countryPrefix: {
    height: '100%',
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  countryText: {
    fontSize: 14,
    fontWeight: '700',
  },
  phoneTextInput: {
    flex: 1,
    height: '100%',
    paddingHorizontal: 14,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  operatorBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 4,
  },
  operatorText: {
    fontSize: 12,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  submitBtn: {
    height: 52,
    borderRadius: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
