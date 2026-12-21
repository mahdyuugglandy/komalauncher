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

/**
 * Strips private local custom asset blobs (GLB/glTF data URLs & private PNG data URLs)
 * before uploading to Appwrite so private user uploads never become public assets.
 */
function buildCloudSafePayload(profile: CosmeticProfile): Record<string, unknown> {
  const safeEquipped = Object.fromEntries(
    Object.entries(profile.equipped || {}).filter(([, eq]) => {
      if (!eq) return false;
      const isPrivateCustom = profile.customAssets.some((a) => a.id === eq.itemId && a.privateAsset);
      return !isPrivateCustom;
    })
  );

  return {
    playerUuid: profile.playerUuid.toLowerCase(),
    username: profile.username,
    selectedSkinId: profile.selectedSkinId,
    skinModel: profile.skinModel,
    capeId: profile.capeId || '',
    capeColor: profile.capeColor || '',
    equippedJson: JSON.stringify(safeEquipped),
    updatedAt: profile.updatedAt,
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
    const message = err instanceof Error ? err.message : String(err);
    const missingCollection = message.toLowerCase().includes('could not be found');
    return {
      ok: false,
      status: missingCollection ? 'local' : 'offline',
      error: missingCollection
        ? 'جدول cosmetics_profiles هنوز در Appwrite ساخته نشده (فقط ذخیره محلی فعال است).'
        : 'عدم دسترسی به Appwrite — پروفایل روی سیستم ذخیره شد.',
    };
  }
}

/**
 * Saves the cosmetic profile keyed by deterministic Minecraft player UUID
 * into the existing Appwrite project (no second auth system).
 * Uses sanitized UUID as document ID for instant lookup by the 1.8.9 Forge mod.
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
    const msg = updateErr instanceof Error ? updateErr.message : String(updateErr);
    if (msg.toLowerCase().includes('document with the requested id could not be found')) {
      try {
        await appwriteDatabases.createDocument(APPWRITE_DATABASE_ID, COSMETICS_COLLECTION_ID, docId, data);
        return { ok: true, status: 'synced' };
      } catch (createErr) {
        const createMsg = createErr instanceof Error ? createErr.message : String(createErr);
        const missingCol = createMsg.toLowerCase().includes('could not be found');
        return {
          ok: false,
          status: missingCol ? 'local' : 'offline',
          error: missingCol
            ? 'جدول cosmetics_profiles در Appwrite ساخته نشده است؛ پروفایل به صورت محلی ذخیره شد.'
            : createMsg,
        };
      }
    }
    const missingCol = msg.toLowerCase().includes('could not be found');
    const unauthorized = msg.toLowerCase().includes('not authorized') || msg.toLowerCase().includes('unauthorized');
    return {
      ok: false,
      status: missingCol || unauthorized ? 'local' : 'offline',
      error: missingCol
        ? 'جدول cosmetics_profiles در Appwrite ساخته نشده است؛ پروفایل به صورت محلی ذخیره شد.'
        : unauthorized
          ? 'برای همگام‌سازی ابری، سطح دسترسی جدول cosmetics_profiles را طبق راهنمای Appwrite تنظیم کنید.'
          : msg,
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
      attachment: string;
      primaryColor: string;
      secondaryColor: string;
      accentColor: string;
      animated?: boolean;
    }
  >;
  updatedAt?: string;
}

/**
 * Retrieves authoritative equipped cosmetics for an active KOMA game session UUID
 * from the KOMA backend (/api/launcher/cosmetics/:uuid).
 * Does not require Microsoft OAuth — identity is anchored to the KOMA account.
 */
export async function fetchServerCosmeticsByUuid(
  playerUuid: string
): Promise<{ ok: boolean; data?: ServerCosmeticsSyncResponse; error?: string }> {
  if (!playerUuid) {
    return { ok: false, error: 'Missing player UUID.' };
  }
  const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '')
    .trim()
    .replace(/\/+$/, '');
  const url = `${apiBase}/api/launcher/cosmetics/${encodeURIComponent(playerUuid.trim())}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, error: 'Server returned non-JSON response.' };
    }
    const data = (await res.json()) as ServerCosmeticsSyncResponse;
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'Unable to reach KOMA Store backend.' };
  }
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
