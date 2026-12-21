import * as THREE from 'three';
import type { CosmeticAttachment, CosmeticGeometryKey, CosmeticItem } from '../../types/launcher';
import { shadeHex } from './skinTextures';

export interface CosmeticColors {
  primary: string;
  secondary: string;
  accent: string;
}

/**
 * Shared high-detail 3D voxel descriptor used by the Canvas2D Software 3D engine
 * so JavaFX WebView renders crisp, multi-layer, richly shaded 3D cosmetics matching WebGL.
 */
export interface SoftwareBoxSpec {
  pos: [number, number, number];
  size: [number, number, number];
  rot?: [number, number, number]; // radians
  color: 'primary' | 'primaryLight' | 'primaryDark' | 'secondary' | 'secondaryLight' | 'accent' | 'accentLight' | string;
  emissive?: boolean;
  opacity?: number;
  anim?: 'bob' | 'spin' | 'wingL' | 'wingR' | 'pulse';
}

export const ATTACHMENT_ANCHORS: Record<CosmeticAttachment, [number, number, number]> = {
  // World space (1 Minecraft pixel = 0.1 unit, feet at Y=0, face at +Z)
  head: [0, 3.22, 0],
  face: [0, 2.81, 0.455],
  body: [0, 1.8, 0],
  back: [0, 2.08, -0.24],
  rightShoulder: [-0.64, 2.58, 0],
  leftShoulder: [0.64, 2.58, 0],
  world: [0, 1.8, 0],
};

