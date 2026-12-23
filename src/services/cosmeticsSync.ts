import { Query } from 'appwrite';
import {
  APPWRITE_DATABASE_ID,
  appwriteDatabases,
  isAppwriteConfigured,
} from '../website/appwrite';
import type { CosmeticProfile } from '../types/launcher';

export const COSMETICS_COLLECTION_ID = 'cosmetics_profiles';

export interface CosmeticSyncResult {
  ok: boolean;
  status: 'local' | 'synced' | 'offline';
  profile?: CosmeticProfile;
  error?: string;
}

function getAppwriteErrorInfo(err: unknown): { code: number; message: string; lower: string } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? Number((err as { code: unknown }).code) || 0
      : 0;
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err);
  return { code, message, lower: message.toLowerCase() };
}

function isNotFoundError(err: unknown): boolean {
  const { code, lower } = getAppwriteErrorInfo(err);
  return (
    code === 404 ||
    lower.includes('could not be found') ||
    lower.includes('not found')
  );
}

function isMissingTableError(err: unknown): boolean {
  const { lower } = getAppwriteErrorInfo(err);
  return (
    (lower.includes('collection') || lower.includes('table')) &&
    lower.includes('could not be found')
  );
}

function isUnauthorizedError(err: unknown): boolean {
  const { code, lower } = getAppwriteErrorInfo(err);
  return (
    code === 401 ||
    code === 403 ||
    lower.includes('not authorized') ||
    lower.includes('unauthorized') ||
    lower.includes('missing scope')
  );
}

function formatSyncError(err: unknown): { status: 'local' | 'offline'; error: string } {
  if (isMissingTableError(err)) {
    return {
      status: 'local',
      error: 'جدول cosmetics_profiles در Appwrite ساخته نشده است؛ پروفایل به صورت محلی ذخیره شد.',
    };
  }
  if (isUnauthorizedError(err)) {
    return {
      status: 'local',
      error:
        'دسترسی نوشتن به جدول cosmetics_profiles در Appwrite بسته است. در کنسول Appwrite ← جدول cosmetics_profiles ← تب Security تیک Create و Update را برای نقش Users (یا Any) بزنید و Update را فشار دهید.',
    };
  }
  const { message } = getAppwriteErrorInfo(err);
  return {
    status: 'offline',
    error: message || 'عدم دسترسی به Appwrite — پروفایل روی سیستم ذخیره شد.',
  };
}

/**
 * Strips private local custom asset blobs (GLB/glTF/JSON data URLs & private PNG/WEBP data URLs)
 * before uploading to Appwrite so private user uploads never become public assets, and guarantees
 * `equippedJson` fits within the 4096-character column limit.
 */
function buildCloudSafePayload(profile: CosmeticProfile): Record<string, unknown> {
  const safeEquipped = Object.fromEntries(
    Object.entries(profile.equipped || {}).filter(([, eq]) => {
      if (!eq) return false;
      const isPrivateCustom = profile.customAssets.some((a) => a.id === eq.itemId && a.privateAsset);
      return !isPrivateCustom;
    })
  );

  let equippedJson = JSON.stringify(safeEquipped);
  if (equippedJson.length > 4096) {
    // Strip verbose color fields if needed to stay safely inside the 4096-char column
    const compact = Object.fromEntries(
      Object.entries(safeEquipped).map(([slot, eq]) => [
        slot,
        {
          itemId: eq?.itemId,
          category: eq?.category,
          attachment: eq?.attachment,
          transform: eq?.transform,
        },
      ])
    );
    equippedJson = JSON.stringify(compact);
    if (equippedJson.length > 4096) {
      equippedJson = '{}';
    }
  }

  return {
    playerUuid: profile.playerUuid.toLowerCase().slice(0, 64),
    username: (profile.username || '').slice(0, 64),
    selectedSkinId: (profile.selectedSkinId || '').slice(0, 128),
    skinModel: profile.skinModel === 'Slim' ? 'Slim' : 'Classic',
    capeId: (profile.capeId || '').slice(0, 128),
    capeColor: (profile.capeColor || '').slice(0, 16),
    equippedJson,
    updatedAt: (profile.updatedAt || new Date().toISOString()).slice(0, 64),
  };
}

