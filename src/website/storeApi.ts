import { buildApiUrl, isExternalApiConfigured } from './api';
import { appwriteAccount, isAppwriteConfigured } from './appwrite';
import {
  fetchCloudCosmeticProfile,
  syncCosmeticProfileToCloud,
} from '../services/cosmeticsSync';
import { computeOfflineUuid } from '../utils/crypto';
import type { CosmeticCategory, CosmeticProfile, EquippedCosmetic } from '../types/launcher';
import type {
  AdminStoreStats,
  GameSessionTicketResponse,
  InventoryItem,
  InventoryResponse,
  StoreCategory,
  StoreProduct,
  WebUser,
} from './types';

let cachedAppwriteJwt: { token: string; expiresAt: number } | null = null;

export function clearStoreAuthCache(): void {
  cachedAppwriteJwt = null;
}

interface CloudStoreInventoryState {
  ownedIds: string[];
  claimedAt: Record<string, string>;
  equipped: Record<string, string>; // clothesSlot -> productId
  v: number;
}

function mapCategoryToClothesSlot(
  category: StoreProduct['category']
): InventoryItem['clothesSlot'] {
  switch (category) {
    case 'skins':
      return 'skin';
    case 'capes':
      return 'capes';
    case 'glasses':
      return 'glasses';
    case 'hats':
      return 'hats';
    case 'back':
    case 'wings':
      return 'back';
    case 'accessories':
    case 'other':
    default:
      return 'other';
  }
}

function getLocalInvKey(userId: string): string {
  return `koma_store_inv_v1:${userId}`;
}

function normalizeCloudState(raw: unknown): CloudStoreInventoryState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ownedIds: [], claimedAt: {}, equipped: {}, v: 1 };
  }
  const obj = raw as Record<string, unknown>;
  const ownedIds = Array.isArray(obj.ownedIds)
    ? Array.from(new Set(obj.ownedIds.filter((x): x is string => typeof x === 'string' && x.length > 0)))
    : [];
  const claimedAt: Record<string, string> = {};
  if (obj.claimedAt && typeof obj.claimedAt === 'object' && !Array.isArray(obj.claimedAt)) {
    for (const [k, v] of Object.entries(obj.claimedAt as Record<string, unknown>)) {
      if (typeof v === 'string') claimedAt[k] = v;
    }
  }
  const equipped: Record<string, string> = {};
  if (obj.equipped && typeof obj.equipped === 'object' && !Array.isArray(obj.equipped)) {
    for (const [slot, pid] of Object.entries(obj.equipped as Record<string, unknown>)) {
      if (typeof pid === 'string' && pid.length > 0) equipped[slot] = pid;
    }
  }
  const v = typeof obj.v === 'number' && Number.isFinite(obj.v) ? obj.v : 1;
  return { ownedIds, claimedAt, equipped, v };
}

function readLocalInventoryState(userId: string): CloudStoreInventoryState {
  try {
    const raw = window.localStorage.getItem(getLocalInvKey(userId));
    if (!raw) return { ownedIds: [], claimedAt: {}, equipped: {}, v: 1 };
    return normalizeCloudState(JSON.parse(raw));
  } catch {
    return { ownedIds: [], claimedAt: {}, equipped: {}, v: 1 };
  }
}

function writeLocalInventoryState(userId: string, state: CloudStoreInventoryState): void {
  try {
    window.localStorage.setItem(getLocalInvKey(userId), JSON.stringify(state));
  } catch {
    // ignore quota/storage errors
  }
}

async function loadCloudInventoryState(user: WebUser | null): Promise<CloudStoreInventoryState> {
  if (!user) return { ownedIds: [], claimedAt: {}, equipped: {}, v: 1 };
  const local = readLocalInventoryState(user.id);
  if (user.provider !== 'appwrite' || !isAppwriteConfigured() || !appwriteAccount) {
    return local;
  }
  try {
    const prefs = (await appwriteAccount.getPrefs()) as Record<string, unknown>;
    const cloud = normalizeCloudState(prefs?.komaStore);
    const mergedOwned = Array.from(new Set([...cloud.ownedIds, ...local.ownedIds]));
    const mergedClaimedAt = { ...local.claimedAt, ...cloud.claimedAt };
    const merged: CloudStoreInventoryState = {
      ownedIds: mergedOwned,
      claimedAt: mergedClaimedAt,
      equipped: cloud.v >= local.v ? cloud.equipped : local.equipped,
      v: Math.max(cloud.v, local.v),
    };
    writeLocalInventoryState(user.id, merged);
    return merged;
  } catch {
    return local;
  }
}

