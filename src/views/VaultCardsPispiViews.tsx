import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  PiggyBank,
  Play,
  Plus,
  QrCode,
  ScanLine,
  Search,
  Send,
  ShieldAlert,
  Snowflake,
  Star,
  Unlock,
  UserCheck,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import {
  addBeneficiary,
  createPispiMoneyRequest,
  createVaultGoal,
  fetchPispiStatus,
  lookupPispiAlias,
  recordFinancialTransaction,
  requestVirtualCard,
  respondToPispiRequest,
  testSandboxCardPayment,
  toggleBeneficiaryFavorite,
  topUpVirtualCard,
  updateCardControls,
  updateVaultGoalProgress,
  type PispiConnectorStatusPayload,
  type PispiResolvedAliasPayload,
} from '../services/coreData';
import { downloadTransactionReceiptPdf } from '../services/pdfGenerator';
import { formatFCFA, UEMOA_INSTITUTIONS, type UemoaInstitution } from '../services/uemoa';
import type {
  BeneficiaryDoc,
  EnvironmentMode,
  PispiProfileDoc,
  PispiRequestDoc,
  SavingsGoalDoc,
  TransactionDoc,
  UserAccount,
  UserPrivateSecurity,
  VirtualCardDoc,
  WalletDoc,
} from '../types/rahim';
import { PinPadModal } from '../components/PinPadModal';
import { QrCodeSvg } from '../components/QrCodeSvg';

