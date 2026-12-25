import React, { useEffect, useState } from 'react';
import { Trash2, Plus, Copy, Download, Check, ExternalLink, LogOut, Database } from 'lucide-react';
import { getFriendlyAppwriteError } from '../appwrite';
import {
  appwriteCreateRelease,
  appwriteDeleteNews,
  appwriteDeleteRelease,
  appwriteSaveNews,
  appwriteSaveStatus,
  appwriteSeedFromStatic,
  fetchAppwriteStatus,
} from '../appwriteService';
import {
  DEFAULT_GITHUB_REPO,
  ghCreateRelease,
  ghDeleteNews,
  ghDeleteRelease,
  ghFetchStatus,
  ghSaveNews,
  ghSaveStatus,
  type GitHubSession,
} from '../githubCms';
import type { LauncherRelease, NewsArticle, SiteStatusConfig, WebUser } from '../types';
import { AdminStoreTab } from '../components/AdminStoreTab';
import { AdminEconomyTab } from '../components/AdminEconomyTab';

interface AdminPageProps {
  currentUser: WebUser;
  apiToken: string | null;
  ghSession: GitHubSession | null;
  news: NewsArticle[];
  releases: LauncherRelease[];
  releasesSource: 'appwrite' | 'github' | 'api' | 'static';
  newsSource: 'appwrite' | 'github' | 'api' | 'static';
  onReleasesChange: (next: LauncherRelease[], src: 'appwrite' | 'github') => void;
  onNewsChange: (next: NewsArticle[], src: 'appwrite' | 'github') => void;
  onRefreshData: () => Promise<void>;
  onLogout: () => void;
}

