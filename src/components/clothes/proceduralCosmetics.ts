import * as THREE from 'three';
import type { CosmeticAttachment, CosmeticGeometryKey, CosmeticItem } from '../../types/launcher';

export interface CosmeticColors {
  primary: string;
  secondary: string;
  accent: string;
}

/**
 * Shared 3D box descriptor used by the Canvas2D Software 3D fallback engine
 * so JavaFX WebView renders every cosmetic as real lit, depth-sorted 3D geometry.
 */
export interface SoftwareBoxSpec {
  pos: [number, number, number];
  size: [number, number, number];
  rot?: [number, number, number]; // radians
  color: 'primary' | 'secondary' | 'accent' | string;
  emissive?: boolean;
  opacity?: number;
  anim?: 'bob' | 'spin' | 'wingL' | 'wingR' | 'pulse';
}

export const ATTACHMENT_ANCHORS: Record<CosmeticAttachment, [number, number, number]> = {
  // Coordinates in world space (1 Minecraft pixel = 0.1 unit, feet at Y=0, face at +Z)
  head: [0, 3.2, 0],
  face: [0, 2.82, 0.42],
  body: [0, 1.8, 0],
  back: [0, 2.1, -0.22],
  rightShoulder: [-0.62, 2.58, 0],
  leftShoulder: [0.62, 2.58, 0],
  world: [0, 1.8, 0],
};

function makeStdMat(hex: string, roughness = 0.45, metalness = 0.25, opts?: { emissive?: string; emissiveIntensity?: number; opacity?: number; doubleSide?: boolean }) {
  const transparent = opts?.opacity !== undefined && opts.opacity < 1;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    roughness,
    metalness,
    emissive: opts?.emissive ? new THREE.Color(opts.emissive) : new THREE.Color('#000000'),
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
    transparent,
    opacity: opts?.opacity ?? 1,
    side: opts?.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: !transparent,
  });
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Software 3D box specs matching the Three.js procedural geometry for every built-in cosmetic.
 */
