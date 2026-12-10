import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookCheck,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  RotateCcw,
  Search,
  ShieldCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { adminApiFetch } from '../services/adminApi';
import { downloadAdminBalanceOpReceiptPdf } from '../services/pdfGenerator';
import { formatFCFA } from '../services/uemoa';
import { OrangeMoneyLogo, WaveLogo } from './OperatorLogos';

export interface FinanceCenterData {
  users: Record<string, unknown>[];
  balanceOperations: Record<string, unknown>[];
  depositRequests: Record<string, unknown>[];
  withdrawalRequests: Record<string, unknown>[];
  channels: {
    orangeMoney: {
      apiActivated: boolean;
      modeLabel: string;
      missingCredentials: string[];
    };
    wave: {
      apiActivated: boolean;
      modeLabel: string;
      missingCredentials: string[];
    };
    orangeMoneyReceiver: string;
    wavePaymentUrl: string;
    waveLinkVerified: boolean;
  };
  reconciliation: {
    totalUserRealAvailable: number;
    totalUserRealVault: number;
    totalUserSandbox: number;
    totalValidatedDeposits: number;
    totalPendingDeposits: number;
    totalPaidWithdrawals: number;
    totalReservedWithdrawals: number;
    totalRealCreditsAdmin: number;
    totalRealDebitsAdmin: number;
    totalSandboxAdjustmentsAdmin: number;
    ledgerDebits: number;
    ledgerCredits: number;
    ledgerBalanced: boolean;
  };
}

interface AdminFinanceCenterPanelProps {
  data: FinanceCenterData;
  currentAdminId: string;
  canAdjust: boolean;
  canEditConfig: boolean;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminFinanceCenterPanel({
  data,
  currentAdminId,
  canAdjust,
  canEditConfig,
  onRefresh,
  onNotice,
  onError,
}: AdminFinanceCenterPanelProps) {
  const [subTab, setSubTab] = useState<'balances' | 'deposits' | 'withdrawals' | 'reconciliation'>('balances');
  const [userQuery, setUserQuery] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [direction, setDirection] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [fundCategory, setFundCategory] = useState<'FONDS_REELS_RECUS' | 'CREDIT_COMMERCIAL' | 'AJUSTEMENT_TEST'>('FONDS_REELS_RECUS');
  const [amountInput, setAmountInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [submittingOp, setSubmittingOp] = useState(false);

  // Reversal modal/inline state
  const [reversingOpId, setReversingOpId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  // Deposit review state
  const [depNotes, setDepNotes] = useState<Record<string, string>>({});
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);

  // Withdrawal review state
  const [wdrPayoutRefs, setWdrPayoutRefs] = useState<Record<string, string>>({});
  const [wdrNotes, setWdrNotes] = useState<Record<string, string>>({});

  // Wave link verification state
  const [waveVerifyReason, setWaveVerifyReason] = useState('');

  const filteredUsers = data.users.filter((u) => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return true;
    const hay = `${u.first_name} ${u.last_name} ${u.phone} ${u.email} ${u.rahim_id} ${u.rahim_tag}`.toLowerCase();
    return hay.includes(q);
  });

  const selectedUser = data.users.find((u) => String(u.id) === selectedUserId) || null;
  const targetEnv = fundCategory === 'AJUSTEMENT_TEST' ? 'sandbox' : 'production';
  const currentBalForOp = selectedUser
    ? Number(targetEnv === 'sandbox' ? selectedUser.sandbox_balance || 0 : selectedUser.available_balance || 0)
    : 0;
  const numericAmt = Math.max(0, Math.round(Number(amountInput || 0)));
  const previewAfterBal =
    direction === 'CREDIT' ? currentBalForOp + numericAmt : Math.max(0, currentBalForOp - numericAmt);
  const willRequireDual = targetEnv === 'production' && (numericAmt >= 50000 || direction === 'DEBIT');

  const handleSubmitBalanceOp = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    if (!selectedUserId) {
      onError('Sélectionnez un utilisateur cible dans la liste.');
      return;
    }
    setSubmittingOp(true);
    try {
      const res = await adminApiFetch<{
        reference: string;
        status: string;
        requiresDualApproval: boolean;
      }>('/api/admin/finance-center/balance-operations', {
        method: 'POST',
        body: JSON.stringify({
          userId: selectedUserId,
          direction,
          fundCategory,
          amount: numericAmt,
          reason: reasonInput.trim(),
        }),
      });
      setAmountInput('');
      setReasonInput('');
      onNotice(
        res.requiresDualApproval
          ? `Opération ${res.reference} créée — en attente d’une 2e approbation administrateur.`
          : `Opération ${res.reference} exécutée et inscrite au Grand Livre.`
      );
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erreur opération sur solde.');
    } finally {
      setSubmittingOp(false);
    }
  };

