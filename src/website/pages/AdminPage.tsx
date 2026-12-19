import React, { useEffect, useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { adminApi } from '../api';
import type { LauncherRelease, NewsArticle, WebUser } from '../types';

interface AdminPageProps {
  token: string;
  currentUser: WebUser;
  news: NewsArticle[];
  releases: LauncherRelease[];
  onRefreshData: () => Promise<void>;
}

export function AdminPage({ token, currentUser, news, releases, onRefreshData }: AdminPageProps) {
  const [tab, setTab] = useState<'news' | 'releases' | 'users'>('news');
  const [users, setUsers] = useState<WebUser[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // News form
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [newsTitle, setNewsTitle] = useState('');
  const [newsCategory, setNewsCategory] = useState('اطلاعیه');
  const [newsSummary, setNewsSummary] = useState('');
  const [newsImage, setNewsImage] = useState('');
  const [newsContent, setNewsContent] = useState('');

  // Release form
  const [relVersion, setRelVersion] = useState('');
  const [relUrl, setRelUrl] = useState('');
  const [relSha256, setRelSha256] = useState('');
  const [relSizeLabel, setRelSizeLabel] = useState('');
  const [relMandatory, setRelMandatory] = useState(false);
  const [relChangelog, setRelChangelog] = useState('');

  const loadUsers = async () => {
    const res = await adminApi.listUsers(token);
    if (res.ok && Array.isArray(res.data)) {
      setUsers(res.data);
    } else if (!res.ok) {
      setStatusMsg({ type: 'err', text: res.error || 'خطا در دریافت لیست کاربران.' });
    }
  };

  useEffect(() => {
    if (tab === 'users') {
      loadUsers();
    }
  }, [tab]);

  const clearNewsForm = () => {
    setEditingNewsId(null);
    setNewsTitle('');
    setNewsCategory('اطلاعیه');
    setNewsSummary('');
    setNewsImage('');
    setNewsContent('');
  };

  const handleNewsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const payload = {
      title: newsTitle.trim(),
      category: newsCategory.trim() || 'اطلاعیه',
      summary: newsSummary.trim(),
      imageUrl: newsImage.trim(),
      content: newsContent.trim(),
    };
    const res = editingNewsId
      ? await adminApi.updateNews(token, editingNewsId, payload)
      : await adminApi.createNews(token, payload);
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: res.error || 'خطا در ثبت خبر.' });
      return;
    }
    clearNewsForm();
    await onRefreshData();
    setStatusMsg({ type: 'ok', text: editingNewsId ? 'خبر با موفقیت ویرایش شد.' : 'خبر جدید منتشر شد.' });
  };

  const handleDeleteNews = async (id: string) => {
    const res = await adminApi.deleteNews(token, id);
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: res.error || 'خطا در حذف خبر.' });
      return;
    }
    await onRefreshData();
    setStatusMsg({ type: 'ok', text: 'خبر حذف شد.' });
  };

  const handleReleaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const res = await adminApi.createRelease(token, {
      version: relVersion.trim(),
      downloadUrl: relUrl.trim(),
      sha256: relSha256.trim(),
      fileSizeLabel: relSizeLabel.trim(),
      mandatory: relMandatory,
      isLatest: true,
      changelog: relChangelog,
    });
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: res.error || 'خطا در انتشار نسخه.' });
      return;
    }
    setRelVersion('');
    setRelUrl('');
    setRelSha256('');
    setRelSizeLabel('');
    setRelMandatory(false);
    setRelChangelog('');
    await onRefreshData();
    setStatusMsg({ type: 'ok', text: 'نسخه جدید منتشر شد.' });
  };

  const handleDeleteRelease = async (id: string) => {
    const res = await adminApi.deleteRelease(token, id);
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: res.error || 'خطا در حذف نسخه.' });
      return;
    }
    await onRefreshData();
    setStatusMsg({ type: 'ok', text: 'نسخه حذف شد.' });
  };

  const handleRoleToggle = async (u: WebUser) => {
    const nextRole = u.role === 'ADMIN' ? 'USER' : 'ADMIN';
    const res = await adminApi.setUserRole(token, u.id, nextRole);
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: res.error || 'خطا در تغییر دسترسی.' });
      return;
    }
    await loadUsers();
    setStatusMsg({ type: 'ok', text: `نقش ${u.username} به ${nextRole === 'ADMIN' ? 'مدیر' : 'کاربر عادی'} تغییر کرد.` });
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500';

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="max-w-xl mx-auto px-5 py-20 text-center space-y-3">
        <h1 className="text-2xl font-bold text-white">عدم دسترسی</h1>
        <p className="text-sm text-slate-400">این بخش فقط برای مدیران سیستم فعال است.</p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-white">پنل مدیریت KOMA</h1>
        <p className="text-sm text-slate-400">
          تمامی درخواست‌های این بخش روی سرور با بررسی نقش مدیر احراز هویت می‌شوند.
        </p>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08] w-fit">
        {(
          [
            { id: 'news', label: 'مدیریت اخبار' },
            { id: 'releases', label: 'نسخه‌های لانچر' },
            { id: 'users', label: 'کاربران' },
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
          className={`rounded-xl px-4 py-3 text-xs ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
              : 'bg-red-500/10 border border-red-500/30 text-red-200'
          }`}
        >
          {statusMsg.text}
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
            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white cursor-pointer"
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
                    }}
                    className="text-xs text-purple-400 hover:text-purple-300 cursor-pointer"
                  >
                    ویرایش
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteNews(item.id)}
                    aria-label="حذف خبر"
                    className="text-slate-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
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
              placeholder="SHA-256 فایل نصب"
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
              className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white cursor-pointer"
            >
              ثبت و انتشار نسخه
            </button>
          </form>

          <div className="lg:col-span-7 divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#111119] h-fit">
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
                  onClick={() => handleDeleteRelease(rel.id)}
                  aria-label="حذف نسخه"
                  className="text-slate-400 hover:text-red-400 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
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
                        onClick={() => handleRoleToggle(u)}
                        className="text-xs text-purple-400 hover:text-purple-300 cursor-pointer"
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
    </div>
  );
}