/**
 * Fetches a player's cosmetic profile from Appwrite `cosmetics_profiles` by UUID.
 * Gracefully degrades to local mode when offline or before the collection is created.
 */
export async function fetchCloudCosmeticProfile(playerUuid: string): Promise<CosmeticSyncResult> {
  if (!isAppwriteConfigured() || !appwriteDatabases || !playerUuid) {
    return { ok: false, status: 'local', error: 'Appwrite not configured.' };
  }
  try {
    const res = await appwriteDatabases.listDocuments(
      APPWRITE_DATABASE_ID,
      COSMETICS_COLLECTION_ID,
      [Query.equal('playerUuid', playerUuid.toLowerCase()), Query.limit(1)]
    );
    const doc = res.documents[0];
    if (!doc) {
      return { ok: true, status: 'local' };
    }
    const parsedEquipped = (() => {
      try {
        return JSON.parse(String(doc.equippedJson || '{}'));
      } catch {
        return {};
      }
    })();

    return {
      ok: true,
      status: 'synced',
      profile: {
        playerUuid: String(doc.playerUuid || playerUuid),
        username: String(doc.username || ''),
        selectedSkinId: String(doc.selectedSkinId || ''),
        skinModel: doc.skinModel === 'Slim' ? 'Slim' : 'Classic',
        capeId: doc.capeId ? String(doc.capeId) : null,
        capeColor: doc.capeColor ? String(doc.capeColor) : undefined,
        equipped: parsedEquipped,
        customAssets: [],
        recentItemIds: [],
        updatedAt: String(doc.updatedAt || new Date().toISOString()),
        syncStatus: 'synced',
      },
    };
  } catch (err) {
    const formatted = formatSyncError(err);
    return {
      ok: false,
      status: formatted.status,
      error: formatted.error,
    };
  }
}

/**
 * Saves the cosmetic profile keyed by deterministic Minecraft player UUID
 * into the existing Appwrite project (no second auth system).
 * Uses sanitized UUID as document/row ID for instant lookup by the 1.8.9 Forge mod.
 */
export async function syncCosmeticProfileToCloud(profile: CosmeticProfile): Promise<CosmeticSyncResult> {
  if (!isAppwriteConfigured() || !appwriteDatabases || !profile.playerUuid) {
    return { ok: false, status: 'local', error: 'Appwrite not configured.' };
  }
  const docId = profile.playerUuid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 36);
  if (!docId) {
    return { ok: false, status: 'local', error: 'Invalid player UUID.' };
  }
  const data = buildCloudSafePayload(profile);

  try {
    await appwriteDatabases.updateDocument(APPWRITE_DATABASE_ID, COSMETICS_COLLECTION_ID, docId, data);
    return { ok: true, status: 'synced' };
  } catch (updateErr) {
    // Handles both legacy Databases ("document with the requested id could not be found")
    // and newer TablesDB ("row with the requested id could not be found") + HTTP 404.
    if (isNotFoundError(updateErr) && !isMissingTableError(updateErr)) {
      try {
        await appwriteDatabases.createDocument(APPWRITE_DATABASE_ID, COSMETICS_COLLECTION_ID, docId, data);
        return { ok: true, status: 'synced' };
      } catch (createErr) {
        const formatted = formatSyncError(createErr);
        return {
          ok: false,
          status: formatted.status,
          error: formatted.error,
        };
      }
    }
    const formatted = formatSyncError(updateErr);
    return {
      ok: false,
      status: formatted.status,
      error: formatted.error,
    };
  }
}

export interface ServerCosmeticsSyncResponse {
  verified: boolean;
  activeSession?: boolean;
  identityMode?: 'koma_session_uuid';
  userId?: string;
  playerUuid: string;
  username: string | null;
  profileVersion?: number;
  ownedProductIds: string[];
  equipped: Record<
    string,
    {
      itemId?: string;
      productId?: string;
      name: string;
      category: string;
      geometryKey: string;
      modelUrl?: string;
      modelFormat?: string;
      modelTextures?: Partial<Record<'primary' | 'secondary' | 'metal' | 'glow' | 'lens', string>>;
      attachment: string;
      primaryColor: string;
      secondaryColor: string;
      accentColor: string;
      animated?: boolean;
    }
  >;
  updatedAt?: string;
}