async function saveCloudInventoryState(user: WebUser, state: CloudStoreInventoryState): Promise<void> {
  writeLocalInventoryState(user.id, state);
  if (user.provider !== 'appwrite' || !isAppwriteConfigured() || !appwriteAccount) {
    return;
  }
  try {
    const existing = (await appwriteAccount.getPrefs()) as Record<string, unknown>;
    // Keep payload comfortably inside Appwrite's 65 KB user-prefs limit
    let compactState: CloudStoreInventoryState = state;
    if (JSON.stringify(compactState).length > 48000) {
      compactState = {
        ownedIds: state.ownedIds,
        claimedAt: {},
        equipped: state.equipped,
        v: state.v,
      };
    }
    await appwriteAccount.updatePrefs({ ...existing, komaStore: compactState });
  } catch {
    // Local storage copy already saved so user action still succeeds gracefully
  }
}

/**
 * Mirrors equipped website Store items directly into the Appwrite `cosmetics_profiles`
 * table keyed by the deterministic player UUID so KOMA Launcher and the Forge 1.8.9 mod
 * immediately share the exact same profile row.
 */
async function syncEquippedToCosmeticsProfilesTable(
  user: WebUser,
  state: CloudStoreInventoryState,
  products: StoreProduct[]
): Promise<{ synced: boolean; error?: string }> {
  if (!isAppwriteConfigured() || !user.username) {
    return { synced: false };
  }
  const playerUuid = computeOfflineUuid(user.username);
  const existing = await fetchCloudCosmeticProfile(playerUuid);
  const prevProfile = existing.ok ? existing.profile : undefined;
  const productMap = new Map(products.map((p) => [p.id, p]));

  const nextEquipped: Partial<Record<Exclude<CosmeticCategory, 'skin'>, EquippedCosmetic>> = {
    ...(prevProfile?.equipped || {}),
  };
  let capeId: string | null = prevProfile?.capeId || null;
  let capeColor: string | undefined = prevProfile?.capeColor;

  // Apply store-controlled slots cleanly
  const storeSlots: Array<Exclude<CosmeticCategory, 'skin'>> = [
    'capes',
    'glasses',
    'hats',
    'back',
    'other',
  ];
  for (const slot of storeSlots) {
    const pid = state.equipped[slot];
    if (!pid) {
      if (slot === 'capes') {
        capeId = null;
        capeColor = undefined;
      } else {
        delete nextEquipped[slot];
      }
      continue;
    }
    const product = productMap.get(pid);
    if (!product) continue;
    if (slot === 'capes') {
      capeId = product.id;
      capeColor = product.primaryColor;
    } else {
      nextEquipped[slot] = {
        itemId: product.id,
        category: slot,
        attachment: product.attachment,
        primaryColor: product.primaryColor,
        secondaryColor: product.secondaryColor,
        accentColor: product.accentColor,
        transform: { posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0, scale: 1 },
      };
    }
  }

  const profile: CosmeticProfile = {
    playerUuid,
    username: user.username,
    selectedSkinId: prevProfile?.selectedSkinId || '',
    skinModel: prevProfile?.skinModel === 'Slim' ? 'Slim' : 'Classic',
    capeId,
    capeColor,
    equipped: nextEquipped,
    customAssets: [],
    recentItemIds: [],
    updatedAt: new Date().toISOString(),
  };

  const result = await syncCosmeticProfileToCloud(profile);
  return { synced: result.ok, error: result.error };
}

function annotateProductsWithInventory(
  products: StoreProduct[],
  state: CloudStoreInventoryState
): StoreProduct[] {
  const ownedSet = new Set(state.ownedIds);
  const equippedSet = new Set(Object.values(state.equipped));
  return products.map((p) => {
    const owned = ownedSet.has(p.id);
    const equipped = owned && equippedSet.has(p.id);
    return {
      ...p,
      owned,
      equipped,
      claimedAt: owned ? state.claimedAt[p.id] || null : null,
    };
  });
}

