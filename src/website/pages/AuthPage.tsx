import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { isExternalApiConfigured, authApi } from '../api';
import { signInWithGoogleCloud } from '../cloudService';
import { getFriendlyFirebaseError } from '../firebase';
import type { WebUser, WebsiteRoute } from '../types';

interface AuthPageProps {
  initialMode?: 'login' | 'register' | 'forgot';
  onAuthSuccess: (token: string, user: WebUser) => void;
  onNavigate: (route: WebsiteRoute) => void;
}

export function AuthPage({ onAuthSuccess, onNavigate }: AuthPageProps) {
  const apiEnabled = isExternalApiConfigured();
  const [showLegacyApi, setShowLegacyApi] = useState(false);
  const [apiMode, setApiMode] = useState<'login' | 'register'>('login');

  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingApi, setLoadingApi] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setLoadingGoogle(true);
    try {
      const user = await signInWithGoogleCloud();
      onAuthSuccess('firebase', user);
      onNavigate(user.role === 'ADMIN' ? { page: 'admin' } : { page: 'dashboard' });
    } catch (err) {
      setError(getFriendlyFirebaseError(err, 'ورود با حساب گوگل ناموفق بود.'));
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleLegacySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoadingApi(true);
    if (apiMode === 'login') {
      const res = await authApi.login({ identifier: identifier.trim(), password, rememberMe: true });
      setLoadingApi(false);
      if (!res.ok || !res.data) {
        setError(res.error || 'ورود ناموفق بود.');
        return;
      }
      onAuthSuccess(res.data.token, res.data.user);
      onNavigate(res.data.user.role === 'ADMIN' ? { page: 'admin' } : { page: 'dashboard' });
    } else {
      const res = await authApi.register({
        username: username.trim(),
        email: email.trim(),
        password,
        confirmPassword,
        rememberMe: true,
      });
      setLoadingApi(false);
      if (!res.ok || !res.data) {
        setError(res.error || 'ثبت‌نام ناموفق بود.');
        return;
      }
      onAuthSuccess(res.data.token, res.data.user);
      onNavigate({ page: 'dashboard' });
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500';

  return (
    <div className="max-w-md mx-auto px-5 py-16 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold text-white">ورود به حساب KOMA</h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          ورود با حساب گوگل مستقیماً به دیتابیس ابری متصل است و روی GitHub Pages نیز بدون نیاز به سرور جداگانه کار می‌کند.
        </p>
      </div>

      <div className="rounded-2xl border border-white/[0.09] bg-[#111119] p-6 sm:p-7 space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed"
          >
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loadingGoogle}
          className="w-full inline-flex items-center justify-center gap-3 px-4 py-3 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-sm font-semibold text-slate-900 transition-colors cursor-pointer"
        >
          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
            />
          </svg>
          {loadingGoogle ? 'در حال اتصال به گوگل...' : 'ورود / ثبت‌نام با حساب گوگل'}
        </button>

        <div className="flex items-start gap-2.5 rounded-xl border border-purple-500/20 bg-purple-500/[0.06] px-3.5 py-3 text-xs text-slate-300 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
          <span>
            حساب مالک سایت به‌صورت خودکار دسترسی کامل پنل مدیریت را دریافت می‌کند و تمامی نسخه‌ها و اخبار ذخیره‌شده برای تمام کاربران نمایش داده می‌شوند.
          </span>
        </div>

        {apiEnabled && (
          <div className="pt-2 border-t border-white/[0.07] space-y-4">
            <button
              type="button"
              onClick={() => setShowLegacyApi((v) => !v)}
              className="w-full text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              {showLegacyApi ? 'بستن فرم سرور API' : 'ورود با نام کاربری و رمز عبور (سرور API)'}
            </button>

            {showLegacyApi && (
              <form onSubmit={handleLegacySubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0B11] border border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setApiMode('login')}
                    className={`py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                      apiMode === 'login' ? 'bg-purple-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    ورود
                  </button>
                  <button
                    type="button"
                    onClick={() => setApiMode('register')}
                    className={`py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                      apiMode === 'register' ? 'bg-purple-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    ثبت‌نام
                  </button>
                </div>

                {apiMode === 'login' ? (
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="ایمیل یا نام کاربری"
                    className={inputClass}
                    dir="ltr"
                  />
                ) : (
                  <>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="نام کاربری"
                      className={inputClass}
                    />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="email@example.com"
                      className={inputClass}
                      dir="ltr"
                    />
                  </>
                )}

                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="رمز عبور"
                  className={inputClass}
                  dir="ltr"
                />

                {apiMode === 'register' && (
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="تکرار رمز عبور"
                    className={inputClass}
                    dir="ltr"
                  />
                )}

                <button
                  type="submit"
                  disabled={loadingApi}
                  className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
                >
                  {loadingApi ? 'در حال ارسال...' : apiMode === 'login' ? 'ورود' : 'ثبت‌نام'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
