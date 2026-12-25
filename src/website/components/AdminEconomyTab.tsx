import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Coins,
  Loader2,
  RefreshCw,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import {
  economyApi,
  emitEconomyUpdated,
  formatCoins,
  REFERRAL_STATUS_STYLE,
  TX_TYPE_LABELS,
} from '../economyApi';
import type {
  AdminEconomyOverview,
  CoinTransaction,
  CoinTransactionType,
  ReferralEntry,
  WebUser,
} from '../types';

interface AdminEconomyTabProps {
  currentUser: WebUser;
  apiToken: string | null;
}

const TX_FILTER_OPTIONS: Array<{ id: '' | CoinTransactionType; label: string }> = [
  { id: '', label: 'همه تراکنش‌ها' },
  { id: 'REFERRAL_INVITER_REWARD', label: 'پاداش دعوت‌کننده' },
  { id: 'REFERRAL_INVITEE_REWARD', label: 'پاداش دعوت‌شونده' },
  { id: 'PURCHASE', label: 'خرید فروشگاه' },
  { id: 'PURCHASE_REFUND', label: 'بازگشت وجه' },
  { id: 'ADMIN_CREDIT', label: 'افزایش دستی' },
  { id: 'ADMIN_DEBIT', label: 'کاهش دستی' },
];

