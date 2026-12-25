import React, { useState } from 'react';
import { Coins, Menu, X } from 'lucide-react';
import { formatCoins } from '../economyApi';
import type { WebUser, WebsiteRoute } from '../types';

interface LayoutProps {
  route: WebsiteRoute;
  onNavigate: (route: WebsiteRoute, scrollToId?: string) => void;
  user: WebUser | null;
  coinBalance?: number | null;
  latestVersion: string;
  children: React.ReactNode;
}

export function WebsiteLayout({
  route,
  onNavigate,
  user,
  coinBalance,
  latestVersion,
  children,
}: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navClick = (next: WebsiteRoute, scrollToId?: string) => {
    setMobileOpen(false);
    onNavigate(next, scrollToId);
  };

  const linkClass = (active: boolean) =>
    `text-sm font-medium whitespace-nowrap shrink-0 pb-0.5 transition-colors duration-200 cursor-pointer border-b ${
      active
        ? 'text-white border-purple-500'
        : 'text-slate-400 hover:text-white border-transparent hover:border-white/20'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#09090D] text-slate-100">
      {/* Sticky Top Navigation — Strictly 3 Zones */}
      <header className="sticky top-0 z-40 h-16 border-b border-white/[0.07] bg-[#09090D]/85 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navClick({ page: 'home' })}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 rounded-md"
          >
            <img
              src="./koma-logo.svg"
              alt="KOMA"
              className="w-7 h-7 shrink-0"
              referrerPolicy="no-referrer"
            />
            <span className="koma-brand-wordmark text-lg font-bold tracking-tight text-white">
              KOMA
            </span>
          </button>

          {/* Zone 2: 5 Clean Single-Line Nav Links */}
          <nav
            aria-label="منوی اصلی"
            className="hidden md:flex items-center gap-7"
          >
            <button
              type="button"
              onClick={() => navClick({ page: 'home' })}
              className={linkClass(route.page === 'home')}
            >
              خانه
            </button>
            <button
              type="button"
              onClick={() => navClick({ page: 'store' })}
              className={linkClass(route.page === 'store')}
            >
              فروشگاه
            </button>
            <button
              type="button"
              onClick={() => navClick({ page: 'referral' })}
              className={linkClass(route.page === 'referral')}
            >
              دعوت دوستان
            </button>
            <button
              type="button"
              onClick={() => navClick({ page: 'download' })}
              className={linkClass(route.page === 'download')}
            >
              دانلود
            </button>
            <button
              type="button"
              onClick={() => navClick({ page: 'news' })}
              className={linkClass(route.page === 'news' || route.page === 'news-detail')}
            >
              اخبار
            </button>
            {user ? (
              <button
                type="button"
                onClick={() =>
                  navClick(user.role === 'ADMIN' && route.page === 'admin' ? { page: 'admin' } : { page: 'dashboard' })
                }
                className={linkClass(route.page === 'dashboard' || route.page === 'admin')}
              >
                {user.role === 'ADMIN' ? 'پنل من' : 'حساب کاربری'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navClick({ page: 'auth', mode: 'login' })}
                className={linkClass(route.page === 'auth')}
              >
                ورود
              </button>
            )}
          </nav>

          {/* Zone 3: Live Coin Balance + Single Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            {user && typeof coinBalance === 'number' && (
              <button
                type="button"
                onClick={() => navClick({ page: 'dashboard', tab: 'wallet' })}
                title="کیف پول و تاریخچه تراکنش‌های KOMA Coin"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-bold text-amber-300 font-mono tabular-nums cursor-pointer whitespace-nowrap transition-colors"
                dir="ltr"
              >
                <Coins className="w-3.5 h-3.5 shrink-0" />
                <span>{formatCoins(coinBalance)}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navClick({ page: 'download' })}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 rounded-lg text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
            >
              دانلود لانچر
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? 'بستن منو' : 'باز کردن منو'}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-white/10 text-slate-200 hover:bg-white/5 cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {mobileOpen && (
          <div className="md:hidden border-b border-white/[0.08] bg-[#0D0D14] px-5 py-4 space-y-2">
            {[
              { label: 'خانه', action: () => navClick({ page: 'home' }) },
              { label: 'فروشگاه KOMA', action: () => navClick({ page: 'store' }) },
              { label: 'دعوت دوستان (Referral)', action: () => navClick({ page: 'referral' }) },
              { label: 'دانلود', action: () => navClick({ page: 'download' }) },
              { label: 'اخبار', action: () => navClick({ page: 'news' }) },
              user
                ? { label: 'داشبورد کاربری و کیف پول', action: () => navClick({ page: 'dashboard' }) }
                : { label: 'ورود و ثبت‌نام', action: () => navClick({ page: 'auth', mode: 'login' }) },
              ...(user?.role === 'ADMIN'
                ? [{ label: 'پنل مدیریت', action: () => navClick({ page: 'admin' }) }]
                : []),
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.action}
                className="block w-full text-right px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-white/[0.06] cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-white/[0.07] bg-[#0B0B11] mt-20">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <img src="./koma-logo.svg" alt="KOMA" className="w-6 h-6" referrerPolicy="no-referrer" />
              <span className="koma-brand-wordmark font-bold text-white">KOMA Launcher</span>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed max-w-md">
              لانچر مدرن ماینکرفت برای ویندوز ۱۰ و ۱۱ با مدیریت ایزوله پروفایل‌ها، نصب مستقیم ماد و مودپک از Modrinth و آپدیت خودکار امن.
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              نسخه فعلی {latestVersion} · پشتیبانی از Java 8 / 17 / 21
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">دسترسی سریع</h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>
                <button type="button" onClick={() => navClick({ page: 'home' })} className="hover:text-white cursor-pointer">
                  صفحه اصلی
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navClick({ page: 'store' })} className="hover:text-white cursor-pointer">
                  فروشگاه KOMA Store
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navClick({ page: 'referral' })} className="hover:text-white cursor-pointer">
                  دعوت دوستان (KOMA Referral)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navClick({ page: 'download' })} className="hover:text-white cursor-pointer">
                  دانلود نسخه ویندوز
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navClick({ page: 'news' })} className="hover:text-white cursor-pointer">
                  اخبار و تغییرات
                </button>
              </li>
              <li>
                <a href="./launcher.html" className="hover:text-white transition-colors">
                  پیش‌نمایش محیط لانچر
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">حساب کاربری</h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => navClick(user ? { page: 'dashboard' } : { page: 'auth', mode: 'login' })}
                  className="hover:text-white cursor-pointer"
                >
                  {user ? 'داشبورد کاربری' : 'ورود به حساب'}
                </button>
              </li>
              {!user && (
                <li>
                  <button
                    type="button"
                    onClick={() => navClick({ page: 'auth', mode: 'login' })}
                    className="hover:text-white cursor-pointer"
                  >
                    پنل مدیریت (GitHub)
                  </button>
                </li>
              )}
              {user?.role === 'ADMIN' && (
                <li>
                  <button type="button" onClick={() => navClick({ page: 'admin' })} className="hover:text-white cursor-pointer">
                    پنل مدیریت
                  </button>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="border-t border-white/[0.06]">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <span>© ۲۰۲۵–۲۰۲۶ KOMA Launcher. تمامی حقوق محفوظ است.</span>
            <span>این پروژه مستقل است و وابستگی رسمی به Mojang یا Microsoft ندارد.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
