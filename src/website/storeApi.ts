import { buildApiUrl } from './api';
import { appwriteAccount, isAppwriteConfigured } from './appwrite';
import type {
  AdminStoreStats,
  GameSessionTicketResponse,
  InventoryResponse,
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
  source?: 'api' | 'static';
}

const RARITY_RANK: Record<StoreProduct['rarity'], number> = {
  COMMON: 1,
  RARE: 2,
  EPIC: 3,
  LEGENDARY: 4,
  MYTHIC: 5,
};

let cachedStaticCategories: StoreCategory[] | null = null;
let cachedStaticProducts: StoreProduct[] | null = null;

export function clearStaticStoreCache(): void {
  cachedStaticCategories = null;
  cachedStaticProducts = null;
}

async function loadStaticCategories(): Promise<StoreCategory[] | null> {
  if (cachedStaticCategories) return cachedStaticCategories;
  try {
    const res = await fetch(`./data/store-categories.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) return null;
    const data = (await res.json()) as StoreCategory[];
    if (Array.isArray(data) && data.length > 0) {
      cachedStaticCategories = data;
      return data;
    }
  } catch {
    // ignore
  }
  return null;
}

async function loadStaticProducts(): Promise<StoreProduct[] | null> {
  if (cachedStaticProducts) return cachedStaticProducts;
  try {
    const res = await fetch(`./data/store-products.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) return null;
    const data = (await res.json()) as StoreProduct[];
    if (Array.isArray(data)) {
      cachedStaticProducts = data;
      return data;
    }
  } catch {
    // ignore
  }
  return null;
}

function filterAndSortProducts(
  source: StoreProduct[],
  params: { category?: string; search?: string; rarity?: string; sort?: string }
): StoreProduct[] {
  const category = (params.category || '').trim().toLowerCase();
  const rarity = (params.rarity || '').trim().toUpperCase();
  const search = (params.search || '').trim().toLowerCase();
  const sort = (params.sort || 'featured').trim().toLowerCase();

  let items = source.filter((p) => p.enabled !== false);
  if (category && category !== 'all') {
    items = items.filter((p) => p.category === category);
  }
  if (rarity) {
    items = items.filter((p) => p.rarity === rarity);
  }
  if (search) {
    items = items.filter(
      (p) =>
        p.name.toLowerCase().includes(search) ||
        p.description.toLowerCase().includes(search) ||
        p.category.toLowerCase().includes(search) ||
        (Array.isArray(p.tags) && p.tags.some((t) => t.toLowerCase().includes(search)))
    );
  }

  return [...items].sort((a, b) => {
    switch (sort) {
      case 'popular':
        if (b.claimCount !== a.claimCount) return b.claimCount - a.claimCount;
        return Number(b.featured) - Number(a.featured);
      case 'newest':
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      case 'rarity':
        return (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0);
      case 'name':
        return a.name.localeCompare(b.name);
      case 'featured':
      default:
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0);
    }
  });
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
      return {
        ok: false,
        status: res.status,
        code: 'BACKEND_UNAVAILABLE',
        error: 'سرور بک‌اند فروشگاه روی این آدرس فعال نیست. برای ثبت مالکیت و همگام‌سازی انبار، آدرس سرور API را در VITE_API_BASE_URL تنظیم کنید.',
      };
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
    return { ok: true, status: res.status, data: body as unknown as T, source: 'api' };
  } catch {
    return {
      ok: false,
      status: 0,
      code: 'BACKEND_UNAVAILABLE',
      error: 'اتصال به سرور فروشگاه برقرار نشد.',
    };
  }
}

export const storeApi = {
  getCategories: async (): Promise<StoreApiResult<StoreCategory[]>> => {
    const res = await storeRequest<StoreCategory[]>('/api/store/categories');
    if (res.ok && Array.isArray(res.data)) return res;
    if (res.code === 'BACKEND_UNAVAILABLE') {
      const fallback = await loadStaticCategories();
      if (fallback) {
        return { ok: true, status: 200, data: fallback, source: 'static' };
      }
    }
    return res;
  },

  getProducts: async (
    params: { category?: string; search?: string; rarity?: string; sort?: string },
    user: WebUser | null,
    apiToken: string | null
  ): Promise<StoreApiResult<StoreProduct[]>> => {
    const qs = new URLSearchParams();
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.rarity) qs.set('rarity', params.rarity);
    if (params.sort) qs.set('sort', params.sort);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await storeRequest<StoreProduct[]>(`/api/store/products${suffix}`, {}, user, apiToken);
    if (res.ok && Array.isArray(res.data)) return res;
    if (res.code === 'BACKEND_UNAVAILABLE') {
      const fallback = await loadStaticProducts();
      if (fallback) {
        return {
          ok: true,
          status: 200,
          data: filterAndSortProducts(fallback, params),
          source: 'static',
        };
      }
    }
    return res;
  },

  getProduct: async (
    id: string,
    user: WebUser | null,
    apiToken: string | null
  ): Promise<StoreApiResult<StoreProduct>> => {
    const res = await storeRequest<StoreProduct>(`/api/store/products/${encodeURIComponent(id)}`, {}, user, apiToken);
    if (res.ok && res.data) return res;
    if (res.code === 'BACKEND_UNAVAILABLE') {
      const fallback = await loadStaticProducts();
      const match = fallback?.find((p) => p.id === id || p.slug === id);
      if (match) {
        return { ok: true, status: 200, data: match, source: 'static' };
      }
    }
    return res;
  },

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

  createGameTicket: (
    payload: { playerUuid?: string; playerName?: string; serverKey?: string },
    user: WebUser | null,
    apiToken: string | null
  ) =>
    storeRequest<GameSessionTicketResponse>(
      '/api/game/ticket',
      { method: 'POST', body: JSON.stringify(payload) },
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

  adminSyncPack: (user: WebUser | null, apiToken: string | null) =>
    storeRequest<{
      ok: boolean;
      packFound: boolean;
      message: string;
      summary: { total: number; capes: number; models: number; disabled: number; added: number; updated: number; removed: number };
    }>(
      '/api/admin/store/sync-pack',
      { method: 'POST' },
      user,
      apiToken
    ),
};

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