export function getSoftwareCosmeticBoxes(key: CosmeticGeometryKey): SoftwareBoxSpec[] {
  switch (key) {
    case 'glasses_visor':
      return [
        { pos: [0, 0, 0.03], size: [0.92, 0.22, 0.08], color: 'primary' },
        { pos: [0, 0, 0.075], size: [0.84, 0.16, 0.04], color: 'accent', emissive: true, opacity: 0.88 },
        { pos: [-0.45, 0, -0.34], size: [0.06, 0.08, 0.76], color: 'secondary' },
        { pos: [0.45, 0, -0.34], size: [0.06, 0.08, 0.76], color: 'secondary' },
      ];
    case 'glasses_cyber':
      return [
        { pos: [-0.21, 0, 0.05], size: [0.34, 0.18, 0.07], color: 'primary' },
        { pos: [0.21, 0, 0.05], size: [0.34, 0.18, 0.07], color: 'primary' },
        { pos: [-0.21, 0, 0.085], size: [0.28, 0.12, 0.03], color: 'accent', emissive: true, opacity: 0.85 },
        { pos: [0.21, 0, 0.085], size: [0.28, 0.12, 0.03], color: 'accent', emissive: true, opacity: 0.85 },
        { pos: [0, 0.02, 0.05], size: [0.14, 0.05, 0.06], color: 'secondary' },
        { pos: [-0.43, 0.01, -0.3], size: [0.05, 0.06, 0.7], color: 'primary' },
        { pos: [0.43, 0.01, -0.3], size: [0.05, 0.06, 0.7], color: 'primary' },
      ];
    case 'glasses_pixel':
      return [
        { pos: [0, 0.05, 0.05], size: [0.9, 0.06, 0.06], color: 'primary' },
        { pos: [-0.22, -0.02, 0.05], size: [0.3, 0.12, 0.06], color: 'primary' },
        { pos: [0.22, -0.02, 0.05], size: [0.3, 0.12, 0.06], color: 'primary' },
        { pos: [-0.28, 0.02, 0.085], size: [0.06, 0.06, 0.02], color: 'accent' },
        { pos: [0.16, 0.02, 0.085], size: [0.06, 0.06, 0.02], color: 'accent' },
        { pos: [-0.44, 0.04, -0.3], size: [0.05, 0.06, 0.72], color: 'primary' },
        { pos: [0.44, 0.04, -0.3], size: [0.05, 0.06, 0.72], color: 'primary' },
      ];
    case 'glasses_aviator':
      return [
        { pos: [-0.21, -0.01, 0.06], size: [0.3, 0.22, 0.05], color: 'primary' },
        { pos: [0.21, -0.01, 0.06], size: [0.3, 0.22, 0.05], color: 'primary' },
        { pos: [-0.21, -0.01, 0.085], size: [0.24, 0.16, 0.03], color: 'accent', opacity: 0.65 },
        { pos: [0.21, -0.01, 0.085], size: [0.24, 0.16, 0.03], color: 'accent', opacity: 0.65 },
        { pos: [0, 0.07, 0.06], size: [0.16, 0.04, 0.04], color: 'primary' },
      ];
    case 'glasses_round':
      return [
        { pos: [-0.2, 0, 0.05], size: [0.26, 0.26, 0.05], color: 'primary' },
        { pos: [0.2, 0, 0.05], size: [0.26, 0.26, 0.05], color: 'primary' },
        { pos: [-0.2, 0, 0.08], size: [0.19, 0.19, 0.02], color: 'accent', opacity: 0.45 },
        { pos: [0.2, 0, 0.08], size: [0.19, 0.19, 0.02], color: 'accent', opacity: 0.45 },
        { pos: [0, 0.02, 0.05], size: [0.14, 0.04, 0.04], color: 'primary' },
      ];
    case 'glasses_holo':
      return [
        { pos: [-0.43, 0, -0.18], size: [0.08, 0.16, 0.46], color: 'primary' },
        { pos: [-0.23, 0, 0.05], size: [0.36, 0.22, 0.05], color: 'secondary', emissive: true, opacity: 0.72 },
        { pos: [-0.23, 0, 0.085], size: [0.26, 0.06, 0.03], color: 'accent', emissive: true },
        { pos: [-0.4, 0.08, 0.03], size: [0.12, 0.05, 0.12], color: 'primary' },
      ];

    case 'hat_crown':
      return [
        { pos: [0, 0.07, 0], size: [0.88, 0.16, 0.88], color: 'primary' },
        { pos: [-0.36, 0.21, 0.36], size: [0.15, 0.18, 0.15], color: 'primary' },
        { pos: [0, 0.25, 0.38], size: [0.17, 0.24, 0.14], color: 'primary' },
        { pos: [0.36, 0.21, 0.36], size: [0.15, 0.18, 0.15], color: 'primary' },
        { pos: [-0.36, 0.21, -0.36], size: [0.15, 0.18, 0.15], color: 'primary' },
        { pos: [0, 0.23, -0.38], size: [0.17, 0.2, 0.14], color: 'primary' },
        { pos: [0.36, 0.21, -0.36], size: [0.15, 0.18, 0.15], color: 'primary' },
        { pos: [0, 0.11, 0.45], size: [0.14, 0.14, 0.06], color: 'accent', emissive: true },
        { pos: [-0.36, 0.1, 0.44], size: [0.09, 0.09, 0.05], color: 'accent', emissive: true },
        { pos: [0.36, 0.1, 0.44], size: [0.09, 0.09, 0.05], color: 'accent', emissive: true },
      ];
    case 'hat_helmet':
      return [
        { pos: [0, 0.02, 0], size: [0.94, 0.34, 0.94], color: 'primary' },
        { pos: [0, 0.26, -0.02], size: [0.22, 0.2, 0.98], color: 'secondary' },
        { pos: [0, 0.36, -0.08], size: [0.1, 0.12, 0.8], color: 'accent', emissive: true },
        { pos: [-0.5, -0.06, -0.08], size: [0.1, 0.28, 0.28], color: 'secondary' },
        { pos: [0.5, -0.06, -0.08], size: [0.1, 0.28, 0.28], color: 'secondary' },
        { pos: [0, -0.08, 0.46], size: [0.84, 0.12, 0.08], color: 'accent', emissive: true },
      ];
    case 'hat_beanie':
      return [
        { pos: [0, 0.01, 0], size: [0.9, 0.16, 0.9], color: 'secondary' },
        { pos: [0, 0.15, 0], size: [0.86, 0.2, 0.86], color: 'primary' },
        { pos: [0, 0.28, -0.02], size: [0.7, 0.12, 0.7], color: 'primary' },
        { pos: [0, 0.03, 0.46], size: [0.22, 0.08, 0.04], color: 'accent' },
      ];
    case 'hat_cap':
      return [
        { pos: [0, 0.04, 0], size: [0.88, 0.26, 0.88], color: 'primary' },
        { pos: [0, -0.05, 0.56], size: [0.82, 0.06, 0.42], color: 'secondary' },
        { pos: [0, 0.04, 0.45], size: [0.24, 0.12, 0.03], color: 'accent' },
        { pos: [0, 0.18, 0], size: [0.12, 0.05, 0.12], color: 'accent' },
      ];
    case 'hat_halo':
      return [
        { pos: [0, 0.28, 0.3], size: [0.64, 0.09, 0.09], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [0, 0.28, -0.3], size: [0.64, 0.09, 0.09], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [-0.3, 0.28, 0], size: [0.09, 0.09, 0.64], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [0.3, 0.28, 0], size: [0.09, 0.09, 0.64], color: 'primary', emissive: true, anim: 'bob' },
      ];
    case 'hat_wizard':
      return [
        { pos: [0, -0.02, 0], size: [1.34, 0.08, 1.34], color: 'primary' },
        { pos: [0, 0.12, 0], size: [0.78, 0.22, 0.78], color: 'primary' },
        { pos: [0, 0.07, 0], size: [0.82, 0.09, 0.82], color: 'accent', emissive: true },
        { pos: [0, 0.32, -0.04], size: [0.56, 0.24, 0.56], color: 'secondary' },
        { pos: [0, 0.54, -0.12], size: [0.36, 0.24, 0.36], color: 'primary' },
        { pos: [0, 0.72, -0.2], size: [0.18, 0.2, 0.18], color: 'accent' },
      ];

    case 'back_wings_void':
      return [
        { pos: [0, 0.12, -0.02], size: [0.34, 0.28, 0.14], color: 'secondary' },
        { pos: [-0.62, 0.32, -0.14], size: [1.1, 0.16, 0.08], rot: [0, 0.35, 0.28], color: 'primary', anim: 'wingL' },
        { pos: [-0.72, 0.02, -0.18], size: [1.05, 0.38, 0.05], rot: [0, 0.35, 0.16], color: 'secondary', opacity: 0.9, anim: 'wingL' },
        { pos: [-0.95, 0.44, -0.24], size: [0.5, 0.08, 0.06], rot: [0, 0.35, 0.48], color: 'accent', emissive: true, anim: 'wingL' },
        { pos: [0.62, 0.32, -0.14], size: [1.1, 0.16, 0.08], rot: [0, -0.35, -0.28], color: 'primary', anim: 'wingR' },
        { pos: [0.72, 0.02, -0.18], size: [1.05, 0.38, 0.05], rot: [0, -0.35, -0.16], color: 'secondary', opacity: 0.9, anim: 'wingR' },
        { pos: [0.95, 0.44, -0.24], size: [0.5, 0.08, 0.06], rot: [0, -0.35, -0.48], color: 'accent', emissive: true, anim: 'wingR' },
      ];
    case 'back_wings_angel':
      return [
        { pos: [-0.56, 0.28, -0.12], size: [0.98, 0.28, 0.07], rot: [0, 0.28, 0.3], color: 'primary', anim: 'wingL' },
        { pos: [-0.7, -0.02, -0.16], size: [0.92, 0.28, 0.06], rot: [0, 0.28, 0.12], color: 'secondary', anim: 'wingL' },
        { pos: [-0.58, -0.3, -0.16], size: [0.64, 0.24, 0.05], rot: [0, 0.28, -0.05], color: 'primary', anim: 'wingL' },
        { pos: [0.56, 0.28, -0.12], size: [0.98, 0.28, 0.07], rot: [0, -0.28, -0.3], color: 'primary', anim: 'wingR' },
        { pos: [0.7, -0.02, -0.16], size: [0.92, 0.28, 0.06], rot: [0, -0.28, -0.12], color: 'secondary', anim: 'wingR' },
        { pos: [0.58, -0.3, -0.16], size: [0.64, 0.24, 0.05], rot: [0, -0.28, 0.05], color: 'primary', anim: 'wingR' },
      ];
    case 'back_jetpack':
      return [
        { pos: [0, -0.12, -0.14], size: [0.66, 0.62, 0.22], color: 'secondary' },
        { pos: [-0.26, -0.12, -0.2], size: [0.24, 0.72, 0.26], color: 'primary' },
        { pos: [0.26, -0.12, -0.2], size: [0.24, 0.72, 0.26], color: 'primary' },
        { pos: [-0.26, -0.58, -0.2], size: [0.16, 0.26, 0.16], color: 'accent', emissive: true, anim: 'pulse' },
        { pos: [0.26, -0.58, -0.2], size: [0.16, 0.26, 0.16], color: 'accent', emissive: true, anim: 'pulse' },
        { pos: [0, 0.14, -0.26], size: [0.34, 0.12, 0.06], color: 'accent', emissive: true },
      ];
    case 'back_backpack':
      return [
        { pos: [0, -0.22, -0.2], size: [0.72, 0.78, 0.36], color: 'primary' },
        { pos: [0, -0.36, -0.4], size: [0.56, 0.34, 0.12], color: 'secondary' },
        { pos: [0, 0.24, -0.2], size: [0.76, 0.2, 0.22], color: 'secondary' },
        { pos: [0, -0.2, -0.47], size: [0.16, 0.16, 0.06], color: 'accent', emissive: true },
      ];
    case 'back_holo_ring':
      return [
        { pos: [0, 0.56, -0.24], size: [0.72, 0.08, 0.08], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [0, -0.56, -0.24], size: [0.72, 0.08, 0.08], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [-0.56, 0, -0.24], size: [0.08, 0.72, 0.08], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [0.56, 0, -0.24], size: [0.08, 0.72, 0.08], color: 'primary', emissive: true, anim: 'bob' },
      ];
    case 'back_crystal_mantle':
      return [
        { pos: [0, 0.2, -0.26], size: [0.16, 0.78, 0.14], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [-0.36, 0.08, -0.24], size: [0.15, 0.66, 0.13], rot: [0, 0, 0.36], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [0.36, 0.08, -0.24], size: [0.15, 0.66, 0.13], rot: [0, 0, -0.36], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [-0.62, -0.14, -0.22], size: [0.12, 0.48, 0.12], rot: [0, 0, 0.68], color: 'secondary', anim: 'bob' },
        { pos: [0.62, -0.14, -0.22], size: [0.12, 0.48, 0.12], rot: [0, 0, -0.68], color: 'secondary', anim: 'bob' },
      ];

    case 'other_crystal':
      return [
        { pos: [-0.1, 0.32, 0], size: [0.24, 0.42, 0.24], rot: [0.2, 0.6, 0.15], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [-0.1, 0.32, 0], size: [0.34, 0.05, 0.34], color: 'primary', emissive: true, opacity: 0.7, anim: 'bob' },
      ];
    case 'other_robot':
      return [
        { pos: [0.12, 0.32, 0], size: [0.38, 0.32, 0.32], color: 'primary', anim: 'bob' },
        { pos: [0.12, 0.34, 0.17], size: [0.28, 0.14, 0.04], color: 'secondary', anim: 'bob' },
        { pos: [0.05, 0.34, 0.2], size: [0.07, 0.07, 0.03], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [0.19, 0.34, 0.2], size: [0.07, 0.07, 0.03], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [0.12, 0.56, 0], size: [0.04, 0.18, 0.04], color: 'secondary', anim: 'bob' },
        { pos: [0.12, 0.66, 0], size: [0.09, 0.09, 0.09], color: 'accent', emissive: true, anim: 'bob' },
      ];
    case 'other_slime':
      return [
        { pos: [-0.04, 0.1, 0], size: [0.36, 0.34, 0.36], color: 'primary', opacity: 0.72, anim: 'bob' },
        { pos: [-0.04, 0.1, 0], size: [0.2, 0.18, 0.2], color: 'secondary', anim: 'bob' },
        { pos: [-0.12, 0.15, 0.18], size: [0.06, 0.06, 0.02], color: 'accent', anim: 'bob' },
        { pos: [0.04, 0.15, 0.18], size: [0.06, 0.06, 0.02], color: 'accent', anim: 'bob' },
      ];
    case 'other_raven':
      return [
        { pos: [0.04, 0.16, 0], size: [0.22, 0.28, 0.32], color: 'primary' },
        { pos: [0.04, 0.36, 0.08], size: [0.2, 0.2, 0.2], color: 'primary' },
        { pos: [0.04, 0.34, 0.23], size: [0.08, 0.07, 0.14], color: 'secondary' },
        { pos: [-0.05, 0.38, 0.18], size: [0.04, 0.04, 0.03], color: 'accent', emissive: true },
        { pos: [0.13, 0.38, 0.18], size: [0.04, 0.04, 0.03], color: 'accent', emissive: true },
        { pos: [0.04, 0.06, -0.24], size: [0.16, 0.08, 0.22], rot: [-0.35, 0, 0], color: 'secondary' },
      ];
    case 'other_orbs':
      return [
        { pos: [1.15, 0.35, 0], size: [0.18, 0.18, 0.18], color: 'accent', emissive: true, anim: 'spin' },
        { pos: [-0.58, 0.1, 1.0], size: [0.18, 0.18, 0.18], color: 'primary', emissive: true, anim: 'spin' },
        { pos: [-0.58, -0.15, -1.0], size: [0.18, 0.18, 0.18], color: 'secondary', emissive: true, anim: 'spin' },
      ];
    default:
      return [];
  }
}

