import { buildApiUrl } from './api';
import { appwriteAccount, isAppwriteConfigured } from './appwrite';
import type {
  AdminStoreStats,
  InventoryResponse,
  MinecraftAccountInfo,
  StoreCategory,
  StoreProduct,
  WebUser,
} from './types';

let cachedAppwriteJwt: { token: string; expiresAt: number } | null = null;

export function clearStoreAuthCache(): void {
  cachedAppwriteJwt = null;
}

async function resolveAuthHeaders(user: WebUser | null, apiToken: string | null): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (apiToken) {
    headers.Authorization = `Bearer ${apiToken}`;
    return headers;
  }
  if (user?.provider === 'appwrite' && isAppwriteConfigured() && appwriteAccount) {
    if (cachedAppwriteJwt && cachedAppwriteJwt.expiresAt > Date.now()) {
      headers['X-Appwrite-JWT'] = cachedAppwriteJwt.token;
      return headers;
    }
    try {
      const jwtRes = await appwriteAccount.createJWT();
      if (jwtRes?.jwt) {
        cachedAppwriteJwt = { token: jwtRes.jwt, expiresAt: Date.now() + 10 * 60 * 1000 };
        headers['X-Appwrite-JWT'] = jwtRes.jwt;
      }
    } catch {
      cachedAppwriteJwt = null;
    }
  }
  return headers;
}

export interface StoreApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  code?: string;
}

async function storeRequest<T>(
  path: string,
  options: RequestInit = {},
  user: WebUser | null = null,
  apiToken: string | null = null
): Promise<StoreApiResult<T>> {
  const authHeaders = await resolveAuthHeaders(user, apiToken);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...authHeaders,
    ...((options.headers as Record<string, string>) || {}),
  };
  try {
    const res = await fetch(buildApiUrl(path), {
      ...options,
      headers,
      credentials: 'include',
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, status: res.status, error: 'پاسخ نامعتبر از سرور فروشگاه دریافت شد.' };
    }
    const body = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: typeof body.code === 'string' ? body.code : undefined,
        error: typeof body.error === 'string' ? body.error : 'درخواست با خطا مواجه شد.',
      };
    }
    return { ok: true, status: res.status, data: body as unknown as T };
  } catch {
    return { ok: false, status: 0, error: 'اتصال به سرور فروشگاه برقرار نشد.' };
  }
}

