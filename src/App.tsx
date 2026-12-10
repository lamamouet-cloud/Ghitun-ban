import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  Banknote,
  BarChart3,
  CreditCard,
  Gift,
  Grid2x2,
  Home,
  Landmark,
  Lock,
  Moon,
  PiggyBank,
  ReceiptText,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sun,
} from 'lucide-react';
import {
  fetchCoreSnapshot,
  subscribeCoreChange,
  type CoreHydrationPayload,
} from './services/coreData';
import type {
  AppSection,
  EnvironmentMode,
  TransactionDoc,
} from './types/rahim';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RahimLogo } from './components/RahimLogo';
import { AuthOnboarding } from './components/AuthOnboarding';
import { ReceiptModal } from './components/ReceiptModal';
import { QrScannerModal } from './components/QrScannerModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SecurityUnlockModal } from './components/SecurityUnlockModal';
import { HomeView } from './views/HomeView';
import { TopupWithdrawView } from './views/TopupWithdrawView';
import { TransferView } from './views/TransferView';
import { PaymentsView } from './views/PaymentsView';
import { CardsView, PispiView, VaultView } from './views/VaultCardsPispiViews';
import { BankView, ExpensesView, GiftsView, InsuranceView } from './views/LifestyleAndAnalyticsViews';
import { HistoryView, MoreMenuView, SettingsView, SupportView } from './views/SettingsSupportMoreViews';
import { CreditView } from './views/CreditView';
import { MarketplaceSalesView } from './views/MarketplaceSalesView';
import { WebAccessView } from './views/WebAccessView';
import { PublicDiscoverView } from './views/PublicDiscoverView';
import { ShareAppModal } from './components/ShareAppModal';
import { AdminPortal } from './views/AdminPortal';

