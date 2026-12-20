import { isAppwriteConfigured } from './appwrite';
import { fetchAppwriteNews, fetchAppwriteReleases } from './appwriteService';
import type { LauncherRelease, NewsArticle, WebUser } from './types';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '')
  .trim()
  .replace(/\/+$/, '');

export function isExternalApiConfigured(): boolean {
  return Boolean(API_BASE);
}

export function buildApiUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path;
}

export function safeExternalHref(raw: string): string {
  if (!raw) return '#';
  const trimmed = raw.trim();
  if (trimmed.startsWith('./') || trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '#';
  }
  return '#';
}

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  backendOffline?: boolean;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  try {
    const res = await fetch(buildApiUrl(path), { ...options, headers });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        status: res.status,
        backendOffline: true,
        error: 'سرور بک‌اند متصل نیست.',
      };
    }
    const body = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body?.error === 'string' ? body.error : 'درخواست با خطا مواجه شد.',
      };
    }
    return { ok: true, status: res.status, data: body as T };
  } catch {
    return {
      ok: false,
      status: 0,
      backendOffline: true,
      error: 'امکان اتصال به سرور API وجود ندارد.',
    };
  }
}

export async function fetchReleases(): Promise<{
  items: LauncherRelease[];
  source: 'appwrite' | 'github' | 'api' | 'static';
}> {
  if (isAppwriteConfigured()) {
    const cloudItems = await fetchAppwriteReleases();
    if (cloudItems.length > 0) {
      return { items: cloudItems, source: 'appwrite' };
    }
  }
  if (isExternalApiConfigured()) {
    const apiRes = await requestJson<LauncherRelease[]>('/api/launcher/releases');
    if (apiRes.ok && Array.isArray(apiRes.data) && apiRes.data.length > 0) {
      return { items: apiRes.data, source: 'api' };
    }
  }
  try {
    const staticRes = await fetch(`./data/releases.json?t=${Date.now()}`, { cache: 'no-store' });
    if (staticRes.ok) {
      const data = (await staticRes.json()) as LauncherRelease[];
      return { items: Array.isArray(data) ? data : [], source: 'static' };
    }
  } catch {
    // ignore
  }
  return { items: [], source: 'static' };
}

export async function fetchNews(): Promise<{
  items: NewsArticle[];
  source: 'appwrite' | 'github' | 'api' | 'static';
}> {
  if (isAppwriteConfigured()) {
    const cloudItems = await fetchAppwriteNews();
    if (cloudItems.length > 0) {
      return { items: cloudItems, source: 'appwrite' };
    }
  }
  if (isExternalApiConfigured()) {
    const apiRes = await requestJson<NewsArticle[]>('/api/news');
    if (apiRes.ok && Array.isArray(apiRes.data) && apiRes.data.length > 0) {
      return { items: apiRes.data, source: 'api' };
    }
  }
  try {
    const staticRes = await fetch(`./data/news.json?t=${Date.now()}`, { cache: 'no-store' });
    if (staticRes.ok) {
      const data = (await staticRes.json()) as NewsArticle[];
      return { items: Array.isArray(data) ? data : [], source: 'static' };
    }
  } catch {
    // ignore
  }
  return { items: [], source: 'static' };
}

export const authApi = {
  logout: (token: string) =>
    requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token),
  login: (payload: { identifier: string; password: string; rememberMe: boolean }) =>
    requestJson<{ token: string; user: WebUser; message: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
