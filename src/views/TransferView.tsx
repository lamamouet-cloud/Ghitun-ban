import { useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Phone,
  Plus,
  QrCode,
  Search,
  Star,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import {
  addBeneficiary,
  lookupRahimDirectory,
  recordFinancialTransaction,
  removeBeneficiary,
  toggleBeneficiaryFavorite,
} from '../services/coreData';
import { formatFCFA, validateIvorianPhone, validateUemoaIban } from '../services/uemoa';
import type {
  BeneficiaryDoc,
  EnvironmentMode,
  TransactionDoc,
  UserAccount,
  UserPrivateSecurity,
  WalletDoc,
} from '../types/rahim';
import { PinPadModal } from '../components/PinPadModal';

interface TransferViewProps {
  account: UserAccount;
  security: UserPrivateSecurity | null;
  wallet: WalletDoc;
  environment: EnvironmentMode;
  beneficiaries: BeneficiaryDoc[];
  initialRecipient?: { name: string; identifier: string; amount?: number } | null;
  onOpenScanner: () => void;
  onSuccessReceipt: (tx: TransactionDoc) => void;
}

export function TransferView({
  account,
  security,
  wallet,
  environment,
  beneficiaries,
  initialRecipient,
  onOpenScanner,
  onSuccessReceipt,
}: TransferViewProps) {
  const [channel, setChannel] = useState<'rahim' | 'mobile_money' | 'bank'>('rahim');
  const [recipientName, setRecipientName] = useState(initialRecipient?.name || '');
  const [recipientId, setRecipientId] = useState(initialRecipient?.identifier || '');
  const [amountStr, setAmountStr] = useState(initialRecipient?.amount ? String(initialRecipient.amount) : '');
  const [note, setNote] = useState('');
  const [quote, setQuote] = useState<{ amount: number; fee: number; totalAmount: number; amlReviewRequired: boolean } | null>(null);
  const [directoryHits, setDirectoryHits] = useState<{ ownerUid: string; displayName: string; rahimTag: string }[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);

  // Beneficiaries state
  const [showAddBen, setShowAddBen] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [benName, setBenName] = useState('');
  const [benContact, setBenContact] = useState('');

  const displayedBeneficiaries = onlyFavorites ? beneficiaries.filter((b) => b.isFavorite) : beneficiaries;

  const handleDirectorySearch = async (val: string) => {
    setRecipientId(val);
    setQuote(null);
    if (channel === 'rahim' && val.trim().length >= 2) {
      const hits = await lookupRahimDirectory(val).catch(() => []);
      setDirectoryHits(hits);
    } else {
      setDirectoryHits([]);
    }
  };

  const handleComputeQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount < 100) {
      setError('Montant minimum : 100 FCFA.');
      return;
    }
    if (!recipientId.trim()) {
      setError('Veuillez saisir le destinataire.');
      return;
    }

    if (channel === 'mobile_money') {
      const p = validateIvorianPhone(recipientId);
      if (!p.valid) {
        setError('Numéro mobile ivoirien invalide (+225 01/05/07 XX XX XX XX).');
        return;
      }
      setRecipientId(p.normalized);
      if (!recipientName.trim()) setRecipientName(`Mobile Money (${p.operatorHint})`);
    } else if (channel === 'bank') {
      const ib = validateUemoaIban(recipientId);
      if (!ib.valid) {
        setError(ib.error || 'IBAN UEMOA invalide.');
        return;
      }
      setRecipientId(ib.formatted);
    }

    setLoading(true);
    try {
      const q = await apiFetch<{ amount: number; fee: number; totalAmount: number; amlReviewRequired: boolean }>(
        '/api/fees/quote',
        {
          method: 'POST',
          body: JSON.stringify({ amount, channel }),
        }
      );
      if (environment === 'sandbox' && wallet.sandboxBalance < q.totalAmount) {
        setError(`Solde Bac à sable insuffisant (${formatFCFA(wallet.sandboxBalance)} disponibles).`);
        return;
      }
      setQuote(q);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur calcul des frais.');
    } finally {
      setLoading(false);
    }
  };

  const handlePinVerified = async (pinAssertionToken: string) => {
    if (!quote) return;
    setPinOpen(false);
    setLoading(true);
    setError('');
    const idempotencyKey = `trf_${account.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      const exec = await apiFetch<{
        settled: boolean;
        status: TransactionDoc['status'];
        providerStatus: string;
        providerName: string;
        reference: string;
        fee: number;
        totalAmount: number;
        flaggedSuspicious: boolean;
        flagReason?: string;
      }>('/api/providers/execute', {
        method: 'POST',
        body: JSON.stringify({
          pinAssertionToken,
          idempotencyKey,
          amount: quote.amount,
          channel,
          environment,
        }),
      });

      const txId = await recordFinancialTransaction({
        uid: account.uid,
        type: 'transfer',
        channel,
        environment,
        direction: 'debit',
        amount: quote.amount,
        fee: exec.fee,
        totalAmount: exec.totalAmount,
        status: exec.status,
        providerStatus: exec.providerStatus,
        providerName: exec.providerName,
        recipientName: recipientName.trim() || recipientId.trim(),
        recipientIdentifier: recipientId.trim(),
        reference: exec.reference,
        idempotencyKey,
        description: note.trim() || `Transfert ${channel}`,
        category: 'Transferts',
        flaggedSuspicious: exec.flaggedSuspicious,
        flagReason: exec.flagReason,
      });

      onSuccessReceipt({
        id: txId,
        uid: account.uid,
        type: 'transfer',
        channel,
        environment,
        direction: 'debit',
        amount: quote.amount,
        fee: exec.fee,
        totalAmount: exec.totalAmount,
        currency: 'XOF',
        status: exec.status,
        providerStatus: exec.providerStatus,
        providerName: exec.providerName,
        recipientName: recipientName.trim() || recipientId.trim(),
        recipientIdentifier: recipientId.trim(),
        reference: exec.reference,
        idempotencyKey,
        description: note.trim() || `Transfert ${channel}`,
        category: 'Transferts',
        flaggedSuspicious: exec.flaggedSuspicious,
        createdAt: new Date().toISOString(),
      });

      setQuote(null);
      setAmountStr('');
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la transaction.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveBeneficiary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!benName.trim() || !benContact.trim()) return;
    await addBeneficiary({
      uid: account.uid,
      name: benName.trim(),
      phone: channel !== 'bank' ? benContact.trim() : '',
      iban: channel === 'bank' ? benContact.trim() : '',
      rahimTag: channel === 'rahim' ? benContact.trim() : '',
      channel,
    });
    setBenName('');
    setBenContact('');
    setShowAddBen(false);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-[#07142E] dark:text-white">
              Transfert d’argent
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Confirmation du bénéficiaire & clé d’idempotence unique
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenScanner}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#07142E] dark:text-white inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <QrCode className="w-4 h-4 text-[#0057FF]" />
            Scanner QR
          </button>
        </div>

        {/* Channel tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
          {[
            { id: 'rahim', label: 'RAHIM MONEY', icon: <Users className="w-4 h-4" /> },
            { id: 'mobile_money', label: 'Mobile +225', icon: <Phone className="w-4 h-4" /> },
            { id: 'bank', label: 'Banque IBAN', icon: <Building2 className="w-4 h-4" /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setChannel(tab.id as 'rahim' | 'mobile_money' | 'bank');
                setQuote(null);
                setError('');
              }}
              className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                channel === tab.id
                  ? 'bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleComputeQuote} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {channel === 'rahim'
                ? 'Identifiant @tag RAHIM MONEY'
                : channel === 'mobile_money'
                  ? 'Numéro Mobile Money (+225)'
                  : 'IBAN UEMOA (28 caractères)'}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                required
                value={recipientId}
                onChange={(e) => void handleDirectorySearch(e.target.value)}
                placeholder={
                  channel === 'rahim'
                    ? 'Ex. kouadio.a1b2'
                    : channel === 'mobile_money'
                      ? '+225 07 00 00 00 00'
                      : 'CI93 CI008 0111 0000 0000 0000 00'
                }
                className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
              />
            </div>

            {directoryHits.length > 0 && (
              <div className="mt-2 border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                {directoryHits.map((hit) => (
                  <button
                    key={hit.rahimTag}
                    type="button"
                    onClick={() => {
                      setRecipientId(`@${hit.rahimTag}`);
                      setRecipientName(hit.displayName);
                      setDirectoryHits([]);
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between"
                  >
                    <span className="font-semibold text-[#07142E] dark:text-white">{hit.displayName}</span>
                    <span className="font-mono text-[#0057FF]">@{hit.rahimTag}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Nom du bénéficiaire
              </label>
              <input
                type="text"
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Ex. Aminata Koné"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Montant (FCFA)
              </label>
              <input
                type="number"
                min={100}
                max={10000000}
                required
                value={amountStr}
                onChange={(e) => {
                  setAmountStr(e.target.value);
                  setQuote(null);
                }}
                placeholder="15000"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm text-[#07142E] dark:text-white tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Motif (optionnel)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex. Loyer, commande boutique, soutien familial"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
            />
          </div>

          {!quote ? (
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl bg-[#07142E] dark:bg-[#0057FF] hover:opacity-95 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <span>{loading ? 'Calcul des frais...' : 'Vérifier le bénéficiaire et les frais'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0057FF]">
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirmation du bénéficiaire avant validation PIN</span>
              </div>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Bénéficiaire</dt>
                  <dd className="font-bold text-[#07142E] dark:text-white">{recipientName || recipientId}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Identifiant / Compte</dt>
                  <dd className="font-mono text-[#07142E] dark:text-white">{recipientId}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Montant envoyé</dt>
                  <dd className="font-mono font-semibold tabular-nums">{formatFCFA(quote.amount)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Frais transparents</dt>
                  <dd className="font-mono font-semibold tabular-nums">{formatFCFA(quote.fee)}</dd>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-700 text-sm">
                  <dt className="font-bold text-[#07142E] dark:text-white">Total débité</dt>
                  <dd className="font-mono font-extrabold text-[#0057FF] tabular-nums">
                    {formatFCFA(quote.totalAmount)}
                  </dd>
                </div>
              </dl>
              {quote.amlReviewRequired && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  Vigilance LBC/FT BCEAO : montant ≥ 2 000 000 FCFA signalé pour audit de conformité.
                </p>
              )}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setQuote(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Modifier
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setPinOpen(true)}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold"
                >
                  Confirmer avec code PIN
                </button>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Beneficiaries Panel */}
      <div className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
            Bénéficiaires
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`min-h-[36px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 ${
                onlyFavorites
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-500'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-current' : ''}`} />
              Favoris
            </button>
            <button
              type="button"
              onClick={() => setShowAddBen((v) => !v)}
              className="min-h-[36px] px-3 rounded-xl bg-[#0057FF]/10 text-[#0057FF] dark:text-[#60A5FA] text-xs font-semibold inline-flex items-center gap-1"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Ajouter
            </button>
          </div>
        </div>

        {showAddBen && (
          <form onSubmit={handleSaveBeneficiary} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <input
              type="text"
              required
              value={benName}
              onChange={(e) => setBenName(e.target.value)}
              placeholder="Nom complet"
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1730] text-xs"
            />
            <input
              type="text"
              required
              value={benContact}
              onChange={(e) => setBenContact(e.target.value)}
              placeholder="Téléphone, @tag ou IBAN"
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1730] text-xs"
            />
            <button
              type="submit"
              className="w-full min-h-[38px] rounded-lg bg-[#0057FF] text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Enregistrer le contact
            </button>
          </form>
        )}

        {displayedBeneficiaries.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            {onlyFavorites
              ? 'Aucun bénéficiaire favori pour le moment.'
              : 'Aucun bénéficiaire enregistré. Ajoutez vos proches pour transférer en un clic.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {displayedBeneficiaries.map((b) => (
              <div key={b.id} className="py-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setChannel(b.channel === 'pispi' ? 'rahim' : b.channel);
                    setRecipientName(b.name);
                    setRecipientId(b.iban || b.phone || b.rahimTag || '');
                    setQuote(null);
                  }}
                  className="text-left min-w-0 flex-1"
                >
                  <p className="text-sm font-semibold text-[#07142E] dark:text-white truncate">{b.name}</p>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {b.iban || b.phone || b.rahimTag} · {b.channel}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void toggleBeneficiaryFavorite(b.id, !b.isFavorite)}
                  aria-label="Basculer favori"
                  className={`min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center ${
                    b.isFavorite ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'
                  }`}
                >
                  <Star className={`w-4 h-4 ${b.isFavorite ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => void removeBeneficiary(b.id)}
                  aria-label="Supprimer bénéficiaire"
                  className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-red-500 flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <PinPadModal
        open={pinOpen}
        mode="verify"
        title="Autoriser le transfert"
        subtitle={quote ? `Total : ${formatFCFA(quote.totalAmount)}` : undefined}
        uid={account.uid}
        security={security}
        onClose={() => setPinOpen(false)}
        onVerified={handlePinVerified}
      />
    </div>
  );
}
