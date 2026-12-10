import { useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeftRight,
  Banknote,
  Bell,
  Building2,
  CheckCheck,
  CreditCard,
  Eye,
  EyeOff,
  Gift,
  Grid2x2,
  Landmark,
  PiggyBank,
  QrCode,
  ReceiptText,
  ScanLine,
  Shield,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import {
  activateSandboxTestFunds,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/coreData';
import { formatFCFA } from '../services/uemoa';
import type {
  AppSection,
  EnvironmentMode,
  NotificationDoc,
  PispiProfileDoc,
  TransactionDoc,
  UserAccount,
  UserIbanDoc,
  WalletDoc,
} from '../types/rahim';
import { QrCodeSvg } from '../components/QrCodeSvg';

interface HomeViewProps {
  account: UserAccount;
  wallet: WalletDoc;
  iban?: UserIbanDoc | null;
  pispiProfile?: PispiProfileDoc | null;
  environment: EnvironmentMode;
  onChangeEnvironment: (env: EnvironmentMode) => void;
  transactions: TransactionDoc[];
  notifications: NotificationDoc[];
  onNavigate: (section: AppSection) => void;
  onOpenScanner: () => void;
  onSelectTransaction: (tx: TransactionDoc) => void;
}

export function HomeView({
  account,
  wallet,
  iban,
  pispiProfile,
  environment,
  onChangeEnvironment,
  transactions,
  notifications,
  onNavigate,
  onOpenScanner,
  onSelectTransaction,
}: HomeViewProps) {
  const [hideBalance, setHideBalance] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'transaction' | 'security' | 'system'>('all');
  const [loadingSandbox, setLoadingSandbox] = useState(false);

  const displayedMain = environment === 'sandbox' ? wallet.sandboxBalance : wallet.mainBalance;
  const displayedVault = environment === 'sandbox' ? wallet.sandboxVaultBalance : wallet.vaultBalance;
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const filteredNotifs = notifications.filter((n) => notifFilter === 'all' || n.category === notifFilter);

  const gridItems: { id: AppSection; label: string; icon: React.ReactNode; tone: string }[] = [
    { id: 'transfer', label: 'Transfert', icon: <ArrowLeftRight className="w-5 h-5" />, tone: 'bg-[#0057FF]/10 text-[#0057FF] dark:text-[#60A5FA]' },
    { id: 'payments', label: 'Paiements', icon: <ReceiptText className="w-5 h-5" />, tone: 'bg-sky-500/10 text-sky-600 dark:text-sky-400' },
    { id: 'credit', label: 'Crédit', icon: <Banknote className="w-5 h-5" />, tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
    { id: 'sales', label: 'Vente', icon: <ShoppingBag className="w-5 h-5" />, tone: 'bg-violet-500/10 text-violet-600 dark:text-violet-400' },
    { id: 'insurance', label: 'Assurance', icon: <Shield className="w-5 h-5" />, tone: 'bg-teal-500/10 text-teal-600 dark:text-teal-400' },
    { id: 'vault', label: 'Coffre', icon: <PiggyBank className="w-5 h-5" />, tone: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
    { id: 'cards', label: 'Carte', icon: <CreditCard className="w-5 h-5" />, tone: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400' },
    { id: 'pispi', label: 'PI-SPI', icon: <Landmark className="w-5 h-5" />, tone: 'bg-blue-700/10 text-blue-700 dark:text-blue-300' },
    { id: 'gifts', label: 'Cadeaux', icon: <Gift className="w-5 h-5" />, tone: 'bg-rose-500/10 text-rose-600 dark:text-rose-400' },
    { id: 'more', label: 'Plus', icon: <Grid2x2 className="w-5 h-5" />, tone: 'bg-slate-500/10 text-slate-700 dark:text-slate-300' },
  ];

  const handleLoadSandbox = async () => {
    setLoadingSandbox(true);
    try {
      await activateSandboxTestFunds(account.uid, 250000);
    } finally {
      setLoadingSandbox(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compliance & Environment Selector Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800">
        <div className="flex items-start gap-2.5 text-xs">
          <AlertCircle className="w-4 h-4 text-[#0057FF] dark:text-[#60A5FA] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-[#07142E] dark:text-white">
              {environment === 'production'
                ? 'Mode Pré-Agrément BCEAO / UEMOA'
                : 'Mode Bac à Sable — Fonds de test non retirables'}
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              {environment === 'production'
                ? 'Le solde réel reste à 0 FCFA tant qu’aucun prestataire agréé n’a confirmé de dépôt.'
                : 'Utilisez les fonds de démonstration pour tester transferts, Coffre, Carte, PI-SPI et reçus PDF.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => onChangeEnvironment('production')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              environment === 'production'
                ? 'bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Réel ({formatFCFA(wallet.mainBalance)})
          </button>
          <button
            type="button"
            onClick={() => onChangeEnvironment('sandbox')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              environment === 'sandbox'
                ? 'bg-[#0057FF] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Bac à sable
          </button>
        </div>
      </div>

      {/* Primary Hero Balance Card + Personal QR Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-8 bg-[#07142E] text-white rounded-3xl p-6 sm:p-8 flex flex-col justify-between gap-6 border border-slate-800">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span>{environment === 'sandbox' ? 'Solde Bac à Sable (Test)' : 'Solde disponible réel'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">@{account.rahimTag}</span>
                {account.rahimId && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#60A5FA]">{account.rahimId}</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-3">
                <p className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums">
                  {hideBalance ? '••••••• FCFA' : formatFCFA(displayedMain)}
                </p>
                <button
                  type="button"
                  onClick={() => setHideBalance((v) => !v)}
                  aria-label={hideBalance ? 'Afficher le solde' : 'Masquer le solde'}
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                >
                  {hideBalance ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-xs text-slate-300 tabular-nums">
                Coffre épargne : {hideBalance ? '••••• FCFA' : formatFCFA(displayedVault)} · Plafond jour :{' '}
                {formatFCFA(wallet.dailyLimit)} · KYC Niveau {account.kycLevel}
                {account.serverKycStatus ? ` (${account.serverKycStatus})` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowNotifs((v) => !v)}
              aria-label="Notifications"
              className="relative min-h-[44px] min-w-[44px] rounded-2xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors shrink-0"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#0057FF] text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('topup')}
              className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-white hover:bg-slate-100 text-[#07142E] text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <ArrowDownToLine className="w-4 h-4 text-[#0057FF]" />
              Recharger
            </button>
            <button
              type="button"
              onClick={onOpenScanner}
              className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <ScanLine className="w-4 h-4" />
              Scanner pour payer
            </button>
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <QrCode className="w-4 h-4" />
              Mon code QR
            </button>
            {iban && (
              <button
                type="button"
                onClick={() => onNavigate('bank')}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Building2 className="w-4 h-4 text-[#60A5FA]" />
                Mon IBAN
              </button>
            )}
            {environment === 'sandbox' && (
              <button
                type="button"
                disabled={loadingSandbox}
                onClick={handleLoadSandbox}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl border border-white/20 hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 text-[#60A5FA]" />
                {loadingSandbox ? 'Ajout...' : '+250 000 FCFA (Test)'}
              </button>
            )}
          </div>
        </section>

        {/* Quick Personal QR Receive Box */}
        <section className="lg:col-span-4 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 flex flex-col items-center justify-center text-center gap-3">
          <QrCodeSvg
            value={`RAHIM://pay?tag=${account.rahimTag}&uid=${account.uid}`}
            size={132}
            label={`@${account.rahimTag}`}
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Partagez ce code QR pour recevoir un paiement instantané {pispiProfile ? `(${pispiProfile.pispiId})` : ''}
          </p>
        </section>
      </div>

      {/* Notifications Drawer */}
      {showNotifs && (
        <section className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#07142E] dark:text-white">
                Centre de notifications ({unreadCount} non lue(s))
              </h3>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllNotificationsRead()}
                className="min-h-[36px] px-3 rounded-xl bg-[#0057FF]/10 text-[#0057FF] dark:text-[#60A5FA] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Tout marquer comme lu
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Toutes'],
                ['transaction', 'Transactions'],
                ['security', 'Alertes sécurité'],
                ['system', 'Système'],
              ] as const
            ).map(([cat, lbl]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setNotifFilter(cat)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold ${
                  notifFilter === cat
                    ? 'bg-[#07142E] dark:bg-[#0057FF] text-white'
                    : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {filteredNotifs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              Aucune notification dans cette catégorie.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
              {filteredNotifs.slice(0, 15).map((n) => (
                <div key={n.id} className="py-3 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.isRead) void markNotificationRead(n.id);
                    }}
                    className="text-left space-y-0.5 flex-1"
                  >
                    <p
                      className={`text-xs font-semibold ${
                        n.isRead ? 'text-slate-500 dark:text-slate-400' : 'text-[#07142E] dark:text-white'
                      }`}
                    >
                      {n.category === 'security' ? '[Sécurité] ' : ''}
                      {n.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{n.body}</p>
                    {Boolean(n.createdAt) && (
                      <p className="text-[10px] text-slate-400">
                        {new Date(String(n.createdAt)).toLocaleString('fr-FR')}
                      </p>
                    )}
                  </button>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(n.id)}
                      className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[#0057FF] hover:bg-blue-50 dark:hover:bg-blue-950/30 inline-flex items-center gap-1 shrink-0"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Lu
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 8-Service Feature Grid */}
      <section className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
            Services financiers
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">Accès rapide UEMOA</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4">
          {gridItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className="group min-h-[82px] p-2.5 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/60 flex flex-col items-center justify-center gap-2 transition-colors"
            >
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-transform group-active:scale-95 ${item.tone}`}>
                {item.icon}
              </div>
              <span className="text-xs font-semibold text-[#07142E] dark:text-slate-200 whitespace-nowrap">
                {item.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Transactions */}
      <section className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
            Dernières opérations
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-semibold text-[#0057FF] dark:text-[#60A5FA] hover:underline whitespace-nowrap"
          >
            Historique complet
          </button>
        </div>

        {transactions.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              Aucune transaction enregistrée pour le moment.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Effectuez un transfert, un paiement ou testez le Coffre en mode Bac à sable.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {transactions.slice(0, 6).map((tx) => (
              <button
                key={tx.id}
                type="button"
                onClick={() => onSelectTransaction(tx)}
                className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded-xl transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-[#07142E] dark:text-white truncate">
                    {tx.recipientName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {tx.channel} · {tx.reference} · {tx.environment === 'sandbox' ? 'Test' : 'Production'}
                  </p>
                </div>
                <div className="text-right shrink-0 space-y-0.5">
                  <p className="font-mono text-sm font-bold text-[#07142E] dark:text-white tabular-nums">
                    {tx.direction === 'credit' ? '+' : '-'} {formatFCFA(tx.totalAmount)}
                  </p>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {tx.status === 'sandbox_settled'
                      ? 'Confirmé (Test)'
                      : tx.status === 'completed'
                        ? 'Confirmé'
                        : tx.status === 'awaiting_provider'
                          ? 'En attente PSP'
                          : tx.status}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Fullscreen Personal QR Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B1A]/75 backdrop-blur-sm p-4">
          <div className="max-w-sm w-full bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 text-center space-y-4">
            <h3 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
              Recevoir de l’argent
            </h3>
            <QrCodeSvg
              value={`RAHIM://pay?tag=${account.rahimTag}&uid=${account.uid}`}
              size={220}
              label={`@${account.rahimTag}`}
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Identifiant de transfert : <span className="font-mono font-semibold">{account.referralCode}</span>
            </p>
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#0057FF] text-white text-sm font-semibold"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
