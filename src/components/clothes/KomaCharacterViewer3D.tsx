import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Layers,
  Pause,
  Play,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CosmeticItem,
  CosmeticProfile,
  CosmeticTransform,
  EquippedCosmetic,
  SkinEntry,
} from '../../types/launcher';
import { findCosmeticById } from '../../data/cosmeticsCatalog';
import {
  buildProceduralCapeCanvas,
  loadImageAsync,
  resolveSkinAtlas,
  type SkinAtlasResult,
} from './skinTextures';
import {
  animateCosmeticGroup,
  ATTACHMENT_ANCHORS,
  buildThreeCosmeticGroup,
  disposeThreeObject,
  getSoftwareCosmeticBoxes,
} from './proceduralCosmetics';

export type CameraPreset = 'front' | 'back' | 'left' | 'right' | 'reset';

export interface KomaCharacterViewer3DProps {
  skin: SkinEntry | null;
  profile: CosmeticProfile;
  /** Optional temporary item previewed on the character before saving (e.g., uploaded GLB/glTF). */
  previewAsset?: CosmeticItem | null;
  previewTransform?: CosmeticTransform | null;
  /** Optional temporary cape PNG preview before saving. */
  previewCapeDataUrl?: string | null;
  className?: string;
}

const PX = 0.1; // 1 Minecraft pixel = 0.1 world units (character height = 3.2 units)

