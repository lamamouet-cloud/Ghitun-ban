import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PhoneLoginScreen } from './src/screens/auth/PhoneLoginScreen';
import { PinAuthScreen } from './src/screens/auth/PinAuthScreen';
import { DashboardScreen } from './src/screens/dashboard/DashboardScreen';
import { TransferScreen } from './src/screens/transfer/TransferScreen';
import { PaymentsHubScreen } from './src/screens/payments/PaymentsHubScreen';
import { QRScannerScreen } from './src/screens/payments/QRScannerScreen';
import { VaultScreen } from './src/screens/services/VaultScreen';
import { VirtualCardScreen } from './src/screens/services/VirtualCardScreen';
import { ProfileScreen } from './src/screens/profile/ProfileScreen';
import { KYCScreen } from './src/screens/profile/KYCScreen';
import { useWalletStore } from './src/store/useWalletStore';

type AppNavigationRoute =
  | 'DASHBOARD'
  | 'TRANSFER'
  | 'PAYMENTS'
  | 'TELECOM'
  | 'DEPOSIT'
  | 'VAULT'
  | 'CARD'
  | 'PROFILE'
  | 'KYC'
  | 'SCANNER';

export default function App() {
  const {
    isInitialized,
    isLoading,
    isAuthenticated,
    hasRegisteredPin,
    initApp,
  } = useWalletStore();

  const [authStep, setAuthStep] = useState<'PHONE' | 'PIN'>('PHONE');
  const [pendingPhone, setPendingPhone] = useState('');
  const [pendingFirstName, setPendingFirstName] = useState('');
  const [pendingLastName, setPendingLastName] = useState('');

  const [currentRoute, setCurrentRoute] = useState<AppNavigationRoute>('DASHBOARD');

  useEffect(() => {
    void initApp();
  }, []);

  // Affichage écran de chargement initial
  if (!isInitialized || isLoading) {
    return (
      <View style={styles.centerLoading}>
        <ActivityIndicator size="large" color="#1E60FF" />
      </View>
    );
  }

  // Écran d'authentification native
  if (!isAuthenticated) {
    if (authStep === 'PHONE') {
      return (
        <SafeAreaProvider>
          <PhoneLoginScreen
            onSuccessPhone={(phone, fName, lName) => {
              setPendingPhone(phone);
              setPendingFirstName(fName || '');
              setPendingLastName(lName || '');
              setAuthStep('PIN');
            }}
          />
        </SafeAreaProvider>
      );
    }

    return (
      <SafeAreaProvider>
        <PinAuthScreen
          phone={pendingPhone}
          firstName={pendingFirstName}
          lastName={pendingLastName}
          onBack={() => setAuthStep('PHONE')}
          onSuccessAuth={() => setCurrentRoute('DASHBOARD')}
        />
      </SafeAreaProvider>
    );
  }

  // Navigation dans l'application authentifiée
  return (
    <SafeAreaProvider>
      {currentRoute === 'DASHBOARD' && (
        <DashboardScreen
          onNavigateTransfer={() => setCurrentRoute('TRANSFER')}
          onNavigatePayments={() => setCurrentRoute('PAYMENTS')}
          onNavigateTelecom={() => setCurrentRoute('TELECOM')}
          onNavigateVault={() => setCurrentRoute('VAULT')}
          onNavigateProfile={() => setCurrentRoute('PROFILE')}
          onNavigateScanner={() => setCurrentRoute('SCANNER')}
          onNavigateDeposit={() => setCurrentRoute('DEPOSIT')}
        />
      )}

      {currentRoute === 'TRANSFER' && (
        <TransferScreen onBack={() => setCurrentRoute('DASHBOARD')} />
      )}

      {currentRoute === 'PAYMENTS' && (
        <PaymentsHubScreen
          initialTab="BILLS"
          onBack={() => setCurrentRoute('DASHBOARD')}
          onOpenScanner={() => setCurrentRoute('SCANNER')}
        />
      )}

      {currentRoute === 'TELECOM' && (
        <PaymentsHubScreen
          initialTab="TELECOM"
          onBack={() => setCurrentRoute('DASHBOARD')}
          onOpenScanner={() => setCurrentRoute('SCANNER')}
        />
      )}

      {currentRoute === 'DEPOSIT' && (
        <PaymentsHubScreen
          initialTab="DEPOSIT"
          onBack={() => setCurrentRoute('DASHBOARD')}
          onOpenScanner={() => setCurrentRoute('SCANNER')}
        />
      )}

      {currentRoute === 'VAULT' && (
        <VaultScreen onBack={() => setCurrentRoute('DASHBOARD')} />
      )}

      {currentRoute === 'CARD' && (
        <VirtualCardScreen onBack={() => setCurrentRoute('DASHBOARD')} />
      )}

      {currentRoute === 'PROFILE' && (
        <ProfileScreen
          onBack={() => setCurrentRoute('DASHBOARD')}
          onNavigateKYC={() => setCurrentRoute('KYC')}
          onNavigateCard={() => setCurrentRoute('CARD')}
          onLogout={() => {
            setAuthStep('PHONE');
            setCurrentRoute('DASHBOARD');
          }}
        />
      )}

      {currentRoute === 'KYC' && (
        <KYCScreen onBack={() => setCurrentRoute('PROFILE')} />
      )}

      {currentRoute === 'SCANNER' && (
        <QRScannerScreen
          onClose={() => setCurrentRoute('DASHBOARD')}
          onCodeScanned={(data) => {
            setCurrentRoute('TRANSFER');
          }}
        />
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centerLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
});
