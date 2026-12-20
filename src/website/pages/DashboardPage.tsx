import React, { useState } from 'react';
import { LogOut, Shield, ArrowLeft } from 'lucide-react';
import { authApi } from '../api';
import { updateCloudUsername } from '../cloudService';
import { getFriendlyFirebaseError } from '../firebase';
import type { NewsArticle, WebUser, WebsiteRoute } from '../types';

interface DashboardPageProps {
  user: WebUser;
  token: string;
  news: NewsArticle[];
  onUserUpdated: (user: WebUser) => void;
  onLogout: () => void;
  onNavigate: (route: WebsiteRoute) => void;
}

export function DashboardPage({
  user,
  token,
  news,
  onUserUpdated,
  onLogout,
  onNavigate,
}: DashboardPageProps) {
  const isGoogle = user.provider === 'google' || token === 'firebase';
  const [username, setUsername] = useState(user.username);
  const [email, setEmail] = useState(user.email);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      if (isGoogle) {
        const updatedName = await updateCloudUsername(user.id, username);
        onUserUpdated({ ...user, username: updatedName });
        setProfileMsg({ type: 'ok', text: 'نام کاربری در دیتابیس ابری ذخیره شد.' });
      } else {
        const res = await authApi.updateProfile(token, { username: username.trim(), email: email.trim() });
        if (!res.ok || !res.data) {
          setProfileMsg({ type: 'err', text: res.error || 'خطا در ذخیره اطلاعات.' });
        } else {
          onUserUpdated(res.data.user);
          setProfileMsg({ type: 'ok', text: res.data.message });
        }
      }
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: getFriendlyFirebaseError(err, err instanceof Error ? err.message : 'خطا در ذخیره اطلاعات.'),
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
    const res = await authApi.changePassword(token, { currentPassword, newPassword, confirmPassword });
    setSavingPwd(false);
    if (!res.ok || !res.data) {
      setPwdMsg({ type: 'err', text: res.error || 'خطا در تغییر رمز عبور.' });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwdMsg({ type: 'ok', text: res.data.message });
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500 disabled:opacity-60';

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-8 py-14 space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1">
          <p className="text-xs text-slate-400">
            نقش حساب: {user.role === 'ADMIN' ? 'مدیر سیستم' : 'کاربر عادی'} · عضویت: {user.createdAtFa}
          </p>
          <h1 className="text-3xl font-bold text-white">خوش آمدید، {user.username}</h1>
        </div>
        <div className="flex items-center gap-3">
          {user.role === 'ADMIN' && (
            <button
              type="button"
              onClick={() => onNavigate({ page: 'admin' })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white cursor-pointer"
            >
              <Shield className="w-4 h-4" />
              پنل مدیریت
            </button>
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

      <div className={`grid grid-cols-1 ${isGoogle ? 'lg:grid-cols-1 max-w-xl' : 'lg:grid-cols-2'} gap-6`}>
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
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              dir="ltr"
              disabled={isGoogle}
              className={inputClass}
            />
            {isGoogle && (
              <span className="block text-[11px] text-slate-500">
                ایمیل و رمز عبور توسط حساب گوگل شما مدیریت می‌شود.
              </span>
            )}
          </label>
          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
          >
            {savingProfile ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
          </button>
        </form>

        {!isGoogle && (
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
        )}
      </div>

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
