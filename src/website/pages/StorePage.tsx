import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  Sparkles,
  Check,
  ShieldCheck,
  Box,
  ArrowLeft,
  SlidersHorizontal,
  Loader2,
  Package,
  Coins,
} from 'lucide-react';
import type {
  StoreCategory,
  StoreCategoryId,
  StoreProduct,
  StoreRarity,
  WebUser,
  WebsiteRoute,
} from '../types';
import { RARITY_STYLE, storeApi } from '../storeApi';
import { emitEconomyUpdated, formatCoins } from '../economyApi';
import { StoreCosmeticPreview } from '../components/StoreCosmeticPreview';
import { ProductDetailModal } from '../components/ProductDetailModal';

interface StorePageProps {
  user: WebUser | null;
  apiToken: string | null;
  coinBalance?: number | null;
  initialProductId?: string | null;
  onRefreshEconomy?: () => void;
  onNavigate: (route: WebsiteRoute) => void;
  onRequireLogin: (productId: string) => void;
}

const SORT_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'featured', label: 'پیشنهادی' },
  { id: 'popular', label: 'محبوب‌ترین' },
  { id: 'newest', label: 'جدیدترین' },
  { id: 'rarity', label: 'کمیاب‌ترین' },
  { id: 'name', label: 'نام (A–Z)' },
];

