import React from 'react';
import { ArrowLeft, Download, ShieldCheck, Layers, Cpu, Zap } from 'lucide-react';
import type { LauncherRelease, NewsArticle, WebsiteRoute } from '../types';

interface HomePageProps {
  latestRelease: LauncherRelease | null;
  news: NewsArticle[];
  onNavigate: (route: WebsiteRoute) => void;
}

export function HomePage({ latestRelease, news, onNavigate }: HomePageProps) {
  const version = latestRelease?.version || '1.0.0';
  const featuredNews = news.slice(0, 3);

  return (
    <div className="relative">
      {/* Ambient Royal Purple Top Glow */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] koma-hero-glow" aria-hidden="true" />

      {/* HERO SECTION */}
      <section className="relative max-w-6xl mx-auto px-5 sm:px-8 pt-14 sm:pt-20 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs sm:text-sm text-purple-300/90 font-medium tabular-nums">
              نسخه رسمی {version} · ویندوز ۱۰ و ۱۱ (۶۴ بیتی)
            </p>
            <h1
              className="font-bold text-white leading-[1.22] tracking-tight"
              style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.6rem)', textWrap: 'balance' }}
            >
              تجربه‌ای متفاوت با <span className="koma-brand-wordmark text-purple-400">KOMA</span>
            </h1>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              لانچر مدرن ماینکرفت با مدیریت جداگانه پروفایل‌ها، نصب مستقیم ماد و مودپک از Modrinth، اجرای بدون خطای Fabric و Quilt روی ویندوز و سیستم آپدیت خودکار امن.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => onNavigate({ page: 'download' })}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl text-sm font-semibold text-white bg-purple-600 hover:bg-purple-500 transition-all duration-200 koma-cta-glow whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
              >
                <Download className="w-4 h-4" />
                دانلود لانچر
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'auth', mode: 'login' })}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-medium text-slate-200 border border-white/15 hover:bg-white/[0.06] transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                ورود به حساب کاربری
              </button>
            </div>
          </div>

          {/* Launcher Visual Showcase Mockup */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-white/[0.09] bg-[#11111A] overflow-hidden shadow-2xl shadow-purple-950/30">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/[0.07] bg-[#0C0C12]">
                <div className="flex items-center gap-2">
                  <img src="./koma-logo.svg" alt="" className="w-4 h-4" referrerPolicy="no-referrer" />
                  <span className="koma-brand-wordmark text-xs font-semibold text-slate-300">
                    KOMA Launcher
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  v{version}
                </span>
              </div>
              <div className="relative aspect-[16/9] bg-[#0D0D14]">
                <img
                  src="./src/assets/images/koma_web_hero_1797664575321.jpg"
                  alt="محیط گرافیکی لانچر ماینکرفت KOMA"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090D]/90 via-[#09090D]/25 to-transparent" />
                <div className="absolute bottom-4 inset-x-5 flex items-end justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs text-slate-300">پروفایل فعال · Fabric 1.21</div>
                    <div className="text-lg font-bold text-white">آماده برای اجرای بازی</div>
                  </div>
                  <a
                    href="./launcher.html"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    پیش‌نمایش محیط
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CURRENT RELEASE STRIP */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pb-20">
        <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-white/[0.08] divide-y sm:divide-y-0 lg:divide-x lg:divide-x-reverse divide-white/[0.08]">
          <div className="py-6 px-4 sm:px-6">
            <div className="text-xs text-slate-500 mb-1">آخرین نسخه منتشرشده</div>
            <div className="font-mono text-lg font-semibold text-white tabular-nums">{version}</div>
          </div>
          <div className="py-6 px-4 sm:px-6">
            <div className="text-xs text-slate-500 mb-1">تاریخ انتشار</div>
            <div className="text-base font-semibold text-white">
              {latestRelease?.releaseDateFa || '۲۸ آذر ۱۴۰۵'}
            </div>
          </div>
          <div className="py-6 px-4 sm:px-6">
            <div className="text-xs text-slate-500 mb-1">سیستم‌عامل پشتیبانی‌شده</div>
            <div className="text-base font-semibold text-white">Windows 10 / 11 x64</div>
          </div>
          <div className="py-6 px-4 sm:px-6">
            <div className="text-xs text-slate-500 mb-1">تأیید اصالت فایل</div>
            <div className="font-mono text-base font-semibold text-purple-300">SHA-256</div>
          </div>
        </div>
      </section>

      {/* FEATURES BENTO GRID */}
      <section id="features" className="max-w-6xl mx-auto px-5 sm:px-8 py-12 scroll-mt-20">
        <div className="max-w-2xl mb-10 space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold text-white" style={{ textWrap: 'balance' }}>
            امکانات اصلی KOMA Launcher
          </h2>
          <p className="text-sm sm:text-base text-slate-400">
            هر چیزی که برای اجرای سریع، منظم و امن نسخه‌های ماینکرفت و مادها نیاز دارید در یک محیط یکپارچه.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Feature 01 — Wide */}
          <div className="md:col-span-2 rounded-2xl border border-white/[0.08] bg-[#111119] p-7 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 tabular-nums">۰۱. دانلود و نصب هوشمند</span>
              <Zap className="w-5 h-5 text-purple-400" />
            </div>
            <h3 className="text-xl font-bold text-white">موتور دانلود سریع و مقاوم در برابر قطعی</h3>
            <p className="text-sm text-slate-400 leading-relaxed max-w-2xl">
              دانلود هم‌زمان کتابخانه‌ها، مودپک‌های Modrinth و فایل‌های صوتی با بافر ۱۲۸ کیلوبایتی، قابلیت ادامه دانلودهای نصفه‌کاره و بررسی دقیق هش قبل از جایگزینی فایل.
            </p>
          </div>

          {/* Feature 02 */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#111119] p-7 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 tabular-nums">۰۲. امنیت</span>
              <ShieldCheck className="w-5 h-5 text-purple-400" />
            </div>
            <h3 className="text-lg font-bold text-white">آپدیت خودکار با SHA-256</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              بررسی نسخه جدید، دانلود امن و نصب بی‌صدا پس از بسته‌شدن کامل لانچر بدون آسیب به تنظیمات شما.
            </p>
          </div>

          {/* Feature 03 */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#111119] p-7 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 tabular-nums">۰۳. مدیریت جاوا</span>
              <Cpu className="w-5 h-5 text-purple-400" />
            </div>
            <h3 className="text-lg font-bold text-white">پشتیبانی از Java 8، 17 و 21</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              تشخیص خودکار نسخه‌های جاوای نصب‌شده روی ویندوز و رفع خطای CreateProcess error=206 در پروفایل‌های پرماد.
            </p>
          </div>

          {/* Feature 04 — Wide */}
          <div className="md:col-span-2 rounded-2xl border border-white/[0.08] bg-[#111119] p-7 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 tabular-nums">۰۴. محتوای ماینکرفت</span>
              <Layers className="w-5 h-5 text-purple-400" />
            </div>
            <h3 className="text-xl font-bold text-white">مدیریت یکپارچه ماد، شیدر، دنیا و سرورها</h3>
            <p className="text-sm text-slate-400 leading-relaxed max-w-2xl">
              هر پروفایل پوشه کاملاً جداگانه دارد. می‌توانید مستقیم از Modrinth ماد نصب کنید، فایل‌های نصب‌شده را فعال یا غیرفعال کنید و از دنیاهای خود نسخه پشتیبان ZIP بگیرید.
            </p>
          </div>
        </div>
      </section>

      {/* LATEST NEWS SECTION */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div className="space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold text-white">آخرین اخبار و آپدیت‌ها</h2>
            <p className="text-sm text-slate-400">
              اطلاعیه‌های رسمی، گزارش تغییرات نسخه‌ها و بهبودهای فنی لانچر.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'news' })}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-purple-400 hover:text-purple-300 cursor-pointer whitespace-nowrap shrink-0"
          >
            مشاهده همه اخبار
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {featuredNews.map((item) => (
            <article
              key={item.id}
              onClick={() => onNavigate({ page: 'news-detail', id: item.id })}
              className="group rounded-2xl border border-white/[0.08] bg-[#111119] overflow-hidden cursor-pointer hover:border-purple-500/40 transition-colors duration-200 flex flex-col"
            >
              <div className="aspect-[16/10] bg-[#181824] overflow-hidden">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-purple-950/60 to-[#0E0E16]" />
                )}
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="text-xs text-slate-400">
                    <span>{item.category}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{item.dateFa}</span>
                  </div>
                  <h3 className="text-base font-bold text-white group-hover:text-purple-300 transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-400 leading-relaxed line-clamp-2">
                    {item.summary}
                  </p>
                </div>
                <span className="text-xs font-medium text-purple-400 inline-flex items-center gap-1">
                  ادامه مطلب
                  <ArrowLeft className="w-3.5 h-3.5" />
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* BOTTOM CONVERSION CALLOUT */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-6">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111119] px-6 sm:px-12 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl font-bold text-white">آماده شروع با KOMA هستید؟</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              فایل نصب ویندوز را دریافت کنید و در کمتر از یک دقیقه اولین پروفایل ماینکرفت خود را بسازید.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'download' })}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-white bg-purple-600 hover:bg-purple-500 transition-colors koma-cta-glow whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            رفتن به صفحه دانلود
          </button>
        </div>
      </section>
    </div>
  );
}
