import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock3, Download, Printer, Share2, X } from 'lucide-react';
import { downloadTransactionReceiptPdf, shareTransactionReceiptPdf } from '../services/pdfGenerator';
import { formatFCFA } from '../services/uemoa';
import type { TransactionDoc } from '../types/rahim';
import { RahimLogo } from './RahimLogo';

export function ReceiptModal({
  tx,
  sender,
  onClose,
}: {
  tx: TransactionDoc | null;
  sender?: { displayName: string; rahimTag: string; rahimId?: string };
  onClose: () => void;
}) {
  const [shareNote, setShareNote] = useState('');

  if (!tx) return null;

  const isSettled = tx.status === 'completed' || tx.status === 'sandbox_settled';
  const isPending = tx.status === 'awaiting_provider';
  const createdLabel = tx.createdAt
    ? new Date(String(tx.createdAt)).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
    : new Date().toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

  const handleDownloadPdf = () => {
    downloadTransactionReceiptPdf(tx, sender);
  };

  const handleSharePdf = async () => {
    try {
      const mode = await shareTransactionReceiptPdf(tx, sender);
      setShareNote(mode === 'shared' ? 'Reçu PDF partagé.' : 'Reçu PDF téléchargé pour partage.');
      setTimeout(() => setShareNote(''), 3000);
    } catch {
      downloadTransactionReceiptPdf(tx, sender);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040B1A]/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <RahimLogo size={28} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le reçu"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-center space-y-2 py-3 border-y border-slate-100 dark:border-slate-800">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800">
            {isSettled ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            ) : isPending ? (
              <Clock3 className="w-6 h-6 text-amber-600 dark:text-amber-400" />
            ) : (
              <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
            )}
          </div>
          <p className="font-display text-2xl font-extrabold text-[#07142E] dark:text-white tabular-nums">
            {formatFCFA(tx.totalAmount)}
          </p>
          <p
            className={`text-xs font-semibold ${
              isSettled
                ? 'text-emerald-600 dark:text-emerald-400'
                : isPending
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-red-600 dark:text-red-400'
            }`}
          >
            {tx.providerStatus}
          </p>
        </div>

        {!isSettled && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-300">
            Ce justificatif reflète le statut réel de l’opération ({isPending ? 'en attente du partenaire financier' : 'non réglée'}) et ne constitue pas une confirmation de paiement définitif.
          </div>
        )}

        <dl className="space-y-2 text-xs sm:text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">N° Reçu / Réf.</dt>
            <dd className="font-mono text-xs font-semibold text-[#07142E] dark:text-white tabular-nums text-right">
              {tx.reference}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Expéditeur</dt>
            <dd className="font-medium text-[#07142E] dark:text-white text-right">
              {sender ? `${sender.displayName} (@${sender.rahimTag})` : 'Titulaire RAHIM'}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Bénéficiaire</dt>
            <dd className="font-medium text-[#07142E] dark:text-white text-right">
              {tx.recipientName}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Identifiant</dt>
            <dd className="font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums text-right break-all">
              {tx.recipientIdentifier}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Type & canal</dt>
            <dd className="text-slate-700 dark:text-slate-300 text-right">
              {tx.type} · {tx.channel}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Montant principal</dt>
            <dd className="font-semibold text-[#07142E] dark:text-white tabular-nums">
              {formatFCFA(tx.amount)}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Frais appliqués</dt>
            <dd className="font-semibold text-[#07142E] dark:text-white tabular-nums">
              {formatFCFA(tx.fee)}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Date & heure</dt>
            <dd className="text-slate-700 dark:text-slate-300 text-right">{createdLabel}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Prestataire</dt>
            <dd className="text-slate-700 dark:text-slate-300 text-right">{tx.providerName}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Environnement</dt>
            <dd className="text-slate-700 dark:text-slate-300">
              {tx.environment === 'sandbox' ? 'Bac à sable (Test)' : 'Production'}
            </dd>
          </div>
        </dl>

        {shareNote && (
          <p className="text-xs text-center font-medium text-[#0057FF] dark:text-[#60A5FA]">{shareNote}</p>
        )}

        <div className="grid grid-cols-3 gap-2.5 pt-2 no-print">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSharePdf()}
            className="min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#07142E] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span>Partager</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#07142E] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimer</span>
          </button>
        </div>
      </div>
    </div>
  );
}