const PUBLIC_SITE_BASE = 'https://mahdyuugglandy.github.io/komalauncher';

export interface PublicCatalogEntry {
  id: string;
  name?: string;
  category?: string;
  geometryKey?: string;
  modelUrl?: string;
  modelFormat?: string;
  modelTextures?: Partial<Record<'primary' | 'secondary' | 'metal' | 'glow' | 'lens', string>>;
  imageUrl?: string;
  attachment?: string;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  animated?: boolean;
}

let publicCatalogCache: { map: Map<string, PublicCatalogEntry>; expiresAt: number } | null = null;

export function resolveCatalogAssetUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) return trimmed;
  if (trimmed.startsWith('./')) return `${PUBLIC_SITE_BASE}/${trimmed.slice(2)}`;
  if (trimmed.startsWith('/')) return `${PUBLIC_SITE_BASE}${trimmed}`;
  return `${PUBLIC_SITE_BASE}/${trimmed}`;
}

export async function fetchPublicStoreCatalog(): Promise<Map<string, PublicCatalogEntry>> {
  if (publicCatalogCache && publicCatalogCache.expiresAt > Date.now()) {
    return publicCatalogCache.map;
  }
  const map = new Map<string, PublicCatalogEntry>();
  const urls = [`${PUBLIC_SITE_BASE}/data/store-products.json`];
  if (
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:')
  ) {
    urls.unshift('./data/store-products.json');
  }
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('json')) continue;
      const list = (await res.json()) as unknown;
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const p = entry as PublicCatalogEntry;
        if (typeof p.id === 'string' && p.id.trim()) {
          map.set(p.id.trim(), p);
        }
      }
      if (map.size > 0) break;
    } catch {
      // try next source
    }
  }
  publicCatalogCache = { map, expiresAt: Date.now() + 5 * 60 * 1000 };
  return map;
}

function mapCloudProfileToSyncResponse(
  playerUuid: string,
  profile: CosmeticProfile | undefined,
  catalogMap: Map<string, PublicCatalogEntry>
): ServerCosmeticsSyncResponse {
  const equipped: ServerCosmeticsSyncResponse['equipped'] = {};
  const ownedProductIds: string[] = [];

  if (profile?.capeId) {
    const meta = catalogMap.get(profile.capeId);
    ownedProductIds.push(profile.capeId);
    equipped.capes = {
      itemId: profile.capeId,
      productId: profile.capeId,
      name: meta?.name || profile.capeId,
      category: 'capes',
      geometryKey: meta?.geometryKey || 'cape_plain',
      modelUrl: resolveCatalogAssetUrl(meta?.modelUrl || meta?.imageUrl),
      modelFormat: meta?.modelFormat || 'texture',
      attachment: 'back',
      primaryColor: profile.capeColor || meta?.primaryColor || '#7C3AED',
      secondaryColor: meta?.secondaryColor || '#0A2540',
      accentColor: meta?.accentColor || '#A855F7',
      animated: meta?.animated,
    };
  }

  for (const [slot, item] of Object.entries(profile?.equipped || {})) {
    if (!item || !item.itemId) continue;
    const meta = catalogMap.get(item.itemId);
    if (!ownedProductIds.includes(item.itemId)) ownedProductIds.push(item.itemId);
    const resolvedTextures = meta?.modelTextures
      ? Object.fromEntries(
          Object.entries(meta.modelTextures)
            .map(([k, v]) => [k, resolveCatalogAssetUrl(v)])
            .filter(([, v]) => Boolean(v))
        )
      : undefined;
    equipped[slot] = {
      itemId: item.itemId,
      productId: item.itemId,
      name: meta?.name || item.itemId,
      category: item.category || meta?.category || slot,
      geometryKey: meta?.geometryKey || (meta?.modelFormat === 'mcjson' ? 'custom_mcjson' : 'custom_glb'),
      modelUrl: resolveCatalogAssetUrl(meta?.modelUrl),
      modelFormat: meta?.modelFormat,
      ...(resolvedTextures && Object.keys(resolvedTextures).length > 0 ? { modelTextures: resolvedTextures } : {}),
      attachment:
        item.attachment || meta?.attachment || (slot === 'glasses' ? 'face' : slot === 'hats' ? 'head' : 'back'),
      primaryColor: item.primaryColor || meta?.primaryColor || '#7C3AED',
      secondaryColor: item.secondaryColor || meta?.secondaryColor || '#1E1B2E',
      accentColor: item.accentColor || meta?.accentColor || '#A855F7',
      animated: meta?.animated,
    };
  }

  return {
    verified: Boolean(profile && (profile.capeId || Object.keys(equipped).length > 0)),
    activeSession: false,
    playerUuid: profile?.playerUuid || playerUuid,
    username: profile?.username || null,
    ownedProductIds,
    equipped,
    updatedAt: profile?.updatedAt,
  };
}

