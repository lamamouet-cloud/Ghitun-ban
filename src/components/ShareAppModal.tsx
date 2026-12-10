import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  RefreshCw,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { QrCodeSvg } from './QrCodeSvg';
import { PWAInstallButton } from './PWAInstallButton';
import {
  copyShareUrl,
  fetchPublicOriginStatus,
  generateSearchShowcaseLink,
  generateWebAccessLink,
  triggerNativeAppShare,
  type PublicOriginStatus,
} from '../services/webShare';

interface ShareAppModalProps {
  open: boolean;
  onClose: () => void;
  referralCode?: string | null;
}

export function ShareAppModal({
  open,
  onClose,
  referralCode,
}: ShareAppModalProps) {
  const [includeRef, setIncludeRef] = useState(Boolean(referralCode));
  const [linkNonce, setLinkNonce] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [copiedSearch, setCopiedSearch] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');
  const [publicStatus, setPublicStatus] = useState<PublicOriginStatus | null>(null);

  useEffect(() => {
    if (open) {
      void fetchPublicOriginStatus().then(setPublicStatus);
    }
  }, [open]);

  if (!open) return null;

  const accessUrl = generateWebAccessLink({
    referralCode,
    includeRef,
    nonce: linkNonce || undefined,
  });
  const searchUrl = generateSearchShowcaseLink(includeRef ? referralCode : null);

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `Accédez à l'application RAHIM MONEY directement sur le web : ${accessUrl}`
  )}`;

  const handleGenerateNewLink = () => {
    const code = Math.random().toString(36).slice(2, 7);
    setLinkNonce(code);
    setShareFeedback('Nouveau lien web généré.');
    setTimeout(() => setShareFeedback(''), 2500);
  };

  const handleCopy = async () => {
    const ok = await copyShareUrl(accessUrl);
    if (ok) {
      setCopied(true);
      setShareFeedback('Lien copié dans le presse-papiers.');
      setTimeout(() => {
        setCopied(false);
        setShareFeedback('');
      }, 2500);
    }
  };

  const handleShare = async () => {
    const result = await triggerNativeAppShare({
      url: accessUrl,
      title: 'RAHIM MONEY — Application Web',
      text: "Accédez directement à l'application RAHIM MONEY via ce lien web :",
    });
    if (result === 'native') {
      setShareFeedback("Lien partagé via le menu de votre appareil.");
    } else if (result === 'copied') {
      setCopied(true);
      setShareFeedback("Lien prêt et copié ! Partagez-le où vous voulez.");
    }
    setTimeout(() => {
      setCopied(false);
      setShareFeedback('');
    }, 3000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B1A]/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-app-modal-title"
    >
      <div className="max-w-md w-full bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#0057FF]/10 text-[#0057FF] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="share-app-modal-title"
                className="font-display text-lg font-bold text-[#07142E] dark:text-white"
              >
                Partager l&apos;App
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Lien web de redirection vers l&apos;application
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[36px] min-w-[36px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-[#07142E] dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex justify-center py-2">
          <QrCodeSvg value={accessUrl} size={148} label="Accès Web RAHIM MONEY" />
        </div>

        {publicStatus && !publicStatus.sharedUrlLive && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Le lien public partagé nécessite un clic sur <strong>Partager / Déployer</strong> dans AI Studio pour être accessible sans erreur 404 aux clients externes.
            </span>
          </div>
        )}

        {referralCode && (
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs cursor-pointer">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Inclure mon code d&apos;invitation (<span className="font-mono font-bold text-[#0057FF]">{referralCode}</span>)
            </span>
            <input
              type="checkbox"
              checked={includeRef}
              onChange={(e) => setIncludeRef(e.target.checked)}
              className="w-4 h-4 accent-[#0057FF]"
            />
          </label>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Lien web d&apos;accès à l&apos;application
            </label>
            <button
              type="button"
              onClick={handleGenerateNewLink}
              className="text-xs font-semibold text-[#0057FF] dark:text-[#60A5FA] inline-flex items-center gap-1 hover:underline"
            >
              <RefreshCw className="w-3 h-3" />
              Générer un lien
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={accessUrl}
              aria-label="Lien web d'accès à l'application"
              className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs text-[#07142E] dark:text-white"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copié' : 'Copier'}
            </button>
          </div>
          <div className="space-y-1.5 pt-1">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-[#0057FF]" />
              Lien public Moteurs de recherche (Google / Bing) :
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={searchUrl}
                aria-label="Lien public moteurs de recherche"
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px] text-[#07142E] dark:text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyShareUrl(searchUrl);
                  if (ok) {
                    setCopiedSearch(true);
                    setShareFeedback('Lien vitrine & moteurs de recherche copié !');
                    setTimeout(() => {
                      setCopiedSearch(false);
                      setShareFeedback('');
                    }, 2500);
                  }
                }}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedSearch ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSearch ? 'Copié' : 'Copier'}
              </button>
            </div>
          </div>

          {shareFeedback && (
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {shareFeedback}
            </p>
          )}
        </div>

        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleShare()}
              className="min-h-[46px] px-4 rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              Partager l&apos;App
            </button>
            <PWAInstallButton
              referralCode={referralCode}
              label="Télécharger"
              className="min-h-[46px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={accessUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-3 rounded-xl bg-[#07142E] dark:bg-slate-800 hover:opacity-95 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Ouvrir le site web
            </a>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
