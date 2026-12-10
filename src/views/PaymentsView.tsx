import { useState } from 'react';
import {
  Droplets,
  QrCode,
  Radio,
  Smartphone,
  Store,
  Tv,
  Wifi,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import { recordFinancialTransaction } from '../services/coreData';
import { formatFCFA } from '../services/uemoa';
import type {
  EnvironmentMode,
  TransactionDoc,
  UserAccount,
  UserPrivateSecurity,
  WalletDoc,
} from '../types/rahim';
import { PinPadModal } from '../components/PinPadModal';

interface PaymentsViewProps {
  account: UserAccount;
  security: UserPrivateSecurity | null;
  wallet: WalletDoc;
  environment: EnvironmentMode;
  defaultTab?: 'merchant' | 'bills' | 'airtime' | 'internet';
  transactions: TransactionDoc[];
  onOpenScanner: () => void;
  onSuccessReceipt: (tx: TransactionDoc) => void;
}

export function PaymentsView({
  account,
  security,
  wallet,
  environment,
  defaultTab = 'merchant',
  transactions,
  onOpenScanner,
  onSuccessReceipt,
}: PaymentsViewProps) {
  const [tab, setTab] = useState<'merchant' | 'bills' | 'airtime' | 'internet'>(defaultTab);
  const [provider, setProvider] = useState('CIE Électricité');
  const [referenceInput, setReferenceInput] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [error, setError] = useState('');
  const [pinOpen, setPinOpen] = useState(false);

  const paymentHistory = transactions.filter((t) =>
    ['payment', 'bill', 'airtime', 'internet'].includes(t.type)
  );

  const presets = {
    merchant: [
      { id: 'MRC-SOCOCE-01', name: 'Supermarché Plateau' },
      { id: 'MRC-PHARM-22', name: 'Pharmacie Cocody' },
      { id: 'MRC-TOTAL-09', name: 'Station Total Marcory' },
    ],
    bills: [
      { id: 'CIE', name: 'CIE Électricité', icon: <Zap className="w-4 h-4" /> },
      { id: 'SODECI', name: 'SODECI Eau', icon: <Droplets className="w-4 h-4" /> },
      { id: 'CANAL+', name: 'Canal+ Côte d’Ivoire', icon: <Tv className="w-4 h-4" /> },
    ],
    airtime: [
      { id: 'Orange CI', name: 'Orange CI' },
      { id: 'MTN CI', name: 'MTN CI' },
      { id: 'Moov Africa CI', name: 'Moov Africa CI' },
    ],
    internet: [
      { id: 'Orange Fibre / 4G', name: 'Orange Fibre / 4G' },
      { id: 'MTN Home / 4G', name: 'MTN Home / 4G' },
      { id: 'Moov Fibre / 4G', name: 'Moov Fibre / 4G' },
    ],
  };

  const handleValidateBeforePin = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount < 100) {
      setError('Montant minimum : 100 FCFA.');
      return;
    }
    if (!referenceInput.trim()) {
      setError('Veuillez renseigner le numéro de compteur, téléphone ou code marchand.');
      return;
    }
    if (environment === 'sandbox' && wallet.sandboxBalance < amount) {
      setError(`Solde Bac à sable insuffisant (${formatFCFA(wallet.sandboxBalance)} disponibles).`);
      return;
    }
    setPinOpen(true);
  };

  const handlePinVerified = async (pinAssertionToken: string) => {
    setPinOpen(false);
    setError('');
    const amount = Number(amountStr);
    const channel = tab === 'bills' ? 'bill' : tab === 'airtime' ? 'airtime' : tab === 'internet' ? 'internet' : 'merchant';
    const txType = tab === 'bills' ? 'bill' : tab === 'airtime' ? 'airtime' : tab === 'internet' ? 'internet' : 'payment';
    const idempotencyKey = `pay_${account.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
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
          amount,
          channel,
          environment,
        }),
      });

      const txId = await recordFinancialTransaction({
        uid: account.uid,
        type: txType,
        channel,
        environment,
        direction: 'debit',
        amount,
        fee: exec.fee,
        totalAmount: exec.totalAmount,
        status: exec.status,
        providerStatus: exec.providerStatus,
        providerName: `${provider} · ${exec.providerName}`,
        recipientName: provider,
        recipientIdentifier: referenceInput.trim(),
        reference: exec.reference,
        idempotencyKey,
        description: `Paiement ${provider} (${referenceInput.trim()})`,
        category: tab === 'bills' ? 'Factures' : tab === 'merchant' ? 'Commerces' : 'Télécoms',
        flaggedSuspicious: exec.flaggedSuspicious,
      });

      onSuccessReceipt({
        id: txId,
        uid: account.uid,
        type: txType,
        channel,
        environment,
        direction: 'debit',
        amount,
        fee: exec.fee,
        totalAmount: exec.totalAmount,
        currency: 'XOF',
        status: exec.status,
        providerStatus: exec.providerStatus,
        providerName: provider,
        recipientName: provider,
        recipientIdentifier: referenceInput.trim(),
        reference: exec.reference,
        idempotencyKey,
        description: `Paiement ${provider}`,
        category: 'Paiements',
        flaggedSuspicious: exec.flaggedSuspicious,
      });

      setAmountStr('');
      setReferenceInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur paiement.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-[#07142E] dark:text-white">
              Paiements & Services CI
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Commerçants, factures CIE/SODECI, crédit & forfaits Internet
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenScanner}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#0057FF] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <QrCode className="w-4 h-4" />
            Payer par QR
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
          {[
            { id: 'merchant', label: 'Commerçants', icon: <Store className="w-3.5 h-3.5" /> },
            { id: 'bills', label: 'Factures', icon: <Zap className="w-3.5 h-3.5" /> },
            { id: 'airtime', label: 'Crédit', icon: <Smartphone className="w-3.5 h-3.5" /> },
            { id: 'internet', label: 'Internet', icon: <Wifi className="w-3.5 h-3.5" /> },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                const next = item.id as typeof tab;
                setTab(next);
                setProvider(presets[next][0].name);
              }}
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {presets[tab].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setProvider(p.name);
                if (tab === 'merchant') setReferenceInput(p.id);
              }}
              className={`p-3 rounded-xl border text-left text-xs font-semibold transition-colors ${
                provider === p.name
                  ? 'border-[#0057FF] bg-[#0057FF]/5 text-[#0057FF] dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-700 text-[#07142E] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleValidateBeforePin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {tab === 'merchant'
                ? 'Code Commerçant'
                : tab === 'bills'
                  ? 'Numéro de compteur / Contrat abonné'
                  : 'Numéro de téléphone bénéficiaire (+225)'}
            </label>
            <input
              type="text"
              required
              value={referenceInput}
              onChange={(e) => setReferenceInput(e.target.value)}
              placeholder={
                tab === 'merchant'
                  ? 'MRC-SOCOCE-01'
                  : tab === 'bills'
                    ? 'Ex. 024589631'
                    : '+225 07 00 00 00 00'
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono text-[#07142E] dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Montant (FCFA)
            </label>
            <input
              type="number"
              min={100}
              required
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="5000"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono text-[#07142E] dark:text-white tabular-nums"
            />
            {tab === 'internet' && (
              <div className="flex flex-wrap gap-2 mt-2">
                {[
                  { label: 'Pass 1,5 Go · 1 000 F', val: '1000' },
                  { label: 'Pass 5 Go · 2 500 F', val: '2500' },
                  { label: 'Fibre Mensuelle · 15 000 F', val: '15000' },
                ].map((pack) => (
                  <button
                    key={pack.val}
                    type="button"
                    onClick={() => setAmountStr(pack.val)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-[#07142E] dark:text-slate-200"
                  >
                    {pack.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold"
          >
            Payer avec code PIN
          </button>
        </form>
      </div>

      {/* Provider Architecture & Payment History */}
      <div className="lg:col-span-5 space-y-5">
        <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#07142E] dark:text-white">
            <Radio className="w-4 h-4 text-[#0057FF]" />
            <span>Passerelles partenaires agréées</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            L’architecture d’adaptateurs isole chaque facturier (CIE, SODECI, Canal+) et opérateur télécom pour un branchement progressif aux API agréées UEMOA.
          </p>
        </div>

        <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
            Historique des paiements
          </h2>
          {paymentHistory.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              Aucun paiement enregistré pour l’instant.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {paymentHistory.slice(0, 8).map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSuccessReceipt(tx)}
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded-lg"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#07142E] dark:text-white truncate">
                      {tx.recipientName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{tx.recipientIdentifier}</p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#07142E] dark:text-white tabular-nums">
                    {formatFCFA(tx.totalAmount)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <PinPadModal
        open={pinOpen}
        mode="verify"
        title="Confirmer le paiement"
        subtitle={`${provider} · ${amountStr ? formatFCFA(Number(amountStr)) : ''}`}
        uid={account.uid}
        security={security}
        onClose={() => setPinOpen(false)}
        onVerified={handlePinVerified}
      />
    </div>
  );
}