export const storeApi = {
  getCategories: () => storeRequest<StoreCategory[]>('/api/store/categories'),

  getProducts: (
    params: { category?: string; search?: string; rarity?: string; sort?: string },
    user: WebUser | null,
    apiToken: string | null
  ) => {
    const qs = new URLSearchParams();
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.rarity) qs.set('rarity', params.rarity);
    if (params.sort) qs.set('sort', params.sort);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return storeRequest<StoreProduct[]>(`/api/store/products${suffix}`, {}, user, apiToken);
  },

  getProduct: (id: string, user: WebUser | null, apiToken: string | null) =>
    storeRequest<StoreProduct>(`/api/store/products/${encodeURIComponent(id)}`, {}, user, apiToken),

  claimProduct: (id: string, user: WebUser | null, apiToken: string | null) =>
    storeRequest<{ ok: boolean; message: string; product: StoreProduct }>(
      `/api/store/products/${encodeURIComponent(id)}/claim`,
      { method: 'POST' },
      user,
      apiToken
    ),

  getInventory: (user: WebUser | null, apiToken: string | null) =>
    storeRequest<InventoryResponse>('/api/store/inventory', {}, user, apiToken),

  equipItem: (productId: string, user: WebUser | null, apiToken: string | null) =>
    storeRequest<{ ok: boolean; productId: string; equipped: boolean }>(
      `/api/store/inventory/${encodeURIComponent(productId)}/equip`,
      { method: 'POST' },
      user,
      apiToken
    ),

  unequipItem: (productId: string, user: WebUser | null, apiToken: string | null) =>
    storeRequest<{ ok: boolean; productId: string; equipped: boolean }>(
      `/api/store/inventory/${encodeURIComponent(productId)}/unequip`,
      { method: 'POST' },
      user,
      apiToken
    ),

  getMinecraftAccount: (user: WebUser | null, apiToken: string | null) =>
    storeRequest<MinecraftAccountInfo>('/api/minecraft/account', {}, user, apiToken),

  getMinecraftOAuthUrl: (user: WebUser | null, apiToken: string | null) =>
    storeRequest<{ configured: boolean; url: string; redirectUri: string }>(
      '/api/minecraft/oauth/url',
      {},
      user,
      apiToken
    ),

  unlinkMinecraftAccount: (user: WebUser | null, apiToken: string | null) =>
    storeRequest<{ ok: boolean; message: string }>(
      '/api/minecraft/unlink',
      { method: 'POST' },
      user,
      apiToken
    ),

  // Admin Store API
  adminGetStats: (user: WebUser | null, apiToken: string | null) =>
    storeRequest<AdminStoreStats>('/api/admin/store/stats', {}, user, apiToken),

  adminGetProducts: (user: WebUser | null, apiToken: string | null) =>
    storeRequest<StoreProduct[]>('/api/admin/store/products', {}, user, apiToken),

  adminCreateProduct: (payload: Partial<StoreProduct>, user: WebUser | null, apiToken: string | null) =>
    storeRequest<StoreProduct>(
      '/api/admin/store/products',
      { method: 'POST', body: JSON.stringify(payload) },
      user,
      apiToken
    ),

  adminUpdateProduct: (id: string, payload: Partial<StoreProduct>, user: WebUser | null, apiToken: string | null) =>
    storeRequest<StoreProduct>(
      `/api/admin/store/products/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      user,
      apiToken
    ),

  adminToggleProductStatus: (id: string, enabled: boolean, user: WebUser | null, apiToken: string | null) =>
    storeRequest<StoreProduct>(
      `/api/admin/store/products/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ enabled }) },
      user,
      apiToken
    ),

  adminDeleteProduct: (id: string, user: WebUser | null, apiToken: string | null) =>
    storeRequest<{ ok: boolean }>(
      `/api/admin/store/products/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      user,
      apiToken
    ),

  adminUploadAsset: (
    payload: { fileName: string; contentType: string; dataBase64: string },
    user: WebUser | null,
    apiToken: string | null
  ) =>
    storeRequest<{ ok: boolean; url: string; fileName: string; kind: 'image' | 'model'; format: string }>(
      '/api/admin/store/upload',
      { method: 'POST', body: JSON.stringify(payload) },
      user,
      apiToken
    ),
};

export interface OAuthPopupOutcome {
  ok: boolean;
  minecraftUsername?: string;
  minecraftUuid?: string;
  error?: string;
}

/**
 * Starts the official Microsoft OAuth popup flow directly against Microsoft's authorization URL.
 * Validates message origin & source window and polls popup closure cleanly.
 */
export async function launchMicrosoftLinkPopup(
  user: WebUser | null,
  apiToken: string | null
): Promise<OAuthPopupOutcome> {
  const urlRes = await storeApi.getMinecraftOAuthUrl(user, apiToken);
  if (!urlRes.ok || !urlRes.data?.url) {
    return {
      ok: false,
      error: urlRes.error || 'امکان شروع احراز هویت رسمی مایکروسافت وجود ندارد.',
    };
  }

  const popup = window.open(
    urlRes.data.url,
    'koma-microsoft-oauth',
    'width=520,height=680,menubar=no,toolbar=no,location=yes,status=no'
  );
  if (!popup) {
    return {
      ok: false,
      error: 'پنجره پاپ‌آپ توسط مرورگر مسدود شد. لطفاً اجازه باز کردن پاپ‌آپ را بدهید و دوباره تلاش کنید.',
    };
  }

  return new Promise<OAuthPopupOutcome>((resolve) => {
    let settled = false;

    const finish = (outcome: OAuthPopupOutcome) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
      resolve(outcome);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source && event.source !== popup) return;
      const data = event.data as {
        type?: string;
        minecraftUsername?: string;
        minecraftUuid?: string;
        error?: string;
      } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        finish({
          ok: true,
          minecraftUsername: data.minecraftUsername,
          minecraftUuid: data.minecraftUuid,
        });
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        finish({
          ok: false,
          error: data.error || 'تأیید حساب مایکروسافت ناموفق بود.',
        });
      }
    };

    window.addEventListener('message', onMessage);

    const pollTimer = window.setInterval(() => {
      if (popup.closed) {
        // Give postMessage a tiny grace period, then verify status from backend
        window.setTimeout(async () => {
          if (settled) return;
          const statusRes = await storeApi.getMinecraftAccount(user, apiToken);
          if (statusRes.ok && statusRes.data?.connected && statusRes.data.account) {
            finish({
              ok: true,
              minecraftUsername: statusRes.data.account.minecraftUsername,
              minecraftUuid: statusRes.data.account.minecraftUuid,
            });
          } else {
            finish({ ok: false, error: 'پنجره احراز هویت بسته شد.' });
          }
        }, 350);
      }
    }, 500);

    const timeoutTimer = window.setTimeout(() => {
      try {
        popup.close();
      } catch {
        // ignore
      }
      finish({ ok: false, error: 'زمان انتظار برای تأیید حساب مایکروسافت به پایان رسید.' });
    }, 180_000);
  });
}

export const RARITY_STYLE: Record<
  StoreProduct['rarity'],
  { label: string; faLabel: string; text: string; border: string; bg: string; glow: string }
> = {
  COMMON: {
    label: 'COMMON',
    faLabel: 'معمولی',
    text: 'text-slate-300',
    border: 'border-slate-500/30',
    bg: 'bg-slate-500/10',
    glow: 'from-slate-500/10',
  },
  RARE: {
    label: 'RARE',
    faLabel: 'کمیاب',
    text: 'text-sky-300',
    border: 'border-sky-500/35',
    bg: 'bg-sky-500/10',
    glow: 'from-sky-500/15',
  },
  EPIC: {
    label: 'EPIC',
    faLabel: 'حماسی',
    text: 'text-purple-300',
    border: 'border-purple-500/40',
    bg: 'bg-purple-500/15',
    glow: 'from-purple-500/20',
  },
  LEGENDARY: {
    label: 'LEGENDARY',
    faLabel: 'افسانه‌ای',
    text: 'text-amber-300',
    border: 'border-amber-500/40',
    bg: 'bg-amber-500/10',
    glow: 'from-amber-500/15',
  },
  MYTHIC: {
    label: 'MYTHIC',
    faLabel: 'اساطیری',
    text: 'text-fuchsia-300',
    border: 'border-fuchsia-500/45',
    bg: 'bg-fuchsia-500/15',
    glow: 'from-fuchsia-500/25',
  },
};
