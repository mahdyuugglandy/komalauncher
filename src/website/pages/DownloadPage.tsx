import React, { useState } from 'react';
import { Check, Copy, Download, ShieldCheck, Monitor } from 'lucide-react';
import type { LauncherRelease } from '../types';
import { safeExternalHref } from '../api';

interface DownloadPageProps {
  releases: LauncherRelease[];
  source: 'appwrite' | 'github' | 'api' | 'static';
}

export function DownloadPage({ releases, source }: DownloadPageProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadMessage, setDownloadMessage] = useState('');

  const latest = releases.find((r) => r.isLatest) || releases[0] || null;
  const previous = latest ? releases.filter((r) => r.id !== latest.id) : [];

  const copyHash = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadClick = (rel: LauncherRelease) => {
    setDownloadMessage(
      `درخواست دانلود فایل ${rel.fileName} (نسخه ${rel.version}) آغاز شد. پس از دریافت فایل می‌توانید مقدار SHA-256 آن را با کد زیر تطبیق دهید.`
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-8 py-14 space-y-12">
      <div className="space-y-3">
        <p className="text-xs text-purple-300/90 font-medium">
          توزیع رسمی از طریق GitHub Releases ·{' '}
          {source === 'appwrite'
            ? 'همگام‌سازی زنده با Appwrite'
            : source === 'github'
              ? 'همگام‌سازی زنده با مخزن GitHub'
              : source === 'api'
                ? 'متصل به API'
                : 'مخزن رسمی GitHub Pages'}
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold text-white">دانلود KOMA Launcher</h1>
        <p className="text-sm sm:text-base text-slate-400 max-w-2xl leading-relaxed">
          آخرین نسخه پایدار نصاب ویندوز را به‌صورت مستقیم دریافت کنید. تمام اطلاعات پروفایل‌ها و دنیاهای شما هنگام ارتقا روی نسخه قبلی حفظ می‌شوند.
        </p>
      </div>

      {latest ? (
        <section className="rounded-2xl border border-white/[0.09] bg-[#111119] p-6 sm:p-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
            <div className="space-y-2">
              <div className="text-xs text-slate-400 tabular-nums">
                <span>آخرین نسخه پایدار</span>
                <span className="mx-1.5">·</span>
                <span>{latest.releaseDateFa}</span>
                {latest.mandatory && (
                  <>
                    <span className="mx-1.5">·</span>
                    <span className="text-amber-300 font-medium">آپدیت مهم</span>
                  </>
                )}
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white">
                {latest.name}
              </h2>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-slate-300 pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <Monitor className="w-4 h-4 text-purple-400" />
                  {latest.os}
                </span>
                <span className="tabular-nums">حجم فایل: {latest.fileSizeLabel}</span>
                <span className="font-mono text-xs text-slate-400">{latest.fileName}</span>
              </div>
            </div>

            <a
              href={safeExternalHref(latest.downloadUrl)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleDownloadClick(latest)}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl text-sm font-semibold text-white bg-purple-600 hover:bg-purple-500 transition-colors koma-cta-glow whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              دانلود مستقیم فایل نصب
            </a>
          </div>

          {downloadMessage && (
            <div
              role="status"
              className="rounded-xl border border-purple-500/30 bg-purple-500/10 px-4 py-3 text-sm text-purple-200"
            >
              {downloadMessage}
            </div>
          )}

          {/* SHA-256 Verification */}
          <div className="rounded-xl border border-white/[0.07] bg-[#0B0B11] p-4 space-y-2">
            <div className="flex items-center justify-between gap-4">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-300">
                <ShieldCheck className="w-4 h-4 text-purple-400" />
                امضای SHA-256 فایل نصب
              </div>
              <button
                type="button"
                onClick={() => copyHash(latest.id, latest.sha256)}
                className="inline-flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 cursor-pointer whitespace-nowrap"
              >
                {copiedId === latest.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === latest.id ? 'کپی شد' : 'کپی'}
              </button>
            </div>
            <div dir="ltr" className="font-mono text-xs text-slate-400 break-all select-all">
              {latest.sha256}
            </div>
          </div>

          {/* Changelog */}
          <div className="space-y-3">
            <h3 className="text-base font-bold text-white">تغییرات این نسخه</h3>
            <ul className="space-y-2.5 text-sm text-slate-300 leading-relaxed list-disc pr-5">
              {latest.changelog.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        </section>
      ) : (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111119] p-10 text-center text-sm text-slate-400">
          هنوز هیچ نسخه‌ای برای دانلود ثبت نشده است.
        </div>
      )}

      {/* Previous Releases Archive */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-white">فهرست نسخه‌های قبلی</h2>
        {previous.length === 0 ? (
          <p className="text-sm text-slate-400 rounded-xl border border-white/[0.07] bg-[#111119] px-5 py-6">
            نسخه ۱.۰.۰ اولین انتشار رسمی KOMA Launcher است. نسخه‌های بعدی پس از انتشار در این جدول نمایش داده می‌شوند.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#111119]">
            <table className="w-full text-sm text-right">
              <thead className="border-b border-white/[0.07] text-xs text-slate-400">
                <tr>
                  <th className="py-3.5 px-4 font-medium">نسخه</th>
                  <th className="py-3.5 px-4 font-medium">تاریخ انتشار</th>
                  <th className="py-3.5 px-4 font-medium">حجم</th>
                  <th className="py-3.5 px-4 font-medium">سیستم‌عامل</th>
                  <th className="py-3.5 px-4 font-medium">SHA-256</th>
                  <th className="py-3.5 px-4 font-medium">دریافت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {previous.map((rel) => (
                  <tr key={rel.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 font-mono text-white tabular-nums">{rel.version}</td>
                    <td className="py-3.5 px-4 text-slate-300">{rel.releaseDateFa}</td>
                    <td className="py-3.5 px-4 text-slate-300 tabular-nums">{rel.fileSizeLabel}</td>
                    <td className="py-3.5 px-4 text-slate-400">{rel.os}</td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-500" dir="ltr">
                      {rel.sha256.slice(0, 14)}…
                    </td>
                    <td className="py-3.5 px-4">
                      <a
                        href={safeExternalHref(rel.downloadUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-purple-400 hover:text-purple-300 font-medium whitespace-nowrap"
                      >
                        دانلود
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
