import React, { useState } from 'react';
import {
  Check,
  X,
  Sparkles,
  ShieldCheck,
  Box,
  Layers,
  Loader2,
  AlertCircle,
  LogIn,
  Coins,
  Gift,
} from 'lucide-react';
import type { StoreProduct, WebUser, WebsiteRoute } from '../types';
import { RARITY_STYLE, storeApi } from '../storeApi';
import { emitEconomyUpdated, formatCoins } from '../economyApi';
import { StoreCosmeticPreview } from './StoreCosmeticPreview';

interface ProductDetailModalProps {
  product: StoreProduct;
  categoryLabel: string;
  user: WebUser | null;
  apiToken: string | null;
  coinBalance?: number | null;
  onClose: () => void;
  onClaimed: (updated: StoreProduct) => void;
  onRefreshEconomy?: () => void;
  onNavigate: (route: WebsiteRoute) => void;
  onRequireLogin: (productId: string) => void;
}

export function ProductDetailModal({
  product,
  categoryLabel,
  user,
  apiToken,
  coinBalance = null,
  onClose,
  onClaimed,
  onRefreshEconomy,
  onNavigate,
  onRequireLogin,
}: ProductDetailModalProps) {
  const [activeImage, setActiveImage] = useState<'3d' | string>('3d');
  const [claiming, setClaiming] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);

  const rarity = RARITY_STYLE[product.rarity] || RARITY_STYLE.RARE;
  const isOwned = Boolean(product.owned);
  const priceCoins = Math.max(0, Math.floor(Number(product.priceCoins) || 0));
  const isCoinItem = priceCoins > 0;
  const insufficientCoins = isCoinItem && typeof coinBalance === 'number' && coinBalance < priceCoins;

  const handleClaim = async () => {
    setFeedback(null);
    if (!user) {
      onRequireLogin(product.id);
      return;
    }
    if (isOwned) return;

    if (insufficientCoins) {
      setFeedback({
        type: 'warn',
        text: `موجودی شما (${formatCoins(coinBalance || 0)} سکه) برای خرید این آیتم کافی نیست. از صفحه دعوت دوستان می‌توانید KOMA Coin رایگان بگیرید.`,
      });
      return;
    }

    setClaiming(true);
    try {
      const res = await storeApi.claimProduct(product.id, user, apiToken);
      if (res.ok && res.data?.product) {
        onClaimed(res.data.product);
        if (isCoinItem) {
          onRefreshEconomy?.();
          emitEconomyUpdated();
        }
        setFeedback({
          type: 'ok',
          text:
            res.data.message ||
            (isCoinItem
              ? `${product.name} با ${formatCoins(priceCoins)} KOMA Coin خریداری و در انبار ثبت شد!`
              : `${product.name} با موفقیت به انبار حساب KOMA شما اضافه شد!`),
        });
      } else if (res.code === 'ALREADY_OWNED') {
        onClaimed({ ...product, owned: true });
        setFeedback({ type: 'ok', text: 'این آیتم قبلاً در انبار شما ثبت شده است.' });
      } else {
        setFeedback({ type: 'err', text: res.error || 'دریافت آیتم با خطا مواجه شد.' });
      }
    } finally {
      setClaiming(false);
    }
  };

  const gallery = Array.from(
    new Set([product.imageUrl, ...(product.galleryImages || [])].filter(Boolean))
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl border border-purple-500/25 bg-[#0C0B12] shadow-2xl shadow-purple-950/60">
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن"
          className="absolute top-4 left-4 z-10 w-9 h-9 rounded-full bg-black/60 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Interactive 3D / Media Stage */}
          <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-l border-white/[0.08] bg-[#08070C] flex flex-col">
            <div className="relative h-72 sm:h-96 lg:h-[420px] w-full">
              {activeImage === '3d' ? (
                <StoreCosmeticPreview product={product} interactive className="w-full h-full" />
              ) : (
                <img
                  src={activeImage}
                  alt={product.name}
                  className="w-full h-full object-contain bg-[#08070C]"
                  referrerPolicy="no-referrer"
                />
              )}

              <div className="pointer-events-none absolute top-4 right-4 flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide border ${rarity.text} ${rarity.border} ${rarity.bg}`}
                >
                  <Sparkles className="w-3 h-3" />
                  {rarity.label}
                </span>
                {product.modelFormat !== 'texture' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/65 border border-white/15 text-purple-200">
                    <Box className="w-3 h-3" />
                    {product.modelFormat === 'glb' || product.modelFormat === 'gltf'
                      ? `${product.modelFormat.toUpperCase()} 3D`
                      : '3D PREVIEW'}
                  </span>
                )}
              </div>

              {activeImage === '3d' && (
                <div className="pointer-events-none absolute bottom-3 inset-x-4 text-center text-[11px] text-slate-400">
                  برای چرخش ۳۶۰ درجه بکشید · اسکرول برای بزرگ‌نمایی
                </div>
              )}
            </div>

            {gallery.length > 0 && (
              <div className="p-3 border-t border-white/[0.06] flex items-center gap-2 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setActiveImage('3d')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer shrink-0 ${
                    activeImage === '3d'
                      ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                      : 'border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  پیش‌نمایش 3D
                </button>
                {gallery.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setActiveImage(url)}
                    className={`w-12 h-10 rounded-lg overflow-hidden border cursor-pointer shrink-0 ${
                      activeImage === url ? 'border-purple-500' : 'border-white/10 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={url} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Details & Claim Flow */}
          <div className="lg:col-span-5 p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs text-purple-300 font-medium">
                  <span>{categoryLabel}</span>
                  <span>·</span>
                  <span>{rarity.faLabel}</span>
                  {product.animated && (
                    <>
                      <span>·</span>
                      <span className="text-fuchsia-300">متحرک (Animated)</span>
                    </>
                  )}
                </div>
                <h2 className="text-2xl font-bold text-white leading-snug" dir="ltr">
                  {product.name}
                </h2>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed" dir="ltr">
                {product.description}
              </p>

              {/* Price Display — Free ($0) or KOMA Coin */}
              <div
                className={`flex items-center justify-between p-4 rounded-2xl border ${
                  isCoinItem
                    ? 'border-amber-500/30 bg-amber-500/[0.06]'
                    : 'border-purple-500/25 bg-purple-500/[0.06]'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="text-[11px] text-slate-400">قیمت این آیتم</div>
                  {isCoinItem ? (
                    <div className="flex items-center gap-2 text-amber-300 font-mono" dir="ltr">
                      <Coins className="w-5 h-5" />
                      <span className="text-2xl font-bold">{formatCoins(priceCoins)}</span>
                      <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30">
                        KOMA COIN
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-bold text-white font-mono" dir="ltr">
                        $0
                      </span>
                      <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                        FREE
                      </span>
                    </div>
                  )}
                  {isCoinItem && user && typeof coinBalance === 'number' && (
                    <div className={`text-[11px] pt-1 ${insufficientCoins ? 'text-rose-300' : 'text-slate-400'}`}>
                      موجودی شما: <span className="font-mono font-bold" dir="ltr">{formatCoins(coinBalance)}</span> KOMA Coin
                    </div>
                  )}
                </div>
                <div className="text-left text-[11px] text-slate-400">
                  <div>دریافت شده</div>
                  <div className="font-mono text-sm font-semibold text-purple-200 tabular-nums">
                    {product.claimCount.toLocaleString('en-US')}
                  </div>
                </div>
              </div>

              {/* Compatibility */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Layers className="w-3.5 h-3.5 text-purple-400" />
                  سازگاری و پشتیبانی
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(product.compatibility || ['KOMA Launcher', 'Forge 1.8.9 Mod']).map((compat) => (
                    <span
                      key={compat}
                      dir="ltr"
                      className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] text-slate-300"
                    >
                      {compat}
                    </span>
                  ))}
                </div>
              </div>

              {/* KOMA Account Identity Status */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#12101A] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">حساب متصل</span>
                  {!user ? (
                    <span className="text-amber-300 font-medium">نیاز به ورود به حساب KOMA</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {user.username} (KOMA Account)
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  پس از دریافت، به‌صورت خودکار در KOMA Launcher و KOMA Clothes همگام می‌شود.
                </div>
              </div>

              {feedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2 ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
                      : feedback.type === 'warn'
                        ? 'bg-amber-500/10 border border-amber-500/30 text-amber-200'
                        : 'bg-red-500/10 border border-red-500/30 text-red-200'
                  }`}
                >
                  {feedback.type === 'ok' ? (
                    <Check className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="space-y-2.5">
              {isOwned ? (
                <>
                  <button
                    type="button"
                    disabled
                    className="w-full py-3 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-200 text-sm font-bold inline-flex items-center justify-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    OWNED — در انبار شما موجود است
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate({ page: 'dashboard', tab: 'inventory' });
                    }}
                    className="w-full py-2.5 rounded-xl border border-purple-500/30 hover:bg-purple-500/10 text-xs font-semibold text-purple-200 cursor-pointer"
                  >
                    مشاهده در انبار من (My Inventory)
                  </button>
                </>
              ) : !user ? (
                <button
                  type="button"
                  onClick={() => onRequireLogin(product.id)}
                  className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  ورود به حساب KOMA برای دریافت
                </button>
              ) : insufficientCoins ? (
                <>
                  <button
                    type="button"
                    disabled
                    className="w-full py-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-sm font-bold inline-flex items-center justify-center gap-2 opacity-80"
                  >
                    <Coins className="w-4 h-4" />
                    موجودی کافی نیست ({formatCoins(priceCoins)} KOMA Coin)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate({ page: 'referral' });
                    }}
                    className="w-full py-2.5 rounded-xl bg-purple-600/20 border border-purple-400/40 hover:bg-purple-600/30 text-xs font-bold text-purple-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Gift className="w-4 h-4" />
                    دریافت سکه رایگان با دعوت دوستان
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={claiming}
                  onClick={handleClaim}
                  className={`w-full py-3 rounded-xl disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-all ${
                    isCoinItem
                      ? 'bg-gradient-to-l from-amber-500 to-purple-600 hover:from-amber-400 hover:to-purple-500 shadow-amber-900/30'
                      : 'bg-gradient-to-l from-purple-600 to-fuchsia-600 hover:from-purple-500 hover:to-fuchsia-500 shadow-purple-900/50'
                  }`}
                >
                  {claiming ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isCoinItem ? (
                    <Coins className="w-4 h-4" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {claiming
                    ? 'در حال ثبت در انبار...'
                    : isCoinItem
                      ? `خرید با ${formatCoins(priceCoins)} KOMA Coin`
                      : 'GET NOW — FREE ($0)'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
