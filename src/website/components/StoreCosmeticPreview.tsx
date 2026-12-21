import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Box, Crown, Glasses, Shield, Sparkles, User, Feather } from 'lucide-react';
import {
  animateCosmeticGroup,
  buildThreeCosmeticGroup,
  disposeThreeObject,
} from '../../components/clothes/proceduralCosmetics';
import { buildMcJsonModelGroup } from '../../utils/mcJsonModel';
import type { CosmeticGeometryKey, CosmeticItem } from '../../types/launcher';
import type { StoreProduct } from '../types';

interface StoreCosmeticPreviewProps {
  product: Pick<
    StoreProduct,
    | 'id'
    | 'name'
    | 'category'
    | 'geometryKey'
    | 'modelUrl'
    | 'modelFormat'
    | 'modelTextures'
    | 'imageUrl'
    | 'attachment'
    | 'primaryColor'
    | 'secondaryColor'
    | 'accentColor'
    | 'animated'
  >;
  interactive?: boolean;
  className?: string;
}

function getCategoryIcon(category: StoreProduct['category']) {
  switch (category) {
    case 'skins':
      return User;
    case 'capes':
      return Shield;
    case 'glasses':
      return Glasses;
    case 'hats':
      return Crown;
    case 'wings':
      return Feather;
    case 'back':
      return Box;
    default:
      return Sparkles;
  }
}

function buildMiniSkinPreview(primary: string, secondary: string, accent: string): THREE.Group {
  const group = new THREE.Group();
  const matBody = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.72, metalness: 0.08 });
  const matPrimary = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.78, metalness: 0.08 });
  const matAccent = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });

  // Head
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), matPrimary);
  head.position.set(0, 1.1, 0);
  group.add(head);

  // Visor / eyes accent
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.08), matAccent);
  visor.position.set(0, 1.12, 0.4);
  group.add(visor);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.2, 0.4), matBody);
  torso.position.set(0, 0.1, 0);
  group.add(torso);

  // Chest stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.85, 0.42), matAccent);
  stripe.position.set(0, 0.15, 0);
  group.add(stripe);

  // Arms
  const armGeom = new THREE.BoxGeometry(0.4, 1.15, 0.4);
  const armL = new THREE.Mesh(armGeom, matPrimary);
  armL.position.set(-0.62, 0.1, 0);
  const armR = new THREE.Mesh(armGeom, matPrimary);
  armR.position.set(0.62, 0.1, 0);
  group.add(armL, armR);

  // Legs
  const legGeom = new THREE.BoxGeometry(0.38, 1.1, 0.38);
  const legL = new THREE.Mesh(legGeom, matPrimary);
  legL.position.set(-0.21, -1.05, 0);
  const legR = new THREE.Mesh(legGeom, matPrimary);
  legR.position.set(0.21, -1.05, 0);
  group.add(legL, legR);

  return group;
}

function buildMiniCapePreview(
  primary: string,
  secondary: string,
  accent: string,
  textureUrl?: string
): THREE.Group {
  const group = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 102;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, primary);
    grad.addColorStop(0.55, secondary);
    grad.addColorStop(1, primary);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    // KOMA diamond crest
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(32, 26);
    ctx.lineTo(48, 50);
    ctx.lineTo(32, 74);
    ctx.lineTo(16, 50);
    ctx.closePath();
    ctx.fill();
  }
  const fallbackTex = new THREE.CanvasTexture(canvas);
  fallbackTex.magFilter = THREE.NearestFilter;
  fallbackTex.minFilter = THREE.NearestFilter;
  fallbackTex.colorSpace = THREE.SRGBColorSpace;

  const frontMat = new THREE.MeshStandardMaterial({
    map: fallbackTex,
    roughness: 0.7,
    metalness: 0.08,
  });
  const sideMat = new THREE.MeshStandardMaterial({
    color: secondary || primary,
    roughness: 0.78,
    metalness: 0.08,
  });

  if (textureUrl) {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(textureUrl, (loaded) => {
      loaded.magFilter = THREE.NearestFilter;
      loaded.minFilter = THREE.LinearFilter;
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.needsUpdate = true;
      frontMat.map = loaded;
      frontMat.needsUpdate = true;
      fallbackTex.dispose();
    });
  }

  const cape = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 1.6, 0.08),
    [sideMat, sideMat, sideMat, sideMat, frontMat, frontMat]
  );
  cape.rotation.x = 0.14;
  group.add(cape);
  return group;
}

