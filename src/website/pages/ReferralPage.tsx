import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  Gift,
  Link2,
  Loader2,
  Share2,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Users,
  Wallet,
  AlertCircle,
} from 'lucide-react';
import {
  economyApi,
  formatCoins,
  REFERRAL_STATUS_STYLE,
  emitEconomyUpdated,
} from '../economyApi';
import type { ReferralMeResponse, WebUser, WebsiteRoute } from '../types';

interface ReferralPageProps {
  user: WebUser | null;
  apiToken: string | null;
  coinBalance: number | null;
  onRefreshEconomy: () => void;
  onNavigate: (route: WebsiteRoute) => void;
}

export function ReferralPage({
  user,
  apiToken,
  coinBalance,
  onRefreshEconomy,
  onNavigate,
}: ReferralPageProps) {
  const [data, setData] = useState<ReferralMeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState<'link' | 'code' | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [applyingCode, setApplyingCode] = useState(false);
  const [applyMsg, setApplyMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadReferral = useCallback(async () => {
    if (!user) {
      setData(null);
      return;
    }
    setLoading(true);
    setError('');
    const res = await economyApi.getReferralMe(user, apiToken);
    if (res.ok && res.data) {
      setData(res.data);
    } else {
      setError(res.error || 'خطا در دریافت اطلاعات سیستم دعوت.');
    }
    setLoading(false);
  }, [user, apiToken]);

  useEffect(() => {
    void loadReferral();
  }, [loadReferral]);

  const handleCopy = async (value: string, key: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShare = async () => {
    if (!data) return;
    const shareText = `با لینک دعوت من وارد KOMA Launcher شو و هر دوی ما KOMA Coin هدیه بگیریم: ${data.link}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'دعوت به KOMA Launcher',
          text: shareText,
          url: data.link,
        });
        return;
      } catch {
        // user canceled or unsupported, fall back to copy
      }
    }
    await handleCopy(data.link, 'link');
  };

  const handleApplyManualCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !manualCode.trim()) return;
    setApplyingCode(true);
    setApplyMsg(null);
    const res = await economyApi.attributeReferral(manualCode.trim(), user, apiToken);
    if (res.ok && res.data) {
      setApplyMsg({ type: 'ok', text: res.data.message || 'کد دعوت با موفقیت ثبت شد.' });
      setManualCode('');
      await loadReferral();
      onRefreshEconomy();
      emitEconomyUpdated();
    } else {
      setApplyMsg({ type: 'err', text: res.error || 'ثبت کد دعوت ناموفق بود.' });
    }
    setApplyingCode(false);
  };

  if (!user) {
    return (
      <div className="min-h-[70vh] max-w-4xl mx-auto px-5 sm:px-8 py-16 flex items-center justify-center">
        <div className="w-full rounded-3xl border border-purple-500/25 bg-[linear-gradient(135deg,#170E2A_0%,#0B0912_55%,#1D0D2E_100%)] p-8 sm:p-12 text-center space-y-6 shadow-2xl shadow-purple-950/40">
          <div className="w-16 h-16 rounded-2xl border border-purple-400/40 bg-purple-600/20 flex items-center justify-center mx-auto">
            <Gift className="w-8 h-8 text-purple-300" />
          </div>
          <div className="space-y-2.5 max-w-xl mx-auto">
            <h1 className="text-3xl sm:text-4xl font-extrabold text-white">
              سیستم دعوت <span className="text-purple-400">KOMA Referral</span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              لینک دعوت اختصاصی خود را بسازید، با دوستانتان به اشتراک بگذارید و پس از ثبت‌نام موفق، هر دو نفر <strong>KOMA Coin</strong> هدیه بگیرید تا در فروشگاه KOMA خرج کنید.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'auth', mode: 'register' })}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-bold text-white cursor-pointer transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              ساخت حساب و دریافت لینک دعوت
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'auth', mode: 'login' })}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-sm font-semibold text-slate-100 cursor-pointer"
            >
              ورود به حساب KOMA
            </button>
          </div>
        </div>
      </div>
    );
  }

  const inviterReward = data?.settings.inviterReward ?? 50;
  const inviteeReward = data?.settings.inviteeReward ?? 25;
  const referralEnabled = data?.settings.referralEnabled ?? true;

  return (
    <div className="min-h-screen bg-[#07060B] relative">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-16 h-[380px] bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(147,51,234,0.20),transparent_70%)]"
      />

      <div className="relative z-10 max-w-6xl mx-auto px-5 sm:px-8 py-12 space-y-8">
        {/* Hero Header */}
        <section className="rounded-3xl border border-purple-500/25 bg-[linear-gradient(125deg,#190E2F_0%,#0B0812_52%,#210D33_100%)] p-6 sm:p-10 shadow-2xl shadow-purple-950/35">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/15 border border-purple-400/35 text-[11px] font-semibold text-purple-200">
                <Sparkles className="w-3.5 h-3.5 text-fuchsia-300" />
                KOMA Referral &amp; Coin Economy
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-white">
                دوستانت را دعوت کن، <span className="text-purple-400">KOMA Coin</span> بگیر
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                به‌ازای هر دعوت موفق، <strong className="text-amber-300">{formatCoins(inviterReward)} سکه</strong> به حساب شما و{' '}
                <strong className="text-emerald-300">{formatCoins(inviteeReward)} سکه</strong> به حساب دوست شما واریز می‌شود.
              </p>
            </div>

            <div className="rounded-2xl border border-amber-500/30 bg-[#0D0A14]/90 px-5 py-4 flex items-center gap-4 shrink-0">
              <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center">
                <Coins className="w-6 h-6 text-amber-300" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400">موجودی فعلی کیف پول</div>
                <div className="text-2xl font-extrabold text-amber-300 font-mono tabular-nums" dir="ltr">
                  {coinBalance !== null ? formatCoins(coinBalance) : '—'}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'dashboard', tab: 'wallet' })}
                  className="text-[11px] text-purple-300 hover:text-purple-200 inline-flex items-center gap-1 mt-0.5 cursor-pointer"
                >
                  <Wallet className="w-3 h-3" />
                  تاریخچه تراکنش‌ها
                </button>
              </div>
            </div>
          </div>
        </section>

        {!referralEnabled && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-5 py-4 flex items-start gap-3 text-xs text-amber-200">
            <ShieldAlert className="w-5 h-5 shrink-0 text-amber-300 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">سیستم دعوت دوستان موقتاً غیرفعال است.</p>
              <p className="text-amber-200/80">
                در حال حاضر ثبت دعوت جدید انجام نمی‌شود، اما سوابق و سکه‌های قبلی شما کاملاً محفوظ هستند.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-5 py-4 flex items-start gap-3 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {loading && !data ? (
          <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-purple-400" />
            در حال بارگذاری اطلاعات دعوت...
          </div>
        ) : data ? (
          <>
            {/* Referral Link & Code Card */}
            <section className="rounded-2xl border border-purple-500/20 bg-[#100E18] p-6 space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                <div className="lg:col-span-8 space-y-2">
                  <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-purple-400" />
                    لینک دعوت اختصاصی شما
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      readOnly
                      value={data.link}
                      dir="ltr"
                      className="flex-1 px-4 py-3 rounded-xl bg-[#08070C] border border-white/10 text-xs font-mono text-purple-200 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopy(data.link, 'link')}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer shrink-0 transition-colors"
                    >
                      {copiedKey === 'link' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      {copiedKey === 'link' ? 'کپی شد!' : 'کپی لینک'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShare()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-xs font-bold text-purple-200 cursor-pointer shrink-0 transition-colors"
                    >
                      <Share2 className="w-4 h-4" />
                      اشتراک‌گذاری
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-4 space-y-2">
                  <label className="text-xs font-semibold text-slate-300">کد دعوت شما</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={data.code}
                      dir="ltr"
                      className="flex-1 px-4 py-3 rounded-xl bg-[#08070C] border border-white/10 text-xs font-mono font-bold tracking-wider text-center text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopy(data.code, 'code')}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-slate-200 cursor-pointer shrink-0"
                    >
                      {copiedKey === 'code' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                      کپی
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* KPI Stats */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'دعوت‌های موفق', value: data.stats.completed, color: 'text-emerald-300', border: 'border-emerald-500/20' },
                { label: 'در انتظار تکمیل', value: data.stats.pending, color: 'text-sky-300', border: 'border-sky-500/20' },
                { label: 'مشکوک / بررسی دستی', value: data.stats.flagged, color: 'text-amber-300', border: 'border-amber-500/20' },
                { label: 'مجموع سکه کسب‌شده', value: `${formatCoins(data.stats.totalRewardsEarned)}`, color: 'text-purple-300', border: 'border-purple-500/25' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className={`rounded-2xl border ${stat.border} bg-[#100E18] p-5 space-y-1.5`}
                >
                  <div className="text-xs text-slate-400">{stat.label}</div>
                  <div className={`text-2xl sm:text-3xl font-extrabold font-mono tabular-nums ${stat.color}`}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </section>

            {/* Invited By Banner OR Apply Referral Code */}
            {data.invitedBy ? (
              <section className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-emerald-300">
                    شما با دعوت کاربر «{data.invitedBy.inviterUsername}» عضو شده‌اید
                  </div>
                  <div className="text-[11px] text-slate-300">
                    پاداش عضویت: {formatCoins(data.invitedBy.rewardAmount)} KOMA Coin
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border w-fit ${
                    REFERRAL_STATUS_STYLE[data.invitedBy.status].className
                  }`}
                >
                  {REFERRAL_STATUS_STYLE[data.invitedBy.status].label}
                </span>
              </section>
            ) : (
              referralEnabled && (
                <form
                  onSubmit={handleApplyManualCode}
                  className="rounded-2xl border border-white/[0.08] bg-[#100E18] p-5 flex flex-col sm:flex-row sm:items-end gap-3"
                >
                  <div className="flex-1 space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300">
                      آیا با کد دعوت یکی از دوستانتان آمده‌اید؟
                    </label>
                    <input
                      type="text"
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                      placeholder="مثال: KOMA-12AB34CD"
                      dir="ltr"
                      className="w-full px-4 py-2.5 rounded-xl bg-[#08070C] border border-white/10 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={applyingCode || !manualCode.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer shrink-0"
                  >
                    {applyingCode && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    ثبت کد دعوت
                  </button>
                  {applyMsg && (
                    <p
                      className={`text-xs sm:w-full ${
                        applyMsg.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {applyMsg.text}
                    </p>
                  )}
                </form>
              )
            )}

            {/* How It Works */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  step: '۱',
                  title: 'لینک اختصاصی را بفرست',
                  desc: 'لینک یا کد دعوت خود را برای دوستانت در دیسکورد، تلگرام یا شبکه‌های اجتماعی ارسال کن.',
                },
                {
                  step: '۲',
                  title: 'دوستت حساب KOMA بسازد',
                  desc: 'با ورود از لینک دعوت و ساخت حساب جدید، ارتباط دعوت در سرور ثبت و بررسی امنیتی می‌شود.',
                },
                {
                  step: '۳',
                  title: 'هر دو سکه هدیه بگیرید',
                  desc: `پس از تایید سرور، ${formatCoins(inviterReward)} سکه به شما و ${formatCoins(inviteeReward)} سکه به دوستتان واریز می‌شود.`,
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="rounded-2xl border border-white/[0.08] bg-[#100E18] p-5 space-y-2"
                >
                  <div className="w-8 h-8 rounded-lg bg-purple-600/20 border border-purple-500/35 text-purple-200 text-sm font-bold flex items-center justify-center">
                    {item.step}
                  </div>
                  <h3 className="text-sm font-bold text-white">{item.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </section>

            {/* Referral History Table */}
            <section className="rounded-2xl border border-white/[0.08] bg-[#100E18] overflow-hidden">
              <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-purple-400" />
                  تاریخچه دعوت‌های شما ({data.referrals.length})
                </h2>
              </div>

              {data.referrals.length === 0 ? (
                <div className="py-12 px-6 text-center text-xs text-slate-400 space-y-1">
                  <p className="font-semibold text-slate-200">هنوز کسی با لینک دعوت شما ثبت‌نام نکرده است</p>
                  <p>لینک بالا را کپی کن و برای اولین دوستت بفرست.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-[#0B0A11] text-slate-400 border-b border-white/[0.06]">
                      <tr>
                        <th className="py-3 px-5 font-semibold">کاربر دعوت‌شده</th>
                        <th className="py-3 px-5 font-semibold">وضعیت</th>
                        <th className="py-3 px-5 font-semibold">پاداش شما</th>
                        <th className="py-3 px-5 font-semibold">تاریخ ثبت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {data.referrals.map((ref) => {
                        const st = REFERRAL_STATUS_STYLE[ref.status] || REFERRAL_STATUS_STYLE.PENDING;
                        return (
                          <tr key={ref.id} className="hover:bg-white/[0.02]">
                            <td className="py-3.5 px-5 font-semibold text-white">{ref.inviteeUsername}</td>
                            <td className="py-3.5 px-5">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${st.className}`}
                              >
                                {st.label}
                              </span>
                            </td>
                            <td className="py-3.5 px-5 font-mono text-amber-300 tabular-nums" dir="ltr">
                              +{formatCoins(ref.inviterReward)}
                            </td>
                            <td className="py-3.5 px-5 text-slate-400 font-mono tabular-nums" dir="ltr">
                              {ref.createdAt.slice(0, 10)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
