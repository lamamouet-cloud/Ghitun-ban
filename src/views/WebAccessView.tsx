import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { RahimLogo } from '../components/RahimLogo';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  copyShareUrl,
  fetchPublicOriginStatus,
  generateSearchShowcaseLink,
  generateWebAccessLink,
  getDirectWebAppUrl,
  triggerNativeAppShare,
  type PublicOriginStatus,
} from '../services/webShare';

export function WebAccessView({
  onBack,
  referralCode,
}: {
  onBack?: () => void;
  referralCode?: string | null;
}) {
  const [includeRef, setIncludeRef] = useState(Boolean(referralCode));
  const [linkNonce, setLinkNonce] = useState('');
  const [copiedRedirect, setCopiedRedirect] = useState(false);
  const [copiedDirect, setCopiedDirect] = useState(false);
  const [copiedSearch, setCopiedSearch] = useState(false);
  const [shareMsg, setShareMsg] = useState('');
  const [publicStatus, setPublicStatus] = useState<PublicOriginStatus | null>(null);

  useEffect(() => {
    void fetchPublicOriginStatus().then(setPublicStatus);
  }, []);

  const redirectAccessUrl = generateWebAccessLink({
    referralCode,
    includeRef,
    nonce: linkNonce || undefined,
  });
  const directWebsiteUrl = getDirectWebAppUrl(includeRef ? referralCode : null);
  const searchShowcaseUrl = generateSearchShowcaseLink(includeRef ? referralCode : null);

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Accédez à l'application RAHIM MONEY en ligne via ce lien : ${redirectAccessUrl}`
  )}`;

  const handleGenerateNewLink = () => {
    setLinkNonce(Math.random().toString(36).slice(2, 7));
    setShareMsg('Nouveau lien web d’accès généré.');
    setTimeout(() => setShareMsg(''), 2500);
  };

  const handleCopy = async (url: string, kind: 'redirect' | 'direct' | 'search') => {
    const ok = await copyShareUrl(url);
    if (!ok) return;
    if (kind === 'redirect') {
      setCopiedRedirect(true);
      setTimeout(() => setCopiedRedirect(false), 2500);
    } else if (kind === 'search') {
      setCopiedSearch(true);
      setTimeout(() => setCopiedSearch(false), 2500);
    } else {
      setCopiedDirect(true);
      setTimeout(() => setCopiedDirect(false), 2500);
    }
  };

  const handleShareApp = async () => {
    const outcome = await triggerNativeAppShare({
      url: redirectAccessUrl,
      title: 'RAHIM MONEY — Accès Web',
      text: "Ouvrez RAHIM MONEY directement dans votre navigateur web :",
    });
    if (outcome === 'native') {
      setShareMsg("Lien de l'application partagé.");
    } else if (outcome === 'copied') {
      setCopiedRedirect(true);
      setShareMsg("Lien copié ! Vous pouvez maintenant le coller et le partager.");
      setTimeout(() => setCopiedRedirect(false), 2500);
    }
    setTimeout(() => setShareMsg(''), 3000);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="text-xs font-semibold text-[#0057FF] dark:text-[#60A5FA] hover:underline"
        >
          ← Retour à l’application
        </button>
      )}

      {publicStatus && !publicStatus.sharedUrlLive && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Publication publique requise sur AI Studio</p>
            <p className="leading-relaxed">
              Le domaine partagé (<span className="font-mono">{publicStatus.sharedUrl}</span>) affiche actuellement une erreur 404 tant que l&apos;application n&apos;est pas publiée. Pour éviter cette erreur et ouvrir l&apos;accès à tous les clients et moteurs de recherche, cliquez sur <strong>Partager / Publier (Share / Deploy App)</strong> en haut de votre interface Google AI Studio. En attendant, les liens ci-dessous utilisent votre adresse active sans erreur.
            </p>
          </div>
        </div>
      )}

      {/* Hero Web Access Card */}
      <section className="bg-[#07142E] text-white rounded-3xl p-6 sm:p-10 border border-slate-800 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-3">
              <RahimLogo size={42} />
              <span className="font-mono text-xs text-[#60A5FA]">
                Accès Web Instantané · UEMOA
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight">
              Accéder à RAHIM MONEY sur le Web
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Aucun téléchargement requis. Générez un lien de redirection vers le site web officiel pour ouvrir votre espace financier depuis n&apos;importe quel téléphone ou ordinateur, et partagez-le en un clic.
            </p>
          </div>

          <div className="shrink-0 bg-white/5 border border-white/10 rounded-2xl p-5 space-y-3 min-w-[270px]">
            <a
              href={redirectAccessUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-extrabold tracking-wide inline-flex items-center justify-center gap-2.5 transition-colors shadow-lg shadow-blue-950/50 text-center"
            >
              <Globe className="w-5 h-5 shrink-0" />
              <span>ACCÉDER AU SITE WEB</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
            <PWAInstallButton
              referralCode={referralCode}
              label="Télécharger (Web App PWA)"
              className="w-full min-h-[46px] px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            />
            <button
              type="button"
              onClick={() => void handleShareApp()}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span>Partager l&apos;App</span>
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Link Generation & Direct Redirect */}
        <section className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#0057FF]" />
              Lien de redirection vers le site web
            </h2>
            <button
              type="button"
              onClick={handleGenerateNewLink}
              className="min-h-[34px] px-3 rounded-xl bg-[#0057FF]/10 text-[#0057FF] dark:text-[#60A5FA] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#0057FF]/20 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Générer un nouveau lien
            </button>
          </div>

          {referralCode && (
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs cursor-pointer">
              <span className="font-medium text-slate-600 dark:text-slate-300">
                Associer mon code de parrainage (<strong className="font-mono text-[#0057FF]">{referralCode}</strong>) au lien
              </span>
              <input
                type="checkbox"
                checked={includeRef}
                onChange={(e) => setIncludeRef(e.target.checked)}
                className="w-4 h-4 accent-[#0057FF]"
              />
            </label>
          )}

          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                Lien généré (redirige vers le site web de l&apos;application)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={redirectAccessUrl}
                  aria-label="Lien généré vers le site web"
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(redirectAccessUrl, 'redirect')}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#0057FF] text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedRedirect ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedRedirect ? 'Copié' : 'Copier'}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                Adresse directe du site web
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={directWebsiteUrl}
                  aria-label="Adresse directe du site web"
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(directWebsiteUrl, 'direct')}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#07142E] dark:bg-slate-800 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedDirect ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedDirect ? 'Copié' : 'Copier'}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-[#0057FF]" />
                Lien Vitrine publique &amp; Moteurs de recherche (Google / Bing)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={searchShowcaseUrl}
                  aria-label="Lien vitrine publique moteurs de recherche"
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(searchShowcaseUrl, 'search')}
                  className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedSearch ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSearch ? 'Copié' : 'Copier'}
                </button>
                <a
                  href="/decouvrir"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Voir
                </a>
              </div>
            </div>

            {shareMsg && (
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {shareMsg}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => void handleShareApp()}
                className="min-h-[44px] px-4 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Share2 className="w-4 h-4" />
                Partager l&apos;App
              </button>
              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                Partager sur WhatsApp
              </a>
            </div>
          </div>
        </section>

        {/* QR Code & Instructions */}
        <section className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4 flex flex-col items-center justify-center text-center">
          <QrCodeSvg value={redirectAccessUrl} size={172} label="Scanner pour accéder sur mobile" />
          <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <p className="font-bold text-[#07142E] dark:text-white flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0057FF]" />
              Accès instantané multi-appareils
            </p>
            <p className="leading-relaxed">
              Scannez ce QR code ou ouvrez le lien généré sur n&apos;importe quel navigateur pour être redirigé automatiquement vers le site web RAHIM MONEY.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
