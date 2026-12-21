import type { SkinEntry } from '../../types/launcher';

export interface SkinAtlasResult {
  canvas: HTMLCanvasElement;
  isLegacy64x32: boolean;
  width: number;
  height: number;
  detectedResolution: string;
}

/**
 * Generates a real 64x64 Minecraft-compatible skin texture canvas for color presets
 * so both WebGL Three.js and the Software 3D Canvas rasterizer share identical UV mapping.
 */
export function buildPresetSkinCanvas(skin: SkinEntry): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const primary = skin.primaryColor || '#1E1B2E';
  const secondary = skin.secondaryColor || '#5B21B6';
  const accent = skin.accentColor || '#A855F7';
  const skinTone = '#E0B89C';
  const hairDark = shadeHex(secondary, -0.35);
  const armorDark = shadeHex(primary, -0.22);
  const armorLight = shadeHex(primary, 0.14);

  ctx.imageSmoothingEnabled = false;

  // Helper to paint a Minecraft box net onto the 64x64 atlas
  const paintBox = (
    u: number,
    v: number,
    w: number,
    h: number,
    d: number,
    colors: { top: string; bottom: string; right: string; front: string; left: string; back: string }
  ) => {
    ctx.fillStyle = colors.top;
    ctx.fillRect(u + d, v, w, d);
    ctx.fillStyle = colors.bottom;
    ctx.fillRect(u + d + w, v, w, d);
    ctx.fillStyle = colors.right;
    ctx.fillRect(u, v + d, d, h);
    ctx.fillStyle = colors.front;
    ctx.fillRect(u + d, v + d, w, h);
    ctx.fillStyle = colors.left;
    ctx.fillRect(u + d + w, v + d, d, h);
    ctx.fillStyle = colors.back;
    ctx.fillRect(u + 2 * d + w, v + d, w, h);
  };

  // Head (8x8x8)
  paintBox(0, 0, 8, 8, 8, {
    top: hairDark,
    bottom: skinTone,
    right: skinTone,
    front: skinTone,
    left: skinTone,
    back: hairDark,
  });
  // Hair cap on front & sides
  ctx.fillStyle = hairDark;
  ctx.fillRect(8, 8, 8, 2);
  ctx.fillRect(0, 8, 8, 3);
  ctx.fillRect(16, 8, 8, 3);
  ctx.fillRect(0, 11, 2, 3);
  ctx.fillRect(22, 11, 2, 3);
  // Subtle forehead highlight
  ctx.fillStyle = secondary;
  ctx.fillRect(8, 8, 8, 1);
  // Eyes
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(9, 12, 2, 1);
  ctx.fillRect(13, 12, 2, 1);
  ctx.fillStyle = accent;
  ctx.fillRect(10, 12, 1, 1);
  ctx.fillRect(13, 12, 1, 1);
  // Subtle mouth
  ctx.fillStyle = '#A87962';
  ctx.fillRect(11, 14, 2, 1);

  // Outer hat rim accent
  ctx.fillStyle = secondary;
  ctx.fillRect(40, 8, 8, 1);
  ctx.fillRect(32, 8, 8, 1);
  ctx.fillRect(48, 8, 8, 1);
  ctx.fillRect(56, 8, 8, 1);

  // Torso (8x12x4)
  paintBox(16, 16, 8, 12, 4, {
    top: armorDark,
    bottom: armorDark,
    right: armorDark,
    front: primary,
    left: armorDark,
    back: primary,
  });
  // Chest armor detailing + accent core
  ctx.fillStyle = secondary;
  ctx.fillRect(20, 20, 8, 2);
  ctx.fillRect(22, 22, 4, 6);
  ctx.fillStyle = accent;
  ctx.fillRect(23, 22, 2, 4);
  ctx.fillRect(20, 29, 8, 1);
  // Back emblem
  ctx.fillStyle = secondary;
  ctx.fillRect(34, 22, 4, 4);
  ctx.fillStyle = accent;
  ctx.fillRect(35, 23, 2, 2);

  // Arms (Classic 4px or Slim 3px)
  const armW = skin.model === 'Slim' ? 3 : 4;
  // Right arm (40,16)
  paintBox(40, 16, armW, 12, 4, {
    top: armorLight,
    bottom: skinTone,
    right: armorDark,
    front: primary,
    left: primary,
    back: armorDark,
  });
  ctx.fillStyle = accent;
  ctx.fillRect(40, 20, armW * 2 + 8, 1);
  ctx.fillStyle = skinTone;
  ctx.fillRect(40, 29, armW * 2 + 8, 3);
  ctx.fillStyle = secondary;
  ctx.fillRect(40, 27, armW * 2 + 8, 2);

  // Left arm (32,48)
  paintBox(32, 48, armW, 12, 4, {
    top: armorLight,
    bottom: skinTone,
    right: primary,
    front: primary,
    left: armorDark,
    back: armorDark,
  });
  ctx.fillStyle = accent;
  ctx.fillRect(32, 52, armW * 2 + 8, 1);
  ctx.fillStyle = skinTone;
  ctx.fillRect(32, 61, armW * 2 + 8, 3);
  ctx.fillStyle = secondary;
  ctx.fillRect(32, 59, armW * 2 + 8, 2);

  // Right leg (0,16)
  paintBox(0, 16, 4, 12, 4, {
    top: armorDark,
    bottom: '#18181B',
    right: shadeHex(primary, -0.3),
    front: armorDark,
    left: armorDark,
    back: shadeHex(primary, -0.3),
  });
  // Boots
  ctx.fillStyle = '#18181B';
  ctx.fillRect(0, 28, 16, 4);
  ctx.fillStyle = accent;
  ctx.fillRect(4, 28, 4, 1);

  // Left leg (16,48)
  paintBox(16, 48, 4, 12, 4, {
    top: armorDark,
    bottom: '#18181B',
    right: armorDark,
    front: armorDark,
    left: shadeHex(primary, -0.3),
    back: shadeHex(primary, -0.3),
  });
  ctx.fillStyle = '#18181B';
  ctx.fillRect(16, 60, 16, 4);
  ctx.fillStyle = accent;
  ctx.fillRect(20, 60, 4, 1);

  return canvas;
}

