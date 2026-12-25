import crypto from 'node:crypto';
import { MODEL_TEXTURE_SLOTS } from './config.js';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeText(value, maxLen = 200) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export function normalizeHex(value, fallback = '#24B9F6') {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}

export function safeUrl(value, maxLen = 512) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > maxLen) return '';
  if (trimmed.startsWith('./') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    if (trimmed.includes('..') || trimmed.includes('\\')) return '';
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export function sanitizeModelTextures(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = {};
  for (const slot of MODEL_TEXTURE_SLOTS) {
    const cleaned = safeUrl(raw[slot], 512);
    if (cleaned) out[slot] = cleaned;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

export function makeDocId(prefix, seed) {
  const safePrefix = String(prefix || 'id')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 6);
  const digest = hashToken(seed).slice(0, 28);
  return `${safePrefix}_${digest}`.slice(0, 36);
}

export function profileDocIdFromUuid(playerUuid) {
  return String(playerUuid || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 36);
}

export function formatMinecraftUuidDashed(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase().replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/.test(clean)) return null;
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

/**
 * Computes Minecraft's exact offline-mode UUID v3:
 * UUID.nameUUIDFromBytes("OfflinePlayer:<username>".getBytes(UTF_8))
 * Matches src/utils/crypto.ts and Java's UUID.nameUUIDFromBytes byte-for-byte.
 */
export function computeOfflineUuid(username) {
  const safe = sanitizeText(username, 64) || 'Player';
  const digest = Buffer.from(crypto.createHash('md5').update(`OfflinePlayer:${safe}`, 'utf8').digest());
  digest[6] = (digest[6] & 0x0f) | 0x30;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function normalizeServerKey(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.:/_-]/g, '')
    .slice(0, 120);
}

export function mapStoreCategoryToClothesSlot(category) {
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

export function safeJsonParse(raw, fallback) {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function buildCorsHeaders(req, allowedOrigins) {
  const originHeader = String(getHeader(req, 'origin') || '').trim().replace(/\/+$/, '');
  const isAllowed = originHeader && allowedOrigins.includes(originHeader);
  const headers = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Appwrite-JWT, X-Koma-Game-Session, Accept',
    'Access-Control-Max-Age': '86400',
    'X-Content-Type-Options': 'nosniff',
  };
  if (isAllowed) {
    headers['Access-Control-Allow-Origin'] = originHeader;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return headers;
}

export function getHeader(req, name) {
  const headers = req?.headers;
  if (!headers || typeof headers !== 'object') return '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return Array.isArray(v) ? String(v[0] || '') : String(v || '');
    }
  }
  return '';
}

export function parseRequestBody(req) {
  if (!req) return {};
  if (req.bodyJson && typeof req.bodyJson === 'object') return req.bodyJson;
  if (req.body && typeof req.body === 'object') return req.body;
  const raw = typeof req.bodyText === 'string'
    ? req.bodyText
    : typeof req.bodyRaw === 'string'
      ? req.bodyRaw
      : typeof req.body === 'string'
        ? req.body
        : '';
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function extractSlug(name) {
  const base = sanitizeText(name, 80)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return base || `item-${crypto.randomBytes(4).toString('hex')}`;
}

export function normalizeProductRecord(doc) {
  if (!doc || typeof doc !== 'object') return null;
  const tags = Array.isArray(doc.tags)
    ? doc.tags.filter((t) => typeof t === 'string')
    : safeJsonParse(doc.tagsJson, []);
  const galleryImages = Array.isArray(doc.galleryImages)
    ? doc.galleryImages.filter((u) => typeof u === 'string')
    : safeJsonParse(doc.galleryImagesJson, []);
  const compatibility = Array.isArray(doc.compatibility)
    ? doc.compatibility.filter((c) => typeof c === 'string')
    : safeJsonParse(doc.compatibilityJson, ['1.8.9 Forge', 'KOMA Clothes 3D']);
  const modelTextures =
    doc.modelTextures && typeof doc.modelTextures === 'object'
      ? sanitizeModelTextures(doc.modelTextures)
      : sanitizeModelTextures(safeJsonParse(doc.modelTexturesJson, null));

  const id = sanitizeText(doc.productId || doc.id || doc.$id, 128);
  if (!id) return null;

  return {
    id,
    slug: sanitizeText(doc.slug || id, 128),
    name: sanitizeText(doc.name || id, 120),
    category: sanitizeText(doc.category || 'other', 32),
    rarity: sanitizeText(doc.rarity || 'COMMON', 16).toUpperCase(),
    description: sanitizeText(doc.description || '', 1000),
    imageUrl: safeUrl(doc.imageUrl, 512),
    galleryImages: Array.isArray(galleryImages) ? galleryImages.map((u) => safeUrl(u, 512)).filter(Boolean) : [],
    modelUrl: safeUrl(doc.modelUrl, 512),
    modelFormat: sanitizeText(doc.modelFormat || 'procedural', 24),
    ...(modelTextures ? { modelTextures } : {}),
    geometryKey: sanitizeText(doc.geometryKey || id, 120),
    attachment: sanitizeText(doc.attachment || 'back', 24),
    primaryColor: normalizeHex(doc.primaryColor, '#24B9F6'),
    secondaryColor: normalizeHex(doc.secondaryColor, '#0A2540'),
    accentColor: normalizeHex(doc.accentColor, '#7C3AED'),
    animated: Boolean(doc.animated),
    compatibility: Array.isArray(compatibility) && compatibility.length > 0 ? compatibility : ['1.8.9 Forge'],
    price: 0,
    priceCents: 0,
    priceCoins: normalizePriceCoins(doc.priceCoins),
    currency: normalizePriceCoins(doc.priceCoins) > 0 ? 'KOMA_COIN' : 'USD',
    isFree: normalizePriceCoins(doc.priceCoins) === 0,
    enabled: doc.enabled !== false,
    featured: Boolean(doc.featured),
    claimCount: Number.isFinite(Number(doc.claimCount)) ? Number(doc.claimCount) : 0,
    createdAt: sanitizeText(doc.createdAt || doc.$createdAt || new Date().toISOString(), 64),
    updatedAt: sanitizeText(doc.updatedAt || doc.$updatedAt || new Date().toISOString(), 64),
    tags: Array.isArray(tags) ? tags : [],
    _docId: doc.$id || null,
  };
}

export function normalizePriceCoins(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(1000000, Math.floor(num));
}

export function serializeProductForDb(product) {
  const clamp = (str, max) => String(str || '').slice(0, max);
  return {
    productId: clamp(product.id, 128),
    slug: clamp(product.slug, 128),
    name: clamp(product.name, 120),
    category: clamp(product.category, 32),
    rarity: clamp(product.rarity, 16),
    description: clamp(product.description, 1000),
    imageUrl: clamp(product.imageUrl, 512),
    galleryImagesJson: clamp(JSON.stringify(product.galleryImages || []), 2048),
    modelUrl: clamp(product.modelUrl, 512),
    modelFormat: clamp(product.modelFormat, 24),
    modelTexturesJson: clamp(JSON.stringify(product.modelTextures || {}), 2048),
    geometryKey: clamp(product.geometryKey, 120),
    attachment: clamp(product.attachment, 24),
    primaryColor: clamp(product.primaryColor, 16),
    secondaryColor: clamp(product.secondaryColor, 16),
    accentColor: clamp(product.accentColor, 16),
    animated: Boolean(product.animated),
    compatibilityJson: clamp(JSON.stringify(product.compatibility || ['1.8.9 Forge', 'KOMA Clothes 3D']), 512),
    priceCoins: normalizePriceCoins(product.priceCoins),
    enabled: product.enabled !== false,
    featured: Boolean(product.featured),
    claimCount: Math.max(0, Math.floor(Number(product.claimCount) || 0)),
    tagsJson: clamp(JSON.stringify(product.tags || []), 1024),
    createdAt: clamp(product.createdAt, 64),
    updatedAt: clamp(product.updatedAt, 64),
  };
}
