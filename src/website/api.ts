import { fetchCloudNews, fetchCloudReleases } from './cloudService';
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
        error: 'سرور بک‌اند متصل نیست (حالت استاتیک GitHub Pages فعال است).',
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
  source: 'cloud' | 'api' | 'static';
}> {
  const cloudItems = await fetchCloudReleases();
  if (cloudItems.length > 0) {
    return { items: cloudItems, source: 'cloud' };
  }
  if (isExternalApiConfigured()) {
    const apiRes = await requestJson<LauncherRelease[]>('/api/launcher/releases');
    if (apiRes.ok && Array.isArray(apiRes.data) && apiRes.data.length > 0) {
      return { items: apiRes.data, source: 'api' };
    }
  }
  try {
    const staticRes = await fetch('./data/releases.json', { cache: 'no-cache' });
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
  source: 'cloud' | 'api' | 'static';
}> {
  const cloudItems = await fetchCloudNews();
  if (cloudItems.length > 0) {
    return { items: cloudItems, source: 'cloud' };
  }
  if (isExternalApiConfigured()) {
    const apiRes = await requestJson<NewsArticle[]>('/api/news');
    if (apiRes.ok && Array.isArray(apiRes.data) && apiRes.data.length > 0) {
      return { items: apiRes.data, source: 'api' };
    }
  }
  try {
    const staticRes = await fetch('./data/news.json', { cache: 'no-cache' });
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
  checkAdminSetup: () =>
    requestJson<{ setupRequired: boolean }>('/api/auth/admin-setup-status'),
  setupAdmin: (payload: { username: string; email: string; password: string }) =>
    requestJson<{ token: string; user: WebUser; message: string }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  register: (payload: {
    username: string;
    email: string;
    password: string;
    confirmPassword: string;
    rememberMe?: boolean;
  }) =>
    requestJson<{ token: string; user: WebUser; message: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { identifier: string; password: string; rememberMe: boolean }) =>
    requestJson<{ token: string; user: WebUser; message: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: (token: string) =>
    requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token),
  me: (token: string) =>
    requestJson<{ user: WebUser }>('/api/auth/me', { method: 'GET' }, token),
  forgotPassword: (email: string) =>
    requestJson<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  updateProfile: (token: string, payload: { username: string; email: string }) =>
    requestJson<{ user: WebUser; message: string }>(
      '/api/auth/profile',
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),
  changePassword: (
    token: string,
    payload: { currentPassword: string; newPassword: string; confirmPassword: string }
  ) =>
    requestJson<{ ok: boolean; message: string }>(
      '/api/auth/password',
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),
};

export const adminApi = {
  createNews: (
    token: string,
    payload: Omit<Partial<NewsArticle>, 'content'> & { content: string | string[] }
  ) =>
    requestJson<NewsArticle>(
      '/api/admin/news',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
  updateNews: (
    token: string,
    id: string,
    payload: Omit<Partial<NewsArticle>, 'content'> & { content?: string | string[] }
  ) =>
    requestJson<NewsArticle>(
      `/api/admin/news/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),
  deleteNews: (token: string, id: string) =>
    requestJson<{ ok: boolean }>(
      `/api/admin/news/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    ),
  createRelease: (
    token: string,
    payload: Omit<Partial<LauncherRelease>, 'changelog'> & { changelog: string | string[] }
  ) =>
    requestJson<LauncherRelease>(
      '/api/admin/releases',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
  deleteRelease: (token: string, id: string) =>
    requestJson<{ ok: boolean }>(
      `/api/admin/releases/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    ),
  listUsers: (token: string) =>
    requestJson<WebUser[]>('/api/admin/users', { method: 'GET' }, token),
  setUserRole: (token: string, id: string, role: 'USER' | 'ADMIN') =>
    requestJson<{ user: WebUser; message: string }>(
      `/api/admin/users/${encodeURIComponent(id)}/role`,
      { method: 'PATCH', body: JSON.stringify({ role }) },
      token
    ),
};