/**
 * Builds a high-craft multi-part Three.js PBR Group for any built-in procedural cosmetic.
 */
export function buildThreeCosmeticGroup(item: CosmeticItem, colors: CosmeticColors): THREE.Group {
  const group = new THREE.Group();
  group.name = `cosmetic:${item.id}`;
  group.userData.geometryKey = item.geometryKey;

  const primaryMat = makeStdMat(colors.primary, 0.42, 0.28);
  const secondaryMat = makeStdMat(colors.secondary, 0.38, 0.42);
  const accentMat = makeStdMat(colors.accent, 0.22, 0.6, {
    emissive: colors.accent,
    emissiveIntensity: 0.75,
  });
  const glassLensMat = makeStdMat(colors.accent, 0.08, 0.15, {
    emissive: colors.accent,
    emissiveIntensity: 0.5,
    opacity: 0.78,
    doubleSide: true,
  });

  switch (item.geometryKey) {
    // --- GLASSES ---
    case 'glasses_visor': {
      addBox(group, 0.94, 0.22, 0.08, 0, 0, 0.03, primaryMat);
      addBox(group, 0.86, 0.14, 0.04, 0, 0, 0.075, glassLensMat);
      addBox(group, 0.88, 0.025, 0.05, 0, 0.095, 0.065, accentMat);
      addBox(group, 0.06, 0.08, 0.78, -0.45, 0, -0.34, secondaryMat);
      addBox(group, 0.06, 0.08, 0.78, 0.45, 0, -0.34, secondaryMat);
      break;
    }
    case 'glasses_cyber': {
      addBox(group, 0.36, 0.19, 0.07, -0.21, 0, 0.05, primaryMat, 0, 0.08, 0);
      addBox(group, 0.36, 0.19, 0.07, 0.21, 0, 0.05, primaryMat, 0, -0.08, 0);
      addBox(group, 0.3, 0.12, 0.035, -0.21, 0, 0.086, glassLensMat, 0, 0.08, 0);
      addBox(group, 0.3, 0.12, 0.035, 0.21, 0, 0.086, glassLensMat, 0, -0.08, 0);
      addBox(group, 0.15, 0.05, 0.06, 0, 0.03, 0.05, secondaryMat);
      addBox(group, 0.05, 0.06, 0.72, -0.43, 0.01, -0.3, primaryMat);
      addBox(group, 0.05, 0.06, 0.72, 0.43, 0.01, -0.3, primaryMat);
      break;
    }
    case 'glasses_pixel': {
      addBox(group, 0.92, 0.06, 0.06, 0, 0.05, 0.05, primaryMat);
      addBox(group, 0.31, 0.12, 0.06, -0.22, -0.01, 0.05, primaryMat);
      addBox(group, 0.31, 0.12, 0.06, 0.22, -0.01, 0.05, primaryMat);
      addBox(group, 0.22, 0.06, 0.06, -0.22, -0.09, 0.05, primaryMat);
      addBox(group, 0.22, 0.06, 0.06, 0.22, -0.09, 0.05, primaryMat);
      // Crisp white voxel shine
      const shineMat = makeStdMat(colors.accent, 0.2, 0.1, { emissive: colors.accent, emissiveIntensity: 0.3 });
      addBox(group, 0.06, 0.06, 0.02, -0.29, 0.01, 0.085, shineMat);
      addBox(group, 0.06, 0.06, 0.02, -0.23, -0.05, 0.085, shineMat);
      addBox(group, 0.06, 0.06, 0.02, 0.15, 0.01, 0.085, shineMat);
      addBox(group, 0.06, 0.06, 0.02, 0.21, -0.05, 0.085, shineMat);
      addBox(group, 0.05, 0.06, 0.72, -0.44, 0.04, -0.3, primaryMat);
      addBox(group, 0.05, 0.06, 0.72, 0.44, 0.04, -0.3, primaryMat);
      break;
    }
    case 'glasses_aviator': {
      const metalMat = makeStdMat(colors.primary, 0.24, 0.88);
      const lensMat = makeStdMat(colors.accent, 0.06, 0.2, { opacity: 0.52, doubleSide: true });
      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.022, 12, 24), metalMat);
        rim.position.set(side * 0.21, -0.01, 0.06);
        rim.scale.set(1.06, 0.92, 1);
        group.add(rim);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.138, 20), lensMat);
        lens.position.set(side * 0.21, -0.01, 0.06);
        lens.scale.set(1.06, 0.92, 1);
        group.add(lens);
        addBox(group, 0.03, 0.03, 0.68, side * 0.43, 0.03, -0.28, metalMat);
      }
      addBox(group, 0.16, 0.028, 0.028, 0, 0.09, 0.06, metalMat);
      addBox(group, 0.12, 0.022, 0.022, 0, 0.02, 0.06, metalMat);
      break;
    }
    case 'glasses_round': {
      const metalMat = makeStdMat(colors.primary, 0.22, 0.82);
      const lensMat = makeStdMat(colors.accent, 0.05, 0.1, { opacity: 0.36, doubleSide: true });
      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 12, 24), metalMat);
        rim.position.set(side * 0.2, 0, 0.06);
        group.add(rim);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.124, 24), lensMat);
        lens.position.set(side * 0.2, 0, 0.06);
        group.add(lens);
        addBox(group, 0.028, 0.028, 0.68, side * 0.42, 0.01, -0.28, metalMat);
      }
      addBox(group, 0.14, 0.024, 0.024, 0, 0.01, 0.06, metalMat);
      break;
    }
    case 'glasses_holo': {
      addBox(group, 0.08, 0.16, 0.5, -0.44, 0.01, -0.2, primaryMat);
      addBox(group, 0.38, 0.24, 0.04, -0.22, 0, 0.06, glassLensMat);
      addBox(group, 0.38, 0.03, 0.05, -0.22, 0.11, 0.06, accentMat);
      addBox(group, 0.28, 0.045, 0.05, -0.22, -0.02, 0.085, accentMat);
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.055), accentMat);
      beacon.position.set(-0.44, 0.1, 0.03);
      beacon.name = 'anim:pulse';
      group.add(beacon);
      break;
    }

    // --- HATS ---
    case 'hat_crown': {
      const goldMat = makeStdMat(colors.primary, 0.2, 0.9);
      const rimMat = makeStdMat(colors.secondary, 0.28, 0.85);
      addBox(group, 0.9, 0.14, 0.9, 0, 0.07, 0, goldMat);
      addBox(group, 0.93, 0.05, 0.93, 0, 0.01, 0, rimMat);
      // 8 sculpted crown points
      const pointPos: Array<[number, number, number]> = [
        [0, 0.26, 0.39],
        [-0.38, 0.22, 0.38],
        [0.38, 0.22, 0.38],
        [0, 0.24, -0.39],
        [-0.38, 0.22, -0.38],
        [0.38, 0.22, -0.38],
        [-0.39, 0.23, 0],
        [0.39, 0.23, 0],
      ];
      pointPos.forEach(([px, py, pz], idx) => {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(idx === 0 ? 0.11 : 0.085, idx === 0 ? 0.28 : 0.22, 4), goldMat);
        cone.position.set(px, py, pz);
        cone.rotation.y = Math.PI / 4;
        cone.castShadow = true;
        group.add(cone);
      });
      // Embedded amethyst jewels
      for (const [jx, jy, jz, s] of [
        [0, 0.09, 0.46, 0.07],
        [-0.34, 0.09, 0.45, 0.045],
        [0.34, 0.09, 0.45, 0.045],
        [0, 0.09, -0.46, 0.055],
      ]) {
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(s), accentMat);
        gem.position.set(jx, jy, jz);
        gem.name = 'anim:pulse';
        group.add(gem);
      }
      break;
    }
    case 'hat_helmet': {
      addBox(group, 0.96, 0.34, 0.96, 0, -0.02, 0, primaryMat);
      addBox(group, 0.24, 0.2, 1.0, 0, 0.22, -0.02, secondaryMat);
      addBox(group, 0.09, 0.12, 0.84, 0, 0.34, -0.08, accentMat);
      addBox(group, 0.86, 0.11, 0.08, 0, -0.1, 0.46, accentMat);
      for (const side of [-1, 1]) {
        addBox(group, 0.1, 0.32, 0.32, side * 0.52, -0.08, -0.06, secondaryMat);
        addBox(group, 0.06, 0.46, 0.14, side * 0.54, 0.16, -0.22, accentMat, -0.35, 0, 0);
      }
      break;
    }
    case 'hat_beanie': {
      const clothMat = makeStdMat(colors.primary, 0.88, 0.04);
      const cuffMat = makeStdMat(colors.secondary, 0.92, 0.02);
      addBox(group, 0.92, 0.16, 0.92, 0, 0.01, 0, cuffMat);
      addBox(group, 0.88, 0.2, 0.88, 0, 0.17, -0.01, clothMat);
      addBox(group, 0.72, 0.12, 0.72, 0, 0.31, -0.03, clothMat);
      addBox(group, 0.24, 0.08, 0.04, 0, 0.02, 0.465, accentMat);
      break;
    }
    case 'hat_cap': {
      const fabricMat = makeStdMat(colors.primary, 0.82, 0.05);
      const billMat = makeStdMat(colors.secondary, 0.75, 0.08);
      addBox(group, 0.9, 0.28, 0.9, 0, 0.04, 0, fabricMat);
      addBox(group, 0.82, 0.055, 0.46, 0, -0.06, 0.58, billMat, 0.06, 0, 0);
      addBox(group, 0.28, 0.11, 0.03, 0, 0.06, 0.455, accentMat);
      const button = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12), accentMat);
      button.position.set(0, 0.19, 0);
      group.add(button);
      break;
    }
    case 'hat_halo': {
      const haloWrap = new THREE.Group();
      haloWrap.name = 'anim:bob';
      const haloMat = makeStdMat(colors.primary, 0.18, 0.85, {
        emissive: colors.primary,
        emissiveIntensity: 1.0,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.052, 16, 40), haloMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.28;
      haloWrap.add(ring);
      const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.018, 10, 32), accentMat);
      innerRing.rotation.x = Math.PI / 2;
      innerRing.position.y = 0.28;
      haloWrap.add(innerRing);
      group.add(haloWrap);
      break;
    }
    case 'hat_wizard': {
      const brimMat = makeStdMat(colors.primary, 0.84, 0.08);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.78, 0.07, 24), brimMat);
      brim.position.y = -0.02;
      brim.castShadow = true;
      group.add(brim);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.46, 0.11, 20), accentMat);
      band.position.y = 0.06;
      group.add(band);
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.56, 18), brimMat);
      cone1.position.set(0, 0.34, -0.03);
      cone1.rotation.x = -0.14;
      cone1.castShadow = true;
      group.add(cone1);
      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 14), secondaryMat);
      cone2.position.set(0, 0.68, -0.18);
      cone2.rotation.x = -0.58;
      cone2.castShadow = true;
      group.add(cone2);
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.08), accentMat);
      star.position.set(0, 0.78, -0.34);
      star.name = 'anim:pulse';
      group.add(star);
      break;
    }

    // --- BACK ACCESSORIES ---
    case 'back_wings_void': {
      addBox(group, 0.34, 0.32, 0.14, 0, 0.12, -0.02, secondaryMat);
      for (const side of [-1, 1]) {
        const wingPivot = new THREE.Group();
        wingPivot.name = side < 0 ? 'anim:wingL' : 'anim:wingR';
        wingPivot.position.set(side * 0.14, 0.2, -0.06);
        wingPivot.rotation.y = side * -0.34;
        // Main upper bone
        addBox(wingPivot, 1.05, 0.14, 0.09, side * 0.52, 0.18, 0, primaryMat, 0, 0, side * -0.32);
        // Sculpted membrane blades
        addBox(wingPivot, 0.92, 0.46, 0.04, side * 0.56, -0.08, -0.02, secondaryMat, 0, 0, side * -0.2);
        addBox(wingPivot, 0.62, 0.34, 0.035, side * 0.94, 0.22, -0.02, accentMat, 0, 0, side * -0.46);
        addBox(wingPivot, 0.52, 0.28, 0.035, side * 0.72, -0.36, -0.02, makeStdMat(colors.primary, 0.35, 0.4, { opacity: 0.92 }), 0, 0, side * -0.1);
        group.add(wingPivot);
      }
      break;
    }
    case 'back_wings_angel': {
      const featherLight = makeStdMat(colors.primary, 0.55, 0.08);
      const featherMid = makeStdMat(colors.secondary, 0.6, 0.12);
      const goldTrim = makeStdMat(colors.accent, 0.22, 0.75, { emissive: colors.accent, emissiveIntensity: 0.28 });
      for (const side of [-1, 1]) {
        const wingPivot = new THREE.Group();
        wingPivot.name = side < 0 ? 'anim:wingL' : 'anim:wingR';
        wingPivot.position.set(side * 0.12, 0.2, -0.05);
        wingPivot.rotation.y = side * -0.28;
        addBox(wingPivot, 0.94, 0.16, 0.08, side * 0.48, 0.24, 0, goldTrim, 0, 0, side * -0.36);
        addBox(wingPivot, 1.02, 0.24, 0.06, side * 0.54, 0.08, -0.01, featherLight, 0, 0, side * -0.24);
        addBox(wingPivot, 0.88, 0.24, 0.055, side * 0.52, -0.14, -0.015, featherMid, 0, 0, side * -0.12);
        addBox(wingPivot, 0.68, 0.22, 0.05, side * 0.44, -0.36, -0.02, featherLight, 0, 0, side * -0.02);
        addBox(wingPivot, 0.46, 0.18, 0.045, side * 0.36, -0.54, -0.025, featherMid, 0, 0, side * 0.08);
        group.add(wingPivot);
      }
      break;
    }
    case 'back_jetpack': {
      const hullMat = makeStdMat(colors.primary, 0.32, 0.78);
      const darkMat = makeStdMat(colors.secondary, 0.48, 0.55);
      addBox(group, 0.62, 0.6, 0.22, 0, -0.12, -0.12, darkMat);
      for (const side of [-1, 1]) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.72, 16), hullMat);
        tank.position.set(side * 0.26, -0.1, -0.22);
        tank.castShadow = true;
        group.add(tank);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.14, 16), hullMat);
        cap.position.set(side * 0.26, 0.33, -0.22);
        group.add(cap);
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.14, 14), darkMat);
        nozzle.position.set(side * 0.26, -0.5, -0.22);
        group.add(nozzle);
        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.11, 0.36, 12),
          makeStdMat(colors.accent, 0.1, 0, { emissive: colors.accent, emissiveIntensity: 1.5, opacity: 0.85 })
        );
        flame.position.set(side * 0.26, -0.74, -0.22);
        flame.rotation.x = Math.PI;
        flame.name = 'anim:pulse';
        group.add(flame);
      }
      addBox(group, 0.32, 0.12, 0.06, 0, 0.08, -0.26, accentMat);
      break;
    }
    case 'back_backpack': {
      const leatherMat = makeStdMat(colors.primary, 0.82, 0.08);
      const strapMat = makeStdMat(colors.secondary, 0.72, 0.18);
      addBox(group, 0.74, 0.82, 0.36, 0, -0.2, -0.2, leatherMat);
      addBox(group, 0.58, 0.34, 0.14, 0, -0.34, -0.4, strapMat);
      // Bedroll on top
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.8, 16), strapMat);
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, 0.26, -0.2);
      roll.castShadow = true;
      group.add(roll);
      // Glowing flask buckle
      addBox(group, 0.16, 0.16, 0.06, 0, -0.18, -0.47, accentMat);
      // Shoulder strap anchors wrapping toward front
      addBox(group, 0.12, 0.1, 0.52, -0.24, 0.24, 0.04, strapMat);
      addBox(group, 0.12, 0.1, 0.52, 0.24, 0.24, 0.04, strapMat);
      break;
    }
    case 'back_holo_ring': {
      const ringWrap = new THREE.Group();
      ringWrap.name = 'anim:spinZ';
      ringWrap.position.set(0, 0.05, -0.28);
      const outer = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.042, 14, 48), accentMat);
      ringWrap.add(outer);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 10, 6), primaryMat);
      ringWrap.add(inner);
      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2;
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.085), accentMat);
        shard.position.set(Math.cos(angle) * 0.68, Math.sin(angle) * 0.68, 0);
        ringWrap.add(shard);
      }
      group.add(ringWrap);
      break;
    }
    case 'back_crystal_mantle': {
      const wrap = new THREE.Group();
      wrap.name = 'anim:bob';
      const configs = [
        [0, 0.22, -0.26, 0.12, 0.86, 0],
        [-0.36, 0.1, -0.24, 0.11, 0.72, 0.36],
        [0.36, 0.1, -0.24, 0.11, 0.72, -0.36],
        [-0.64, -0.14, -0.22, 0.09, 0.52, 0.68],
        [0.64, -0.14, -0.22, 0.09, 0.52, -0.68],
      ];
      configs.forEach(([x, y, z, r, h, rz], idx) => {
        const crystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(r, 0),
          idx === 0 ? accentMat : idx % 2 === 0 ? primaryMat : makeStdMat(colors.primary, 0.15, 0.35, { emissive: colors.secondary, emissiveIntensity: 0.7, opacity: 0.88 })
        );
        crystal.scale.set(1, h / (r * 2), 1);
        crystal.position.set(x, y, z);
        crystal.rotation.z = rz;
        wrap.add(crystal);
      });
      group.add(wrap);
      break;
    }

    // --- OTHER ACCESSORIES ---
    case 'other_crystal': {
      const wrap = new THREE.Group();
      wrap.name = 'anim:bob';
      wrap.position.set(-0.08, 0.34, 0);
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.18, 0),
        makeStdMat(colors.primary, 0.12, 0.35, { emissive: colors.accent, emissiveIntensity: 0.85, opacity: 0.9 })
      );
      crystal.scale.set(0.85, 1.45, 0.85);
      crystal.name = 'anim:spinY';
      wrap.add(crystal);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.018, 10, 28), accentMat);
      ring.rotation.x = Math.PI / 2.6;
      ring.name = 'anim:spinZ';
      wrap.add(ring);
      group.add(wrap);
      break;
    }
    case 'other_robot': {
      const wrap = new THREE.Group();
      wrap.name = 'anim:bob';
      wrap.position.set(0.14, 0.36, 0);
      addBox(wrap, 0.38, 0.32, 0.32, 0, 0, 0, makeStdMat(colors.primary, 0.3, 0.45));
      addBox(wrap, 0.3, 0.16, 0.05, 0, 0.02, 0.16, secondaryMat);
      addBox(wrap, 0.07, 0.07, 0.03, -0.07, 0.02, 0.19, accentMat);
      addBox(wrap, 0.07, 0.07, 0.03, 0.07, 0.02, 0.19, accentMat);
      addBox(wrap, 0.035, 0.18, 0.035, 0, 0.24, 0, secondaryMat);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), accentMat);
      tip.position.set(0, 0.36, 0);
      wrap.add(tip);
      // Mini hover thrusters
      addBox(wrap, 0.06, 0.12, 0.12, -0.22, -0.04, 0, secondaryMat);
      addBox(wrap, 0.06, 0.12, 0.12, 0.22, -0.04, 0, secondaryMat);
      group.add(wrap);
      break;
    }
    case 'other_slime': {
      const wrap = new THREE.Group();
      wrap.name = 'anim:bob';
      wrap.position.set(-0.04, 0.14, 0);
      addBox(wrap, 0.36, 0.34, 0.36, 0, 0, 0, makeStdMat(colors.primary, 0.12, 0.05, { opacity: 0.72 }));
      addBox(wrap, 0.2, 0.18, 0.2, 0, -0.01, 0, secondaryMat);
      addBox(wrap, 0.06, 0.06, 0.03, -0.08, 0.04, 0.185, accentMat);
      addBox(wrap, 0.06, 0.06, 0.03, 0.08, 0.04, 0.185, accentMat);
      addBox(wrap, 0.04, 0.04, 0.03, 0.03, -0.05, 0.185, accentMat);
      group.add(wrap);
      break;
    }
    case 'other_raven': {
      const birdMat = makeStdMat(colors.primary, 0.72, 0.15);
      addBox(group, 0.24, 0.28, 0.34, 0.02, 0.14, 0, birdMat, 0.18, 0, 0);
      addBox(group, 0.2, 0.2, 0.2, 0.02, 0.34, 0.08, birdMat);
      addBox(group, 0.08, 0.06, 0.15, 0.02, 0.32, 0.24, secondaryMat);
      addBox(group, 0.045, 0.045, 0.03, -0.05, 0.36, 0.185, accentMat);
      addBox(group, 0.045, 0.045, 0.03, 0.09, 0.36, 0.185, accentMat);
      addBox(group, 0.18, 0.07, 0.24, 0.02, 0.06, -0.25, secondaryMat, -0.32, 0, 0);
      break;
    }
    case 'other_orbs': {
      const orbit = new THREE.Group();
      orbit.name = 'anim:spinY';
      const orbMats = [
        accentMat,
        makeStdMat(colors.primary, 0.18, 0.3, { emissive: colors.primary, emissiveIntensity: 0.9 }),
        makeStdMat(colors.secondary, 0.18, 0.3, { emissive: colors.secondary, emissiveIntensity: 0.9 }),
      ];
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 16), orbMats[i]);
        orb.position.set(Math.cos(a) * 1.15, Math.sin(a * 1.5) * 0.28 + 0.1, Math.sin(a) * 1.15);
        orbit.add(orb);
      }
      group.add(orbit);
      break;
    }
    default:
      break;
  }

  return group;
}

