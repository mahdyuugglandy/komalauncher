import React, { useEffect, useState } from 'react';
import { authApi } from '../api';
import type { WebUser, WebsiteRoute } from '../types';

interface AuthPageProps {
  initialMode?: 'login' | 'register' | 'forgot';
  onAuthSuccess: (token: string, user: WebUser) => void;
  onNavigate: (route: WebsiteRoute) => void;
}

export function AuthPage({ initialMode = 'login', onAuthSuccess, onNavigate }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'setup-admin'>(initialMode);
  const [setupRequired, setSetupRequired] = useState(false);
  const [backendOffline, setBackendOffline] = useState(false);

  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    authApi.checkAdminSetup().then((res) => {
      if (res.backendOffline) {
        setBackendOffline(true);
      } else if (res.ok && res.data?.setupRequired) {
        setSetupRequired(true);
      }
    });
  }, []);

  const resetMessages = () => {
    setError('');
    setSuccess('');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!identifier.trim() || !password) {
      setError('لطفاً ایمیل یا نام کاربری و رمز عبور را وارد کنید.');
      return;
    }
    setLoading(true);
    const res = await authApi.login({ identifier: identifier.trim(), password, rememberMe });
    setLoading(false);
    if (!res.ok || !res.data) {
      setError(res.error || 'ورود ناموفق بود.');
      return;
    }
    onAuthSuccess(res.data.token, res.data.user);
    onNavigate({ page: 'dashboard' });
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (username.trim().length < 3) {
      setError('نام کاربری باید حداقل ۳ کاراکتر باشد.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('لطفاً یک نشانی ایمیل معتبر وارد کنید.');
      return;
    }
    if (password.length < 8) {
      setError('رمز عبور باید حداقل ۸ کاراکتر باشد.');
      return;
    }
    if (password !== confirmPassword) {
      setError('رمز عبور و تکرار آن یکسان نیستند.');
      return;
    }
    setLoading(true);
    const res = await authApi.register({
      username: username.trim(),
      email: email.trim(),
      password,
      confirmPassword,
      rememberMe,
    });
    setLoading(false);
    if (!res.ok || !res.data) {
      setError(res.error || 'ثبت‌نام ناموفق بود.');
      return;
    }
    onAuthSuccess(res.data.token, res.data.user);
    onNavigate({ page: 'dashboard' });
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('لطفاً یک ایمیل معتبر وارد کنید.');
      return;
    }
    setLoading(true);
    const res = await authApi.forgotPassword(email.trim());
    setLoading(false);
    if (!res.ok || !res.data) {
      setError(res.error || 'خطا در ارسال درخواست بازیابی.');
      return;
    }
    setSuccess(res.data.message);
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (username.trim().length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) || password.length < 8) {
      setError('نام کاربری (حداقل ۳ کاراکتر)، ایمیل معتبر و رمز عبور (حداقل ۸ کاراکتر) الزامی است.');
      return;
    }
    if (password !== confirmPassword) {
      setError('رمز عبور و تکرار آن یکسان نیستند.');
      return;
    }
    setLoading(true);
    const res = await authApi.setupAdmin({ username: username.trim(), email: email.trim(), password });
    setLoading(false);
    if (!res.ok || !res.data) {
      setError(res.error || 'ساخت حساب مدیر ناموفق بود.');
      return;
    }
    setSetupRequired(false);
    onAuthSuccess(res.data.token, res.data.user);
    onNavigate({ page: 'admin' });
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500';

  return (
    <div className="max-w-md mx-auto px-5 py-16 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold text-white">
          {mode === 'register'
            ? 'ساخت حساب کاربری'
            : mode === 'forgot'
              ? 'بازیابی رمز عبور'
              : mode === 'setup-admin'
                ? 'راه‌اندازی اولیه حساب مدیر'
                : 'ورود به حساب کاربری'}
        </h1>
        <p className="text-sm text-slate-400">
          {mode === 'setup-admin'
            ? 'برای فعال‌سازی پنل مدیریت، اولین حساب مدیر سرور را بسازید. این فرم پس از ثبت قفل می‌شود.'
            : 'برای دسترسی به پنل کاربری و مدیریت حساب KOMA وارد شوید.'}
        </p>
      </div>

      {backendOffline && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 leading-relaxed">
          این سایت در حالت استاتیک (GitHub Pages) باز شده است و سرور بک‌اند به آن متصل نیست. صفحه دانلود و اخبار کاملاً فعال هستند و برای فعال‌کردن ثبت‌نام و ورود کافی است آدرس سرور API را در متغیر <span dir="ltr" className="font-mono">VITE_API_BASE_URL</span> قرار دهید.
        </div>
      )}

      {setupRequired && mode !== 'setup-admin' && !backendOffline && (
        <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 px-4 py-3 text-xs text-purple-200 flex items-center justify-between gap-3">
          <span>هنوز حساب مدیر سرور ایجاد نشده است.</span>
          <button
            type="button"
            onClick={() => {
              resetMessages();
              setMode('setup-admin');
            }}
            className="text-white underline whitespace-nowrap cursor-pointer font-semibold"
          >
            ساخت حساب مدیر
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-white/[0.09] bg-[#111119] p-6 sm:p-7 space-y-5">
        {mode !== 'setup-admin' && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0B11] border border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setMode('login');
              }}
              className={`py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                mode === 'login' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              ورود
            </button>
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setMode('register');
              }}
              className={`py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                mode === 'register' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              ثبت‌نام
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}
        {success && (
          <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            {success}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">ایمیل یا نام کاربری</span>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="example@email.com"
                autoComplete="username"
                className={inputClass}
                dir="ltr"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">رمز عبور</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                className={inputClass}
                dir="ltr"
              />
            </label>

            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="accent-purple-500 rounded"
                />
                مرا به خاطر بسپار
              </label>
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  setMode('forgot');
                }}
                className="text-purple-400 hover:text-purple-300 cursor-pointer"
              >
                فراموشی رمز عبور؟
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {loading ? 'در حال ورود...' : 'ورود به حساب'}
            </button>
          </form>
        )}

        {(mode === 'register' || mode === 'setup-admin') && (
          <form onSubmit={mode === 'setup-admin' ? handleSetupAdmin : handleRegister} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">نام کاربری</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="نام کاربری دلخواه"
                autoComplete="username"
                className={inputClass}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">ایمیل</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="email"
                className={inputClass}
                dir="ltr"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">رمز عبور (حداقل ۸ کاراکتر)</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                className={inputClass}
                dir="ltr"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">تکرار رمز عبور</span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                className={inputClass}
                dir="ltr"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {loading
                ? 'در حال ثبت...'
                : mode === 'setup-admin'
                  ? 'ایجاد حساب مدیر'
                  : 'تکمیل ثبت‌نام'}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">ایمیل ثبت‌شده</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className={inputClass}
                dir="ltr"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {loading ? 'در حال ارسال...' : 'ارسال درخواست بازیابی'}
            </button>
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setMode('login');
              }}
              className="w-full text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              بازگشت به صفحه ورود
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
