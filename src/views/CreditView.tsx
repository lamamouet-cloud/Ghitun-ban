import { useState } from 'react';
import {
  BadgeCheck,
  Banknote,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  Phone,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { applyForCredit } from '../services/coreData';
import { formatFCFA } from '../services/uemoa';
import { readAndResizeImageFile } from '../utils/imageFile';
import type {
  CreditOptionDoc,
  CreditRequestDoc,
  UserAccount,
  UserPrivateProfile,
} from '../types/rahim';

interface CreditViewProps {
  account: UserAccount;
  profile: UserPrivateProfile | null;
  creditOptions: CreditOptionDoc[];
  creditRequests: CreditRequestDoc[];
}

export function CreditView({
  account,
  profile,
  creditOptions,
  creditRequests,
}: CreditViewProps) {
  const [selectedOptionId, setSelectedOptionId] = useState(
    creditOptions[0]?.id || 'cred-standard'
  );
  const [amount, setAmount] = useState(25000);
  const [durationMonths, setDurationMonths] = useState(
    creditOptions[0]?.durationMonths || 3
  );
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoicePhotoData, setInvoicePhotoData] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [idPhotoData, setIdPhotoData] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState(profile?.phone || '');
  const [personalPhone, setPersonalPhone] = useState(profile?.phone || '');
  const [email, setEmail] = useState(profile?.email || '');
  const [purpose, setPurpose] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const selectedOption =
    creditOptions.find((o) => o.id === selectedOptionId) || creditOptions[0];

  const handleSelectOption = (opt: CreditOptionDoc) => {
    setSelectedOptionId(opt.id);
    setDurationMonths(opt.durationMonths);
    if (amount < opt.minAmount) setAmount(opt.minAmount);
    if (amount > opt.maxAmount) setAmount(opt.maxAmount);
  };

  const handleUploadInvoice = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readAndResizeImageFile(file, 1080, 0.82);
      setInvoicePhotoData(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lecture photo de facture.');
    }
  };

  const handleUploadIdPhoto = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readAndResizeImageFile(file, 1080, 0.82);
      setIdPhotoData(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lecture photo pièce d’identité.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!Number.isFinite(amount) || amount < 5000 || amount > 815000) {
      setError('Le montant du crédit doit être compris entre 5 000 FCFA et 815 000 FCFA.');
      return;
    }
    if (!invoiceNumber.trim() || !invoicePhotoData) {
      setError('Veuillez saisir le numéro de facture et joindre la photo de votre facture.');
      return;
    }
    if (!idNumber.trim() || !idPhotoData) {
      setError('Veuillez saisir le numéro de votre pièce d’identité et joindre sa photo.');
      return;
    }
    if (!whatsappPhone.trim() || !personalPhone.trim() || !email.trim()) {
      setError('Numéro WhatsApp, téléphone personnel et adresse e-mail sont obligatoires.');
      return;
    }

    setLoading(true);
    try {
      const res = await applyForCredit({
        optionId: selectedOptionId,
        amount,
        durationMonths,
        invoiceNumber: invoiceNumber.trim(),
        invoicePhotoData,
        idNumber: idNumber.trim(),
        idPhotoData,
        whatsappPhone: whatsappPhone.trim(),
        personalPhone: personalPhone.trim(),
        email: email.trim(),
        purpose: purpose.trim(),
      });
      setSuccess(
        `Demande de crédit ${res.reference} transmise (${formatFCFA(amount)}). Elle est soumise à l’évaluation et validation manuelle de l’administrateur.`
      );
      setInvoiceNumber('');
      setInvoicePhotoData('');
      setIdNumber('');
      setIdPhotoData('');
      setPurpose('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de soumettre la demande de crédit.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#07142E] text-white rounded-3xl p-6 sm:p-8 border border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#0057FF]/20 text-[#60A5FA] flex items-center justify-center">
              <Banknote className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold">
                Crédit RAHIM MONEY (5 000 F à 815 000 F)
              </h1>
              <p className="text-xs text-slate-300">
                Financement rapide étudié et validé manuellement par notre administration · Compte {account.displayName}
              </p>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-mono font-bold">
            5 000 – 815 000 FCFA
          </span>
        </div>
      </div>

      {/* Formules disponibles (dynamiques depuis Admin) */}
      {creditOptions.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {creditOptions.map((opt) => {
            const active = selectedOption?.id === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectOption(opt)}
                className={`p-5 rounded-3xl border text-left space-y-2 transition-colors ${
                  active
                    ? 'bg-[#0057FF]/5 dark:bg-[#0057FF]/15 border-[#0057FF]'
                    : 'bg-white dark:bg-[#0B1730] border-slate-200 dark:border-slate-800 hover:border-[#0057FF]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display text-sm font-bold text-[#07142E] dark:text-white">
                    {opt.title}
                  </p>
                  {active && <CheckCircle2 className="w-4 h-4 text-[#0057FF] shrink-0" />}
                </div>
                <p className="font-mono text-xs font-bold text-[#0057FF] tabular-nums">
                  {formatFCFA(opt.minAmount)} – {formatFCFA(opt.maxAmount)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Durée : {opt.durationMonths} mois · Taux indicatif : {opt.interestRatePct}%
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Formulaire de demande */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4"
        >
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
              Dossier de demande de crédit
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Fournissez votre facture justificative, votre pièce d’identité avec photos et vos coordonnées joignables.
            </p>
          </div>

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

          {/* Montant + Slider */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#07142E] dark:text-white">
                Montant souhaité (FCFA)
              </label>
              <span className="font-mono text-lg font-extrabold text-[#0057FF] tabular-nums">
                {formatFCFA(amount)}
              </span>
            </div>
            <input
              type="range"
              min={5000}
              max={815000}
              step={1000}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full accent-[#0057FF]"
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Montant exact (5 000 – 815 000)
                </label>
                <input
                  type="number"
                  min={5000}
                  max={815000}
                  required
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Durée de remboursement (mois)
                </label>
                <select
                  value={durationMonths}
                  onChange={(e) => setDurationMonths(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {[1, 2, 3, 6, 9, 12, 18, 24].map((m) => (
                    <option key={m} value={m}>
                      {m} mois
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Facture & Photo de facture */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Numéro de la facture *
              </label>
              <div className="relative">
                <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="Ex. FAC-2026-00912"
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Photo de la facture *
              </label>
              <label className="w-full min-h-[44px] px-3 rounded-xl border border-dashed border-[#0057FF] bg-[#0057FF]/5 text-[#0057FF] dark:text-[#60A5FA] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{invoicePhotoData ? 'Facture jointe (Changer)' : 'Joindre photo facture'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadInvoice(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          {invoicePhotoData && (
            <div className="p-2 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <img
                src={invoicePhotoData}
                alt="Aperçu facture"
                className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
              />
              <div className="text-xs">
                <p className="font-bold text-emerald-600">Photo de facture chargée</p>
                <p className="text-slate-500">N° {invoiceNumber || 'à renseigner'}</p>
              </div>
            </div>
          )}

          {/* Pièce d'identité & Photo pièce d'identité */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Numéro de pièce d’identité *
              </label>
              <div className="relative">
                <BadgeCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                  placeholder="CNI / Passeport / Attestation"
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Photo pièce d’identité *
              </label>
              <label className="w-full min-h-[44px] px-3 rounded-xl border border-dashed border-[#0057FF] bg-[#0057FF]/5 text-[#0057FF] dark:text-[#60A5FA] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer">
                <Camera className="w-4 h-4" />
                <span>{idPhotoData ? 'Pièce jointe (Changer)' : 'Joindre photo CNI/Passeport'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadIdPhoto(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          {idPhotoData && (
            <div className="p-2 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <img
                src={idPhotoData}
                alt="Aperçu pièce identité"
                className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
              />
              <div className="text-xs">
                <p className="font-bold text-emerald-600">Photo pièce d’identité chargée</p>
                <p className="text-slate-500">N° {idNumber || 'à renseigner'}</p>
              </div>
            </div>
          )}

          {/* Contacts : WhatsApp, Téléphone personnel, Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Numéro WhatsApp *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-emerald-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  required
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="+225 07 XX XX XX XX"
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Téléphone personnel *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  required
                  value={personalPhone}
                  onChange={(e) => setPersonalPhone(e.target.value)}
                  placeholder="+225 01 XX XX XX XX"
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Adresse e-mail *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="client@exemple.com"
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Objet / Motif du crédit
              </label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="Commerce, équipement, facture..."
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-bold disabled:opacity-50"
          >
            {loading ? 'Envoi du dossier...' : `Soumettre la demande (${formatFCFA(amount)})`}
          </button>
        </form>

        {/* Historique des demandes */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
              Mes demandes de crédit ({creditRequests.length})
            </h2>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              Chaque demande est vérifiée manuellement par l’administration (pièce d’identité, facture et coordonnées) avant validation.
            </p>
          </div>

          {creditRequests.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucune demande de crédit soumise pour le moment.
            </p>
          ) : (
            <div className="space-y-3 max-h-[560px] overflow-y-auto">
              {creditRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#0057FF]">{req.reference}</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                        req.status === 'VALIDE'
                          ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                          : req.status === 'REFUSE'
                            ? 'bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300'
                            : req.status === 'EN_EXAMEN'
                              ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                              : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-base font-extrabold text-[#07142E] dark:text-white tabular-nums">
                      {formatFCFA(req.amount)}
                    </span>
                    <span className="text-slate-500 inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {req.durationMonths} mois
                    </span>
                  </div>
                  <p className="text-slate-500">
                    Facture : <span className="font-mono">{req.invoiceNumber}</span> · Pièce :{' '}
                    <span className="font-mono">{req.idNumber}</span>
                  </p>
                  {req.adminNotes && (
                    <p className="p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                      <strong>Décision Admin :</strong> {req.adminNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