export function AdminPage({
  currentUser,
  apiToken,
  ghSession,
  news,
  releases,
  releasesSource,
  newsSource,
  onReleasesChange,
  onNewsChange,
  onRefreshData,
  onLogout,
}: AdminPageProps) {
  const isAppwrite = currentUser.provider === 'appwrite';
  const activeRepo = ghSession?.repo || DEFAULT_GITHUB_REPO;

  const [tab, setTab] = useState<'store' | 'economy' | 'releases' | 'news' | 'status'>('store');
  const [busy, setBusy] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Release form
  const [relVersion, setRelVersion] = useState('');
  const [relUrl, setRelUrl] = useState(
    `https://github.com/${activeRepo}/releases/download/v1.0.1/KOMA-Launcher-Setup.exe`
  );
  const [relSha256, setRelSha256] = useState('');
  const [relSizeLabel, setRelSizeLabel] = useState('');
  const [relMandatory, setRelMandatory] = useState(false);
  const [relChangelog, setRelChangelog] = useState('');

  // News form
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [newsTitle, setNewsTitle] = useState('');
  const [newsCategory, setNewsCategory] = useState('اطلاعیه');
  const [newsSummary, setNewsSummary] = useState('');
  const [newsImage, setNewsImage] = useState('');
  const [newsContent, setNewsContent] = useState('');
  const [newsPinned, setNewsPinned] = useState(false);

  // Status form
  const [siteStatus, setSiteStatus] = useState<SiteStatusConfig>({
    online: true,
    maintenance: false,
    maintenanceMessage: '',
    estimatedReturn: '',
    latestVersion: releases[0]?.version || '1.0.0',
    minimumVersion: '1.0.0',
  });

  useEffect(() => {
    if (tab !== 'status') return;
    if (isAppwrite) {
      fetchAppwriteStatus().then((cfg) => {
        if (cfg) setSiteStatus(cfg);
      });
    } else if (ghSession) {
      ghFetchStatus(ghSession)
        .then((cfg) => {
          if (cfg) setSiteStatus(cfg);
        })
        .catch(() => {
          // ignore
        });
    }
  }, [tab, isAppwrite, ghSession]);

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="max-w-xl mx-auto px-5 py-20 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">عدم دسترسی به پنل مدیریت</h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          برای دسترسی به پنل مدیریت در <strong>Appwrite Console → Auth → Users</strong> روی حساب خودت بزن و برچسب (Label) با نام{' '}
          <span dir="ltr" className="font-mono text-purple-300">admin</span> را اضافه کن (یا عضو تیم{' '}
          <span dir="ltr" className="font-mono text-purple-300">admins</span> شو)، سپس یک بار رفرش بزن.
        </p>
        <button
          type="button"
          onClick={onLogout}
          className="px-4 py-2 rounded-xl border border-white/15 hover:bg-white/[0.06] text-xs text-slate-200 cursor-pointer"
        >
          خروج از حساب
        </button>
      </div>
    );
  }

  const clearNewsForm = () => {
    setEditingNewsId(null);
    setNewsTitle('');
    setNewsCategory('اطلاعیه');
    setNewsSummary('');
    setNewsImage('');
    setNewsContent('');
    setNewsPinned(false);
  };

  const handleSeedInitial = async () => {
    setStatusMsg(null);
    setBusy(true);
    try {
      const result = await appwriteSeedFromStatic();
      await onRefreshData();
      setStatusMsg({
        type: 'ok',
        text: `${result.releasesCount} نسخه و ${result.newsCount} خبر اولیه با موفقیت در Appwrite ذخیره شد.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: getFriendlyAppwriteError(err, 'خطا در انتقال داده‌ها.') });
    } finally {
      setBusy(false);
    }
  };

  const handleReleaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setBusy(true);
    try {
      if (isAppwrite) {
        const next = await appwriteCreateRelease({
          version: relVersion,
          downloadUrl: relUrl,
          sha256: relSha256,
          fileSizeLabel: relSizeLabel,
          mandatory: relMandatory,
          isLatest: true,
          changelog: relChangelog,
        });
        onReleasesChange(next, 'appwrite');
        setStatusMsg({
          type: 'ok',
          text: `نسخه ${relVersion} در دیتابیس ابری Appwrite ذخیره شد و بلافاصله برای همه کاربران نمایش داده می‌شود!`,
        });
      } else if (ghSession) {
        const next = await ghCreateRelease(ghSession, {
          version: relVersion,
          downloadUrl: relUrl,
          sha256: relSha256,
          fileSizeLabel: relSizeLabel,
          mandatory: relMandatory,
          isLatest: true,
          changelog: relChangelog,
        });
        onReleasesChange(next, 'github');
        setStatusMsg({
          type: 'ok',
          text: 'نسخه جدید مستقیماً در مخزن GitHub ذخیره شد! ظرف ۱ تا ۲ دقیقه سایت و آپدیت خودکار لانچر به‌روز می‌شوند.',
        });
      }
      setRelVersion('');
      setRelSha256('');
      setRelSizeLabel('');
      setRelMandatory(false);
      setRelChangelog('');
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: isAppwrite
          ? getFriendlyAppwriteError(err, 'خطا در ثبت نسخه.')
          : err instanceof Error
            ? err.message
            : 'خطا در ثبت نسخه.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRelease = async (id: string) => {
    setStatusMsg(null);
    setBusy(true);
    try {
      if (isAppwrite) {
        const next = await appwriteDeleteRelease(id);
        onReleasesChange(next, 'appwrite');
      } else if (ghSession) {
        const next = await ghDeleteRelease(ghSession, id);
        onReleasesChange(next, 'github');
      }
      setStatusMsg({ type: 'ok', text: 'نسخه حذف شد.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: isAppwrite
          ? getFriendlyAppwriteError(err, 'خطا در حذف نسخه.')
          : err instanceof Error
            ? err.message
            : 'خطا در حذف نسخه.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleNewsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setBusy(true);
    try {
      const payload = {
        title: newsTitle,
        category: newsCategory,
        summary: newsSummary,
        imageUrl: newsImage,
        content: newsContent,
        pinned: newsPinned,
      };
      if (isAppwrite) {
        const next = await appwriteSaveNews(editingNewsId, payload);
        onNewsChange(next, 'appwrite');
      } else if (ghSession) {
        const next = await ghSaveNews(ghSession, editingNewsId, payload);
        onNewsChange(next, 'github');
      }
      clearNewsForm();
      setStatusMsg({
        type: 'ok',
        text: editingNewsId ? 'خبر با موفقیت ویرایش شد.' : 'خبر جدید منتشر شد.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: isAppwrite
          ? getFriendlyAppwriteError(err, 'خطا در ذخیره خبر.')
          : err instanceof Error
            ? err.message
            : 'خطا در ذخیره خبر.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteNews = async (id: string) => {
    setStatusMsg(null);
    setBusy(true);
    try {
      if (isAppwrite) {
        const next = await appwriteDeleteNews(id);
        onNewsChange(next, 'appwrite');
      } else if (ghSession) {
        const next = await ghDeleteNews(ghSession, id);
        onNewsChange(next, 'github');
      }
      setStatusMsg({ type: 'ok', text: 'خبر حذف شد.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: isAppwrite
          ? getFriendlyAppwriteError(err, 'خطا در حذف خبر.')
          : err instanceof Error
            ? err.message
            : 'خطا در حذف خبر.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setBusy(true);
    try {
      if (isAppwrite) {
        await appwriteSaveStatus(siteStatus);
      } else if (ghSession) {
        await ghSaveStatus(ghSession, siteStatus);
      }
      setStatusMsg({ type: 'ok', text: 'وضعیت سرور و حالت نگهداری ذخیره شد.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: isAppwrite
          ? getFriendlyAppwriteError(err, 'خطا در ذخیره وضعیت.')
          : err instanceof Error
            ? err.message
            : 'خطا در ذخیره وضعیت.',
      });
    } finally {
      setBusy(false);
    }
  };

  const copyReleasesJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(releases, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      setStatusMsg({ type: 'err', text: 'امکان کپی در کلیپ‌بورد وجود ندارد.' });
    }
  };

  const downloadReleasesJson = () => {
    const blob = new Blob([JSON.stringify(releases, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'releases.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const showSeedButton = isAppwrite && (releasesSource === 'static' || newsSource === 'static');
  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500';

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold text-white">پنل مدیریت KOMA</h1>
          <p className="text-sm text-slate-400">
            {isAppwrite
              ? 'متصل به دیتابیس ابری Appwrite — تمامی تغییرات بلافاصله برای همه کاربران ذخیره و نمایش داده می‌شوند.'
              : `متصل مستقیم به مخزن ${activeRepo} روی GitHub.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {showSeedButton && (
            <button
              type="button"
              disabled={busy}
              onClick={handleSeedInitial}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 disabled:opacity-50 text-xs font-semibold text-purple-200 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              وارد کردن داده‌های اولیه
            </button>
          )}
          {!isAppwrite && ghSession && (
            <a
              href={`https://github.com/${ghSession.repo}/actions`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 hover:bg-white/[0.06] text-xs text-slate-200"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              مشاهده Deploy در Actions
            </a>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 hover:bg-white/[0.06] text-xs text-slate-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            خروج
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08] w-fit">
        {(
          [
            { id: 'store', label: 'فروشگاه (KOMA Store)' },
            { id: 'economy', label: 'اقتصاد و دعوت (Coin / Referral)' },
            { id: 'releases', label: 'نسخه‌های لانچر' },
            { id: 'news', label: 'مدیریت اخبار' },
            { id: 'status', label: 'وضعیت سرور' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setStatusMsg(null);
              setTab(t.id);
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap ${
              tab === t.id ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl px-4 py-3 text-xs leading-relaxed ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
              : 'bg-red-500/10 border border-red-500/30 text-red-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {tab === 'store' && (
        <AdminStoreTab currentUser={currentUser} apiToken={apiToken} />
      )}

      {tab === 'economy' && (
        <AdminEconomyTab currentUser={currentUser} apiToken={apiToken} />
      )}

      {tab === 'releases' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleReleaseSubmit}
            className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4 h-fit"
          >
            <h2 className="text-base font-bold text-white">انتشار نسخه جدید</h2>
            <input
              value={relVersion}
              onChange={(e) => {
                const v = e.target.value;
                setRelVersion(v);
                if (v.trim()) {
                  setRelUrl(
                    `https://github.com/${activeRepo}/releases/download/v${v.trim().replace(/^v/, '')}/KOMA-Launcher-Setup.exe`
                  );
                }
              }}
              placeholder="شماره نسخه (مثلاً 1.0.1)"
              dir="ltr"
              className={inputClass}
              required
            />
            <input
              value={relUrl}
              onChange={(e) => setRelUrl(e.target.value)}
              placeholder="لینک دانلود مستقیم (GitHub Releases HTTPS)"
              dir="ltr"
              className={inputClass}
              required
            />
            <input
              value={relSha256}
              onChange={(e) => setRelSha256(e.target.value)}
              placeholder="SHA-256 فایل نصب (اختیاری)"
              dir="ltr"
              className={inputClass}
            />
            <input
              value={relSizeLabel}
              onChange={(e) => setRelSizeLabel(e.target.value)}
              placeholder="حجم فایل (مثلاً 68.4 MB)"
              className={inputClass}
            />
            <textarea
              value={relChangelog}
              onChange={(e) => setRelChangelog(e.target.value)}
              placeholder="تغییرات نسخه (هر مورد در یک خط)"
              rows={4}
              className={inputClass}
            />
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={relMandatory}
                onChange={(e) => setRelMandatory(e.target.checked)}
                className="accent-purple-500"
              />
              آپدیت اجباری (لانچر کاربر را به نصب ملزم کند)
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
            >
              {busy ? 'در حال ذخیره...' : isAppwrite ? 'ذخیره و انتشار در Appwrite' : 'ذخیره و انتشار در GitHub'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4 h-fit">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-400">
                منبع فعلی:{' '}
                {releasesSource === 'appwrite'
                  ? 'دیتابیس ابری Appwrite'
                  : releasesSource === 'github'
                    ? 'مخزن GitHub'
                    : 'فایل اولیه releases.json'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copyReleasesJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/[0.06] text-xs text-slate-200 cursor-pointer"
                >
                  {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedJson ? 'کپی شد' : 'کپی JSON'}
                </button>
                <button
                  type="button"
                  onClick={downloadReleasesJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/[0.06] text-xs text-slate-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  دانلود JSON
                </button>
              </div>
            </div>

            <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#111119]">
              {releases.map((rel) => (
                <div key={rel.id} className="p-5 flex items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="text-sm font-semibold text-white">
                      {rel.name} {rel.isLatest ? '· آخرین نسخه' : ''} {rel.mandatory ? '· اجباری' : ''}
                    </div>
                    <div className="text-xs text-slate-400 tabular-nums">
                      {rel.releaseDateFa} · {rel.fileSizeLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDeleteRelease(rel.id)}
                    aria-label="حذف نسخه"
                    className="text-slate-400 hover:text-red-400 disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'news' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleNewsSubmit}
            className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4 h-fit"
          >
            <h2 className="text-base font-bold text-white">
              {editingNewsId ? 'ویرایش خبر' : 'انتشار خبر جدید'}
            </h2>
            <input
              value={newsTitle}
              onChange={(e) => setNewsTitle(e.target.value)}
              placeholder="عنوان خبر"
              className={inputClass}
              required
            />
            <input
              value={newsCategory}
              onChange={(e) => setNewsCategory(e.target.value)}
              placeholder="دسته‌بندی (مثلاً انتشار نسخه)"
              className={inputClass}
            />
            <input
              value={newsImage}
              onChange={(e) => setNewsImage(e.target.value)}
              placeholder="آدرس تصویر (اختیاری - HTTPS)"
              dir="ltr"
              className={inputClass}
            />
            <textarea
              value={newsSummary}
              onChange={(e) => setNewsSummary(e.target.value)}
              placeholder="خلاصه کوتاه خبر"
              rows={2}
              className={inputClass}
              required
            />
            <textarea
              value={newsContent}
              onChange={(e) => setNewsContent(e.target.value)}
              placeholder="متن کامل خبر (پاراگراف‌ها را با یک خط خالی جدا کنید)"
              rows={5}
              className={inputClass}
              required
            />
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newsPinned}
                onChange={(e) => setNewsPinned(e.target.checked)}
                className="accent-purple-500"
              />
              سنجاق کردن در بالای اخبار
            </label>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {busy ? 'در حال ذخیره...' : editingNewsId ? 'ذخیره ویرایش' : 'انتشار خبر'}
              </button>
              {editingNewsId && (
                <button
                  type="button"
                  onClick={clearNewsForm}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  انصراف
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#111119] h-fit">
            {news.map((item) => (
              <div key={item.id} className="p-5 flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="text-sm font-semibold text-white truncate">{item.title}</div>
                  <div className="text-xs text-slate-400">
                    {item.category} · {item.dateFa}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNewsId(item.id);
                      setNewsTitle(item.title);
                      setNewsCategory(item.category);
                      setNewsSummary(item.summary);
                      setNewsImage(item.imageUrl);
                      setNewsContent(item.content.join('\n\n'));
                      setNewsPinned(item.pinned);
                    }}
                    className="text-xs text-purple-400 hover:text-purple-300 cursor-pointer"
                  >
                    ویرایش
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDeleteNews(item.id)}
                    aria-label="حذف خبر"
                    className="text-slate-400 hover:text-red-400 disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'status' && (
        <form
          onSubmit={handleStatusSubmit}
          className="max-w-xl rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-white">وضعیت سرور و حالت نگهداری لانچر</h2>
          <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={siteStatus.online}
              onChange={(e) => setSiteStatus((s) => ({ ...s, online: e.target.checked }))}
              className="accent-purple-500"
            />
            سرویس آنلاین است
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={siteStatus.maintenance}
              onChange={(e) => setSiteStatus((s) => ({ ...s, maintenance: e.target.checked }))}
              className="accent-purple-500"
            />
            فعال‌سازی حالت نگهداری (Maintenance Mode)
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-slate-300">پیام حالت نگهداری</span>
            <textarea
              value={siteStatus.maintenanceMessage}
              onChange={(e) => setSiteStatus((s) => ({ ...s, maintenanceMessage: e.target.value }))}
              rows={3}
              placeholder="در حال ارتقای سرورها هستیم..."
              className={inputClass}
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">آخرین نسخه</span>
              <input
                value={siteStatus.latestVersion}
                onChange={(e) => setSiteStatus((s) => ({ ...s, latestVersion: e.target.value }))}
                dir="ltr"
                className={inputClass}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">حداقل نسخه مجاز</span>
              <input
                value={siteStatus.minimumVersion}
                onChange={(e) => setSiteStatus((s) => ({ ...s, minimumVersion: e.target.value }))}
                dir="ltr"
                className={inputClass}
              />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs text-slate-300">زمان تخمینی بازگشت</span>
            <input
              value={siteStatus.estimatedReturn}
              onChange={(e) => setSiteStatus((s) => ({ ...s, estimatedReturn: e.target.value }))}
              placeholder="مثلاً ۳۰ دقیقه دیگر"
              className={inputClass}
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
          >
            {busy ? 'در حال ذخیره...' : 'ذخیره تنظیمات وضعیت'}
          </button>
        </form>
      )}
    </div>
  );
}
