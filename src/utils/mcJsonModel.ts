import * as THREE from 'three';

export type McJsonTextureSlot = 'primary' | 'secondary' | 'metal' | 'glow' | 'lens';

export interface MinecraftJsonFace {
  texture?: string;
  uv?: [number, number, number, number];
  rotation?: number;
}

export interface MinecraftJsonRotation {
  origin: [number, number, number];
  axis: 'x' | 'y' | 'z';
  angle: number;
}

export interface MinecraftJsonElement {
  name?: string;
  from: [number, number, number];
  to: [number, number, number];
  rotation?: MinecraftJsonRotation;
  faces?: Partial<Record<'east' | 'west' | 'up' | 'down' | 'south' | 'north', MinecraftJsonFace>>;
}

export interface MinecraftJsonModel {
  credit?: string;
  texture_size?: [number, number];
  textures?: Record<string, string>;
  elements: MinecraftJsonElement[];
}

export interface McJsonTextureOptions {
  modelTextures?: Partial<Record<McJsonTextureSlot, string>>;
  /** Optional base URL pointing to the `assets/minecraft/textures` folder for auto-resolving pack texture refs. */
  texturesBaseUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
}

const ALL_SLOTS: readonly McJsonTextureSlot[] = ['primary', 'secondary', 'metal', 'glow', 'lens'];

// Three.js BoxGeometry material order: +X, -X, +Y, -Y, +Z, -Z
const BOX_FACE_ORDER: Array<'east' | 'west' | 'up' | 'down' | 'south' | 'north'> = [
  'east',
  'west',
  'up',
  'down',
  'south',
  'north',
];

export function normalizeMcJsonTexSlot(rawTex?: string): McJsonTextureSlot {
  if (!rawTex) return 'primary';
  const clean = rawTex.replace(/^#/, '').toLowerCase();
  if (clean.includes('lens') || clean.includes('glass')) return 'lens';
  if (clean.includes('glow') || clean.includes('emissive')) return 'glow';
  if (clean.includes('metal') || clean.includes('trim') || clean.includes('steel')) return 'metal';
  if (clean.includes('secondary')) return 'secondary';
  return 'primary';
}

const normalizeTexSlot = normalizeMcJsonTexSlot;

function inferTexturesBaseUrl(modelUrl: string): string | null {
  const marker = '/assets/minecraft/models/';
  const idx = modelUrl.toLowerCase().indexOf(marker);
  if (idx === -1) return null;
  return `${modelUrl.slice(0, idx)}/assets/minecraft/textures`;
}

function resolveRefUrl(rawRef: string, texturesBaseUrl: string): string | null {
  const trimmed = rawRef.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  let rel = trimmed.replace(/^minecraft:/i, '').replace(/^\/+/, '');
  if (!/\.(png|webp|jpe?g)$/i.test(rel)) {
    rel = `${rel}.png`;
  }
  return `${texturesBaseUrl.replace(/\/+$/, '')}/${rel}`;
}

function loadPixelTexture(url: string): Promise<THREE.Texture | null> {
  return new Promise((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      url,
      (tex) => {
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      () => resolve(null)
    );
  });
}

export async function fetchParsedMcJsonModel(modelUrl: string): Promise<MinecraftJsonModel> {
  let model: MinecraftJsonModel;
  if (modelUrl.startsWith('data:')) {
    const commaIdx = modelUrl.indexOf(',');
    const raw = commaIdx >= 0 ? modelUrl.slice(commaIdx + 1) : '';
    const text = modelUrl.includes(';base64,') ? atob(raw) : decodeURIComponent(raw);
    model = JSON.parse(text) as MinecraftJsonModel;
  } else {
    const res = await fetch(modelUrl, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`Failed to fetch Minecraft JSON model (${res.status})`);
    }
    model = (await res.json()) as MinecraftJsonModel;
  }

  if (!model || !Array.isArray(model.elements) || model.elements.length === 0) {
    throw new Error('Invalid Minecraft JSON model: missing elements');
  }
  return model;
}

/**
 * Fetches a Minecraft Java Edition JSON 3D item/cosmetic model (or parses a data URL)
 * and constructs a crisp pixelated Three.js Group with arbitrary element bounds and pivot rotations.
 */
