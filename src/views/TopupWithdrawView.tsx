import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { OrangeMoneyLogo, WaveLogo } from '../components/OperatorLogos';
import { PinPadModal } from '../components/PinPadModal';
import { makeSafeId, submitDepositRequest, submitWithdrawalRequest } from '../services/coreData';
import {
  downloadDepositRequestReceiptPdf,
  downloadWithdrawalRequestReceiptPdf,
} from '../services/pdfGenerator';
import { formatFCFA, validateIvorianPhone } from '../services/uemoa';
import type {
  DepositChannelsDoc,
  DepositOperator,
  DepositRequestDoc,
  DepositStatus,
  UserAccount,
  UserPrivateProfile,
  UserPrivateSecurity,
  WalletDoc,
  WithdrawalOperator,
  WithdrawalRequestDoc,
  WithdrawalStatus,
} from '../types/rahim';

interface TopupWithdrawViewProps {
  account: UserAccount;
  profile: UserPrivateProfile | null;
  security: UserPrivateSecurity | null;
  wallet: WalletDoc;
  depositRequests: DepositRequestDoc[];
  withdrawalRequests: WithdrawalRequestDoc[];
  depositChannels: DepositChannelsDoc;
}

const DEPOSIT_STATUS_LABELS: Record<DepositStatus, { label: string; tone: string }> = {
  EN_ATTENTE: {
    label: 'EN ATTENTE',
    tone: 'text-amber-600 dark:text-amber-400',
  },
  EN_VERIFICATION: {
    label: 'EN VÉRIFICATION',
    tone: 'text-[#0057FF] dark:text-[#60A5FA]',
  },
  VALIDE: {
    label: 'VALIDÉ',
    tone: 'text-emerald-600 dark:text-emerald-400',
  },
  REFUSE: {
    label: 'REFUSÉ',
    tone: 'text-red-600 dark:text-red-400',
  },
};

const WITHDRAWAL_STATUS_LABELS: Record<WithdrawalStatus, { label: string; tone: string }> = {
  EN_ATTENTE: {
    label: 'EN ATTENTE',
    tone: 'text-amber-600 dark:text-amber-400',
  },
  EN_VERIFICATION: {
    label: 'EN VÉRIFICATION',
    tone: 'text-[#0057FF] dark:text-[#60A5FA]',
  },
  PAYE: {
    label: 'PAYÉ',
    tone: 'text-emerald-600 dark:text-emerald-400',
  },
  REFUSE: {
    label: 'REFUSÉ',
    tone: 'text-red-600 dark:text-red-400',
  },
};

