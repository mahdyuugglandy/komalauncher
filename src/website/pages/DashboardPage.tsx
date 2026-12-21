import React, { useCallback, useEffect, useState } from 'react';
import {
  LogOut,
  Shield,
  ArrowLeft,
  ExternalLink,
  Link2,
  Unlink,
  ShieldCheck,
  Package,
  Sparkles,
  Check,
  Loader2,
  ShoppingBag,
  AlertCircle,
} from 'lucide-react';
import { getFriendlyAppwriteError } from '../appwrite';
import { updateAppwritePassword, updateAppwriteUsername } from '../appwriteService';
import { launchMicrosoftLinkPopup, RARITY_STYLE, storeApi } from '../storeApi';
import { StoreCosmeticPreview } from '../components/StoreCosmeticPreview';
import type {
  InventoryItem,
  MinecraftAccountInfo,
  NewsArticle,
  WebUser,
  WebsiteRoute,
} from '../types';

interface DashboardPageProps {
  user: WebUser;
  apiToken: string | null;
  initialTab?: 'profile' | 'inventory' | 'minecraft';
  repo: string | null;
  news: NewsArticle[];
  onUserUpdated: (user: WebUser) => void;
  onLogout: () => void;
  onNavigate: (route: WebsiteRoute) => void;
}

