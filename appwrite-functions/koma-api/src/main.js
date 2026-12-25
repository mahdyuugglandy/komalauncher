import crypto from 'node:crypto';
import {
  GAME_SESSION_TTL_MS,
  GAME_TICKET_TTL_MS,
  MAX_ACTIVE_GAME_SESSIONS,
  RARITY_RANK,
  STORE_CATEGORIES,
  TABLES,
  VALID_ATTACHMENTS,
  VALID_CATEGORIES,
  VALID_MODEL_FORMATS,
  VALID_RARITIES,
  getRuntimeConfig,
} from './config.js';
import {
  AppwriteHttpError,
  Q,
  createDocument,
  deleteDocument,
  getDocument,
  isMissingTableError,
  isNotFoundError,
  listAllDocuments,
  listDocuments,
  updateDocument,
  upsertDocument,
  verifyUserJwt,
} from './appwriteDb.js';
import {
  buildCorsHeaders,
  computeOfflineUuid,
  extractSlug,
  formatMinecraftUuidDashed,
  getHeader,
  hashToken,
  makeDocId,
  mapStoreCategoryToClothesSlot,
  normalizeHex,
  normalizePriceCoins,
  normalizeProductRecord,
  normalizeServerKey,
  parseRequestBody,
  profileDocIdFromUuid,
  safeJsonParse,
  safeUrl,
  sanitizeModelTextures,
  sanitizeText,
  serializeProductForDb,
} from './utils.js';
import { applyWalletMutation, handleEconomyAndReferralRoutes } from './economy.js';

let publicCatalogCache = { items: null, expiresAt: 0 };

function sendJson(res, status, data, corsHeaders) {
  return res.json(data, status, {
    ...corsHeaders,
    'Content-Type': 'application/json; charset=utf-8',
  });
}

function getQueryParam(req, name) {
  if (req?.query && typeof req.query === 'object' && req.query[name] !== undefined) {
    return String(req.query[name]);
  }
  try {
    const u = new URL(req?.url || '/', 'https://koma.local');
    return u.searchParams.get(name) || '';
  } catch {
    return '';
  }
}

function getNormalizedPath(req) {
  const raw = typeof req?.path === 'string' && req.path
    ? req.path
    : (() => {
        try {
          return new URL(req?.url || '/', 'https://koma.local').pathname;
        } catch {
          return '/';
        }
      })();
  const cleaned = raw.replace(/\/+$/, '');
  return cleaned || '/';
}