function makeStdMat(
  hex: string,
  roughness = 0.45,
  metalness = 0.25,
  opts?: { emissive?: string; emissiveIntensity?: number; opacity?: number; doubleSide?: boolean }
) {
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

export function resolveSoftwareColor(token: SoftwareBoxSpec['color'], colors: CosmeticColors): string {
  switch (token) {
    case 'primary': return colors.primary;
    case 'primaryLight': return shadeHex(colors.primary, 0.2);
    case 'primaryDark': return shadeHex(colors.primary, -0.22);
    case 'secondary': return colors.secondary;
    case 'secondaryLight': return shadeHex(colors.secondary, 0.18);
    case 'accent': return colors.accent;
    case 'accentLight': return shadeHex(colors.accent, 0.35);
    default: return token;
  }
}

/**
 * High-detail multi-layer voxel box specs for every built-in cosmetic.
 * Features stepped voxel trim, specular lens glints, recessed frames, inner linings, and crisp highlights.
 */
export function getSoftwareCosmeticBoxes(key: CosmeticGeometryKey): SoftwareBoxSpec[] {
  switch (key) {
    // --- GLASSES ---
    case 'glasses_visor':
      return [
        // Outer armored brow frame
        { pos: [0, 0.11, 0.04], size: [0.96, 0.05, 0.1], color: 'primaryDark' },
        { pos: [0, -0.1, 0.04], size: [0.88, 0.035, 0.08], color: 'primary' },
        { pos: [0, 0, 0.02], size: [0.94, 0.19, 0.06], color: 'primary' },
        // Glowing visor shield + stepped bright highlight strip
        { pos: [0, 0.01, 0.065], size: [0.86, 0.145, 0.035], color: 'accent', emissive: true, opacity: 0.88 },
        { pos: [0, 0.065, 0.086], size: [0.82, 0.028, 0.02], color: 'accentLight', emissive: true },
        // Diagonal crisp pixel shine
        { pos: [-0.26, 0.03, 0.09], size: [0.1, 0.035, 0.015], color: '#FFFFFF', emissive: true },
        { pos: [-0.22, -0.01, 0.09], size: [0.06, 0.035, 0.015], color: '#FFFFFF', emissive: true },
        { pos: [0.18, 0.03, 0.09], size: [0.09, 0.03, 0.015], color: '#FFFFFF', emissive: true },
        // Side hinge pods + glowing vents
        { pos: [-0.47, 0.01, -0.02], size: [0.06, 0.14, 0.14], color: 'secondaryLight' },
        { pos: [0.47, 0.01, -0.02], size: [0.06, 0.14, 0.14], color: 'secondaryLight' },
        { pos: [-0.495, 0.01, -0.02], size: [0.02, 0.08, 0.08], color: 'accent', emissive: true },
        { pos: [0.495, 0.01, -0.02], size: [0.02, 0.08, 0.08], color: 'accent', emissive: true },
        // Sculpted temple arms
        { pos: [-0.45, 0.02, -0.38], size: [0.045, 0.075, 0.68], color: 'secondary' },
        { pos: [0.45, 0.02, -0.38], size: [0.045, 0.075, 0.68], color: 'secondary' },
        { pos: [-0.45, -0.04, -0.69], size: [0.045, 0.08, 0.08], color: 'primaryDark' },
        { pos: [0.45, -0.04, -0.69], size: [0.045, 0.08, 0.08], color: 'primaryDark' },
      ];

    case 'glasses_cyber':
      return [
        // Sharp angular stealth rims
        { pos: [-0.22, 0.085, 0.05], size: [0.36, 0.04, 0.06], color: 'primaryLight' },
        { pos: [0.22, 0.085, 0.05], size: [0.36, 0.04, 0.06], color: 'primaryLight' },
        { pos: [-0.22, -0.075, 0.05], size: [0.3, 0.035, 0.055], color: 'primaryDark' },
        { pos: [0.22, -0.075, 0.05], size: [0.3, 0.035, 0.055], color: 'primaryDark' },
        { pos: [-0.38, 0.01, 0.05], size: [0.045, 0.16, 0.06], color: 'primary' },
        { pos: [0.38, 0.01, 0.05], size: [0.045, 0.16, 0.06], color: 'primary' },
        { pos: [-0.07, 0.01, 0.05], size: [0.04, 0.12, 0.06], color: 'primary' },
        { pos: [0.07, 0.01, 0.05], size: [0.04, 0.12, 0.06], color: 'primary' },
        // Polycarbonate tinted lenses + pixel glints
        { pos: [-0.22, 0.005, 0.06], size: [0.28, 0.125, 0.03], color: 'accent', emissive: true, opacity: 0.85 },
        { pos: [0.22, 0.005, 0.06], size: [0.28, 0.125, 0.03], color: 'accent', emissive: true, opacity: 0.85 },
        { pos: [-0.28, 0.035, 0.082], size: [0.07, 0.035, 0.015], color: '#FFFFFF', emissive: true },
        { pos: [0.16, 0.035, 0.082], size: [0.07, 0.035, 0.015], color: '#FFFFFF', emissive: true },
        // Double nose bridge + temple arms
        { pos: [0, 0.055, 0.055], size: [0.14, 0.03, 0.05], color: 'secondaryLight' },
        { pos: [0, 0.005, 0.05], size: [0.12, 0.025, 0.04], color: 'primaryDark' },
        { pos: [-0.43, 0.035, -0.34], size: [0.04, 0.055, 0.72], color: 'primary' },
        { pos: [0.43, 0.035, -0.34], size: [0.04, 0.055, 0.72], color: 'primary' },
        { pos: [-0.455, 0.035, -0.14], size: [0.015, 0.03, 0.24], color: 'accent', emissive: true },
        { pos: [0.455, 0.035, -0.14], size: [0.015, 0.03, 0.24], color: 'accent', emissive: true },
      ];

    case 'glasses_pixel':
      return [
        // Authentic stepped "Deal With It" pixel shades with 3D depth
        { pos: [0, 0.07, 0.05], size: [0.92, 0.055, 0.06], color: 'primary' },
        { pos: [-0.24, 0.015, 0.05], size: [0.32, 0.055, 0.06], color: 'primary' },
        { pos: [0.24, 0.015, 0.05], size: [0.32, 0.055, 0.06], color: 'primary' },
        { pos: [-0.24, -0.04, 0.05], size: [0.26, 0.055, 0.06], color: 'primaryDark' },
        { pos: [0.24, -0.04, 0.05], size: [0.26, 0.055, 0.06], color: 'primaryDark' },
        { pos: [-0.24, -0.09, 0.05], size: [0.16, 0.045, 0.06], color: 'primaryDark' },
        { pos: [0.24, -0.09, 0.05], size: [0.16, 0.045, 0.06], color: 'primaryDark' },
        // Crisp stepped white pixel shine
        { pos: [-0.33, 0.04, 0.088], size: [0.055, 0.055, 0.018], color: '#FFFFFF', emissive: true },
        { pos: [-0.27, -0.015, 0.088], size: [0.055, 0.055, 0.018], color: 'accent', emissive: true },
        { pos: [-0.21, -0.065, 0.088], size: [0.055, 0.045, 0.018], color: 'accent' },
        { pos: [0.15, 0.04, 0.088], size: [0.055, 0.055, 0.018], color: '#FFFFFF', emissive: true },
        { pos: [0.21, -0.015, 0.088], size: [0.055, 0.055, 0.018], color: 'accent', emissive: true },
        { pos: [0.27, -0.065, 0.088], size: [0.055, 0.045, 0.018], color: 'accent' },
        // Side arms
        { pos: [-0.44, 0.06, -0.34], size: [0.045, 0.055, 0.72], color: 'primary' },
        { pos: [0.44, 0.06, -0.34], size: [0.045, 0.055, 0.72], color: 'primary' },
      ];

    case 'glasses_aviator':
      return [
        // Sculpted metallic aviator rims (top, bottom, outer, inner)
        { pos: [-0.21, 0.095, 0.055], size: [0.32, 0.036, 0.048], color: 'primaryLight' },
        { pos: [0.21, 0.095, 0.055], size: [0.32, 0.036, 0.048], color: 'primaryLight' },
        { pos: [-0.21, -0.105, 0.055], size: [0.24, 0.034, 0.048], color: 'primaryDark' },
        { pos: [0.21, -0.105, 0.055], size: [0.24, 0.034, 0.048], color: 'primaryDark' },
        { pos: [-0.36, -0.005, 0.055], size: [0.038, 0.17, 0.048], color: 'primary' },
        { pos: [0.36, -0.005, 0.055], size: [0.038, 0.17, 0.048], color: 'primary' },
        { pos: [-0.065, 0.0, 0.055], size: [0.036, 0.15, 0.048], color: 'primary' },
        { pos: [0.065, 0.0, 0.055], size: [0.036, 0.15, 0.048], color: 'primary' },
        // Tapered bottom corner pixels
        { pos: [-0.32, -0.085, 0.055], size: [0.045, 0.045, 0.048], color: 'primaryDark' },
        { pos: [0.32, -0.085, 0.055], size: [0.045, 0.045, 0.048], color: 'primaryDark' },
        { pos: [-0.1, -0.085, 0.055], size: [0.045, 0.045, 0.048], color: 'primaryDark' },
        { pos: [0.1, -0.085, 0.055], size: [0.045, 0.045, 0.048], color: 'primaryDark' },
        // Warm tinted optical lenses + specular glint
        { pos: [-0.21, -0.005, 0.065], size: [0.26, 0.165, 0.025], color: 'secondaryLight', opacity: 0.78 },
        { pos: [0.21, -0.005, 0.065], size: [0.26, 0.165, 0.025], color: 'secondaryLight', opacity: 0.78 },
        { pos: [-0.26, 0.04, 0.084], size: [0.075, 0.04, 0.015], color: 'accentLight', emissive: true, opacity: 0.85 },
        { pos: [0.16, 0.04, 0.084], size: [0.075, 0.04, 0.015], color: 'accentLight', emissive: true, opacity: 0.85 },
        { pos: [-0.23, -0.015, 0.084], size: [0.045, 0.04, 0.015], color: 'accent', opacity: 0.65 },
        { pos: [0.19, -0.015, 0.084], size: [0.045, 0.04, 0.015], color: 'accent', opacity: 0.65 },
        // Iconic double metallic bridge
        { pos: [0, 0.095, 0.06], size: [0.16, 0.03, 0.04], color: 'primaryLight' },
        { pos: [0, 0.035, 0.055], size: [0.13, 0.026, 0.035], color: 'primary' },
        // Thin metallic arms
        { pos: [-0.41, 0.055, -0.32], size: [0.032, 0.035, 0.72], color: 'primary' },
        { pos: [0.41, 0.055, -0.32], size: [0.032, 0.035, 0.72], color: 'primary' },
      ];

    case 'glasses_round':
      return [
        // Detailed octagonal voxel frames
        { pos: [-0.21, 0.11, 0.055], size: [0.18, 0.034, 0.044], color: 'primaryLight' },
        { pos: [0.21, 0.11, 0.055], size: [0.18, 0.034, 0.044], color: 'primaryLight' },
        { pos: [-0.21, -0.11, 0.055], size: [0.18, 0.034, 0.044], color: 'primaryDark' },
        { pos: [0.21, -0.11, 0.055], size: [0.18, 0.034, 0.044], color: 'primaryDark' },
        { pos: [-0.33, 0, 0.055], size: [0.034, 0.16, 0.044], color: 'primary' },
        { pos: [-0.09, 0, 0.055], size: [0.034, 0.16, 0.044], color: 'primary' },
        { pos: [0.09, 0, 0.055], size: [0.034, 0.16, 0.044], color: 'primary' },
        { pos: [0.33, 0, 0.055], size: [0.034, 0.16, 0.044], color: 'primary' },
        // Corner bevel pixels
        { pos: [-0.3, 0.085, 0.055], size: [0.036, 0.036, 0.044], color: 'primaryLight' },
        { pos: [-0.12, 0.085, 0.055], size: [0.036, 0.036, 0.044], color: 'primaryLight' },
        { pos: [0.12, 0.085, 0.055], size: [0.036, 0.036, 0.044], color: 'primaryLight' },
        { pos: [0.3, 0.085, 0.055], size: [0.036, 0.036, 0.044], color: 'primaryLight' },
        { pos: [-0.3, -0.085, 0.055], size: [0.036, 0.036, 0.044], color: 'primaryDark' },
        { pos: [-0.12, -0.085, 0.055], size: [0.036, 0.036, 0.044], color: 'primaryDark' },
        { pos: [0.12, -0.085, 0.055], size: [0.036, 0.036, 0.044], color: 'primaryDark' },
        { pos: [0.3, -0.085, 0.055], size: [0.036, 0.036, 0.044], color: 'primaryDark' },
        // Clear optical glass + crisp diagonal shine
        { pos: [-0.21, 0, 0.06], size: [0.21, 0.19, 0.02], color: 'accent', opacity: 0.42 },
        { pos: [0.21, 0, 0.06], size: [0.21, 0.19, 0.02], color: 'accent', opacity: 0.42 },
        { pos: [-0.25, 0.045, 0.075], size: [0.05, 0.05, 0.01], color: '#FFFFFF', emissive: true },
        { pos: [0.17, 0.045, 0.075], size: [0.05, 0.05, 0.01], color: '#FFFFFF', emissive: true },
        { pos: [0, 0.025, 0.055], size: [0.15, 0.03, 0.038], color: 'primaryLight' },
        { pos: [-0.41, 0.02, -0.32], size: [0.03, 0.03, 0.72], color: 'primary' },
        { pos: [0.41, 0.02, -0.32], size: [0.03, 0.03, 0.72], color: 'primary' },
      ];

    case 'glasses_holo':
      return [
        // Armored side earpiece & mounting rail
        { pos: [-0.44, 0.02, -0.22], size: [0.08, 0.18, 0.44], color: 'primary' },
        { pos: [-0.48, 0.02, -0.18], size: [0.03, 0.1, 0.24], color: 'accent', emissive: true },
        { pos: [-0.44, 0.11, -0.02], size: [0.09, 0.05, 0.16], color: 'primaryLight' },
        { pos: [-0.36, 0.09, 0.04], size: [0.18, 0.04, 0.06], color: 'primaryLight' },
        // Translucent holo screen with reticle scanlines
        { pos: [-0.22, 0, 0.06], size: [0.38, 0.24, 0.025], color: 'secondary', emissive: true, opacity: 0.7 },
        { pos: [-0.22, 0.11, 0.072], size: [0.38, 0.025, 0.025], color: 'accentLight', emissive: true },
        { pos: [-0.22, -0.11, 0.072], size: [0.38, 0.025, 0.025], color: 'accent', emissive: true },
        { pos: [-0.22, 0.02, 0.08], size: [0.22, 0.028, 0.015], color: 'accentLight', emissive: true },
        { pos: [-0.22, -0.035, 0.08], size: [0.14, 0.022, 0.015], color: '#FFFFFF', emissive: true },
        { pos: [-0.4, 0.14, 0.04], size: [0.04, 0.1, 0.04], color: 'accent', emissive: true, anim: 'pulse' },
      ];

    // --- HATS ---
    case 'hat_crown':
      return [
        // Dark velvet inner cap so crown looks rich & solid from every angle
        { pos: [0, 0.09, 0], size: [0.8, 0.14, 0.8], color: '#2A103D' },
        // Stepped base rim + main band + top filigree
        { pos: [0, 0.01, 0], size: [0.94, 0.055, 0.94], color: 'primaryDark' },
        { pos: [0, 0.09, 0], size: [0.9, 0.125, 0.9], color: 'primary' },
        { pos: [0, 0.16, 0], size: [0.92, 0.04, 0.92], color: 'primaryLight' },
        // 8 tall stepped regal spires (front, back, left, right + 4 corners)
        { pos: [0, 0.24, 0.41], size: [0.22, 0.14, 0.09], color: 'primary' },
        { pos: [0, 0.34, 0.41], size: [0.14, 0.1, 0.085], color: 'primaryLight' },
        { pos: [0, 0.41, 0.41], size: [0.07, 0.07, 0.075], color: 'accentLight', emissive: true },
        { pos: [-0.39, 0.23, 0.39], size: [0.15, 0.14, 0.15], color: 'primary' },
        { pos: [-0.39, 0.33, 0.39], size: [0.09, 0.09, 0.09], color: 'primaryLight' },
        { pos: [0.39, 0.23, 0.39], size: [0.15, 0.14, 0.15], color: 'primary' },
        { pos: [0.39, 0.33, 0.39], size: [0.09, 0.09, 0.09], color: 'primaryLight' },
        { pos: [0, 0.24, -0.41], size: [0.22, 0.14, 0.09], color: 'primary' },
        { pos: [0, 0.34, -0.41], size: [0.13, 0.1, 0.085], color: 'primaryLight' },
        { pos: [-0.39, 0.23, -0.39], size: [0.15, 0.14, 0.15], color: 'primaryDark' },
        { pos: [0.39, 0.23, -0.39], size: [0.15, 0.14, 0.15], color: 'primaryDark' },
        { pos: [-0.41, 0.23, 0], size: [0.09, 0.14, 0.2], color: 'primary' },
        { pos: [0.41, 0.23, 0], size: [0.09, 0.14, 0.2], color: 'primary' },
        // Ornate embedded glowing jewels (front, sides, back)
        { pos: [0, 0.11, 0.465], size: [0.16, 0.12, 0.055], color: 'accent', emissive: true },
        { pos: [0, 0.13, 0.495], size: [0.08, 0.06, 0.025], color: '#FFFFFF', emissive: true },
        { pos: [-0.3, 0.09, 0.46], size: [0.09, 0.09, 0.04], color: '#38BDF8', emissive: true },
        { pos: [0.3, 0.09, 0.46], size: [0.09, 0.09, 0.04], color: '#38BDF8', emissive: true },
        { pos: [0, 0.09, -0.465], size: [0.12, 0.1, 0.045], color: 'accent', emissive: true },
        { pos: [-0.465, 0.09, 0], size: [0.045, 0.1, 0.12], color: 'accent', emissive: true },
        { pos: [0.465, 0.09, 0], size: [0.045, 0.1, 0.12], color: 'accent', emissive: true },
      ];

    case 'hat_helmet':
      return [
        // Armored dome layers
        { pos: [0, 0.02, 0], size: [0.96, 0.3, 0.96], color: 'primary' },
        { pos: [0, 0.19, -0.02], size: [0.84, 0.1, 0.86], color: 'primaryLight' },
        // Sculpted tactical crest mohawk
        { pos: [0, 0.28, -0.04], size: [0.22, 0.14, 0.96], color: 'secondary' },
        { pos: [0, 0.36, -0.08], size: [0.1, 0.09, 0.82], color: 'accent', emissive: true },
        { pos: [0, 0.41, -0.22], size: [0.06, 0.08, 0.42], color: 'accentLight', emissive: true },
        // Glowing front tactical brow strip
        { pos: [0, -0.05, 0.48], size: [0.88, 0.09, 0.07], color: 'accent', emissive: true },
        { pos: [0, -0.05, 0.52], size: [0.64, 0.035, 0.02], color: '#FFFFFF', emissive: true },
        // Side cheek plates + dual comms fins
        { pos: [-0.5, -0.1, -0.04], size: [0.1, 0.32, 0.36], color: 'secondary' },
        { pos: [0.5, -0.1, -0.04], size: [0.1, 0.32, 0.36], color: 'secondary' },
        { pos: [-0.54, 0.1, -0.2], size: [0.06, 0.42, 0.14], rot: [-0.35, 0, 0], color: 'secondaryLight' },
        { pos: [0.54, 0.1, -0.2], size: [0.06, 0.42, 0.14], rot: [-0.35, 0, 0], color: 'secondaryLight' },
        { pos: [-0.57, 0.16, -0.24], size: [0.025, 0.32, 0.06], rot: [-0.35, 0, 0], color: 'accent', emissive: true },
        { pos: [0.57, 0.16, -0.24], size: [0.025, 0.32, 0.06], rot: [-0.35, 0, 0], color: 'accent', emissive: true },
      ];

    case 'hat_beanie':
      return [
        // Ribbed thick cuff with individual vertical stitch blocks
        { pos: [0, 0.02, 0], size: [0.94, 0.15, 0.94], color: 'secondary' },
        { pos: [-0.32, 0.02, 0.475], size: [0.12, 0.13, 0.03], color: 'secondaryLight' },
        { pos: [0.32, 0.02, 0.475], size: [0.12, 0.13, 0.03], color: 'secondaryLight' },
        { pos: [0, 0.02, 0.48], size: [0.24, 0.09, 0.035], color: 'accent', emissive: true },
        // Rounded stepped knit crown
        { pos: [0, 0.16, -0.01], size: [0.88, 0.18, 0.88], color: 'primary' },
        { pos: [0, 0.28, -0.03], size: [0.76, 0.12, 0.76], color: 'primaryLight' },
        { pos: [0, 0.36, -0.05], size: [0.56, 0.08, 0.56], color: 'primary' },
        // Soft pom-pom puff
        { pos: [0, 0.43, -0.07], size: [0.2, 0.12, 0.2], color: 'secondaryLight' },
      ];

    case 'hat_cap':
      return [
        { pos: [0, 0.05, 0], size: [0.9, 0.25, 0.9], color: 'primary' },
        { pos: [0, 0.19, 0], size: [0.8, 0.07, 0.8], color: 'primaryLight' },
        // Crisp woven front KOMA badge
        { pos: [0, 0.08, 0.46], size: [0.28, 0.13, 0.03], color: 'accent', emissive: true },
        { pos: [0, 0.08, 0.48], size: [0.12, 0.06, 0.015], color: '#FFFFFF', emissive: true },
        // Curved multi-step visor bill
        { pos: [0, -0.05, 0.54], size: [0.84, 0.055, 0.26], color: 'secondary' },
        { pos: [0, -0.065, 0.72], size: [0.74, 0.045, 0.18], color: 'secondaryLight' },
        { pos: [0, -0.05, 0.8], size: [0.56, 0.025, 0.04], color: 'accent' },
        // Crown button + side ventilation eyelets
        { pos: [0, 0.24, 0], size: [0.12, 0.045, 0.12], color: 'accent' },
      ];

    case 'hat_halo':
      return [
        // 8-segment luminous octagonal ring hovering above head
        { pos: [0, 0.32, 0.34], size: [0.42, 0.075, 0.085], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [0, 0.32, -0.34], size: [0.42, 0.075, 0.085], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [-0.34, 0.32, 0], size: [0.085, 0.075, 0.42], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [0.34, 0.32, 0], size: [0.085, 0.075, 0.42], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [-0.26, 0.32, 0.26], size: [0.18, 0.075, 0.08], rot: [0, Math.PI / 4, 0], color: 'accentLight', emissive: true, anim: 'bob' },
        { pos: [0.26, 0.32, 0.26], size: [0.18, 0.075, 0.08], rot: [0, -Math.PI / 4, 0], color: 'accentLight', emissive: true, anim: 'bob' },
        { pos: [-0.26, 0.32, -0.26], size: [0.18, 0.075, 0.08], rot: [0, -Math.PI / 4, 0], color: 'accentLight', emissive: true, anim: 'bob' },
        { pos: [0.26, 0.32, -0.26], size: [0.18, 0.075, 0.08], rot: [0, Math.PI / 4, 0], color: 'accentLight', emissive: true, anim: 'bob' },
        // Inner star sparkles
        { pos: [0, 0.36, 0.34], size: [0.08, 0.08, 0.08], color: '#FFFFFF', emissive: true, anim: 'bob' },
      ];

    case 'hat_wizard':
      return [
        // Wide layered octagonal mystic brim
        { pos: [0, -0.02, 0], size: [1.34, 0.07, 1.34], color: 'primaryDark' },
        { pos: [0, 0.02, 0], size: [1.14, 0.05, 1.14], color: 'primary' },
        // Glowing runic buckle band
        { pos: [0, 0.1, 0], size: [0.84, 0.1, 0.84], color: 'accent', emissive: true },
        { pos: [0, 0.1, 0.44], size: [0.18, 0.14, 0.05], color: '#FDE68A', emissive: true },
        // Curved stepped witch/wizard spire
        { pos: [0, 0.24, -0.01], size: [0.76, 0.22, 0.76], color: 'primary' },
        { pos: [0, 0.44, -0.06], size: [0.58, 0.22, 0.58], color: 'secondaryLight' },
        { pos: [0, 0.64, -0.14], size: [0.4, 0.2, 0.4], color: 'primary' },
        { pos: [0, 0.8, -0.24], size: [0.24, 0.18, 0.24], color: 'secondary' },
        { pos: [0, 0.9, -0.34], size: [0.14, 0.14, 0.14], color: 'accentLight', emissive: true, anim: 'pulse' },
      ];

    // --- BACK ACCESSORIES ---
    case 'back_wings_void':
      return [
        // Armored dorsal spine mount
        { pos: [0, 0.18, -0.02], size: [0.38, 0.36, 0.16], color: 'secondary' },
        { pos: [0, 0.18, -0.12], size: [0.16, 0.24, 0.06], color: 'accent', emissive: true },
        // Left multi-blade dragon wing
        { pos: [-0.46, 0.34, -0.1], size: [0.68, 0.14, 0.09], rot: [0, 0.35, 0.38], color: 'primaryDark', anim: 'wingL' },
        { pos: [-0.94, 0.48, -0.24], size: [0.64, 0.12, 0.075], rot: [0, 0.35, -0.18], color: 'primary', anim: 'wingL' },
        { pos: [-0.62, 0.06, -0.15], size: [0.84, 0.38, 0.045], rot: [0, 0.35, 0.22], color: 'secondary', opacity: 0.92, anim: 'wingL' },
        { pos: [-0.98, 0.18, -0.26], size: [0.58, 0.34, 0.04], rot: [0, 0.35, 0.08], color: 'accent', emissive: true, opacity: 0.88, anim: 'wingL' },
        { pos: [-0.68, -0.28, -0.17], size: [0.52, 0.32, 0.04], rot: [0, 0.35, -0.06], color: 'primaryLight', opacity: 0.88, anim: 'wingL' },
        // Right multi-blade dragon wing
        { pos: [0.46, 0.34, -0.1], size: [0.68, 0.14, 0.09], rot: [0, -0.35, -0.38], color: 'primaryDark', anim: 'wingR' },
        { pos: [0.94, 0.48, -0.24], size: [0.64, 0.12, 0.075], rot: [0, -0.35, 0.18], color: 'primary', anim: 'wingR' },
        { pos: [0.62, 0.06, -0.15], size: [0.84, 0.38, 0.045], rot: [0, -0.35, -0.22], color: 'secondary', opacity: 0.92, anim: 'wingR' },
        { pos: [0.98, 0.18, -0.26], size: [0.58, 0.34, 0.04], rot: [0, -0.35, -0.08], color: 'accent', emissive: true, opacity: 0.88, anim: 'wingR' },
        { pos: [0.68, -0.28, -0.17], size: [0.52, 0.32, 0.04], rot: [0, -0.35, 0.06], color: 'primaryLight', opacity: 0.88, anim: 'wingR' },
      ];

    case 'back_wings_angel':
      return [
        // Gold harness core
        { pos: [0, 0.18, -0.04], size: [0.3, 0.24, 0.1], color: 'accent', emissive: true },
        // Layered sculpted feathers (Left)
        { pos: [-0.46, 0.32, -0.12], size: [0.72, 0.15, 0.08], rot: [0, 0.28, 0.38], color: 'accent', anim: 'wingL' },
        { pos: [-0.74, 0.22, -0.18], size: [0.94, 0.18, 0.06], rot: [0, 0.28, 0.22], color: 'primary', anim: 'wingL' },
        { pos: [-0.68, -0.02, -0.17], size: [0.88, 0.18, 0.055], rot: [0, 0.28, 0.08], color: 'secondary', anim: 'wingL' },
        { pos: [-0.56, -0.24, -0.16], size: [0.68, 0.18, 0.05], rot: [0, 0.28, -0.06], color: 'primary', anim: 'wingL' },
        { pos: [-0.42, -0.44, -0.15], size: [0.46, 0.16, 0.045], rot: [0, 0.28, -0.18], color: 'secondary', anim: 'wingL' },
        // Layered sculpted feathers (Right)
        { pos: [0.46, 0.32, -0.12], size: [0.72, 0.15, 0.08], rot: [0, -0.28, -0.38], color: 'accent', anim: 'wingR' },
        { pos: [0.74, 0.22, -0.18], size: [0.94, 0.18, 0.06], rot: [0, -0.28, -0.22], color: 'primary', anim: 'wingR' },
        { pos: [0.68, -0.02, -0.17], size: [0.88, 0.18, 0.055], rot: [0, -0.28, -0.08], color: 'secondary', anim: 'wingR' },
        { pos: [0.56, -0.24, -0.16], size: [0.68, 0.18, 0.05], rot: [0, -0.28, 0.06], color: 'primary', anim: 'wingR' },
        { pos: [0.42, -0.44, -0.15], size: [0.46, 0.16, 0.045], rot: [0, -0.28, 0.18], color: 'secondary', anim: 'wingR' },
      ];

    case 'back_jetpack':
      return [
        // Armored center core & intake grill
        { pos: [0, -0.1, -0.12], size: [0.62, 0.58, 0.2], color: 'secondary' },
        { pos: [0, 0.12, -0.24], size: [0.32, 0.12, 0.06], color: 'accent', emissive: true },
        { pos: [0, -0.14, -0.24], size: [0.22, 0.26, 0.06], color: 'primaryDark' },
        // Twin fuel thrusters with caps, collars & glowing plasma cones
        { pos: [-0.28, -0.08, -0.22], size: [0.26, 0.72, 0.26], color: 'primary' },
        { pos: [-0.28, 0.34, -0.22], size: [0.2, 0.12, 0.2], color: 'primaryLight' },
        { pos: [-0.28, -0.48, -0.22], size: [0.28, 0.1, 0.28], color: 'secondary' },
        { pos: [-0.28, -0.66, -0.22], size: [0.18, 0.24, 0.18], color: 'accent', emissive: true, anim: 'pulse' },
        { pos: [-0.28, -0.82, -0.22], size: [0.1, 0.14, 0.1], color: '#FFFFFF', emissive: true, anim: 'pulse' },
        { pos: [0.28, -0.08, -0.22], size: [0.26, 0.72, 0.26], color: 'primary' },
        { pos: [0.28, 0.34, -0.22], size: [0.2, 0.12, 0.2], color: 'primaryLight' },
        { pos: [0.28, -0.48, -0.22], size: [0.28, 0.1, 0.28], color: 'secondary' },
        { pos: [0.28, -0.66, -0.22], size: [0.18, 0.24, 0.18], color: 'accent', emissive: true, anim: 'pulse' },
        { pos: [0.28, -0.82, -0.22], size: [0.1, 0.14, 0.1], color: '#FFFFFF', emissive: true, anim: 'pulse' },
      ];

    case 'back_backpack':
      return [
        // Main leather body + reinforced base
        { pos: [0, -0.22, -0.2], size: [0.76, 0.78, 0.36], color: 'primary' },
        { pos: [0, -0.58, -0.2], size: [0.78, 0.1, 0.38], color: 'primaryDark' },
        // Top flap + rolled bedroll + leather straps
        { pos: [0, 0.26, -0.2], size: [0.82, 0.2, 0.24], color: 'secondaryLight' },
        { pos: [-0.24, 0.26, -0.2], size: [0.08, 0.23, 0.27], color: 'primaryDark' },
        { pos: [0.24, 0.26, -0.2], size: [0.08, 0.23, 0.27], color: 'primaryDark' },
        // Outer front pocket + glowing potion flask
        { pos: [0, -0.34, -0.41], size: [0.58, 0.34, 0.12], color: 'secondary' },
        { pos: [0, -0.18, -0.47], size: [0.16, 0.14, 0.06], color: 'accent', emissive: true },
        // Side pouches
        { pos: [-0.42, -0.34, -0.2], size: [0.12, 0.36, 0.24], color: 'primaryLight' },
        { pos: [0.42, -0.34, -0.2], size: [0.12, 0.36, 0.24], color: 'primaryLight' },
        // Shoulder straps
        { pos: [-0.24, 0.24, 0.04], size: [0.12, 0.1, 0.52], color: 'primaryDark' },
        { pos: [0.24, 0.24, 0.04], size: [0.12, 0.1, 0.52], color: 'primaryDark' },
      ];

    case 'back_holo_ring':
      return [
        { pos: [0, 0.62, -0.24], size: [0.52, 0.08, 0.08], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [0, -0.62, -0.24], size: [0.52, 0.08, 0.08], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [-0.62, 0, -0.24], size: [0.08, 0.52, 0.08], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [0.62, 0, -0.24], size: [0.08, 0.52, 0.08], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [-0.44, 0.44, -0.24], size: [0.18, 0.18, 0.09], color: 'accentLight', emissive: true, anim: 'bob' },
        { pos: [0.44, 0.44, -0.24], size: [0.18, 0.18, 0.09], color: 'accentLight', emissive: true, anim: 'bob' },
        { pos: [-0.44, -0.44, -0.24], size: [0.18, 0.18, 0.09], color: 'accentLight', emissive: true, anim: 'bob' },
        { pos: [0.44, -0.44, -0.24], size: [0.18, 0.18, 0.09], color: 'accentLight', emissive: true, anim: 'bob' },
      ];

    case 'back_crystal_mantle':
      return [
        // Central dorsal mount + glowing spine crystal (framed neatly below the head)
        { pos: [0, -0.06, -0.09], size: [0.22, 0.24, 0.08], color: 'secondary' },
        { pos: [0, 0.14, -0.17], size: [0.16, 0.68, 0.13], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [0, 0.2, -0.21], size: [0.08, 0.4, 0.09], color: '#FFFFFF', emissive: true, anim: 'bob' },
        // Swept left & right crystal shards fanning outward behind the shoulders
        { pos: [-0.36, 0.04, -0.15], size: [0.15, 0.64, 0.13], rot: [0, 0, 0.42], color: 'primaryLight', emissive: true, anim: 'bob' },
        { pos: [0.36, 0.04, -0.15], size: [0.15, 0.64, 0.13], rot: [0, 0, -0.42], color: 'primaryLight', emissive: true, anim: 'bob' },
        { pos: [-0.66, -0.18, -0.14], size: [0.13, 0.48, 0.12], rot: [0, 0, 0.78], color: 'secondaryLight', anim: 'bob' },
        { pos: [0.66, -0.18, -0.14], size: [0.13, 0.48, 0.12], rot: [0, 0, -0.78], color: 'secondaryLight', anim: 'bob' },
      ];

    // --- OTHER ACCESSORIES ---
    case 'other_crystal':
      return [
        { pos: [-0.08, 0.36, 0], size: [0.18, 0.44, 0.18], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [-0.08, 0.36, 0], size: [0.26, 0.22, 0.26], color: 'primaryLight', emissive: true, opacity: 0.78, anim: 'bob' },
        { pos: [-0.08, 0.62, 0], size: [0.09, 0.12, 0.09], color: '#FFFFFF', emissive: true, anim: 'bob' },
        { pos: [-0.08, 0.1, 0], size: [0.09, 0.12, 0.09], color: 'primary', emissive: true, anim: 'bob' },
        { pos: [-0.08, 0.36, 0], size: [0.42, 0.04, 0.42], color: 'accentLight', emissive: true, opacity: 0.65, anim: 'bob' },
      ];

    case 'other_robot':
      return [
        // Detailed beveled floating companion drone
        { pos: [0.14, 0.34, 0], size: [0.38, 0.32, 0.32], color: 'primary', anim: 'bob' },
        { pos: [0.14, 0.51, 0], size: [0.3, 0.05, 0.24], color: 'primaryLight', anim: 'bob' },
        { pos: [0.14, 0.17, 0], size: [0.28, 0.05, 0.22], color: 'secondary', anim: 'bob' },
        // Recessed glowing screen visor + cute pixel eyes
        { pos: [0.14, 0.36, 0.165], size: [0.3, 0.16, 0.04], color: 'secondary', anim: 'bob' },
        { pos: [0.065, 0.36, 0.195], size: [0.075, 0.085, 0.025], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [0.215, 0.36, 0.195], size: [0.075, 0.085, 0.025], color: 'accent', emissive: true, anim: 'bob' },
        { pos: [0.055, 0.385, 0.21], size: [0.03, 0.03, 0.015], color: '#FFFFFF', emissive: true, anim: 'bob' },
        { pos: [0.205, 0.385, 0.21], size: [0.03, 0.03, 0.015], color: '#FFFFFF', emissive: true, anim: 'bob' },
        // Side thruster ears + glowing vents
        { pos: [-0.075, 0.33, 0], size: [0.06, 0.16, 0.18], color: 'secondaryLight', anim: 'bob' },
        { pos: [0.355, 0.33, 0], size: [0.06, 0.16, 0.18], color: 'secondaryLight', anim: 'bob' },
        // Antenna & beacon
        { pos: [0.14, 0.61, 0], size: [0.04, 0.16, 0.04], color: 'secondary', anim: 'bob' },
        { pos: [0.14, 0.72, 0], size: [0.095, 0.095, 0.095], color: 'accentLight', emissive: true, anim: 'bob' },
        // Mini underside hover glow
        { pos: [0.14, 0.11, 0], size: [0.16, 0.06, 0.16], color: 'accent', emissive: true, anim: 'bob' },
      ];

    case 'other_slime':
      return [
        // Translucent bouncy voxel slime shell + inner dense core + glossy shine
        { pos: [-0.06, 0.16, 0], size: [0.38, 0.36, 0.38], color: 'primary', opacity: 0.72, anim: 'bob' },
        { pos: [-0.06, 0.16, 0], size: [0.22, 0.2, 0.22], color: 'secondary', anim: 'bob' },
        { pos: [-0.15, 0.21, 0.195], size: [0.07, 0.07, 0.025], color: '#0F0A1A', anim: 'bob' },
        { pos: [0.03, 0.21, 0.195], size: [0.07, 0.07, 0.025], color: '#0F0A1A', anim: 'bob' },
        { pos: [-0.165, 0.23, 0.21], size: [0.03, 0.03, 0.015], color: '#FFFFFF', emissive: true, anim: 'bob' },
        { pos: [0.015, 0.23, 0.21], size: [0.03, 0.03, 0.015], color: '#FFFFFF', emissive: true, anim: 'bob' },
        { pos: [-0.06, 0.11, 0.195], size: [0.06, 0.035, 0.02], color: 'secondary', anim: 'bob' },
        { pos: [-0.16, 0.31, 0.08], size: [0.09, 0.04, 0.09], color: 'accentLight', emissive: true, opacity: 0.75, anim: 'bob' },
      ];

    case 'other_raven':
      return [
        { pos: [0.04, 0.14, 0], size: [0.24, 0.24, 0.34], color: 'primary' },
        { pos: [-0.1, 0.15, -0.02], size: [0.06, 0.16, 0.28], color: 'secondaryLight' },
        { pos: [0.18, 0.15, -0.02], size: [0.06, 0.16, 0.28], color: 'secondaryLight' },
        { pos: [0.04, 0.34, 0.1], size: [0.22, 0.2, 0.22], color: 'primaryLight' },
        { pos: [0.04, 0.32, 0.26], size: [0.09, 0.065, 0.14], color: 'secondary' },
        { pos: [-0.055, 0.365, 0.215], size: [0.045, 0.045, 0.03], color: 'accent', emissive: true },
        { pos: [0.135, 0.365, 0.215], size: [0.045, 0.045, 0.03], color: 'accent', emissive: true },
        { pos: [0.04, 0.06, -0.25], size: [0.16, 0.065, 0.22], rot: [-0.32, 0, 0], color: 'secondary' },
        { pos: [0, 0.01, 0.05], size: [0.045, 0.08, 0.045], color: '#F59E0B' },
        { pos: [0.08, 0.01, 0.05], size: [0.045, 0.08, 0.045], color: '#F59E0B' },
      ];

    case 'other_orbs':
      return [
        { pos: [1.15, 0.35, 0], size: [0.2, 0.2, 0.2], color: 'accent', emissive: true, anim: 'spin' },
        { pos: [1.15, 0.35, 0], size: [0.1, 0.1, 0.1], color: '#FFFFFF', emissive: true, anim: 'spin' },
        { pos: [-0.58, 0.1, 1.0], size: [0.2, 0.2, 0.2], color: 'primaryLight', emissive: true, anim: 'spin' },
        { pos: [-0.58, -0.15, -1.0], size: [0.2, 0.2, 0.2], color: 'secondaryLight', emissive: true, anim: 'spin' },
      ];

    default:
      return [];
  }
}

/**
 * Builds a high-craft multi-part Three.js PBR Group for any built-in procedural cosmetic.
 * Uses the exact same upgraded geometry language as Software 3D for consistent visuals.
 */
export function buildThreeCosmeticGroup(item: CosmeticItem, colors: CosmeticColors): THREE.Group {
  const group = new THREE.Group();
  group.name = `cosmetic:${item.id}`;
  group.userData.geometryKey = item.geometryKey;

  const boxes = getSoftwareCosmeticBoxes(item.geometryKey);
  const wingL = new THREE.Group();
  wingL.name = 'anim:wingL';
  const wingR = new THREE.Group();
  wingR.name = 'anim:wingR';
  const bobWrap = new THREE.Group();
  bobWrap.name = 'anim:bob';
  const spinWrap = new THREE.Group();
  spinWrap.name = 'anim:spinY';

  let hasWingL = false;
  let hasWingR = false;
  let hasBob = false;
  let hasSpin = false;

  for (const b of boxes) {
    const hex = resolveSoftwareColor(b.color, colors);
    const mat = makeStdMat(hex, b.emissive ? 0.18 : 0.42, b.emissive ? 0.35 : 0.28, {
      emissive: b.emissive ? hex : undefined,
      emissiveIntensity: b.emissive ? 0.72 : 0,
      opacity: b.opacity,
      doubleSide: b.opacity !== undefined && b.opacity < 1,
    });
    const mesh = addBox(
      b.anim === 'wingL' ? wingL : b.anim === 'wingR' ? wingR : b.anim === 'bob' ? bobWrap : b.anim === 'spin' ? spinWrap : group,
      b.size[0],
      b.size[1],
      b.size[2],
      b.pos[0],
      b.pos[1],
      b.pos[2],
      mat,
      b.rot?.[0] ?? 0,
      b.rot?.[1] ?? 0,
      b.rot?.[2] ?? 0
    );
    if (b.anim === 'pulse') mesh.name = 'anim:pulse';
    if (b.anim === 'wingL') hasWingL = true;
    if (b.anim === 'wingR') hasWingR = true;
    if (b.anim === 'bob') hasBob = true;
    if (b.anim === 'spin') hasSpin = true;
  }

  if (hasWingL) group.add(wingL);
  if (hasWingR) group.add(wingR);
  if (hasBob) group.add(bobWrap);
  if (hasSpin) group.add(spinWrap);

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
      if (child.userData.baseY === undefined) child.userData.baseY = child.position.y;
      child.position.y = child.userData.baseY + Math.sin(timeSec * 2.2) * 0.05;
    } else if (mode === 'wingL') {
      child.rotation.y = Math.sin(timeSec * 2.4 * speed) * (walking ? 0.22 : 0.1);
    } else if (mode === 'wingR') {
      child.rotation.y = -Math.sin(timeSec * 2.4 * speed) * (walking ? 0.22 : 0.1);
    } else if (mode === 'spinY') {
      child.rotation.y = timeSec * 1.1;
    } else if (mode === 'spinZ') {
      child.rotation.z = timeSec * 0.7;
    } else if (mode === 'pulse') {
      const s = 0.92 + Math.sin(timeSec * 5.2) * 0.11;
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
