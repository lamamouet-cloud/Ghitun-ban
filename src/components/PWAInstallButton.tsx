import { CheckCircle2, Download, ExternalLink, Share2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  referralCode?: string | null;
  className?: string;
  label?: string;
}

export function PWAInstallButton({
  referralCode,
  className = '',
  label = 'Télécharger',
}: PWAInstallButtonProps) {
  const {
    isInstalled,
    isIOS,
    redirectUrl,
    showInstructionsModal,
    setShowInstructionsModal,
    triggerInstall,
  } = usePWAInstall(referralCode);

  return (
    <>
      <button
        type="button"
        onClick={() => void triggerInstall()}
        className={
          className ||
          'min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors'
        }
      >
        {isInstalled ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
        <span>{isInstalled ? 'Application PWA installée' : label}</span>
      </button>

      {showInstructionsModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#040B1A]/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="max-w-md w-full bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4 shadow-2xl text-left">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="pwa-install-guide-title" className="font-display text-base font-bold text-[#07142E] dark:text-white">
                    Télécharger RAHIM MONEY (Web PWA)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Fonctionne via le lien web officiel sans passer par un store
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructionsModal(false)}
                aria-label="Fermer"
                className="min-h-[34px] min-w-[34px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-700 dark:text-slate-300">
              {isIOS ? (
                <>
                  <p className="font-bold text-[#07142E] dark:text-white">Sur iPhone / iPad (Safari) :</p>
                  <p className="flex items-center gap-1.5">
                    1. Appuyez sur le bouton <Share2 className="w-3.5 h-3.5 text-[#0057FF] inline" /> <strong>Partager</strong> en bas de Safari.
                  </p>
                  <p>2. Sélectionnez <strong>« Sur l’écran d’accueil »</strong> puis validez.</p>
                </>
              ) : (
                <>
                  <p className="font-bold text-[#07142E] dark:text-white">Sur Android (Chrome) ou Ordinateur :</p>
                  <p>1. Ouvrez le lien de redirection web officiel ci-dessous dans Chrome ou Edge.</p>
                  <p>2. Appuyez sur le menu <strong>⋮</strong> puis sur <strong>« Installer l’application »</strong> ou <strong>« Ajouter à l’écran d’accueil »</strong>.</p>
                </>
              )}
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500">Lien web de redirection PWA :</p>
              <p className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 font-mono text-[11px] text-[#0057FF] dark:text-[#60A5FA] break-all">
                {redirectUrl}
              </p>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href={redirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Ouvrir le lien PWA
              </a>
              <button
                type="button"
                onClick={() => setShowInstructionsModal(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