async function fetchAllowlistedStaticCatalog() {
  const cfg = getRuntimeConfig();
  if (!cfg.catalogUrl) return [];
  if (publicCatalogCache.items && publicCatalogCache.expiresAt > Date.now()) {
    return publicCatalogCache.items;
  }

  let parsed;
  try {
    parsed = new URL(cfg.catalogUrl);
  } catch {
    return [];
  }
  if (parsed.protocol !== 'https:') return [];

  const allowedHosts = new Set(
    cfg.allowedOrigins
      .map((o) => {
        try {
          return new URL(o).hostname.toLowerCase();
        } catch {
          return '';
        }
      })
      .filter(Boolean)
  );
  if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(parsed.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const data = await response.json();
    if (!Array.isArray(data)) return [];
    const normalized = data.map(normalizeProductRecord).filter(Boolean);
    publicCatalogCache = { items: normalized, expiresAt: Date.now() + 5 * 60 * 1000 };
    return normalized;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function loadCatalogProducts({ includeDisabled = false } = {}) {
  let dbProducts = [];
  let dbAvailable = true;
  try {
    const docs = await listAllDocuments(TABLES.STORE_PRODUCTS, [], 1500);
    dbProducts = docs.map(normalizeProductRecord).filter(Boolean);
  } catch (err) {
    if (isMissingTableError(err)) {
      dbAvailable = false;
    } else {
      throw err;
    }
  }

  let items = dbProducts;
  let source = 'appwrite';
  if (!dbAvailable || dbProducts.length === 0) {
    const staticItems = await fetchAllowlistedStaticCatalog();
    if (staticItems.length > 0) {
      items = staticItems;
      source = 'static-catalog';
    }
  }

  const filtered = includeDisabled ? items : items.filter((p) => p.enabled !== false);
  return { items: filtered, dbAvailable, source };
}

async function findCatalogProductByIdOrSlug(idOrSlug) {
  const { items, dbAvailable } = await loadCatalogProducts({ includeDisabled: true });
  const target = String(idOrSlug || '').trim();
  const match = items.find((p) => p.id === target || p.slug === target) || null;
  return { product: match, dbAvailable };
}

async function loadUserOwnerships(userId) {
  const docs = await listAllDocuments(
    TABLES.OWNERSHIP,
    [Q.equal('userId', userId)],
    500
  );
  return docs.sort((a, b) => String(b.claimedAt || '').localeCompare(String(a.claimedAt || '')));
}

function buildPublicProduct(product, ownership = null) {
  const { _docId, ...rest } = product;
  const priceCoins = normalizePriceCoins(product.priceCoins);
  return {
    ...rest,
    price: 0,
    priceCents: 0,
    priceCoins,
    currency: priceCoins > 0 ? 'KOMA_COIN' : 'USD',
    isFree: priceCoins === 0,
    owned: Boolean(ownership),
    equipped: Boolean(ownership?.equipped),
    claimedAt: ownership?.claimedAt || null,
  };
}

function filterAndSortProducts(items, { category, rarity, search, sort }) {
  const cat = String(category || '').trim().toLowerCase();
  const rar = String(rarity || '').trim().toUpperCase();
  const q = String(search || '').trim().toLowerCase();
  const s = String(sort || 'featured').trim().toLowerCase();

  let list = items.filter((p) => p.enabled !== false);
  if (cat && cat !== 'all') list = list.filter((p) => p.category === cat);
  if (rar) list = list.filter((p) => p.rarity === rar);
  if (q) {
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (Array.isArray(p.tags) && p.tags.some((t) => String(t).toLowerCase().includes(q)))
    );
  }

  return [...list].sort((a, b) => {
    switch (s) {
      case 'popular':
        if (b.claimCount !== a.claimCount) return b.claimCount - a.claimCount;
        return Number(b.featured) - Number(a.featured);
      case 'newest':
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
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

function computeProfileVersionFromOwnerships(ownerships) {
  if (!ownerships.length) return 1;
  const stamp = ownerships
    .map((o) => `${o.productId}:${o.equipped ? 1 : 0}:${o.equippedAt || o.claimedAt || ''}`)
    .sort()
    .join('|');
  return parseInt(hashToken(stamp).slice(0, 8), 16) || 1;
}

function buildEquippedMapFromData(ownerships, productMap) {
  const ownedProductIds = ownerships.map((o) => String(o.productId));
  const equipped = {};
  for (const o of ownerships) {
    if (!o.equipped) continue;
    const p = productMap.get(String(o.productId));
    if (!p || p.enabled === false) continue;
    const slot = mapStoreCategoryToClothesSlot(p.category);
    equipped[slot] = {
      itemId: p.id,
      productId: p.id,
      name: p.name,
      category: p.category,
      geometryKey: p.geometryKey,
      modelUrl: p.modelUrl,
      modelFormat: p.modelFormat,
      ...(p.modelTextures ? { modelTextures: p.modelTextures } : {}),
      attachment: p.attachment,
      primaryColor: p.primaryColor,
      secondaryColor: p.secondaryColor,
      accentColor: p.accentColor,
      animated: p.animated,
    };
  }
  return {
    ownedProductIds,
    equipped,
    profileVersion: computeProfileVersionFromOwnerships(ownerships),
  };
}

/**
 * Keeps the existing `cosmetics_profiles` table in sync with authoritative ownership equips
 * so KOMA Launcher and the Forge 1.8.9 mod always read the exact same profile row by UUID.
 */
async function syncEquippedToProfilesTable(username, playerUuid, equippedMap) {
  const resolvedUuid = formatMinecraftUuidDashed(playerUuid) || computeOfflineUuid(username);
  const docId = profileDocIdFromUuid(resolvedUuid);
  if (!docId) return;

  let prev = {};
  try {
    prev = await getDocument(TABLES.PROFILES, docId);
  } catch (err) {
    if (!isNotFoundError(err)) return;
  }

  const prevEquipped = safeJsonParse(prev?.equippedJson, {});
  const mergedEquipped = prevEquipped && typeof prevEquipped === 'object' ? { ...prevEquipped } : {};

  let capeId = prev?.capeId ? String(prev.capeId) : '';
  let capeColor = prev?.capeColor ? String(prev.capeColor) : '';

  const slots = ['capes', 'glasses', 'hats', 'back', 'other'];
  for (const slot of slots) {
    const entry = equippedMap[slot];
    if (!entry) {
      if (slot === 'capes') {
        capeId = '';
        capeColor = '';
      } else {
        delete mergedEquipped[slot];
      }
      continue;
    }
    if (slot === 'capes') {
      capeId = String(entry.itemId || entry.productId || '');
      capeColor = String(entry.primaryColor || '');
    } else {
      mergedEquipped[slot] = {
        itemId: entry.itemId || entry.productId,
        category: slot,
        attachment: entry.attachment || 'back',
        primaryColor: entry.primaryColor || '#24B9F6',
        secondaryColor: entry.secondaryColor || '#0A2540',
        accentColor: entry.accentColor || '#7C3AED',
        transform: { posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0, scale: 1 },
      };
    }
  }

  let equippedJson = JSON.stringify(mergedEquipped);
  if (equippedJson.length > 4096) {
    const compact = {};
    for (const [k, v] of Object.entries(mergedEquipped)) {
      if (!v) continue;
      compact[k] = {
        itemId: v.itemId,
        category: v.category,
        attachment: v.attachment,
      };
    }
    equippedJson = JSON.stringify(compact);
    if (equippedJson.length > 4096) equippedJson = '{}';
  }

  const payload = {
    playerUuid: resolvedUuid.slice(0, 64),
    username: sanitizeText(username || prev?.username || 'Player', 64),
    selectedSkinId: sanitizeText(prev?.selectedSkinId || '', 128),
    skinModel: prev?.skinModel === 'Slim' ? 'Slim' : 'Classic',
    capeId: capeId.slice(0, 128),
    capeColor: capeColor.slice(0, 16),
    equippedJson,
    updatedAt: new Date().toISOString().slice(0, 64),
  };

  try {
    await upsertDocument(TABLES.PROFILES, docId, payload);
  } catch {
    // Non-fatal if profiles table is temporarily unavailable
  }
}

async function resolveEquippedFromProfileRow(playerUuid) {
  const formatted = formatMinecraftUuidDashed(playerUuid);
  if (!formatted) return null;
  const docId = profileDocIdFromUuid(formatted);
  try {
    const doc = await getDocument(TABLES.PROFILES, docId);
    const parsed = safeJsonParse(doc?.equippedJson, {});
    const equipped = parsed && typeof parsed === 'object' ? { ...parsed } : {};
    if (doc?.capeId && !equipped.capes) {
      equipped.capes = {
        itemId: String(doc.capeId),
        productId: String(doc.capeId),
        category: 'capes',
        primaryColor: doc.capeColor ? String(doc.capeColor) : '#24B9F6',
      };
    }
    return {
      playerUuid: formatted,
      username: String(doc?.username || ''),
      equipped,
      updatedAt: String(doc?.updatedAt || doc?.$updatedAt || new Date().toISOString()),
    };
  } catch (err) {
    if (isNotFoundError(err)) return null;
    return null;
  }
}

async function verifyGameSession(req) {
  const rawToken = getHeader(req, 'x-koma-game-session').trim();
  if (!rawToken || !rawToken.startsWith('koma_gs_') || rawToken.length > 200) {
    return null;
  }
  const tokenHash = hashToken(rawToken);
  const docId = makeDocId('gs', tokenHash);
  try {
    const session = await getDocument(TABLES.GAME_SESSIONS, docId);
    if (!session || session.tokenHash !== tokenHash) return null;
    const expiresAtMs = Date.parse(String(session.expiresAt || ''));
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
      await deleteDocument(TABLES.GAME_SESSIONS, docId).catch(() => {});
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

async function cleanupExpiredSessionsOpportunistic() {
  try {
    const nowIso = new Date().toISOString();
    const expired = await listDocuments(TABLES.GAME_SESSIONS, [
      Q.lessThanEqual('expiresAt', nowIso),
      Q.limit(20),
    ]);
    for (const doc of expired.documents) {
      await deleteDocument(TABLES.GAME_SESSIONS, doc.$id).catch(() => {});
    }
  } catch {
    // Best-effort opportunistic cleanup
  }
}

function validateAdminProductInput(body, existing = null) {
  const name = sanitizeText(body.name ?? existing?.name, 120);
  if (!name) return { error: 'نام محصول الزامی است.' };

  const rawCategory = String(body.category ?? existing?.category ?? 'other').trim().toLowerCase();
  if (!VALID_CATEGORIES.has(rawCategory)) {
    return { error: 'دسته‌بندی محصول نامعتبر است.' };
  }

  const rawRarity = String(body.rarity ?? existing?.rarity ?? 'COMMON').trim().toUpperCase();
  if (!VALID_RARITIES.has(rawRarity)) {
    return { error: 'درجه کمیابی نامعتبر است.' };
  }

  const rawAttachment = String(body.attachment ?? existing?.attachment ?? 'back').trim();
  const attachment = VALID_ATTACHMENTS.has(rawAttachment) ? rawAttachment : 'back';

  const rawModelFormat = String(body.modelFormat ?? existing?.modelFormat ?? 'procedural').trim().toLowerCase();
  const modelFormat = VALID_MODEL_FORMATS.has(rawModelFormat) ? rawModelFormat : 'procedural';

  const rawTags = body.tags ?? existing?.tags ?? [];
  const tags = Array.isArray(rawTags)
    ? rawTags.map((t) => sanitizeText(t, 32)).filter(Boolean).slice(0, 12)
    : [];

  const galleryImages = Array.isArray(body.galleryImages)
    ? body.galleryImages.map((u) => safeUrl(u, 512)).filter(Boolean).slice(0, 8)
    : existing?.galleryImages || [];

  const modelTextures =
    body.modelTextures !== undefined
      ? sanitizeModelTextures(body.modelTextures)
      : existing?.modelTextures;

  const now = new Date().toISOString();
  const id = existing?.id || `${extractSlug(name)}-${crypto.randomBytes(3).toString('hex')}`;

  return {
    product: {
      id,
      slug: existing?.slug || extractSlug(name),
      name,
      category: rawCategory,
      rarity: rawRarity,
      description: sanitizeText(body.description ?? existing?.description ?? '', 1000),
      imageUrl: body.imageUrl !== undefined ? safeUrl(body.imageUrl, 512) : (existing?.imageUrl || ''),
      galleryImages,
      modelUrl: body.modelUrl !== undefined ? safeUrl(body.modelUrl, 512) : (existing?.modelUrl || ''),
      modelFormat,
      ...(modelTextures ? { modelTextures } : {}),
      geometryKey: sanitizeText(body.geometryKey ?? existing?.geometryKey ?? id, 120),
      attachment,
      primaryColor: normalizeHex(body.primaryColor ?? existing?.primaryColor, '#24B9F6'),
      secondaryColor: normalizeHex(body.secondaryColor ?? existing?.secondaryColor, '#0A2540'),
      accentColor: normalizeHex(body.accentColor ?? existing?.accentColor, '#7C3AED'),
      animated: Boolean(body.animated ?? existing?.animated ?? false),
      compatibility: Array.isArray(body.compatibility)
        ? body.compatibility.map((c) => sanitizeText(c, 48)).filter(Boolean).slice(0, 8)
        : existing?.compatibility || ['1.8.9 Forge', 'KOMA Clothes 3D'],
      price: 0,
      priceCents: 0,
      priceCoins: normalizePriceCoins(body.priceCoins !== undefined ? body.priceCoins : existing?.priceCoins),
      currency: normalizePriceCoins(body.priceCoins !== undefined ? body.priceCoins : existing?.priceCoins) > 0 ? 'KOMA_COIN' : 'USD',
      isFree: normalizePriceCoins(body.priceCoins !== undefined ? body.priceCoins : existing?.priceCoins) === 0,
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : (existing?.enabled ?? true),
      featured: body.featured !== undefined ? Boolean(body.featured) : (existing?.featured ?? false),
      claimCount: existing?.claimCount ?? 0,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      tags,
    },
  };
}

export default async function handler({ req, res, error }) {
  const cfg = getRuntimeConfig();
  const corsHeaders = buildCorsHeaders(req, cfg.allowedOrigins);
  const method = String(req?.method || 'GET').toUpperCase();
  const path = getNormalizedPath(req);

  if (method === 'OPTIONS') {
    return res.empty(204, corsHeaders);
  }

  try {
    // Health endpoint (no secrets exposed)
    if (method === 'GET' && (path === '/' || path === '/api/health')) {
      return sendJson(
        res,
        200,
        {
          ok: true,
          service: 'koma-api',
          runtime: 'appwrite-functions',
          configured: Boolean(cfg.apiKey && cfg.databaseId),
          timestamp: new Date().toISOString(),
        },
        corsHeaders
      );
    }

    // --- Economy & Referral Routes ---
    if (
      path.startsWith('/api/economy/') ||
      path.startsWith('/api/referral/') ||
      path.startsWith('/api/admin/economy/')
    ) {
      const actor = await verifyUserJwt(req);
      const handled = await handleEconomyAndReferralRoutes({
        req,
        res,
        method,
        path,
        corsHeaders,
        actor,
        sendJson,
        parseRequestBody,
        getQueryParam,
      });
      if (handled !== null) return handled;
    }

    // --- Public Store Catalog ---
    if (method === 'GET' && path === '/api/store/categories') {
      const { items } = await loadCatalogProducts({ includeDisabled: false });
      const counts = { all: items.length };
      for (const p of items) {
        counts[p.category] = (counts[p.category] || 0) + 1;
      }
      const result = STORE_CATEGORIES.map((c) => ({
        ...c,
        count: counts[c.id] || 0,
      }));
      return sendJson(res, 200, result, corsHeaders);
    }

    if (method === 'GET' && path === '/api/store/products') {
      const actor = await verifyUserJwt(req);
      const { items } = await loadCatalogProducts({ includeDisabled: false });
      const filtered = filterAndSortProducts(items, {
        category: getQueryParam(req, 'category'),
        rarity: getQueryParam(req, 'rarity'),
        search: getQueryParam(req, 'search'),
        sort: getQueryParam(req, 'sort'),
      });
      let ownershipByProduct = new Map();
      if (actor) {
        try {
          const ownerships = await loadUserOwnerships(actor.id);
          ownershipByProduct = new Map(ownerships.map((o) => [String(o.productId), o]));
        } catch (err) {
          if (!isMissingTableError(err)) throw err;
        }
      }
      const annotated = filtered.map((p) => buildPublicProduct(p, ownershipByProduct.get(p.id) || null));
      return sendJson(res, 200, annotated, corsHeaders);
    }

    const singleProductMatch = path.match(/^\/api\/store\/products\/([^/]+)$/);
    if (method === 'GET' && singleProductMatch) {
      const targetId = decodeURIComponent(singleProductMatch[1]);
      const actor = await verifyUserJwt(req);
      const { product } = await findCatalogProductByIdOrSlug(targetId);
      if (!product || product.enabled === false) {
        return sendJson(res, 404, { error: 'محصول موردنظر یافت نشد.' }, corsHeaders);
      }
      let ownership = null;
      if (actor) {
        try {
          ownership = await getDocument(TABLES.OWNERSHIP, makeDocId('own', `${actor.id}:${product.id}`));
        } catch {
          ownership = null;
        }
      }
      return sendJson(res, 200, buildPublicProduct(product, ownership), corsHeaders);
    }

    // --- Claim Free or Purchase Paid (KOMA Coin) Cosmetic ---
    const claimMatch = path.match(/^\/api\/store\/products\/([^/]+)\/(claim|purchase)$/);
    if (method === 'POST' && claimMatch) {
      const actor = await verifyUserJwt(req);
      if (!actor) {
        return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'برای دریافت آیتم ابتدا وارد حساب KOMA شوید.' }, corsHeaders);
      }
      const targetId = decodeURIComponent(claimMatch[1]);
      const { product, dbAvailable } = await findCatalogProductByIdOrSlug(targetId);
      if (!product || product.enabled === false) {
        return sendJson(res, 404, { error: 'محصول موردنظر یافت نشد.' }, corsHeaders);
      }

      const ownershipId = makeDocId('own', `${actor.id}:${product.id}`);
      try {
        const existing = await getDocument(TABLES.OWNERSHIP, ownershipId);
        if (existing) {
          return sendJson(
            res,
            409,
            { code: 'ALREADY_OWNED', error: 'این آیتم قبلاً در انبار حساب شما ثبت شده است.' },
            corsHeaders
          );
        }
      } catch (err) {
        if (!isNotFoundError(err)) throw err;
      }

      const priceCoins = normalizePriceCoins(product.priceCoins);
      let walletAfter = null;
      let debited = false;
      if (priceCoins > 0) {
        try {
          const debitRes = await applyWalletMutation({
            userId: actor.id,
            username: actor.username,
            email: actor.email,
            delta: -priceCoins,
            type: 'PURCHASE',
            reason: `خرید آیتم فروشگاه: ${product.name}`,
            referenceId: product.id,
            actorUserId: actor.id,
            idempotencyKey: `purchase:${actor.id}:${product.id}`,
          });
          if (debitRes.duplicate) {
            return sendJson(
              res,
              409,
              { code: 'ALREADY_OWNED', error: 'تراکنش خرید این آیتم قبلاً ثبت شده است.' },
              corsHeaders
            );
          }
          walletAfter = debitRes.wallet;
          debited = true;
        } catch (debitErr) {
          if (debitErr?.code === 'INSUFFICIENT_COINS') {
            return sendJson(
              res,
              409,
              { code: 'INSUFFICIENT_COINS', error: `موجودی KOMA Coin کافی نیست. قیمت این آیتم ${priceCoins} سکه است.` },
              corsHeaders
            );
          }
          throw debitErr;
        }
      }

      const now = new Date().toISOString();
      const ownershipData = {
        userId: actor.id,
        productId: product.id,
        claimedAt: now,
        pricePaid: priceCoins,
        currency: priceCoins > 0 ? 'KOMA_COIN' : 'USD',
        status: 'OWNED',
        equipped: false,
        equippedSlot: mapStoreCategoryToClothesSlot(product.category),
        equippedAt: '',
      };

      let createdOwnership;
      try {
        createdOwnership = await createDocument(TABLES.OWNERSHIP, ownershipId, ownershipData);
      } catch (err) {
        // Atomic compensation: refund coins immediately if ownership grant fails
        if (debited && priceCoins > 0) {
          await applyWalletMutation({
            userId: actor.id,
            username: actor.username,
            email: actor.email,
            delta: priceCoins,
            type: 'PURCHASE_REFUND',
            reason: `بازگشت وجه به دلیل خطا در ثبت مالکیت ${product.name}`,
            referenceId: product.id,
            actorUserId: actor.id,
            idempotencyKey: `purchase_refund:${actor.id}:${product.id}`,
          }).catch(() => {});
        }
        if (err.status === 409) {
          return sendJson(
            res,
            409,
            { code: 'ALREADY_OWNED', error: 'این آیتم قبلاً در انبار حساب شما ثبت شده است.' },
            corsHeaders
          );
        }
        throw err;
      }

      if (dbAvailable && product._docId) {
        await updateDocument(TABLES.STORE_PRODUCTS, product._docId, {
          claimCount: (product.claimCount || 0) + 1,
          updatedAt: now,
        }).catch(() => {});
      }

      const ownerships = await loadUserOwnerships(actor.id);
      const profileVersion = computeProfileVersionFromOwnerships(ownerships);
      const publicProd = buildPublicProduct({ ...product, claimCount: (product.claimCount || 0) + 1 }, createdOwnership);

      return sendJson(
        res,
        201,
        {
          ok: true,
          message:
            priceCoins > 0
              ? `${product.name} با پرداخت ${priceCoins} KOMA Coin خریداری و به انبار شما اضافه شد!`
              : `${product.name} با موفقیت به انبار حساب KOMA شما اضافه شد!`,
          ownership: { id: ownershipId, ...ownershipData },
          profileVersion,
          walletBalance: walletAfter ? walletAfter.balance : undefined,
          product: publicProd,
        },
        corsHeaders
      );
    }

    // --- Inventory ---
    if (method === 'GET' && (path === '/api/store/inventory' || path === '/api/store/owned')) {
      const actor = await verifyUserJwt(req);
      if (!actor) {
        return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'ابتدا وارد حساب KOMA شوید.' }, corsHeaders);
      }
      const [ownerships, catalog] = await Promise.all([
        loadUserOwnerships(actor.id),
        loadCatalogProducts({ includeDisabled: true }),
      ]);
      const productMap = new Map(catalog.items.map((p) => [p.id, p]));
      const items = ownerships
        .map((o) => {
          const product = productMap.get(String(o.productId));
          if (!product) return null;
          return {
            ownershipId: o.$id,
            productId: product.id,
            name: product.name,
            category: product.category,
            clothesSlot: mapStoreCategoryToClothesSlot(product.category),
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
            claimedAt: String(o.claimedAt || ''),
            ownershipStatus: 'OWNED',
            equipped: Boolean(o.equipped),
            equippedAt: o.equippedAt ? String(o.equippedAt) : null,
          };
        })
        .filter(Boolean);

      return sendJson(
        res,
        200,
        {
          userId: actor.id,
          username: actor.username,
          profileVersion: computeProfileVersionFromOwnerships(ownerships),
          totalOwned: items.length,
          items,
        },
        corsHeaders
      );
    }

    // --- Equip / Unequip ---
    const equipMatch = path.match(/^\/api\/store\/inventory\/([^/]+)\/(equip|unequip)$/);
    if (method === 'POST' && equipMatch) {
      const actor = await verifyUserJwt(req);
      if (!actor) {
        return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'ابتدا وارد حساب KOMA شوید.' }, corsHeaders);
      }
      const productId = decodeURIComponent(equipMatch[1]);
      const action = equipMatch[2];
      const ownershipId = makeDocId('own', `${actor.id}:${productId}`);

      let ownership;
      try {
        ownership = await getDocument(TABLES.OWNERSHIP, ownershipId);
      } catch (err) {
        if (isNotFoundError(err)) {
          return sendJson(res, 403, { error: 'این آیتم هنوز در انبار شما ثبت نشده است.' }, corsHeaders);
        }
        throw err;
      }

      const [catalog, allOwnerships] = await Promise.all([
        loadCatalogProducts({ includeDisabled: true }),
        loadUserOwnerships(actor.id),
      ]);
      const productMap = new Map(catalog.items.map((p) => [p.id, p]));
      const product = productMap.get(productId);
      const slot = product ? mapStoreCategoryToClothesSlot(product.category) : (ownership.equippedSlot || 'other');
      const now = new Date().toISOString();

      if (action === 'equip') {
        // Unequip any other owned item occupying the same slot
        for (const o of allOwnerships) {
          if (o.$id === ownershipId || !o.equipped) continue;
          const otherProd = productMap.get(String(o.productId));
          const otherSlot = otherProd ? mapStoreCategoryToClothesSlot(otherProd.category) : o.equippedSlot;
          if (otherSlot === slot) {
            await updateDocument(TABLES.OWNERSHIP, o.$id, { equipped: false, equippedAt: '' }).catch(() => {});
            o.equipped = false;
          }
        }
        await updateDocument(TABLES.OWNERSHIP, ownershipId, {
          equipped: true,
          equippedSlot: slot,
          equippedAt: now,
        });
        const target = allOwnerships.find((o) => o.$id === ownershipId);
        if (target) {
          target.equipped = true;
          target.equippedSlot = slot;
          target.equippedAt = now;
        }
      } else {
        await updateDocument(TABLES.OWNERSHIP, ownershipId, {
          equipped: false,
          equippedAt: '',
        });
        const target = allOwnerships.find((o) => o.$id === ownershipId);
        if (target) {
          target.equipped = false;
          target.equippedAt = '';
        }
      }

      const built = buildEquippedMapFromData(allOwnerships, productMap);
      await syncEquippedToProfilesTable(actor.username, computeOfflineUuid(actor.username), built.equipped);

      return sendJson(
        res,
        200,
        {
          ok: true,
          productId,
          equipped: action === 'equip',
          profileVersion: built.profileVersion,
        },
        corsHeaders
      );
    }

    // --- Game Session Ticket & Multiplayer Sync (Minecraft Forge 1.8.9 Mod) ---
    if (method === 'POST' && path === '/api/game/ticket') {
      const actor = await verifyUserJwt(req);
      if (!actor) {
        return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'ابتدا وارد حساب KOMA شوید.' }, corsHeaders);
      }
      const body = parseRequestBody(req);
      const rawUuid = typeof body.playerUuid === 'string' ? body.playerUuid : '';
      const playerUuid = rawUuid ? formatMinecraftUuidDashed(rawUuid) || '' : '';
      const playerName = sanitizeText(body.playerName, 32);
      const serverKey = normalizeServerKey(body.serverKey);

      const ticket = `koma_gt_${crypto.randomBytes(24).toString('base64url')}`;
      const ticketHash = hashToken(ticket);
      const now = Date.now();
      const expiresAtIso = new Date(now + GAME_TICKET_TTL_MS).toISOString();

      await createDocument(TABLES.GAME_TICKETS, makeDocId('gt', ticketHash), {
        ticketHash,
        userId: actor.id,
        username: actor.username.slice(0, 64),
        playerUuid,
        playerName,
        serverKey,
        createdAt: new Date(now).toISOString(),
        expiresAt: expiresAtIso,
      });

      return sendJson(
        res,
        201,
        {
          ok: true,
          ticket,
          userId: actor.id,
          expiresAt: expiresAtIso,
          expiresInSec: Math.round(GAME_TICKET_TTL_MS / 1000),
        },
        corsHeaders
      );
    }

    if (method === 'POST' && path === '/api/game/session/exchange') {
      const body = parseRequestBody(req);
      const rawTicket = typeof body.ticket === 'string' ? body.ticket.trim() : '';
      if (!rawTicket || !rawTicket.startsWith('koma_gt_')) {
        return sendJson(res, 400, { code: 'INVALID_TICKET', error: 'بلیط نشست بازی نامعتبر است.' }, corsHeaders);
      }

      const ticketHash = hashToken(rawTicket);
      const ticketDocId = makeDocId('gt', ticketHash);
      let ticket;
      try {
        ticket = await getDocument(TABLES.GAME_TICKETS, ticketDocId);
      } catch (err) {
        if (isNotFoundError(err)) {
          return sendJson(
            res,
            401,
            { code: 'TICKET_USED_OR_INVALID', error: 'این بلیط نشست قبلاً مصرف شده یا نامعتبر است.' },
            corsHeaders
          );
        }
        throw err;
      }

      if (!ticket || ticket.ticketHash !== ticketHash) {
        return sendJson(
          res,
          401,
          { code: 'TICKET_USED_OR_INVALID', error: 'این بلیط نشست قبلاً مصرف شده یا نامعتبر است.' },
          corsHeaders
        );
      }

      // Single-use: delete ticket immediately before minting game session
      await deleteDocument(TABLES.GAME_TICKETS, ticketDocId).catch(() => {});

      if (Date.parse(String(ticket.expiresAt || '')) <= Date.now()) {
        return sendJson(res, 401, { code: 'TICKET_EXPIRED', error: 'بلیط نشست بازی منقضی شده است.' }, corsHeaders);
      }

      const requestedUuid =
        typeof body.playerUuid === 'string' ? formatMinecraftUuidDashed(body.playerUuid) : null;
      const playerUuid = requestedUuid || formatMinecraftUuidDashed(String(ticket.playerUuid || '')) || '';
      if (!playerUuid) {
        return sendJson(res, 400, { code: 'MISSING_PLAYER_UUID', error: 'شناسه UUID بازیکن الزامی است.' }, corsHeaders);
      }

      const playerName = sanitizeText(body.playerName, 32) || String(ticket.playerName || ticket.username || 'Player');
      const serverKey = normalizeServerKey(body.serverKey) || String(ticket.serverKey || 'lobby');

      // Remove any stale session owned by the same userId
      try {
        const oldSessions = await listDocuments(TABLES.GAME_SESSIONS, [
          Q.equal('userId', String(ticket.userId)),
          Q.limit(10),
        ]);
        for (const s of oldSessions.documents) {
          await deleteDocument(TABLES.GAME_SESSIONS, s.$id).catch(() => {});
        }
      } catch {
        // Non-fatal
      }

      const sessionToken = `koma_gs_${crypto.randomBytes(32).toString('base64url')}`;
      const tokenHash = hashToken(sessionToken);
      const sessionDocId = makeDocId('gs', tokenHash);
      const sessionId = `gs-${crypto.randomUUID()}`;
      const nowIso = new Date().toISOString();
      const expiresAtIso = new Date(Date.now() + GAME_SESSION_TTL_MS).toISOString();

      await createDocument(TABLES.GAME_SESSIONS, sessionDocId, {
        sessionId,
        tokenHash,
        userId: String(ticket.userId),
        username: String(ticket.username || '').slice(0, 64),
        playerUuid,
        playerName: playerName.slice(0, 32),
        serverKey,
        createdAt: nowIso,
        lastSeenAt: nowIso,
        expiresAt: expiresAtIso,
      });

      const [ownerships, catalog] = await Promise.all([
        loadUserOwnerships(String(ticket.userId)),
        loadCatalogProducts({ includeDisabled: false }),
      ]);
      const built = buildEquippedMapFromData(ownerships, new Map(catalog.items.map((p) => [p.id, p])));

      // Opportunistic expired cleanup
      cleanupExpiredSessionsOpportunistic();

      return sendJson(
        res,
        200,
        {
          ok: true,
          sessionToken,
          sessionId,
          userId: String(ticket.userId),
          username: String(ticket.username || ''),
          playerUuid,
          playerName,
          serverKey,
          identityMode: 'koma_session_uuid',
          profileVersion: built.profileVersion,
          ownedProductIds: built.ownedProductIds,
          equipped: built.equipped,
          expiresAt: expiresAtIso,
        },
        corsHeaders
      );
    }

    if (method === 'POST' && path === '/api/game/session/heartbeat') {
      const session = await verifyGameSession(req);
      if (!session) {
        return sendJson(res, 401, { code: 'INVALID_GAME_SESSION', error: 'نشست بازی معتبر نیست.' }, corsHeaders);
      }
      const body = parseRequestBody(req);
      const updates = {
        lastSeenAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + GAME_SESSION_TTL_MS).toISOString(),
      };
      if (typeof body.playerUuid === 'string') {
        const formatted = formatMinecraftUuidDashed(body.playerUuid);
        if (formatted) updates.playerUuid = formatted;
      }
      if (typeof body.playerName === 'string' && body.playerName.trim()) {
        updates.playerName = sanitizeText(body.playerName, 32);
      }
      if (typeof body.serverKey === 'string') {
        updates.serverKey = normalizeServerKey(body.serverKey) || 'lobby';
      }
      await updateDocument(TABLES.GAME_SESSIONS, session.$id, updates);

      let profileVersion = 1;
      try {
        const ownerships = await loadUserOwnerships(String(session.userId));
        profileVersion = computeProfileVersionFromOwnerships(ownerships);
      } catch {
        // ignore
      }

      return sendJson(
        res,
        200,
        {
          ok: true,
          sessionId: String(session.sessionId),
          serverKey: updates.serverKey || String(session.serverKey || 'lobby'),
          profileVersion,
          expiresAt: updates.expiresAt,
        },
        corsHeaders
      );
    }

    if (method === 'POST' && path === '/api/game/session/end') {
      const session = await verifyGameSession(req);
      if (!session) {
        return sendJson(res, 401, { code: 'INVALID_GAME_SESSION', error: 'نشست بازی معتبر نیست.' }, corsHeaders);
      }
      await deleteDocument(TABLES.GAME_SESSIONS, session.$id).catch(() => {});
      return sendJson(res, 200, { ok: true, ended: true }, corsHeaders);
    }

    if (method === 'GET' && path === '/api/game/sync') {
      const caller = await verifyGameSession(req);
      if (!caller) {
        return sendJson(res, 401, { code: 'INVALID_GAME_SESSION', error: 'نشست بازی معتبر نیست.' }, corsHeaders);
      }

      const serverKey = normalizeServerKey(getQueryParam(req, 'serverKey')) || String(caller.serverKey || '');
      const rawUuids = getQueryParam(req, 'uuids');
      const requestedUuids = new Set(
        rawUuids
          .split(',')
          .map((u) => formatMinecraftUuidDashed(u))
          .filter(Boolean)
      );
      const sinceDigest = sanitizeText(getQueryParam(req, 'since'), 64);

      const nowMs = Date.now();
      const sessions = await listAllDocuments(TABLES.GAME_SESSIONS, [], MAX_ACTIVE_GAME_SESSIONS);
      const matched = sessions.filter((s) => {
        if (Date.parse(String(s.expiresAt || '')) <= nowMs) return false;
        if (requestedUuids.size > 0 && requestedUuids.has(String(s.playerUuid))) return true;
        if (serverKey && String(s.serverKey) === serverKey) return true;
        return s.sessionId === caller.sessionId;
      });

      const catalog = await loadCatalogProducts({ includeDisabled: false });
      const productMap = new Map(catalog.items.map((p) => [p.id, p]));

      const playerEntries = [];
      for (const s of matched) {
        const ownerships = await loadUserOwnerships(String(s.userId));
        const built = buildEquippedMapFromData(ownerships, productMap);
        playerEntries.push({
          playerUuid: String(s.playerUuid),
          playerName: String(s.playerName || ''),
          userId: String(s.userId),
          komaUsername: String(s.username || ''),
          identityMode: 'koma_session_uuid',
          profileVersion: built.profileVersion,
          equipped: built.equipped,
          updatedAt: String(s.lastSeenAt || s.$updatedAt || new Date().toISOString()),
        });
      }

      const digestSource = playerEntries
        .map((p) => `${p.playerUuid}:${p.userId}:${p.profileVersion}`)
        .sort()
        .join('|');
      const syncVersion = hashToken(digestSource).slice(0, 16);

      if (sinceDigest && sinceDigest === syncVersion) {
        return sendJson(
          res,
          200,
          {
            ok: true,
            unchanged: true,
            syncVersion,
            serverKey,
            playerCount: playerEntries.length,
            players: [],
          },
          corsHeaders
        );
      }

      return sendJson(
        res,
        200,
        {
          ok: true,
          unchanged: false,
          syncVersion,
          serverKey,
          playerCount: playerEntries.length,
          players: playerEntries,
        },
        corsHeaders
      );
    }

    const gamePlayerMatch = path.match(/^\/api\/game\/players\/([^/]+)\/cosmetics$/);
    if (method === 'GET' && gamePlayerMatch) {
      const caller = await verifyGameSession(req);
      if (!caller) {
        return sendJson(res, 401, { code: 'INVALID_GAME_SESSION', error: 'نشست بازی معتبر نیست.' }, corsHeaders);
      }
      const formatted = formatMinecraftUuidDashed(decodeURIComponent(gamePlayerMatch[1]));
      if (!formatted) {
        return sendJson(res, 400, { error: 'Invalid player UUID.' }, corsHeaders);
      }

      const resSessions = await listDocuments(TABLES.GAME_SESSIONS, [
        Q.equal('playerUuid', formatted),
        Q.limit(5),
      ]);
      const active = resSessions.documents.find((s) => Date.parse(String(s.expiresAt || '')) > Date.now());
      if (active) {
        const [ownerships, catalog] = await Promise.all([
          loadUserOwnerships(String(active.userId)),
          loadCatalogProducts({ includeDisabled: false }),
        ]);
        const built = buildEquippedMapFromData(ownerships, new Map(catalog.items.map((p) => [p.id, p])));
        return sendJson(
          res,
          200,
          {
            active: true,
            identityMode: 'koma_session_uuid',
            playerUuid: String(active.playerUuid),
            playerName: String(active.playerName || ''),
            userId: String(active.userId),
            komaUsername: String(active.username || ''),
            profileVersion: built.profileVersion,
            equipped: built.equipped,
            updatedAt: String(active.lastSeenAt || new Date().toISOString()),
          },
          corsHeaders
        );
      }

      // Fallback to synced cosmetics_profiles table if player equipped via website/launcher
      const profileFallback = await resolveEquippedFromProfileRow(formatted);
      if (profileFallback) {
        return sendJson(
          res,
          200,
          {
            active: true,
            identityMode: 'koma_profile_table',
            playerUuid: profileFallback.playerUuid,
            playerName: profileFallback.username,
            komaUsername: profileFallback.username,
            profileVersion: 1,
            equipped: profileFallback.equipped,
            updatedAt: profileFallback.updatedAt,
          },
          corsHeaders
        );
      }

      return sendJson(res, 200, { active: false, playerUuid: formatted, equipped: {} }, corsHeaders);
    }

    // --- Launcher Authoritative Inventory & Public UUID Lookup ---
    if (method === 'GET' && path === '/api/launcher/inventory') {
      const actor = await verifyUserJwt(req);
      if (!actor) {
        return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'ابتدا وارد حساب KOMA شوید.' }, corsHeaders);
      }
      const [ownerships, catalog] = await Promise.all([
        loadUserOwnerships(actor.id),
        loadCatalogProducts({ includeDisabled: false }),
      ]);
      const built = buildEquippedMapFromData(ownerships, new Map(catalog.items.map((p) => [p.id, p])));
      return sendJson(
        res,
        200,
        {
          source: 'koma-appwrite-authoritative',
          userId: actor.id,
          username: actor.username,
          profileVersion: built.profileVersion,
          ownedProductIds: built.ownedProductIds,
          equipped: built.equipped,
          updatedAt: new Date().toISOString(),
        },
        corsHeaders
      );
    }

    const launcherUuidMatch = path.match(/^\/api\/launcher\/cosmetics\/([^/]+)$/);
    if (method === 'GET' && launcherUuidMatch) {
      const formatted = formatMinecraftUuidDashed(decodeURIComponent(launcherUuidMatch[1]));
      if (!formatted) {
        return sendJson(res, 400, { error: 'Invalid player UUID.' }, corsHeaders);
      }
      try {
        const resSessions = await listDocuments(TABLES.GAME_SESSIONS, [
          Q.equal('playerUuid', formatted),
          Q.limit(5),
        ]);
        const active = resSessions.documents.find((s) => Date.parse(String(s.expiresAt || '')) > Date.now());
        if (active) {
          const [ownerships, catalog] = await Promise.all([
            loadUserOwnerships(String(active.userId)),
            loadCatalogProducts({ includeDisabled: false }),
          ]);
          const built = buildEquippedMapFromData(ownerships, new Map(catalog.items.map((p) => [p.id, p])));
          return sendJson(
            res,
            200,
            {
              verified: true,
              activeSession: true,
              identityMode: 'koma_session_uuid',
              userId: String(active.userId),
              playerUuid: String(active.playerUuid),
              username: String(active.playerName || ''),
              profileVersion: built.profileVersion,
              ownedProductIds: built.ownedProductIds,
              equipped: built.equipped,
              updatedAt: String(active.lastSeenAt || new Date().toISOString()),
            },
            corsHeaders
          );
        }
      } catch (err) {
        if (!isMissingTableError(err)) throw err;
      }

      const profileFallback = await resolveEquippedFromProfileRow(formatted);
      if (profileFallback) {
        return sendJson(
          res,
          200,
          {
            verified: true,
            activeSession: false,
            playerUuid: profileFallback.playerUuid,
            username: profileFallback.username,
            ownedProductIds: [],
            equipped: profileFallback.equipped,
            updatedAt: profileFallback.updatedAt,
          },
          corsHeaders
        );
      }

      return sendJson(
        res,
        200,
        {
          verified: false,
          activeSession: false,
          playerUuid: formatted,
          username: null,
          ownedProductIds: [],
          equipped: {},
        },
        corsHeaders
      );
    }

    // --- Admin Store Management (strictly requires verified Appwrite admin label or 'admins' team) ---
    if (path.startsWith('/api/admin/store/')) {
      const actor = await verifyUserJwt(req);
      if (!actor) {
        return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'احراز هویت ادمین الزامی است.' }, corsHeaders);
      }
      if (actor.role !== 'ADMIN') {
        return sendJson(res, 403, { code: 'FORBIDDEN', error: 'این عملیات فقط برای مدیران مجاز است.' }, corsHeaders);
      }

      if (method === 'GET' && path === '/api/admin/store/stats') {
        const [{ items }, ownerships, sessionsRes] = await Promise.all([
          loadCatalogProducts({ includeDisabled: true }),
          listAllDocuments(TABLES.OWNERSHIP, [], 2000).catch(() => []),
          listDocuments(TABLES.GAME_SESSIONS, [Q.limit(100)]).catch(() => ({ total: 0, documents: [] })),
        ]);
        const enabledProducts = items.filter((p) => p.enabled !== false).length;
        const uniqueOwners = new Set(ownerships.map((o) => String(o.userId))).size;
        const nowMs = Date.now();
        const activeGameSessions = sessionsRes.documents.filter(
          (s) => Date.parse(String(s.expiresAt || '')) > nowMs
        ).length;
        return sendJson(
          res,
          200,
          {
            totalProducts: items.length,
            enabledProducts,
            disabledProducts: items.length - enabledProducts,
            totalClaims: ownerships.length,
            activeGameSessions,
            uniqueOwners,
          },
          corsHeaders
        );
      }

      if (method === 'GET' && path === '/api/admin/store/products') {
        const { items } = await loadCatalogProducts({ includeDisabled: true });
        return sendJson(res, 200, items.map((p) => buildPublicProduct(p)), corsHeaders);
      }

      if (method === 'POST' && path === '/api/admin/store/products') {
        const body = parseRequestBody(req);
        const validated = validateAdminProductInput(body, null);
        if (validated.error) {
          return sendJson(res, 400, { error: validated.error }, corsHeaders);
        }
        const docId = makeDocId('prd', validated.product.id);
        await createDocument(TABLES.STORE_PRODUCTS, docId, serializeProductForDb(validated.product));
        return sendJson(res, 201, buildPublicProduct(validated.product), corsHeaders);
      }

      const adminStatusMatch = path.match(/^\/api\/admin\/store\/products\/([^/]+)\/status$/);
      if (method === 'PATCH' && adminStatusMatch) {
        const targetId = decodeURIComponent(adminStatusMatch[1]);
        const { product } = await findCatalogProductByIdOrSlug(targetId);
        if (!product || !product._docId) {
          return sendJson(res, 404, { error: 'محصول در جدول store_products یافت نشد.' }, corsHeaders);
        }
        const body = parseRequestBody(req);
        const enabled = Boolean(body.enabled);
        const updatedAt = new Date().toISOString();
        await updateDocument(TABLES.STORE_PRODUCTS, product._docId, { enabled, updatedAt });
        return sendJson(res, 200, buildPublicProduct({ ...product, enabled, updatedAt }), corsHeaders);
      }

      const adminProductMatch = path.match(/^\/api\/admin\/store\/products\/([^/]+)$/);
      if (adminProductMatch && (method === 'PUT' || method === 'DELETE')) {
        const targetId = decodeURIComponent(adminProductMatch[1]);
        const { product } = await findCatalogProductByIdOrSlug(targetId);
        if (!product || !product._docId) {
          return sendJson(res, 404, { error: 'محصول در جدول store_products یافت نشد.' }, corsHeaders);
        }
        if (method === 'DELETE') {
          await deleteDocument(TABLES.STORE_PRODUCTS, product._docId);
          return sendJson(res, 200, { ok: true }, corsHeaders);
        }
        const body = parseRequestBody(req);
        const validated = validateAdminProductInput(body, product);
        if (validated.error) {
          return sendJson(res, 400, { error: validated.error }, corsHeaders);
        }
        await updateDocument(TABLES.STORE_PRODUCTS, product._docId, serializeProductForDb(validated.product));
        return sendJson(res, 200, buildPublicProduct(validated.product), corsHeaders);
      }
    }

    return sendJson(res, 404, { code: 'NOT_FOUND', error: `مسیر ${path} یافت نشد.` }, corsHeaders);
  } catch (err) {
    if (err instanceof AppwriteHttpError) {
      if (isMissingTableError(err)) {
        return sendJson(
          res,
          503,
          {
            code: 'TABLE_MISSING',
            error: 'یکی از جدول‌های بک‌اند در Appwrite (store_products / cosmetics_ownership / game_tickets / game_sessions) هنوز ساخته نشده است.',
          },
          corsHeaders
        );
      }
      if (err.status === 503) {
        return sendJson(res, 503, { code: err.code, error: err.message }, corsHeaders);
      }
      if (typeof error === 'function') error(`Appwrite error ${err.status}: ${err.code}`);
      return sendJson(res, 502, { code: err.code, error: 'خطا در ارتباط با پایگاه‌داده Appwrite.' }, corsHeaders);
    }
    if (typeof error === 'function') error('Unhandled KOMA API error');
    return sendJson(res, 500, { code: 'INTERNAL_ERROR', error: 'خطای داخلی سرور رخ داد.' }, corsHeaders);
  }
}