function detectWebGlSupport(): boolean {
  try {
    const test = document.createElement('canvas');
    const gl =
      test.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      test.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      test.getContext('experimental-webgl', { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    // Release test context immediately so we never hit context limits
    const ext = (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context');
    ext?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/**
 * Sets exact Minecraft UV coordinates onto a Three.js BoxGeometry face.
 * Standard Minecraft atlas coordinates use pixel origin at top-left.
 */
function setFaceUV(
  geom: THREE.BoxGeometry,
  faceIdx: number,
  px: number,
  py: number,
  pw: number,
  ph: number,
  atlasW: number,
  atlasH: number,
  flipX = false,
  flipY = false
) {
  const uv = geom.attributes.uv as THREE.BufferAttribute;
  // Tiny half-texel inset prevents bleeding from adjacent atlas regions
  const insetX = 0.002;
  const insetY = 0.002;
  let u0 = px / atlasW + insetX;
  let u1 = (px + pw) / atlasW - insetX;
  let v1 = 1 - py / atlasH - insetY; // top
  let v0 = 1 - (py + ph) / atlasH + insetY; // bottom

  if (flipX) {
    const t = u0;
    u0 = u1;
    u1 = t;
  }
  if (flipY) {
    const t = v0;
    v0 = v1;
    v1 = t;
  }

  const base = faceIdx * 4;
  uv.setXY(base + 0, u0, v1); // top-left
  uv.setXY(base + 1, u1, v1); // top-right
  uv.setXY(base + 2, u0, v0); // bottom-left
  uv.setXY(base + 3, u1, v0); // bottom-right
  uv.needsUpdate = true;
}

function createMinecraftPartGeometry(
  w: number,
  h: number,
  d: number,
  u: number,
  v: number,
  atlasW: number,
  atlasH: number,
  inflate = 0,
  mirrorX = false
): THREE.BoxGeometry {
  const geom = new THREE.BoxGeometry(w * PX + inflate * 2, h * PX + inflate * 2, d * PX + inflate * 2);
  // BoxGeometry face order: 0:+X(char left), 1:-X(char right), 2:+Y(top), 3:-Y(bottom), 4:+Z(front), 5:-Z(back)
  if (!mirrorX) {
    setFaceUV(geom, 0, u + d + w, v + d, d, h, atlasW, atlasH); // Left (+X)
    setFaceUV(geom, 1, u, v + d, d, h, atlasW, atlasH); // Right (-X)
    setFaceUV(geom, 2, u + d, v, w, d, atlasW, atlasH); // Top (+Y)
    setFaceUV(geom, 3, u + d + w, v, w, d, atlasW, atlasH, false, true); // Bottom (-Y)
    setFaceUV(geom, 4, u + d, v + d, w, h, atlasW, atlasH); // Front (+Z)
    setFaceUV(geom, 5, u + 2 * d + w, v + d, w, h, atlasW, atlasH); // Back (-Z)
  } else {
    // Legacy 64x32 mirroring for left arm/leg
    setFaceUV(geom, 0, u, v + d, d, h, atlasW, atlasH, true, false);
    setFaceUV(geom, 1, u + d + w, v + d, d, h, atlasW, atlasH, true, false);
    setFaceUV(geom, 2, u + d, v, w, d, atlasW, atlasH, true, false);
    setFaceUV(geom, 3, u + d + w, v, w, d, atlasW, atlasH, true, true);
    setFaceUV(geom, 4, u + d, v + d, w, h, atlasW, atlasH, true, false);
    setFaceUV(geom, 5, u + 2 * d + w, v + d, w, h, atlasW, atlasH, true, false);
  }
  return geom;
}

function applyCosmeticTransform(obj: THREE.Object3D, transform: CosmeticTransform) {
  obj.position.set(transform.posX * PX, transform.posY * PX, transform.posZ * PX);
  obj.rotation.set(
    THREE.MathUtils.degToRad(transform.rotX),
    THREE.MathUtils.degToRad(transform.rotY),
    THREE.MathUtils.degToRad(transform.rotZ)
  );
  const s = Math.max(0.2, Math.min(3, transform.scale));
  obj.scale.set(s, s, s);
}

// =========================================================================
// Software 3D Canvas2D Rasterizer (JavaFX WebView WebGL-free fallback)
// =========================================================================

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface ProjectedVertex {
  x: number;
  y: number;
  z: number; // camera space depth (larger = farther)
}

interface SwFace {
  verts: ProjectedVertex[];
  depth: number;
  shade: number;
  color: string;
  opacity: number;
  emissive: boolean;
  texCanvas?: HTMLCanvasElement;
  uvRect?: [number, number, number, number]; // sx, sy, sw, sh in atlas pixels
  flipU?: boolean;
}

function rotatePoint(p: Vec3, rx: number, ry: number, rz: number): Vec3 {
  let { x, y, z } = p;
  if (rx !== 0) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const ny = y * c - z * s;
    const nz = y * s + z * c;
    y = ny;
    z = nz;
  }
  if (ry !== 0) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const nx = x * c + z * s;
    const nz = -x * s + z * c;
    x = nx;
    z = nz;
  }
  if (rz !== 0) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }
  return { x, y, z };
}

function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  img: HTMLCanvasElement,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  u2: number,
  v2: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.closePath();
  ctx.clip();

  const denom = u0 * (v2 - v1) - u1 * v2 + u2 * v1 + (u1 - u2) * v0;
  if (Math.abs(denom) < 1e-6) {
    ctx.restore();
    return;
  }
  const m11 = -(v0 * (x2 - x1) - v1 * x2 + v2 * x1 + (v1 - v2) * x0) / denom;
  const m12 = (v1 * y2 + v0 * (y1 - y2) - v2 * y1 + (v2 - v1) * y0) / denom;
  const m21 = (u0 * (x2 - x1) - u1 * x2 + u2 * x1 + (u1 - u2) * x0) / denom;
  const m22 = -(u1 * y2 + u0 * (y1 - y2) - u2 * y1 + (u2 - u1) * y0) / denom;
  const dx = (u0 * (v2 * x1 - v1 * x2) + v0 * (u1 * x2 - u2 * x1) + (u2 * v1 - u1 * v2) * x0) / denom;
  const dy = (u0 * (v2 * y1 - v1 * y2) + v0 * (u1 * y2 - u2 * y1) + (u2 * v1 - u1 * v2) * y0) / denom;

  ctx.imageSmoothingEnabled = false;
  ctx.transform(m11, m12, m21, m22, dx, dy);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

function renderSoftwareFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  atlas: SkinAtlasResult | null,
  capeCanvas: HTMLCanvasElement | null,
  skinModel: 'Classic' | 'Slim',
  showOverlay: boolean,
  equippedList: Array<{ item: CosmeticItem; eq: EquippedCosmetic }>,
  yaw: number,
  pitch: number,
  distance: number,
  timeSec: number,
  walking: boolean
) {
  ctx.clearRect(0, 0, w, h);

  // Subtle dark radial studio backdrop matching KOMA identity
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 16, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
  bg.addColorStop(0, '#1D1433');
  bg.addColorStop(0.55, '#0F0B1A');
  bg.addColorStop(1, '#09090D');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const fovScale = Math.min(w, h) * 1.15;
  const targetY = 1.65;
  const cyYaw = Math.cos(yaw);
  const syYaw = Math.sin(yaw);
  const cyPitch = Math.cos(pitch);
  const syPitch = Math.sin(pitch);

  const project = (pt: Vec3): ProjectedVertex => {
    const lx = pt.x;
    const ly = pt.y - targetY;
    const lz = pt.z;
    // Rotate world around Y (camera yaw) then X (camera pitch)
    const x1 = lx * cyYaw - lz * syYaw;
    const z1 = lx * syYaw + lz * cyYaw;
    const y2 = ly * cyPitch - z1 * syPitch;
    const z2 = ly * syPitch + z1 * cyPitch;
    const cz = distance - z2;
    const safeZ = Math.max(0.5, cz);
    return {
      x: w * 0.5 + (x1 / safeZ) * fovScale,
      y: h * 0.52 - (y2 / safeZ) * fovScale,
      z: safeZ,
    };
  };

  // Soft ground shadow & pedestal ring at Y=0
  const floorCenter = project({ x: 0, y: 0, z: 0 });
  const floorRight = project({ x: 1.35, y: 0, z: 0 });
  const ringR = Math.max(20, Math.abs(floorRight.x - floorCenter.x));
  const ringRy = Math.max(6, ringR * Math.max(0.18, Math.abs(Math.sin(pitch)) * 0.9 + 0.2));
  ctx.save();
  const shadowGrad = ctx.createRadialGradient(
    floorCenter.x,
    floorCenter.y,
    ringR * 0.1,
    floorCenter.x,
    floorCenter.y,
    ringR
  );
  shadowGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  shadowGrad.addColorStop(0.58, 'rgba(91,33,182,0.22)');
  shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(floorCenter.x, floorCenter.y, ringR, ringRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(168,85,247,0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(floorCenter.x, floorCenter.y, ringR * 0.88, ringRy * 0.88, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const faces: SwFace[] = [];
  const lightDir = { x: 0.45, y: 0.72, z: 0.53 };
  const lLen = Math.hypot(lightDir.x, lightDir.y, lightDir.z);
  lightDir.x /= lLen;
  lightDir.y /= lLen;
  lightDir.z /= lLen;

  const pushBox = (
    cx: number,
    cy: number,
    cz: number,
    bw: number,
    bh: number,
    bd: number,
    rot: [number, number, number],
    pivot: Vec3 | null,
    pivotRot: [number, number, number] | null,
    style: {
      color?: string;
      opacity?: number;
      emissive?: boolean;
      texCanvas?: HTMLCanvasElement;
      uv?: { u: number; v: number; w: number; h: number; d: number; mirror?: boolean };
      doubleSide?: boolean;
    }
  ) => {
    const hw = bw * 0.5;
    const hh = bh * 0.5;
    const hd = bd * 0.5;
    const localCorners: Vec3[] = [
      { x: -hw, y: -hh, z: hd },
      { x: hw, y: -hh, z: hd },
      { x: hw, y: hh, z: hd },
      { x: -hw, y: hh, z: hd },
      { x: -hw, y: -hh, z: -hd },
      { x: hw, y: -hh, z: -hd },
      { x: hw, y: hh, z: -hd },
      { x: -hw, y: hh, z: -hd },
    ];

    const worldCorners = localCorners.map((c) => {
      let p = rotatePoint(c, rot[0], rot[1], rot[2]);
      p = { x: p.x + cx, y: p.y + cy, z: p.z + cz };
      if (pivot && pivotRot) {
        p = rotatePoint(
          { x: p.x - pivot.x, y: p.y - pivot.y, z: p.z - pivot.z },
          pivotRot[0],
          pivotRot[1],
          pivotRot[2]
        );
        p = { x: p.x + pivot.x, y: p.y + pivot.y, z: p.z + pivot.z };
      }
      return p;
    });

    const projected = worldCorners.map(project);
    const uvDef = style.uv;
    // CCW face indices looking from outside
    const quads: Array<{ idx: [number, number, number, number]; uvRect?: [number, number, number, number]; flipU?: boolean }> = [
      {
        idx: [3, 2, 1, 0], // Front +Z (TL, TR, BR, BL)
        uvRect: uvDef ? [uvDef.u + uvDef.d, uvDef.v + uvDef.d, uvDef.w, uvDef.h] : undefined,
        flipU: uvDef?.mirror,
      },
      {
        idx: [6, 7, 4, 5], // Back -Z
        uvRect: uvDef ? [uvDef.u + 2 * uvDef.d + uvDef.w, uvDef.v + uvDef.d, uvDef.w, uvDef.h] : undefined,
        flipU: uvDef?.mirror,
      },
      {
        idx: [7, 3, 0, 4], // Right -X (char right)
        uvRect: uvDef ? [uvDef.u, uvDef.v + uvDef.d, uvDef.d, uvDef.h] : undefined,
        flipU: uvDef?.mirror,
      },
      {
        idx: [2, 6, 5, 1], // Left +X (char left)
        uvRect: uvDef ? [uvDef.u + uvDef.d + uvDef.w, uvDef.v + uvDef.d, uvDef.d, uvDef.h] : undefined,
        flipU: uvDef?.mirror,
      },
      {
        idx: [7, 6, 2, 3], // Top +Y
        uvRect: uvDef ? [uvDef.u + uvDef.d, uvDef.v, uvDef.w, uvDef.d] : undefined,
        flipU: uvDef?.mirror,
      },
      {
        idx: [0, 1, 5, 4], // Bottom -Y
        uvRect: uvDef ? [uvDef.u + uvDef.d + uvDef.w, uvDef.v, uvDef.w, uvDef.d] : undefined,
        flipU: uvDef?.mirror,
      },
    ];

    for (const q of quads) {
      const a = worldCorners[q.idx[0]];
      const b = worldCorners[q.idx[1]];
      const c = worldCorners[q.idx[2]];
      const p0 = projected[q.idx[0]];
      const p1 = projected[q.idx[1]];
      const p2 = projected[q.idx[2]];
      const p3 = projected[q.idx[3]];

      // Screen-space winding check for back-face culling
      const cross2d = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
      if (!style.doubleSide && cross2d < 0) continue;

      // World-space face normal for directional Lambert shading
      const ux = b.x - a.x;
      const uy = b.y - a.y;
      const uz = b.z - a.z;
      const vx = c.x - a.x;
      const vy = c.y - a.y;
      const vz = c.z - a.z;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;
      const diff = Math.max(0, -(nx * lightDir.x + ny * lightDir.y + nz * lightDir.z));
      const shade = style.emissive ? 1.0 : 0.48 + diff * 0.52;

      faces.push({
        verts: [p0, p1, p2, p3],
        depth: (p0.z + p1.z + p2.z + p3.z) * 0.25,
        shade,
        color: style.color || '#A855F7',
        opacity: style.opacity ?? 1,
        emissive: Boolean(style.emissive),
        texCanvas: style.texCanvas,
        uvRect: q.uvRect,
        flipU: q.flipU,
      });
    }
  };

  // Animation angles
  const swing = walking ? Math.sin(timeSec * 4.5) * 0.48 : Math.sin(timeSec * 1.4) * 0.04;
  const headYaw = walking ? Math.sin(timeSec * 2.2) * 0.08 : Math.sin(timeSec * 0.9) * 0.06;
  const headPitch = walking ? Math.cos(timeSec * 2.2) * 0.03 : Math.sin(timeSec * 1.2) * 0.025;
  const armW = skinModel === 'Slim' ? 3 : 4;
  const armCx = skinModel === 'Slim' ? 0.55 : 0.6;
  const skinCanvas = atlas?.canvas;
  const isLegacy = Boolean(atlas?.isLegacy64x32);
  const scaleFactorX = atlas ? atlas.width / 64 : 1;
  const scaleFactorY = atlas ? atlas.height / (isLegacy ? 32 : 64) : 1;

  const uv = (u: number, v: number, bw: number, bh: number, bd: number, mirror = false) => ({
    u: u * scaleFactorX,
    v: v * scaleFactorY,
    w: bw * scaleFactorX,
    h: bh * scaleFactorY,
    d: bd * scaleFactorX,
    mirror,
  });

  // Character parts (base layer)
  // Head
  pushBox(0, 2.8, 0, 8 * PX, 8 * PX, 8 * PX, [0, 0, 0], { x: 0, y: 2.4, z: 0 }, [headPitch, headYaw, 0], {
    texCanvas: skinCanvas,
    uv: uv(0, 0, 8, 8, 8),
  });
  // Torso
  pushBox(0, 1.8, 0, 8 * PX, 12 * PX, 4 * PX, [0, 0, 0], null, null, {
    texCanvas: skinCanvas,
    uv: uv(16, 16, 8, 12, 4),
  });
  // Right arm (-X)
  pushBox(-armCx, 1.8, 0, armW * PX, 12 * PX, 4 * PX, [0, 0, 0], { x: -armCx, y: 2.4, z: 0 }, [swing, 0, -0.04], {
    texCanvas: skinCanvas,
    uv: uv(40, 16, armW, 12, 4),
  });
  // Left arm (+X)
  pushBox(armCx, 1.8, 0, armW * PX, 12 * PX, 4 * PX, [0, 0, 0], { x: armCx, y: 2.4, z: 0 }, [-swing, 0, 0.04], {
    texCanvas: skinCanvas,
    uv: isLegacy ? uv(40, 16, armW, 12, 4, true) : uv(32, 48, armW, 12, 4),
  });
  // Right leg (-X)
  pushBox(-0.2, 0.6, 0, 4 * PX, 12 * PX, 4 * PX, [0, 0, 0], { x: -0.2, y: 1.2, z: 0 }, [-swing, 0, 0], {
    texCanvas: skinCanvas,
    uv: uv(0, 16, 4, 12, 4),
  });
  // Left leg (+X)
  pushBox(0.2, 0.6, 0, 4 * PX, 12 * PX, 4 * PX, [0, 0, 0], { x: 0.2, y: 1.2, z: 0 }, [swing, 0, 0], {
    texCanvas: skinCanvas,
    uv: isLegacy ? uv(0, 16, 4, 12, 4, true) : uv(16, 48, 4, 12, 4),
  });

  // Outer overlay layers (hat always for modern/legacy, body/limbs for 64x64+)
  if (showOverlay && skinCanvas) {
    pushBox(0, 2.8, 0, 8.8 * PX, 8.8 * PX, 8.8 * PX, [0, 0, 0], { x: 0, y: 2.4, z: 0 }, [headPitch, headYaw, 0], {
      texCanvas: skinCanvas,
      uv: uv(32, 0, 8, 8, 8),
      doubleSide: true,
    });
    if (!isLegacy) {
      pushBox(0, 1.8, 0, 8.4 * PX, 12.4 * PX, 4.4 * PX, [0, 0, 0], null, null, {
        texCanvas: skinCanvas,
        uv: uv(16, 32, 8, 12, 4),
        doubleSide: true,
      });
    }
  }

  // Cape
  if (capeCanvas) {
    const capeSway = walking ? 0.24 + Math.sin(timeSec * 4.5) * 0.14 : 0.1 + Math.sin(timeSec * 1.8) * 0.05;
    pushBox(0, 1.62, -0.25, 10 * PX, 16 * PX, 0.6 * PX, [0, 0, 0], { x: 0, y: 2.4, z: -0.22 }, [-capeSway, 0, 0], {
      texCanvas: capeCanvas,
      uv: { u: 0, v: 0, w: capeCanvas.width, h: capeCanvas.height, d: 0 },
      doubleSide: true,
    });
  }

  // Procedural 3D cosmetics
  for (const { item, eq } of equippedList) {
    if (item.category === 'capes' || item.geometryKey === 'custom_glb') continue;
    const boxes = getSoftwareCosmeticBoxes(item.geometryKey);
    const anchor = ATTACHMENT_ANCHORS[eq.attachment || item.attachment];
    const t = eq.transform;
    const isHead = eq.attachment === 'head' || eq.attachment === 'face';
    const colors = {
      primary: eq.primaryColor || item.primaryColor,
      secondary: eq.secondaryColor || item.secondaryColor,
      accent: eq.accentColor || item.accentColor,
    };

    for (const b of boxes) {
      const col =
        b.color === 'primary'
          ? colors.primary
          : b.color === 'secondary'
            ? colors.secondary
            : b.color === 'accent'
              ? colors.accent
              : b.color;
      let bx = b.pos[0];
      let by = b.pos[1];
      let bz = b.pos[2];
      let brx = b.rot?.[0] ?? 0;
      let bry = b.rot?.[1] ?? 0;
      let brz = b.rot?.[2] ?? 0;

      if (b.anim === 'bob') by += Math.sin(timeSec * 2.2) * 0.06;
      if (b.anim === 'wingL') bry += Math.sin(timeSec * 2.5) * (walking ? 0.24 : 0.1);
      if (b.anim === 'wingR') bry -= Math.sin(timeSec * 2.5) * (walking ? 0.24 : 0.1);
      if (b.anim === 'spin') {
        const ang = timeSec * 1.1;
        const rx = bx * Math.cos(ang) - bz * Math.sin(ang);
        const rz = bx * Math.sin(ang) + bz * Math.cos(ang);
        bx = rx;
        bz = rz;
      }

      const sx = bx * t.scale;
      const sy = by * t.scale;
      const sz = bz * t.scale;
      const worldX = anchor[0] + t.posX * PX + sx;
      const worldY = anchor[1] + t.posY * PX + sy;
      const worldZ = anchor[2] + t.posZ * PX + sz;

      pushBox(
        worldX,
        worldY,
        worldZ,
        b.size[0] * t.scale,
        b.size[1] * t.scale,
        b.size[2] * t.scale,
        [
          brx + (t.rotX * Math.PI) / 180,
          bry + (t.rotY * Math.PI) / 180,
          brz + (t.rotZ * Math.PI) / 180,
        ],
        isHead ? { x: 0, y: 2.4, z: 0 } : null,
        isHead ? [headPitch, headYaw, 0] : null,
        {
          color: col,
          opacity: b.opacity ?? 1,
          emissive: Boolean(b.emissive),
          doubleSide: true,
        }
      );
    }
  }

  // Painter's depth sort (farthest first)
  faces.sort((a, b) => b.depth - a.depth);

  for (const f of faces) {
    const [p0, p1, p2, p3] = f.verts;
    ctx.save();
    ctx.globalAlpha = f.opacity;

    if (f.texCanvas && f.uvRect) {
      const [sx, sy, sw, sh] = f.uvRect;
      if (sw > 0 && sh > 0) {
        const uL = f.flipU ? sx + sw : sx;
        const uR = f.flipU ? sx : sx + sw;
        drawTexturedTriangle(ctx, f.texCanvas, p0.x, p0.y, p1.x, p1.y, p2.x, p2.y, uL, sy, uR, sy, uR, sy + sh);
        drawTexturedTriangle(ctx, f.texCanvas, p0.x, p0.y, p2.x, p2.y, p3.x, p3.y, uL, sy, uR, sy + sh, uL, sy + sh);
        if (!f.emissive && f.shade < 0.99) {
          ctx.fillStyle = `rgba(0,0,0,${Math.min(0.55, (1 - f.shade) * 0.9).toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.lineTo(p3.x, p3.y);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        continue;
      }
    }

    // Solid shaded 3D accessory polygon
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    ctx.fill();

    if (!f.emissive && f.shade < 0.99) {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(0.55, (1 - f.shade) * 0.85).toFixed(2)})`;
      ctx.fill();
    } else if (f.emissive) {
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.restore();
  }
}

export const KomaCharacterViewer3D = React.memo(function KomaCharacterViewer3D({
  skin,
  profile,
  previewAsset = null,
  previewTransform = null,
  previewCapeDataUrl = null,
  className = '',
}: KomaCharacterViewer3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [engineMode, setEngineMode] = useState<'webgl' | 'software'>(() =>
    typeof window !== 'undefined' && detectWebGlSupport() ? 'webgl' : 'software'
  );
  const [walking, setWalking] = useState(true);
  const [showOverlay, setShowOverlay] = useState(true);
  const [skinAtlas, setSkinAtlas] = useState<SkinAtlasResult | null>(null);
  const [skinError, setSkinError] = useState<string | null>(null);
  const [modelWarning, setModelWarning] = useState<string | null>(null);

  const walkingRef = useRef(walking);
  const showOverlayRef = useRef(showOverlay);
  useEffect(() => {
    walkingRef.current = walking;
  }, [walking]);
  useEffect(() => {
    showOverlayRef.current = showOverlay;
  }, [showOverlay]);

  const cameraActionRef = useRef<((preset: CameraPreset) => void) | null>(null);
  const zoomActionRef = useRef<((delta: number) => void) | null>(null);

  const activeCapeItem = useMemo(
    () => findCosmeticById(profile.capeId, profile.customAssets),
    [profile.capeId, profile.customAssets]
  );

  const equippedList = useMemo(() => {
    const out: Array<{ item: CosmeticItem; eq: EquippedCosmetic }> = [];
    for (const [cat, eq] of Object.entries(profile.equipped || {})) {
      if (!eq || cat === 'capes') continue;
      const item = findCosmeticById(eq.itemId, profile.customAssets);
      if (item) out.push({ item, eq });
    }
    if (previewAsset && previewAsset.category !== 'capes') {
      const already = out.findIndex((o) => o.item.id === previewAsset.id);
      const previewEq: EquippedCosmetic = {
        itemId: previewAsset.id,
        category: previewAsset.category,
        attachment: previewAsset.attachment,
        primaryColor: previewAsset.primaryColor,
        secondaryColor: previewAsset.secondaryColor,
        accentColor: previewAsset.accentColor,
        transform: previewTransform || previewAsset.defaultTransform,
      };
      if (already >= 0) out[already] = { item: previewAsset, eq: previewEq };
      else out.push({ item: previewAsset, eq: previewEq });
    }
    return out;
  }, [profile.equipped, profile.customAssets, previewAsset, previewTransform]);

  // Decode skin texture asynchronously whenever skin changes
  useEffect(() => {
    let alive = true;
    setSkinError(null);
    resolveSkinAtlas(skin)
      .then((res) => {
        if (alive) setSkinAtlas(res);
      })
      .catch((err) => {
        if (alive) setSkinError(err instanceof Error ? err.message : 'Unable to read skin texture.');
      });
    return () => {
      alive = false;
    };
  }, [skin]);

  // Resolve cape canvas (custom PNG or procedural)
  const [capeCanvas, setCapeCanvas] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let alive = true;
    const customUrl = previewCapeDataUrl || profile.capeTextureDataUrl;
    if (customUrl) {
      loadImageAsync(customUrl)
        .then((img) => {
          if (!alive) return;
          const c = document.createElement('canvas');
          c.width = img.naturalWidth || 64;
          c.height = img.naturalHeight || 32;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, 0, 0);
          }
          setCapeCanvas(c);
        })
        .catch(() => {
          if (alive) setCapeCanvas(null);
        });
      return () => {
        alive = false;
      };
    }
    if (activeCapeItem) {
      const c = buildProceduralCapeCanvas(
        profile.capeColor || activeCapeItem.primaryColor,
        activeCapeItem.secondaryColor,
        activeCapeItem.accentColor,
        activeCapeItem.animated,
        0
      );
      setCapeCanvas(c);
    } else {
      setCapeCanvas(null);
    }
    return () => {
      alive = false;
    };
  }, [activeCapeItem, profile.capeColor, profile.capeTextureDataUrl, previewCapeDataUrl]);

  // =========================================================================
  // THREE.JS WEBGL ENGINE
  // =========================================================================
  const sceneRigRef = useRef<{
    scene: THREE.Scene;
    characterRoot: THREE.Group;
    headPivot: THREE.Group;
    bodyPivot: THREE.Group;
    rightArmPivot: THREE.Group;
    leftArmPivot: THREE.Group;
    rightLegPivot: THREE.Group;
    leftLegPivot: THREE.Group;
    capePivot: THREE.Group;
    cosmeticGroups: Map<string, THREE.Group>;
    mixers: THREE.AnimationMixer[];
    overlayMeshes: THREE.Mesh[];
    skinTexture: THREE.CanvasTexture | null;
    capeTexture: THREE.CanvasTexture | null;
  } | null>(null);

  useEffect(() => {
    if (engineMode !== 'webgl') return;
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'default',
      });
    } catch {
      setEngineMode('software');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 480);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.outline = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setEngineMode('software');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0B0914');

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.55;

    const camera = new THREE.PerspectiveCamera(
      34,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 480),
      0.1,
      60
    );
    camera.position.set(2.8, 2.55, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI * 0.54;
    controls.minPolarAngle = 0.25;
    controls.target.set(0, 1.65, 0);
    controls.update();

    // Studio 3-point lighting with subtle KOMA violet rim
    scene.add(new THREE.HemisphereLight('#E9D5FF', '#181129', 0.9));

    const keyLight = new THREE.DirectionalLight('#FFF7ED', 2.0);
    keyLight.position.set(4.5, 6.5, 5.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    const d = 3.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#C4B5FD', 0.75);
    fillLight.position.set(-5, 3, 2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#A855F7', 1.45);
    rimLight.position.set(-2.5, 4.5, -5.5);
    scene.add(rimLight);

    // Subtle grounded pedestal disc + shadow catcher + crisp KOMA ring
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#130E22',
      roughness: 0.78,
      metalness: 0.25,
    });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.68, 0.14, 48), floorMat);
    pedestal.position.y = -0.07;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    const ringGlow = new THREE.Mesh(
      new THREE.TorusGeometry(1.56, 0.018, 12, 64),
      new THREE.MeshBasicMaterial({ color: '#A855F7', transparent: true, opacity: 0.55 })
    );
    ringGlow.rotation.x = Math.PI / 2;
    ringGlow.position.y = 0.005;
    scene.add(ringGlow);

    const gridRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 0.97, 48),
      new THREE.MeshBasicMaterial({ color: '#7C3AED', transparent: true, opacity: 0.24, side: THREE.DoubleSide })
    );
    gridRing.rotation.x = -Math.PI / 2;
    gridRing.position.y = 0.004;
    scene.add(gridRing);

    const characterRoot = new THREE.Group();
    scene.add(characterRoot);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 2.4, 0);
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 1.8, 0);
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(-0.6, 2.4, 0);
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(0.6, 2.4, 0);
    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(-0.2, 1.2, 0);
    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(0.2, 1.2, 0);
    const capePivot = new THREE.Group();
    capePivot.position.set(0, 2.38, -0.21);

    characterRoot.add(bodyPivot, headPivot, rightArmPivot, leftArmPivot, rightLegPivot, leftLegPivot, capePivot);

    sceneRigRef.current = {
      scene,
      characterRoot,
      headPivot,
      bodyPivot,
      rightArmPivot,
      leftArmPivot,
      rightLegPivot,
      leftLegPivot,
      capePivot,
      cosmeticGroups: new Map(),
      mixers: [],
      overlayMeshes: [],
      skinTexture: null,
      capeTexture: null,
    };

    // Camera preset lerping
    let camGoal: THREE.Vector3 | null = null;
    cameraActionRef.current = (preset: CameraPreset) => {
      const dist = 6.2;
      if (preset === 'front') camGoal = new THREE.Vector3(0, 1.9, dist);
      else if (preset === 'back') camGoal = new THREE.Vector3(0, 1.9, -dist);
      else if (preset === 'left') camGoal = new THREE.Vector3(-dist, 1.9, 0);
      else if (preset === 'right') camGoal = new THREE.Vector3(dist, 1.9, 0);
      else camGoal = new THREE.Vector3(2.8, 2.55, dist);
    };
    zoomActionRef.current = (delta: number) => {
      const dir = camera.position.clone().sub(controls.target);
      const nextLen = THREE.MathUtils.clamp(dir.length() + delta, controls.minDistance, controls.maxDistance);
      dir.setLength(nextLen);
      camera.position.copy(controls.target).add(dir);
      camGoal = null;
    };

    const onControlStart = () => {
      camGoal = null;
    };
    controls.addEventListener('start', onControlStart);

    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (!cr || cr.width < 10 || cr.height < 10) return;
      camera.aspect = cr.width / cr.height;
      camera.updateProjectionMatrix();
      renderer.setSize(cr.width, cr.height);
    });
    ro.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const isWalk = walkingRef.current;

      const rig = sceneRigRef.current;
      if (rig) {
        const swing = isWalk ? Math.sin(t * 4.5) * 0.46 : Math.sin(t * 1.4) * 0.03;
        rig.rightArmPivot.rotation.x = swing;
        rig.leftArmPivot.rotation.x = -swing;
        rig.rightArmPivot.rotation.z = -0.04 - Math.sin(t * 1.8) * 0.025;
        rig.leftArmPivot.rotation.z = 0.04 + Math.sin(t * 1.8) * 0.025;
        rig.rightLegPivot.rotation.x = -swing;
        rig.leftLegPivot.rotation.x = swing;
        rig.headPivot.rotation.y = Math.sin(t * (isWalk ? 1.7 : 0.8)) * 0.08;
        rig.headPivot.rotation.x = Math.sin(t * (isWalk ? 2.8 : 1.1)) * 0.03;
        rig.capePivot.rotation.x = isWalk ? 0.28 + Math.sin(t * 4.5) * 0.14 : 0.11 + Math.sin(t * 1.8) * 0.045;
        rig.characterRoot.position.y = isWalk ? Math.abs(Math.sin(t * 4.5)) * 0.04 : 0;

        for (const m of rig.overlayMeshes) {
          m.visible = showOverlayRef.current;
        }
        rig.cosmeticGroups.forEach((grp) => animateCosmeticGroup(grp, t, isWalk));
        rig.mixers.forEach((mixer) => mixer.update(dt));
      }

      if (camGoal) {
        camera.position.lerp(camGoal, 0.14);
        if (camera.position.distanceTo(camGoal) < 0.03) camGoal = null;
      }

      controls.update();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeThreeObject(scene);
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      sceneRigRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [engineMode]);

  // Rebuild Minecraft character geometry when skin atlas or Steve/Alex model changes
  useEffect(() => {
    if (engineMode !== 'webgl' || !sceneRigRef.current || !skinAtlas) return;
    const rig = sceneRigRef.current;

    const clearKeepCosmetics = (pivot: THREE.Group) => {
      const toRemove = pivot.children.filter((c) => !c.name.startsWith('cosmetic:') && !c.userData.isCosmeticMount);
      toRemove.forEach((c) => {
        pivot.remove(c);
        disposeThreeObject(c);
      });
    };

    clearKeepCosmetics(rig.headPivot);
    clearKeepCosmetics(rig.bodyPivot);
    clearKeepCosmetics(rig.rightArmPivot);
    clearKeepCosmetics(rig.leftArmPivot);
    clearKeepCosmetics(rig.rightLegPivot);
    clearKeepCosmetics(rig.leftLegPivot);
    rig.overlayMeshes = [];
    rig.skinTexture?.dispose();

    const tex = new THREE.CanvasTexture(skinAtlas.canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    rig.skinTexture = tex;

    const baseMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.78,
      metalness: 0.04,
      alphaTest: 0.1,
    });
    const overlayMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.78,
      metalness: 0.04,
      transparent: true,
      alphaTest: 0.1,
      side: THREE.DoubleSide,
    });

    const W = skinAtlas.width;
    const H = skinAtlas.height;
    const isLegacy = skinAtlas.isLegacy64x32;
    const sx = W / 64;
    const sy = H / (isLegacy ? 32 : 64);
    const model = profile.skinModel || skin?.model || 'Classic';
    const armW = model === 'Slim' ? 3 : 4;
    const armX = model === 'Slim' ? 0.55 : 0.6;

    rig.rightArmPivot.position.set(-armX, 2.4, 0);
    rig.leftArmPivot.position.set(armX, 2.4, 0);

    const addPart = (pivot: THREE.Group, geom: THREE.BoxGeometry, y: number, mat: THREE.Material, isOverlay = false) => {
      const m = new THREE.Mesh(geom, mat);
      m.position.y = y;
      m.castShadow = !isOverlay;
      m.receiveShadow = true;
      pivot.add(m);
      if (isOverlay) {
        m.visible = showOverlayRef.current;
        rig.overlayMeshes.push(m);
      }
    };

    // Head + Hat overlay
    addPart(rig.headPivot, createMinecraftPartGeometry(8, 8, 8, 0, 0, W, H), 0.4, baseMat);
    addPart(rig.headPivot, createMinecraftPartGeometry(8, 8, 8, 32 * sx, 0, W, H, 0.042), 0.4, overlayMat, true);

    // Body + Jacket
    addPart(rig.bodyPivot, createMinecraftPartGeometry(8, 12, 4, 16 * sx, 16 * sy, W, H), 0, baseMat);
    if (!isLegacy) {
      addPart(rig.bodyPivot, createMinecraftPartGeometry(8, 12, 4, 16 * sx, 32 * sy, W, H, 0.025), 0, overlayMat, true);
    }

    // Right arm + sleeve
    addPart(rig.rightArmPivot, createMinecraftPartGeometry(armW, 12, 4, 40 * sx, 16 * sy, W, H), -0.6, baseMat);
    if (!isLegacy) {
      addPart(rig.rightArmPivot, createMinecraftPartGeometry(armW, 12, 4, 40 * sx, 32 * sy, W, H, 0.024), -0.6, overlayMat, true);
    }

    // Left arm + sleeve
    addPart(
      rig.leftArmPivot,
      createMinecraftPartGeometry(armW, 12, 4, (isLegacy ? 40 : 32) * sx, (isLegacy ? 16 : 48) * sy, W, H, 0, isLegacy),
      -0.6,
      baseMat
    );
    if (!isLegacy) {
      addPart(rig.leftArmPivot, createMinecraftPartGeometry(armW, 12, 4, 48 * sx, 48 * sy, W, H, 0.024), -0.6, overlayMat, true);
    }

    // Right leg + pant
    addPart(rig.rightLegPivot, createMinecraftPartGeometry(4, 12, 4, 0, 16 * sy, W, H), -0.6, baseMat);
    if (!isLegacy) {
      addPart(rig.rightLegPivot, createMinecraftPartGeometry(4, 12, 4, 0, 32 * sy, W, H, 0.024), -0.6, overlayMat, true);
    }

    // Left leg + pant
    addPart(
      rig.leftLegPivot,
      createMinecraftPartGeometry(4, 12, 4, (isLegacy ? 0 : 16) * sx, (isLegacy ? 16 : 48) * sy, W, H, 0, isLegacy),
      -0.6,
      baseMat
    );
    if (!isLegacy) {
      addPart(rig.leftLegPivot, createMinecraftPartGeometry(4, 12, 4, 0, 48 * sy, W, H, 0.024), -0.6, overlayMat, true);
    }
  }, [engineMode, skinAtlas, profile.skinModel, skin?.model]);

  // Update Cape mesh on WebGL rig
  useEffect(() => {
    if (engineMode !== 'webgl' || !sceneRigRef.current) return;
    const rig = sceneRigRef.current;
    while (rig.capePivot.children.length > 0) {
      const c = rig.capePivot.children[0];
      rig.capePivot.remove(c);
      disposeThreeObject(c);
    }
    rig.capeTexture?.dispose();
    rig.capeTexture = null;

    if (!capeCanvas) return;

    const capeTex = new THREE.CanvasTexture(capeCanvas);
    capeTex.magFilter = THREE.NearestFilter;
    capeTex.minFilter = THREE.LinearFilter;
    capeTex.colorSpace = THREE.SRGBColorSpace;
    rig.capeTexture = capeTex;

    const sideMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(activeCapeItem?.primaryColor || '#1E1033'),
      roughness: 0.72,
      metalness: 0.08,
    });
    const faceMat = new THREE.MeshStandardMaterial({
      map: capeTex,
      roughness: 0.65,
      metalness: 0.08,
      emissive: activeCapeItem?.animated ? new THREE.Color(activeCapeItem.secondaryColor) : new THREE.Color('#000000'),
      emissiveIntensity: activeCapeItem?.animated ? 0.16 : 0,
    });

    const capeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(10 * PX, 16 * PX, 0.75 * PX),
      [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat]
    );
    capeMesh.position.set(0, -0.8, -0.04);
    capeMesh.castShadow = true;
    capeMesh.receiveShadow = true;
    rig.capePivot.add(capeMesh);
  }, [engineMode, capeCanvas, activeCapeItem]);

  // Mount / update procedural AND custom GLB/glTF 3D cosmetics on WebGL rig
  useEffect(() => {
    if (engineMode !== 'webgl' || !sceneRigRef.current) return;
    const rig = sceneRigRef.current;
    let cancelled = false;
    setModelWarning(null);

    // Dispose previous cosmetic mounts
    rig.cosmeticGroups.forEach((grp) => {
      grp.parent?.remove(grp);
      disposeThreeObject(grp);
    });
    rig.cosmeticGroups.clear();
    rig.mixers.forEach((m) => m.stopAllAction());
    rig.mixers = [];

    const getParentPivot = (att: CosmeticItem['attachment']): { parent: THREE.Group; offset: [number, number, number] } => {
      switch (att) {
        case 'head':
          return { parent: rig.headPivot, offset: [0, 0.8, 0] };
        case 'face':
          return { parent: rig.headPivot, offset: [0, 0.42, 0.42] };
        case 'back':
          return { parent: rig.bodyPivot, offset: [0, 0.3, -0.22] };
        case 'rightShoulder':
          return { parent: rig.bodyPivot, offset: [-0.62, 0.78, 0] };
        case 'leftShoulder':
          return { parent: rig.bodyPivot, offset: [0.62, 0.78, 0] };
        case 'body':
          return { parent: rig.bodyPivot, offset: [0, 0, 0] };
        case 'world':
        default:
          return { parent: rig.characterRoot, offset: [0, 1.8, 0] };
      }
    };

    const gltfLoader = new GLTFLoader();

    for (const { item, eq } of equippedList) {
      const mount = new THREE.Group();
      mount.name = `cosmetic:${item.id}`;
      mount.userData.isCosmeticMount = true;

      const { parent, offset } = getParentPivot(eq.attachment || item.attachment);
      mount.position.set(offset[0], offset[1], offset[2]);
      const inner = new THREE.Group();
      applyCosmeticTransform(inner, eq.transform);
      mount.add(inner);
      parent.add(mount);
      rig.cosmeticGroups.set(item.id, mount);

      if (item.geometryKey === 'custom_glb' && item.modelDataUrl) {
        gltfLoader.load(
          item.modelDataUrl,
          (gltf) => {
            if (cancelled || !rig.cosmeticGroups.has(item.id)) {
              disposeThreeObject(gltf.scene);
              return;
            }
            const modelRoot = gltf.scene;
            const box = new THREE.Box3().setFromObject(modelRoot);
            const size = new THREE.Vector3();
            box.getSize(size);
            const center = new THREE.Vector3();
            box.getCenter(center);
            const maxDim = Math.max(size.x, size.y, size.z, 0.001);
            const normScale = 0.9 / maxDim;
            modelRoot.scale.setScalar(normScale);
            modelRoot.position.sub(center.multiplyScalar(normScale));
            modelRoot.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
              }
            });
            inner.add(modelRoot);

            if (gltf.animations && gltf.animations.length > 0) {
              const mixer = new THREE.AnimationMixer(modelRoot);
              gltf.animations.forEach((clip) => mixer.clipAction(clip).play());
              rig.mixers.push(mixer);
            }
          },
          undefined,
          () => {
            if (!cancelled) {
              setModelWarning(`Could not parse 3D model "${item.name}". Use a valid self-contained .glb or embedded .gltf file.`);
            }
          }
        );
      } else {
        const group = buildThreeCosmeticGroup(item, {
          primary: eq.primaryColor || item.primaryColor,
          secondary: eq.secondaryColor || item.secondaryColor,
          accent: eq.accentColor || item.accentColor,
        });
        inner.add(group);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [engineMode, equippedList]);

  // =========================================================================
  // SOFTWARE 3D CANVAS2D FALLBACK ENGINE (JavaFX WebView guaranteed 3D!)
  // =========================================================================
  const swCanvasRef = useRef<HTMLCanvasElement>(null);
  const swStateRef = useRef({
    yaw: 0.45,
    pitch: 0.16,
    distance: 6.0,
    targetYaw: 0.45,
    targetPitch: 0.16,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    if (engineMode !== 'software') return;
    const canvas = swCanvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    cameraActionRef.current = (preset: CameraPreset) => {
      const s = swStateRef.current;
      if (preset === 'front') {
        s.targetYaw = 0;
        s.targetPitch = 0.08;
      } else if (preset === 'back') {
        s.targetYaw = Math.PI;
        s.targetPitch = 0.08;
      } else if (preset === 'left') {
        s.targetYaw = Math.PI / 2;
        s.targetPitch = 0.08;
      } else if (preset === 'right') {
        s.targetYaw = -Math.PI / 2;
        s.targetPitch = 0.08;
      } else {
        s.targetYaw = 0.45;
        s.targetPitch = 0.16;
        s.distance = 6.0;
      }
    };
    zoomActionRef.current = (delta: number) => {
      const s = swStateRef.current;
      s.distance = Math.max(2.8, Math.min(11, s.distance + delta));
    };

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(240, container.clientWidth || 640);
      const ch = Math.max(260, container.clientHeight || 480);
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);

    let rafId = 0;
    const start = performance.now();
    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const s = swStateRef.current;
      s.yaw += (s.targetYaw - s.yaw) * 0.18;
      s.pitch += (s.targetPitch - s.pitch) * 0.18;
      const cw = container.clientWidth || 640;
      const ch = container.clientHeight || 480;
      renderSoftwareFrame(
        ctx,
        cw,
        ch,
        skinAtlas,
        capeCanvas,
        profile.skinModel || skin?.model || 'Classic',
        showOverlayRef.current,
        equippedList,
        s.yaw,
        s.pitch,
        s.distance,
        (now - start) / 1000,
        walkingRef.current
      );
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [engineMode, skinAtlas, capeCanvas, profile.skinModel, skin?.model, equippedList]);

  const handleSwPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = swStateRef.current;
    s.dragging = true;
    s.lastX = e.clientX;
    s.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handleSwPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = swStateRef.current;
    if (!s.dragging) return;
    const dx = e.clientX - s.lastX;
    const dy = e.clientY - s.lastY;
    s.lastX = e.clientX;
    s.lastY = e.clientY;
    s.targetYaw += dx * 0.011;
    s.targetPitch = Math.max(-0.85, Math.min(0.85, s.targetPitch + dy * 0.009));
  };
  const handleSwPointerUp = () => {
    swStateRef.current.dragging = false;
  };
  const handleSwWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    zoomActionRef.current?.(e.deltaY > 0 ? 0.5 : -0.5);
  };

  const hasCustomGlbEquipped = equippedList.some(({ item }) => item.geometryKey === 'custom_glb');

  return (
    <div
      className={`relative w-full h-full min-h-[420px] rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0B0914] select-none ${className}`}
    >
      {/* Interactive 3D Viewport Container */}
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing">
        {engineMode === 'software' && (
          <canvas
            ref={swCanvasRef}
            onPointerDown={handleSwPointerDown}
            onPointerMove={handleSwPointerMove}
            onPointerUp={handleSwPointerUp}
            onPointerCancel={handleSwPointerUp}
            onWheel={handleSwWheel}
            className="w-full h-full block"
          />
        )}
      </div>

      {/* Top-left subtle info badge (no backdrop-filter over WebGL!) */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2">
        <span className="px-2.5 py-1 rounded-md bg-[#0C0A16]/90 border border-white/[0.1] text-[11px] font-medium text-purple-300">
          {engineMode === 'webgl' ? 'WebGL 3D' : 'Software 3D'}
        </span>
        <span className="px-2.5 py-1 rounded-md bg-[#0C0A16]/90 border border-white/[0.1] text-[11px] font-mono text-slate-300">
          {profile.skinModel || skin?.model || 'Classic'} · {skinAtlas?.detectedResolution || '64×64'}
        </span>
      </div>

      {/* Top-right error / compatibility notices */}
      {(skinError || modelWarning || (engineMode === 'software' && hasCustomGlbEquipped)) && (
        <div className="absolute top-3 right-3 max-w-[260px] px-3 py-2 rounded-lg bg-amber-950/90 border border-amber-500/40 text-[11px] text-amber-200 leading-relaxed">
          {skinError ||
            modelWarning ||
            'Custom GLB/glTF preview requires WebGL; procedural 3D cosmetics remain visible in Software 3D mode.'}
        </div>
      )}

      {/* Bottom Camera & Preview Bar (solid translucent bg, zero backdrop-blur over WebGL) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#0C0A16]/92 border border-white/[0.12] shadow-lg max-w-[96%] overflow-x-auto">
        {(['front', 'back', 'left', 'right'] as const).map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => cameraActionRef.current?.(preset)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors capitalize cursor-pointer whitespace-nowrap"
          >
            {preset}
          </button>
        ))}
        <div className="w-px h-4 bg-white/[0.12] mx-0.5 shrink-0" />
        <button
          type="button"
          onClick={() => setWalking((v) => !v)}
          title={walking ? 'Pause Animation' : 'Play Walk Animation'}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            walking ? 'text-purple-300 bg-purple-600/20' : 'text-slate-400 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          {walking ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => setShowOverlay((v) => !v)}
          title="Toggle Outer Skin Layers"
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            showOverlay ? 'text-purple-300 bg-purple-600/20' : 'text-slate-400 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomActionRef.current?.(-0.7)}
          title="Zoom In"
          className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomActionRef.current?.(0.7)}
          title="Zoom Out"
          className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => cameraActionRef.current?.('reset')}
          title="Reset Camera"
          className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
});
