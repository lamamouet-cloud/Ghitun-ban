import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, useColorScheme, TouchableOpacity, Alert } from 'react-native';
import { ShieldCheck, Lock, ArrowLeft } from 'lucide-react-native';
import { ScreenContainer } from '../../components/ScreenContainer';
import { NumericKeypad } from '../../components/NumericKeypad';
import { COLORS } from '../../constants/colors';
import { useWalletStore } from '../../store/useWalletStore';

interface PinAuthScreenProps {
  phone: string;
  firstName?: string;
  lastName?: string;
  onBack: () => void;
  onSuccessAuth: () => void;
}

export function PinAuthScreen({
  phone,
  firstName,
  lastName,
  onBack,
  onSuccessAuth,
}: PinAuthScreenProps) {
  const systemScheme = useColorScheme();
  const themeMode = useWalletStore((s) => s.preferences.themeMode);
  const isDark = themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const {
    hasRegisteredPin,
    preferences,
    register,
    loginWithPin,
    loginWithBiometrics,
  } = useWalletStore();

  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [step, setStep] = useState<'ENTER_PIN' | 'CONFIRM_PIN'>(
    hasRegisteredPin ? 'ENTER_PIN' : 'ENTER_PIN'
  );
  const [errorMessage, setErrorMessage] = useState('');

  // Proposer la biométrie automatiquement si l'utilisateur l'a activée
  useEffect(() => {
    if (hasRegisteredPin && preferences.biometricsEnabled) {
      void triggerBiometrics();
    }
  }, []);

  const triggerBiometrics = async () => {
    const res = await loginWithBiometrics();
    if (res.success) {
      onSuccessAuth();
    }
  };

  const handleDigitPress = (digit: string) => {
    setErrorMessage('');
    if (step === 'ENTER_PIN') {
      if (pin.length < 4) {
        const nextPin = pin + digit;
        setPin(nextPin);
        if (nextPin.length === 4) {
          if (hasRegisteredPin) {
            void processLogin(nextPin);
          } else {
            // Mode création : passer à la confirmation
            setTimeout(() => {
              setStep('CONFIRM_PIN');
            }, 150);
          }
        }
      }
    } else {
      if (confirmPin.length < 4) {
        const nextConfirm = confirmPin + digit;
        setConfirmPin(nextConfirm);
        if (nextConfirm.length === 4) {
          void processRegistration(pin, nextConfirm);
        }
      }
    }
  };

  const handleDeletePress = () => {
    setErrorMessage('');
    if (step === 'ENTER_PIN') {
      setPin((p) => p.slice(0, -1));
    } else {
      setConfirmPin((p) => p.slice(0, -1));
    }
  };

  const processLogin = async (enteredPin: string) => {
    const res = await loginWithPin(enteredPin);
    if (res.success) {
      onSuccessAuth();
    } else {
      setErrorMessage(res.error || 'Code PIN incorrect.');
      setPin('');
    }
  };

  const processRegistration = async (p1: string, p2: string) => {
    if (p1 !== p2) {
      setErrorMessage('Les deux codes PIN ne correspondent pas.');
      setConfirmPin('');
      setStep('ENTER_PIN');
      setPin('');
      return;
    }

    const ok = await register(
      phone,
      firstName || 'Client',
      lastName || 'RAHIM',
      p1
    );

    if (ok) {
      Alert.alert(
        'Compte créé avec succès',
        'Votre code PIN a été chiffré et stocké de manière sécurisée.',
        [{ text: 'Commencer', onPress: onSuccessAuth }]
      );
    } else {
      setErrorMessage('Erreur lors de la création du compte.');
      setStep('ENTER_PIN');
      setPin('');
      setConfirmPin('');
    }
  };

  return (
    <ScreenContainer>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: colors.textSecondary }]}>Sécurité RAHIM MONEY</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={styles.centerContent}>
        <View style={[styles.shieldCircle, { backgroundColor: colors.primaryLight }]}>
          {hasRegisteredPin ? (
            <Lock size={32} color={colors.primary} />
          ) : (
            <ShieldCheck size={32} color={colors.primary} />
          )}
        </View>

        <Text style={[styles.title, { color: colors.text }]}>
          {hasRegisteredPin
            ? 'Entrez votre code PIN'
            : step === 'ENTER_PIN'
            ? 'Créez un code PIN secret'
            : 'Confirmez votre code PIN'}
        </Text>

        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {hasRegisteredPin
            ? 'Saisissez votre code confidentiel à 4 chiffres.'
            : step === 'ENTER_PIN'
            ? 'Ce code à 4 chiffres servira à valider tous vos transferts.'
            : 'Saisissez le même code pour confirmer.'}
        </Text>

        {errorMessage ? (
          <Text style={styles.errorText}>{errorMessage}</Text>
        ) : null}

        <NumericKeypad
          pinValue={step === 'ENTER_PIN' ? pin : confirmPin}
          onDigitPress={handleDigitPress}
          onDeletePress={handleDeletePress}
          onBiometricPress={hasRegisteredPin ? triggerBiometrics : undefined}
          showBiometrics={hasRegisteredPin && preferences.biometricsEnabled}
        />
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
  topTitle: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  centerContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  shieldCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 6,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 290,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 10,
    textAlign: 'center',
  },
});