export function StorePage({
  user,
  apiToken,
  coinBalance = null,
  initialProductId,
  onRefreshEconomy,
  onNavigate,
  onRequireLogin,
}: StorePageProps) {
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<StoreCategoryId>('all');
  const [rarityFilter, setRarityFilter] = useState<StoreRarity | ''>('');
  const [sortBy, setSortBy] = useState('featured');
  const [search, setSearch] = useState('');

  const [activeProduct, setActiveProduct] = useState<StoreProduct | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(48);

  const loadCategories = useCallback(async () => {
    const res = await storeApi.getCategories();
    if (res.ok && Array.isArray(res.data)) {
      setCategories(res.data);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await storeApi.getProducts(
      {
        category: selectedCategory,
        rarity: rarityFilter || undefined,
        search,
        sort: sortBy,
      },
      user,
      apiToken
    );
    if (res.ok && Array.isArray(res.data)) {
      setProducts(res.data);
    } else {
      setError(res.error || 'خطا در بارگذاری محصولات فروشگاه.');
    }
    setLoading(false);
  }, [selectedCategory, rarityFilter, search, sortBy, user, apiToken]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    setVisibleCount(48);
    const timer = window.setTimeout(() => {
      void loadProducts();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadProducts]);

  // Open pending product after login return
  useEffect(() => {
    if (!initialProductId) return;
    const match = products.find((p) => p.id === initialProductId || p.slug === initialProductId);
    if (match) {
      setActiveProduct(match);
    } else {
      void storeApi.getProduct(initialProductId, user, apiToken).then((res) => {
        if (res.ok && res.data) setActiveProduct(res.data);
      });
    }
  }, [initialProductId, products, user, apiToken]);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4500);
  };

  const categoryMap = useMemo(() => {
    const map: Record<string, StoreCategory> = {};
    for (const c of categories) map[c.id] = c;
    return map;
  }, [categories]);

  const featuredProduct = useMemo(
    () => products.find((p) => p.featured) || products[0] || null,
    [products]
  );

  const handleProductUpdated = (updated: StoreProduct) => {
    setProducts((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
    setActiveProduct((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
  };

  const handleQuickClaim = async (e: React.MouseEvent, product: StoreProduct) => {
    e.stopPropagation();
    if (product.owned) {
      setActiveProduct(product);
      return;
    }
    if (!user) {
      onRequireLogin(product.id);
      return;
    }
    const priceCoins = Math.max(0, Math.floor(Number(product.priceCoins) || 0));
    if (priceCoins > 0 && typeof coinBalance === 'number' && coinBalance < priceCoins) {
      showToast('err', `موجودی کافی نیست! برای این آیتم به ${formatCoins(priceCoins)} KOMA Coin نیاز دارید.`);
      return;
    }
    setClaimingId(product.id);
    try {
      const res = await storeApi.claimProduct(product.id, user, apiToken);
      if (res.ok && res.data?.product) {
        handleProductUpdated(res.data.product);
        if (priceCoins > 0) {
          onRefreshEconomy?.();
          emitEconomyUpdated();
        }
        showToast(
          'ok',
          priceCoins > 0
            ? `${product.name} با ${formatCoins(priceCoins)} KOMA Coin خریداری و به انبار اضافه شد!`
            : `${product.name} با موفقیت به انبار حساب KOMA شما اضافه شد!`
        );
      } else if (res.code === 'ALREADY_OWNED') {
        handleProductUpdated({ ...product, owned: true });
      } else {
        showToast('err', res.error || 'خطا در دریافت آیتم.');
      }
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#07060B] relative">
      {/* Subtle Neon Violet Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-16 h-[420px] bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(147,51,234,0.22),transparent_70%)]"
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-6 left-6 z-50 px-4 py-3 rounded-2xl border text-xs font-medium shadow-2xl flex items-center gap-2 ${
            toast.type === 'ok'
              ? 'bg-[#0E1A16]/95 border-emerald-500/40 text-emerald-200'
              : 'bg-[#1D0E13]/95 border-red-500/40 text-red-200'
          }`}
        >
          {toast.type === 'ok' ? <Check className="w-4 h-4 text-emerald-400" /> : <Sparkles className="w-4 h-4 text-red-400" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Horizontal Category Rail (Inspired by reference marketplace layout) */}
      <div className="relative z-10 border-b border-white/[0.07] bg-[#0A0810]/85 backdrop-blur-md sticky top-16">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {categories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                  active
                    ? 'bg-gradient-to-l from-purple-600 to-violet-600 border-purple-400/50 text-white shadow-lg shadow-purple-900/40'
                    : 'bg-[#13101D] border-white/[0.08] text-slate-300 hover:text-white hover:border-purple-500/40'
                }`}
              >
                <span>{cat.faName}</span>
                {typeof cat.count === 'number' && cat.count > 0 && (
                  <span className={`mr-1.5 text-[10px] font-mono ${active ? 'text-purple-100' : 'text-slate-500'}`}>
                    {cat.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-8 space-y-10">
        {/* Featured Hero Banner */}
        <section className="relative rounded-3xl overflow-hidden border border-purple-500/25 bg-[linear-gradient(125deg,#190E2F_0%,#0B0812_52%,#210D33_100%)] shadow-2xl shadow-purple-950/35">
          <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-purple-600/25 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 right-10 w-72 h-72 rounded-full bg-fuchsia-600/15 blur-3xl pointer-events-none" />

          <div className="relative grid grid-cols-1 lg:grid-cols-12 items-center gap-6 p-6 sm:p-10">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/15 border border-purple-400/35 text-[11px] font-semibold text-purple-200">
                <Sparkles className="w-3.5 h-3.5 text-fuchsia-300" />
                KOMA Store · آیتم‌های رایگان و قابل خرید با KOMA Coin
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-white leading-tight">
                فروشگاه لوازم تزئینی <span className="koma-brand-wordmark text-purple-400">KOMA</span>
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                بال‌ها، شنل‌های متحرک، عینک‌های سه‌بعدی، کلاه‌ها و همراهان سه‌بعدی را به‌صورت رایگان یا با <strong>KOMA Coin</strong> (قابل دریافت از سیستم دعوت دوستان) تهیه کنید و به‌محض ورود به KOMA Launcher در بخش Clothes تجهیز کنید.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!user ? (
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'auth', mode: 'login' })}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs sm:text-sm font-bold text-white cursor-pointer transition-colors"
                  >
                    ورود به حساب KOMA
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs font-semibold text-emerald-200">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>حساب KOMA فعال: {user.username}</span>
                  </div>
                )}

                {user && (
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'dashboard', tab: 'wallet' })}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-xs sm:text-sm font-bold text-amber-300 cursor-pointer font-mono tabular-nums"
                    dir="ltr"
                  >
                    <Coins className="w-4 h-4" />
                    <span>{coinBalance !== null ? `${formatCoins(coinBalance)} COIN` : 'WALLET'}</span>
                  </button>
                )}

                {user && (
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'dashboard', tab: 'inventory' })}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs sm:text-sm font-semibold text-slate-100 cursor-pointer"
                  >
                    <Package className="w-4 h-4 text-purple-300" />
                    انبار من (My Inventory)
                  </button>
                )}
              </div>
            </div>

            {featuredProduct && (
              <div className="lg:col-span-5">
                <button
                  type="button"
                  onClick={() => setActiveProduct(featuredProduct)}
                  className="w-full text-right rounded-2xl border border-purple-400/25 bg-[#09080E]/80 overflow-hidden group cursor-pointer hover:border-purple-400/60 transition-all"
                >
                  <StoreCosmeticPreview product={featuredProduct} className="w-full h-44 sm:h-52" />
                  <div className="p-4 flex items-center justify-between gap-3 border-t border-white/[0.07]">
                    <div className="min-w-0">
                      <div className="text-[11px] text-fuchsia-300 font-semibold">پیشنهاد ویژه</div>
                      <div className="text-sm font-bold text-white truncate" dir="ltr">
                        {featuredProduct.name}
                      </div>
                    </div>
                    {(featuredProduct.priceCoins || 0) > 0 ? (
                      <span
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs font-bold text-amber-300 font-mono shrink-0"
                        dir="ltr"
                      >
                        <Coins className="w-3.5 h-3.5" />
                        {formatCoins(featuredProduct.priceCoins || 0)}
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-lg bg-purple-600/25 border border-purple-400/40 text-xs font-bold text-purple-200 font-mono shrink-0">
                        $0 FREE
                      </span>
                    )}
                  </div>
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Search, Rarity Filter & Sort Toolbar */}
        <section className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو در نام، دسته‌بندی یا ویژگی..."
              className="w-full pr-10 pl-4 py-2.5 rounded-xl bg-[#100E18] border border-white/[0.09] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#100E18] border border-white/[0.09]">
              <SlidersHorizontal className="w-3.5 h-3.5 text-purple-400" />
              <select
                value={rarityFilter}
                onChange={(e) => setRarityFilter(e.target.value as StoreRarity | '')}
                aria-label="فیلتر کمیابی"
                className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="" className="bg-[#100E18]">همه درجات (Rarity)</option>
                <option value="COMMON" className="bg-[#100E18]">Common</option>
                <option value="RARE" className="bg-[#100E18]">Rare</option>
                <option value="EPIC" className="bg-[#100E18]">Epic</option>
                <option value="LEGENDARY" className="bg-[#100E18]">Legendary</option>
                <option value="MYTHIC" className="bg-[#100E18]">Mythic</option>
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#100E18] border border-white/[0.09]">
              <span className="text-[11px] text-slate-400">مرتب‌سازی:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="مرتب‌سازی محصولات"
                className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#100E18]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Product Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-white">
              {categoryMap[selectedCategory]?.faName || 'محصولات فروشگاه'}
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              {products.length} آیتم
            </span>
          </div>

          {error && (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-80 rounded-2xl border border-white/[0.06] bg-[#100E18] animate-pulse"
                />
              ))}
            </div>
          ) : products.length === 0 ? (
            selectedCategory === 'all' && !rarityFilter && !search.trim() ? (
              <div className="rounded-2xl border border-purple-500/20 bg-[#100E18] py-16 px-6 text-center space-y-2.5">
                <Package className="w-10 h-10 text-purple-400/70 mx-auto" />
                <p className="text-base font-bold text-white">هنوز کاسمتیکی در فروشگاه منتشر نشده است</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  همه آیتم‌های پیش‌فرض حذف شده‌اند. مدیر می‌تواند مدل‌های سه‌بعدی (JSON ماینکرفت، GLB/GLTF و تکسچرهای PNG) را از بخش «پنل مدیریت ← فروشگاه» آپلود کند.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/[0.08] bg-[#100E18] py-16 text-center space-y-2">
                <p className="text-sm font-semibold text-white">آیتمی با این فیلتر پیدا نشد</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setRarityFilter('');
                    setSearch('');
                  }}
                  className="text-xs text-purple-400 hover:text-purple-300 cursor-pointer"
                >
                  پاک کردن فیلترها
                </button>
              </div>
            )
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {products.slice(0, visibleCount).map((product) => {
                const rarity = RARITY_STYLE[product.rarity] || RARITY_STYLE.RARE;
                const isOwned = Boolean(product.owned);
                const isClaiming = claimingId === product.id;

                return (
                  <article
                    key={product.id}
                    onClick={() => setActiveProduct(product)}
                    className={`group rounded-2xl border bg-[#0E0C15] overflow-hidden cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-purple-950/50 flex flex-col ${
                      isOwned
                        ? 'border-emerald-500/35 hover:border-emerald-400/60'
                        : 'border-white/[0.08] hover:border-purple-500/50'
                    }`}
                  >
                    {/* Preview Stage */}
                    <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-white/[0.06]">
                      <StoreCosmeticPreview product={product} className="w-full h-full" />

                      <div className="absolute top-3 right-3 flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider border backdrop-blur-sm ${rarity.text} ${rarity.border} ${rarity.bg}`}
                        >
                          {rarity.label}
                        </span>
                      </div>

                      <div className="absolute top-3 left-3 flex items-center gap-1.5">
                        {product.modelFormat !== 'texture' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-black/70 border border-white/15 text-purple-200 backdrop-blur-sm">
                            <Box className="w-3 h-3" />
                            3D
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-4 flex flex-col justify-between gap-4 flex-1">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3
                            className="text-sm font-bold text-white group-hover:text-purple-200 transition-colors truncate"
                            dir="ltr"
                          >
                            {product.name}
                          </h3>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>{categoryMap[product.category]?.name || product.category}</span>
                          {product.animated && <span className="text-fuchsia-300">Animated</span>}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                        {(product.priceCoins || 0) > 0 ? (
                          <div className="flex items-center gap-1 text-amber-300 font-mono font-extrabold text-xs" dir="ltr">
                            <Coins className="w-3.5 h-3.5 shrink-0" />
                            <span>{formatCoins(product.priceCoins || 0)}</span>
                            <span className="text-[10px] font-semibold text-amber-200/80">COIN</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-extrabold text-white font-mono" dir="ltr">
                              $0
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                              FREE
                            </span>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={isClaiming}
                          onClick={(e) => handleQuickClaim(e, product)}
                          className={`px-3.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                            isOwned
                              ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25'
                              : (product.priceCoins || 0) > 0
                                ? 'bg-amber-500/20 border border-amber-500/45 text-amber-200 hover:bg-amber-500/30'
                                : 'bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-900/40'
                          }`}
                        >
                          {isClaiming ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isOwned ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              OWNED
                            </>
                          ) : (product.priceCoins || 0) > 0 ? (
                            'خرید با سکه'
                          ) : (
                            'GET NOW'
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
              </div>
              {products.length > visibleCount && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 48)}
                    className="px-6 py-2.5 rounded-xl border border-purple-500/40 bg-purple-600/15 hover:bg-purple-600/25 text-xs font-bold text-purple-200 cursor-pointer transition-colors"
                  >
                    نمایش بیشتر ({products.length - visibleCount} آیتم باقی‌مانده)
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Product Details Modal */}
      {activeProduct && (
        <ProductDetailModal
          product={activeProduct}
          categoryLabel={categoryMap[activeProduct.category]?.faName || activeProduct.category}
          user={user}
          apiToken={apiToken}
          coinBalance={coinBalance}
          onClose={() => setActiveProduct(null)}
          onClaimed={handleProductUpdated}
          onRefreshEconomy={onRefreshEconomy}
          onNavigate={onNavigate}
          onRequireLogin={(id) => {
            setActiveProduct(null);
            onRequireLogin(id);
          }}
        />
      )}
    </div>
  );
}
