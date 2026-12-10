import { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Gift,
  Plus,
  Share2,
  ShieldCheck,
  Sliders,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import {
  applyForInsurance,
  linkPaymentMethod,
  recordFinancialTransaction,
  savePersonalBudget,
  submitReferralOrPromo,
  unlinkPaymentMethod,
  updateCustomWalletLimits,
} from '../services/coreData';
import {
  downloadIbanRibPdf,
  downloadMonthlyStatementPdf,
  downloadTransactionReceiptPdf,
} from '../services/pdfGenerator';
import { formatFCFA, UEMOA_INSTITUTIONS } from '../services/uemoa';
import type {
  BudgetDoc,
  EnvironmentMode,
  InsuranceOptionDoc,
  InsuranceRequestDoc,
  PaymentMethodDoc,
  ReferralDoc,
  TransactionDoc,
  UserAccount,
  UserIbanDoc,
  UserPrivateProfile,
  UserPrivateSecurity,
  WalletDoc,
} from '../types/rahim';
import { PinPadModal } from '../components/PinPadModal';

/* ===================== CADEAUX & PARRAINAGE ===================== */
export function GiftsView({
  account,
  security,
  wallet,
  environment,
  referrals,
  onSuccessReceipt,
}: {
  account: UserAccount;
  security: UserPrivateSecurity | null;
  wallet: WalletDoc;
  environment: EnvironmentMode;
  referrals: ReferralDoc[];
  onSuccessReceipt: (tx: TransactionDoc) => void;
}) {
  const [recipient, setRecipient] = useState('');
  const [giftAmount, setGiftAmount] = useState('');
  const [giftMsg, setGiftMsg] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [pinOpen, setPinOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleSendGift = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const amt = Number(giftAmount);
    if (!recipient.trim() || !Number.isFinite(amt) || amt < 500) {
      setError('Destinataire requis et montant minimum de 500 FCFA.');
      return;
    }
    if (environment === 'sandbox' && wallet.sandboxBalance < amt) {
      setError('Solde Bac à sable insuffisant.');
      return;
    }
    setPinOpen(true);
  };

  const handlePinVerified = async (pinAssertionToken: string) => {
    setPinOpen(false);
    const amt = Number(giftAmount);
    const idempotencyKey = `gft_${account.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      const exec = await apiFetch<{
        status: TransactionDoc['status'];
        providerStatus: string;
        providerName: string;
        reference: string;
      }>('/api/providers/execute', {
        method: 'POST',
        body: JSON.stringify({ pinAssertionToken, idempotencyKey, amount: amt, channel: 'gift', environment }),
      });

      const txId = await recordFinancialTransaction({
        uid: account.uid,
        type: 'gift',
        channel: 'cadeau_rahim',
        environment,
        direction: 'debit',
        amount: amt,
        fee: 0,
        totalAmount: amt,
        status: exec.status,
        providerStatus: exec.providerStatus,
        providerName: exec.providerName,
        recipientName: recipient.trim(),
        recipientIdentifier: recipient.trim(),
        reference: exec.reference,
        idempotencyKey,
        description: giftMsg.trim() || 'Cadeau financier RAHIM MONEY',
        category: 'Cadeaux',
        flaggedSuspicious: false,
      });

      onSuccessReceipt({
        id: txId,
        uid: account.uid,
        type: 'gift',
        channel: 'cadeau_rahim',
        environment,
        direction: 'debit',
        amount: amt,
        fee: 0,
        totalAmount: amt,
        currency: 'XOF',
        status: exec.status,
        providerStatus: exec.providerStatus,
        providerName: exec.providerName,
        recipientName: recipient.trim(),
        recipientIdentifier: recipient.trim(),
        reference: exec.reference,
        idempotencyKey,
        description: giftMsg.trim() || 'Enveloppe Cadeau',
        category: 'Cadeaux',
        flaggedSuspicious: false,
        createdAt: new Date().toISOString(),
      });
      setGiftAmount('');
      setGiftMsg('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur envoi cadeau.');
    }
  };

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback('');
    setError('');
    try {
      await submitReferralOrPromo(account.uid, promoCode, true);
      setFeedback('Code enregistré. Le bonus est débloqué après validation anti-fraude et KYC.');
      setPromoCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code promo refusé.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-[#07142E] dark:text-white">
              Cadeaux financiers
            </h1>
            <p className="text-xs text-slate-500">Envoyez une enveloppe sans frais à vos proches</p>
          </div>
        </div>

        {error && <p className="text-xs text-red-600">{error}</p>}

        <form onSubmit={handleSendGift} className="space-y-3.5">
          <input
            type="text"
            required
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder="Destinataire (@tag ou +225...)"
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
          />
          <input
            type="number"
            min={500}
            required
            value={giftAmount}
            onChange={(e) => setGiftAmount(e.target.value)}
            placeholder="Montant du cadeau (FCFA)"
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm tabular-nums"
          />
          <input
            type="text"
            value={giftMsg}
            onChange={(e) => setGiftMsg(e.target.value)}
            placeholder="Message personnalisé (Joyeux anniversaire, Félicitations...)"
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
          />
          <button
            type="submit"
            className="w-full min-h-[46px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold"
          >
            Envoyer le cadeau (PIN)
          </button>
        </form>
      </div>

      <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-5">
        <div className="space-y-2">
          <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
            Parrainage & codes promotionnels
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Récompenses conditionnelles : vérifiées par règles anti-fraude (1 appareil par compte, KYC vérifié et première opération éligible).
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500">Votre code de parrainage</p>
            <p className="font-mono text-lg font-extrabold text-[#0057FF]">{account.referralCode}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(account.referralCode);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" />
            {copied ? 'Copié' : 'Copier'}
          </button>
        </div>

        {feedback && <p className="text-xs text-emerald-600 font-medium">{feedback}</p>}

        <form onSubmit={handleApplyPromo} className="flex gap-2">
          <input
            type="text"
            value={promoCode}
            onChange={(e) => setPromoCode(e.target.value)}
            placeholder="Code promo (ex. ABIDJAN2026)"
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm uppercase"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 rounded-xl bg-[#07142E] dark:bg-[#0057FF] text-white text-xs font-semibold"
          >
            Appliquer
          </button>
        </form>

        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">Historique des bonus</h3>
          {referrals.length === 0 ? (
            <p className="text-xs text-slate-500">Aucun bonus ou parrainage enregistré.</p>
          ) : (
            referrals.map((r) => (
              <div key={r.id} className="flex justify-between text-xs py-1.5">
                <span className="font-mono">{r.promoCode || r.referralCode}</span>
                <span>{r.status === 'qualified' ? `${formatFCFA(r.bonusAmount)} validé` : 'En vérification anti-fraude'}</span>
              </div>
            ))
          )}
        </div>
      </div>

      <PinPadModal
        open={pinOpen}
        mode="verify"
        title="Confirmer le cadeau"
        uid={account.uid}
        security={security}
        onClose={() => setPinOpen(false)}
        onVerified={handlePinVerified}
      />
    </div>
  );
}

/* ===================== ASSURANCE CIMA UEMOA ===================== */
export function InsuranceView({
  account,
  insuranceOptions,
  insuranceRequests,
  defaultPhone,
  transactions,
  onSuccessReceipt,
}: {
  account: UserAccount;
  insuranceOptions: InsuranceOptionDoc[];
  insuranceRequests: InsuranceRequestDoc[];
  defaultPhone: string;
  transactions: TransactionDoc[];
  onSuccessReceipt: (tx: TransactionDoc) => void;
}) {
  const [selectedOption, setSelectedOption] = useState<InsuranceOptionDoc | null>(
    insuranceOptions[0] || null
  );
  const [beneficiaryDetails, setBeneficiaryDetails] = useState(account.displayName || '');
  const [assetDetails, setAssetDetails] = useState('');
  const [phone, setPhone] = useState(defaultPhone || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Group options by family preserving backend order
  const familiesMap = insuranceOptions.reduce<Record<string, InsuranceOptionDoc[]>>(
    (acc, opt) => {
      const fam = opt.family || 'Autres assurances';
      if (!acc[fam]) acc[fam] = [];
      acc[fam].push(opt);
      return acc;
    },
    {}
  );
  const families = Object.entries(familiesMap);
  const myPolicies = transactions.filter((t) => t.type === 'insurance');

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOption) return;
    setError('');
    setSuccess('');
    if (!beneficiaryDetails.trim() || !phone.trim()) {
      setError('Veuillez indiquer le bénéficiaire et un numéro de téléphone joignable.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await applyForInsurance({
        optionId: selectedOption.id,
        beneficiaryDetails: beneficiaryDetails.trim(),
        assetDetails: assetDetails.trim(),
        phone: phone.trim(),
      });
      setSuccess(
        `Demande d’assurance ${res.reference} (${selectedOption.title}) envoyée. Elle sera évaluée et validée manuellement par l’administrateur.`
      );
      setAssetDetails('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la demande d’assurance.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-2">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-6 h-6 text-teal-600" />
          <h1 className="font-display text-xl font-bold text-[#07142E] dark:text-white">
            Assurances &amp; Prévoyance RAHIM MONEY
          </h1>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Accident de route (Personne, Véhicule, Famille), Maison (Maison basse, Maison en location, Villa, Manoir), Risque naturel, Scolaire, Tout risque et formules ajoutées par l’administration. Chaque souscription est évaluée manuellement par l’administrateur.
        </p>
      </div>

      {/* Catalogue groupé par famille */}
      <div className="space-y-5">
        {families.map(([familyName, opts]) => (
          <section
            key={familyName}
            className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-extrabold text-[#07142E] dark:text-white">
                {familyName}
              </h2>
              <span className="text-[11px] font-semibold text-slate-500">
                {opts.length} formule{opts.length > 1 ? 's' : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {opts.map((opt) => {
                const isSelected = selectedOption?.id === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSelectedOption(opt);
                      setError('');
                      setSuccess('');
                    }}
                    className={`p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'border-[#0057FF] bg-[#0057FF]/5 dark:bg-[#0057FF]/15'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-[#0057FF]/50'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-[#0057FF]">
                          {opt.subOption}
                        </span>
                        {isSelected && <CheckCircle2 className="w-4 h-4 text-[#0057FF] shrink-0" />}
                      </div>
                      <p className="font-display text-sm font-bold text-[#07142E] dark:text-white">
                        {opt.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {opt.description}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-0.5">
                      <p className="font-mono text-sm font-extrabold text-[#0057FF] tabular-nums">
                        {formatFCFA(opt.monthlyPremium)}{' '}
                        <span className="text-[11px] font-normal text-slate-500">/ mois</span>
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Plafond : {formatFCFA(opt.coverageAmount)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Formulaire de demande + Suivi Admin */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleApply}
          className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4"
        >
          <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
            Souscrire : {selectedOption ? selectedOption.title : 'Sélectionnez une formule ci-dessus'}
          </h2>
          {selectedOption && (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 text-xs space-y-1">
              <p>
                <strong>Catégorie :</strong> {selectedOption.family} · {selectedOption.subOption}
              </p>
              <p>
                <strong>Cotisation :</strong>{' '}
                <span className="font-mono font-bold text-[#0057FF]">
                  {formatFCFA(selectedOption.monthlyPremium)} / mois
                </span>{' '}
                · Couverture jusqu’à {formatFCFA(selectedOption.coverageAmount)}
              </p>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
              {success}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Nom complet du souscripteur / bénéficiaire *
            </label>
            <input
              type="text"
              required
              value={beneficiaryDetails}
              onChange={(e) => setBeneficiaryDetails(e.target.value)}
              placeholder="Nom et prénoms (ou membres de la famille)"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Détails du bien / véhicule / logement / élève
            </label>
            <textarea
              rows={3}
              value={assetDetails}
              onChange={(e) => setAssetDetails(e.target.value)}
              placeholder="Ex. Immatriculation véhicule, adresse villa/maison, nom établissement scolaire..."
              className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Téléphone de contact *
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+225 07 XX XX XX XX"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedOption}
            className="w-full min-h-[46px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-bold disabled:opacity-50"
          >
            {submitting
              ? 'Transmission...'
              : 'Envoyer la demande pour validation Admin'}
          </button>
        </form>

        <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
            Mes demandes d’assurance ({insuranceRequests.length})
          </h2>
          {insuranceRequests.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Aucune demande d’assurance soumise pour le moment.
            </p>
          ) : (
            <div className="space-y-3 max-h-[380px] overflow-y-auto">
              {insuranceRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#0057FF]">{req.reference}</span>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                        req.status === 'VALIDE'
                          ? 'bg-emerald-100 text-emerald-700'
                          : req.status === 'REFUSE'
                            ? 'bg-red-100 text-red-700'
                            : req.status === 'EN_EXAMEN'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <p className="font-bold text-[#07142E] dark:text-white">
                    {req.title} ({req.family} · {req.subOption})
                  </p>
                  <p className="text-slate-500">
                    Prime : <span className="font-mono font-bold">{formatFCFA(req.monthlyPremium)}/mois</span> · Tél : {req.phone}
                  </p>
                  {req.adminNotes && (
                    <p className="p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <strong>Décision Admin :</strong> {req.adminNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {myPolicies.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Polices réglées ({myPolicies.length})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {myPolicies.map((tx) => (
                  <div key={tx.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <button type="button" onClick={() => onSuccessReceipt(tx)} className="text-left min-w-0 flex-1 hover:text-[#0057FF]">
                      <p className="font-bold truncate">{tx.recipientName}</p>
                      <p className="text-slate-500 truncate">{tx.reference}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTransactionReceiptPdf(tx, {
                          displayName: account.displayName,
                          rahimTag: account.rahimTag,
                          rahimId: account.rahimId,
                        })
                      }
                      className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1 font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PDF
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ===================== BANQUE COMPATIBLE UEMOA & IBAN OFFICIEL ===================== */
export function BankView({
  account,
  environment,
  ibanDoc,
  paymentMethods,
}: {
  account: UserAccount;
  environment: EnvironmentMode;
  ibanDoc: UserIbanDoc | null;
  paymentMethods: PaymentMethodDoc[];
}) {
  const [institutionCode, setInstitutionCode] = useState('CI008');
  const [ibanInput, setIbanInput] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [copiedIban, setCopiedIban] = useState(false);

  const handleLinkBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      const val = await apiFetch<{ valid: boolean; formatted: string; institutionName: string; error?: string }>(
        '/api/compliance/iban/validate',
        { method: 'POST', body: JSON.stringify({ iban: ibanInput }) }
      );
      if (!val.valid) {
        setError(val.error || 'IBAN UEMOA invalide.');
        return;
      }
      const inst = UEMOA_INSTITUTIONS.find((i) => i.code === institutionCode);
      await linkPaymentMethod({
        uid: account.uid,
        type: 'uemoa_bank',
        institutionName: inst?.name || val.institutionName,
        institutionCode,
        accountMasked: `${val.formatted.slice(0, 9)} •••• ${val.formatted.slice(-4)}`,
        iban: val.formatted,
        status: environment === 'sandbox' ? 'linked_sandbox' : 'pending_partner',
      });
      setIbanInput('');
      setSuccess('Compte bancaire vérifié (Modulo 97) et rattaché.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur liaison bancaire.');
    }
  };

  const handleShareIban = async () => {
    if (!ibanDoc) return;
    const text = `RIB / IBAN RAHIM MONEY\nTitulaire : ${ibanDoc.accountHolder}\nIBAN : ${ibanDoc.iban}\nBanque : ${ibanDoc.bankName}\nBIC : ${ibanDoc.bic}`;
    if (navigator.share) {
      await navigator.share({ title: 'Mon IBAN RAHIM MONEY', text }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(text);
      setCopiedIban(true);
      setTimeout(() => setCopiedIban(false), 2000);
    }
  };

  return (
    <div className="space-y-6">
      {/* Official Assigned User IBAN */}
      <div className="bg-[#07142E] text-white rounded-3xl p-6 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-blue-300 uppercase">
              Coordonnées bancaires dédiées UEMOA
            </p>
            <h1 className="font-display text-xl font-extrabold">
              Mon IBAN officiel RAHIM MONEY
            </h1>
          </div>
          {ibanDoc && (
            <span
              className={`px-3 py-1 rounded-xl text-xs font-bold ${
                ibanDoc.status === 'VERIFIED'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : ibanDoc.status === 'SUSPENDED'
                    ? 'bg-red-500/20 text-red-300'
                    : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {ibanDoc.status === 'VERIFIED'
                ? 'VÉRIFIÉ'
                : ibanDoc.status === 'SUSPENDED'
                  ? 'SUSPENDU'
                  : 'EN VÉRIFICATION'}
            </span>
          )}
        </div>

        {ibanDoc ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-white/10 space-y-1.5">
              <p className="text-[11px] text-slate-300">IBAN complet</p>
              <p className="font-mono text-base sm:text-xl font-bold tracking-wider select-all break-all">
                {ibanDoc.iban}
              </p>
              <p className="text-xs text-slate-300">
                Titulaire : <strong>{ibanDoc.accountHolder}</strong> · {ibanDoc.bankName} · BIC : <span className="font-mono">{ibanDoc.bic}</span>
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(ibanDoc.iban);
                  setCopiedIban(true);
                  setTimeout(() => setCopiedIban(false), 2000);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Copy className="w-4 h-4" />
                {copiedIban ? 'IBAN copié' : 'Copier l’IBAN'}
              </button>
              <button
                type="button"
                onClick={() => void handleShareIban()}
                className="min-h-[42px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Share2 className="w-4 h-4" />
                Partager
              </button>
              <button
                type="button"
                onClick={() => downloadIbanRibPdf({ ibanDoc, account })}
                className="min-h-[42px] px-4 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                Télécharger RIB / IBAN PDF
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-white/10 text-xs text-slate-300">
            Aucun IBAN dédié n’est encore attribué à votre dossier. L’attribution est effectuée par l’administration RAHIM MONEY après validation KYC et rattachement à l’établissement teneur de compte UEMOA.
          </div>
        )}
      </div>

      {/* External UEMOA Bank Linking */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-[#0057FF]" />
            <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
              Connecter une banque externe UEMOA
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Vérification cryptographique de la clé RIB/IBAN (ISO 7064 Modulo 97) pour les banques ivoiriennes et UEMOA.
          </p>

          {error && <p className="text-xs text-red-600">{error}</p>}
          {success && <p className="text-xs text-emerald-600">{success}</p>}

          <form onSubmit={handleLinkBank} className="space-y-3.5">
            <select
              value={institutionCode}
              onChange={(e) => setInstitutionCode(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
            >
              {UEMOA_INSTITUTIONS.filter((i) => i.type === 'bank').map((b) => (
                <option key={b.code} value={b.code}>{b.name}</option>
              ))}
            </select>
            <input
              type="text"
              required
              value={ibanInput}
              onChange={(e) => setIbanInput(e.target.value)}
              placeholder="IBAN complet (ex. CI93 CI008 0111 0000 0000 0000 00)"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm"
            />
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Vérifier et lier le compte bancaire
            </button>
          </form>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
            Comptes bancaires externes rattachés
          </h2>
          {paymentMethods.length === 0 ? (
            <p className="text-xs text-slate-500">Aucun compte bancaire externe lié pour l’instant.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {paymentMethods.map((pm) => (
                <div key={pm.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#07142E] dark:text-white">{pm.institutionName}</p>
                    <p className="text-xs font-mono text-slate-500">{pm.accountMasked}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-emerald-600 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {pm.status === 'linked_sandbox' ? 'Lié (Test)' : 'En attente banque'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void unlinkPaymentMethod(pm.id)}
                      aria-label="Supprimer ce compte rattaché"
                      className="p-2 rounded-lg text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ===================== DÉPENSES, BUDGET & PLAFONDS PERSONNALISÉS ===================== */
export function ExpensesView({
  account,
  profile,
  wallet,
  transactions,
  budget,
}: {
  account: UserAccount;
  profile: UserPrivateProfile | null;
  wallet: WalletDoc;
  transactions: TransactionDoc[];
  budget: BudgetDoc | null;
}) {
  const [monthlyLimitInput, setMonthlyLimitInput] = useState(String(budget?.monthlyLimit ?? 300000));
  const [thresholdInput, setThresholdInput] = useState(String(budget?.alertThresholdPct ?? 80));
  const [dailyCapInput, setDailyCapInput] = useState(String(wallet.dailyLimit));
  const [monthlyCapInput, setMonthlyCapInput] = useState(String(wallet.monthlyLimit));
  const [savedMsg, setSavedMsg] = useState('');
  const [capMsg, setCapMsg] = useState('');
  const [capErr, setCapErr] = useState('');

  const debits = transactions.filter((t) => t.direction === 'debit');
  const credits = transactions.filter((t) => t.direction === 'credit');
  const totalOut = debits.reduce((acc, t) => acc + t.totalAmount, 0);
  const totalIn = credits.reduce((acc, t) => acc + t.amount, 0);

  const byCategory = debits.reduce<Record<string, number>>((acc, t) => {
    const cat = t.category || 'Autres';
    acc[cat] = (acc[cat] || 0) + t.totalAmount;
    return acc;
  }, {});

  const categories = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
  const limitVal = budget?.monthlyLimit || Number(monthlyLimitInput) || 300000;
  const pctUsed = Math.min(100, Math.round((totalOut / Math.max(1, limitVal)) * 100));
  const threshold = budget?.alertThresholdPct || 80;
  const isOverAlert = pctUsed >= threshold;

  const currentMonthKey = new Date().toISOString().slice(0, 7);

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    await savePersonalBudget(account.uid, Number(monthlyLimitInput) || 100000, Number(thresholdInput) || 80);
    setSavedMsg('Budget mensuel mis à jour.');
    setTimeout(() => setSavedMsg(''), 2500);
  };

  const handleSaveCustomLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    setCapErr('');
    setCapMsg('');
    try {
      await updateCustomWalletLimits(Number(dailyCapInput), Number(monthlyCapInput));
      setCapMsg('Plafonds personnels enregistrés.');
      setTimeout(() => setCapMsg(''), 3000);
    } catch (err) {
      setCapErr(err instanceof Error ? err.message : 'Plafond non autorisé pour votre niveau KYC.');
    }
  };

  return (
    <div className="space-y-6">
      {isOverAlert && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex items-center gap-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <p>
            Alerte budget : vos dépenses atteignent <strong>{pctUsed}%</strong> de votre plafond personnel mensuel ({formatFCFA(limitVal)}).
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-xl font-bold text-[#07142E] dark:text-white">
          Dépenses, Budgets & Plafonds
        </h1>
        <button
          type="button"
          onClick={() =>
            downloadMonthlyStatementPdf({
              monthKey: currentMonthKey,
              account,
              profile,
              wallet,
              transactions,
            })
          }
          className="min-h-[40px] px-4 rounded-xl bg-[#07142E] dark:bg-[#0057FF] text-white text-xs font-semibold inline-flex items-center gap-2"
        >
          <FileText className="w-4 h-4" />
          Relevé mensuel PDF ({currentMonthKey})
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <TrendingDown className="w-4 h-4 text-red-500" />
            <span>Dépenses cumulées</span>
          </div>
          <p className="font-mono text-2xl font-extrabold text-[#07142E] dark:text-white tabular-nums">
            {formatFCFA(totalOut)}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <span>Revenus & entrées</span>
          </div>
          <p className="font-mono text-2xl font-extrabold text-[#07142E] dark:text-white tabular-nums">
            {formatFCFA(totalIn)}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <BarChart3 className="w-4 h-4 text-[#0057FF]" />
            <span>Consommation budget</span>
          </div>
          <p className="font-mono text-2xl font-extrabold text-[#0057FF] tabular-nums">{pctUsed}%</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
            Répartition par catégorie de dépenses
          </h2>
          {categories.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Effectuez des opérations pour visualiser vos graphiques de dépenses.
            </p>
          ) : (
            <div className="space-y-3">
              {categories.map(([cat, val]) => {
                const ratio = Math.round((val / Math.max(1, totalOut)) * 100);
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex justify-between text-xs font-medium">
                      <span className="text-[#07142E] dark:text-white">{cat}</span>
                      <span className="font-mono tabular-nums">{formatFCFA(val)} ({ratio}%)</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-[#0057FF] rounded-full" style={{ width: `${ratio}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#07142E] dark:text-white">
              Budget mensuel & alerte dépassement
            </h3>
            {savedMsg && <p className="text-xs text-emerald-600">{savedMsg}</p>}
            <form onSubmit={handleSaveBudget} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="number"
                min={10000}
                value={monthlyLimitInput}
                onChange={(e) => setMonthlyLimitInput(e.target.value)}
                placeholder="Plafond (FCFA)"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs tabular-nums"
              />
              <input
                type="number"
                min={20}
                max={100}
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                placeholder="Alerte (%)"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs tabular-nums"
              />
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-semibold"
              >
                Enregistrer
              </button>
            </form>
          </div>
        </div>

        {/* Custom Wallet Limits */}
        <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-[#0057FF]" />
            <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
              Plafonds personnalisés du portefeuille (KYC Niv. {account.kycLevel})
            </h2>
          </div>

          <div className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-500">Dépensé aujourd’hui</span>
                <span className="font-mono font-bold tabular-nums">
                  {formatFCFA(wallet.dailySpent)} / {formatFCFA(wallet.dailyLimit)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[#0057FF]"
                  style={{ width: `${Math.min(100, Math.round((wallet.dailySpent / Math.max(1, wallet.dailyLimit)) * 100))}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-500">Dépensé ce mois</span>
                <span className="font-mono font-bold tabular-nums">
                  {formatFCFA(wallet.monthlySpent)} / {formatFCFA(wallet.monthlyLimit)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500"
                  style={{ width: `${Math.min(100, Math.round((wallet.monthlySpent / Math.max(1, wallet.monthlyLimit)) * 100))}%` }}
                />
              </div>
            </div>
          </div>

          {capErr && <p className="text-xs text-red-600">{capErr}</p>}
          {capMsg && <p className="text-xs text-emerald-600">{capMsg}</p>}

          <form onSubmit={handleSaveCustomLimits} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Plafond journalier souhaité (FCFA)
              </label>
              <input
                type="number"
                min={5000}
                value={dailyCapInput}
                onChange={(e) => setDailyCapInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Plafond mensuel souhaité (FCFA)
              </label>
              <input
                type="number"
                min={20000}
                value={monthlyCapInput}
                onChange={(e) => setMonthlyCapInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#07142E] dark:bg-[#0057FF] text-white text-xs font-semibold"
            >
              Mettre à jour mes plafonds de sécurité
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