export async function resolveAuthHeaders(user: WebUser | null, apiToken: string | null): Promise<Record<string, string>> {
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
  const credentialsMode: RequestCredentials = isExternalApiConfigured() ? 'omit' : 'include';
  try {
    const res = await fetch(buildApiUrl(path), {
      ...options,
      headers,
      credentials: credentialsMode,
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
        const invState = await loadCloudInventoryState(user);
        const annotated = annotateProductsWithInventory(fallback, invState);
        return {
          ok: true,
          status: 200,
          data: filterAndSortProducts(annotated, params),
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
        const invState = await loadCloudInventoryState(user);
        const [annotated] = annotateProductsWithInventory([match], invState);
        return { ok: true, status: 200, data: annotated, source: 'static' };
      }
    }
    return res;
  },

  claimProduct: async (
    id: string,
    user: WebUser | null,
    apiToken: string | null
  ): Promise<StoreApiResult<{ ok: boolean; message: string; product: StoreProduct }>> => {
    const res = await storeRequest<{ ok: boolean; message: string; product: StoreProduct }>(
      `/api/store/products/${encodeURIComponent(id)}/claim`,
      { method: 'POST' },
      user,
      apiToken
    );
    if (res.ok || res.code !== 'BACKEND_UNAVAILABLE') return res;

    // Static / GitHub Pages fallback: save ownership in Appwrite Account Prefs + localStorage
    if (!user) {
      return {
        ok: false,
        status: 401,
        code: 'UNAUTHORIZED',
        error: 'برای دریافت آیتم ابتدا وارد حساب KOMA شوید.',
      };
    }
    const products = await loadStaticProducts();
    const product = products?.find((p) => p.id === id || p.slug === id);
    if (!product) {
      return { ok: false, status: 404, error: 'آیتم موردنظر یافت نشد.' };
    }
    if ((product.priceCoins || 0) > 0) {
      return {
        ok: false,
        status: 503,
        code: 'BACKEND_REQUIRED_FOR_COINS',
        error: 'برای خرید آیتم با KOMA Coin، اتصال به سرور بک‌اند (koma-api) الزامی است.',
      };
    }
    const state = await loadCloudInventoryState(user);
    if (state.ownedIds.includes(product.id)) {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_OWNED',
        error: 'این آیتم قبلاً در انبار شما ثبت شده است.',
      };
    }
    const now = new Date().toISOString();
    const nextState: CloudStoreInventoryState = {
      ownedIds: [product.id, ...state.ownedIds],
      claimedAt: { ...state.claimedAt, [product.id]: now },
      equipped: state.equipped,
      v: state.v + 1,
    };
    await saveCloudInventoryState(user, nextState);
    // Also ensure the user's row exists in Appwrite `cosmetics_profiles`
    const tableSync = await syncEquippedToCosmeticsProfilesTable(user, nextState, products || []);
    const updatedProduct: StoreProduct = {
      ...product,
      owned: true,
      equipped: false,
      claimedAt: now,
      claimCount: (product.claimCount || 0) + 1,
    };
    return {
      ok: true,
      status: 201,
      source: 'static',
      data: {
        ok: true,
        message: tableSync.synced
          ? `${product.name} با موفقیت در حساب KOMA و جدول cosmetics_profiles ثبت شد!`
          : `${product.name} در انبار حساب KOMA ثبت شد!${tableSync.error ? ` (همگام‌سازی جدول cosmetics_profiles: ${tableSync.error})` : ''}`,
        product: updatedProduct,
      },
    };
  },

  getInventory: async (
    user: WebUser | null,
    apiToken: string | null
  ): Promise<StoreApiResult<InventoryResponse>> => {
    const res = await storeRequest<InventoryResponse>('/api/store/inventory', {}, user, apiToken);
    if (res.ok || res.code !== 'BACKEND_UNAVAILABLE') return res;

    if (!user) {
      return { ok: false, status: 401, error: 'ابتدا وارد حساب KOMA شوید.' };
    }
    const [products, state] = await Promise.all([
      loadStaticProducts(),
      loadCloudInventoryState(user),
    ]);
    const productMap = new Map((products || []).map((p) => [p.id, p]));
    const equippedIds = new Set(Object.values(state.equipped));

    const items: InventoryItem[] = [];
    for (const pid of state.ownedIds) {
      const product = productMap.get(pid);
      if (!product) continue;
      const clothesSlot = mapCategoryToClothesSlot(product.category);
      items.push({
        ownershipId: `cloud-${user.id}-${pid}`,
        productId: product.id,
        name: product.name,
        category: product.category,
        clothesSlot,
        rarity: product.rarity,
        description: product.description,
        imageUrl: product.imageUrl,
        modelUrl: product.modelUrl,
        modelFormat: product.modelFormat,
        ...(product.modelTextures ? { modelTextures: product.modelTextures } : {}),
        geometryKey: product.geometryKey,
        attachment: product.attachment,
        primaryColor: product.primaryColor,
        secondaryColor: product.secondaryColor,
        accentColor: product.accentColor,
        animated: product.animated,
        claimedAt: state.claimedAt[pid] || new Date().toISOString(),
        ownershipStatus: 'OWNED',
        equipped: equippedIds.has(pid),
        equippedAt: null,
      });
    }
    return {
      ok: true,
      status: 200,
      source: 'static',
      data: {
        userId: user.id,
        username: user.username,
        profileVersion: state.v,
        totalOwned: items.length,
        items,
      },
    };
  },

  equipItem: async (
    productId: string,
    user: WebUser | null,
    apiToken: string | null
  ): Promise<StoreApiResult<{ ok: boolean; productId: string; equipped: boolean }>> => {
    const res = await storeRequest<{ ok: boolean; productId: string; equipped: boolean }>(
      `/api/store/inventory/${encodeURIComponent(productId)}/equip`,
      { method: 'POST' },
      user,
      apiToken
    );
    if (res.ok || res.code !== 'BACKEND_UNAVAILABLE') return res;

    if (!user) return { ok: false, status: 401, error: 'ابتدا وارد حساب KOMA شوید.' };
    const [products, state] = await Promise.all([
      loadStaticProducts(),
      loadCloudInventoryState(user),
    ]);
    if (!state.ownedIds.includes(productId)) {
      return { ok: false, status: 403, error: 'این آیتم هنوز در انبار شما نیست.' };
    }
    const product = products?.find((p) => p.id === productId);
    const slot = product ? mapCategoryToClothesSlot(product.category) : 'other';
    const nextState: CloudStoreInventoryState = {
      ...state,
      equipped: { ...state.equipped, [slot]: productId },
      v: state.v + 1,
    };
    await saveCloudInventoryState(user, nextState);
    await syncEquippedToCosmeticsProfilesTable(user, nextState, products || []);
    return {
      ok: true,
      status: 200,
      source: 'static',
      data: { ok: true, productId, equipped: true },
    };
  },

  unequipItem: async (
    productId: string,
    user: WebUser | null,
    apiToken: string | null
  ): Promise<StoreApiResult<{ ok: boolean; productId: string; equipped: boolean }>> => {
    const res = await storeRequest<{ ok: boolean; productId: string; equipped: boolean }>(
      `/api/store/inventory/${encodeURIComponent(productId)}/unequip`,
      { method: 'POST' },
      user,
      apiToken
    );
    if (res.ok || res.code !== 'BACKEND_UNAVAILABLE') return res;

    if (!user) return { ok: false, status: 401, error: 'ابتدا وارد حساب KOMA شوید.' };
    const [products, state] = await Promise.all([
      loadStaticProducts(),
      loadCloudInventoryState(user),
    ]);
    const nextEquipped = { ...state.equipped };
    for (const [slot, pid] of Object.entries(nextEquipped)) {
      if (pid === productId) delete nextEquipped[slot];
    }
    const nextState: CloudStoreInventoryState = {
      ...state,
      equipped: nextEquipped,
      v: state.v + 1,
    };
    await saveCloudInventoryState(user, nextState);
    await syncEquippedToCosmeticsProfilesTable(user, nextState, products || []);
    return {
      ok: true,
      status: 200,
      source: 'static',
      data: { ok: true, productId, equipped: false },
    };
  },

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
