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
import { readDesktopCosmeticAsset } from '../../services/desktopBridge';
import {
  extractPixelBuffer,
  loadImageAsync,
  resolveSkinAtlas,
  type SkinAtlasResult,
} from './skinTextures';
import {
  animateCosmeticGroup,
  buildThreeCosmeticGroup,
  disposeThreeObject,
} from './proceduralCosmetics';
import {
  renderSoftwareZBufferFrame,
  SoftwareZBuffer,
} from './softwareRenderer3D';
import {
  buildMcJsonModelGroup,
  fetchParsedMcJsonModel,
  type MinecraftJsonModel,
} from '../../utils/mcJsonModel';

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

// Software 3D rendering is powered by the exact per-pixel Z-buffer in ./softwareRenderer3D.ts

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

  // Parse custom_mcjson models once so BOTH WebGL and Software 3D can render all 700 store cosmetics
  const [mcJsonModels, setMcJsonModels] = useState<Map<string, MinecraftJsonModel>>(() => new Map());
  useEffect(() => {
    let alive = true;
    const pending = equippedList.filter(({ item }) => {
      const isMcJson =
        (item.geometryKey === 'custom_mcjson' ||
          item.modelFormat === 'mcjson' ||
          (item.modelUrl || '').toLowerCase().endsWith('.json')) &&
        Boolean(item.modelDataUrl || item.modelUrl);
      return isMcJson;
    });
    if (pending.length === 0) return;

    Promise.all(
      pending.map(async ({ item }) => {
        const disk = readDesktopCosmeticAsset(item.id);
        const candidates = [disk, item.modelDataUrl, item.modelUrl].filter(
          (u): u is string => Boolean(u && u.trim())
        );
        for (const src of candidates) {
          try {
            const parsed = await fetchParsedMcJsonModel(src);
            return { id: item.id, model: parsed };
          } catch {
            // Try next fallback source (e.g. remote URL if cached blob was not JSON)
          }
        }
        return null;
      })
    ).then((results) => {
      if (!alive) return;
      let changed = false;
      setMcJsonModels((prev) => {
        const next = new Map(prev);
        for (const r of results) {
          if (r && next.get(r.id) !== r.model) {
            next.set(r.id, r.model);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });

    return () => {
      alive = false;
    };
  }, [equippedList]);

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

  // Resolve cape canvas strictly from real texture sources (disk cache -> data URL -> remote URL)
  // Never substitute a fake procedural rug pattern for a store cosmetic that failed to load.
  const [capeCanvas, setCapeCanvas] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let alive = true;
    const cachedDiskCape = profile.capeId ? readDesktopCosmeticAsset(profile.capeId) : null;
    const customUrl =
      previewCapeDataUrl ||
      cachedDiskCape ||
      profile.capeTextureDataUrl ||
      activeCapeItem?.textureDataUrl ||
      (activeCapeItem?.category === 'capes' ? activeCapeItem.modelUrl : undefined);
    const clearCapeWithWarning = (message: string | null) => {
      setCapeCanvas(null);
      if (message) {
        setModelWarning(message);
      } else {
        setModelWarning((prev) =>
          prev && prev.startsWith('Cape texture unavailable') ? null : prev
        );
      }
    };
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
          setModelWarning((prev) =>
            prev && prev.startsWith('Cape texture unavailable') ? null : prev
          );
        })
        .catch(() => {
          if (!alive) return;
          clearCapeWithWarning('Cape texture unavailable — re-sync after publishing it in the Store.');
        });
      return () => {
        alive = false;
      };
    }
    if (profile.capeId || activeCapeItem) {
      clearCapeWithWarning('Cape texture unavailable — publish the cosmetic in KOMA Store, then click Sync Store.');
    } else {
      clearCapeWithWarning(null);
    }
    return () => {
      alive = false;
    };
  }, [activeCapeItem, profile.capeId, profile.capeColor, profile.capeTextureDataUrl, previewCapeDataUrl]);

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
      [sideMat, sideMat, sideMat, sideMat, sideMat, faceMat]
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

    const hasCapeMesh = rig.capePivot.children.length > 0;
    const getParentPivot = (att: CosmeticItem['attachment']): { parent: THREE.Group; offset: [number, number, number] } => {
      switch (att) {
        case 'head':
          return { parent: rig.headPivot, offset: [0, 0.82, 0] };
        case 'face':
          return { parent: rig.headPivot, offset: [0, 0.41, 0.455] };
        case 'back':
          return { parent: rig.bodyPivot, offset: [0, 0.28, hasCapeMesh ? -0.35 : -0.24] };
        case 'rightShoulder':
          return { parent: rig.bodyPivot, offset: [-0.64, 0.78, 0] };
        case 'leftShoulder':
          return { parent: rig.bodyPivot, offset: [0.64, 0.78, 0] };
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

      const isMcJson =
        (item.geometryKey === 'custom_mcjson' ||
          item.modelFormat === 'mcjson' ||
          (item.modelUrl || '').toLowerCase().endsWith('.json')) &&
        Boolean(item.modelUrl || item.modelDataUrl);

      if (isMcJson) {
        const sourceUrl = item.modelDataUrl || item.modelUrl || '';
        buildMcJsonModelGroup(sourceUrl, {
          modelTextures: item.modelTextures,
          primaryColor: eq.primaryColor || item.primaryColor,
          secondaryColor: eq.secondaryColor || item.secondaryColor,
          accentColor: eq.accentColor || item.accentColor,
        })
          .then((modelRoot) => {
            if (cancelled || !rig.cosmeticGroups.has(item.id)) {
              disposeThreeObject(modelRoot);
              return;
            }
            const box = new THREE.Box3().setFromObject(modelRoot);
            const size = new THREE.Vector3();
            box.getSize(size);
            const center = new THREE.Vector3();
            box.getCenter(center);
            const maxDim = Math.max(size.x, size.y, size.z, 0.001);
            const normScale = (item.attachment === 'back' ? 1.85 : 0.95) / maxDim;
            modelRoot.scale.setScalar(normScale);
            modelRoot.position.sub(center.multiplyScalar(normScale));
            modelRoot.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
              }
            });
            inner.add(modelRoot);
          })
          .catch(() => {
            if (!cancelled) {
              setModelWarning(`Could not load Minecraft JSON model "${item.name}".`);
            }
          });
      } else if (item.geometryKey === 'custom_glb' && (item.modelDataUrl || item.modelUrl)) {
        gltfLoader.load(
          item.modelDataUrl || item.modelUrl || '',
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
  }, [engineMode, equippedList, capeCanvas]);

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

    const fb = new SoftwareZBuffer();

    const syncSize = () => {
      const rawW = Math.max(200, container.clientWidth || 640);
      const rawH = Math.max(200, container.clientHeight || 480);
      const scale = Math.min(1, 420 / rawW, 320 / rawH);
      const cw = Math.max(160, Math.round(rawW * scale));
      const ch = Math.max(160, Math.round(rawH * scale));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);

    const skinPixels = skinAtlas ? extractPixelBuffer(skinAtlas.canvas) : null;
    const capePixels = capeCanvas ? extractPixelBuffer(capeCanvas) : null;
    const capeBaseColor = profile.capeColor || activeCapeItem?.primaryColor || '#1E1033';

    let rafId = 0;
    let lastDraw = 0;
    let firstFrame = true;
    const start = performance.now();
    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const s = swStateRef.current;
      const dyaw = s.targetYaw - s.yaw;
      const dpitch = s.targetPitch - s.pitch;
      const activeMotion =
        firstFrame ||
        s.dragging ||
        walkingRef.current ||
        Math.abs(dyaw) > 0.002 ||
        Math.abs(dpitch) > 0.002;
      // Full speed while dragging/walking; calm ~24fps breathing when idle so UI stays super snappy
      const minInterval = activeMotion ? 16 : 42;
      if (now - lastDraw < minInterval) return;
      lastDraw = now;
      firstFrame = false;

      s.yaw += dyaw * 0.22;
      s.pitch += dpitch * 0.22;
      renderSoftwareZBufferFrame(ctx, fb, canvas.width, canvas.height, {
        atlas: skinAtlas,
        skinPixels,
        capePixels,
        capeBaseColor,
        skinModel: profile.skinModel || skin?.model || 'Classic',
        showOverlay: showOverlayRef.current,
        equippedList,
        mcJsonModels,
        yaw: s.yaw,
        pitch: s.pitch,
        distance: s.distance,
        timeSec: (now - start) / 1000,
        walking: walkingRef.current,
      });
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [engineMode, skinAtlas, capeCanvas, profile.skinModel, profile.capeColor, activeCapeItem?.primaryColor, skin?.model, equippedList, mcJsonModels]);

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
            className="w-full h-full block [image-rendering:pixelated]"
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
