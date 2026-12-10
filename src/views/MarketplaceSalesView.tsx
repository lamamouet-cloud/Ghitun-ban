import { useState } from 'react';
import {
  CheckCircle2,
  MessageCircle,
  Package,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteMyMarketplaceProduct,
  publishMarketplaceProduct,
} from '../services/coreData';
import { formatFCFA } from '../services/uemoa';
import { readAndResizeImageFile } from '../utils/imageFile';
import type {
  MarketplaceCategoryDoc,
  MarketplaceProductDoc,
  UserPrivateProfile,
} from '../types/rahim';

interface MarketplaceSalesViewProps {
  profile: UserPrivateProfile | null;
  categories: MarketplaceCategoryDoc[];
  products: MarketplaceProductDoc[];
  myProducts: MarketplaceProductDoc[];
}

function buildWhatsappUrl(rawPhone: string, title: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  const text = encodeURIComponent(
    `Bonjour, je suis intéressé par votre produit "${title}" sur RAHIM MONEY.`
  );
  return `https://wa.me/${digits}?text=${text}`;
}

export function MarketplaceSalesView({
  profile,
  categories,
  products,
  myProducts,
}: MarketplaceSalesViewProps) {
  const [tab, setTab] = useState<'browse' | 'sell'>('browse');
  const [activeCategory, setActiveCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [previewProduct, setPreviewProduct] = useState<MarketplaceProductDoc | null>(null);

  // Seller form
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'cat-electronics');
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [sellerPhone, setSellerPhone] = useState(profile?.phone || '');
  const [sellerWhatsapp, setSellerWhatsapp] = useState(profile?.phone || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const filteredProducts = products.filter((p) => {
    const matchCat = activeCategory === 'all' || p.categoryId === activeCategory;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.categoryName.toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  const handleAddImage = async (file: File | undefined) => {
    if (!file) return;
    if (images.length >= 3) {
      setError('Maximum 3 images par produit.');
      return;
    }
    setError('');
    try {
      const dataUrl = await readAndResizeImageFile(file, 960, 0.8);
      setImages((prev) => [...prev, dataUrl]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lecture image produit.');
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const numPrice = Number(price);
    if (!title.trim() || !description.trim() || !Number.isFinite(numPrice) || numPrice <= 0) {
      setError('Renseignez le nom du produit, un prix valide et une description.');
      return;
    }
    if (images.length === 0) {
      setError('Ajoutez au moins une photo du produit.');
      return;
    }
    if (!sellerPhone.trim() || !sellerWhatsapp.trim()) {
      setError('Indiquez votre numéro d’appel et votre numéro WhatsApp pour les acheteurs.');
      return;
    }

    setLoading(true);
    try {
      const res = await publishMarketplaceProduct({
        categoryId,
        title: title.trim(),
        price: numPrice,
        description: description.trim(),
        images,
        sellerPhone: sellerPhone.trim(),
        sellerWhatsapp: sellerWhatsapp.trim(),
      });
      setSuccess(
        `Annonce ${res.reference} enregistrée ! Elle sera visible dans le catalogue dès validation par l’administrateur.`
      );
      setTitle('');
      setPrice('');
      setDescription('');
      setImages([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur publication produit.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#0057FF]/10 text-[#0057FF] dark:text-[#60A5FA] flex items-center justify-center">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-extrabold text-[#07142E] dark:text-white">
              Vente & Boutique RAHIM MONEY
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Achetez ou vendez vos produits par catégorie avec contacts vendeurs directs — Annonces vérifiées par l’administration.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 rounded-2xl shrink-0">
          <button
            type="button"
            onClick={() => setTab('browse')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold whitespace-nowrap ${
              tab === 'browse'
                ? 'bg-[#0057FF] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Catalogue ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('sell')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'sell'
                ? 'bg-[#07142E] dark:bg-[#0057FF] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Vendre / Mes annonces ({myProducts.length})
          </button>
        </div>
      </div>

      {tab === 'browse' && (
        <div className="space-y-5">
          {/* Filtres & Recherche */}
          <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un produit, une marque, une catégorie..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold ${
                  activeCategory === 'all'
                    ? 'bg-[#0057FF] text-white'
                    : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                Toutes catégories
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                    activeCategory === cat.id
                      ? 'bg-[#0057FF] text-white'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Tag className="w-3 h-3" />
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-2">
              <Package className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-sm font-bold text-[#07142E] dark:text-white">
                Aucun produit validé dans cette catégorie pour l’instant.
              </p>
              <p className="text-xs text-slate-500">
                Soyez le premier à publier une annonce via l’onglet « Vendre / Mes annonces ».
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredProducts.map((p) => (
                <div
                  key={p.id}
                  className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => setPreviewProduct(p)}
                      className="w-full h-48 bg-slate-100 dark:bg-slate-900 overflow-hidden block relative group"
                    >
                      {p.images[0] ? (
                        <img
                          src={p.images[0]}
                          alt={p.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <Package className="w-8 h-8" />
                        </div>
                      )}
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#07142E]/85 text-white text-[11px] font-semibold">
                        {p.categoryName}
                      </span>
                    </button>

                    <div className="p-5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-base font-bold text-[#07142E] dark:text-white">
                          {p.title}
                        </h3>
                        <span className="font-mono text-sm font-extrabold text-[#0057FF] shrink-0 tabular-nums">
                          {formatFCFA(p.price)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-3 leading-relaxed">
                        {p.description}
                      </p>
                      <p className="text-[11px] text-slate-400 flex items-center gap-1 pt-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        Vendeur : <strong className="text-slate-600 dark:text-slate-300">{p.sellerName}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-2 flex gap-2">
                    <a
                      href={buildWhatsappUrl(p.sellerWhatsapp || p.sellerPhone, p.title)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <MessageCircle className="w-4 h-4" />
                      WhatsApp Vendeur
                    </a>
                    <a
                      href={`tel:${p.sellerPhone}`}
                      className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Phone className="w-4 h-4 text-[#0057FF]" />
                      Appeler
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'sell' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handlePublish}
            className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-[#07142E] dark:text-white">
              Mettre un produit en vente
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Votre annonce (images, description et contacts vendeur) sera examinée par un administrateur avant publication.
            </p>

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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Catégorie *
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Prix (FCFA) *
                </label>
                <input
                  type="number"
                  min={100}
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="Ex. 45000"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Nom du produit *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex. Smartphone Samsung A35, Robe wax, Moto..."
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Description détaillée *
              </label>
              <textarea
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="État, garantie, lieu de remise à Abidjan / intérieur, modalités..."
                className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Photos du produit (1 à 3 images) *
              </label>
              <div className="flex flex-wrap gap-3">
                {images.map((img, idx) => (
                  <div key={idx} className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                    <img src={img} alt={`Produit ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Retirer l'image"
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {images.length < 3 && (
                  <label className="w-20 h-20 rounded-xl border-2 border-dashed border-[#0057FF] bg-[#0057FF]/5 text-[#0057FF] flex flex-col items-center justify-center gap-1 cursor-pointer text-[11px] font-semibold">
                    <Upload className="w-4 h-4" />
                    <span>Ajouter</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleAddImage(e.target.files?.[0])}
                    />
                  </label>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Téléphone vendeur *
                </label>
                <input
                  type="tel"
                  required
                  value={sellerPhone}
                  onChange={(e) => setSellerPhone(e.target.value)}
                  placeholder="+225 07..."
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  WhatsApp acheteurs *
                </label>
                <input
                  type="tel"
                  required
                  value={sellerWhatsapp}
                  onChange={(e) => setSellerWhatsapp(e.target.value)}
                  placeholder="+225 07..."
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-bold disabled:opacity-50"
            >
              {loading ? 'Envoi pour validation...' : 'Soumettre mon produit à l’administrateur'}
            </button>
          </form>

          <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#07142E] dark:text-white">
              Mes produits soumis ({myProducts.length})
            </h2>
            {myProducts.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                Vous n’avez pas encore publié de produit.
              </p>
            ) : (
              <div className="space-y-3 max-h-[560px] overflow-y-auto">
                {myProducts.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-2 text-xs"
                  >
                    <div className="flex items-start gap-3">
                      {p.images[0] && (
                        <img
                          src={p.images[0]}
                          alt={p.title}
                          className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-bold text-[#07142E] dark:text-white truncate">
                            {p.title}
                          </p>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 ${
                              p.status === 'VALIDE'
                                ? 'bg-emerald-100 text-emerald-700'
                                : p.status === 'REFUSE'
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {p.status}
                          </span>
                        </div>
                        <p className="font-mono font-bold text-[#0057FF]">{formatFCFA(p.price)}</p>
                        <p className="text-slate-500 line-clamp-2">{p.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void deleteMyMarketplaceProduct(p.id)}
                        aria-label="Retirer l'annonce"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-500 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    {p.adminNotes && (
                      <p className="p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                        <strong>Note Admin :</strong> {p.adminNotes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal détail produit */}
      {previewProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B1A]/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-lg w-full bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-2xl">
            <div className="relative h-64 bg-slate-100 dark:bg-slate-900">
              {previewProduct.images[0] && (
                <img
                  src={previewProduct.images[0]}
                  alt={previewProduct.title}
                  className="w-full h-full object-cover"
                />
              )}
              <button
                type="button"
                onClick={() => setPreviewProduct(null)}
                aria-label="Fermer"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/70 text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {previewProduct.images.length > 1 && (
                <div className="flex gap-2">
                  {previewProduct.images.map((img, i) => (
                    <img
                      key={i}
                      src={img}
                      alt={`Vue ${i + 1}`}
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ))}
                </div>
              )}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold text-[#0057FF]">
                    {previewProduct.categoryName}
                  </span>
                  <h3 className="font-display text-lg font-extrabold text-[#07142E] dark:text-white">
                    {previewProduct.title}
                  </h3>
                </div>
                <span className="font-mono text-lg font-extrabold text-[#0057FF] tabular-nums">
                  {formatFCFA(previewProduct.price)}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {previewProduct.description}
              </p>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 text-xs space-y-1">
                <p>
                  <strong>Vendeur :</strong> {previewProduct.sellerName}
                </p>
                <p>
                  <strong>Téléphone :</strong> <span className="font-mono">{previewProduct.sellerPhone}</span> ·{' '}
                  <strong>WhatsApp :</strong> <span className="font-mono">{previewProduct.sellerWhatsapp}</span>
                </p>
              </div>
              <div className="flex gap-2">
                <a
                  href={buildWhatsappUrl(
                    previewProduct.sellerWhatsapp || previewProduct.sellerPhone,
                    previewProduct.title
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  Contacter sur WhatsApp
                </a>
                <a
                  href={`tel:${previewProduct.sellerPhone}`}
                  className="min-h-[44px] px-4 rounded-xl bg-[#0057FF] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <Phone className="w-4 h-4" />
                  Appeler
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