export function AdminEconomyTab({ currentUser, apiToken }: AdminEconomyTabProps) {
  const [overview, setOverview] = useState<AdminEconomyOverview | null>(null);
  const [referrals, setReferrals] = useState<ReferralEntry[]>([]);
  const [transactions, setTransactions] = useState<CoinTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Settings form
  const [referralEnabled, setReferralEnabled] = useState(true);
  const [inviterReward, setInviterReward] = useState('50');
  const [inviteeReward, setInviteeReward] = useState('25');
  const [maxPerIp, setMaxPerIp] = useState('5');
  const [requireReviewOnFlag, setRequireReviewOnFlag] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  // Manual coin adjustment form
  const [adjUserId, setAdjUserId] = useState('');
  const [adjUsername, setAdjUsername] = useState('');
  const [adjDelta, setAdjDelta] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  // Filters
  const [refStatusFilter, setRefStatusFilter] = useState('');
  const [txUserFilter, setTxUserFilter] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('');
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [ovRes, refRes, txRes] = await Promise.all([
      economyApi.adminGetOverview(currentUser, apiToken),
      economyApi.adminGetReferrals(refStatusFilter, currentUser, apiToken),
      economyApi.adminGetTransactions(
        { userId: txUserFilter, type: txTypeFilter },
        currentUser,
        apiToken
      ),
    ]);

    if (ovRes.ok && ovRes.data) {
      setOverview(ovRes.data);
      const s = ovRes.data.settings;
      setReferralEnabled(s.referralEnabled);
      setInviterReward(String(s.inviterReward));
      setInviteeReward(String(s.inviteeReward));
      setMaxPerIp(String(s.maxReferralsPerIpPerDay));
      setRequireReviewOnFlag(s.requireManualReviewOnFlag);
    } else if (!ovRes.ok) {
      setMsg({ type: 'err', text: ovRes.error || 'خطا در دریافت آمار اقتصاد و دعوت.' });
    }
    if (refRes.ok && refRes.data?.items) setReferrals(refRes.data.items);
    if (txRes.ok && txRes.data?.items) setTransactions(txRes.data.items);
    setLoading(false);
  }, [currentUser, apiToken, refStatusFilter, txUserFilter, txTypeFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSavingSettings(true);
    const res = await economyApi.adminUpdateSettings(
      {
        referralEnabled,
        inviterReward: Number(inviterReward),
        inviteeReward: Number(inviteeReward),
        maxReferralsPerIpPerDay: Number(maxPerIp),
        requireManualReviewOnFlag: requireReviewOnFlag,
      },
      currentUser,
      apiToken
    );
    if (res.ok) {
      setMsg({ type: 'ok', text: 'تنظیمات سیستم دعوت و پاداش با موفقیت ذخیره شد.' });
      await loadAll();
    } else {
      setMsg({ type: 'err', text: res.error || 'خطا در ذخیره تنظیمات.' });
    }
    setSavingSettings(false);
  };

  const handleAdjustCoins = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const delta = Math.trunc(Number(adjDelta));
    if (!adjUserId.trim()) {
      setMsg({ type: 'err', text: 'شناسه کاربر (userId) الزامی است.' });
      return;
    }
    if (!Number.isFinite(delta) || delta === 0) {
      setMsg({ type: 'err', text: 'مقدار تغییر سکه باید عددی غیرصفر باشد (مثلاً 100 یا -50).' });
      return;
    }
    if (adjReason.trim().length < 3) {
      setMsg({ type: 'err', text: 'ثبت دلیل تغییر موجودی (حداقل ۳ کاراکتر) الزامی است.' });
      return;
    }
    setAdjusting(true);
    const res = await economyApi.adminAdjustCoins(
      {
        userId: adjUserId.trim(),
        username: adjUsername.trim() || undefined,
        delta,
        reason: adjReason.trim(),
      },
      currentUser,
      apiToken
    );
    if (res.ok && res.data?.wallet) {
      setMsg({
        type: 'ok',
        text: `موجودی کاربر ${res.data.wallet.username} به‌روزرسانی شد (موجودی جدید: ${formatCoins(
          res.data.wallet.balance
        )} سکه).`,
      });
      setAdjDelta('');
      setAdjReason('');
      emitEconomyUpdated();
      await loadAll();
    } else {
      setMsg({ type: 'err', text: res.error || 'تغییر موجودی ناموفق بود.' });
    }
    setAdjusting(false);
  };

  const handleReviewReferral = async (referralId: string, action: 'APPROVE' | 'REJECT') => {
    setMsg(null);
    setReviewBusyId(referralId);
    const res = await economyApi.adminReviewReferral(
      referralId,
      action,
      action === 'REJECT' ? 'رد شده توسط مدیر در پنل امنیت' : undefined,
      currentUser,
      apiToken
    );
    if (res.ok) {
      setMsg({
        type: 'ok',
        text:
          action === 'APPROVE'
            ? 'دعوت تایید شد و پاداش هر دو کاربر با موفقیت واریز گردید.'
            : 'دعوت رد شد و هیچ پاداشی پرداخت نشد.',
      });
      emitEconomyUpdated();
      await loadAll();
    } else {
      setMsg({ type: 'err', text: res.error || 'بررسی دعوت ناموفق بود.' });
    }
    setReviewBusyId(null);
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Coins className="w-5 h-5 text-amber-300" />
            مدیریت اقتصاد KOMA Coin و سیستم دعوت
          </h2>
          <p className="text-xs text-slate-400">
            کنترل نرخ پاداش، بررسی دعوت‌های مشکوک، تنظیم دستی موجودی کاربران و مشاهده دفترکل تراکنش‌ها.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 hover:bg-white/[0.06] text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          بروزرسانی آمار
        </button>
      </div>

      {msg && (
        <div
          className={`rounded-xl px-4 py-3 text-xs ${
            msg.type === 'ok'
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border border-rose-500/30 text-rose-200'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* KPI Strip */}
      {overview && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { label: 'سکه توزیع‌شده', value: formatCoins(overview.totals.totalCoinsDistributed), color: 'text-emerald-300' },
            { label: 'سکه خرج‌شده', value: formatCoins(overview.totals.totalCoinsSpent), color: 'text-rose-300' },
            { label: 'موجودی در گردش', value: formatCoins(overview.totals.circulatingSupply), color: 'text-amber-300' },
            { label: 'دعوت‌های موفق', value: `${overview.totals.completedReferrals} / ${overview.totals.totalReferrals}`, color: 'text-purple-300' },
            { label: 'هشدارهای مشکوک', value: String(overview.totals.suspiciousCount), color: overview.totals.suspiciousCount > 0 ? 'text-amber-300' : 'text-slate-300' },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="rounded-2xl border border-white/[0.08] bg-[#111119] p-4 space-y-1"
            >
              <div className="text-[11px] text-slate-400">{kpi.label}</div>
              <div className={`text-xl font-extrabold font-mono tabular-nums ${kpi.color}`} dir="ltr">
                {kpi.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Suspicious Flags Panel */}
      {overview && overview.suspiciousFlags.length > 0 && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
            <ShieldAlert className="w-4 h-4 text-amber-300" />
            موارد مشکوک و هشدارهای امنیتی ({overview.suspiciousFlags.length})
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {overview.suspiciousFlags.map((flag) => (
              <div
                key={flag.id}
                className="rounded-xl border border-amber-500/20 bg-[#0C0A12]/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="font-semibold text-white">{flag.subject}</span>
                  <span className="text-slate-400">— {flag.detail}</span>
                </div>
                <span className="text-[11px] font-mono text-slate-500" dir="ltr">
                  {flag.createdAt.slice(0, 16).replace('T', ' ')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Settings + Manual Adjustment Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <SlidersHorizontal className="w-4 h-4 text-purple-400" />
            تنظیمات سیستم دعوت و ضدتقلب
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0B11] px-4 py-3 cursor-pointer">
            <span className="text-xs font-semibold text-slate-200">فعال بودن سیستم دعوت (KOMA Referral)</span>
            <input
              type="checkbox"
              checked={referralEnabled}
              onChange={(e) => setReferralEnabled(e.target.checked)}
              className="accent-purple-500 w-4 h-4"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5">
              <span className="text-[11px] text-slate-400">پاداش دعوت‌کننده (سکه)</span>
              <input
                type="number"
                min={0}
                max={100000}
                value={inviterReward}
                onChange={(e) => setInviterReward(e.target.value)}
                dir="ltr"
                className={inputClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[11px] text-slate-400">پاداش دعوت‌شونده (سکه)</span>
              <input
                type="number"
                min={0}
                max={100000}
                value={inviteeReward}
                onChange={(e) => setInviteeReward(e.target.value)}
                dir="ltr"
                className={inputClass}
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-[11px] text-slate-400">سقف دعوت مجاز از هر IP در ۲۴ ساعت</span>
            <input
              type="number"
              min={1}
              max={100}
              value={maxPerIp}
              onChange={(e) => setMaxPerIp(e.target.value)}
              dir="ltr"
              className={inputClass}
            />
          </label>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={requireReviewOnFlag}
              onChange={(e) => setRequireReviewOnFlag(e.target.checked)}
              className="accent-purple-500"
            />
            توقف پرداخت خودکار برای دعوت‌های مشکوک (Flagged) تا تایید مدیر
          </label>

          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
          >
            {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            ذخیره تنظیمات
          </button>
        </form>

        <form
          onSubmit={handleAdjustCoins}
          className="rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Coins className="w-4 h-4 text-amber-300" />
            تغییر دستی موجودی کاربر
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1.5">
              <span className="text-[11px] text-slate-400">شناسه کاربر (userId)</span>
              <input
                value={adjUserId}
                onChange={(e) => setAdjUserId(e.target.value)}
                placeholder="شناسه Appwrite یا KOMA"
                dir="ltr"
                required
                className={inputClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[11px] text-slate-400">نام کاربری (اختیاری)</span>
              <input
                value={adjUsername}
                onChange={(e) => setAdjUsername(e.target.value)}
                placeholder="برای نمایش در دفترکل"
                className={inputClass}
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-[11px] text-slate-400">مقدار تغییر (+ افزایش / - کاهش)</span>
            <input
              type="number"
              value={adjDelta}
              onChange={(e) => setAdjDelta(e.target.value)}
              placeholder="مثال: 200 یا -50"
              dir="ltr"
              required
              className={inputClass}
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-[11px] text-slate-400">دلیل تغییر موجودی (اجباری)</span>
            <input
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="مثال: جایزه رویداد هفتگی یا اصلاح خطای سیستم"
              required
              className={inputClass}
            />
          </label>

          <button
            type="submit"
            disabled={adjusting}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500/20 border border-amber-500/45 hover:bg-amber-500/30 disabled:opacity-50 text-xs font-bold text-amber-200 cursor-pointer"
          >
            {adjusting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Coins className="w-3.5 h-3.5" />}
            ثبت تغییر موجودی در دفترکل
          </button>
        </form>
      </div>

      {/* Wallets Snapshot */}
      {overview && overview.wallets.length > 0 && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#111119] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-purple-400" />
              کیف پول کاربران ({overview.wallets.length})
            </h3>
            <span className="text-[11px] text-slate-500">برای انتخاب سریع userId روی ردیف کلیک کنید</span>
          </div>
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#0B0A11] text-slate-400 border-b border-white/[0.06] sticky top-0">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">کاربر</th>
                  <th className="py-2.5 px-4 font-semibold">userId</th>
                  <th className="py-2.5 px-4 font-semibold">موجودی</th>
                  <th className="py-2.5 px-4 font-semibold">کسب‌شده</th>
                  <th className="py-2.5 px-4 font-semibold">خرج‌شده</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {overview.wallets.map((w) => (
                  <tr
                    key={w.userId}
                    onClick={() => {
                      setAdjUserId(w.userId);
                      setAdjUsername(w.username);
                    }}
                    className="hover:bg-purple-500/10 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-semibold text-white">{w.username}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-400 text-[11px]" dir="ltr">
                      {w.userId}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-bold text-amber-300" dir="ltr">
                      {formatCoins(w.balance)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-emerald-300" dir="ltr">
                      +{formatCoins(w.totalEarned)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-rose-300" dir="ltr">
                      -{formatCoins(w.totalSpent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Referrals Review Table */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#111119] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-white">بررسی دعوت‌ها ({referrals.length})</h3>
          <select
            value={refStatusFilter}
            onChange={(e) => setRefStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#0B0B11] border border-white/10 text-xs text-slate-200 focus:outline-none"
          >
            <option value="">همه وضعیت‌ها</option>
            <option value="FLAGGED">مشکوک (FLAGGED)</option>
            <option value="PENDING">در انتظار (PENDING)</option>
            <option value="COMPLETED">تکمیل‌شده (COMPLETED)</option>
            <option value="REJECTED">ردشده (REJECTED)</option>
          </select>
        </div>

        {referrals.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">دعوتی با این فیلتر ثبت نشده است.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#0B0A11] text-slate-400 border-b border-white/[0.06]">
                <tr>
                  <th className="py-3 px-4 font-semibold">دعوت‌کننده</th>
                  <th className="py-3 px-4 font-semibold">دعوت‌شونده</th>
                  <th className="py-3 px-4 font-semibold">کد</th>
                  <th className="py-3 px-4 font-semibold">وضعیت</th>
                  <th className="py-3 px-4 font-semibold">تاریخ</th>
                  <th className="py-3 px-4 font-semibold">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {referrals.map((r) => {
                  const st = REFERRAL_STATUS_STYLE[r.status] || REFERRAL_STATUS_STYLE.PENDING;
                  const busy = reviewBusyId === r.id;
                  return (
                    <tr key={r.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-semibold text-white">{r.inviterUsername}</td>
                      <td className="py-3 px-4 text-slate-200">
                        <div>{r.inviteeUsername}</div>
                        {r.flagReason && <div className="text-[10px] text-amber-300 mt-0.5">{r.flagReason}</div>}
                      </td>
                      <td className="py-3 px-4 font-mono text-purple-300" dir="ltr">
                        {r.code}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.className}`}>
                          {st.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-400" dir="ltr">
                        {r.createdAt.slice(0, 10)}
                      </td>
                      <td className="py-3 px-4">
                        {r.status !== 'COMPLETED' && r.status !== 'REJECTED' ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleReviewReferral(r.id, 'APPROVE')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25 text-[11px] font-bold cursor-pointer"
                            >
                              {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                              تایید
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleReviewReferral(r.id, 'REJECT')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-300 hover:bg-rose-500/25 text-[11px] font-bold cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              رد
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Full Transaction Ledger */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#111119] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-white">دفترکل تراکنش‌های سکه ({transactions.length})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={txUserFilter}
              onChange={(e) => setTxUserFilter(e.target.value)}
              placeholder="فیلتر بر اساس userId..."
              dir="ltr"
              className="px-3 py-1.5 rounded-lg bg-[#0B0B11] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none"
            />
            <select
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[#0B0B11] border border-white/10 text-xs text-slate-200 focus:outline-none"
            >
              {TX_FILTER_OPTIONS.map((opt) => (
                <option key={opt.id || 'all'} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {transactions.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">تراکنشی یافت نشد.</div>
        ) : (
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#0B0A11] text-slate-400 border-b border-white/[0.06] sticky top-0">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">تاریخ</th>
                  <th className="py-2.5 px-4 font-semibold">کاربر</th>
                  <th className="py-2.5 px-4 font-semibold">نوع</th>
                  <th className="py-2.5 px-4 font-semibold">مقدار</th>
                  <th className="py-2.5 px-4 font-semibold">موجودی بعد</th>
                  <th className="py-2.5 px-4 font-semibold">توضیحات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {transactions.map((tx) => {
                  const isPos = tx.amount > 0;
                  return (
                    <tr key={tx.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap" dir="ltr">
                        {tx.createdAt.slice(0, 16).replace('T', ' ')}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-white whitespace-nowrap">
                        {tx.username || tx.userId}
                      </td>
                      <td className="py-2.5 px-4 text-slate-300 whitespace-nowrap">
                        {TX_TYPE_LABELS[tx.type] || tx.type}
                      </td>
                      <td
                        className={`py-2.5 px-4 font-mono font-bold whitespace-nowrap ${
                          isPos ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                        dir="ltr"
                      >
                        {isPos ? '+' : ''}
                        {tx.amount.toLocaleString('en-US')}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-amber-200 whitespace-nowrap" dir="ltr">
                        {formatCoins(tx.balanceAfter)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-300">{tx.reason}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
