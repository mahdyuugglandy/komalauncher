import React, { useEffect, useState } from 'react';
import { ExternalLink, KeyRound, ShieldCheck } from 'lucide-react';
import { authApi, isExternalApiConfigured } from '../api';
import { getFriendlyAppwriteError, isAppwriteConfigured } from '../appwrite';
import {
  resetPasswordAppwrite,
  signInWithAppwrite,
  signUpWithAppwrite,
} from '../appwriteService';
import {
  DEFAULT_GITHUB_REPO,
  loginWithGitHubToken,
  type GitHubSession,
} from '../githubCms';
import {
  clearPendingRefCode,
  normalizeClientRefCode,
  readPendingRefCode,
  savePendingRefCode,
} from '../economyApi';
import type { WebUser, WebsiteRoute } from '../types';

interface AuthPageProps {
  initialMode?: 'login' | 'register' | 'forgot';
  initialRefCode?: string;
  onAppwriteAuth: (user: WebUser) => void;
  onGitHubLogin: (session: GitHubSession) => void;
  onApiLogin: (token: string, user: WebUser) => void;
  onNavigate: (route: WebsiteRoute) => void;
}

export function AuthPage({
  initialMode = 'login',
  initialRefCode = '',
  onAppwriteAuth,
  onGitHubLogin,
  onApiLogin,
  onNavigate,
}: AuthPageProps) {
  const appwriteReady = isAppwriteConfigured();
  const apiReady = isExternalApiConfigured();

  const [providerTab, setProviderTab] = useState<'appwrite' | 'github'>(
    appwriteReady ? 'appwrite' : 'github'
  );
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);

  // Appwrite / email form
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [refCode, setRefCode] = useState(() =>
    normalizeClientRefCode(initialRefCode || readPendingRefCode())
  );

  // GitHub CMS form
  const [repo, setRepo] = useState(DEFAULT_GITHUB_REPO);
  const [ghToken, setGhToken] = useState('');
  const [rememberToken, setRememberToken] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialRefCode) {
      const normalized = normalizeClientRefCode(initialRefCode);
      setRefCode(normalized);
      savePendingRefCode(normalized);
    }
  }, [initialRefCode]);

  const resetMessages = () => {
    setError('');
    setSuccess('');
  };

  const handleAppwriteLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!email.trim() || !password) {
      setError('لطفاً ایمیل و رمز عبور را وارد کنید.');
      return;
    }
    setLoading(true);
    try {
      if (appwriteReady) {
        const user = await signInWithAppwrite(email, password);
        onAppwriteAuth(user);
        onNavigate(user.role === 'ADMIN' ? { page: 'admin' } : { page: 'dashboard' });
      } else if (apiReady) {
        const res = await authApi.login({ identifier: email.trim(), password, rememberMe: true });
        if (!res.ok || !res.data) {
          setError(res.error || 'ورود ناموفق بود.');
        } else {
          onApiLogin(res.data.token, res.data.user);
          onNavigate({ page: 'dashboard' });
        }
      } else {
        setError('Appwrite هنوز تنظیم نشده است. متغیرهای VITE_APPWRITE_ENDPOINT و VITE_APPWRITE_PROJECT_ID را اضافه کنید.');
      }
    } catch (err) {
      setError(getFriendlyAppwriteError(err, 'ورود ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  };

  const handleAppwriteRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (username.trim().length < 2) {
      setError('نام کاربری باید حداقل ۲ کاراکتر باشد.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('لطفاً یک ایمیل معتبر وارد کنید.');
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
    if (refCode.trim().length >= 4) {
      savePendingRefCode(refCode);
    } else {
      clearPendingRefCode();
    }
    try {
      const user = await signUpWithAppwrite({
        username: username.trim(),
        email: email.trim(),
        password,
      });
      onAppwriteAuth(user);
      onNavigate(user.role === 'ADMIN' ? { page: 'admin' } : { page: 'dashboard' });
    } catch (err) {
      setError(getFriendlyAppwriteError(err, 'ثبت‌نام ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('لطفاً یک ایمیل معتبر وارد کنید.');
      return;
    }
    setLoading(true);
    try {
      await resetPasswordAppwrite(email.trim());
      setSuccess('اگر این ایمیل ثبت شده باشد، لینک بازیابی برایتان ارسال می‌شود.');
    } catch (err) {
      setError(getFriendlyAppwriteError(err, 'خطا در ارسال درخواست بازیابی.'));
    } finally {
      setLoading(false);
    }
  };

  const handleGitHubSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      const session = await loginWithGitHubToken(ghToken, repo, rememberToken);
      setGhToken('');
      onGitHubLogin(session);
      onNavigate({ page: 'admin' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ورود با گیتهاب ناموفق بود.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500';

  return (
    <div className="max-w-lg mx-auto px-5 py-16 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold text-white">
          {providerTab === 'github'
            ? 'ورود مدیر سایت (GitHub)'
            : mode === 'register'
              ? 'ساخت حساب کاربری'
              : mode === 'forgot'
                ? 'بازیابی رمز عبور'
                : 'ورود به حساب KOMA'}
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          متصل به سرویس ابری <strong>Appwrite</strong> (بدون نیاز به VPS) یا مدیریت مستقیم فایل‌های مخزن <strong>GitHub</strong>.
        </p>
      </div>

      {/* Method Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08]">
        <button
          type="button"
          onClick={() => {
            resetMessages();
            setProviderTab('appwrite');
          }}
          className={`py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
            providerTab === 'appwrite' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          حساب کاربری (Appwrite)
        </button>
        <button
          type="button"
          onClick={() => {
            resetMessages();
            setProviderTab('github');
          }}
          className={`py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
            providerTab === 'github' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          مدیریت مستقیم (GitHub)
        </button>
      </div>

      <div className="rounded-2xl border border-white/[0.09] bg-[#111119] p-6 sm:p-7 space-y-5">
        {error && (
          <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed">
            {error}
          </div>
        )}
        {success && (
          <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 leading-relaxed">
            {success}
          </div>
        )}

        {providerTab === 'appwrite' && (
          <>
            {!appwriteReady && !apiReady && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 leading-relaxed space-y-1.5">
                <p className="font-semibold">Appwrite هنوز به سایت متصل نشده است.</p>
                <p>
                  فایل راهنمای <span dir="ltr" className="font-mono">appwrite/SETUP-FA.md</span> را دنبال کن و متغیرهای{' '}
                  <span dir="ltr" className="font-mono">VITE_APPWRITE_ENDPOINT</span> و{' '}
                  <span dir="ltr" className="font-mono">VITE_APPWRITE_PROJECT_ID</span> را در GitHub Variables اضافه کن. تا آن زمان می‌توانی از تب{' '}
                  <strong>مدیریت مستقیم (GitHub)</strong> استفاده کنی.
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0B11] border border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  setMode('login');
                }}
                className={`py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                  mode === 'login' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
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
                className={`py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                  mode === 'register' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                ثبت‌نام
              </button>
            </div>

            {mode === 'login' && (
              <form onSubmit={handleAppwriteLogin} className="space-y-4">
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
                <div className="flex justify-end text-xs">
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
                  className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer"
                >
                  {loading ? 'در حال ورود...' : 'ورود به حساب'}
                </button>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={handleAppwriteRegister} className="space-y-4">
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
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">کد دعوت (اختیاری)</span>
                  <input
                    type="text"
                    value={refCode}
                    onChange={(e) => {
                      const val = normalizeClientRefCode(e.target.value);
                      setRefCode(val);
                      if (val.length >= 4) savePendingRefCode(val);
                      else clearPendingRefCode();
                    }}
                    placeholder="KOMA-XXXXXXXX"
                    className={inputClass}
                    dir="ltr"
                  />
                </label>
                {refCode.length >= 4 && (
                  <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 px-3.5 py-2 text-[11px] text-purple-200">
                    شما از طریق کد دعوت <strong className="font-mono" dir="ltr">{refCode}</strong> ثبت‌نام می‌کنید. پس از ساخت حساب، پاداش KOMA Coin به‌صورت خودکار بررسی و واریز می‌شود.
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer"
                >
                  {loading ? 'در حال ثبت‌نام...' : 'تکمیل ثبت‌نام'}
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
                  className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer"
                >
                  {loading ? 'در حال ارسال...' : 'ارسال لینک بازیابی'}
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
          </>
        )}

        {providerTab === 'github' && (
          <>
            <form onSubmit={handleGitHubSubmit} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">نام مخزن GitHub</span>
                <input
                  type="text"
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                  placeholder="mahdyuugglandy/komalauncher"
                  dir="ltr"
                  className={inputClass}
                  required
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  توکن شخصی گیتهاب (Personal Access Token)
                </span>
                <input
                  type="password"
                  value={ghToken}
                  onChange={(e) => setGhToken(e.target.value)}
                  placeholder="github_pat_... یا ghp_..."
                  dir="ltr"
                  autoComplete="off"
                  className={inputClass}
                  required
                />
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberToken}
                  onChange={(e) => setRememberToken(e.target.checked)}
                  className="accent-purple-500 rounded"
                />
                فقط در همین مرورگر به خاطر بسپار
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'در حال بررسی دسترسی...' : 'ورود به پنل مدیریت'}
              </button>
            </form>

            <div className="rounded-xl border border-purple-500/20 bg-purple-500/[0.06] p-4 space-y-2 text-xs text-slate-300 leading-relaxed">
              <div className="flex items-center gap-2 font-semibold text-purple-200">
                <ShieldCheck className="w-4 h-4 text-purple-400 shrink-0" />
                ساخت توکن امن (۳۰ ثانیه)
              </div>
              <ol className="list-decimal pr-4 space-y-1">
                <li>
                  از{' '}
                  <a
                    href="https://github.com/settings/personal-access-tokens/new"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-purple-300 underline inline-flex items-center gap-1"
                  >
                    GitHub Fine-grained Token
                    <ExternalLink className="w-3 h-3" />
                  </a>{' '}
                  یک توکن بساز.
                </li>
                <li>مخزن <span dir="ltr" className="font-mono">komalauncher</span> و مجوز <strong>Contents: Read and write</strong> را فعال کن.</li>
              </ol>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