/**
 * Updates gentle procedural animations for wings, halos, crystals, drones, thrusters, and orbs.
 */
export function animateCosmeticGroup(group: THREE.Object3D, timeSec: number, walking: boolean): void {
  const speed = walking ? 1.55 : 1.0;
  group.traverse((child) => {
    if (!child.name.startsWith('anim:')) return;
    const mode = child.name.slice(5);
    if (mode === 'bob') {
      child.position.y = child.userData.baseY ?? child.position.y;
      if (child.userData.baseY === undefined) child.userData.baseY = child.position.y;
      child.position.y = child.userData.baseY + Math.sin(timeSec * 2.2) * 0.055;
    } else if (mode === 'wingL') {
      child.rotation.y = 0.34 + Math.sin(timeSec * 2.4 * speed) * (walking ? 0.24 : 0.1);
    } else if (mode === 'wingR') {
      child.rotation.y = -0.34 - Math.sin(timeSec * 2.4 * speed) * (walking ? 0.24 : 0.1);
    } else if (mode === 'spinY') {
      child.rotation.y = timeSec * 1.1;
    } else if (mode === 'spinZ') {
      child.rotation.z = timeSec * 0.7;
    } else if (mode === 'pulse') {
      const s = 0.92 + Math.sin(timeSec * 5.2) * 0.12;
      child.scale.set(s, s, s);
    }
  });
}

/**
 * Disposes all geometries and materials owned by a cosmetic Three.js group.
 */
export function disposeThreeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (!m) return;
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.metalnessMap?.dispose();
        std.emissiveMap?.dispose();
        std.dispose();
      });
    }
  });
}
