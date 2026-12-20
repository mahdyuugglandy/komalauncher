import React, { useEffect, useState } from 'react';
import { Trash2, Plus, Copy, Download, Database, Check } from 'lucide-react';
import { adminApi } from '../api';
import {
  adminCloudCreateNews,
  adminCloudCreateRelease,
  adminCloudDeleteNews,
  adminCloudDeleteRelease,
  adminCloudListUsers,
  adminCloudSaveStatus,
  adminCloudSeedFromStatic,
  adminCloudSetUserRole,
  adminCloudUpdateNews,
  fetchCloudStatus,
} from '../cloudService';
import { getFriendlyFirebaseError } from '../firebase';
import type { LauncherRelease, NewsArticle, SiteStatusConfig, WebUser } from '../types';

interface AdminPageProps {
  token: string;
  currentUser: WebUser;
  news: NewsArticle[];
  releases: LauncherRelease[];
  releasesSource: 'cloud' | 'api' | 'static';
  newsSource: 'cloud' | 'api' | 'static';
  onRefreshData: () => Promise<void>;
}

export function AdminPage({
  token,
  currentUser,
  news,
  releases,
  releasesSource,
  newsSource,
  onRefreshData,
}: AdminPageProps) {
  const isCloud = currentUser.provider === 'google' || token === 'firebase';
  const [tab, setTab] = useState<'releases' | 'news' | 'users' | 'status'>('releases');
  const [users, setUsers] = useState<WebUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // News form
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [newsTitle, setNewsTitle] = useState('');
  const [newsCategory, setNewsCategory] = useState('اطلاعیه');
  const [newsSummary, setNewsSummary] = useState('');
  const [newsImage, setNewsImage] = useState('');
  const [newsContent, setNewsContent] = useState('');
  const [newsPinned, setNewsPinned] = useState(false);

  // Release form
  const [relVersion, setRelVersion] = useState('');
  const [relUrl, setRelUrl] = useState('');
  const [relSha256, setRelSha256] = useState('');
  const [relSizeLabel, setRelSizeLabel] = useState('');
  const [relMandatory, setRelMandatory] = useState(false);
  const [relChangelog, setRelChangelog] = useState('');

  // Status / Maintenance form
  const [siteStatus, setSiteStatus] = useState<SiteStatusConfig>({
    online: true,
    maintenance: false,
    maintenanceMessage: '',
    estimatedReturn: '',
    latestVersion: releases[0]?.version || '1.0.0',
    minimumVersion: '1.0.0',
  });

  const loadUsers = async () => {
    try {
      if (isCloud) {
        const list = await adminCloudListUsers();
        setUsers(list);
      } else {
        const res = await adminApi.listUsers(token);
        if (res.ok && Array.isArray(res.data)) {
          setUsers(res.data);
        } else if (!res.ok) {
          setStatusMsg({ type: 'err', text: res.error || 'خطا در دریافت لیست کاربران.' });
        }
      }
    } catch (err) {
      setStatusMsg({ type: 'err', text: getFriendlyFirebaseError(err, 'خطا در دریافت لیست کاربران.') });
    }
  };

  useEffect(() => {
    if (tab === 'users') {
      void loadUsers();
    }
    if (tab === 'status' && isCloud) {
      fetchCloudStatus().then((cfg) => {
        if (cfg) setSiteStatus(cfg);
      });
    }
  }, [tab, isCloud]);

  const clearNewsForm = () => {
    setEditingNewsId(null);
    setNewsTitle('');
    setNewsCategory('اطلاعیه');
    setNewsSummary('');
    setNewsImage('');
    setNewsContent('');
    setNewsPinned(false);
  };

  const handleSeedInitialData = async () => {
    if (!isCloud) return;
    setStatusMsg(null);
    setBusy(true);
    try {
      const result = await adminCloudSeedFromStatic(currentUser.id);
      await onRefreshData();
      setStatusMsg({
        type: 'ok',
        text: `${result.releasesCount} نسخه و ${result.newsCount} خبر اولیه با موفقیت در دیتابیس ابری ذخیره شد.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: getFriendlyFirebaseError(err, 'خطا در انتقال داده‌های اولیه.') });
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
        title: newsTitle.trim(),
        category: newsCategory.trim() || 'اطلاعیه',
        summary: newsSummary.trim(),
        imageUrl: newsImage.trim(),
        content: newsContent.trim(),
        pinned: newsPinned,
      };
      if (isCloud) {
        if (editingNewsId) {
          await adminCloudUpdateNews(editingNewsId, payload);
        } else {
          await adminCloudCreateNews(currentUser.id, payload);
        }
      } else {
        const res = editingNewsId
          ? await adminApi.updateNews(token, editingNewsId, payload)
          : await adminApi.createNews(token, payload);
        if (!res.ok) throw new Error(res.error || 'خطا در ثبت خبر.');
      }
      clearNewsForm();
      await onRefreshData();
      setStatusMsg({
        type: 'ok',
        text: editingNewsId
          ? 'خبر با موفقیت ویرایش و برای همه کاربران ذخیره شد.'
          : 'خبر جدید منتشر شد و برای همه کاربران قابل مشاهده است.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: getFriendlyFirebaseError(err, err instanceof Error ? err.message : 'خطا در ثبت خبر.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteNews = async (id: string) => {
    setStatusMsg(null);
    setBusy(true);
    try {
      if (isCloud) {
        await adminCloudDeleteNews(id);
      } else {
        const res = await adminApi.deleteNews(token, id);
        if (!res.ok) throw new Error(res.error || 'خطا در حذف خبر.');
      }
      await onRefreshData();
      setStatusMsg({ type: 'ok', text: 'خبر حذف شد.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: getFriendlyFirebaseError(err, err instanceof Error ? err.message : 'خطا در حذف خبر.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReleaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setBusy(true);
    try {
      const payload = {
        version: relVersion.trim(),
        downloadUrl: relUrl.trim(),
        sha256: relSha256.trim(),
        fileSizeLabel: relSizeLabel.trim(),
        mandatory: relMandatory,
        isLatest: true,
        changelog: relChangelog,
      };
      if (isCloud) {
        await adminCloudCreateRelease(currentUser.id, payload);
      } else {
        const res = await adminApi.createRelease(token, payload);
        if (!res.ok) throw new Error(res.error || 'خطا در انتشار نسخه.');
      }
      setRelVersion('');
      setRelUrl('');
      setRelSha256('');
      setRelSizeLabel('');
      setRelMandatory(false);
      setRelChangelog('');
      await onRefreshData();
      setStatusMsg({
        type: 'ok',
        text: `نسخه ${payload.version} با موفقیت در دیتابیس ابری ذخیره شد و بلافاصله برای همه کاربران نمایش داده می‌شود.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: getFriendlyFirebaseError(err, err instanceof Error ? err.message : 'خطا در انتشار نسخه.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRelease = async (id: string) => {
    setStatusMsg(null);
    setBusy(true);
    try {
      if (isCloud) {
        await adminCloudDeleteRelease(id);
      } else {
        const res = await adminApi.deleteRelease(token, id);
        if (!res.ok) throw new Error(res.error || 'خطا در حذف نسخه.');
      }
      await onRefreshData();
      setStatusMsg({ type: 'ok', text: 'نسخه حذف شد.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: getFriendlyFirebaseError(err, err instanceof Error ? err.message : 'خطا در حذف نسخه.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRoleToggle = async (u: WebUser) => {
    const nextRole = u.role === 'ADMIN' ? 'USER' : 'ADMIN';
    setStatusMsg(null);
    setBusy(true);
    try {
      if (isCloud) {
        await adminCloudSetUserRole(currentUser.id, u, nextRole);
      } else {
        const res = await adminApi.setUserRole(token, u.id, nextRole);
        if (!res.ok) throw new Error(res.error || 'خطا در تغییر دسترسی.');
      }
      await loadUsers();
      setStatusMsg({
        type: 'ok',
        text: `نقش ${u.username} به ${nextRole === 'ADMIN' ? 'مدیر' : 'کاربر عادی'} تغییر کرد.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: getFriendlyFirebaseError(err, err instanceof Error ? err.message : 'خطا در تغییر دسترسی.'),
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
      await adminCloudSaveStatus(currentUser.id, siteStatus);
      setStatusMsg({ type: 'ok', text: 'وضعیت سرور و تنظیمات نگهداری ذخیره شد.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: getFriendlyFirebaseError(err, err instanceof Error ? err.message : 'خطا در ذخیره وضعیت.'),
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

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500';

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="max-w-xl mx-auto px-5 py-20 text-center space-y-3">
        <h1 className="text-2xl font-bold text-white">عدم دسترسی</h1>
        <p className="text-sm text-slate-400">
          این بخش فقط برای مدیران سیستم فعال است.
        </p>
      </div>
    );
  }

  const showSeedBanner = isCloud && (releasesSource === 'static' || newsSource === 'static');

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold text-white">پنل مدیریت KOMA</h1>
          <p className="text-sm text-slate-400">
            تمامی تغییرات در دیتابیس ابری ذخیره می‌شوند و بلافاصله برای تمام بازدیدکنندگان سایت و GitHub Pages نمایش داده می‌شوند.
          </p>
        </div>

        {showSeedBanner && (
          <button
            type="button"
            disabled={busy}
            onClick={handleSeedInitialData}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 disabled:opacity-50 text-xs font-semibold text-purple-200 cursor-pointer shrink-0"
          >
            <Database className="w-4 h-4" />
            وارد کردن نسخه‌ها و اخبار اولیه به دیتابیس ابری
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08] w-fit">
        {(
          [
            { id: 'releases', label: 'نسخه‌های لانچر' },
            { id: 'news', label: 'مدیریت اخبار' },
            { id: 'users', label: 'کاربران' },
            ...(isCloud ? [{ id: 'status', label: 'وضعیت سرور' } as const] : []),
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

      {tab === 'releases' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleReleaseSubmit}
            className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4 h-fit"
          >
            <h2 className="text-base font-bold text-white">انتشار نسخه جدید</h2>
            <input
              value={relVersion}
              onChange={(e) => setRelVersion(e.target.value)}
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
              {busy ? 'در حال ذخیره...' : 'ثبت و انتشار نسخه'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4 h-fit">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-400">
                منبع فعلی: {releasesSource === 'cloud' ? 'دیتابیس ابری (ذخیره دائمی)' : releasesSource === 'api' ? 'سرور API' : 'فایل اولیه releases.json'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copyReleasesJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/[0.06] text-xs text-slate-200 cursor-pointer"
                >
                  {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedJson ? 'کپی شد' : 'کپی releases.json'}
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
                {editingNewsId ? 'ذخیره ویرایش' : 'انتشار خبر'}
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

      {tab === 'users' && (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#111119]">
          <table className="w-full text-sm text-right">
            <thead className="border-b border-white/[0.07] text-xs text-slate-400">
              <tr>
                <th className="py-3.5 px-4 font-medium">نام کاربری</th>
                <th className="py-3.5 px-4 font-medium">ایمیل</th>
                <th className="py-3.5 px-4 font-medium">تاریخ عضویت</th>
                <th className="py-3.5 px-4 font-medium">نقش</th>
                <th className="py-3.5 px-4 font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3.5 px-4 text-white font-medium">{u.username}</td>
                  <td className="py-3.5 px-4 text-slate-400 font-mono text-xs" dir="ltr">
                    {u.email}
                  </td>
                  <td className="py-3.5 px-4 text-slate-300">{u.createdAtFa}</td>
                  <td className="py-3.5 px-4 text-slate-300">
                    {u.role === 'ADMIN' ? 'مدیر' : 'کاربر'}
                  </td>
                  <td className="py-3.5 px-4">
                    {u.id !== currentUser.id ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRoleToggle(u)}
                        className="text-xs text-purple-400 hover:text-purple-300 disabled:opacity-40 cursor-pointer"
                      >
                        {u.role === 'ADMIN' ? 'تغییر به کاربر' : 'ارتقا به مدیر'}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500">حساب فعلی</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'status' && isCloud && (
        <form
          onSubmit={handleStatusSubmit}
          className="max-w-xl rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-white">وضعیت سرور و حالت تعمیر</h2>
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