/**
 * Generates a crisp pixel-art Minecraft-style cape texture (20x32 px = 2x cape detail).
 * Displays a regal woven border, vertical center crest, and geometric KOMA diamond emblem.
 */
export function buildProceduralCapeCanvas(
  primary: string,
  secondary: string,
  accent: string,
  animated = false,
  phase = 0
): HTMLCanvasElement {
  const W = 20;
  const H = 32;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;

  const pLight = shadeHex(primary, 0.14);
  const pDark = shadeHex(primary, -0.18);
  const sLight = shadeHex(secondary, 0.12);
  const aGlow = animated ? shadeHex(accent, Math.sin(phase * 2.5) * 0.12) : accent;

  // Vertical fabric bands with subtle cloth texture
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const edgeDist = Math.min(x, W - 1 - x, y, H - 1 - y);
      const checker = ((x + y) & 1) === 0;
      if (edgeDist === 0) {
        ctx.fillStyle = pDark;
      } else if (edgeDist === 1) {
        // Ornate pixel border trim
        ctx.fillStyle = (x + y) % 3 === 0 ? shadeHex(aGlow, -0.15) : aGlow;
      } else if (y < 5) {
        ctx.fillStyle = y === 2 ? aGlow : secondary;
      } else if (y >= H - 4) {
        ctx.fillStyle = y === H - 3 ? aGlow : (checker ? pDark : secondary);
      } else {
        const band = Math.sin((y / H) * Math.PI);
        if (band > 0.65) ctx.fillStyle = checker ? sLight : secondary;
        else if (band > 0.3) ctx.fillStyle = checker ? primary : pLight;
        else ctx.fillStyle = checker ? pDark : primary;
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Pixel corner studs
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(1, 1, 1, 1);
  ctx.fillRect(W - 2, 1, 1, 1);
  ctx.fillRect(1, H - 2, 1, 1);
  ctx.fillRect(W - 2, H - 2, 1, 1);

  // Center crisp KOMA diamond emblem (pixel-art raster)
  const cx = 9.5;
  const cy = 14.5;
  for (let y = 7; y <= 22; y++) {
    for (let x = 3; x <= 16; x++) {
      const d = Math.abs(x - cx) * 1.15 + Math.abs(y - cy) * 0.92;
      if (d <= 6.2 && d >= 4.4) {
        ctx.fillStyle = aGlow;
        ctx.fillRect(x, y, 1, 1);
      } else if (d < 4.4 && d >= 2.2) {
        ctx.fillStyle = pDark;
        ctx.fillRect(x, y, 1, 1);
      } else if (d < 2.2) {
        ctx.fillStyle = d < 1.0 ? '#FFFFFF' : shadeHex(aGlow, 0.2);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // Subtle vertical center rib below emblem
  ctx.fillStyle = aGlow;
  ctx.fillRect(9, 23, 2, 3);
  ctx.fillStyle = shadeHex(aGlow, -0.2);
  ctx.fillRect(8, 25, 4, 1);
  ctx.fillRect(6, 26, 8, 1);

  return canvas;
}

export interface PixelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export function extractPixelBuffer(canvas: HTMLCanvasElement): PixelBuffer | null {
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { width: img.width, height: img.height, data: img.data };
  } catch {
    return null;
  }
}

export function loadImageAsync(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode PNG image.'));
    img.src = src;
  });
}

export async function resolveSkinAtlas(skin: SkinEntry | null): Promise<SkinAtlasResult | null> {
  if (!skin) return null;
  if (!skin.imageDataUrl) {
    const canvas = buildPresetSkinCanvas(skin);
    return {
      canvas,
      isLegacy64x32: false,
      width: 64,
      height: 64,
      detectedResolution: '64×64',
    };
  }
  const img = await loadImageAsync(skin.imageDataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const isLegacy = Math.abs(w / h - 2) < 0.05;
  const isModern = Math.abs(w / h - 1) < 0.05;
  if (!isLegacy && !isModern) {
    throw new Error(`Unsupported skin dimensions (${w}×${h}). Use 64×64, 64×32, or HD square PNG.`);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas context.');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  return {
    canvas,
    isLegacy64x32: isLegacy,
    width: w,
    height: h,
    detectedResolution: `${w}×${h}`,
  };
}

export function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + Math.round(255 * amount)));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + Math.round(255 * amount)));
  const b = Math.min(255, Math.max(0, (num & 255) + Math.round(255 * amount)));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}
