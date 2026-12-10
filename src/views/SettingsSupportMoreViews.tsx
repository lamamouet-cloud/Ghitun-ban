import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Banknote,
  BarChart3,
  Building2,
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Fingerprint,
  Globe,
  HelpCircle,
  History,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  RefreshCw,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Trash2,
  UserCheck,
  Wifi,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import {
  createSupportTicket,
  fetchUserDevices,
  logoutUserAccount,
  notifyCoreChange,
  revokeUserDevice,
  revokeUserSession,
  saveBiometricEnrollment,
  savePhoneAndPinSetup,
  savePhotoLockEnrollment,
  submitReferralOrPromo,
} from '../services/coreData';
import { downloadMonthlyStatementPdf, downloadTransactionReceiptPdf } from '../services/pdfGenerator';
import { ABIDJAN_AGENTS, formatFCFA } from '../services/uemoa';
import type {
  AppSection,
  DeviceDoc,
  SupportTicketDoc,
  TransactionDoc,
  UserAccount,
  UserLoginLogDoc,
  UserPrivateProfile,
  UserPrivateSecurity,
  UserSessionDoc,
  WalletDoc,
} from '../types/rahim';
import { PinPadModal } from '../components/PinPadModal';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  copyShareUrl,
  generateWebAccessLink,
  triggerNativeAppShare,
} from '../services/webShare';