export async function buildMcJsonModelGroup(
  modelUrl: string,
  options: McJsonTextureOptions = {}
): Promise<THREE.Group> {
  const model = await fetchParsedMcJsonModel(modelUrl);

  const slotUrls: Partial<Record<McJsonTextureSlot, string>> = { ...(options.modelTextures || {}) };
  const baseTexturesUrl = options.texturesBaseUrl || inferTexturesBaseUrl(modelUrl);

  // Auto-resolve relative Minecraft resource-pack texture references when explicit URLs are missing
  if (baseTexturesUrl && model.textures) {
    for (const [key, ref] of Object.entries(model.textures)) {
      if (key === 'particle' || typeof ref !== 'string') continue;
      const slot = normalizeTexSlot(key);
      if (slotUrls[slot]) continue;
      const resolved = resolveRefUrl(ref, baseTexturesUrl);
      if (resolved) slotUrls[slot] = resolved;
    }
  }

  const loadedTextures: Partial<Record<McJsonTextureSlot, THREE.Texture>> = {};

  await Promise.all(
    ALL_SLOTS.map(async (slot) => {
      const url = slotUrls[slot];
      if (!url) return;
      const tex = await loadPixelTexture(url);
      if (tex) loadedTextures[slot] = tex;
    })
  );

  const primaryColor = options.primaryColor || '#7C3AED';
  const secondaryColor = options.secondaryColor || '#1E1B2E';
  const accentColor = options.accentColor || '#E879F9';

  const makeSlotMaterial = (slot: McJsonTextureSlot) => {
    const tex = loadedTextures[slot];
    if (slot === 'lens') {
      return new THREE.MeshStandardMaterial({
        color: tex ? '#ffffff' : accentColor,
        map: tex || null,
        roughness: 0.12,
        metalness: 0.25,
        transparent: true,
        opacity: tex ? 0.78 : 0.62,
      });
    }
    if (slot === 'glow') {
      return new THREE.MeshStandardMaterial({
        color: tex ? '#ffffff' : accentColor,
        map: tex || null,
        emissive: new THREE.Color(tex ? '#ffffff' : accentColor),
        emissiveMap: tex || null,
        emissiveIntensity: tex ? 0.85 : 1.05,
        roughness: 0.25,
        metalness: 0.05,
        transparent: Boolean(tex),
        alphaTest: tex ? 0.1 : 0,
      });
    }
    if (slot === 'metal') {
      return new THREE.MeshStandardMaterial({
        color: tex ? '#ffffff' : '#94A3B8',
        map: tex || null,
        roughness: 0.28,
        metalness: 0.82,
        transparent: Boolean(tex),
        alphaTest: tex ? 0.1 : 0,
      });
    }
    if (slot === 'secondary') {
      return new THREE.MeshStandardMaterial({
        color: tex ? '#ffffff' : secondaryColor,
        map: tex || null,
        roughness: 0.72,
        metalness: 0.12,
        transparent: Boolean(tex),
        alphaTest: tex ? 0.1 : 0,
      });
    }
    return new THREE.MeshStandardMaterial({
      color: tex ? '#ffffff' : primaryColor,
      map: tex || null,
      roughness: 0.65,
      metalness: 0.18,
      transparent: Boolean(tex),
      alphaTest: tex ? 0.1 : 0,
    });
  };

  const materialCache: Record<McJsonTextureSlot, THREE.MeshStandardMaterial> = {
    primary: makeSlotMaterial('primary'),
    secondary: makeSlotMaterial('secondary'),
    metal: makeSlotMaterial('metal'),
    glow: makeSlotMaterial('glow'),
    lens: makeSlotMaterial('lens'),
  };

  const root = new THREE.Group();
  root.name = model.credit || 'mcjson_cosmetic';

  for (const el of model.elements) {
    if (!Array.isArray(el.from) || !Array.isArray(el.to)) continue;
    const minX = Math.min(el.from[0], el.to[0]);
    const maxX = Math.max(el.from[0], el.to[0]);
    const minY = Math.min(el.from[1], el.to[1]);
    const maxY = Math.max(el.from[1], el.to[1]);
    const minZ = Math.min(el.from[2], el.to[2]);
    const maxZ = Math.max(el.from[2], el.to[2]);

    const sx = Math.max(0.004, (maxX - minX) / 16);
    const sy = Math.max(0.004, (maxY - minY) / 16);
    const sz = Math.max(0.004, (maxZ - minZ) / 16);

    const cx = (minX + maxX) / 32 - 0.5;
    const cy = (minY + maxY) / 32 - 0.5;
    const cz = (minZ + maxZ) / 32 - 0.5;

    const geom = new THREE.BoxGeometry(sx, sy, sz);
    const faces = el.faces || {};
    const faceSlots = BOX_FACE_ORDER.map((dir) => normalizeTexSlot(faces[dir]?.texture));
    const uniqueSlots = new Set(faceSlots);
    const material =
      uniqueSlots.size === 1
        ? materialCache[faceSlots[0]]
        : faceSlots.map((slot) => materialCache[slot]);

    const mesh = new THREE.Mesh(geom, material);
    mesh.name = el.name || 'element';

    if (el.rotation && Array.isArray(el.rotation.origin)) {
      const px = el.rotation.origin[0] / 16 - 0.5;
      const py = el.rotation.origin[1] / 16 - 0.5;
      const pz = el.rotation.origin[2] / 16 - 0.5;

      const pivot = new THREE.Group();
      pivot.position.set(px, py, pz);
      mesh.position.set(cx - px, cy - py, cz - pz);
      pivot.add(mesh);

      const rad = THREE.MathUtils.degToRad(el.rotation.angle || 0);
      if (el.rotation.axis === 'x') pivot.rotation.x = rad;
      else if (el.rotation.axis === 'y') pivot.rotation.y = rad;
      else if (el.rotation.axis === 'z') pivot.rotation.z = rad;

      root.add(pivot);
    } else {
      mesh.position.set(cx, cy, cz);
      root.add(mesh);
    }
  }

  return root;
}