export function DashboardPage({
  user,
  apiToken,
  initialTab = 'profile',
  repo,
  news,
  onUserUpdated,
  onLogout,
  onNavigate,
}: DashboardPageProps) {
  const isAppwrite = user.provider === 'appwrite';
  const [section, setSection] = useState<'profile' | 'inventory' | 'minecraft'>(initialTab);
  const [username, setUsername] = useState(user.username);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  // Minecraft Account & Inventory state
  const [mcInfo, setMcInfo] = useState<MinecraftAccountInfo | null>(null);
  const [mcBusy, setMcBusy] = useState(false);
  const [mcMsg, setMcMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [invLoading, setInvLoading] = useState(false);
  const [equipBusyId, setEquipBusyId] = useState<string | null>(null);

  useEffect(() => {
    setSection(initialTab);
  }, [initialTab]);

  const loadMcInfo = useCallback(async () => {
    const res = await storeApi.getMinecraftAccount(user, apiToken);
    if (res.ok && res.data) {
      setMcInfo(res.data);
    }
  }, [user, apiToken]);

  const loadInventory = useCallback(async () => {
    setInvLoading(true);
    const res = await storeApi.getInventory(user, apiToken);
    if (res.ok && res.data) {
      setInventory(res.data.items);
    }
    setInvLoading(false);
  }, [user, apiToken]);

  useEffect(() => {
    void loadMcInfo();
    void loadInventory();
  }, [loadMcInfo, loadInventory]);

  const handleConnectMinecraft = async () => {
    setMcMsg(null);
    setMcBusy(true);
    try {
      const outcome = await launchMicrosoftLinkPopup(user, apiToken);
      if (outcome.ok) {
        await loadMcInfo();
        setMcMsg({
          type: 'ok',
          text: `حساب رسمی Minecraft (${outcome.minecraftUsername || ''}) با موفقیت متصل و تأیید شد!`,
        });
      } else {
        setMcMsg({ type: 'err', text: outcome.error || 'اتصال حساب مایکروسافت ناموفق بود.' });
      }
    } finally {
      setMcBusy(false);
    }
  };

  const handleUnlinkMinecraft = async () => {
    setMcMsg(null);
    setMcBusy(true);
    try {
      const res = await storeApi.unlinkMinecraftAccount(user, apiToken);
      if (res.ok) {
        await loadMcInfo();
        setMcMsg({ type: 'ok', text: res.data?.message || 'اتصال حساب Minecraft قطع شد.' });
      } else {
        setMcMsg({ type: 'err', text: res.error || 'خطا در قطع اتصال حساب.' });
      }
    } finally {
      setMcBusy(false);
    }
  };

  const handleToggleEquip = async (item: InventoryItem) => {
    setEquipBusyId(item.productId);
    try {
      const res = item.equipped
        ? await storeApi.unequipItem(item.productId, user, apiToken)
        : await storeApi.equipItem(item.productId, user, apiToken);
      if (res.ok) {
        await loadInventory();
      }
    } finally {
      setEquipBusyId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const updated = await updateAppwriteUsername(username);
      onUserUpdated({ ...user, username: updated });
      setProfileMsg({ type: 'ok', text: 'نام کاربری با موفقیت به‌روزرسانی شد.' });
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: getFriendlyAppwriteError(err, err instanceof Error ? err.message : 'خطا در ذخیره نام.'),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    if (newPassword.length < 8) {
      setPwdMsg({ type: 'err', text: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdMsg({ type: 'err', text: 'رمز عبور جدید و تکرار آن یکسان نیستند.' });
      return;
    }
    setSavingPwd(true);
    try {
      await updateAppwritePassword(newPassword, currentPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdMsg({ type: 'ok', text: 'رمز عبور با موفقیت تغییر کرد.' });
    } catch (err) {
      setPwdMsg({
        type: 'err',
        text: getFriendlyAppwriteError(err, 'خطا در تغییر رمز عبور.'),
      });
    } finally {
      setSavingPwd(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500 disabled:opacity-60';

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1">
          <p className="text-xs text-slate-400">
            نقش حساب: {user.role === 'ADMIN' ? 'مدیر سیستم' : 'کاربر عادی'} · عضویت: {user.createdAtFa}
          </p>
          <h1 className="text-3xl font-bold text-white">خوش آمدید، {user.username}</h1>
          {repo && (
            <p className="text-xs text-purple-300 font-mono" dir="ltr">
              {repo}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate({ page: 'store' })}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            فروشگاه KOMA
          </button>
          {user.role === 'ADMIN' && (
            <button
              type="button"
              onClick={() => onNavigate({ page: 'admin' })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-xs font-semibold text-purple-200 cursor-pointer"
            >
              <Shield className="w-4 h-4" />
              پنل مدیریت
            </button>
          )}
          {repo && (
            <a
              href={`https://github.com/${repo}/actions`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs font-medium text-slate-200"
            >
              <ExternalLink className="w-4 h-4" />
              وضعیت بیلد GitHub Pages
            </a>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs font-medium text-slate-200 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            خروج از حساب
          </button>
        </div>
      </div>

      {/* Dashboard Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08] w-fit">
        {[
          { id: 'profile' as const, label: 'حساب کاربری', icon: Shield },
          { id: 'minecraft' as const, label: 'اتصال ماینکرفت', icon: Link2 },
          { id: 'inventory' as const, label: `انبار من (${inventory.length})`, icon: Package },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                section === t.id ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* MINECRAFT ACCOUNT CONNECTION SECTION (Always visible in 'minecraft' tab, compact card in 'profile') */}
      {(section === 'minecraft' || section === 'profile') && (
        <section className="rounded-2xl border border-purple-500/25 bg-[linear-gradient(125deg,#130F20_0%,#0E0D15_60%,#160D24_100%)] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {mcInfo?.connected && mcInfo.account?.avatarUrl ? (
                <img
                  src={mcInfo.account.avatarUrl}
                  alt={mcInfo.account.minecraftUsername}
                  className="w-14 h-14 rounded-xl border border-emerald-500/40 bg-[#09090D]"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-14 h-14 rounded-xl border border-purple-500/30 bg-purple-500/10 flex items-center justify-center">
                  <Link2 className="w-6 h-6 text-purple-300" />
                </div>
              )}
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-white">Minecraft Account</h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      mcInfo?.connected
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                    }`}
                  >
                    {mcInfo?.connected ? 'Connected' : 'Not Connected'}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  احراز هویت رسمی از طریق Microsoft OAuth (هرگز رمز عبور مایکروسافت از شما پرسیده نمی‌شود).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mcInfo?.connected ? (
                <button
                  type="button"
                  disabled={mcBusy}
                  onClick={handleUnlinkMinecraft}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 disabled:opacity-50 text-xs font-semibold text-red-200 cursor-pointer"
                >
                  {mcBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlink className="w-3.5 h-3.5" />}
                  قطع اتصال (Unlink)
                </button>
              ) : (
                <button
                  type="button"
                  disabled={mcBusy}
                  onClick={handleConnectMinecraft}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                >
                  {mcBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  Connect Minecraft Account
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/[0.07]">
            <div className="rounded-xl bg-[#09090D]/80 border border-white/[0.06] p-3.5 space-y-1">
              <div className="text-[11px] text-slate-500">Minecraft Account</div>
              <div className={`text-sm font-bold ${mcInfo?.connected ? 'text-emerald-300' : 'text-amber-300'}`}>
                {mcInfo?.connected ? 'Connected' : 'Not Connected'}
              </div>
            </div>
            <div className="rounded-xl bg-[#09090D]/80 border border-white/[0.06] p-3.5 space-y-1">
              <div className="text-[11px] text-slate-500">Minecraft Username</div>
              <div className="text-sm font-bold text-white font-mono" dir="ltr">
                {mcInfo?.account?.minecraftUsername || '—'}
              </div>
            </div>
            <div className="rounded-xl bg-[#09090D]/80 border border-white/[0.06] p-3.5 space-y-1">
              <div className="text-[11px] text-slate-500">Minecraft UUID</div>
              <div className="text-xs font-mono text-purple-200 truncate" dir="ltr" title={mcInfo?.account?.minecraftUuid || ''}>
                {mcInfo?.account?.minecraftUuid || '—'}
              </div>
            </div>
          </div>

          {mcInfo && !mcInfo.oauthConfigured && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                اتصال رسمی Microsoft OAuth روی سرور هنوز پیکربندی نشده است (متغیرهای <span dir="ltr" className="font-mono">MICROSOFT_CLIENT_ID</span> و <span dir="ltr" className="font-mono">MICROSOFT_CLIENT_SECRET</span> باید در تنظیمات سرور ثبت شوند).
              </span>
            </div>
          )}

          {mcMsg && (
            <div
              className={`rounded-xl px-4 py-2.5 text-xs ${
                mcMsg.type === 'ok'
                  ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
                  : 'bg-red-500/10 border border-red-500/30 text-red-200'
              }`}
            >
              {mcMsg.text}
            </div>
          )}
        </section>
      )}

      {/* MY INVENTORY SECTION */}
      {section === 'inventory' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-white">انبار من (My Inventory)</h2>
              <p className="text-xs text-slate-400">
                تمام آیتم‌هایی که از KOMA Store دریافت کرده‌اید به‌صورت خودکار با KOMA Launcher همگام‌سازی می‌شوند.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'store' })}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-400 hover:text-purple-300 cursor-pointer"
            >
              دریافت آیتم‌های بیشتر
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          {invLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-64 rounded-2xl bg-[#111119] border border-white/[0.06] animate-pulse" />
              ))}
            </div>
          ) : inventory.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#111119] py-16 px-6 text-center space-y-4">
              <Sparkles className="w-10 h-10 text-purple-400/70 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">انبار شما هنوز خالی است</h3>
                <p className="text-xs text-slate-400">
                  از KOMA Store اولین آیتم سه‌بعدی رایگان خود را دریافت کنید.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'store' })}
                className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer"
              >
                ورود به KOMA Store
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {inventory.map((item) => {
                const rarity = RARITY_STYLE[item.rarity] || RARITY_STYLE.RARE;
                const busy = equipBusyId === item.productId;
                return (
                  <div
                    key={item.ownershipId}
                    className={`group rounded-2xl border bg-[#0E0C15] overflow-hidden flex flex-col ${
                      item.equipped ? 'border-purple-400/60 shadow-lg shadow-purple-900/30' : 'border-white/[0.08]'
                    }`}
                  >
                    <div className="relative h-36 border-b border-white/[0.06]">
                      <StoreCosmeticPreview
                        product={{
                          id: item.productId,
                          name: item.name,
                          category: item.category,
                          geometryKey: item.geometryKey,
                          modelUrl: item.modelUrl,
                          modelFormat: item.modelFormat,
                          imageUrl: item.imageUrl,
                          attachment: item.attachment,
                          primaryColor: item.primaryColor,
                          secondaryColor: item.secondaryColor,
                          accentColor: item.accentColor,
                          animated: item.animated,
                        }}
                        className="w-full h-full"
                      />
                      <span
                        className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${rarity.text} ${rarity.border} ${rarity.bg}`}
                      >
                        {rarity.label}
                      </span>
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 border border-emerald-500/40 text-emerald-200">
                        OWNED
                      </span>
                    </div>

                    <div className="p-4 flex flex-col justify-between gap-3 flex-1">
                      <div className="space-y-1">
                        <h3 className="text-sm font-bold text-white truncate" dir="ltr">
                          {item.name}
                        </h3>
                        <div className="text-[11px] text-slate-400 flex items-center justify-between">
                          <span>{item.category}</span>
                          <span className="font-mono">{item.claimedAt.slice(0, 10)}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleEquip(item)}
                        className={`w-full py-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          item.equipped
                            ? 'bg-purple-600/25 border border-purple-400/50 text-purple-200 hover:bg-purple-600/35'
                            : 'bg-purple-600 hover:bg-purple-500 text-white'
                        }`}
                      >
                        {busy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : item.equipped ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Equipped (برداشتن)
                          </>
                        ) : (
                          'تجهیز در لانچر (Equip)'
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Existing Profile & Password Forms */}
      {section === 'profile' && isAppwrite && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4"
          >
            <h2 className="text-lg font-bold text-white">اطلاعات حساب کاربری</h2>
            {profileMsg && (
              <div
                className={`rounded-lg px-3 py-2 text-xs ${
                  profileMsg.type === 'ok'
                    ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
                    : 'bg-red-500/10 border border-red-500/30 text-red-200'
                }`}
              >
                {profileMsg.text}
              </div>
            )}
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">نام کاربری</span>
              <input value={username} onChange={(e) => setUsername(e.target.value)} className={inputClass} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">ایمیل</span>
              <input value={user.email} dir="ltr" disabled className={inputClass} />
            </label>
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
            >
              {savingProfile ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
            </button>
          </form>

          <form
            onSubmit={handleChangePassword}
            className="rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4"
          >
            <h2 className="text-lg font-bold text-white">تغییر رمز عبور</h2>
            {pwdMsg && (
              <div
                className={`rounded-lg px-3 py-2 text-xs ${
                  pwdMsg.type === 'ok'
                    ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
                    : 'bg-red-500/10 border border-red-500/30 text-red-200'
                }`}
              >
                {pwdMsg.text}
              </div>
            )}
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">رمز عبور فعلی</span>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                dir="ltr"
                className={inputClass}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">رمز عبور جدید</span>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                dir="ltr"
                className={inputClass}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">تکرار رمز عبور جدید</span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                dir="ltr"
                className={inputClass}
              />
            </label>
            <button
              type="submit"
              disabled={savingPwd}
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
            >
              {savingPwd ? 'در حال تغییر...' : 'به‌روزرسانی رمز عبور'}
            </button>
          </form>
        </div>
      )}

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">آخرین اطلاعیه‌ها</h2>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'news' })}
            className="inline-flex items-center gap-1 text-xs text-purple-400 hover:text-purple-300 cursor-pointer"
          >
            همه اخبار
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#111119]">
          {news.slice(0, 3).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate({ page: 'news-detail', id: item.id })}
              className="w-full text-right px-5 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] cursor-pointer"
            >
              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">{item.title}</div>
                <div className="text-xs text-slate-400">{item.category} · {item.dateFa}</div>
              </div>
              <ArrowLeft className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