/**
 * Retrieves authoritative equipped cosmetics for a player UUID from the KOMA backend
 * (/api/launcher/cosmetics/:uuid), and gracefully falls back to Appwrite `cosmetics_profiles`
 * enriched with the live public Store catalog when VITE_API_BASE_URL is unset or unreachable.
 */
export async function fetchServerCosmeticsByUuid(
  playerUuid: string
): Promise<{
  ok: boolean;
  source?: 'api' | 'appwrite-profile';
  data?: ServerCosmeticsSyncResponse;
  error?: string;
}> {
  if (!playerUuid) {
    return { ok: false, error: 'Missing player UUID.' };
  }
  const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '')
    .trim()
    .replace(/\/+$/, '');

  const canTrySameOrigin =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:');

  let apiError = '';
  if (apiBase || canTrySameOrigin) {
    const url = `${apiBase}/api/launcher/cosmetics/${encodeURIComponent(playerUuid.trim())}`;
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as ServerCosmeticsSyncResponse;
        return { ok: true, source: 'api', data };
      }
      apiError = res.ok ? 'Server returned non-JSON response.' : `HTTP ${res.status}`;
    } catch {
      apiError = 'Unable to reach KOMA Store backend.';
    }
  }

  // Fallback directly to Appwrite `cosmetics_profiles` enriched with public catalog assets
  if (isAppwriteConfigured()) {
    const [cloud, catalogMap] = await Promise.all([
      fetchCloudCosmeticProfile(playerUuid),
      fetchPublicStoreCatalog(),
    ]);
    if (cloud.ok) {
      return {
        ok: true,
        source: 'appwrite-profile',
        data: mapCloudProfileToSyncResponse(playerUuid, cloud.profile, catalogMap),
      };
    }
    return {
      ok: false,
      error: cloud.error || apiError || 'Unable to sync from Appwrite.',
    };
  }

  return { ok: false, error: apiError || 'Unable to reach KOMA Store backend.' };
}

/**
 * Requests a short-lived, single-use game session ticket from the KOMA backend
 * using the launcher's existing KOMA auth token (Bearer or Appwrite JWT).
 * Pass this ticket to Forge 1.8.9 via -Dkoma.game.ticket=<ticket>.
 * Never pass permanent passwords or long-lived account tokens to Minecraft.
 */
export async function createGameSessionTicket(params: {
  bearerToken?: string;
  appwriteJwt?: string;
  playerUuid?: string;
  playerName?: string;
  serverKey?: string;
}): Promise<{ ok: boolean; ticket?: string; expiresAt?: string; error?: string }> {
  const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '')
    .trim()
    .replace(/\/+$/, '');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.bearerToken) headers.Authorization = `Bearer ${params.bearerToken}`;
  if (params.appwriteJwt) headers['X-Appwrite-JWT'] = params.appwriteJwt;
  try {
    const res = await fetch(`${apiBase}/api/game/ticket`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        playerUuid: params.playerUuid,
        playerName: params.playerName,
        serverKey: params.serverKey,
      }),
    });
    const body = (await res.json()) as { ticket?: string; expiresAt?: string; error?: string };
    if (!res.ok || !body.ticket) {
      return { ok: false, error: body.error || `HTTP ${res.status}` };
    }
    return { ok: true, ticket: body.ticket, expiresAt: body.expiresAt };
  } catch {
    return { ok: false, error: 'Unable to reach KOMA backend for game ticket.' };
  }
}
