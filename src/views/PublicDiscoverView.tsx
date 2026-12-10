import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Mail,
  MessageCircle,
  Moon,
  Search,
  Share2,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sun,
} from 'lucide-react';
import { RahimLogo } from '../components/RahimLogo';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { QrCodeSvg } from '../components/QrCodeSvg';
import {
  copyShareUrl,
  fetchPublicOriginStatus,
  generateSearchShowcaseLink,
  generateWebAccessLink,
  triggerNativeAppShare,
  type PublicOriginStatus,
} from '../services/webShare';

interface PublicDiscoverViewProps {
  darkMode: boolean;
  onToggleDark: () => void;
  onEnterApp: () => void;
}

export function PublicDiscoverView({
  darkMode,
  onToggleDark,
  onEnterApp,
}: PublicDiscoverViewProps) {
  const [copiedSearchUrl, setCopiedSearchUrl] = useState(false);
  const [copiedAccessUrl, setCopiedAccessUrl] = useState(false);
  const [shareNote, setShareNote] = useState('');
  const [publicStatus, setPublicStatus] = useState<PublicOriginStatus | null>(null);

  const searchShowcaseUrl = publicStatus
    ? `${publicStatus.activeOrigin.replace(/\/$/, '')}/decouvrir`
    : generateSearchShowcaseLink();
  const webAccessUrl = publicStatus
    ? `${publicStatus.activeOrigin.replace(/\/$/, '')}/go`
    : generateWebAccessLink();

  useEffect(() => {
    document.title = 'RAHIM MONEY – Mobile Money, Crédit & Paiements UEMOA';
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) {
      canonical.href = `${window.location.origin}${window.location.pathname}`;
    }
    void fetchPublicOriginStatus().then(setPublicStatus);
  }, []);

  const handleCopy = async (url: string, kind: 'search' | 'access') => {
    const ok = await copyShareUrl(url);
    if (!ok) return;
    if (kind === 'search') {
      setCopiedSearchUrl(true);
      setTimeout(() => setCopiedSearchUrl(false), 2500);
    } else {
      setCopiedAccessUrl(true);
      setTimeout(() => setCopiedAccessUrl(false), 2500);
    }
  };

  const handleShare = async (url: string) => {
    const outcome = await triggerNativeAppShare({
      url,
      title: 'RAHIM MONEY — Mobile Money, Crédit & Paiements UEMOA',
      text: "Découvrez et ouvrez RAHIM MONEY en Côte d'Ivoire :",
    });
    if (outcome === 'native') {
      setShareNote('Lien public partagé !');
    } else if (outcome === 'copied') {
      setShareNote('Lien public copié dans le presse-papiers !');
    }
    setTimeout(() => setShareNote(''), 3000);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#040B1A] text-[#07142E] dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B1730]/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <RahimLogo size={36} />
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
              <Globe className="w-3 h-3" />
              Portail Public Web &amp; SEO
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleDark}
              aria-label="Changer le thème"
              className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>
            <button
              type="button"
              onClick={onEnterApp}
              className="min-h-[40px] px-4 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              Ouvrir l&apos;App
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Hero */}
        <section className="bg-[#07142E] text-white rounded-3xl p-6 sm:p-10 border border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="inline-flex items-center gap-1.5 text-xs font-mono text-[#60A5FA]">
              <Search className="w-3.5 h-3.5" />
              Indexé pour les moteurs de recherche · Côte d&apos;Ivoire &amp; UEMOA
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              RAHIM MONEY — Transferts, Crédit, Assurances &amp; Vente en ligne
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Envoyez de l&apos;argent en Côte d&apos;Ivoire et dans l&apos;espace UEMOA, demandez un crédit rapide de 5 000 à 815 000 FCFA, souscrivez une assurance complète et vendez ou achetez des produits vérifiés directement sur le web ou en application installable PWA.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={onEnterApp}
                className="min-h-[48px] px-6 rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-extrabold inline-flex items-center gap-2 transition-colors"
              >
                Accéder à l&apos;application / Créer un compte
                <ArrowRight className="w-4 h-4" />
              </button>
              <PWAInstallButton
                label="Télécharger (Web PWA)"
                className="min-h-[48px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              />
            </div>
          </div>

          <div className="lg:col-span-5 bg-white/5 border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex justify-center">
              <QrCodeSvg value={searchShowcaseUrl} size={136} label="Scanner la vitrine publique" />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-[#60A5FA]" />
                Lien public moteurs de recherche (Google / Bing) :
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={searchShowcaseUrl}
                  aria-label="Lien public moteurs de recherche"
                  className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-slate-900 border border-slate-700 font-mono text-[11px] text-white"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(searchShowcaseUrl, 'search')}
                  className="min-h-[38px] px-3 rounded-xl bg-[#0057FF] text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  {copiedSearchUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSearchUrl ? 'Copié' : 'Copier'}
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
                Lien d&apos;accès direct à l&apos;application :
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={webAccessUrl}
                  aria-label="Lien d'accès direct"
                  className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-slate-900 border border-slate-700 font-mono text-[11px] text-white"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(webAccessUrl, 'access')}
                  className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  {copiedAccessUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedAccessUrl ? 'Copié' : 'Copier'}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleShare(searchShowcaseUrl)}
              className="w-full min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Share2 className="w-4 h-4" />
              Partager ce lien public
            </button>
            {shareNote && <p className="text-xs text-emerald-400 text-center font-medium">{shareNote}</p>}
          </div>
        </section>

        {/* Services SEO Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <article className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#0057FF]/10 text-[#0057FF] flex items-center justify-center">
              <Banknote className="w-5 h-5" />
            </div>
            <h2 className="font-display text-base font-bold">Crédit de 5 000 à 815 000 FCFA</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Souscrivez un financement adapté en fournissant votre facture, pièce d&apos;identité et contacts WhatsApp/personnels pour une évaluation rapide.
            </p>
          </article>

          <article className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
              <Shield className="w-5 h-5" />
            </div>
            <h2 className="font-display text-base font-bold">Assurances Multi-Protections</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Accident de route (personne, véhicule, famille), assurance maison (maison basse, location, villa, manoir), risque naturel, scolaire et tout risque.
            </p>
          </article>

          <article className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <h2 className="font-display text-base font-bold">Vente &amp; Produits par Catégories</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Publiez vos articles avec photos, description et contact direct pour les acheteurs après contrôle qualité de l&apos;administration.
            </p>
          </article>
        </section>

        {/* Security & Support */}
        <section className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-display text-sm font-bold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Comptes protégés à vie &amp; Service Client officiel
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Validation par code 6 à 8 chiffres, empreinte digitale, déverrouillage photo et assistance directe 7j/7.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="https://wa.me/2250712629007"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp +225 0712629007
            </a>
            <a
              href="mailto:serviceclientramone1T@gmail.com"
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Mail className="w-4 h-4 text-[#0057FF]" />
              serviceclientramone1T@gmail.com
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
