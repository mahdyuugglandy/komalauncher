#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const TEXTURE_SLOTS = ['primary', 'secondary', 'metal', 'glow', 'lens'];
const FLAT_TEX_DIRS = ['wings', 'hats', 'glasses', 'boots', 'gloves'];
const CAPE_EXTS = new Set(['.webp', '.png', '.jpg', '.jpeg']);

const BASE_CATEGORIES = [
  { id: 'all', name: 'All Products', faName: 'همه محصولات', description: 'Complete KOMA Store cosmetics catalog', sortOrder: 0 },
  { id: 'skins', name: 'Skins', faName: 'اسکین‌ها', description: 'Custom HD & classic Minecraft player skins', sortOrder: 1 },
  { id: 'capes', name: 'Capes', faName: 'شنل‌ها', description: 'Animated and royal woven capes', sortOrder: 2 },
  { id: 'glasses', name: '3D Glasses', faName: 'عینک سه‌بعدی', description: 'Futuristic visors, shades & tactical HUDs', sortOrder: 3 },
  { id: 'hats', name: 'Hats', faName: 'کلاه و تاج', description: 'Crowns, helmets, beanies & celestial halos', sortOrder: 4 },
  { id: 'back', name: 'Back Accessories', faName: 'اکسسوری پشت', description: 'Jetpacks, backpacks & floating rings', sortOrder: 5 },
  { id: 'wings', name: 'Wings', faName: 'بال‌ها', description: 'Animated dragon and seraphim wings', sortOrder: 6 },
  { id: 'accessories', name: '3D Accessories', faName: 'اکسسوری سه‌بعدی', description: 'Floating crystals, robots & energy orbs', sortOrder: 7 },
  { id: 'other', name: 'Other Cosmetics', faName: 'سایر آیتم‌ها', description: 'Pets, shoulder companions & aura effects', sortOrder: 8 },
];

const COLOR_PALETTES = [
  { match: /(crimson|blood|vampire|lava|flame|fire|ruby|rose|sakura|heart)/i, primary: '#BE123C', secondary: '#2A0A14', accent: '#FB7185' },
  { match: /(emerald|forest|druid|jade|poison|toxic|nature|aqua)/i, primary: '#059669', secondary: '#052E16', accent: '#34D399' },
  { match: /(frost|ice|glacier|ocean|cyan|matrix|wave|bubble)/i, primary: '#0284C7', secondary: '#082F49', accent: '#38BDF8' },
  { match: /(gold|brass|steam|solar|amber|autumn|maple|alchemist|crown|sun)/i, primary: '#D97706', secondary: '#291504', accent: '#FBBF24' },
  { match: /(amethyst|void|ender|astral|nebula|violet|shadow|eclipse|dark|raven|demon|reaper|witch|magic)/i, primary: '#7C3AED', secondary: '#1B102E', accent: '#E879F9' },
  { match: /(angel|celestial|seraph|archangel|divine|pastel|cherub|crystal|prism|star|aurora|light)/i, primary: '#6366F1', secondary: '#1E1B4B', accent: '#C4B5FD' },
  { match: /(cyber|mech|gundam|hover|visor|vr|nvg|chrome|knight|steel|clockwork)/i, primary: '#6D28D9', secondary: '#0F172A', accent: '#22D3EE' },
];

function inferPalette(id) {
  for (const p of COLOR_PALETTES) {
    if (p.match.test(id)) {
      return { primary: p.primary, secondary: p.secondary, accent: p.accent };
    }
  }
  return { primary: '#7C3AED', secondary: '#1E1B2E', accent: '#C084FC' };
}

