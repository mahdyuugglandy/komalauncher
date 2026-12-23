import type { CosmeticItem, EquippedCosmetic } from '../../types/launcher';
import type { PixelBuffer, SkinAtlasResult } from './skinTextures';
import {
  ATTACHMENT_ANCHORS,
  getSoftwareCosmeticBoxes,
  resolveSoftwareColor,
} from './proceduralCosmetics';
import { normalizeMcJsonTexSlot, type MinecraftJsonModel } from '../../utils/mcJsonModel';

const PX = 0.1; // 1 Minecraft pixel = 0.1 world units (character height = 3.2 units)

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface ViewVert {
  vx: number;
  vy: number;
  vz: number;
  sx: number;
  sy: number;
  u: number;
  v: number;
}

interface TexRect {
  buf: PixelBuffer;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  flipU: boolean;
}

interface RenderQuad {
  v0: ViewVert;
  v1: ViewVert;
  v2: ViewVert;
  v3: ViewVert;
  r: number;
  g: number;
  b: number;
  a: number;
  packedColor: number;
  shade: number;
  rimR: number;
  rimG: number;
  rimB: number;
  emissive: boolean;
  tex: TexRect | null;
}

// Detect system endianness once for fast 32-bit packed RGBA writes into ImageData
const IS_LITTLE_ENDIAN = (() => {
  const b = new ArrayBuffer(4);
  new Uint32Array(b)[0] = 0x0a0b0c0d;
  return new Uint8Array(b)[0] === 0x0d;
})();

function packRgba(r: number, g: number, b: number, a: number): number {
  if (IS_LITTLE_ENDIAN) {
    return ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
  }
  return ((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255);
}

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : v | 0;
}

const HEX_CACHE = new Map<string, [number, number, number]>();
function parseHexRgb(hex: string): [number, number, number] {
  const hit = HEX_CACHE.get(hex);
  if (hit) return hit;
  const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
  let rgb: [number, number, number];
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    rgb = [Number.isNaN(r) ? 168 : r, Number.isNaN(g) ? 85 : g, Number.isNaN(b) ? 247 : b];
  } else if (clean.length === 6) {
    const n = parseInt(clean, 16);
    rgb = Number.isNaN(n) ? [168, 85, 247] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  } else {
    rgb = [168, 85, 247];
  }
  if (HEX_CACHE.size < 256) HEX_CACHE.set(hex, rgb);
  return rgb;
}

// Reusable scratch buffers to avoid per-frame GC allocations (huge win in JavaFX WebKit!)
const _worldCorners: Vec3[] = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0 }));
const _viewCorners: Array<{ vx: number; vy: number; vz: number }> = Array.from({ length: 8 }, () => ({ vx: 0, vy: 0, vz: 0 }));
const _screenCorners: Array<{ sx: number; sy: number; vz: number }> = Array.from({ length: 8 }, () => ({ sx: 0, sy: 0, vz: 0 }));

const FACE_DEFS: ReadonlyArray<{
  face: 'front' | 'back' | 'right' | 'left' | 'top' | 'bottom';
  i0: number;
  i1: number;
  i2: number;
  i3: number;
}> = [
  { face: 'front', i0: 3, i1: 2, i2: 1, i3: 0 },  // +Z
  { face: 'back', i0: 6, i1: 7, i2: 4, i3: 5 },   // -Z
  { face: 'right', i0: 7, i1: 3, i2: 0, i3: 4 },  // -X
  { face: 'left', i0: 2, i1: 6, i2: 5, i3: 1 },   // +X
  { face: 'top', i0: 7, i1: 6, i2: 2, i3: 3 },    // +Y
  { face: 'bottom', i0: 0, i1: 1, i2: 5, i3: 4 }, // -Y
];

/**
 * Reusable high-speed Software Z-buffer state using 32-bit packed pixels and 1/z depth buffer.
 * Zero per-frame allocation, cached studio backdrop + floor pedestal ring.
 */
export class SoftwareZBuffer {
  width = 0;
  height = 0;
  imageData: ImageData | null = null;
  colorData: Uint8ClampedArray = new Uint8ClampedArray(0);
  color32: Uint32Array = new Uint32Array(0);
  invZData: Float32Array = new Float32Array(0);
  baseBg32: Uint32Array = new Uint32Array(0);
  bgWithFloor32: Uint32Array = new Uint32Array(0);
  cachedFloorKey = '';
  opaqueQuads: RenderQuad[] = [];
  transparentQuads: RenderQuad[] = [];

  ensureSize(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const iw = Math.max(160, Math.min(440, Math.round(w)));
    const ih = Math.max(160, Math.min(340, Math.round(h)));
    if (this.width === iw && this.height === ih && this.imageData) return;

    this.width = iw;
    this.height = ih;
    this.imageData = ctx.createImageData(iw, ih);
    this.colorData = this.imageData.data;
    this.color32 = new Uint32Array(this.colorData.buffer);
    this.invZData = new Float32Array(iw * ih);
    this.baseBg32 = new Uint32Array(iw * ih);
    this.bgWithFloor32 = new Uint32Array(iw * ih);
    this.cachedFloorKey = '';

    // Precompute dark radial studio backdrop matching KOMA identity
    const cx = iw * 0.5;
    const cy = ih * 0.44;
    const maxR = Math.max(iw, ih) * 0.65;
    let idx = 0;
    for (let y = 0; y < ih; y++) {
      const dy = y - cy;
      const dy2 = dy * dy;
      for (let x = 0; x < iw; x++) {
        const dx = x - cx;
        const t = Math.min(1, Math.sqrt(dx * dx + dy2) / maxR);
        let r: number;
        let g: number;
        let b: number;
        if (t < 0.55) {
          const k = t / 0.55;
          r = 30 + (14 - 30) * k;
          g = 20 + (10 - 20) * k;
          b = 54 + (25 - 54) * k;
        } else {
          const k = (t - 0.55) / 0.45;
          r = 14 + (8 - 14) * k;
          g = 10 + (7 - 10) * k;
          b = 25 + (13 - 25) * k;
        }
        this.baseBg32[idx++] = packRgba(r | 0, g | 0, b | 0, 255);
      }
    }
  }