  const handleResolveOp = async (opId: string, approve: boolean) => {
    onError('');
    try {
      await adminApiFetch(`/api/admin/finance-center/balance-operations/${opId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ approve }),
      });
      onNotice(approve ? 'Opération approuvée par double contrôle et exécutée.' : 'Opération rejetée.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erreur double approbation.');
    }
  };

  const handleReverseOp = async (opId: string) => {
    onError('');
    try {
      const res = await adminApiFetch<{ reference: string; requiresDualApproval: boolean }>(
        `/api/admin/finance-center/balance-operations/${opId}/reverse`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: reverseReason.trim() }),
        }
      );
      setReversingOpId(null);
      setReverseReason('');
      onNotice(
        res.requiresDualApproval
          ? `Contre-passation ${res.reference} créée — en attente de 2e validation.`
          : `Contre-passation ${res.reference} exécutée au Grand Livre.`
      );
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erreur contre-passation.');
    }
  };

  const handleReviewDeposit = async (depId: string, action: 'MARK_VERIFYING' | 'APPROVE' | 'REJECT') => {
    onError('');
    try {
      await adminApiFetch(`/api/admin/finance-center/deposits/${depId}/review`, {
        method: 'POST',
        body: JSON.stringify({ action, notes: depNotes[depId] || '' }),
      });
      onNotice(
        action === 'APPROVE'
          ? 'Recharge validée et créditée atomiquement sur le portefeuille client.'
          : action === 'MARK_VERIFYING'
            ? 'Recharge placée en vérification.'
            : 'Demande de recharge refusée.'
      );
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erreur revue recharge.');
    }
  };

  const handleReviewWithdrawal = async (wdrId: string, action: 'MARK_VERIFYING' | 'MARK_PAID' | 'REJECT') => {
    onError('');
    try {
      await adminApiFetch(`/api/admin/finance-center/withdrawals/${wdrId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          payoutReference: wdrPayoutRefs[wdrId] || '',
          notes: wdrNotes[wdrId] || '',
        }),
      });
      onNotice(
        action === 'MARK_PAID'
          ? 'Retrait confirmé PAYÉ avec référence opérateur.'
          : action === 'MARK_VERIFYING'
            ? 'Retrait marqué EN VÉRIFICATION.'
            : 'Retrait refusé — fonds restitués au solde disponible client.'
      );
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erreur traitement retrait.');
    }
  };

  const handleToggleWaveVerified = async (verified: boolean) => {
    onError('');
    try {
      await adminApiFetch('/api/admin/finance-center/wave-link-status', {
        method: 'PATCH',
        body: JSON.stringify({ verified, reason: waveVerifyReason.trim() }),
      });
      setWaveVerifyReason('');
      onNotice(verified ? 'Lien Wave marqué vérifié par la direction.' : 'Lien Wave remis en statut non vérifié.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erreur mise à jour statut Wave.');
    }
  };

  const pendingDepositsCount = data.depositRequests.filter(
    (d) => d.status === 'EN_ATTENTE' || d.status === 'EN_VERIFICATION'
  ).length;
  const pendingWithdrawalsCount = data.withdrawalRequests.filter(
    (w) => w.status === 'EN_ATTENTE' || w.status === 'EN_VERIFICATION'
  ).length;
  const pendingDualCount = data.balanceOperations.filter((o) => o.status === 'PENDING_SECOND_APPROVAL').length;

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'balances', label: `Gestion des Soldes${pendingDualCount > 0 ? ` (${pendingDualCount} à approuver)` : ''}` },
          { id: 'deposits', label: `Recharges OM & Wave (${pendingDepositsCount} en attente)` },
          { id: 'withdrawals', label: `Retraits Clients (${pendingWithdrawalsCount} en attente)` },
          { id: 'reconciliation', label: 'Réconciliation & Grand Livre' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSubTab(item.id as typeof subTab)}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition-colors ${
              subTab === item.id
                ? 'bg-[#07142E] dark:bg-[#0057FF] text-white'
                : 'bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* ===================== SUB-TAB 1: GESTION DES SOLDES ===================== */}
      {subTab === 'balances' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: User Search & Selection */}
            <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="font-display text-sm font-bold flex items-center gap-2">
                <Search className="w-4 h-4 text-[#0057FF]" />
                1. Rechercher un utilisateur (nom, téléphone, ID RAHIM)
              </h2>

              <input
                type="text"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Ex. Kouassi, +225 07..., RM-CI-..."
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />

              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
                {filteredUsers.map((u) => {
                  const uid = String(u.id);
                  const active = selectedUserId === uid;
                  return (
                    <button
                      key={uid}
                      type="button"
                      onClick={() => setSelectedUserId(uid)}
                      className={`w-full py-3 px-3 rounded-xl text-left flex items-center justify-between gap-3 transition-colors ${
                        active ? 'bg-[#0057FF]/10 border border-[#0057FF]/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#07142E] dark:text-white truncate">
                          {String(u.first_name)} {String(u.last_name)} ·{' '}
                          <span className="font-mono text-[#0057FF]">{String(u.rahim_id)}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {String(u.phone || 'Sans tél.')} · @{String(u.rahim_tag)}
                        </p>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <p className="text-xs font-extrabold text-[#07142E] dark:text-white">
                          {formatFCFA(Number(u.available_balance || 0))}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          Test : {formatFCFA(Number(u.sandbox_balance || 0))}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Balance Action Form */}
            <form
              onSubmit={handleSubmitBalanceOp}
              className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
            >
              <h2 className="font-display text-sm font-bold flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#0057FF]" />
                2. Ajouter ou retirer manuellement des fonds
              </h2>

              {selectedUser ? (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                  <p className="font-bold text-[#07142E] dark:text-white">
                    {String(selectedUser.first_name)} {String(selectedUser.last_name)} ({String(selectedUser.rahim_id)})
                  </p>
                  <p className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    Solde disponible réel : <strong>{formatFCFA(Number(selectedUser.available_balance || 0))}</strong>
                    <span className="mx-2">·</span>
                    Bac à Sable : <strong>{formatFCFA(Number(selectedUser.sandbox_balance || 0))}</strong>
                  </p>
                </div>
              ) : (
                <p className="text-xs text-amber-600 font-medium">
                  Sélectionnez d’abord un compte utilisateur à gauche.
                </p>
              )}

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Type d’opération</label>
                  <select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as 'CREDIT' | 'DEBIT')}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
                  >
                    <option value="CREDIT">+ Ajouter des fonds (Crédit)</option>
                    <option value="DEBIT">- Retirer des fonds (Débit)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Catégorie comptable</label>
                  <select
                    value={fundCategory}
                    onChange={(e) => setFundCategory(e.target.value as typeof fundCategory)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-semibold"
                  >
                    <option value="FONDS_REELS_RECUS">Fonds réellement reçus (Réel)</option>
                    <option value="CREDIT_COMMERCIAL">Crédit commercial / Offre (Réel)</option>
                    <option value="AJUSTEMENT_TEST">Ajustement de test (Bac à Sable)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Montant (FCFA)</label>
                <input
                  type="number"
                  required
                  min={100}
                  max={50000000}
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="Ex. 25000"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm font-bold tabular-nums"
                />
              </div>

              {selectedUser && numericAmt > 0 && (
                <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs space-y-1 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Solde avant ({targetEnv === 'sandbox' ? 'Test' : 'Réel'}) :</span>
                    <strong className="font-mono">{formatFCFA(currentBalForOp)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Solde projeté après :</span>
                    <strong className="font-mono text-[#0057FF]">{formatFCFA(previewAfterBal)}</strong>
                  </div>
                  {willRequireDual && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold pt-1">
                      Opération sensible (≥ 50 000 FCFA réel ou débit réel) : nécessitera une 2e approbation par un autre administrateur.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">Motif obligatoire</label>
                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  placeholder="Ex. Encaissement caisse Abidjan vérifié, geste commercial, ou correction test..."
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={!canAdjust || !selectedUserId || submittingOp}
                className="w-full min-h-[44px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] disabled:opacity-50 text-white text-xs font-bold"
              >
                {submittingOp
                  ? 'Enregistrement...'
                  : willRequireDual
                    ? 'Créer la demande (Double approbation requise)'
                    : 'Exécuter et inscrire au Grand Livre'}
              </button>
            </form>
          </div>

          {/* Complete Balance Operations History */}
          <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-sm font-bold">
              Historique complet des opérations sur soldes ({data.balanceOperations.length})
            </h3>
            {data.balanceOperations.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Aucune opération manuelle enregistrée pour le moment.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.balanceOperations.map((op) => {
                  const opId = String(op.id);
                  const isPendingDual = op.status === 'PENDING_SECOND_APPROVAL';
                  const isSameAdmin = String(op.requested_by_admin_id) === currentAdminId;
                  const canReverse = op.status === 'EXECUTED' && String(op.fund_category) !== 'CORRECTION_ECRITURE';

                  return (
                    <div key={opId} className="py-3.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[#0057FF]">{String(op.reference)}</span>
                            <span className="font-bold text-[#07142E] dark:text-white">
                              {String(op.first_name)} {String(op.last_name)} ({String(op.rahim_id)})
                            </span>
                            <span className="font-semibold text-slate-600 dark:text-slate-300">
                              {String(op.fund_category)} · {op.environment === 'sandbox' ? 'Bac à Sable' : 'Réel'}
                            </span>
                            <span
                              className={`font-extrabold ${
                                op.status === 'EXECUTED'
                                  ? 'text-emerald-600'
                                  : op.status === 'REJECTED'
                                    ? 'text-red-600'
                                    : 'text-amber-600'
                              }`}
                            >
                              {String(op.status)}
                            </span>
                          </div>
                          <p className="text-slate-500">
                            Motif : {String(op.reason)}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                            Avant : {formatFCFA(Number(op.balance_before || 0))} → Après :{' '}
                            {formatFCFA(Number(op.balance_after || 0))} · Par @{String(op.requested_by_username || 'admin')}
                            {op.approved_by_username ? ` · Validé par @${String(op.approved_by_username)}` : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span
                            className={`font-mono text-sm font-extrabold tabular-nums ${
                              op.direction === 'CREDIT' ? 'text-emerald-600' : 'text-red-600'
                            }`}
                          >
                            {op.direction === 'CREDIT' ? '+' : '-'}{formatFCFA(Number(op.amount || 0))}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              downloadAdminBalanceOpReceiptPdf({
                                reference: String(op.reference),
                                userName: `${String(op.first_name)} ${String(op.last_name)}`,
                                rahimId: String(op.rahim_id),
                                direction: String(op.direction),
                                fundCategory: String(op.fund_category),
                                environment: String(op.environment),
                                amount: Number(op.amount || 0),
                                balanceBefore: Number(op.balance_before || 0),
                                balanceAfter: Number(op.balance_after || 0),
                                reason: String(op.reason),
                                status: String(op.status),
                                requestedBy: String(op.requested_by_username || op.requested_by_admin_id),
                                approvedBy: String(op.approved_by_username || ''),
                                createdAt: String(op.created_at),
                                resolvedAt: String(op.resolved_at || ''),
                              })
                            }
                            className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold inline-flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </button>

                          {isPendingDual && canAdjust && (
                            <>
                              <button
                                type="button"
                                disabled={isSameAdmin}
                                onClick={() => void handleResolveOp(opId, true)}
                                className="min-h-[32px] px-2.5 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-40"
                              >
                                {isSameAdmin ? '2e Admin requis' : 'Approuver (2e contrôle)'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleResolveOp(opId, false)}
                                className="min-h-[32px] px-2.5 rounded-lg bg-red-600 text-white font-semibold"
                              >
                                Rejeter
                              </button>
                            </>
                          )}

                          {canReverse && canAdjust && (
                            <button
                              type="button"
                              onClick={() => {
                                setReversingOpId(reversingOpId === opId ? null : opId);
                                setReverseReason('');
                              }}
                              className="min-h-[32px] px-2.5 rounded-lg border border-amber-400 text-amber-700 dark:text-amber-300 font-semibold inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Contre-passer
                            </button>
                          )}
                        </div>
                      </div>

                      {reversingOpId === opId && (
                        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={reverseReason}
                            onChange={(e) => setReverseReason(e.target.value)}
                            placeholder="Motif de contre-passation comptable (5+ car.)..."
                            className="flex-1 min-w-[220px] min-h-[36px] px-3 rounded-lg border border-amber-300 bg-white dark:bg-slate-900 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleReverseOp(opId)}
                            className="min-h-[36px] px-3 rounded-lg bg-amber-600 text-white font-bold"
                          >
                            Confirmer écriture inverse
                          </button>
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

      {/* ===================== SUB-TAB 2: RECHARGES ORANGE MONEY & WAVE ===================== */}
      {subTab === 'deposits' && (
        <div className="space-y-5">
          {/* Connectors & Wave Compliance Check */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <OrangeMoneyLogo size={36} />
                <span className="font-mono text-xs font-bold text-[#FF7900]">
                  {data.channels.orangeMoneyReceiver}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {data.channels.orangeMoney.modeLabel}
              </p>
              {!data.channels.orangeMoney.apiActivated && (
                <p className="text-[11px] font-mono text-slate-500">
                  Variables manquantes : {data.channels.orangeMoney.missingCredentials.join(', ')}
                </p>
              )}
            </div>

            <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <WaveLogo size={36} />
                <span
                  className={`text-xs font-extrabold ${
                    data.channels.waveLinkVerified ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {data.channels.waveLinkVerified ? 'Lien vérifié Admin' : 'LIEN À VÉRIFIER (YANGO PAY)'}
                </span>
              </div>
              <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 p-2.5 rounded-xl">
                Attention conformité : le lien <span className="font-mono">{data.channels.wavePaymentUrl}</span> affiche <strong>YANGO PAY</strong> comme destinataire. Vérifiez que ce compte appartient bien à votre entreprise avant de l’approuver comme canal officiel.
              </p>
              {canEditConfig && (
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={waveVerifyReason}
                    onChange={(e) => setWaveVerifyReason(e.target.value)}
                    placeholder="Motif de vérification du lien Wave..."
                    className="flex-1 min-w-[180px] min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleToggleWaveVerified(!data.channels.waveLinkVerified)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#07142E] dark:bg-[#0057FF] text-white text-xs font-bold"
                  >
                    {data.channels.waveLinkVerified ? 'Marquer non vérifié' : 'Certifier le lien'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Deposit Requests Queue */}
          <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-sm font-bold">
                File de vérification des recharges clients ({data.depositRequests.length})
              </h3>
              <span className="text-[11px] text-slate-500">
                Ne jamais créditer sur simple capture d’écran : vérifiez la réception réelle avant validation.
              </span>
            </div>

            {data.depositRequests.length === 0 ? (
              <p className="py-8 text-xs text-slate-500 text-center">Aucune demande de recharge enregistrée.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.depositRequests.map((dep) => {
                  const depId = String(dep.id);
                  const isOpen = dep.status === 'EN_ATTENTE' || dep.status === 'EN_VERIFICATION';
                  const hasProof = Boolean(dep.proof_image_data);
                  return (
                    <div key={depId} className="py-4 space-y-3 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[#0057FF]">{String(dep.reference)}</span>
                            <span className="font-bold">
                              {dep.operator === 'ORANGE_MONEY' ? 'Orange Money' : 'Wave'}
                            </span>
                            <span className="font-semibold text-[#07142E] dark:text-white">
                              {String(dep.first_name)} {String(dep.last_name)} ({String(dep.rahim_id)})
                            </span>
                            <span
                              className={`font-extrabold ${
                                dep.status === 'VALIDE'
                                  ? 'text-emerald-600'
                                  : dep.status === 'REFUSE'
                                    ? 'text-red-600'
                                    : 'text-amber-600'
                              }`}
                            >
                              {String(dep.status)}
                            </span>
                          </div>
                          <p className="text-slate-500">
                            TX Opérateur : <strong className="font-mono text-[#07142E] dark:text-white">{String(dep.provider_tx_ref)}</strong> ·{' '}
                            {new Date(String(dep.created_at)).toLocaleString('fr-FR')}
                          </p>
                          {Boolean(dep.verification_notes) && (
                            <p className="text-slate-500">Notes : {String(dep.verification_notes)}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-base font-extrabold tabular-nums text-[#07142E] dark:text-white">
                            +{formatFCFA(Number(dep.amount || 0))}
                          </span>
                          {hasProof && (
                            <button
                              type="button"
                              onClick={() => setProofPreviewUrl(String(dep.proof_image_data))}
                              className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Preuve
                            </button>
                          )}
                        </div>
                      </div>

                      {isOpen && canAdjust && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={depNotes[depId] || ''}
                            onChange={(e) => setDepNotes((p) => ({ ...p, [depId]: e.target.value }))}
                            placeholder="Note de vérification / motif de refus..."
                            className="flex-1 min-w-[200px] min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                          />
                          {dep.status === 'EN_ATTENTE' && (
                            <button
                              type="button"
                              onClick={() => void handleReviewDeposit(depId, 'MARK_VERIFYING')}
                              className="min-h-[36px] px-3 rounded-lg bg-[#0057FF]/10 text-[#0057FF] font-bold"
                            >
                              En vérification
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleReviewDeposit(depId, 'APPROVE')}
                            className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Valider & Créditer
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewDeposit(depId, 'REJECT')}
                            className="min-h-[36px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Refuser
                          </button>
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

      {/* ===================== SUB-TAB 3: RETRAITS CLIENTS ===================== */}
      {subTab === 'withdrawals' && (
        <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-sm font-bold">
              Gestion des demandes de retrait ({data.withdrawalRequests.length})
            </h3>
            <span className="text-[11px] text-slate-500">
              Les fonds sont déjà réservés ; en cas de refus, ils sont recrédités automatiquement.
            </span>
          </div>

          {data.withdrawalRequests.length === 0 ? (
            <p className="py-8 text-xs text-slate-500 text-center">Aucune demande de retrait enregistrée.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.withdrawalRequests.map((w) => {
                const wdrId = String(w.id);
                const isOpen = w.status === 'EN_ATTENTE' || w.status === 'EN_VERIFICATION';
                return (
                  <div key={wdrId} className="py-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#0057FF]">{String(w.reference)}</span>
                          <span className="font-bold">{String(w.operator).replace('_', ' ')}</span>
                          <span className="font-mono font-bold">{String(w.destination_phone)}</span>
                          <span className="font-semibold text-[#07142E] dark:text-white">
                            {String(w.first_name)} {String(w.last_name)} ({String(w.rahim_id)})
                          </span>
                          <span
                            className={`font-extrabold ${
                              w.status === 'PAYE'
                                ? 'text-emerald-600'
                                : w.status === 'REFUSE'
                                  ? 'text-red-600'
                                  : 'text-amber-600'
                            }`}
                          >
                            {String(w.status)}
                          </span>
                        </div>
                        <p className="text-slate-500">
                          Demandé le {new Date(String(w.created_at)).toLocaleString('fr-FR')}
                          {w.payout_reference ? ` · Réf. virement : ${String(w.payout_reference)}` : ''}
                        </p>
                        {Boolean(w.review_notes) && <p className="text-slate-500">Note : {String(w.review_notes)}</p>}
                      </div>

                      <span className="font-mono text-base font-extrabold tabular-nums text-[#07142E] dark:text-white">
                        {formatFCFA(Number(w.amount || 0))}
                      </span>
                    </div>

                    {isOpen && canAdjust && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={wdrPayoutRefs[wdrId] || ''}
                          onChange={(e) => setWdrPayoutRefs((p) => ({ ...p, [wdrId]: e.target.value }))}
                          placeholder="Réf. virement opérateur (requis pour PAYÉ)"
                          className="min-w-[200px] min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
                        />
                        <input
                          type="text"
                          value={wdrNotes[wdrId] || ''}
                          onChange={(e) => setWdrNotes((p) => ({ ...p, [wdrId]: e.target.value }))}
                          placeholder="Observation / motif de refus..."
                          className="flex-1 min-w-[180px] min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                        />
                        {w.status === 'EN_ATTENTE' && (
                          <button
                            type="button"
                            onClick={() => void handleReviewWithdrawal(wdrId, 'MARK_VERIFYING')}
                            className="min-h-[36px] px-3 rounded-lg bg-[#0057FF]/10 text-[#0057FF] font-bold"
                          >
                            En vérification
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleReviewWithdrawal(wdrId, 'MARK_PAID')}
                          className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirmer Paiement
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReviewWithdrawal(wdrId, 'REJECT')}
                          className="min-h-[36px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Refuser & Rembourser
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================== SUB-TAB 4: RÉCONCILIATION & GRAND LIVRE ===================== */}
      {subTab === 'reconciliation' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 space-y-1">
              <p className="text-xs font-semibold text-slate-500">Soldes réels disponibles (Clients)</p>
              <p className="font-mono text-xl font-extrabold text-[#07142E] dark:text-white tabular-nums">
                {formatFCFA(data.reconciliation.totalUserRealAvailable)}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                + Coffres réels : {formatFCFA(data.reconciliation.totalUserRealVault)}
              </p>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 space-y-1">
              <p className="text-xs font-semibold text-slate-500">Fonds Bac à Sable (Test non retirables)</p>
              <p className="font-mono text-xl font-extrabold text-amber-600 tabular-nums">
                {formatFCFA(data.reconciliation.totalUserSandbox)}
              </p>
              <p className="text-[11px] text-slate-500">Strictement isolés des soldes réels</p>
            </div>
            <div className="p-5 rounded-2xl bg-[#07142E] text-white border border-slate-800 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#60A5FA]">
                <BookCheck className="w-4 h-4" />
                <span>Équilibre Partie Double</span>
              </div>
              <p className="font-display text-lg font-extrabold">
                {data.reconciliation.ledgerBalanced ? 'ÉQUILIBRÉ (Débits = Crédits)' : 'ÉCART DÉTECTÉ'}
              </p>
              <p className="font-mono text-[11px] text-slate-300 tabular-nums">
                D: {formatFCFA(data.reconciliation.ledgerDebits)} / C: {formatFCFA(data.reconciliation.ledgerCredits)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-[#0057FF]" />
                Réconciliation Dépôts & Retraits
              </h3>
              <dl className="space-y-2 tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Recharges validées (Orange Money + Wave)</dt>
                  <dd className="font-mono font-bold text-emerald-600">
                    +{formatFCFA(data.reconciliation.totalValidatedDeposits)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Recharges en attente / vérification</dt>
                  <dd className="font-mono font-bold text-amber-600">
                    {formatFCFA(data.reconciliation.totalPendingDeposits)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Retraits payés</dt>
                  <dd className="font-mono font-bold text-red-600">
                    -{formatFCFA(data.reconciliation.totalPaidWithdrawals)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Retraits en réserve (EN ATTENTE / VÉRIF.)</dt>
                  <dd className="font-mono font-bold">
                    {formatFCFA(data.reconciliation.totalReservedWithdrawals)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0057FF]" />
                Opérations manuelles Centre Financier
              </h3>
              <dl className="space-y-2 tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Crédits réels / commerciaux exécutés</dt>
                  <dd className="font-mono font-bold text-emerald-600">
                    +{formatFCFA(data.reconciliation.totalRealCreditsAdmin)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Débits réels exécutés</dt>
                  <dd className="font-mono font-bold text-red-600">
                    -{formatFCFA(data.reconciliation.totalRealDebitsAdmin)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Ajustements de test (Bac à Sable)</dt>
                  <dd className="font-mono font-bold text-amber-600">
                    {formatFCFA(data.reconciliation.totalSandboxAdjustmentsAdmin)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      )}

      {/* Safe Proof Image Modal */}
      {proofPreviewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B1A]/80 backdrop-blur-sm p-4">
          <div className="max-w-lg w-full bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <p className="font-display text-sm font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                Justificatif transmis par le client
              </p>
              <button
                type="button"
                onClick={() => setProofPreviewUrl(null)}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={proofPreviewUrl}
              alt="Capture de paiement client"
              className="w-full max-h-[65vh] object-contain rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            />
            <p className="text-[11px] text-slate-500">
              Vérifiez toujours l’encaissement réel sur le compte Orange Money ou Wave avant de valider le crédit.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
