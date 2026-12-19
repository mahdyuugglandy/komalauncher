import React, { useMemo, useState } from 'react';
import { ArrowRight, ArrowLeft } from 'lucide-react';
import type { NewsArticle, WebsiteRoute } from '../types';

interface NewsListProps {
  news: NewsArticle[];
  onNavigate: (route: WebsiteRoute) => void;
}

export function NewsPage({ news, onNavigate }: NewsListProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('همه');

  const categories = useMemo(() => {
    const set = new Set<string>(['همه']);
    for (const item of news) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set);
  }, [news]);

  const filtered = useMemo(() => {
    if (selectedCategory === 'همه') return news;
    return news.filter((n) => n.category === selectedCategory);
  }, [news, selectedCategory]);

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 space-y-10">
      <div className="space-y-3">
        <h1 className="text-3xl sm:text-4xl font-bold text-white">اخبار و اطلاعیه‌ها</h1>
        <p className="text-sm sm:text-base text-slate-400 max-w-2xl">
          آخرین گزارش‌های انتشار، بهینه‌سازی‌های فنی و اطلاعیه‌های رسمی KOMA Launcher.
        </p>
      </div>

      {/* Interactive Category Segmented Filter */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08] w-fit">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === cat
                ? 'bg-purple-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111119] p-10 text-center text-sm text-slate-400">
          در این دسته‌بندی خبری ثبت نشده است.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((item) => (
            <article
              key={item.id}
              onClick={() => onNavigate({ page: 'news-detail', id: item.id })}
              className="group rounded-2xl border border-white/[0.08] bg-[#111119] overflow-hidden cursor-pointer hover:border-purple-500/40 transition-colors flex flex-col"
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
                    <span className="mx-1.5">·</span>
                    <span>{item.dateFa}</span>
                    <span className="mx-1.5">·</span>
                    <span>{item.readTime}</span>
                  </div>
                  <h2 className="text-base font-bold text-white group-hover:text-purple-300 transition-colors">
                    {item.title}
                  </h2>
                  <p className="text-sm text-slate-400 leading-relaxed line-clamp-3">
                    {item.summary}
                  </p>
                </div>
                <span className="text-xs font-medium text-purple-400 inline-flex items-center gap-1">
                  مطالعه خبر
                  <ArrowLeft className="w-3.5 h-3.5" />
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

interface NewsDetailProps {
  article: NewsArticle | null;
  onNavigate: (route: WebsiteRoute) => void;
}

export function NewsDetailPage({ article, onNavigate }: NewsDetailProps) {
  if (!article) {
    return (
      <div className="max-w-3xl mx-auto px-5 sm:px-8 py-20 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">خبر موردنظر پیدا نشد</h1>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'news' })}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-purple-600 text-white text-sm font-medium cursor-pointer"
        >
          بازگشت به اخبار
        </button>
      </div>
    );
  }

  return (
    <article className="max-w-3xl mx-auto px-5 sm:px-8 py-14 space-y-8">
      <button
        type="button"
        onClick={() => onNavigate({ page: 'news' })}
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white cursor-pointer"
      >
        <ArrowRight className="w-4 h-4" />
        بازگشت به فهرست اخبار
      </button>

      <header className="space-y-3">
        <div className="text-xs text-slate-400">
          <span>{article.category}</span>
          <span className="mx-1.5">·</span>
          <span>{article.dateFa}</span>
          <span className="mx-1.5">·</span>
          <span>نویسنده: {article.author}</span>
          <span className="mx-1.5">·</span>
          <span>{article.readTime} مطالعه</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-white leading-snug" style={{ textWrap: 'balance' }}>
          {article.title}
        </h1>
        <p className="text-base text-slate-300 leading-relaxed">{article.summary}</p>
      </header>

      {article.imageUrl && (
        <div className="aspect-[16/9] rounded-2xl overflow-hidden border border-white/[0.08] bg-[#111119]">
          <img
            src={article.imageUrl}
            alt={article.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      )}

      <div className="space-y-5 text-base text-slate-300 leading-8">
        {article.content.map((para, idx) => (
          <p key={idx}>{para}</p>
        ))}
      </div>
    </article>
  );
}