  ensureFloorAndClear(
    floorCx: number,
    floorCy: number,
    ringRx: number,
    ringRy: number
  ) {
    const key = `${floorCx | 0},${floorCy | 0},${ringRx | 0},${ringRy | 0}`;
    if (key !== this.cachedFloorKey) {
      this.cachedFloorKey = key;
      this.bgWithFloor32.set(this.baseBg32);

      const W = this.width;
      const H = this.height;
      const bg = new Uint8ClampedArray(this.bgWithFloor32.buffer);
      const minX = Math.max(0, Math.floor(floorCx - ringRx * 1.06));
      const maxX = Math.min(W - 1, Math.ceil(floorCx + ringRx * 1.06));
      const minY = Math.max(0, Math.floor(floorCy - ringRy * 1.06));
      const maxY = Math.min(H - 1, Math.ceil(floorCy + ringRy * 1.06));
      const invRx = 1 / ringRx;
      const invRy = 1 / ringRy;

      for (let py = minY; py <= maxY; py++) {
        const ny = (py - floorCy) * invRy;
        const ny2 = ny * ny;
        const rowOff = py * W;
        for (let px = minX; px <= maxX; px++) {
          const nx = (px - floorCx) * invRx;
          const d2 = nx * nx + ny2;
          if (d2 > 1.08) continue;
          const ci = (rowOff + px) * 4;
          if (d2 > 0.7744 && d2 < 0.8836) {
            const d = Math.sqrt(d2);
            const glow = 1 - Math.abs(d - 0.91) / 0.032;
            if (glow <= 0) continue;
            const a = 0.44 * glow;
            const invA = 1 - a;
            bg[ci] = (168 * a + bg[ci] * invA) | 0;
            bg[ci + 1] = (85 * a + bg[ci + 1] * invA) | 0;
            bg[ci + 2] = (247 * a + bg[ci + 2] * invA) | 0;
          } else if (d2 <= 0.7744) {
            const d = Math.sqrt(d2);
            const s = (1 - d / 0.88) * 0.52;
            const invS = 1 - s;
            bg[ci] = (bg[ci] * invS + 12 * s) | 0;
            bg[ci + 1] = (bg[ci + 1] * invS + 6 * s) | 0;
            bg[ci + 2] = (bg[ci + 2] * invS + 22 * s) | 0;
          }
        }
      }
    }
    this.color32.set(this.bgWithFloor32);
    this.invZData.fill(0);
  }
}

export interface SoftwareRenderParams {
  atlas: SkinAtlasResult | null;
  skinPixels: PixelBuffer | null;
  capePixels: PixelBuffer | null;
  capeBaseColor: string;
  skinModel: 'Classic' | 'Slim';
  showOverlay: boolean;
  equippedList: Array<{ item: CosmeticItem; eq: EquippedCosmetic }>;
  mcJsonModels?: Map<string, MinecraftJsonModel>;
  yaw: number;
  pitch: number;
  distance: number;
  timeSec: number;
  walking: boolean;
}

/**
 * Ultra-fast incremental edge-stepping 1/z triangle rasterizer.
 * Uses zero per-pixel function calls, zero divisions for solid cosmetic faces,
 * 32-bit packed pixel writes, and early scanline exit.
 */