function prettifyName(id) {
  return id
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function inferRarity(id, category) {
  const low = id.toLowerCase();
  if (/(archangel|seraphim|abyss|ender-dragon|celestial|divine|eclipse|valkyrie|gundam|mythic)/.test(low)) {
    return 'MYTHIC';
  }
  if (/(dragon|epic|demon|reaper|chronos|peacock|aurora|astral|void|cyber|crystal|nebula|kitsune)/.test(low)) {
    return 'LEGENDARY';
  }
  if (/(anime|prism|vampire|amethyst|druid|coral|magic|flame|lightning|alchemist|crown|tiara|kabuto|oni)/.test(low)) {
    return 'EPIC';
  }
  if (category === 'wings' || category === 'capes') {
    return 'RARE';
  }
  return 'COMMON';
}

function classifyModel(id) {
  const low = id.toLowerCase();
  if (low.startsWith('cape-')) {
    return { category: 'capes', attachment: 'back', subTag: 'cape', folderHint: 'capes' };
  }
  if (low.startsWith('gls-') || low.includes('glasses') || low.includes('visor') || low.includes('goggles') || low.includes('shades')) {
    return { category: 'glasses', attachment: 'face', subTag: 'glasses', folderHint: 'glasses' };
  }
  if (low.startsWith('hat-') || low.includes('crown') || low.includes('helm') || low.includes('tiara') || low.includes('kabuto')) {
    return { category: 'hats', attachment: 'head', subTag: 'hat', folderHint: 'hats' };
  }
  if (
    low.startsWith('wing-') ||
    low.includes('-wings') ||
    low.includes('wing') ||
    low === 'crimson-valkyrie-mech' ||
    low === 'cyber-gundam-wings'
  ) {
    return { category: 'wings', attachment: 'back', subTag: 'wings', folderHint: 'wings' };
  }
  if (low.startsWith('glv-')) {
    return { category: 'accessories', attachment: 'body', subTag: 'gloves', folderHint: 'gloves' };
  }
  if (low.startsWith('bot-')) {
    return { category: 'other', attachment: 'body', subTag: 'boots', folderHint: 'boots' };
  }
  return { category: 'other', attachment: 'world', subTag: 'cosmetic', folderHint: '' };
}

function resolveTextureRefToUrl(ref, mcTexturesDir, urlPrefix) {
  if (typeof ref !== 'string' || !ref.trim()) return null;
  let rel = ref.trim().replace(/^minecraft:/i, '').replace(/^\/+/, '');
  if (!/\.(png|webp|jpe?g)$/i.test(rel)) {
    rel = `${rel}.png`;
  }
  const abs = path.join(mcTexturesDir, rel);
  if (fs.existsSync(abs)) {
    return `${urlPrefix}/assets/minecraft/textures/${rel.replace(/\\/g, '/')}`;
  }
  return null;
}

function resolveModelTextures(id, modelJson, folderHint, mcTexturesDir, urlPrefix) {
  const out = {};

  // 1) Resolve directly from model JSON "textures" references
  if (modelJson && typeof modelJson.textures === 'object' && modelJson.textures !== null) {
    for (const [rawKey, rawVal] of Object.entries(modelJson.textures)) {
      if (rawKey === 'particle' || typeof rawVal !== 'string' || rawVal.startsWith('#')) continue;
      const lowerKey = rawKey.toLowerCase();
      const slot =
        lowerKey.includes('lens')
          ? 'lens'
          : lowerKey.includes('glow') || lowerKey.includes('emissive')
            ? 'glow'
            : lowerKey.includes('metal') || lowerKey.includes('trim') || lowerKey.includes('steel')
              ? 'metal'
              : lowerKey.includes('secondary')
                ? 'secondary'
                : lowerKey.includes('primary') || lowerKey === '0'
                  ? 'primary'
                  : null;
      if (!slot || out[slot]) continue;
      const url = resolveTextureRefToUrl(rawVal, mcTexturesDir, urlPrefix);
      if (url) out[slot] = url;
    }
  }

  // 2) Fallback: check nested per-item folder (e.g. textures/item/<id>/<slot>.png)
  const itemRoot = path.join(mcTexturesDir, 'item');
  for (const slot of TEXTURE_SLOTS) {
    if (out[slot]) continue;
    const nested = path.join(itemRoot, id, `${slot}.png`);
    if (fs.existsSync(nested)) {
      out[slot] = `${urlPrefix}/assets/minecraft/textures/item/${id}/${slot}.png`;
    }
  }

  // 3) Fallback: check shared category folders (e.g. textures/item/wings/<id>_<slot>.png)
  const searchDirs = folderHint && FLAT_TEX_DIRS.includes(folderHint)
    ? [folderHint, ...FLAT_TEX_DIRS.filter((d) => d !== folderHint)]
    : FLAT_TEX_DIRS;
  for (const slot of TEXTURE_SLOTS) {
    if (out[slot]) continue;
    for (const dir of searchDirs) {
      const flat = path.join(itemRoot, dir, `${id}_${slot}.png`);
      if (fs.existsSync(flat)) {
        out[slot] = `${urlPrefix}/assets/minecraft/textures/item/${dir}/${id}_${slot}.png`;
        break;
      }
    }
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Scans `public/cosmetics-pack/assets/minecraft/` and returns generated StoreProduct records
 * plus updated category counts. Supports adding/removing files freely plus optional overrides.
 */
export function scanCosmeticsPack(options = {}) {
  const rootDir = options.rootDir || DEFAULT_ROOT;
  const packDir = options.packDir || path.join(rootDir, 'public', 'cosmetics-pack');
  const urlPrefix = options.urlPrefix || './cosmetics-pack';
  const writeFiles = options.writeFiles !== false;

  const mcDir = path.join(packDir, 'assets', 'minecraft');
  const modelsDir = path.join(mcDir, 'models', 'item');
  const capesDir = path.join(mcDir, 'textures', 'capes');
  const texturesDir = path.join(mcDir, 'textures');
  const overridesPath = path.join(packDir, 'pack-overrides.json');

  const outProductsPath = path.join(rootDir, 'public', 'data', 'store-products.json');
  const outCategoriesPath = path.join(rootDir, 'public', 'data', 'store-categories.json');

  const packExists = fs.existsSync(mcDir);
  if (!packExists) {
    return {
      ok: true,
      packFound: false,
      packDir,
      products: [],
      categories: BASE_CATEGORIES.map((c) => ({ ...c, count: 0 })),
      summary: { total: 0, capes: 0, models: 0, disabled: 0 },
      message: `پوشه پک پیدا نشد: ${packDir}`,
    };
  }

  const overridesRaw = fs.existsSync(overridesPath) ? readJsonSafe(overridesPath) : null;
  const disabledSet = new Set(
    Array.isArray(overridesRaw?.disabled) ? overridesRaw.disabled.map((x) => String(x)) : []
  );
  const featuredSet = new Set(
    Array.isArray(overridesRaw?.featured) ? overridesRaw.featured.map((x) => String(x)) : []
  );
  const itemOverrides =
    overridesRaw && typeof overridesRaw.items === 'object' && overridesRaw.items !== null
      ? overridesRaw.items
      : {};

  // Index cape texture files by basename (without extension)
  const capeTextureMap = new Map();
  if (fs.existsSync(capesDir)) {
    for (const entry of fs.readdirSync(capesDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!CAPE_EXTS.has(ext)) continue;
      const base = path.basename(entry.name, path.extname(entry.name));
      // Prefer .webp over others if duplicate
      if (!capeTextureMap.has(base) || ext === '.webp') {
        capeTextureMap.set(base, `${urlPrefix}/assets/minecraft/textures/capes/${entry.name}`);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const seenIds = new Set();
  const products = [];
  let modelCount = 0;
  let capeCount = 0;

  // 1) Scan models/item/*.json
  if (fs.existsSync(modelsDir)) {
    const modelFiles = fs
      .readdirSync(modelsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.json'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));

    for (const fileName of modelFiles) {
      const id = path.basename(fileName, '.json');
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const info = classifyModel(id);
      const override = itemOverrides[id] || {};
      const modelPath = path.join(modelsDir, fileName);
      const modelJson = readJsonSafe(modelPath);
      const capeImageUrl = capeTextureMap.get(id) || '';
      const palette = inferPalette(id);
      const modelTextures = resolveModelTextures(id, modelJson, info.folderHint, texturesDir, urlPrefix);
      const category = override.category || info.category;
      const rarity = override.rarity || inferRarity(id, category);
      const enabled =
        override.enabled !== undefined ? Boolean(override.enabled) : !disabledSet.has(id);
      const featured =
        override.featured !== undefined
          ? Boolean(override.featured)
          : featuredSet.has(id) ||
            /^(archangel-aegis-wings|abyss-demon-wings|ender-dragon-wings|celestial-angel-wings|cyber-gundam-wings|cape-epic-001-|cape-anime-001-)/.test(id);

      const tags = Array.from(
        new Set([
          category,
          info.subTag,
          rarity.toLowerCase(),
          ...(id.includes('anime') ? ['anime'] : []),
          ...(id.includes('epic') ? ['epic'] : []),
          ...(capeImageUrl ? ['webp'] : []),
          'mcjson',
        ])
      );

      products.push({
        id,
        slug: id,
        name: override.name || prettifyName(id),
        category,
        rarity,
        description:
          override.description ||
          (category === 'capes'
            ? `Custom Minecraft cape (${info.subTag}) loaded directly from KOMA cosmetics pack.`
            : `3D Minecraft ${info.subTag} cosmetic loaded from KOMA cosmetics pack.`),
        imageUrl: override.imageUrl || capeImageUrl || '',
        galleryImages: capeImageUrl ? [capeImageUrl] : [],
        modelUrl: `${urlPrefix}/assets/minecraft/models/item/${fileName}`,
        modelFormat: 'mcjson',
        ...(modelTextures ? { modelTextures } : {}),
        geometryKey: 'custom_mcjson',
        attachment: override.attachment || info.attachment,
        primaryColor: override.primaryColor || palette.primary,
        secondaryColor: override.secondaryColor || palette.secondary,
        accentColor: override.accentColor || palette.accent,
        animated: Boolean(override.animated ?? /(wing|aura|flame|aurora|ripple|storm|starfield|nebula)/i.test(id)),
        compatibility: ['KOMA Launcher', 'Forge 1.8.9 Mod', 'Java Edition (Classic & Slim)'],
        price: 0,
        priceCents: 0,
        currency: 'USD',
        isFree: true,
        enabled,
        featured,
        claimCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
        tags,
      });
      if (category === 'capes') capeCount++;
      else modelCount++;
    }
  }

  // 2) Include any standalone cape textures (.webp/.png/.jpg) that have no matching .json model
  const capeIds = Array.from(capeTextureMap.keys()).sort((a, b) => a.localeCompare(b));
  for (const id of capeIds) {
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const imageUrl = capeTextureMap.get(id);
    const override = itemOverrides[id] || {};
    const palette = inferPalette(id);
    const rarity = override.rarity || inferRarity(id, 'capes');
    const enabled =
      override.enabled !== undefined ? Boolean(override.enabled) : !disabledSet.has(id);
    const featured =
      override.featured !== undefined
        ? Boolean(override.featured)
        : featuredSet.has(id) || /^(cape-epic-001-|cape-anime-001-)/.test(id);

    products.push({
      id,
      slug: id,
      name: override.name || prettifyName(id),
      category: 'capes',
      rarity,
      description: override.description || 'Custom HD WEBP Minecraft cape from KOMA cosmetics pack.',
      imageUrl,
      galleryImages: imageUrl ? [imageUrl] : [],
      modelUrl: '',
      modelFormat: 'texture',
      geometryKey: /(epic|aurora|flame|storm|nebula|ripple)/i.test(id) ? 'cape_animated' : 'cape_plain',
      attachment: 'back',
      primaryColor: override.primaryColor || palette.primary,
      secondaryColor: override.secondaryColor || palette.secondary,
      accentColor: override.accentColor || palette.accent,
      animated: Boolean(override.animated ?? /(epic|aurora|flame|storm|nebula|ripple)/i.test(id)),
      compatibility: ['KOMA Launcher', 'Forge 1.8.9 Mod', 'Java Edition (Classic & Slim)'],
      price: 0,
      priceCents: 0,
      currency: 'USD',
      isFree: true,
      enabled,
      featured,
      claimCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
      tags: ['capes', 'cape', 'webp', rarity.toLowerCase()],
    });
    capeCount++;
  }

  // Compute category counts (enabled items only)
  const counts = { all: 0 };
  for (const p of products) {
    if (!p.enabled) continue;
    counts.all++;
    counts[p.category] = (counts[p.category] || 0) + 1;
  }
  const categories = BASE_CATEGORIES.map((c) => ({
    ...c,
    count: counts[c.id] || 0,
  }));

  if (writeFiles) {
    fs.mkdirSync(path.dirname(outProductsPath), { recursive: true });
    fs.writeFileSync(outProductsPath, JSON.stringify(products, null, 2), 'utf8');
    fs.writeFileSync(outCategoriesPath, JSON.stringify(categories, null, 2), 'utf8');
  }

  return {
    ok: true,
    packFound: true,
    packDir,
    products,
    categories,
    summary: {
      total: products.length,
      capes: capeCount,
      models: modelCount,
      disabled: products.filter((p) => !p.enabled).length,
    },
    message: `اسکن پک کامل شد: ${products.length} آیتم (${modelCount} مدل سه‌بعدی و ${capeCount} شنل).`,
  };
}

// Allow running directly from CLI: `node scripts/scan-cosmetics-pack.mjs`
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const result = scanCosmeticsPack({ writeFiles: true });
  if (!result.packFound) {
    console.log('[scan:cosmetics] Pack folder not found yet at:', result.packDir);
    console.log('[scan:cosmetics] Copy the contents of "minecraft-700-cosmetics-and-capes-pack" (assets/, pack.mcmeta, README.txt) into public/cosmetics-pack/ and run again.');
  } else {
    console.log(`[scan:cosmetics] Indexed ${result.summary.total} cosmetics (${result.summary.models} 3D models, ${result.summary.capes} capes, ${result.summary.disabled} disabled).`);
    console.log('[scan:cosmetics] Updated public/data/store-products.json and public/data/store-categories.json.');
  }
}