/* ===================== MENU PLUS ===================== */
export function MoreMenuView({ onNavigate }: { onNavigate: (s: AppSection) => void }) {
  const items: { id: AppSection; label: string; desc: string; icon: React.ReactNode }[] = [
    { id: 'credit', label: 'Crédit (5 000 – 815 000 F)', desc: 'Demande de crédit avec facture & pièce', icon: <Banknote className="w-5 h-5" /> },
    { id: 'sales', label: 'Vente & Produits', desc: 'Publier ou acheter par catégorie', icon: <ShoppingBag className="w-5 h-5" /> },
    { id: 'insurance', label: 'Assurances', desc: 'Route, Maison, Risque naturel, Scolaire', icon: <ShieldCheck className="w-5 h-5" /> },
    { id: 'topup', label: 'Recharger / Retirer', desc: 'Orange Money, Wave & Retraits FCFA', icon: <ArrowDownToLine className="w-5 h-5" /> },
    { id: 'bank', label: 'Banque & IBAN', desc: 'IBAN officiel, RIB PDF & banques UEMOA', icon: <Building2 className="w-5 h-5" /> },
    { id: 'expenses', label: 'Dépenses & Plafonds', desc: 'Budgets, seuils & plafonds portefeuille', icon: <BarChart3 className="w-5 h-5" /> },
    { id: 'history', label: 'Historique complet', desc: 'Filtres avancés, relevés PDF & CSV', icon: <History className="w-5 h-5" /> },
    { id: 'airtime', label: 'Rechargement téléphonique', desc: 'Orange, MTN, Moov CI', icon: <Smartphone className="w-5 h-5" /> },
    { id: 'internet', label: 'Internet', desc: 'Pass 4G & Fibre', icon: <Wifi className="w-5 h-5" /> },
    { id: 'bills', label: 'Factures', desc: 'CIE, SODECI, Canal+', icon: <Zap className="w-5 h-5" /> },
    { id: 'support', label: 'Assistance & Abus', desc: 'WhatsApp, e-mail, tickets & agents', icon: <HelpCircle className="w-5 h-5" /> },
    { id: 'share', label: "Télécharger & Partager l'App", desc: "PWA installable & lien d'accès web", icon: <Share2 className="w-5 h-5" /> },
    { id: 'settings', label: 'Paramètres', desc: 'KYC, Empreinte, Photo, PIN & Sessions', icon: <Settings className="w-5 h-5" /> },
  ];

  return (
    <div className="space-y-4">
      <h1 className="font-display text-xl font-bold text-[#07142E] dark:text-white">
        Tous les services
      </h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 hover:border-[#0057FF] text-left space-y-2 transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-[#0057FF]/10 text-[#0057FF] dark:text-[#60A5FA] flex items-center justify-center">
              {item.icon}
            </div>
            <p className="font-display text-sm font-bold text-[#07142E] dark:text-white">{item.label}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ===================== HISTORIQUE COMPLET ===================== */
export function HistoryView({
  account,
  profile,
  wallet,
  transactions,
  onSelectTransaction,
}: {
  account: UserAccount;
  profile: UserPrivateProfile | null;
  wallet: WalletDoc;
  transactions: TransactionDoc[];
  onSelectTransaction: (tx: TransactionDoc) => void;
}) {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterEnv, setFilterEnv] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [statementMonth, setStatementMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const filtered = transactions.filter((t) => {
    const matchesType = filterType === 'all' || t.type === filterType;
    const matchesStatus = filterStatus === 'all' || t.status === filterStatus;
    const matchesEnv = filterEnv === 'all' || t.environment === filterEnv;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      t.recipientName.toLowerCase().includes(q) ||
      t.reference.toLowerCase().includes(q) ||
      t.recipientIdentifier.toLowerCase().includes(q);
    const txDate = String(t.createdAt || '').slice(0, 10);
    const matchesStart = !startDate || (txDate && txDate >= startDate);
    const matchesEnd = !endDate || (txDate && txDate <= endDate);
    const minVal = minAmount ? Number(minAmount) : 0;
    const matchesMin = !minVal || t.totalAmount >= minVal;
    return matchesType && matchesStatus && matchesEnv && matchesSearch && matchesStart && matchesEnd && matchesMin;
  });

  const handleExportCsv = () => {
    const rows = [
      ['Date', 'Reference', 'Type', 'Canal', 'Environnement', 'Beneficiaire', 'Montant_FCFA', 'Frais_FCFA', 'Total_FCFA', 'Statut'].join(';'),
      ...filtered.map((t) =>
        [
          String(t.createdAt || '').slice(0, 19),
          t.reference,
          t.type,
          t.channel,
          t.environment,
          `"${t.recipientName}"`,
          t.amount,
          t.fee,
          t.totalAmount,
          t.status,
        ].join(';')
      ),
    ].join('\n');
    const blob = new Blob([rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rahim-money-historique.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <h1 className="font-display text-xl font-bold text-[#07142E] dark:text-white">
          Historique complet des transactions ({filtered.length})
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={statementMonth}
            onChange={(e) => setStatementMonth(e.target.value)}
            className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
          />
          <button
            type="button"
            onClick={() =>
              downloadMonthlyStatementPdf({
                monthKey: statementMonth || 'ALL',
                account,
                profile,
                wallet,
                transactions,
              })
            }
            className="min-h-[38px] px-3.5 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" />
            Relevé mensuel PDF
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            CSV
          </button>
        </div>
      </div>

      {/* Multi-criteria Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher référence, bénéficiaire..."
          className="lg:col-span-2 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
        />
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
        >
          <option value="all">Tous types</option>
          <option value="deposit">Dépôts (OM / Wave)</option>
          <option value="withdrawal">Retraits</option>
          <option value="transfer">Transferts</option>
          <option value="pispi">PI-SPI</option>
          <option value="payment">Paiements marchands</option>
          <option value="bill">Factures</option>
          <option value="card_topup">Recharges carte</option>
          <option value="card_payment">Paiements carte</option>
          <option value="vault_deposit">Dépôts Coffre</option>
          <option value="vault_withdraw">Retraits Coffre</option>
          <option value="gift">Cadeaux</option>
          <option value="insurance">Assurances</option>
          <option value="admin_adjustment">Ajustements Admin</option>
          <option value="admin_reversal">Annulations comptables</option>
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
        >
          <option value="all">Tous statuts</option>
          <option value="completed">Confirmé (Prod)</option>
          <option value="sandbox_settled">Bac à Sable</option>
          <option value="awaiting_provider">En attente prestataire</option>
        </select>
        <select
          value={filterEnv}
          onChange={(e) => setFilterEnv(e.target.value)}
          className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
        >
          <option value="all">Tous env.</option>
          <option value="production">Production</option>
          <option value="sandbox">Bac à Sable</option>
        </select>
        <input
          type="number"
          min={0}
          value={minAmount}
          onChange={(e) => setMinAmount(e.target.value)}
          placeholder="Montant min (FCFA)"
          className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs tabular-nums"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Période :</span>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
        />
        <span className="text-slate-400">au</span>
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
        />
        {(search || filterType !== 'all' || filterStatus !== 'all' || filterEnv !== 'all' || startDate || endDate || minAmount) && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setFilterType('all');
              setFilterStatus('all');
              setFilterEnv('all');
              setStartDate('');
              setEndDate('');
              setMinAmount('');
            }}
            className="text-[#0057FF] font-semibold hover:underline ml-2"
          >
            Réinitialiser filtres
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <p className="text-xs text-slate-500 py-8 text-center">Aucune transaction correspondante.</p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((tx) => (
            <div key={tx.id} className="py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded-xl">
              <button
                type="button"
                onClick={() => onSelectTransaction(tx)}
                className="min-w-0 flex-1 text-left"
              >
                <p className="text-sm font-semibold text-[#07142E] dark:text-white truncate">
                  {tx.recipientName}
                  {tx.flaggedSuspicious && (
                    <span className="ml-2 text-[10px] font-bold text-amber-600">[Signalée]</span>
                  )}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {tx.reference} · {tx.channel} · {tx.providerStatus}
                </p>
              </button>
              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right">
                  <p className="font-mono text-sm font-bold text-[#07142E] dark:text-white tabular-nums">
                    {formatFCFA(tx.totalAmount)}
                  </p>
                  <p className="text-[11px] text-slate-500">{tx.environment === 'sandbox' ? 'Test' : 'Production'}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadTransactionReceiptPdf(tx, {
                      displayName: account.displayName,
                      rahimTag: account.rahimTag,
                      rahimId: account.rahimId,
                    })
                  }
                  aria-label="Télécharger reçu PDF"
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ===================== ASSISTANCE & AGENTS ===================== */
export function SupportView({
  account,
  wallet,
  tickets,
}: {
  account: UserAccount;
  wallet: WalletDoc;
  tickets: SupportTicketDoc[];
}) {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicketDoc['category']>('transfer');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    await createSupportTicket({
      uid: account.uid,
      subject: subject.trim(),
      category,
      message: message.trim(),
      priority: 'normal',
    });
    setSubject('');
    setMessage('');
    setSent(true);
    setTimeout(() => setSent(false), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Direct Customer Service / Report Abuse Card */}
      <div className="bg-[#07142E] text-white rounded-3xl p-6 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
            Service Client &amp; Signalement d’abus
          </p>
          <h1 className="font-display text-lg sm:text-xl font-extrabold">
            Signaler un abus ou un problème directement
          </h1>
          <p className="text-xs text-slate-300">
            WhatsApp officiel : <strong className="font-mono">+225 0712629007</strong> · E-mail :{' '}
            <strong className="font-mono">serviceclientramone1T@gmail.com</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <a
            href="https://wa.me/2250712629007"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp : +225 0712629007
          </a>
          <a
            href="mailto:serviceclientramone1T@gmail.com"
            className="min-h-[44px] px-4 rounded-2xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Mail className="w-4 h-4 text-[#60A5FA]" />
            serviceclientramone1T@gmail.com
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-[#07142E] dark:text-white">
            Tickets d’assistance
          </h2>
          {sent && <p className="text-xs text-emerald-600 font-semibold">Ticket transmis à notre équipe support.</p>}
          <form onSubmit={handleSubmit} className="space-y-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportTicketDoc['category'])}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            >
              <option value="transfer">Problème de transfert</option>
              <option value="kyc">Vérification d’identité KYC</option>
              <option value="pispi">Opération PI-SPI</option>
              <option value="card">Carte virtuelle</option>
              <option value="fraud">Signalement fraude / sécurité</option>
              <option value="other">Autre demande</option>
            </select>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Objet de votre demande"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            />
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Décrivez précisément votre demande (référence de transaction si applicable)..."
              className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            />
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold"
            >
              Envoyer au support
            </button>
          </form>

          {tickets.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <h2 className="text-xs font-bold text-slate-600 dark:text-slate-300">Vos tickets récents</h2>
              {tickets.map((t) => (
                <div key={t.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span>{t.subject}</span>
                    <span className="text-[#0057FF]">{t.status}</span>
                  </div>
                  {t.adminResponse && <p className="text-slate-500">Réponse : {t.adminResponse}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 space-y-5">
          <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
              Vos plafonds réglementaires BCEAO
            </h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500">Niveau KYC actuel</dt>
                <dd className="font-bold">Niveau {account.kycLevel} ({account.kycStatus})</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Plafond journalier</dt>
                <dd className="font-mono font-bold tabular-nums">{formatFCFA(wallet.dailyLimit)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Plafond mensuel</dt>
                <dd className="font-mono font-bold tabular-nums">{formatFCFA(wallet.monthlyLimit)}</dd>
              </div>
            </dl>
          </div>

          <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#0057FF]" />
              <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
                Points & Agents agréés à proximité
              </h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {ABIDJAN_AGENTS.map((ag) => (
                <div key={ag.id} className="py-2.5 text-xs space-y-0.5">
                  <p className="font-semibold text-[#07142E] dark:text-white">{ag.name}</p>
                  <p className="text-slate-500">{ag.commune} · {ag.hours}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ===================== PARAMÈTRES (COMPTE, SESSIONS, CONNEXIONS, ANDROID APK) ===================== */
export function SettingsView({
  account,
  profile,
  security,
  wallet,
  userSessions = [],
  loginLogs = [],
  onNavigate,
  onOpenSecurityEnroll,
}: {
  account: UserAccount;
  profile: UserPrivateProfile | null;
  security: UserPrivateSecurity | null;
  wallet: WalletDoc;
  userSessions?: UserSessionDoc[];
  loginLogs?: UserLoginLogDoc[];
  onNavigate: (s: AppSection) => void;
  onOpenSecurityEnroll?: (mode: 'enroll_biometric' | 'enroll_photo') => void;
}) {
  const [firstName, setFirstName] = useState(profile?.firstName || '');
  const [lastName, setLastName] = useState(profile?.lastName || '');
  const [city, setCity] = useState(profile?.city || 'Abidjan');
  const [birthDate, setBirthDate] = useState(profile?.birthDate || '');
  const [idType, setIdType] = useState<'cni_ci' | 'passeport' | 'attestation' | 'carte_consulaire'>('cni_ci');
  const [idNumber, setIdNumber] = useState('');
  const [kycMsg, setKycMsg] = useState('');
  const [devices, setDevices] = useState<DeviceDoc[]>([]);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [promoMsg, setPromoMsg] = useState('');
  const [shareNonce, setShareNonce] = useState('');
  const [shareCopied, setShareCopied] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');

  const webAccessLink = generateWebAccessLink({
    referralCode: account.referralCode,
    includeRef: true,
    nonce: shareNonce || undefined,
  });

  useEffect(() => {
    void fetchUserDevices(account.uid)
      .then((list) => setDevices(list as DeviceDoc[]))
      .catch(() => {});
  }, [account.uid]);

  const handleSaveKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setKycMsg('');
    const verifyRes = await apiFetch<{ decision: string; riskScore: number }>('/api/core/verify/evaluate', {
      method: 'POST',
      body: JSON.stringify({
        phone: profile?.phone || '',
        phoneOtpVerified: Boolean(security?.phoneVerified),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        city: city.trim(),
        dateOfBirth: birthDate.trim(),
        documentType: idType,
        documentNumber: idNumber.trim() || 'CI00000000',
      }),
    }).catch(() => null);

    notifyCoreChange();
    setKycMsg(
      verifyRes
        ? `Dossier RAHIM VERIFY évalué : ${verifyRes.decision} (indice risque ${verifyRes.riskScore}/100).`
        : 'Informations personnelles et dossier KYC transmis pour vérification.'
    );
  };

  const handlePinChanged = async (res: { pinHash: string; pinLength: number }) => {
    setPinModalOpen(false);
    await savePhoneAndPinSetup({
      uid: account.uid,
      phone: profile?.phone || '',
      pinHash: res.pinHash,
      pinLength: res.pinLength,
    });
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-xl font-bold text-[#07142E] dark:text-white">Paramètres & Sécurité</h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* COMPTE & KYC */}
        <section className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-[#0057FF]" />
            <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
              COMPTE & Vérification KYC
            </h2>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 text-xs space-y-1">
            {account.rahimId && (
              <p><span className="text-slate-500">Identifiant RAHIM MONEY :</span> <strong className="font-mono text-[#0057FF]">{account.rahimId}</strong></p>
            )}
            <p><span className="text-slate-500">E-mail :</span> {profile?.email}</p>
            <p><span className="text-slate-500">Téléphone vérifié :</span> {profile?.phone || 'Non renseigné'}</p>
            <p><span className="text-slate-500">Statut RAHIM VERIFY :</span> <strong>{account.serverKycStatus || account.kycStatus}</strong> (Niveau {account.kycLevel})</p>
          </div>

          {kycMsg && <p className="text-xs text-emerald-600 font-medium">{kycMsg}</p>}

          <form onSubmit={handleSaveKyc} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Prénom"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Nom"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ville"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={idType}
                onChange={(e) => setIdType(e.target.value as typeof idType)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                <option value="cni_ci">CNI Ivoirienne</option>
                <option value="passeport">Passeport</option>
                <option value="attestation">Attestation d’identité</option>
                <option value="carte_consulaire">Carte consulaire UEMOA</option>
              </select>
              <input
                type="text"
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value)}
                placeholder="Numéro de pièce"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#0057FF] text-white text-xs font-semibold"
            >
              Enregistrer & soumettre le dossier KYC
            </button>
          </form>

          <button
            type="button"
            onClick={() => onNavigate('bank')}
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
          >
            Gérer mon IBAN & mes comptes bancaires UEMOA
          </button>

          {/* Accès Web & Partage de l'application */}
          <div className="p-4 rounded-2xl bg-[#07142E] text-white space-y-3 border border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#60A5FA]" />
                <p className="text-xs font-bold">Accès Web &amp; Partager l&apos;App</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShareNonce(Math.random().toString(36).slice(2, 7));
                  setShareFeedback('Nouveau lien web généré.');
                  setTimeout(() => setShareFeedback(''), 2500);
                }}
                className="text-[11px] font-semibold text-[#60A5FA] hover:underline inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                Générer un lien
              </button>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Ce lien redirige directement vers le site web RAHIM MONEY pour accéder à l&apos;application sans aucun téléchargement.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={webAccessLink}
                aria-label="Lien d'accès web à l'application"
                className="flex-1 min-h-[38px] px-3 rounded-xl border border-white/15 bg-white/5 font-mono text-[11px] text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyShareUrl(webAccessLink);
                  if (ok) {
                    setShareCopied(true);
                    setShareFeedback('Lien copié !');
                    setTimeout(() => {
                      setShareCopied(false);
                      setShareFeedback('');
                    }, 2500);
                  }
                }}
                className="min-h-[38px] px-3 rounded-xl border border-white/20 hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {shareCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {shareCopied ? 'Copié' : 'Copier'}
              </button>
            </div>
            {shareFeedback && (
              <p className="text-[11px] text-emerald-400 font-semibold">{shareFeedback}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const res = await triggerNativeAppShare({
                    url: webAccessLink,
                    title: 'RAHIM MONEY — Application Web',
                    text: "Accédez à l'application RAHIM MONEY sur le web :",
                  });
                  if (res === 'copied') {
                    setShareCopied(true);
                    setShareFeedback('Lien copié pour le partage !');
                    setTimeout(() => {
                      setShareCopied(false);
                      setShareFeedback('');
                    }, 2500);
                  } else if (res === 'native') {
                    setShareFeedback("Lien partagé !");
                    setTimeout(() => setShareFeedback(''), 2500);
                  }
                }}
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                Partager l&apos;App
              </button>
              <PWAInstallButton
                referralCode={account.referralCode}
                label="Télécharger (PWA)"
                className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
              />
              <a
                href={webAccessLink}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 rounded-xl border border-white/20 hover:bg-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Ouvrir le site web
              </a>
              <button
                type="button"
                onClick={() => onNavigate('share')}
                className="min-h-[40px] px-3 rounded-xl border border-white/20 hover:bg-white/10 text-xs font-semibold whitespace-nowrap"
              >
                QR &amp; Options
              </button>
            </div>
          </div>
        </section>

        {/* PARTAGE, SUPPORT, SÉCURITÉ, SESSIONS & CONNEXIONS */}
        <div className="lg:col-span-6 space-y-5">
          <section className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[#0057FF]" />
              <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">PARTAGE</h2>
            </div>
            <p className="text-xs text-slate-500">Code d’invitation : <strong className="font-mono text-[#0057FF]">{account.referralCode}</strong></p>
            {promoMsg && <p className="text-xs text-emerald-600">{promoMsg}</p>}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await submitReferralOrPromo(account.uid, promoInput, true);
                setPromoInput('');
                setPromoMsg('Code promotionnel enregistré pour vérification.');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value)}
                placeholder="Saisir un code promo"
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
              />
              <button type="submit" className="min-h-[40px] px-4 rounded-xl bg-[#07142E] text-white text-xs font-semibold">
                Valider
              </button>
            </form>
          </section>

          <section className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#0057FF]" />
              <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">SUPPORT & PLAFONDS</h2>
            </div>
            <p className="text-xs text-slate-500 tabular-nums">
              Plafond mensuel actuel : {formatFCFA(wallet.monthlyLimit)}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onNavigate('support')}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Service client
              </button>
              <button
                type="button"
                onClick={() => onNavigate('expenses')}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Ajuster plafonds
              </button>
            </div>
          </section>

          <section className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0057FF]" />
              <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">SÉCURITÉ & SESSIONS</h2>
            </div>

            <button
              type="button"
              onClick={() => setPinModalOpen(true)}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#0057FF]/10 text-[#0057FF] dark:text-[#60A5FA] text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              Modifier le code secret PIN
            </button>

            {/* Fingerprint & Photo Unlock Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold inline-flex items-center gap-1.5 text-[#07142E] dark:text-white">
                    <Fingerprint className="w-4 h-4 text-[#0057FF]" />
                    Empreinte digitale
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      security?.biometricEnabled
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {security?.biometricEnabled ? 'Activée' : 'Inactive'}
                  </span>
                </div>
                {security?.biometricEnabled ? (
                  <button
                    type="button"
                    onClick={() => void saveBiometricEnrollment(false)}
                    className="w-full min-h-[36px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Désactiver empreinte
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenSecurityEnroll?.('enroll_biometric')}
                    className="w-full min-h-[36px] rounded-xl bg-[#0057FF] text-white text-xs font-semibold"
                  >
                    Activer empreinte
                  </button>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold inline-flex items-center gap-1.5 text-[#07142E] dark:text-white">
                    <Camera className="w-4 h-4 text-[#0057FF]" />
                    Déverrouillage Photo
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      security?.photoLockEnabled
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {security?.photoLockEnabled ? 'Activée' : 'Inactive'}
                  </span>
                </div>
                {security?.photoLockEnabled ? (
                  <button
                    type="button"
                    onClick={() => void savePhotoLockEnrollment(false)}
                    className="w-full min-h-[36px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Désactiver photo
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenSecurityEnroll?.('enroll_photo')}
                    className="w-full min-h-[36px] rounded-xl bg-[#0057FF] text-white text-xs font-semibold"
                  >
                    Configurer photo
                  </button>
                )}
              </div>
            </div>

            {/* Active Sessions */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Sessions actives ({userSessions.filter((s) => !s.revoked).length}) — Aucune déconnexion automatique
              </p>
              {userSessions.filter((s) => !s.revoked).slice(0, 5).map((s) => (
                <div key={s.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      {s.ipAddress || 'IP locale'} {s.isCurrent && <span className="text-[#0057FF] font-bold">(Session actuelle)</span>}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{s.userAgent || 'Navigateur'} · {s.createdAt.slice(0, 16)}</p>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={() => void revokeUserSession(s.id)}
                      className="text-red-500 hover:underline font-semibold shrink-0 ml-2"
                    >
                      Révoquer
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Login History */}
            {loginLogs.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Dernières connexions ({loginLogs.length})
                </p>
                <div className="max-h-[160px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {loginLogs.slice(0, 8).map((l) => (
                    <div key={l.id} className="py-1.5 text-[11px] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {l.deviceName || 'Appareil'} · {l.ipAddress}
                          {l.suspicious && (
                            <span className="ml-1.5 text-amber-600 font-bold inline-flex items-center gap-0.5">
                              <AlertTriangle className="w-3 h-3" /> Suspecte
                            </span>
                          )}
                        </p>
                        <p className="text-slate-400">{l.createdAt.slice(0, 16)} · {l.success ? 'Réussie' : l.failureReason || 'Échec'}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Appareils enregistrés ({devices.length})
              </p>
              {devices.map((d) => (
                <div key={d.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span>{d.deviceName}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await revokeUserDevice(d.id);
                      setDevices((prev) => prev.filter((item) => item.id !== d.id));
                    }}
                    className="text-red-500 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Révoquer
                  </button>
                </div>
              ))}
            </div>

            {/* Lifetime Account Protection */}
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-1.5">
              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1.5">
                <Lock className="w-4 h-4 shrink-0" />
                Compte protégé à vie — Aucune suppression possible
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 leading-relaxed">
                Votre compte et votre historique financier sont protégés à vie contre toute suppression. De plus, la déconnexion automatique est désactivée : seule une déconnexion manuelle ci-dessous ferme votre session.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void logoutUserAccount()}
              className="w-full min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Déconnexion manuelle sécurisée
            </button>
          </section>
        </div>
      </div>

      <PinPadModal
        open={pinModalOpen}
        mode="setup"
        title="Nouveau code PIN"
        uid={account.uid}
        security={security}
        onClose={() => setPinModalOpen(false)}
        onPinCreated={handlePinChanged}
      />
    </div>
  );
}