function rasterizeTriangleFast(
  fb: SoftwareZBuffer,
  v0: ViewVert,
  v1: ViewVert,
  v2: ViewVert,
  q: RenderQuad,
  isTransparentPass: boolean
) {
  const x0 = v0.sx;
  const y0 = v0.sy;
  const x1 = v1.sx;
  const y1 = v1.sy;
  const x2 = v2.sx;
  const y2 = v2.sy;

  const area = (x2 - x0) * (y1 - y0) - (y2 - y0) * (x1 - x0);
  if (area > -0.05 && area < 0.05) return;

  const W = fb.width;
  const H = fb.height;

  let minX = Math.floor(x0 < x1 ? (x0 < x2 ? x0 : x2) : (x1 < x2 ? x1 : x2));
  let maxX = Math.ceil(x0 > x1 ? (x0 > x2 ? x0 : x2) : (x1 > x2 ? x1 : x2));
  let minY = Math.floor(y0 < y1 ? (y0 < y2 ? y0 : y2) : (y1 < y2 ? y1 : y2));
  let maxY = Math.ceil(y0 > y1 ? (y0 > y2 ? y0 : y2) : (y1 > y2 ? y1 : y2));

  if (minX < 0) minX = 0;
  if (maxX >= W) maxX = W - 1;
  if (minY < 0) minY = 0;
  if (maxY >= H) maxY = H - 1;
  if (minX > maxX || minY > maxY) return;

  const sign = area > 0 ? 1 : -1;
  const invArea = sign / area; // always positive!

  // Exact partial derivatives of edgeFn((px-xa)*(yb-ya) - (py-ya)*(xb-xa)):
  // dw/dx = (yb - ya), dw/dy = (xa - xb)
  const a01 = (y1 - y0) * sign;
  const b01 = (x0 - x1) * sign;
  const a12 = (y2 - y1) * sign;
  const b12 = (x1 - x2) * sign;
  const a20 = (y0 - y2) * sign;
  const b20 = (x2 - x0) * sign;

  const sx0 = minX + 0.5;
  const sy0 = minY + 0.5;

  let rowW0 = ((sx0 - x1) * (y2 - y1) - (sy0 - y1) * (x2 - x1)) * sign;
  let rowW1 = ((sx0 - x2) * (y0 - y2) - (sy0 - y2) * (x0 - x2)) * sign;
  let rowW2 = ((sx0 - x0) * (y1 - y0) - (sy0 - y0) * (x1 - x0)) * sign;

  const iw0 = 1 / v0.vz;
  const iw1 = 1 / v1.vz;
  const iw2 = 1 / v2.vz;

  // Incremental 1/z slopes (always positive, larger = closer!)
  const dinvZdx = (a12 * iw0 + a20 * iw1 + a01 * iw2) * invArea;
  const dinvZdy = (b12 * iw0 + b20 * iw1 + b01 * iw2) * invArea;
  let rowInvZ = (rowW0 * iw0 + rowW1 * iw1 + rowW2 * iw2) * invArea;

  const zbuf = fb.invZData;
  const col32 = fb.color32;
  const col8 = fb.colorData;
  const tex = q.tex;

  // --- FAST PATH 1: Solid opaque cosmetic voxel (ZERO divisions, ZERO branches, ONE Uint32 store!) ---
  if (!tex && !isTransparentPass && q.a >= 0.98) {
    const packed = q.packedColor;
    for (let py = minY; py <= maxY; py++) {
      let w0 = rowW0;
      let w1 = rowW1;
      let w2 = rowW2;
      let invZ = rowInvZ;
      let zIdx = py * W + minX;
      let entered = false;

      for (let px = minX; px <= maxX; px++) {
        if (w0 >= -0.001 && w1 >= -0.001 && w2 >= -0.001) {
          entered = true;
          if (invZ > zbuf[zIdx]) {
            zbuf[zIdx] = invZ;
            col32[zIdx] = packed;
          }
        } else if (entered) {
          break; // Exited convex triangle scanline
        }
        w0 += a12;
        w1 += a20;
        w2 += a01;
        invZ += dinvZdx;
        zIdx++;
      }
      rowW0 += b12;
      rowW1 += b20;
      rowW2 += b01;
      rowInvZ += dinvZdy;
    }
    return;
  }

  // --- FAST PATH 2: Translucent non-textured glass/slime/visor ---
  if (!tex) {
    const pa = q.a;
    const invA = 1 - pa;
    const pr = q.r * pa;
    const pg = q.g * pa;
    const pb = q.b * pa;
    for (let py = minY; py <= maxY; py++) {
      let w0 = rowW0;
      let w1 = rowW1;
      let w2 = rowW2;
      let invZ = rowInvZ;
      let zIdx = py * W + minX;
      let entered = false;

      for (let px = minX; px <= maxX; px++) {
        if (w0 >= -0.001 && w1 >= -0.001 && w2 >= -0.001) {
          entered = true;
          if (invZ > zbuf[zIdx]) {
            const cIdx = zIdx << 2;
            col8[cIdx] = (pr + col8[cIdx] * invA) | 0;
            col8[cIdx + 1] = (pg + col8[cIdx + 1] * invA) | 0;
            col8[cIdx + 2] = (pb + col8[cIdx + 2] * invA) | 0;
            col8[cIdx + 3] = 255;
          }
        } else if (entered) {
          break;
        }
        w0 += a12;
        w1 += a20;
        w2 += a01;
        invZ += dinvZdx;
        zIdx++;
      }
      rowW0 += b12;
      rowW1 += b20;
      rowW2 += b01;
      rowInvZ += dinvZdy;
    }
    return;
  }

  // --- FAST PATH 3: Textured perspective-exact Minecraft skin / cape / outer layers ---
  const texBuf = tex.buf;
  const texData = texBuf.data;
  const texW = texBuf.width;
  const texH = texBuf.height;
  const tsx = tex.sx;
  const tsy = tex.sy;
  const tsw = tex.sw;
  const tsh = tex.sh;
  const maxTx = texW - 1;
  const maxTy = texH - 1;
  const flipU = tex.flipU;
  const shade = q.shade;
  const rimR = q.rimR;
  const rimG = q.rimG;
  const rimB = q.rimB;
  const emissive = q.emissive;

  const u0w = v0.u * iw0;
  const u1w = v1.u * iw1;
  const u2w = v2.u * iw2;
  const v0w = v0.v * iw0;
  const v1w = v1.v * iw1;
  const v2w = v2.v * iw2;

  const duwdx = (a12 * u0w + a20 * u1w + a01 * u2w) * invArea;
  const duwdy = (b12 * u0w + b20 * u1w + b01 * u2w) * invArea;
  const dvwdx = (a12 * v0w + a20 * v1w + a01 * v2w) * invArea;
  const dvwdy = (b12 * v0w + b20 * v1w + b01 * v2w) * invArea;

  let rowUw = (rowW0 * u0w + rowW1 * u1w + rowW2 * u2w) * invArea;
  let rowVw = (rowW0 * v0w + rowW1 * v1w + rowW2 * v2w) * invArea;

  for (let py = minY; py <= maxY; py++) {
    let w0 = rowW0;
    let w1 = rowW1;
    let w2 = rowW2;
    let invZ = rowInvZ;
    let uw = rowUw;
    let vw = rowVw;
    let zIdx = py * W + minX;
    let entered = false;

    for (let px = minX; px <= maxX; px++) {
      if (w0 >= -0.001 && w1 >= -0.001 && w2 >= -0.001) {
        entered = true;
        if (invZ > zbuf[zIdx]) {
          const z = 1 / invZ;
          let u = uw * z;
          let v = vw * z;
          if (u < 0) u = 0;
          else if (u > 0.9999) u = 0.9999;
          if (v < 0) v = 0;
          else if (v > 0.9999) v = 0.9999;
          if (flipU) u = 1 - u;

          let tx = (tsx + u * tsw) | 0;
          let ty = (tsy + v * tsh) | 0;
          if (tx < 0) tx = 0;
          else if (tx > maxTx) tx = maxTx;
          if (ty < 0) ty = 0;
          else if (ty > maxTy) ty = maxTy;

          const ti = (ty * texW + tx) << 2;
          const ta = texData[ti + 3];
          if (ta >= 32) {
            const tr = texData[ti];
            const tg = texData[ti + 1];
            const tb = texData[ti + 2];
            const lift = !emissive && tr + tg + tb < 95 ? 16 : 0;
            const pr = clampByte((tr + lift) * shade + rimR);
            const pg = clampByte((tg + lift) * shade + rimG);
            const pb = clampByte((tb + lift) * shade + rimB);

            if (ta >= 245 && !isTransparentPass) {
              zbuf[zIdx] = invZ;
              col32[zIdx] = packRgba(pr, pg, pb, 255);
            } else {
              const pa = ta / 255;
              const invA = 1 - pa;
              const ci = zIdx << 2;
              col8[ci] = (pr * pa + col8[ci] * invA) | 0;
              col8[ci + 1] = (pg * pa + col8[ci + 1] * invA) | 0;
              col8[ci + 2] = (pb * pa + col8[ci + 2] * invA) | 0;
              col8[ci + 3] = 255;
            }
          }
        }
      } else if (entered) {
        break;
      }
      w0 += a12;
      w1 += a20;
      w2 += a01;
      invZ += dinvZdx;
      uw += duwdx;
      vw += dvwdx;
      zIdx++;
    }
    rowW0 += b12;
    rowW1 += b20;
    rowW2 += b01;
    rowInvZ += dinvZdy;
    rowUw += duwdy;
    rowVw += dvwdy;
  }
}