function RahimMoneyApp() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('rahim_theme') === 'dark';
    }
    return false;
  });

  const [authReady, setAuthReady] = useState(false);
  const [hydrating, setHydrating] = useState(false);
  const [snapshot, setSnapshot] = useState<CoreHydrationPayload | null>(null);
  const [adminPortalMode, setAdminPortalMode] = useState(false);
  const [publicDiscoverMode, setPublicDiscoverMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname.toLowerCase();
    const qs = new URLSearchParams(window.location.search);
    return p === '/decouvrir' || p === '/vitrine' || qs.get('page') === 'decouvrir';
  });

  const [section, setSection] = useState<AppSection>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (
        params.get('page') === 'share' ||
        params.get('page') === 'apk' ||
        window.location.hash === '#share' ||
        window.location.hash === '#apk'
      ) {
        return 'share';
      }
    }
    return 'home';
  });
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [environment, setEnvironment] = useState<EnvironmentMode>('sandbox');
  const [activeReceipt, setActiveReceipt] = useState<TransactionDoc | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedRecipient, setScannedRecipient] = useState<{
    name: string;
    identifier: string;
    amount?: number;
  } | null>(null);
  const [scannedPispiAlias, setScannedPispiAlias] = useState<string | null>(null);
  const [appLocked, setAppLocked] = useState(false);
  const [securityEnrollMode, setSecurityEnrollMode] = useState<'enroll_biometric' | 'enroll_photo' | null>(null);
  const initialLockCheckedRef = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('rahim_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('rahim_theme', 'light');
    }
  }, [darkMode]);

  const refreshCoreState = useCallback(async () => {
    setHydrating(true);
    try {
      const data = await fetchCoreSnapshot();
      setSnapshot(data);
      if (
        data &&
        !initialLockCheckedRef.current &&
        (data.security.biometricEnabled || data.security.photoLockEnabled)
      ) {
        initialLockCheckedRef.current = true;
        setAppLocked(true);
      }
    } finally {
      setAuthReady(true);
      setHydrating(false);
    }
  }, []);

  useEffect(() => {
    void refreshCoreState();
    const unsub = subscribeCoreChange(() => {
      void refreshCoreState();
    });
    return unsub;
  }, [refreshCoreState]);

  if (adminPortalMode) {
    return (
      <AdminPortal
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onExitAdmin={() => {
          setAdminPortalMode(false);
          void refreshCoreState();
        }}
      />
    );
  }

  if (publicDiscoverMode) {
    return (
      <PublicDiscoverView
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onEnterApp={() => {
          setPublicDiscoverMode(false);
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, '', '/?access=web');
          }
        }}
      />
    );
  }

  if (!authReady || (hydrating && !snapshot)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#07142E] text-white gap-5 px-6">
        <RahimLogo size={48} />
        <div className="w-40 h-1 rounded-full bg-white/15 overflow-hidden">
          <div className="w-1/2 h-full bg-[#0057FF] rounded-full animate-pulse" />
        </div>
        <p className="text-xs font-medium text-slate-300 text-center">
          Initialisation sécurisée de votre espace financier UEMOA...
        </p>
      </div>
    );
  }

  const needsSetup =
    !snapshot || !snapshot.security.pinHash || !snapshot.security.phoneVerified;
  if (needsSetup) {
    return (
      <AuthOnboarding
        currentUserId={snapshot?.account.uid || null}
        currentUserEmail={snapshot?.profile.email}
        profile={snapshot?.profile || null}
        security={snapshot?.security || null}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onOpenAdmin={() => setAdminPortalMode(true)}
        onSetupComplete={refreshCoreState}
      />
    );
  }

  const {
    account,
    profile,
    security,
    wallet,
    iban,
    pispiProfile,
    pispiRequests,
    transactions,
    beneficiaries,
    paymentMethods,
    goals,
    cards,
    notifications,
    referrals,
    tickets,
    budget,
    userSessions,
    loginLogs,
    depositRequests,
    withdrawalRequests,
    depositChannels,
    insuranceOptions,
    insuranceRequests,
    creditOptions,
    creditRequests,
    salesCategories,
    salesProducts,
    mySalesProducts,
  } = snapshot;

  const sidebarLinks: { id: AppSection; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Accueil', icon: <Home className="w-4 h-4" /> },
    { id: 'topup', label: 'Recharger / Retirer', icon: <ArrowDownToLine className="w-4 h-4" /> },
    { id: 'transfer', label: 'Transfert', icon: <ArrowLeftRight className="w-4 h-4" /> },
    { id: 'payments', label: 'Paiements', icon: <ReceiptText className="w-4 h-4" /> },
    { id: 'credit', label: 'Crédit', icon: <Banknote className="w-4 h-4" /> },
    { id: 'sales', label: 'Vente & Produits', icon: <ShoppingBag className="w-4 h-4" /> },
    { id: 'insurance', label: 'Assurances', icon: <Shield className="w-4 h-4" /> },
    { id: 'vault', label: 'Coffre', icon: <PiggyBank className="w-4 h-4" /> },
    { id: 'cards', label: 'Carte', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'pispi', label: 'PI-SPI', icon: <Landmark className="w-4 h-4" /> },
    { id: 'gifts', label: 'Cadeaux', icon: <Gift className="w-4 h-4" /> },
    { id: 'expenses', label: 'Dépenses', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'more', label: 'Plus de services', icon: <Grid2x2 className="w-4 h-4" /> },
    { id: 'share', label: "Télécharger & Partager", icon: <Share2 className="w-4 h-4" /> },
    { id: 'settings', label: 'Paramètres', icon: <Settings className="w-4 h-4" /> },
  ];

  const handleQrDetected = (payload: {
    type: 'merchant' | 'user' | 'pispi';
    identifier: string;
    name: string;
    amount?: number;
  }) => {
    setScannerOpen(false);
    if (payload.type === 'merchant') {
      setSection('payments');
    } else if (payload.type === 'pispi') {
      setScannedPispiAlias(payload.identifier);
      setSection('pispi');
    } else {
      setScannedRecipient({
        name: payload.name,
        identifier: payload.identifier,
        amount: payload.amount,
      });
      setSection('transfer');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#040B1A] text-[#07142E] dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-[#0B1730] border-r border-slate-200 dark:border-slate-800 px-4 py-5 justify-between no-print">
        <div className="space-y-6">
          <div className="px-2">
            <RahimLogo size={34} />
          </div>
          <nav className="space-y-1">
            {sidebarLinks.map((link) => {
              const active = section === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => setSection(link.id)}
                  className={`w-full min-h-[42px] px-3 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0057FF] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {link.icon}
                  <span>{link.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setAdminPortalMode(true)}
              className="w-full min-h-[42px] px-3 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors whitespace-nowrap text-[#0057FF] dark:text-[#60A5FA] hover:bg-blue-50 dark:hover:bg-blue-950/30"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Portail Administration</span>
            </button>
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setSection('settings')}
          className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900 flex items-center gap-3 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <img
            src="/src/assets/images/rahim_avatar_default_1796712603937.jpg"
            alt="Avatar utilisateur"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#07142E] dark:text-white truncate">
              {account.displayName}
            </p>
            <p className="text-[11px] font-mono text-slate-500 truncate">
              @{account.rahimTag}
            </p>
          </div>
        </button>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen pb-20 lg:pb-8">
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-8 bg-white/90 dark:bg-[#0B1730]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3">
            <div className="lg:hidden">
              <RahimLogo size={28} />
            </div>
            <span className="hidden lg:inline text-sm font-bold text-[#07142E] dark:text-white">
              {section === 'home'
                ? 'Tableau de bord'
                : sidebarLinks.find((l) => l.id === section)?.label || 'Services'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {(security.biometricEnabled || security.photoLockEnabled) && (
              <button
                type="button"
                onClick={() => setAppLocked(true)}
                title="Verrouiller l'application"
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-[#0057FF]" />
                <span className="hidden sm:inline">Verrouiller</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Partager l&apos;App</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminPortalMode(true)}
              className="lg:hidden min-h-[38px] px-2.5 rounded-xl bg-[#07142E] dark:bg-[#0057FF] text-white text-xs font-semibold whitespace-nowrap"
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Basculer mode clair / sombre"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[#07142E] dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <OfflineIndicator />

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6">
          {account.accountStatus === 'suspended' ? (
            <div className="p-6 rounded-3xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-2">
              <h2 className="font-display text-lg font-bold text-red-700 dark:text-red-300">
                Compte temporairement suspendu
              </h2>
              <p className="text-xs text-red-600 dark:text-red-400">
                Votre compte est soumis à une restriction administrative de conformité. Contactez le support client.
              </p>
            </div>
          ) : (
            <>
              {section === 'home' && (
                <HomeView
                  account={account}
                  wallet={wallet}
                  iban={iban}
                  pispiProfile={pispiProfile}
                  environment={environment}
                  onChangeEnvironment={setEnvironment}
                  transactions={transactions}
                  notifications={notifications}
                  onNavigate={setSection}
                  onOpenScanner={() => setScannerOpen(true)}
                  onSelectTransaction={setActiveReceipt}
                />
              )}
              {section === 'topup' && (
                <TopupWithdrawView
                  account={account}
                  profile={profile}
                  security={security}
                  wallet={wallet}
                  depositRequests={depositRequests}
                  withdrawalRequests={withdrawalRequests}
                  depositChannels={depositChannels}
                />
              )}
              {section === 'transfer' && (
                <TransferView
                  account={account}
                  security={security}
                  wallet={wallet}
                  environment={environment}
                  beneficiaries={beneficiaries}
                  initialRecipient={scannedRecipient}
                  onOpenScanner={() => setScannerOpen(true)}
                  onSuccessReceipt={setActiveReceipt}
                />
              )}
              {(section === 'payments' ||
                section === 'airtime' ||
                section === 'internet' ||
                section === 'bills') && (
                <PaymentsView
                  account={account}
                  security={security}
                  wallet={wallet}
                  environment={environment}
                  defaultTab={
                    section === 'airtime'
                      ? 'airtime'
                      : section === 'internet'
                        ? 'internet'
                        : section === 'bills'
                          ? 'bills'
                          : 'merchant'
                  }
                  transactions={transactions}
                  onOpenScanner={() => setScannerOpen(true)}
                  onSuccessReceipt={setActiveReceipt}
                />
              )}
              {section === 'vault' && (
                <VaultView
                  account={account}
                  security={security}
                  wallet={wallet}
                  environment={environment}
                  goals={goals}
                  transactions={transactions}
                  onSuccessReceipt={setActiveReceipt}
                />
              )}
              {section === 'cards' && (
                <CardsView
                  account={account}
                  security={security}
                  wallet={wallet}
                  environment={environment}
                  cards={cards}
                  transactions={transactions}
                  onSuccessReceipt={setActiveReceipt}
                />
              )}
              {section === 'pispi' && (
                <PispiView
                  account={account}
                  security={security}
                  wallet={wallet}
                  environment={environment}
                  transactions={transactions}
                  pispiProfile={pispiProfile}
                  pispiRequests={pispiRequests}
                  beneficiaries={beneficiaries}
                  initialAlias={scannedPispiAlias}
                  onOpenScanner={() => setScannerOpen(true)}
                  onSuccessReceipt={setActiveReceipt}
                />
              )}
              {section === 'gifts' && (
                <GiftsView
                  account={account}
                  security={security}
                  wallet={wallet}
                  environment={environment}
                  referrals={referrals}
                  onSuccessReceipt={setActiveReceipt}
                />
              )}
              {section === 'insurance' && (
                <InsuranceView
                  account={account}
                  insuranceOptions={insuranceOptions}
                  insuranceRequests={insuranceRequests}
                  defaultPhone={profile.phone || ''}
                  transactions={transactions}
                  onSuccessReceipt={setActiveReceipt}
                />
              )}
              {section === 'credit' && (
                <CreditView
                  account={account}
                  profile={profile}
                  creditOptions={creditOptions}
                  creditRequests={creditRequests}
                />
              )}
              {section === 'sales' && (
                <MarketplaceSalesView
                  profile={profile}
                  categories={salesCategories}
                  products={salesProducts}
                  myProducts={mySalesProducts}
                />
              )}
              {section === 'bank' && (
                <BankView
                  account={account}
                  environment={environment}
                  ibanDoc={iban}
                  paymentMethods={paymentMethods}
                />
              )}
              {section === 'expenses' && (
                <ExpensesView
                  account={account}
                  profile={profile}
                  wallet={wallet}
                  transactions={transactions}
                  budget={budget}
                />
              )}
              {section === 'more' && <MoreMenuView onNavigate={setSection} />}
              {section === 'history' && (
                <HistoryView
                  account={account}
                  profile={profile}
                  wallet={wallet}
                  transactions={transactions}
                  onSelectTransaction={setActiveReceipt}
                />
              )}
              {section === 'support' && (
                <SupportView account={account} wallet={wallet} tickets={tickets} />
              )}
              {section === 'share' && (
                <WebAccessView
                  onBack={() => setSection('home')}
                  referralCode={account.referralCode}
                />
              )}
              {section === 'settings' && (
                <SettingsView
                  account={account}
                  profile={profile}
                  security={security}
                  wallet={wallet}
                  userSessions={userSessions}
                  loginLogs={loginLogs}
                  onNavigate={setSection}
                  onOpenSecurityEnroll={(mode) => setSecurityEnrollMode(mode)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Thumb Zone) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-white/95 dark:bg-[#0B1730]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center no-print">
        {[
          { id: 'home', label: 'Accueil', icon: <Home className="w-5 h-5" /> },
          { id: 'transfer', label: 'Transfert', icon: <ArrowLeftRight className="w-5 h-5" /> },
          { id: 'payments', label: 'Paiements', icon: <ReceiptText className="w-5 h-5" /> },
          { id: 'more', label: 'Plus', icon: <Grid2x2 className="w-5 h-5" /> },
        ].map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id as AppSection)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 ${
                active ? 'text-[#0057FF] dark:text-[#60A5FA]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {tab.icon}
              <span className="text-[10px] font-semibold tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleQrDetected}
      />
      <ReceiptModal
        tx={activeReceipt}
        sender={{ displayName: account.displayName, rahimTag: account.rahimTag, rahimId: account.rahimId }}
        onClose={() => setActiveReceipt(null)}
      />
      <ShareAppModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        referralCode={account.referralCode}
      />
      <SecurityUnlockModal
        open={appLocked || securityEnrollMode !== null}
        mode={securityEnrollMode || 'unlock'}
        uid={account.uid}
        displayName={account.displayName}
        security={security}
        onUnlocked={() => {
          setAppLocked(false);
          setSecurityEnrollMode(null);
        }}
        onClose={() => setSecurityEnrollMode(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RahimMoneyApp />
    </ErrorBoundary>
  );
}