/**
 * Interactive 3D preview component for KOMA Store product details modal and cards.
 * Supports GLB/GLTF models, procedural 3D cosmetics, skins, capes, and graceful fallback visuals.
 */
export function StoreCosmeticPreview({
  product,
  interactive = false,
  className = '',
}: StoreCosmeticPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fallbackMode, setFallbackMode] = useState(false);

  const showStaticImage = !interactive && Boolean(product.imageUrl);

  useEffect(() => {
    if (showStaticImage || !interactive) return;
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setFallbackMode(true);
      return;
    }

    const width = Math.max(container.clientWidth, 240);
    const height = Math.max(container.clientHeight, 240);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(1.9, 1.2, 3.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 1.4;
    controls.maxDistance = 7.5;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.6;

    scene.add(new THREE.AmbientLight('#e2e8f0', 0.9));
    const keyLight = new THREE.DirectionalLight('#f8fafc', 1.8);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#a855f7', 1.5);
    rimLight.position.set(-4, 2, -4);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(product.accentColor || '#c084fc', 1.8, 12);
    fillLight.position.set(0, -1.5, 2.5);
    scene.add(fillLight);

    // Subtle pedestal ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 0.98, 48),
      new THREE.MeshBasicMaterial({
        color: '#a855f7',
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.65;
    scene.add(ring);

    const holder = new THREE.Group();
    scene.add(holder);

    let activeModel: THREE.Group | null = null;
    let disposed = false;

    const fitAndCenter = (obj: THREE.Object3D, targetSize = 1.8) => {
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const scale = targetSize / maxDim;
      obj.scale.setScalar(scale);
      obj.position.sub(center.multiplyScalar(scale));
      // Keep pedestal visually underneath
      const fittedBox = new THREE.Box3().setFromObject(obj);
      ring.position.y = fittedBox.min.y - 0.18;
    };

    const loadProcedural = () => {
      let group: THREE.Group;
      if (product.category === 'skins' || product.geometryKey === 'skin_preset') {
        group = buildMiniSkinPreview(product.primaryColor, product.secondaryColor, product.accentColor);
      } else if (product.category === 'capes') {
        group = buildMiniCapePreview(
          product.primaryColor,
          product.secondaryColor,
          product.accentColor,
          product.imageUrl || undefined
        );
      } else {
        const fakeItem: CosmeticItem = {
          id: product.id,
          name: product.name,
          category:
            product.category === 'wings'
              ? 'back'
              : product.category === 'accessories'
                ? 'other'
                : (product.category as Exclude<CosmeticItem['category'], never>),
          description: '',
          geometryKey: (product.geometryKey || 'other_crystal') as CosmeticGeometryKey,
          attachment: product.attachment,
          primaryColor: product.primaryColor,
          secondaryColor: product.secondaryColor,
          accentColor: product.accentColor,
          supportsColor: true,
          animated: product.animated,
          defaultTransform: { posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0, scale: 1 },
          tags: [],
          addedAt: '',
        };
        group = buildThreeCosmeticGroup(fakeItem, {
          primary: product.primaryColor,
          secondary: product.secondaryColor,
          accent: product.accentColor,
        });
      }
      fitAndCenter(group, product.category === 'skins' ? 2.4 : 1.9);
      activeModel = group;
      holder.add(group);
    };

    const isMcJson =
      Boolean(product.modelUrl) &&
      (product.modelFormat === 'mcjson' || product.modelUrl.toLowerCase().endsWith('.json'));

    if (product.category === 'capes' && product.imageUrl) {
      // Show the actual .webp/.png cape texture crisply on the 3D cape slab
      loadProcedural();
    } else if (isMcJson) {
      buildMcJsonModelGroup(product.modelUrl, {
        modelTextures: product.modelTextures,
        primaryColor: product.primaryColor,
        secondaryColor: product.secondaryColor,
        accentColor: product.accentColor,
      })
        .then((group) => {
          if (disposed) {
            disposeThreeObject(group);
            return;
          }
          activeModel = group;
          fitAndCenter(activeModel, 2.15);
          holder.add(activeModel);
        })
        .catch(() => {
          if (disposed) return;
          loadProcedural();
        });
    } else if (product.modelUrl && (product.modelFormat === 'glb' || product.modelFormat === 'gltf')) {
      const loader = new GLTFLoader();
      loader.load(
        product.modelUrl,
        (gltf) => {
          if (disposed) return;
          activeModel = gltf.scene;
          fitAndCenter(activeModel, 2.0);
          holder.add(activeModel);
        },
        undefined,
        () => {
          if (disposed) return;
          loadProcedural();
        }
      );
    } else {
      loadProcedural();
    }

    const onResize = () => {
      if (!container || !renderer) return;
      const w = Math.max(container.clientWidth, 160);
      const h = Math.max(container.clientHeight, 160);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      if (disposed || !renderer) return;
      const elapsed = clock.getElapsedTime();
      if (activeModel) {
        animateCosmeticGroup(activeModel, elapsed, false);
      }
      controls.update();
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      controls.dispose();
      if (activeModel) disposeThreeObject(activeModel);
      disposeThreeObject(ring);
      renderer?.dispose();
    };
  }, [interactive, showStaticImage, product]);

  const Icon = getCategoryIcon(product.category);

  if (showStaticImage) {
    const isCape = product.category === 'capes';
    return (
      <div
        className={`relative overflow-hidden flex items-center justify-center ${className}`}
        style={{
          background: isCape
            ? `radial-gradient(circle at 50% 45%, ${product.secondaryColor}99 0%, ${product.primaryColor}40 42%, #09090D 85%)`
            : '#0D0B14',
        }}
      >
        <img
          src={product.imageUrl}
          alt={product.name}
          loading="lazy"
          className={isCape ? 'w-full h-full object-contain p-3 [image-rendering:pixelated]' : 'w-full h-full object-cover'}
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  if (interactive && !fallbackMode) {
    return (
      <div
        ref={containerRef}
        className={`relative overflow-hidden bg-[radial-gradient(circle_at_50%_40%,rgba(124,58,237,0.22),#09090D_72%)] ${className}`}
      />
    );
  }

  // Fast stylized visual card preview for store grid (avoids spinning up 24+ WebGL contexts simultaneously!)
  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center ${className}`}
      style={{
        background: `radial-gradient(circle at 50% 42%, ${product.secondaryColor}99 0%, ${product.primaryColor}55 38%, #09090D 82%)`,
      }}
    >
      <div
        className="absolute w-32 h-32 rounded-full blur-2xl opacity-50"
        style={{ backgroundColor: product.accentColor }}
      />
      <div
        className="relative w-20 h-20 rounded-2xl border border-white/15 flex items-center justify-center shadow-2xl backdrop-blur-sm transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3"
        style={{
          background: `linear-gradient(135deg, ${product.primaryColor}ee, ${product.secondaryColor}dd)`,
          boxShadow: `0 12px 36px -8px ${product.accentColor}80`,
        }}
      >
        <Icon className="w-9 h-9 text-white drop-shadow" />
      </div>
      <div
        className="absolute bottom-3 left-3 flex items-center gap-1.5"
      >
        <span
          className="w-2.5 h-2.5 rounded-full border border-white/25"
          style={{ backgroundColor: product.primaryColor }}
        />
        <span
          className="w-2.5 h-2.5 rounded-full border border-white/25"
          style={{ backgroundColor: product.secondaryColor }}
        />
        <span
          className="w-2.5 h-2.5 rounded-full border border-white/25"
          style={{ backgroundColor: product.accentColor }}
        />
      </div>
    </div>
  );
}