export function TopupWithdrawView({
  account,
  profile,
  security,
  wallet,
  depositRequests,
  withdrawalRequests,
  depositChannels,
}: TopupWithdrawViewProps) {
  const [activeTab, setActiveTab] = useState<'topup' | 'withdraw'>('topup');
  const [selectedOperator, setSelectedOperator] = useState<DepositOperator>('ORANGE_MONEY');

  // Deposit form state
  const [depAmount, setDepAmount] = useState('');
  const [depTxRef, setDepTxRef] = useState('');
  const [proofData, setProofData] = useState('');
  const [proofName, setProofName] = useState('');
  const [depSubmitting, setDepSubmitting] = useState(false);
  const [depError, setDepError] = useState('');
  const [depSuccess, setDepSuccess] = useState('');
  const [copiedText, setCopiedText] = useState('');

  // Withdrawal form state
  const [wdrOperator, setWdrOperator] = useState<WithdrawalOperator>('ORANGE_MONEY');
  const [wdrPhone, setWdrPhone] = useState(profile?.phone || '');
  const [wdrAmount, setWdrAmount] = useState('');
  const [wdrSubmitting, setWdrSubmitting] = useState(false);
  const [wdrError, setWdrError] = useState('');
  const [wdrSuccess, setWdrSuccess] = useState('');
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pendingIdemKey, setPendingIdemKey] = useState('');

  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedText(label);
      setTimeout(() => setCopiedText(''), 2500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleProofFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDepError('');
    const file = e.target.files?.[0];
    if (!file) {
      setProofData('');
      setProofName('');
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setDepError('Format non autorisé : sélectionnez une image PNG, JPEG ou WebP uniquement.');
      e.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setDepError('Image trop volumineuse (2 Mo maximum).');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProofData(reader.result);
        setProofName(file.name.slice(0, 80));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDepError('');
    setDepSuccess('');
    const amountNum = Math.round(Number(depAmount));
    if (!Number.isFinite(amountNum) || amountNum < 500 || amountNum > 5000000) {
      setDepError('Saisissez un montant valide entre 500 et 5 000 000 FCFA.');
      return;
    }
    if (!/^[A-Za-z0-9._-]{4,64}$/.test(depTxRef.trim())) {
      setDepError('Saisissez la référence exacte de votre reçu opérateur (4 à 64 caractères).');
      return;
    }

    setDepSubmitting(true);
    try {
      const res = await submitDepositRequest({
        operator: selectedOperator,
        amount: amountNum,
        providerTxRef: depTxRef.trim(),
        proofImageData: proofData || undefined,
        proofFilename: proofName || undefined,
      });
      setDepAmount('');
      setDepTxRef('');
      setProofData('');
      setProofName('');
      setDepSuccess(
        `Demande ${res.reference} enregistrée (${res.status}). Votre solde sera crédité uniquement après vérification réelle du paiement par l’administration.`
      );
    } catch (err) {
      setDepError(err instanceof Error ? err.message : 'Erreur soumission demande de recharge.');
    } finally {
      setDepSubmitting(false);
    }
  };

  const handlePrepareWithdrawal = (e: React.FormEvent) => {
    e.preventDefault();
    setWdrError('');
    setWdrSuccess('');
    const amt = Math.round(Number(wdrAmount));
    if (!Number.isFinite(amt) || amt < 1000 || amt > 2000000) {
      setWdrError('Montant de retrait invalide (1 000 à 2 000 000 FCFA).');
      return;
    }
    if (amt > wallet.mainBalance) {
      setWdrError(
        `Solde disponible réel insuffisant (${formatFCFA(wallet.mainBalance)}). Les fonds du mode Bac à Sable ne sont pas retirables.`
      );
      return;
    }
    const phoneCheck = validateIvorianPhone(wdrPhone);
    if (!phoneCheck.valid) {
      setWdrError('Numéro de téléphone ivoirien invalide (+225 01/05/07 XX XX XX XX).');
      return;
    }
    setPendingIdemKey(makeSafeId('wdr'));
    setPinModalOpen(true);
  };

  const handlePinVerifiedForWithdrawal = async (pinAssertionToken: string) => {
    setPinModalOpen(false);
    setWdrSubmitting(true);
    setWdrError('');
    try {
      const res = await submitWithdrawalRequest({
        operator: wdrOperator,
        destinationPhone: wdrPhone.trim(),
        amount: Math.round(Number(wdrAmount)),
        idempotencyKey: pendingIdemKey || makeSafeId('wdr'),
        pinAssertionToken,
      });
      setWdrAmount('');
      setWdrSuccess(
        `Demande de retrait ${res.reference} enregistrée (${res.status}). Les fonds ont été réservés sur votre portefeuille en attendant le versement.`
      );
    } catch (err) {
      setWdrError(err instanceof Error ? err.message : 'Erreur lors de la demande de retrait.');
    } finally {
      setWdrSubmitting(false);
    }
  };

  const omReceiver = depositChannels.orangeMoneyReceiver || '+225 0712629007';
  const waveUrl = depositChannels.wavePaymentUrl || 'https://pay.wave.com/m/M_ci_AZuHMwU5nfB4/c/ci/';

  return (
    <div className="space-y-6">
      {/* Header Summary & Mode Switcher */}
      <div className="bg-[#07142E] text-white rounded-3xl p-6 sm:p-7 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <p className="text-xs font-bold tracking-wider text-[#60A5FA]">
            RECHARGES & RETRAITS SÉCURISÉS
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
            Recharger mon compte & Retirer
          </h1>
          <p className="text-xs text-slate-300 tabular-nums">
            Solde disponible réel : <strong className="text-white">{formatFCFA(wallet.mainBalance)}</strong>
            <span className="mx-2 text-slate-500">·</span>
            Bac à Sable (non retirable) : <span className="text-slate-300">{formatFCFA(wallet.sandboxBalance)}</span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 bg-white/10 rounded-2xl shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('topup')}
            className={`min-h-[42px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              activeTab === 'topup' ? 'bg-[#0057FF] text-white' : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <ArrowDownCircle className="w-4 h-4" />
            Recharger mon compte
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('withdraw')}
            className={`min-h-[42px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              activeTab === 'withdraw' ? 'bg-[#0057FF] text-white' : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <ArrowUpCircle className="w-4 h-4" />
            Demander un retrait
          </button>
        </div>
      </div>

      {activeTab === 'topup' ? (
        <div className="space-y-6">
          {/* Two Clear Operator Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1: Orange Money */}
            <button
              type="button"
              onClick={() => setSelectedOperator('ORANGE_MONEY')}
              className={`text-left p-5 rounded-3xl border transition-colors space-y-3 ${
                selectedOperator === 'ORANGE_MONEY'
                  ? 'bg-white dark:bg-[#0B1730] border-[#FF7900] ring-2 ring-[#FF7900]/20'
                  : 'bg-white dark:bg-[#0B1730] border-slate-200 dark:border-slate-800 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <OrangeMoneyLogo size={42} />
                <span className="text-xs font-bold text-[#FF7900]">
                  {selectedOperator === 'ORANGE_MONEY' ? 'Sélectionné' : 'Choisir'}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 space-y-1">
                <p className="text-[11px] font-semibold text-slate-500">Numéro de réception Orange Money</p>
                <p className="font-mono text-base font-extrabold text-[#07142E] dark:text-white tracking-wide">
                  {omReceiver}
                </p>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {depositChannels.orangeMoney.modeLabel}
              </p>
            </button>

            {/* Card 2: Wave */}
            <button
              type="button"
              onClick={() => setSelectedOperator('WAVE')}
              className={`text-left p-5 rounded-3xl border transition-colors space-y-3 ${
                selectedOperator === 'WAVE'
                  ? 'bg-white dark:bg-[#0B1730] border-[#1DC4FF] ring-2 ring-[#1DC4FF]/25'
                  : 'bg-white dark:bg-[#0B1730] border-slate-200 dark:border-slate-800 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <WaveLogo size={42} />
                <span className="text-xs font-bold text-[#0EA5E9]">
                  {selectedOperator === 'WAVE' ? 'Sélectionné' : 'Choisir'}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 space-y-1">
                <p className="text-[11px] font-semibold text-slate-500">Lien de paiement Wave (Destinataire : YANGO PAY)</p>
                <p className="font-mono text-xs font-semibold text-[#07142E] dark:text-white truncate">
                  {waveUrl}
                </p>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {depositChannels.wave.modeLabel}
              </p>
            </button>
          </div>

          {/* Operator Payment Instructions & Submission Form */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
              {selectedOperator === 'ORANGE_MONEY' ? (
                <>
                  <OrangeMoneyLogo size={40} />
                  <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                    Procédure de recharge Orange Money
                  </h2>
                  <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 list-decimal pl-4">
                    <li>Saisissez le montant souhaité en FCFA dans le formulaire ci-contre.</li>
                    <li>
                      Copiez le numéro officiel de réception ci-dessous et effectuez le transfert depuis votre application Orange Money ou <span className="font-mono font-bold">#144#</span>.
                    </li>
                    <li>Relevez la référence exacte reçue par SMS (ID transaction Orange Money).</li>
                    <li>Soumettez la référence (et une capture d’écran optionnelle) pour validation administrative.</li>
                  </ol>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] text-slate-500">Numéro de réception</p>
                      <p className="font-mono text-lg font-extrabold text-[#07142E] dark:text-white">
                        {omReceiver}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(omReceiver, 'Numéro Orange Money copié')}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#FF7900] hover:bg-[#E06A00] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copier
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <WaveLogo size={40} />
                  <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                    Procédure de recharge Wave
                  </h2>

                  {/* Mandatory Compliance Warning for YANGO PAY link */}
                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 space-y-1.5">
                    <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-xs">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        {depositChannels.waveLinkVerified
                          ? 'Information destinataire Wave : YANGO PAY'
                          : 'Avertissement de conformité — Lien Wave non encore certifié'}
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-700 dark:text-amber-300/90 leading-relaxed">
                      {depositChannels.waveLinkVerified
                        ? 'Le lien de paiement ci-dessous affiche « YANGO PAY » comme destinataire. L’administration a confirmé son utilisation pour cette caisse.'
                        : 'Ce lien Wave affiche le destinataire « YANGO PAY » et non RAHIM MONEY. Il est en attente de vérification définitive par la direction : vérifiez avant de valider tout paiement.'}
                    </p>
                  </div>

                  <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 list-decimal pl-4">
                    <li>Cliquez sur le bouton <strong>PAYER AVEC WAVE</strong> ci-dessous pour ouvrir le lien Wave.</li>
                    <li>Réglez le montant exact en FCFA puis relevez l’identifiant de transaction affiché dans Wave.</li>
                    <li>Saisissez ce montant, la référence Wave et joignez votre capture d’écran si souhaité.</li>
                  </ol>

                  <a
                    href={waveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[#1DC4FF] hover:bg-[#0EA5E9] text-[#07142E] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>PAYER AVEC WAVE</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </>
              )}

              {copiedText && (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{copiedText}</p>
              )}

              <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0057FF] shrink-0 mt-0.5" />
                <span>
                  Sécurité stricte : aucune capture d’écran ne crédite automatiquement votre compte. Chaque dépôt est crédité une seule fois après contrôle réel du paiement.
                </span>
              </div>
            </section>

            {/* Form */}
            <section className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                Déclarer mon paiement {selectedOperator === 'ORANGE_MONEY' ? 'Orange Money' : 'Wave'}
              </h2>

              {depError && (
                <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
                  {depError}
                </div>
              )}
              {depSuccess && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {depSuccess}
                </div>
              )}

              <form onSubmit={handleDepositSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Montant payé (FCFA)
                    </label>
                    <input
                      type="number"
                      min={500}
                      max={5000000}
                      required
                      value={depAmount}
                      onChange={(e) => setDepAmount(e.target.value)}
                      placeholder="Ex. 25000"
                      className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm font-bold tabular-nums text-[#07142E] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Référence transaction opérateur
                    </label>
                    <input
                      type="text"
                      required
                      value={depTxRef}
                      onChange={(e) => setDepTxRef(e.target.value)}
                      placeholder={selectedOperator === 'ORANGE_MONEY' ? 'Ex. OM260412.1845.A901' : 'Ex. WVCI-9483021'}
                      className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm text-[#07142E] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Capture d’écran du reçu (optionnel · PNG, JPEG, WebP · max 2 Mo)
                  </label>
                  <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 cursor-pointer hover:border-[#0057FF] transition-colors">
                    <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                      <ImagePlus className="w-4 h-4 text-[#0057FF]" />
                      <span className="truncate">{proofName || 'Joindre la preuve de paiement (recommandé)'}</span>
                    </div>
                    <span className="text-xs font-bold text-[#0057FF] shrink-0">Parcourir</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleProofFileChange}
                      className="hidden"
                    />
                  </label>
                  {proofData && (
                    <div className="mt-2 flex items-center gap-3">
                      <img
                        src={proofData}
                        alt="Aperçu justificatif"
                        className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setProofData('');
                          setProofName('');
                        }}
                        className="text-xs text-red-600 hover:underline font-semibold"
                      >
                        Retirer la capture
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={depSubmitting}
                  className="w-full min-h-[48px] rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] disabled:opacity-50 text-white text-sm font-bold transition-colors"
                >
                  {depSubmitting ? 'Enregistrement sécurisé...' : 'Soumettre ma demande de recharge'}
                </button>
              </form>
            </section>
          </div>

          {/* Deposit History */}
          <section className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
              Historique de mes demandes de recharge ({depositRequests.length})
            </h2>
            {depositRequests.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Aucune demande de recharge enregistrée pour le moment.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {depositRequests.map((dep) => {
                  const st = DEPOSIT_STATUS_LABELS[dep.status] || DEPOSIT_STATUS_LABELS.EN_ATTENTE;
                  return (
                    <div key={dep.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#07142E] dark:text-white">
                            {dep.operator === 'ORANGE_MONEY' ? 'Orange Money' : 'Wave'}
                          </span>
                          <span className="font-mono text-xs text-slate-500">{dep.reference}</span>
                          <span className={`text-[11px] font-extrabold ${st.tone}`}>{st.label}</span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Réf. opérateur : <span className="font-mono font-semibold">{dep.providerTxRef}</span> ·{' '}
                          {new Date(dep.createdAt).toLocaleString('fr-FR')}
                        </p>
                        {dep.verificationNotes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Note : {dep.verificationNotes}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <p className="font-mono text-sm font-extrabold tabular-nums text-[#07142E] dark:text-white">
                          +{formatFCFA(dep.amount)}
                        </p>
                        <button
                          type="button"
                          onClick={() => downloadDepositRequestReceiptPdf({ deposit: dep, account })}
                          className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Reçu PDF
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* ===================== WITHDRAWAL TAB ===================== */
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                Demander un retrait vers Mobile Money
              </h2>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 text-xs space-y-1">
                <p className="text-slate-500">
                  Solde disponible retirable :{' '}
                  <strong className="font-mono text-sm text-[#07142E] dark:text-white tabular-nums">
                    {formatFCFA(wallet.mainBalance)}
                  </strong>
                </p>
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#0057FF] shrink-0" />
                  Le montant est réservé lors de la demande puis versé par l’administration (ou recrédité en cas de refus). Les fonds Bac à Sable ne sont jamais retirables.
                </p>
              </div>

              {wdrError && (
                <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
                  {wdrError}
                </div>
              )}
              {wdrSuccess && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {wdrSuccess}
                </div>
              )}

              <form onSubmit={handlePrepareWithdrawal} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Opérateur de réception
                  </label>
                  <select
                    value={wdrOperator}
                    onChange={(e) => setWdrOperator(e.target.value as WithdrawalOperator)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-semibold text-[#07142E] dark:text-white"
                  >
                    <option value="ORANGE_MONEY">Orange Money CI</option>
                    <option value="WAVE">Wave CI</option>
                    <option value="MTN_MOMO">MTN MoMo CI</option>
                    <option value="MOOV_MONEY">Moov Money CI</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Numéro bénéficiaire (+225)
                  </label>
                  <input
                    type="tel"
                    required
                    value={wdrPhone}
                    onChange={(e) => setWdrPhone(e.target.value)}
                    placeholder="+225 07 12 34 56 78"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm text-[#07142E] dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Montant à retirer (FCFA · min 1 000 FCFA)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    max={2000000}
                    required
                    value={wdrAmount}
                    onChange={(e) => setWdrAmount(e.target.value)}
                    placeholder="Ex. 15000"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm font-bold tabular-nums text-[#07142E] dark:text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={wdrSubmitting || wallet.mainBalance < 1000}
                  className="w-full min-h-[48px] rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] disabled:opacity-50 text-white text-sm font-bold transition-colors"
                >
                  {wdrSubmitting ? 'Réservation en cours...' : 'Valider avec mon code PIN'}
                </button>
              </form>
            </section>

            {/* Withdrawal History */}
            <section className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                Suivi de mes retraits ({withdrawalRequests.length})
              </h2>

              {withdrawalRequests.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  Aucune demande de retrait enregistrée.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[480px] overflow-y-auto">
                  {withdrawalRequests.map((wdr) => {
                    const st = WITHDRAWAL_STATUS_LABELS[wdr.status] || WITHDRAWAL_STATUS_LABELS.EN_ATTENTE;
                    const Icon =
                      wdr.status === 'PAYE'
                        ? CheckCircle2
                        : wdr.status === 'REFUSE'
                          ? XCircle
                          : Clock;
                    return (
                      <div key={wdr.id} className="py-3.5 flex items-start justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Icon className={`w-4 h-4 shrink-0 ${st.tone}`} />
                            <span className="text-sm font-bold text-[#07142E] dark:text-white">
                              {wdr.operator.replace('_', ' ')}
                            </span>
                            <span className={`text-[11px] font-extrabold ${st.tone}`}>{st.label}</span>
                          </div>
                          <p className="text-xs text-slate-500 font-mono">{wdr.destinationPhone} · {wdr.reference}</p>
                          {wdr.payoutReference && (
                            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono">
                              Réf. versement : {wdr.payoutReference}
                            </p>
                          )}
                          {wdr.reviewNotes && (
                            <p className="text-[11px] text-slate-500">{wdr.reviewNotes}</p>
                          )}
                        </div>
                        <div className="text-right shrink-0 space-y-1.5">
                          <p className="font-mono text-sm font-extrabold tabular-nums text-[#07142E] dark:text-white">
                            -{formatFCFA(wdr.amount)}
                          </p>
                          <button
                            type="button"
                            onClick={() => downloadWithdrawalRequestReceiptPdf({ withdrawal: wdr, account })}
                            className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      <PinPadModal
        open={pinModalOpen}
        mode="verify"
        title="Confirmer la demande de retrait"
        uid={account.uid}
        security={security}
        onClose={() => setPinModalOpen(false)}
        onVerified={(token) => {
          void handlePinVerifiedForWithdrawal(token);
        }}
      />
    </div>
  );
}