/* ===================== COFFRE (EPARGNE) ===================== */
export function VaultView({
  account,
  security,
  wallet,
  environment,
  goals,
  transactions,
  onSuccessReceipt,
}: {
  account: UserAccount;
  security: UserPrivateSecurity | null;
  wallet: WalletDoc;
  environment: EnvironmentMode;
  goals: SavingsGoalDoc[];
  transactions: TransactionDoc[];
  onSuccessReceipt: (tx: TransactionDoc) => void;
}) {
  const [action, setAction] = useState<'vault_deposit' | 'vault_withdraw'>('vault_deposit');
  const [selectedGoalId, setSelectedGoalId] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [error, setError] = useState('');
  const [pinOpen, setPinOpen] = useState(false);

  // Create new goal
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [scheduleFreq, setScheduleFreq] = useState<'none' | 'daily' | 'weekly' | 'monthly'>('weekly');
  const [scheduleAmt, setScheduleAmt] = useState('5000');

  const vaultBalance = environment === 'sandbox' ? wallet.sandboxVaultBalance : wallet.vaultBalance;
  const mainBalance = environment === 'sandbox' ? wallet.sandboxBalance : wallet.mainBalance;
  const vaultHistory = transactions.filter((t) => t.type === 'vault_deposit' || t.type === 'vault_withdraw');

  const handleStartVaultMove = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const amt = Number(amountStr);
    if (!Number.isFinite(amt) || amt < 100) {
      setError('Montant minimum : 100 FCFA.');
      return;
    }
    if (environment === 'sandbox') {
      if (action === 'vault_deposit' && mainBalance < amt) {
        setError('Solde principal Bac à sable insuffisant.');
        return;
      }
      if (action === 'vault_withdraw' && vaultBalance < amt) {
        setError('Solde Coffre Bac à sable insuffisant.');
        return;
      }
    }
    setPinOpen(true);
  };

  const handleTriggerScheduledGoal = (goal: SavingsGoalDoc) => {
    setError('');
    if (goal.scheduleAmount < 100) return;
    if (environment === 'sandbox' && mainBalance < goal.scheduleAmount) {
      setError(`Solde principal insuffisant pour exécuter l'échéance "${goal.title}" (${formatFCFA(goal.scheduleAmount)}).`);
      return;
    }
    setAction('vault_deposit');
    setSelectedGoalId(goal.id);
    setAmountStr(String(goal.scheduleAmount));
    setPinOpen(true);
  };

  const handlePinVerified = async (pinAssertionToken: string) => {
    setPinOpen(false);
    const amt = Number(amountStr);
    const idempotencyKey = `vlt_${account.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      const exec = await apiFetch<{
        status: TransactionDoc['status'];
        providerStatus: string;
        providerName: string;
        reference: string;
      }>('/api/providers/execute', {
        method: 'POST',
        body: JSON.stringify({
          pinAssertionToken,
          idempotencyKey,
          amount: amt,
          channel: action,
          environment,
        }),
      });

      const txId = await recordFinancialTransaction({
        uid: account.uid,
        type: action,
        channel: 'coffre',
        environment,
        direction: 'internal',
        amount: amt,
        fee: 0,
        totalAmount: amt,
        status: exec.status,
        providerStatus: exec.providerStatus,
        providerName: 'Coffre RAHIM MONEY',
        recipientName: action === 'vault_deposit' ? 'Dépôt vers Coffre' : 'Retrait vers Solde Principal',
        recipientIdentifier: selectedGoalId || 'COFFRE-GENERAL',
        reference: exec.reference,
        idempotencyKey,
        description: action === 'vault_deposit' ? 'Épargne vers Coffre' : 'Retrait depuis Coffre',
        category: 'Épargne',
        flaggedSuspicious: false,
      });

      if (selectedGoalId && exec.status === 'sandbox_settled') {
        const goal = goals.find((g) => g.id === selectedGoalId);
        if (goal) {
          const next = action === 'vault_deposit' ? goal.currentAmount + amt : Math.max(0, goal.currentAmount - amt);
          await updateVaultGoalProgress(goal.id, next, goal.targetAmount);
        }
      }

      onSuccessReceipt({
        id: txId,
        uid: account.uid,
        type: action,
        channel: 'coffre',
        environment,
        direction: 'internal',
        amount: amt,
        fee: 0,
        totalAmount: amt,
        currency: 'XOF',
        status: exec.status,
        providerStatus: exec.providerStatus,
        providerName: 'Coffre RAHIM MONEY',
        recipientName: action === 'vault_deposit' ? 'Dépôt Coffre' : 'Retrait Coffre',
        recipientIdentifier: selectedGoalId || 'COFFRE',
        reference: exec.reference,
        idempotencyKey,
        description: 'Mouvement Coffre',
        category: 'Épargne',
        flaggedSuspicious: false,
        createdAt: new Date().toISOString(),
      });

      setAmountStr('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur opération Coffre.');
    }
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(goalTarget);
    if (!goalTitle.trim() || !Number.isFinite(target) || target < 1000) return;
    await createVaultGoal({
      uid: account.uid,
      title: goalTitle.trim(),
      targetAmount: target,
      environment,
      scheduleFrequency: scheduleFreq,
      scheduleAmount: Number(scheduleAmt) || 0,
    });
    setGoalTitle('');
    setGoalTarget('');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-[#07142E] text-white rounded-3xl p-6 space-y-5 border border-slate-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                <PiggyBank className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-lg font-bold">Coffre RAHIM</h1>
                <p className="text-xs text-slate-300">Portefeuille d’épargne sécurisé par PIN</p>
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs text-slate-400">Montant total économisé</p>
            <p className="font-display text-3xl font-extrabold tabular-nums mt-1">
              {formatFCFA(vaultBalance)}
            </p>
            <p className="text-xs text-slate-400 mt-1 tabular-nums">
              Solde principal disponible : {formatFCFA(mainBalance)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 bg-white/10 rounded-xl">
            <button
              type="button"
              onClick={() => setAction('vault_deposit')}
              className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                action === 'vault_deposit' ? 'bg-[#0057FF] text-white' : 'text-slate-300'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4" />
              Déposer
            </button>
            <button
              type="button"
              onClick={() => setAction('vault_withdraw')}
              className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                action === 'vault_withdraw' ? 'bg-[#0057FF] text-white' : 'text-slate-300'
              }`}
            >
              <ArrowUpRight className="w-4 h-4" />
              Retirer
            </button>
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <form onSubmit={handleStartVaultMove} className="space-y-3">
            {goals.length > 0 && (
              <select
                value={selectedGoalId}
                onChange={(e) => setSelectedGoalId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-white/10 border border-white/15 text-xs text-white"
              >
                <option value="" className="text-slate-900">Coffre général (sans objectif lié)</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id} className="text-slate-900">
                    Objectif : {g.title} ({formatFCFA(g.currentAmount)} / {formatFCFA(g.targetAmount)})
                  </option>
                ))}
              </select>
            )}
            <div className="flex gap-2">
              <input
                type="number"
                min={100}
                required
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="Montant en FCFA"
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white/10 border border-white/15 font-mono text-sm text-white placeholder:text-slate-400 tabular-nums"
              />
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold whitespace-nowrap"
              >
                Valider (PIN)
              </button>
            </div>
          </form>
        </div>

        {/* Create Goal & Schedule */}
        <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-[#0057FF]" />
            <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
              Nouvel objectif & épargne programmée
            </h2>
          </div>

          <form onSubmit={handleCreateGoal} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder="Ex. Fonds d’urgence, Scolarité"
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
              <input
                type="number"
                min={1000}
                required
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                placeholder="Objectif (FCFA)"
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm tabular-nums"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={scheduleFreq}
                onChange={(e) => setScheduleFreq(e.target.value as typeof scheduleFreq)}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              >
                <option value="none">Sans programmation automatique</option>
                <option value="daily">Épargne quotidienne</option>
                <option value="weekly">Épargne hebdomadaire</option>
                <option value="monthly">Épargne mensuelle</option>
              </select>
              <input
                type="number"
                min={0}
                value={scheduleAmt}
                onChange={(e) => setScheduleAmt(e.target.value)}
                placeholder="Montant programmé (FCFA)"
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm tabular-nums"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#07142E] dark:bg-[#0057FF] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Créer l’objectif d’épargne
            </button>
          </form>

          <div className="pt-2 space-y-3">
            {goals.map((g) => {
              const pct = Math.min(100, Math.round((g.currentAmount / Math.max(1, g.targetAmount)) * 100));
              return (
                <div key={g.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-[#07142E] dark:text-white">{g.title}</span>
                    <span className="font-mono text-[#0057FF] tabular-nums">{pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-[#0057FF]" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                    <span>{formatFCFA(g.currentAmount)} / {formatFCFA(g.targetAmount)}</span>
                    <span>
                      {g.scheduleFrequency === 'none'
                        ? 'Manuel'
                        : `Programmé (${g.scheduleFrequency}) · ${formatFCFA(g.scheduleAmount)}`}
                    </span>
                  </div>
                  {g.scheduleFrequency !== 'none' && g.scheduleAmount >= 100 && g.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => handleTriggerScheduledGoal(g)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#0057FF]/10 hover:bg-[#0057FF]/20 text-[#0057FF] dark:text-[#60A5FA] text-[11px] font-semibold inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3 h-3" />
                      Exécuter l’échéance ({formatFCFA(g.scheduleAmount)})
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
          Historique des mouvements Coffre
        </h2>
        {vaultHistory.length === 0 ? (
          <p className="text-xs text-slate-500">Aucun mouvement Coffre enregistré.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {vaultHistory.map((tx) => (
              <button
                key={tx.id}
                type="button"
                onClick={() => onSuccessReceipt(tx)}
                className="w-full py-2.5 px-2 rounded-xl flex justify-between items-center text-xs text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <span className="font-medium text-[#07142E] dark:text-white">{tx.recipientName} · {tx.reference}</span>
                <span className="font-mono font-bold tabular-nums">{formatFCFA(tx.amount)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <PinPadModal
        open={pinOpen}
        mode="verify"
        title="Sécuriser l’opération Coffre"
        uid={account.uid}
        security={security}
        onClose={() => setPinOpen(false)}
        onVerified={handlePinVerified}
      />
    </div>
  );
}

/* ===================== CARTE BANCAIRE ===================== */
export function CardsView({
  account,
  security,
  wallet,
  environment,
  cards,
  transactions,
  onSuccessReceipt,
}: {
  account: UserAccount;
  security: UserPrivateSecurity | null;
  wallet: WalletDoc;
  environment: EnvironmentMode;
  cards: VirtualCardDoc[];
  transactions: TransactionDoc[];
  onSuccessReceipt: (tx: TransactionDoc) => void;
}) {
  const [selectedCardIdx, setSelectedCardIdx] = useState(0);
  const [cardType, setCardType] = useState<'virtual_uemoa_visa' | 'virtual_mastercard'>('virtual_uemoa_visa');
  const [partnerBank, setPartnerBank] = useState('Ecobank Côte d’Ivoire');
  const [revealPinOpen, setRevealPinOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const activeCard = cards[selectedCardIdx] || cards[0] || null;
  const [dailyLimit, setDailyLimit] = useState(activeCard?.dailyLimit || 250000);
  const [monthlyLimit, setMonthlyLimit] = useState(activeCard?.monthlyLimit || 1500000);

  // Topup & Sandbox payment state
  const [topupAmount, setTopupAmount] = useState('10000');
  const [sandboxMerchant, setSandboxMerchant] = useState('Boutique En Ligne Abidjan');
  const [sandboxPayAmount, setSandboxPayAmount] = useState('2500');
  const [pinAction, setPinAction] = useState<'topup' | 'sandbox_pay' | null>(null);

  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (activeCard) {
      setDailyLimit(activeCard.dailyLimit);
      setMonthlyLimit(activeCard.monthlyLimit);
    }
  }, [activeCard]);

  const cardHistory = transactions.filter((t) => t.type === 'card_payment' || t.type === 'card_topup');
  const activeCardBalance = activeCard
    ? environment === 'sandbox'
      ? activeCard.sandboxCardBalance
      : activeCard.cardBalance
    : 0;
  const walletBalance = environment === 'sandbox' ? wallet.sandboxBalance : wallet.mainBalance;

  const statusLabels: Record<VirtualCardDoc['status'], { label: string; color: string }> = {
    kyc_required: { label: 'Vérification KYC requise avant émission', color: 'text-amber-300' },
    awaiting_issuer: { label: 'Demande transmise — En attente d’attribution admin/émetteur', color: 'text-amber-300' },
    active_partner: { label: 'Carte active (émetteur partenaire)', color: 'text-emerald-300' },
    suspended: { label: 'Carte suspendue par conformité', color: 'text-red-300' },
    disabled: { label: 'Carte désactivée définitivement', color: 'text-red-300' },
  };

  const handleRequestCard = async () => {
    setLoading(true);
    setError('');
    setFeedback('');
    try {
      await requestVirtualCard({
        uid: account.uid,
        cardType,
        partnerBank,
        kycVerified: account.kycStatus === 'verified',
        dailyLimit,
        monthlyLimit,
      });
      setFeedback('Demande de carte enregistrée. Un administrateur ou l’émetteur partenaire va attribuer votre référence tokenisée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur demande de carte.');
    } finally {
      setLoading(false);
    }
  };

  const handleStartTopup = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    if (!activeCard) return;
    const amt = Number(topupAmount);
    if (!Number.isFinite(amt) || amt < 500 || amt > 1000000) {
      setError('Montant de recharge invalide (500 à 1 000 000 FCFA).');
      return;
    }
    if (environment === 'sandbox' && walletBalance < amt) {
      setError('Solde portefeuille Bac à Sable insuffisant.');
      return;
    }
    setPinAction('topup');
  };

  const handleStartSandboxPayment = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    if (!activeCard) return;
    const amt = Number(sandboxPayAmount);
    if (!sandboxMerchant.trim() || !Number.isFinite(amt) || amt < 100) {
      setError('Marchand et montant minimum 100 FCFA requis.');
      return;
    }
    if (activeCardBalance < amt) {
      setError('Solde de la carte insuffisant. Rechargez d’abord votre carte.');
      return;
    }
    setPinAction('sandbox_pay');
  };

  const handlePinVerifiedForCardOp = async (pinAssertionToken: string) => {
    const currentAction = pinAction;
    setPinAction(null);
    if (!activeCard || !currentAction) return;

    setLoading(true);
    setError('');
    setFeedback('');
    try {
      if (currentAction === 'topup') {
        const amt = Number(topupAmount);
        const res = await topUpVirtualCard({
          cardId: activeCard.id,
          amount: amt,
          environment,
          pinAssertionToken,
        });
        setFeedback(`Recharge ${res.reference} traitée (${res.providerStatus}).`);
        onSuccessReceipt({
          id: res.reference,
          uid: account.uid,
          type: 'card_topup',
          channel: 'carte_rahim',
          environment,
          direction: 'internal',
          amount: amt,
          fee: 0,
          totalAmount: amt,
          currency: 'XOF',
          status: res.status as TransactionDoc['status'],
          providerStatus: res.providerStatus,
          providerName: activeCard.partnerBank,
          recipientName: `Recharge Carte ${activeCard.maskedPan}`,
          recipientIdentifier: activeCard.maskedPan,
          reference: res.reference,
          idempotencyKey: res.reference,
          description: 'Rechargement carte virtuelle depuis portefeuille',
          category: 'Carte',
          flaggedSuspicious: false,
          createdAt: new Date().toISOString(),
        });
      } else if (currentAction === 'sandbox_pay') {
        const amt = Number(sandboxPayAmount);
        const res = await testSandboxCardPayment({
          cardId: activeCard.id,
          merchant: sandboxMerchant.trim(),
          amount: amt,
          pinAssertionToken,
        });
        setFeedback(`Paiement carte Bac à Sable effectué (${res.reference}).`);
        onSuccessReceipt({
          id: res.reference,
          uid: account.uid,
          type: 'card_payment',
          channel: 'carte_visa_mc',
          environment: 'sandbox',
          direction: 'debit',
          amount: amt,
          fee: 0,
          totalAmount: amt,
          currency: 'XOF',
          status: 'sandbox_settled',
          providerStatus: 'Paiement carte Bac à Sable réglé',
          providerName: activeCard.partnerBank,
          recipientName: sandboxMerchant.trim(),
          recipientIdentifier: activeCard.maskedPan,
          reference: res.reference,
          idempotencyKey: res.reference,
          description: `Paiement carte chez ${sandboxMerchant.trim()}`,
          category: 'Carte',
          flaggedSuspicious: false,
          createdAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur opération carte.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {cards.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {cards.map((c, idx) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCardIdx(idx)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold ${
                idx === selectedCardIdx
                  ? 'bg-[#0057FF] text-white'
                  : 'bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800'
              }`}
            >
              {c.cardType === 'virtual_mastercard' ? 'Mastercard' : 'Visa'} · {c.maskedPan.slice(-4)}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 space-y-5">
          {/* Virtual Card Visual */}
          <div className="relative rounded-3xl overflow-hidden border border-slate-800 bg-[#07142E] text-white p-6 sm:p-7 min-h-[240px] flex flex-col justify-between">
            <img
              src="/src/assets/images/rahim_virtual_card_bg_1796712602860.jpg"
              alt="Surface carte bancaire virtuelle RAHIM MONEY"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-80"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07142E]/95 via-[#07142E]/50 to-transparent" />

            <div className="relative z-10 flex items-center justify-between">
              <span className="font-display text-sm font-bold tracking-wider">RAHIM MONEY</span>
              <span className="text-xs font-medium text-slate-200">
                {activeCard ? activeCard.partnerBank : 'Émetteur agréé UEMOA'}
              </span>
            </div>

            <div className="relative z-10 space-y-2 my-3">
              {activeCard && (
                <div className="flex items-baseline justify-between">
                  <div>
                    <p className="text-[10px] text-slate-300 uppercase tracking-wider">
                      Solde Carte ({environment === 'sandbox' ? 'Bac à Sable' : 'Production'})
                    </p>
                    <p className="font-display text-2xl font-extrabold tabular-nums">
                      {formatFCFA(activeCardBalance)}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-300">
                    {activeCard.cardType === 'virtual_mastercard' ? 'MASTERCARD' : 'VISA UEMOA'}
                  </span>
                </div>
              )}

              <p className="font-mono text-lg sm:text-xl font-bold tracking-widest tabular-nums">
                {activeCard
                  ? revealed
                    ? activeCard.status === 'active_partner'
                      ? activeCard.maskedPan
                      : 'Dossier en attente d’émission partenaire'
                    : activeCard.maskedPan
                  : '•••• •••• •••• ----'}
              </p>
              <div className="flex flex-wrap items-center gap-5 text-xs text-slate-200">
                <span>Titulaire : {account.displayName}</span>
                <span>Exp : {activeCard ? activeCard.expiryLabel : 'N/A'}</span>
                {activeCard?.issuerCardToken && revealed && (
                  <span className="font-mono text-[11px] text-blue-200">
                    Réf. Token : {activeCard.issuerCardToken}
                  </span>
                )}
              </div>
            </div>

            <div className="relative z-10 flex items-center justify-between gap-2 text-xs">
              <span className={`font-semibold ${activeCard ? (activeCard.isFrozen ? 'text-amber-300' : statusLabels[activeCard.status]?.color || 'text-white') : 'text-slate-300'}`}>
                {activeCard
                  ? activeCard.isFrozen
                    ? 'Carte temporairement bloquée'
                    : statusLabels[activeCard.status]?.label || activeCard.status
                  : 'Aucune carte émise'}
              </span>
              {activeCard && (
                <button
                  type="button"
                  onClick={() => (revealed ? setRevealed(false) : setRevealPinOpen(true))}
                  className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center gap-1.5 shrink-0"
                >
                  {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{revealed ? 'Masquer' : 'Détails (PIN)'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex items-start gap-2.5 text-xs text-[#07142E] dark:text-blue-200">
            <ShieldAlert className="w-4 h-4 text-[#0057FF] shrink-0 mt-0.5" />
            <p>
              Sécurité PCI-DSS : RAHIM MONEY ne stocke jamais de numéro PAN complet ni de code CVV. Seul le jeton partenaire et les 4 derniers chiffres masqués sont conservés après activation.
            </p>
          </div>

          {activeCard && activeCard.status === 'active_partner' && (
            <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-[#0057FF]" />
                  Recharger ma carte
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  Dispo : {formatFCFA(walletBalance)}
                </span>
              </div>

              <form onSubmit={handleStartTopup} className="space-y-3">
                <div className="flex gap-2">
                  {[5000, 10000, 25000, 50000].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setTopupAmount(String(v))}
                      className="flex-1 min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold hover:border-[#0057FF]"
                    >
                      +{v.toLocaleString('fr-FR')}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={500}
                    max={1000000}
                    required
                    value={topupAmount}
                    onChange={(e) => setTopupAmount(e.target.value)}
                    placeholder="Montant (FCFA)"
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm tabular-nums"
                  />
                  <button
                    type="submit"
                    disabled={loading || activeCard.isFrozen}
                    className="min-h-[44px] px-5 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                  >
                    Recharger (PIN)
                  </button>
                </div>
              </form>

              {environment === 'sandbox' && (
                <form onSubmit={handleStartSandboxPayment} className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Test de paiement en ligne (Bac à Sable uniquement)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={sandboxMerchant}
                      onChange={(e) => setSandboxMerchant(e.target.value)}
                      placeholder="Nom marchand"
                      className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                    />
                    <input
                      type="number"
                      min={100}
                      value={sandboxPayAmount}
                      onChange={(e) => setSandboxPayAmount(e.target.value)}
                      placeholder="FCFA"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading || activeCard.isFrozen}
                    className="w-full min-h-[40px] rounded-xl bg-[#07142E] dark:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    Exécuter un paiement carte test (PIN)
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          {feedback && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
              {feedback}
            </div>
          )}

          {!activeCard ? (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                Demander une carte virtuelle agréée
              </h2>
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Réseau & partenaire émetteur UEMOA
                </label>
                <select
                  value={cardType}
                  onChange={(e) => setCardType(e.target.value as typeof cardType)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                >
                  <option value="virtual_uemoa_visa">Carte Virtuelle Visa UEMOA</option>
                  <option value="virtual_mastercard">Carte Virtuelle Mastercard Prépayée</option>
                </select>
                <select
                  value={partnerBank}
                  onChange={(e) => setPartnerBank(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                >
                  {UEMOA_INSTITUTIONS.filter((i) => i.type === 'bank').map((b) => (
                    <option key={b.code} value={b.name}>{b.name}</option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleRequestCard}
                className="w-full min-h-[48px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <CreditCard className="w-4 h-4" />
                {loading ? 'Enregistrement...' : 'Soumettre la demande à l’émetteur'}
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                  Contrôles & plafonds de carte
                </h2>
                <button
                  type="button"
                  onClick={async () => {
                    await updateCardControls(activeCard.id, { isFrozen: !activeCard.isFrozen });
                    setFeedback(activeCard.isFrozen ? 'Carte débloquée.' : 'Carte temporairement bloquée.');
                  }}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                    activeCard.isFrozen
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {activeCard.isFrozen ? <Unlock className="w-4 h-4" /> : <Snowflake className="w-4 h-4" />}
                  {activeCard.isFrozen ? 'Débloquer la carte' : 'Bloquer la carte'}
                </button>
              </div>

              {activeCard.notes && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300">
                  Note émetteur : {activeCard.notes}
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500">Plafond journalier</span>
                    <span className="font-mono font-bold tabular-nums">{formatFCFA(dailyLimit)}</span>
                  </div>
                  <input
                    type="range"
                    min={25000}
                    max={2000000}
                    step={25000}
                    value={dailyLimit}
                    onChange={(e) => setDailyLimit(Number(e.target.value))}
                    className="w-full accent-[#0057FF]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500">Plafond mensuel</span>
                    <span className="font-mono font-bold tabular-nums">{formatFCFA(monthlyLimit)}</span>
                  </div>
                  <input
                    type="range"
                    min={100000}
                    max={5000000}
                    step={100000}
                    value={monthlyLimit}
                    onChange={(e) => setMonthlyLimit(Number(e.target.value))}
                    className="w-full accent-[#0057FF]"
                  />
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await updateCardControls(activeCard.id, { dailyLimit, monthlyLimit });
                    setFeedback('Plafonds de carte mis à jour.');
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#07142E] dark:bg-[#0057FF] text-white text-sm font-semibold"
                >
                  Enregistrer les plafonds
                </button>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Historique des recharges & paiements carte ({cardHistory.length})
                </h3>
                {cardHistory.length === 0 ? (
                  <p className="text-xs text-slate-500">Aucune opération carte enregistrée.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[240px] overflow-y-auto">
                    {cardHistory.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-2 text-xs py-2">
                        <button
                          type="button"
                          onClick={() => onSuccessReceipt(c)}
                          className="text-left min-w-0 flex-1 hover:text-[#0057FF]"
                        >
                          <p className="font-semibold truncate">{c.recipientName}</p>
                          <p className="text-[11px] text-slate-500 truncate">{c.reference} · {c.providerStatus}</p>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-semibold tabular-nums">{formatFCFA(c.totalAmount)}</span>
                          <button
                            type="button"
                            onClick={() => downloadTransactionReceiptPdf(c, { displayName: account.displayName, rahimTag: account.rahimTag, rahimId: account.rahimId })}
                            aria-label="Télécharger reçu PDF"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <PinPadModal
        open={revealPinOpen}
        mode="verify"
        title="Afficher les informations carte"
        uid={account.uid}
        security={security}
        onClose={() => setRevealPinOpen(false)}
        onVerified={() => {
          setRevealPinOpen(false);
          setRevealed(true);
        }}
      />

      <PinPadModal
        open={pinAction !== null}
        mode="verify"
        title={pinAction === 'topup' ? 'Confirmer le rechargement carte' : 'Confirmer le paiement carte'}
        uid={account.uid}
        security={security}
        onClose={() => setPinAction(null)}
        onVerified={handlePinVerifiedForCardOp}
      />
    </div>
  );
}

/* ===================== PI-SPI BCEAO INTEROPÉRABLE (STYLE WAVE) ===================== */
export function PispiView({
  account,
  security,
  wallet,
  environment,
  transactions,
  pispiProfile,
  pispiRequests,
  beneficiaries,
  initialAlias,
  onOpenScanner,
  onSuccessReceipt,
}: {
  account: UserAccount;
  security: UserPrivateSecurity | null;
  wallet: WalletDoc;
  environment: EnvironmentMode;
  transactions: TransactionDoc[];
  pispiProfile: PispiProfileDoc | null;
  pispiRequests: PispiRequestDoc[];
  beneficiaries: BeneficiaryDoc[];
  initialAlias?: string | null;
  onOpenScanner: () => void;
  onSuccessReceipt: (tx: TransactionDoc) => void;
}) {
  const [subTab, setSubTab] = useState<'send' | 'request' | 'qr' | 'beneficiaries'>('send');
  const [hideBalance, setHideBalance] = useState(false);
  const [connectorStatus, setConnectorStatus] = useState<PispiConnectorStatusPayload | null>(null);
  const [institutions, setInstitutions] = useState<UemoaInstitution[]>(UEMOA_INSTITUTIONS);

  // Send state
  const [alias, setAlias] = useState(initialAlias || '');
  const [resolvedPayload, setResolvedPayload] = useState<PispiResolvedAliasPayload | null>(null);
  const [selectedParticipant, setSelectedParticipant] = useState('Orange Money Côte d’Ivoire');
  const [amountStr, setAmountStr] = useState('');
  const [motif, setMotif] = useState('');
  const [confirmationOpen, setConfirmationOpen] = useState(false);

  // Request-to-Pay state
  const [reqPayerAlias, setReqPayerAlias] = useState('');
  const [reqAmount, setReqAmount] = useState('');
  const [reqMotif, setReqMotif] = useState('');
  const [pendingPayRequest, setPendingPayRequest] = useState<PispiRequestDoc | null>(null);

  // QR state
  const [qrAmount, setQrAmount] = useState('');
  const [copiedQr, setCopiedQr] = useState(false);

  // Beneficiaries add state
  const [benName, setBenName] = useState('');
  const [benAlias, setBenAlias] = useState('');
  const [benBank, setBenBank] = useState('Orange Money Côte d’Ivoire');

  // Search history
  const [historySearch, setHistorySearch] = useState('');

  // Shared Feedback & PIN
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [pinMode, setPinMode] = useState<'send' | 'pay_request' | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialAlias) {
      setAlias(initialAlias);
      setSubTab('send');
    }
  }, [initialAlias]);

  useEffect(() => {
    void fetchPispiStatus(environment)
      .then(setConnectorStatus)
      .catch(() => {});
    void apiFetch<{ institutions: UemoaInstitution[] }>('/api/pispi/directory')
      .then((d) => setInstitutions(d.institutions))
      .catch(() => {});
  }, [environment]);

  const activeBalance = environment === 'sandbox' ? wallet.sandboxBalance : wallet.mainBalance;
  const pispiHistory = transactions
    .filter((t) => t.type === 'pispi')
    .filter((t) => {
      const q = historySearch.trim().toLowerCase();
      if (!q) return true;
      return (
        t.recipientName.toLowerCase().includes(q) ||
        t.reference.toLowerCase().includes(q) ||
        t.recipientIdentifier.toLowerCase().includes(q)
      );
    });

  const pispiBeneficiaries = beneficiaries.filter((b) => b.channel === 'pispi' || b.channel === 'mobile_money' || b.channel === 'bank');
  const myPispiId = pispiProfile?.pispiId || `PSPI-CI-${account.rahimTag.toUpperCase()}`;
  const myPrimaryAlias = pispiProfile?.primaryAlias || `@${account.rahimTag}`;
  const personalQrPayload = `PISPI://pay?scheme=BCEAO-PISPI-UEMOA&participant=RAHIMCI&pispiId=${encodeURIComponent(myPispiId)}&alias=${encodeURIComponent(myPrimaryAlias)}&name=${encodeURIComponent(account.displayName)}${qrAmount && Number(qrAmount) >= 100 ? `&amount=${Math.round(Number(qrAmount))}` : ''}`;

  const handleLookupAlias = async (e?: React.FormEvent, customAlias?: string) => {
    if (e) e.preventDefault();
    const target = (customAlias ?? alias).trim();
    setError('');
    setFeedback('');
    setResolvedPayload(null);
    setConfirmationOpen(false);
    if (!target) {
      setError('Saisissez un alias PI-SPI (+225..., IBAN UEMOA, @tag ou PSPI-CI-...).');
      return;
    }
    setLoading(true);
    try {
      const res = await lookupPispiAlias(target, environment);
      setResolvedPayload(res);
      setSelectedParticipant(res.resolved.participantName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Alias non reconnu dans le répertoire PI-SPI.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenConfirmation = () => {
    setError('');
    const amt = Number(amountStr);
    if (!resolvedPayload) {
      setError('Identifiez d’abord le bénéficiaire dans l’annuaire PI-SPI.');
      return;
    }
    if (!Number.isFinite(amt) || amt < 100) {
      setError('Montant minimum PI-SPI : 100 FCFA.');
      return;
    }
    if (environment === 'sandbox' && wallet.sandboxBalance < amt + 150) {
      setError('Solde Bac à sable insuffisant (frais fixes PI-SPI : 150 FCFA).');
      return;
    }
    setConfirmationOpen(true);
  };

  const handlePinVerified = async (pinAssertionToken: string) => {
    const mode = pinMode;
    setPinMode(null);
    setLoading(true);
    setError('');
    try {
      if (mode === 'send' && resolvedPayload) {
        const amt = Number(amountStr);
        const idempotencyKey = `pispi_${account.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const exec = await apiFetch<{
          status: TransactionDoc['status'];
          providerStatus: string;
          providerName: string;
          reference: string;
          fee: number;
          totalAmount: number;
          flaggedSuspicious: boolean;
        }>('/api/providers/execute', {
          method: 'POST',
          body: JSON.stringify({
            pinAssertionToken,
            idempotencyKey,
            amount: amt,
            channel: 'pispi',
            environment,
          }),
        });

        const txId = await recordFinancialTransaction({
          uid: account.uid,
          type: 'pispi',
          channel: 'PI-SPI UEMOA',
          environment,
          direction: 'debit',
          amount: amt,
          fee: exec.fee,
          totalAmount: exec.totalAmount,
          status: exec.status,
          providerStatus: exec.providerStatus,
          providerName: `${selectedParticipant} · ${exec.providerName}`,
          recipientName: resolvedPayload.resolved.holderHint,
          recipientIdentifier: resolvedPayload.resolved.alias,
          reference: exec.reference,
          idempotencyKey,
          description: motif.trim() || `Transfert interopérable PI-SPI vers ${selectedParticipant}`,
          category: 'PI-SPI',
          flaggedSuspicious: exec.flaggedSuspicious,
        });

        setConfirmationOpen(false);
        setAmountStr('');
        setMotif('');
        onSuccessReceipt({
          id: txId,
          uid: account.uid,
          type: 'pispi',
          channel: 'PI-SPI UEMOA',
          environment,
          direction: 'debit',
          amount: amt,
          fee: exec.fee,
          totalAmount: exec.totalAmount,
          currency: 'XOF',
          status: exec.status,
          providerStatus: exec.providerStatus,
          providerName: selectedParticipant,
          recipientName: resolvedPayload.resolved.holderHint,
          recipientIdentifier: resolvedPayload.resolved.alias,
          reference: exec.reference,
          idempotencyKey,
          description: motif.trim() || `Transfert PI-SPI (${selectedParticipant})`,
          category: 'PI-SPI',
          flaggedSuspicious: exec.flaggedSuspicious,
          createdAt: new Date().toISOString(),
        });
      } else if (mode === 'pay_request' && pendingPayRequest) {
        const res = await respondToPispiRequest({
          requestId: pendingPayRequest.id,
          action: 'PAY',
          pinAssertionToken,
        });
        setFeedback(`Demande ${pendingPayRequest.reference} traitée (${res.status}).`);
        setPendingPayRequest(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur exécution PI-SPI.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateMoneyRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    const amt = Number(reqAmount);
    if (!reqPayerAlias.trim() || !Number.isFinite(amt) || amt < 100) {
      setError('Alias du payeur et montant minimum 100 FCFA requis.');
      return;
    }
    setLoading(true);
    try {
      const res = await createPispiMoneyRequest({
        payerAlias: reqPayerAlias.trim(),
        amount: amt,
        motif: reqMotif.trim() || 'Demande de paiement PI-SPI',
        environment,
      });
      setReqPayerAlias('');
      setReqAmount('');
      setReqMotif('');
      setFeedback(`Demande de paiement ${res.reference} enregistrée (${res.status}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur création demande.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddPispiBeneficiary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!benName.trim() || !benAlias.trim()) return;
    await addBeneficiary({
      uid: account.uid,
      name: benName.trim(),
      phone: benAlias.startsWith('+') ? benAlias.trim() : undefined,
      iban: benAlias.toUpperCase().startsWith('CI') ? benAlias.trim().toUpperCase() : undefined,
      rahimTag: benAlias.startsWith('@') ? benAlias.trim().slice(1) : undefined,
      bankName: benBank,
      channel: 'pispi',
      isFavorite: true,
    });
    setBenName('');
    setBenAlias('');
    setFeedback('Bénéficiaire PI-SPI enregistré dans vos favoris.');
  };

  return (
    <div className="space-y-6">
      {/* Wave-style Hero Card */}
      <div className="bg-gradient-to-br from-[#07142E] via-[#0B2559] to-[#0057FF] text-white rounded-3xl p-6 sm:p-7 space-y-5 border border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
              <Landmark className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                Hub Interopérable BCEAO · PI-SPI UEMOA
              </p>
              <h1 className="font-display text-xl font-extrabold">
                {myPispiId}
              </h1>
              <p className="text-xs text-blue-100">
                Alias principal : <span className="font-mono font-semibold">{myPrimaryAlias}</span> · Participant : RAHIMCI
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-[11px] text-blue-200">
              {environment === 'sandbox' ? 'Solde Bac à Sable PI-SPI' : 'Solde Production'}
            </p>
            <div className="flex items-center justify-end gap-2 mt-0.5">
              <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums">
                {hideBalance ? '•••••• FCFA' : formatFCFA(activeBalance)}
              </p>
              <button
                type="button"
                onClick={() => setHideBalance((h) => !h)}
                aria-label="Masquer ou afficher le solde PI-SPI"
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25"
              >
                {hideBalance ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* 4 Wave-style Quick Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          {[
            { id: 'send', label: 'Envoyer', icon: <Send className="w-4 h-4" /> },
            { id: 'request', label: 'Demander', icon: <ArrowDownLeft className="w-4 h-4" /> },
            { id: 'qr', label: 'QR Interopérable', icon: <QrCode className="w-4 h-4" /> },
            { id: 'beneficiaries', label: 'Bénéficiaires', icon: <Users className="w-4 h-4" /> },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSubTab(item.id as typeof subTab);
                setError('');
              }}
              className={`min-h-[46px] px-3 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                subTab === item.id
                  ? 'bg-white text-[#07142E]'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* BCEAO Connector Compliance Status */}
      {connectorStatus && environment === 'production' && !connectorStatus.productionActivated && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
          <ShieldAlert className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Passerelle PI-SPI Production en attente d’activation BCEAO</p>
            <p>
              Protocole : {connectorStatus.protocol}. Les opérations Production restent en statut <strong>EN ATTENTE DE PRESTATAIRE AGRÉÉ</strong> tant que les certificats partenaires ne sont pas configurés ({connectorStatus.missingCredentials.join(', ')}). Utilisez le mode <strong>Bac à Sable</strong> pour exécuter vos tests instantanés.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Workspace */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-5">
          {subTab === 'send' && (
            <>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                  Envoyer via PI-SPI (frais fixes 150 FCFA)
                </h2>
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="min-h-[36px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ScanLine className="w-3.5 h-3.5 text-[#0057FF]" />
                  Scanner QR
                </button>
              </div>

              {pispiBeneficiaries.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {pispiBeneficiaries.slice(0, 5).map((b) => {
                    const target = b.phone || b.iban || (b.rahimTag ? `@${b.rahimTag}` : b.name);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setAlias(target);
                          void handleLookupAlias(undefined, target);
                        }}
                        className="min-h-[32px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:border-[#0057FF]"
                      >
                        {b.isFavorite && <Star className="w-3 h-3 text-amber-500 fill-amber-500" />}
                        <span>{b.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <form onSubmit={(e) => void handleLookupAlias(e)} className="space-y-3">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  1. Alias PI-SPI du bénéficiaire (+225..., IBAN UEMOA, @tag ou PSPI-CI-...)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={alias}
                    onChange={(e) => setAlias(e.target.value)}
                    placeholder="+225 07 00 00 00 00 ou CI93..."
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="min-h-[44px] px-4 rounded-xl bg-[#07142E] dark:bg-[#0057FF] text-white text-xs font-semibold whitespace-nowrap"
                  >
                    {loading ? 'Recherche...' : 'Vérifier l’alias'}
                  </button>
                </div>
              </form>

              {resolvedPayload && !confirmationOpen && (
                <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#0057FF] inline-flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4" />
                      Identifié : {resolvedPayload.resolved.holderHint}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {resolvedPayload.resolved.aliasType} · {resolvedPayload.resolved.country}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={selectedParticipant}
                      onChange={(e) => setSelectedParticipant(e.target.value)}
                      className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1730] text-xs"
                    >
                      {institutions.map((inst) => (
                        <option key={inst.code} value={inst.name}>
                          {inst.country} · {inst.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={100}
                      value={amountStr}
                      onChange={(e) => setAmountStr(e.target.value)}
                      placeholder="Montant à envoyer (FCFA)"
                      className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1730] font-mono text-sm tabular-nums"
                    />
                  </div>
                  <input
                    type="text"
                    value={motif}
                    onChange={(e) => setMotif(e.target.value)}
                    placeholder="Motif du paiement (optionnel)"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1730] text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleOpenConfirmation}
                    className="w-full min-h-[46px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <span>Continuer vers la confirmation</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Mandatory Recipient Confirmation Step */}
              {resolvedPayload && confirmationOpen && (
                <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border-2 border-[#0057FF] space-y-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0057FF]">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>Confirmation obligatoire du bénéficiaire PI-SPI</span>
                  </div>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                      <dt className="text-slate-500">Bénéficiaire vérifié</dt>
                      <dd className="font-bold text-[#07142E] dark:text-white">{resolvedPayload.resolved.holderHint}</dd>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                      <dt className="text-slate-500">Alias ({resolvedPayload.resolved.aliasType})</dt>
                      <dd className="font-mono font-semibold">{resolvedPayload.resolved.alias}</dd>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                      <dt className="text-slate-500">Participant destinataire</dt>
                      <dd className="font-semibold">{selectedParticipant} ({resolvedPayload.resolved.participantCode})</dd>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                      <dt className="text-slate-500">Montant envoyé</dt>
                      <dd className="font-mono font-bold tabular-nums">{formatFCFA(Number(amountStr))}</dd>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                      <dt className="text-slate-500">Frais fixes BCEAO PI-SPI</dt>
                      <dd className="font-mono tabular-nums">{formatFCFA(150)}</dd>
                    </div>
                    <div className="flex justify-between pt-1 text-sm">
                      <dt className="font-bold">Total débité</dt>
                      <dd className="font-mono font-extrabold text-[#0057FF] tabular-nums">{formatFCFA(Number(amountStr) + 150)}</dd>
                    </div>
                  </dl>
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setConfirmationOpen(false)}
                      className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      Modifier
                    </button>
                    <button
                      type="button"
                      onClick={() => setPinMode('send')}
                      className="flex-1 min-h-[44px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Lock className="w-4 h-4" />
                      Confirmer & Valider (PIN)
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {subTab === 'request' && (
            <div className="space-y-5">
              <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                Demande de paiement PI-SPI (Request-to-Pay)
              </h2>
              <form onSubmit={handleCreateMoneyRequest} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={reqPayerAlias}
                    onChange={(e) => setReqPayerAlias(e.target.value)}
                    placeholder="Alias du payeur (+225... ou @tag)"
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm"
                  />
                  <input
                    type="number"
                    min={100}
                    required
                    value={reqAmount}
                    onChange={(e) => setReqAmount(e.target.value)}
                    placeholder="Montant demandé (FCFA)"
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm tabular-nums"
                  />
                </div>
                <input
                  type="text"
                  value={reqMotif}
                  onChange={(e) => setReqMotif(e.target.value)}
                  placeholder="Motif de la demande (ex. Facture prestation, Partage addition...)"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold"
                >
                  Envoyer la demande de paiement
                </button>
              </form>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Demandes émises & reçues ({pispiRequests.length})
                </h3>
                {pispiRequests.length === 0 ? (
                  <p className="text-xs text-slate-500">Aucune demande de paiement PI-SPI en cours.</p>
                ) : (
                  <div className="space-y-2 max-h-[280px] overflow-y-auto">
                    {pispiRequests.map((rq) => {
                      const isRequester = rq.requesterUid === account.uid;
                      const actionable = rq.status === 'PENDING' || rq.status === 'AWAITING_PROVIDER';
                      return (
                        <div key={rq.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 text-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="font-bold">
                                {isRequester ? `Vers ${rq.payerAlias}` : `De ${rq.requesterName} (${rq.requesterAlias})`}
                              </p>
                              <p className="text-[11px] text-slate-500">{rq.reference} · {rq.motif}</p>
                            </div>
                            <div className="text-right">
                              <p className="font-mono font-bold tabular-nums">{formatFCFA(rq.amount)}</p>
                              <p className="text-[11px] font-semibold text-[#0057FF]">{rq.status}</p>
                            </div>
                          </div>
                          {actionable && (
                            <div className="flex gap-2">
                              {!isRequester && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPendingPayRequest(rq);
                                      setPinMode('pay_request');
                                    }}
                                    className="min-h-[34px] px-3 rounded-lg bg-emerald-600 text-white font-semibold"
                                  >
                                    Payer (PIN)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void respondToPispiRequest({ requestId: rq.id, action: 'DECLINE' })}
                                    className="min-h-[34px] px-3 rounded-lg border border-red-300 text-red-600 font-semibold inline-flex items-center gap-1"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    Décliner
                                  </button>
                                </>
                              )}
                              {isRequester && (
                                <button
                                  type="button"
                                  onClick={() => void respondToPispiRequest({ requestId: rq.id, action: 'CANCEL' })}
                                  className="min-h-[34px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                                >
                                  Annuler la demande
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {subTab === 'qr' && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                QR Code Interopérable BCEAO PI-SPI
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Faites scanner ce QR Code depuis n’importe quelle application bancaire ou portefeuille mobile compatible PI-SPI UEMOA.
              </p>

              <div className="flex flex-col sm:flex-row items-center gap-6 p-5 rounded-2xl bg-slate-50 dark:bg-slate-900">
                <QrCodeSvg value={personalQrPayload} size={180} label={myPispiId} />
                <div className="flex-1 space-y-3 w-full">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Montant pré-rempli optionnel (FCFA)
                    </label>
                    <input
                      type="number"
                      min={100}
                      value={qrAmount}
                      onChange={(e) => setQrAmount(e.target.value)}
                      placeholder="Libre"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1730] font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(personalQrPayload);
                        setCopiedQr(true);
                        setTimeout(() => setCopiedQr(false), 2000);
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#07142E] dark:bg-[#0057FF] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedQr ? 'Lien PI-SPI copié' : 'Copier l’URI PI-SPI'}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenScanner}
                      className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <ScanLine className="w-3.5 h-3.5 text-[#0057FF]" />
                      Scanner un QR
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {subTab === 'beneficiaries' && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
                Bénéficiaires PI-SPI & UEMOA
              </h2>
              <form onSubmit={handleAddPispiBeneficiary} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={benName}
                  onChange={(e) => setBenName(e.target.value)}
                  placeholder="Nom complet"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
                <input
                  type="text"
                  required
                  value={benAlias}
                  onChange={(e) => setBenAlias(e.target.value)}
                  placeholder="+225..., IBAN ou @tag"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
                />
                <select
                  value={benBank}
                  onChange={(e) => setBenBank(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                >
                  {institutions.map((i) => (
                    <option key={i.code} value={i.name}>{i.name}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="sm:col-span-3 min-h-[42px] rounded-xl bg-[#0057FF] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Enregistrer ce bénéficiaire PI-SPI
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {pispiBeneficiaries.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">Aucun bénéficiaire PI-SPI enregistré.</p>
                ) : (
                  pispiBeneficiaries.map((b) => {
                    const target = b.phone || b.iban || (b.rahimTag ? `@${b.rahimTag}` : b.name);
                    return (
                      <div key={b.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-bold text-[#07142E] dark:text-white">{b.name}</p>
                          <p className="text-slate-500 font-mono">{target} · {b.bankName || b.channel}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void toggleBeneficiaryFavorite(b.id, !b.isFavorite)}
                            aria-label="Basculer favori"
                            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Star className={`w-4 h-4 ${b.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-slate-400'}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAlias(target);
                              setSubTab('send');
                              void handleLookupAlias(undefined, target);
                            }}
                            className="min-h-[34px] px-3 rounded-lg bg-[#07142E] dark:bg-[#0057FF] text-white font-semibold"
                          >
                            Envoyer
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Searchable History + BCEAO Complementary Services */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
                Suivi & historique PI-SPI
              </h2>
              <span className="text-xs font-mono text-slate-500">{pispiHistory.length}</span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Rechercher référence, bénéficiaire..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>

            {pispiHistory.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">Aucun virement interopérable PI-SPI trouvé.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
                {pispiHistory.map((tx) => (
                  <div key={tx.id} className="py-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSuccessReceipt(tx)}
                      className="min-w-0 flex-1 text-left hover:text-[#0057FF]"
                    >
                      <p className="text-xs font-semibold text-[#07142E] dark:text-white truncate">{tx.recipientName}</p>
                      <p className="text-[11px] text-slate-500 truncate">{tx.reference} · {tx.providerStatus}</p>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs font-bold tabular-nums">{formatFCFA(tx.totalAmount)}</span>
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
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0057FF]" />
              <h3 className="font-display text-sm font-bold text-[#07142E] dark:text-white">
                Services complémentaires & Participants UEMOA
              </h3>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Interopérabilité 24/7 BCEAO : virements instantanés ISO 20022 (pacs.008 / pain.013) entre {institutions.length} banques et opérateurs agréés (CI, SN, ML, BF, TG, BJ, NE, GW).
            </p>
            <div className="flex flex-wrap gap-1.5">
              {institutions.slice(0, 8).map((i) => (
                <span key={i.code} className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                  {i.country} · {i.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <PinPadModal
        open={pinMode !== null}
        mode="verify"
        title={pinMode === 'pay_request' ? 'Régler la demande PI-SPI' : 'Confirmer le virement PI-SPI'}
        uid={account.uid}
        security={security}
        onClose={() => {
          setPinMode(null);
          setPendingPayRequest(null);
        }}
        onVerified={handlePinVerified}
      />
    </div>
  );
}