/**
 * Renders the full 3D Minecraft character, ALL 6 outer skin layers, cape, and ALL
 * procedural 3D voxel cosmetics into `fb` using a high-speed 1/z Software Z-buffer.
 */
export function renderSoftwareZBufferFrame(
  ctx: CanvasRenderingContext2D,
  fb: SoftwareZBuffer,
  canvasW: number,
  canvasH: number,
  params: SoftwareRenderParams
) {
  fb.ensureSize(ctx, canvasW, canvasH);

  const W = fb.width;
  const H = fb.height;
  const fovScale = Math.min(W, H) * 1.18;
  const targetY = 1.66;
  const halfW = W * 0.5;
  const halfH = H * 0.515;

  const cy = Math.cos(params.yaw);
  const sy = Math.sin(params.yaw);
  const cp = Math.cos(params.pitch);
  const sp = Math.sin(params.pitch);
  const dist = Math.max(2.6, Math.min(12, params.distance));

  // Floor pedestal center in screen space (cached inside bgWithFloor32!)
  const fLy = -targetY;
  const fVy = fLy * cp;
  const fVz = Math.max(0.45, dist - fLy * sp);
  const fCx = halfW;
  const fCy = halfH - (fVy / fVz) * fovScale;
  const ringRx = Math.max(18, (1.48 / fVz) * fovScale);
  const ringRy = Math.max(6, ringRx * Math.max(0.22, Math.abs(sp) * 0.92 + 0.16));

  fb.ensureFloorAndClear(fCx, fCy, ringRx, ringRy);

  // Key light (normalized)
  const lightX = 0.42;
  const lightY = 0.68;
  const lightZ = 0.60;

  const opaqueQuads = fb.opaqueQuads;
  const transparentQuads = fb.transparentQuads;
  opaqueQuads.length = 0;
  transparentQuads.length = 0;

  const pushBox = (
    cx: number,
    cy0: number,
    cz: number,
    bw: number,
    bh: number,
    bd: number,
    rx: number,
    ry: number,
    rz: number,
    pivot: Vec3 | null,
    prx: number,
    pry: number,
    prz: number,
    colorHex: string,
    opacity: number,
    emissive: boolean,
    pixelBuf: PixelBuffer | null,
    backOnlyPixelBuf: PixelBuffer | null,
    uvDef: { u: number; v: number; w: number; h: number; d: number; mirror?: boolean } | null,
    doubleSide: boolean
  ) => {
    const hw = bw * 0.5;
    const hh = bh * 0.5;
    const hd = bd * 0.5;

    const crx = rx !== 0 ? Math.cos(rx) : 1;
    const srx = rx !== 0 ? Math.sin(rx) : 0;
    const cry = ry !== 0 ? Math.cos(ry) : 1;
    const sry = ry !== 0 ? Math.sin(ry) : 0;
    const crz = rz !== 0 ? Math.cos(rz) : 1;
    const srz = rz !== 0 ? Math.sin(rz) : 0;

    const hasPivot = pivot !== null && (prx !== 0 || pry !== 0 || prz !== 0);
    const cpx = hasPivot && prx !== 0 ? Math.cos(prx) : 1;
    const spx = hasPivot && prx !== 0 ? Math.sin(prx) : 0;
    const cpy = hasPivot && pry !== 0 ? Math.cos(pry) : 1;
    const spy = hasPivot && pry !== 0 ? Math.sin(pry) : 0;
    const cpz = hasPivot && prz !== 0 ? Math.cos(prz) : 1;
    const spz = hasPivot && prz !== 0 ? Math.sin(prz) : 0;

    // Fill 8 corners in-place (zero allocation!)
    for (let i = 0; i < 8; i++) {
      let x = (i === 1 || i === 2 || i === 5 || i === 6) ? hw : -hw;
      let y = (i === 2 || i === 3 || i === 6 || i === 7) ? hh : -hh;
      let z = i < 4 ? hd : -hd;

      if (srx !== 0) { const ny = y * crx - z * srx; z = y * srx + z * crx; y = ny; }
      if (sry !== 0) { const nx = x * cry + z * sry; z = -x * sry + z * cry; x = nx; }
      if (srz !== 0) { const nx = x * crz - y * srz; y = x * srz + y * crz; x = nx; }

      x += cx; y += cy0; z += cz;

      if (hasPivot && pivot) {
        x -= pivot.x; y -= pivot.y; z -= pivot.z;
        if (spx !== 0) { const ny = y * cpx - z * spx; z = y * spx + z * cpx; y = ny; }
        if (spy !== 0) { const nx = x * cpy + z * spy; z = -x * spy + z * cpy; x = nx; }
        if (spz !== 0) { const nx = x * cpz - y * spz; y = x * spz + y * cpz; x = nx; }
        x += pivot.x; y += pivot.y; z += pivot.z;
      }

      const wc = _worldCorners[i];
      wc.x = x; wc.y = y; wc.z = z;

      const ly = y - targetY;
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      const y2 = ly * cp - z1 * sp;
      const z2 = ly * sp + z1 * cp;
      const vz = dist - z2;

      const vc = _viewCorners[i];
      vc.vx = x1; vc.vy = y2; vc.vz = vz;

      const safeZ = vz > 0.45 ? vz : 0.45;
      const sc = _screenCorners[i];
      sc.sx = halfW + (x1 / safeZ) * fovScale;
      sc.sy = halfH - (y2 / safeZ) * fovScale;
      sc.vz = safeZ;
    }

    const [cr, cg, cb] = parseHexRgb(colorHex);
    const isTrans = opacity < 0.98;
    const baseLift = !emissive && cr + cg + cb < 95 ? 14 : 0;

    for (let fi = 0; fi < 6; fi++) {
      const f = FACE_DEFS[fi];
      const v0 = _viewCorners[f.i0];
      const v1 = _viewCorners[f.i1];
      const v2 = _viewCorners[f.i2];
      const v3 = _viewCorners[f.i3];
      if (v0.vz < 0.5 || v1.vz < 0.5 || v2.vz < 0.5 || v3.vz < 0.5) continue;

      const vux = v3.vx - v0.vx;
      const vuy = v3.vy - v0.vy;
      const vuz = v3.vz - v0.vz;
      const vvx = v1.vx - v0.vx;
      const vvy = v1.vy - v0.vy;
      const vvz = v1.vz - v0.vz;

      const qcx = (v0.vx + v1.vx + v2.vx + v3.vx) * 0.25;
      const qcy = (v0.vy + v1.vy + v2.vy + v3.vy) * 0.25;
      const qcz = (v0.vz + v1.vz + v2.vz + v3.vz) * 0.25;
      const vnx = -(vuy * vvz - vuz * vvy);
      const vny = -(vuz * vvx - vux * vvz);
      const vnz = -(vux * vvy - vuy * vvx);
      const toCamDot = vnx * -qcx + vny * -qcy + vnz * -qcz;

      if (!doubleSide && toCamDot <= 0) continue;

      const w0 = _worldCorners[f.i0];
      const w1 = _worldCorners[f.i1];
      const w3 = _worldCorners[f.i3];
      const ux = w3.x - w0.x;
      const uy = w3.y - w0.y;
      const uz = w3.z - w0.z;
      const vx = w1.x - w0.x;
      const vy = w1.y - w0.y;
      const vz = w1.z - w0.z;
      let wnx = uy * vz - uz * vy;
      let wny = uz * vx - ux * vz;
      let wnz = ux * vy - uy * vx;
      const nScale = (toCamDot < 0 ? -1 : 1) / (Math.hypot(wnx, wny, wnz) || 1);
      wnx *= nScale; wny *= nScale; wnz *= nScale;

      const diff = Math.max(0, wnx * lightX + wny * lightY + wnz * lightZ);
      const upFill = Math.max(0, wny) * 0.08;
      const rim = emissive ? 0 : Math.max(0, wnx * -0.45 + wny * 0.35 + wnz * -0.82) * 0.36;
      const shade = emissive ? 1.08 : 0.72 + diff * 0.32 + upFill;
      const rimR = rim * 42;
      const rimG = rim * 22;
      const rimB = rim * 68;

      let tex: TexRect | null = null;
      if (backOnlyPixelBuf && f.face === 'back') {
        tex = { buf: backOnlyPixelBuf, sx: 0, sy: 0, sw: backOnlyPixelBuf.width, sh: backOnlyPixelBuf.height, flipU: false };
      } else if (pixelBuf && uvDef) {
        let sx = uvDef.u;
        let sy0 = uvDef.v;
        let sw = uvDef.w;
        let sh = uvDef.h;
        if (f.face === 'front') { sx = uvDef.u + uvDef.d; sy0 = uvDef.v + uvDef.d; }
        else if (f.face === 'back') { sx = uvDef.u + 2 * uvDef.d + uvDef.w; sy0 = uvDef.v + uvDef.d; }
        else if (f.face === 'right') { sx = uvDef.u; sy0 = uvDef.v + uvDef.d; sw = uvDef.d; }
        else if (f.face === 'left') { sx = uvDef.u + uvDef.d + uvDef.w; sy0 = uvDef.v + uvDef.d; sw = uvDef.d; }
        else if (f.face === 'top') { sx = uvDef.u + uvDef.d; sy0 = uvDef.v; sh = uvDef.d; }
        else { sx = uvDef.u + uvDef.d + uvDef.w; sy0 = uvDef.v; sh = uvDef.d; }
        tex = { buf: pixelBuf, sx, sy: sy0, sw, sh, flipU: Boolean(uvDef.mirror) };
      }

      const litR = clampByte((cr + baseLift) * shade + rimR);
      const litG = clampByte((cg + baseLift) * shade + rimG);
      const litB = clampByte((cb + baseLift) * shade + rimB);

      const s0 = _screenCorners[f.i0];
      const s1 = _screenCorners[f.i1];
      const s2 = _screenCorners[f.i2];
      const s3 = _screenCorners[f.i3];

      const quad: RenderQuad = {
        v0: { vx: v0.vx, vy: v0.vy, vz: s0.vz, sx: s0.sx, sy: s0.sy, u: 0, v: 0 },
        v1: { vx: v1.vx, vy: v1.vy, vz: s1.vz, sx: s1.sx, sy: s1.sy, u: 1, v: 0 },
        v2: { vx: v2.vx, vy: v2.vy, vz: s2.vz, sx: s2.sx, sy: s2.sy, u: 1, v: 1 },
        v3: { vx: v3.vx, vy: v3.vy, vz: s3.vz, sx: s3.sx, sy: s3.sy, u: 0, v: 1 },
        r: litR,
        g: litG,
        b: litB,
        a: opacity,
        packedColor: packRgba(litR, litG, litB, 255),
        shade,
        rimR,
        rimG,
        rimB,
        emissive,
        tex,
      };

      if (isTrans) transparentQuads.push(quad);
      else opaqueQuads.push(quad);
    }
  };

  // Smooth idle / walk animation matching Three.js rig
  const swing = params.walking ? Math.sin(params.timeSec * 4.5) * 0.44 : Math.sin(params.timeSec * 1.4) * 0.032;
  const headYaw = params.walking ? Math.sin(params.timeSec * 2.2) * 0.075 : Math.sin(params.timeSec * 0.9) * 0.055;
  const headPitch = params.walking ? Math.cos(params.timeSec * 2.2) * 0.025 : Math.sin(params.timeSec * 1.2) * 0.022;
  const bobY = params.walking ? Math.abs(Math.sin(params.timeSec * 4.5)) * 0.035 : 0;

  const armW = params.skinModel === 'Slim' ? 3 : 4;
  const armCx = params.skinModel === 'Slim' ? 0.55 : 0.6;
  const isLegacy = Boolean(params.atlas?.isLegacy64x32);
  const scaleX = params.atlas ? params.atlas.width / 64 : 1;
  const scaleY = params.atlas ? params.atlas.height / (isLegacy ? 32 : 64) : 1;

  const uv = (u: number, v: number, bw: number, bh: number, bd: number, mirror = false) => ({
    u: u * scaleX,
    v: v * scaleY,
    w: bw * scaleX,
    h: bh * scaleY,
    d: bd * scaleX,
    mirror,
  });

  const skinPixels = params.skinPixels;
  const headPivot: Vec3 = { x: 0, y: 2.4 + bobY, z: 0 };
  const rArmPivot: Vec3 = { x: -armCx, y: 2.4 + bobY, z: 0 };
  const lArmPivot: Vec3 = { x: armCx, y: 2.4 + bobY, z: 0 };
  const rLegPivot: Vec3 = { x: -0.2, y: 1.2 + bobY, z: 0 };
  const lLegPivot: Vec3 = { x: 0.2, y: 1.2 + bobY, z: 0 };

  // 1. Base Minecraft Character Body
  pushBox(0, 2.8 + bobY, 0, 8 * PX, 8 * PX, 8 * PX, 0, 0, 0, headPivot, headPitch, headYaw, 0, '#2E2547', 1, false, skinPixels, null, uv(0, 0, 8, 8, 8), false);
  pushBox(0, 1.8 + bobY, 0, 8 * PX, 12 * PX, 4 * PX, 0, 0, 0, null, 0, 0, 0, '#221C35', 1, false, skinPixels, null, uv(16, 16, 8, 12, 4), false);
  pushBox(-armCx, 1.8 + bobY, 0, armW * PX, 12 * PX, 4 * PX, 0, 0, 0, rArmPivot, swing, 0, -0.04, '#221C35', 1, false, skinPixels, null, uv(40, 16, armW, 12, 4), false);
  pushBox(armCx, 1.8 + bobY, 0, armW * PX, 12 * PX, 4 * PX, 0, 0, 0, lArmPivot, -swing, 0, 0.04, '#221C35', 1, false, skinPixels, null, isLegacy ? uv(40, 16, armW, 12, 4, true) : uv(32, 48, armW, 12, 4), false);
  pushBox(-0.2, 0.6 + bobY, 0, 4 * PX, 12 * PX, 4 * PX, 0, 0, 0, rLegPivot, -swing, 0, 0, '#191428', 1, false, skinPixels, null, uv(0, 16, 4, 12, 4), false);
  pushBox(0.2, 0.6 + bobY, 0, 4 * PX, 12 * PX, 4 * PX, 0, 0, 0, lLegPivot, swing, 0, 0, '#191428', 1, false, skinPixels, null, isLegacy ? uv(0, 16, 4, 12, 4, true) : uv(16, 48, 4, 12, 4), false);

  // 2. ALL 6 Outer Skin Overlay Layers
  if (params.showOverlay && skinPixels) {
    pushBox(0, 2.8 + bobY, 0, 8.8 * PX, 8.8 * PX, 8.8 * PX, 0, 0, 0, headPivot, headPitch, headYaw, 0, '#A855F7', 1, false, skinPixels, null, uv(32, 0, 8, 8, 8), true);
    if (!isLegacy) {
      pushBox(0, 1.8 + bobY, 0, 8.45 * PX, 12.45 * PX, 4.45 * PX, 0, 0, 0, null, 0, 0, 0, '#A855F7', 1, false, skinPixels, null, uv(16, 32, 8, 12, 4), true);
      pushBox(-armCx, 1.8 + bobY, 0, (armW + 0.45) * PX, 12.45 * PX, 4.45 * PX, 0, 0, 0, rArmPivot, swing, 0, -0.04, '#A855F7', 1, false, skinPixels, null, uv(40, 32, armW, 12, 4), true);
      pushBox(armCx, 1.8 + bobY, 0, (armW + 0.45) * PX, 12.45 * PX, 4.45 * PX, 0, 0, 0, lArmPivot, -swing, 0, 0.04, '#A855F7', 1, false, skinPixels, null, uv(48, 48, armW, 12, 4), true);
      pushBox(-0.2, 0.6 + bobY, 0, 4.45 * PX, 12.45 * PX, 4.45 * PX, 0, 0, 0, rLegPivot, -swing, 0, 0, '#A855F7', 1, false, skinPixels, null, uv(0, 32, 4, 12, 4), true);
      pushBox(0.2, 0.6 + bobY, 0, 4.45 * PX, 12.45 * PX, 4.45 * PX, 0, 0, 0, lLegPivot, swing, 0, 0, '#A855F7', 1, false, skinPixels, null, uv(0, 48, 4, 12, 4), true);
    }
  }

  // 3. Cape
  const hasCape = Boolean(params.capePixels);
  if (params.capePixels) {
    const capeSway = params.walking
      ? 0.26 + Math.sin(params.timeSec * 4.5) * 0.1
      : 0.11 + Math.sin(params.timeSec * 1.8) * 0.035;
    pushBox(
      0, 1.6 + bobY, -0.255, 10 * PX, 16 * PX, 0.65 * PX,
      0, 0, 0, { x: 0, y: 2.38 + bobY, z: -0.23 }, capeSway, 0, 0,
      params.capeBaseColor, 1, false, null, params.capePixels, null, false
    );
  }

  // 4. Procedural & custom_mcjson 3D Voxel Cosmetics
  const degToRad = Math.PI / 180;
  for (let ei = 0; ei < params.equippedList.length; ei++) {
    const { item, eq } = params.equippedList[ei];
    if (item.category === 'capes' || item.geometryKey === 'custom_glb') continue;
    const att = eq.attachment || item.attachment;
    const anchor = ATTACHMENT_ANCHORS[att];
    const t = eq.transform;
    const isHead = att === 'head' || att === 'face';
    const capeOffsetZ = att === 'back' && hasCape ? -0.11 : 0;
    const tScale = t.scale;
    const trx = t.rotX * degToRad;
    const try_ = t.rotY * degToRad;
    const trz = t.rotZ * degToRad;
    const baseAx = anchor[0] + t.posX * PX;
    const baseAy = anchor[1] + bobY + t.posY * PX;
    const baseAz = anchor[2] + capeOffsetZ + t.posZ * PX;
    const colors = {
      primary: eq.primaryColor || item.primaryColor,
      secondary: eq.secondaryColor || item.secondaryColor,
      accent: eq.accentColor || item.accentColor,
    };

    const isMcJson =
      item.geometryKey === 'custom_mcjson' ||
      item.modelFormat === 'mcjson' ||
      Boolean(params.mcJsonModels?.has(item.id));
    const mcModel = isMcJson ? params.mcJsonModels?.get(item.id) : undefined;
    if (isMcJson) {
      if (!mcModel || !Array.isArray(mcModel.elements) || mcModel.elements.length === 0) continue;
      // Compute bounding box of model elements (normalized 16-unit MC space) so scaling matches WebGL viewer
      let bMinX = Infinity, bMinY = Infinity, bMinZ = Infinity;
      let bMaxX = -Infinity, bMaxY = -Infinity, bMaxZ = -Infinity;
      for (let i = 0; i < mcModel.elements.length; i++) {
        const el = mcModel.elements[i];
        if (!Array.isArray(el.from) || !Array.isArray(el.to)) continue;
        const mnX = Math.min(el.from[0], el.to[0]) / 16 - 0.5;
        const mxX = Math.max(el.from[0], el.to[0]) / 16 - 0.5;
        const mnY = Math.min(el.from[1], el.to[1]) / 16 - 0.5;
        const mxY = Math.max(el.from[1], el.to[1]) / 16 - 0.5;
        const mnZ = Math.min(el.from[2], el.to[2]) / 16 - 0.5;
        const mxZ = Math.max(el.from[2], el.to[2]) / 16 - 0.5;
        if (mnX < bMinX) bMinX = mnX;
        if (mxX > bMaxX) bMaxX = mxX;
        if (mnY < bMinY) bMinY = mnY;
        if (mxY > bMaxY) bMaxY = mxY;
        if (mnZ < bMinZ) bMinZ = mnZ;
        if (mxZ > bMaxZ) bMaxZ = mxZ;
      }
      if (!Number.isFinite(bMinX)) continue;
      const maxDim = Math.max(bMaxX - bMinX, bMaxY - bMinY, bMaxZ - bMinZ, 0.001);
      const normScale = ((att === 'back' ? 1.85 : 0.95) / maxDim) * tScale;
      const midX = (bMinX + bMaxX) * 0.5;
      const midY = (bMinY + bMaxY) * 0.5;
      const midZ = (bMinZ + bMaxZ) * 0.5;
      const animBob = item.animated ? Math.sin(params.timeSec * 2.2) * 0.045 : 0;
      const wingFlap = item.animated && att === 'back'
        ? Math.sin(params.timeSec * 2.5) * (params.walking ? 0.16 : 0.08)
        : 0;

      for (let i = 0; i < mcModel.elements.length; i++) {
        const el = mcModel.elements[i];
        if (!Array.isArray(el.from) || !Array.isArray(el.to)) continue;
        const mnX = Math.min(el.from[0], el.to[0]);
        const mxX = Math.max(el.from[0], el.to[0]);
        const mnY = Math.min(el.from[1], el.to[1]);
        const mxY = Math.max(el.from[1], el.to[1]);
        const mnZ = Math.min(el.from[2], el.to[2]);
        const mxZ = Math.max(el.from[2], el.to[2]);

        const sx = Math.max(0.012, ((mxX - mnX) / 16) * normScale);
        const sy = Math.max(0.012, ((mxY - mnY) / 16) * normScale);
        const sz = Math.max(0.012, ((mxZ - mnZ) / 16) * normScale);

        let lx = ((mnX + mxX) / 32 - 0.5 - midX) * normScale;
        let ly = ((mnY + mxY) / 32 - 0.5 - midY) * normScale;
        let lz = ((mnZ + mxZ) / 32 - 0.5 - midZ) * normScale;

        // Element-local MC rotation around el.rotation.origin
        let elRx = 0, elRy = 0, elRz = 0;
        if (el.rotation && Array.isArray(el.rotation.origin)) {
          const ox = (el.rotation.origin[0] / 16 - 0.5 - midX) * normScale;
          const oy = (el.rotation.origin[1] / 16 - 0.5 - midY) * normScale;
          const oz = (el.rotation.origin[2] / 16 - 0.5 - midZ) * normScale;
          const rad = (el.rotation.angle || 0) * degToRad;
          const dx = lx - ox, dy = ly - oy, dz = lz - oz;
          const c = Math.cos(rad), s = Math.sin(rad);
          if (el.rotation.axis === 'x') {
            elRx = rad;
            ly = oy + dy * c - dz * s;
            lz = oz + dy * s + dz * c;
          } else if (el.rotation.axis === 'y') {
            elRy = rad;
            lx = ox + dx * c + dz * s;
            lz = oz - dx * s + dz * c;
          } else if (el.rotation.axis === 'z') {
            elRz = rad;
            lx = ox + dx * c - dy * s;
            ly = oy + dx * s + dy * c;
          }
        }

        // Subtle wing breathing flap for animated back cosmetics
        if (wingFlap !== 0) {
          const sideSign = lx >= 0 ? 1 : -1;
          const yawAng = sideSign * wingFlap;
          const cw = Math.cos(yawAng), sw = Math.sin(yawAng);
          const nx = lx * cw + lz * sw;
          lz = -lx * sw + lz * cw;
          lx = nx;
          elRy += yawAng;
        }

        // Determine dominant face texture slot
        const faces = el.faces || {};
        const firstFaceTex =
          faces.south?.texture ||
          faces.north?.texture ||
          faces.east?.texture ||
          faces.west?.texture ||
          faces.up?.texture ||
          faces.down?.texture;
        const slot = normalizeMcJsonTexSlot(firstFaceTex);
        const colHex =
          slot === 'glow' || slot === 'lens'
            ? colors.accent
            : slot === 'metal'
              ? '#94A3B8'
              : slot === 'secondary'
                ? colors.secondary
                : colors.primary;
        const isGlow = slot === 'glow';
        const op = slot === 'lens' ? 0.62 : 1;

        pushBox(
          baseAx + lx,
          baseAy + animBob + ly,
          baseAz + lz,
          sx,
          sy,
          sz,
          elRx + trx,
          elRy + try_,
          elRz + trz,
          isHead ? headPivot : null,
          isHead ? headPitch : 0,
          isHead ? headYaw : 0,
          0,
          colHex,
          op,
          isGlow,
          null,
          null,
          null,
          op < 0.98
        );
      }
      continue;
    }

    const boxes = getSoftwareCosmeticBoxes(item.geometryKey);

    for (let bi = 0; bi < boxes.length; bi++) {
      const b = boxes[bi];
      const colHex = resolveSoftwareColor(b.color, colors);
      let bx = b.pos[0];
      let by = b.pos[1];
      let bz = b.pos[2];
      const brx = b.rot?.[0] ?? 0;
      let bry = b.rot?.[1] ?? 0;
      const brz = b.rot?.[2] ?? 0;

      if (b.anim === 'bob') by += Math.sin(params.timeSec * 2.2) * 0.05;
      else if (b.anim === 'wingL') bry += Math.sin(params.timeSec * 2.5) * (params.walking ? 0.22 : 0.1);
      else if (b.anim === 'wingR') bry -= Math.sin(params.timeSec * 2.5) * (params.walking ? 0.22 : 0.1);
      else if (b.anim === 'spin') {
        const ang = params.timeSec * 1.1;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nx = bx * ca - bz * sa;
        bz = bx * sa + bz * ca;
        bx = nx;
      }

      const op = b.opacity ?? 1;
      pushBox(
        baseAx + bx * tScale,
        baseAy + by * tScale,
        baseAz + bz * tScale,
        b.size[0] * tScale,
        b.size[1] * tScale,
        b.size[2] * tScale,
        brx + trx,
        bry + try_,
        brz + trz,
        isHead ? headPivot : null,
        isHead ? headPitch : 0,
        isHead ? headYaw : 0,
        0,
        colHex,
        op,
        Boolean(b.emissive),
        null,
        null,
        null,
        op < 0.98
      );
    }
  }

  // Pass 1: Opaque & cutout pixels
  for (let i = 0; i < opaqueQuads.length; i++) {
    const q = opaqueQuads[i];
    rasterizeTriangleFast(fb, q.v0, q.v1, q.v2, q, false);
    rasterizeTriangleFast(fb, q.v0, q.v2, q.v3, q, false);
  }

  // Pass 2: Transparent lenses/slime/wings
  if (transparentQuads.length > 0) {
    transparentQuads.sort((a, b) => {
      const da = a.v0.vz + a.v1.vz + a.v2.vz + a.v3.vz;
      const db = b.v0.vz + b.v1.vz + b.v2.vz + b.v3.vz;
      return db - da;
    });
    for (let i = 0; i < transparentQuads.length; i++) {
      const q = transparentQuads[i];
      rasterizeTriangleFast(fb, q.v0, q.v1, q.v2, q, true);
      rasterizeTriangleFast(fb, q.v0, q.v2, q.v3, q, true);
    }
  }

  // Single direct putImageData (zero double-copy blit!)
  if (fb.imageData) {
    ctx.putImageData(fb.imageData, 0, 0);
  }
}
