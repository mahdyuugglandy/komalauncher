import React, { useEffect, useState } from 'react';
import { Layers, RotateCcw, Shirt, ZoomIn, ZoomOut } from 'lucide-react';
import type { SkinEntry } from '../types/launcher';

interface SkinViewer3DProps {
  skin: SkinEntry | null;
}

type FaceKey = 'front' | 'back' | 'right' | 'left' | 'top' | 'bottom';
type PartFaces = Record<FaceKey, string>;

interface ExtractedSkinTextures {
  head: PartFaces;
  hat: PartFaces;
  body: PartFaces;
  jacket: PartFaces;
  rightArm: PartFaces;
  rightSleeve: PartFaces;
  leftArm: PartFaces;
  leftSleeve: PartFaces;
  rightLeg: PartFaces;
  rightPants: PartFaces;
  leftLeg: PartFaces;
  leftPants: PartFaces;
  isLegacy64x32: boolean;
  detectedResolution: string;
}

function cropRegion(
  source: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  scale: number,
  flipX = false
): string {
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = false;
  if (flipX) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(
    source,
    sx * scale,
    sy * scale,
    sw * scale,
    sh * scale,
    0,
    0,
    outW,
    outH
  );
  return canvas.toDataURL('image/png');
}

function extractBoxFaces(
  img: HTMLImageElement,
  u: number,
  v: number,
  w: number,
  h: number,
  d: number,
  scale: number,
  mirror = false
): PartFaces {
  if (!mirror) {
    return {
      top: cropRegion(img, u + d, v, w, d, scale),
      bottom: cropRegion(img, u + d + w, v, w, d, scale),
      right: cropRegion(img, u, v + d, d, h, scale),
      front: cropRegion(img, u + d, v + d, w, h, scale),
      left: cropRegion(img, u + d + w, v + d, d, h, scale),
      back: cropRegion(img, u + 2 * d + w, v + d, w, h, scale),
    };
  }
  // Legacy 64x32 skins reuse the right limb mirrored horizontally for the left limb
  return {
    top: cropRegion(img, u + d, v, w, d, scale, true),
    bottom: cropRegion(img, u + d + w, v, w, d, scale, true),
    right: cropRegion(img, u + d + w, v + d, d, h, scale, true),
    front: cropRegion(img, u + d, v + d, w, h, scale, true),
    left: cropRegion(img, u, v + d, d, h, scale, true),
    back: cropRegion(img, u + 2 * d + w, v + d, w, h, scale, true),
  };
}

function emptyFaces(): PartFaces {
  return { front: '', back: '', right: '', left: '', top: '', bottom: '' };
}

function extractSkinTextures(img: HTMLImageElement, isSlim: boolean): ExtractedSkinTextures | null {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH) return null;

  const isLegacy = Math.abs(natW / natH - 2) < 0.05;
  const isModern = Math.abs(natW / natH - 1) < 0.05;
  if (!isLegacy && !isModern) return null;

  const scale = natW / 64;
  const armW = isSlim && !isLegacy ? 3 : 4;

  return {
    head: extractBoxFaces(img, 0, 0, 8, 8, 8, scale),
    hat: extractBoxFaces(img, 32, 0, 8, 8, 8, scale),
    body: extractBoxFaces(img, 16, 16, 8, 12, 4, scale),
    jacket: isLegacy ? emptyFaces() : extractBoxFaces(img, 16, 32, 8, 12, 4, scale),
    rightArm: extractBoxFaces(img, 40, 16, armW, 12, 4, scale),
    rightSleeve: isLegacy ? emptyFaces() : extractBoxFaces(img, 40, 32, armW, 12, 4, scale),
    leftArm: isLegacy
      ? extractBoxFaces(img, 40, 16, armW, 12, 4, scale, true)
      : extractBoxFaces(img, 32, 48, armW, 12, 4, scale),
    leftSleeve: isLegacy ? emptyFaces() : extractBoxFaces(img, 48, 48, armW, 12, 4, scale),
    rightLeg: extractBoxFaces(img, 0, 16, 4, 12, 4, scale),
    rightPants: isLegacy ? emptyFaces() : extractBoxFaces(img, 0, 32, 4, 12, 4, scale),
    leftLeg: isLegacy
      ? extractBoxFaces(img, 0, 16, 4, 12, 4, scale, true)
      : extractBoxFaces(img, 16, 48, 4, 12, 4, scale),
    leftPants: isLegacy ? emptyFaces() : extractBoxFaces(img, 0, 48, 4, 12, 4, scale),
    isLegacy64x32: isLegacy,
    detectedResolution: `${natW}×${natH}`,
  };
}

interface BoxProps {
  x: number;
  y: number;
  w: number;
  h: number;
  d: number;
  textures?: PartFaces;
  colors?: Partial<Record<FaceKey, string>>;
  isOverlay?: boolean;
  children?: React.ReactNode;
}

function SkinBox({ x, y, w, h, d, textures, colors, isOverlay = false, children }: BoxProps) {
  const halfW = w / 2;
  const halfH = h / 2;
  const halfD = d / 2;

  const renderFace = (face: FaceKey, fw: number, fh: number, left: number, top: number, transform: string) => {
    const src = textures?.[face];
    const bg = colors?.[face];
    if (textures && !src) return null;

    return (
      <div
        key={face}
        className={`skin-face ${isOverlay ? 'pointer-events-none' : ''}`}
        style={{
          width: fw,
          height: fh,
          left,
          top,
          transform,
          backgroundColor: textures ? undefined : bg,
          boxShadow: textures ? 'none' : 'inset 0 0 0 0.5px rgba(0, 0, 0, 0.14)',
        }}
      >
        {src && (
          <img
            src={src}
            alt=""
            draggable={false}
            className="w-full h-full block select-none"
            style={{ imageRendering: 'pixelated' }}
          />
        )}
        {face === 'front' && children}
      </div>
    );
  };

  return (
    <div
      className="skin-part"
      style={{
        left: x,
        top: y,
        width: w,
        height: h,
      }}
    >
      {renderFace('front', w, h, 0, 0, `translateZ(${halfD}px)`)}
      {renderFace('back', w, h, 0, 0, `rotateY(180deg) translateZ(${halfD}px)`)}
      {renderFace('right', d, h, halfW - halfD, 0, `rotateY(-90deg) translateZ(${halfW}px)`)}
      {renderFace('left', d, h, halfW - halfD, 0, `rotateY(90deg) translateZ(${halfW}px)`)}
      {renderFace('top', w, d, 0, halfH - halfD, `rotateX(90deg) translateZ(${halfH}px)`)}
      {renderFace('bottom', w, d, 0, halfH - halfD, `rotateX(-90deg) translateZ(${halfH}px)`)}
    </div>
  );
}

export function SkinViewer3D({ skin }: SkinViewer3DProps) {
  const [rotY, setRotY] = useState(-24);
  const [rotX, setRotX] = useState(-8);
  const [zoom, setZoom] = useState(1);
  const [showOverlay, setShowOverlay] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [lastPos, setLastPos] = useState({ x: 0, y: 0 });
  const [textures, setTextures] = useState<ExtractedSkinTextures | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!skin?.imageDataUrl) {
      setTextures(null);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const extracted = extractSkinTextures(img, skin.model === 'Slim');
      if (!extracted) {
        setTextures(null);
        setLoadError(
          `Unsupported texture dimensions (${img.naturalWidth}×${img.naturalHeight}). Use a 64×64, 64×32, or HD square PNG.`
        );
        return;
      }
      setLoadError(null);
      setTextures(extracted);
    };
    img.onerror = () => {
      if (cancelled) return;
      setTextures(null);
      setLoadError('Could not load skin PNG texture.');
    };
    img.src = skin.imageDataUrl;

    return () => {
      cancelled = true;
    };
  }, [skin?.imageDataUrl, skin?.model]);

  if (!skin) {
    return (
      <div className="select-none flex flex-col items-center justify-center w-full h-[360px] rounded-xl bg-gradient-to-b from-[#161426] to-[#0A0A10] border border-white/10 text-center px-6 gap-2.5">
        <div className="w-12 h-12 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-slate-400">
          <Shirt className="w-6 h-6" />
        </div>
        <div className="text-sm font-semibold text-white">No Skin Equipped</div>
        <p className="text-xs text-slate-400 max-w-xs">
          Import a Minecraft skin PNG (64×64, 64×32, or HD) or create a custom preset to preview it in 3D.
        </p>
      </div>
    );
  }

  // Exact Minecraft proportions scaled by 6px per texture pixel
  const px = 6;
  const isSlim = skin.model === 'Slim' && !(textures?.isLegacy64x32);
  const armW = (isSlim ? 3 : 4) * px; // 18 or 24
  const bodyW = 8 * px; // 48
  const headSize = 8 * px; // 48
  const limbH = 12 * px; // 72
  const depth = 4 * px; // 24
  const legW = 4 * px; // 24

  // Rig bounding dimensions centered horizontally
  const rigW = bodyW + armW * 2;
  const rigH = headSize + limbH * 2;
  const centerX = rigW / 2;
  const bodyX = centerX - bodyW / 2;
  const headX = centerX - headSize / 2;
  const rightArmX = bodyX - armW; // character's right arm (viewer left)
  const leftArmX = bodyX + bodyW; // character's left arm (viewer right)
  const rightLegX = bodyX; // character's right leg (viewer left)
  const leftLegX = bodyX + legW; // character's left leg (viewer right)

  // Slight outer layer inflation matching Minecraft Java Edition
  const hatPad = 3.2;
  const layerPad = 1.8;

  const handlePointerDown = (e: React.PointerEvent) => {
    setDragging(true);
    setLastPos({ x: e.clientX, y: e.clientY });
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastPos.x;
    const dy = e.clientY - lastPos.y;
    setRotY((prev) => prev + dx * 0.75);
    setRotX((prev) => Math.max(-75, Math.min(75, prev - dy * 0.55)));
    setLastPos({ x: e.clientX, y: e.clientY });
  };

  const handlePointerUp = () => setDragging(false);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setZoom((prev) => Math.max(0.65, Math.min(1.65, Number((prev - e.deltaY * 0.001).toFixed(2)))));
  };

  return (
    <div
      className="skin-scene select-none flex flex-col items-center justify-center w-full h-[360px] rounded-xl bg-gradient-to-b from-[#161426] to-[#0A0A10] border border-white/10 cursor-grab active:cursor-grabbing relative overflow-hidden touch-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onWheel={handleWheel}
    >
      {loadError ? (
        <div className="flex flex-col items-center gap-2 text-center px-6 pointer-events-none">
          <div className="text-xs font-semibold text-red-400">{loadError}</div>
        </div>
      ) : (
        <div
          className="skin-rig pointer-events-none"
          style={{
            width: rigW,
            height: rigH,
            transform: `scale(${zoom}) rotateX(${rotX}deg) rotateY(${rotY}deg)`,
            transition: dragging ? 'none' : 'transform 0.18s ease-out',
          }}
        >
          {/* Head */}
          <SkinBox
            x={headX}
            y={0}
            w={headSize}
            h={headSize}
            d={headSize}
            textures={textures?.head}
            colors={
              textures
                ? undefined
                : {
                    front: skin.primaryColor,
                    back: skin.primaryColor,
                    right: skin.secondaryColor,
                    left: skin.secondaryColor,
                    top: skin.secondaryColor,
                    bottom: skin.primaryColor,
                  }
            }
          >
            {!textures && (
              <div className="w-full h-full flex flex-col justify-center items-center">
                <div className="w-full h-3 mt-1" style={{ backgroundColor: skin.secondaryColor }} />
                <div className="flex items-center justify-center gap-2 mt-1">
                  <div className="w-2.5 h-2" style={{ backgroundColor: skin.accentColor }} />
                  <div className="w-2.5 h-2" style={{ backgroundColor: skin.accentColor }} />
                </div>
                <div className="w-5 h-2 mt-2 rounded-xs bg-[#D8B4A0]/80" />
              </div>
            )}
          </SkinBox>

          {/* Hat Overlay */}
          {textures && showOverlay && (
            <SkinBox
              x={headX - hatPad}
              y={-hatPad}
              w={headSize + hatPad * 2}
              h={headSize + hatPad * 2}
              d={headSize + hatPad * 2}
              textures={textures.hat}
              isOverlay
            />
          )}

          {/* Torso */}
          <SkinBox
            x={bodyX}
            y={headSize}
            w={bodyW}
            h={limbH}
            d={depth}
            textures={textures?.body}
            colors={
              textures
                ? undefined
                : {
                    front: skin.primaryColor,
                    back: skin.secondaryColor,
                    right: skin.secondaryColor,
                    left: skin.secondaryColor,
                    top: skin.secondaryColor,
                    bottom: skin.primaryColor,
                  }
            }
          >
            {!textures && (
              <div className="w-full h-full flex flex-col items-center justify-start pt-3">
                <div className="w-4 h-10" style={{ backgroundColor: skin.accentColor, opacity: 0.9 }} />
                <div className="w-full h-2 mt-2" style={{ backgroundColor: skin.secondaryColor }} />
              </div>
            )}
          </SkinBox>

          {/* Jacket Overlay */}
          {textures && showOverlay && !textures.isLegacy64x32 && (
            <SkinBox
              x={bodyX - layerPad}
              y={headSize - layerPad}
              w={bodyW + layerPad * 2}
              h={limbH + layerPad * 2}
              d={depth + layerPad * 2}
              textures={textures.jacket}
              isOverlay
            />
          )}

          {/* Character Right Arm (Viewer Left) */}
          <SkinBox
            x={rightArmX}
            y={headSize}
            w={armW}
            h={limbH}
            d={depth}
            textures={textures?.rightArm}
            colors={
              textures
                ? undefined
                : {
                    front: skin.secondaryColor,
                    back: skin.primaryColor,
                    right: skin.primaryColor,
                    left: skin.secondaryColor,
                    top: skin.accentColor,
                    bottom: '#D8B4A0',
                  }
            }
          />
          {textures && showOverlay && !textures.isLegacy64x32 && (
            <SkinBox
              x={rightArmX - layerPad}
              y={headSize - layerPad}
              w={armW + layerPad * 2}
              h={limbH + layerPad * 2}
              d={depth + layerPad * 2}
              textures={textures.rightSleeve}
              isOverlay
            />
          )}

          {/* Character Left Arm (Viewer Right) */}
          <SkinBox
            x={leftArmX}
            y={headSize}
            w={armW}
            h={limbH}
            d={depth}
            textures={textures?.leftArm}
            colors={
              textures
                ? undefined
                : {
                    front: skin.secondaryColor,
                    back: skin.primaryColor,
                    right: skin.secondaryColor,
                    left: skin.primaryColor,
                    top: skin.accentColor,
                    bottom: '#D8B4A0',
                  }
            }
          />
          {textures && showOverlay && !textures.isLegacy64x32 && (
            <SkinBox
              x={leftArmX - layerPad}
              y={headSize - layerPad}
              w={armW + layerPad * 2}
              h={limbH + layerPad * 2}
              d={depth + layerPad * 2}
              textures={textures.leftSleeve}
              isOverlay
            />
          )}

          {/* Character Right Leg (Viewer Left) */}
          <SkinBox
            x={rightLegX}
            y={headSize + limbH}
            w={legW}
            h={limbH}
            d={depth}
            textures={textures?.rightLeg}
            colors={
              textures
                ? undefined
                : {
                    front: skin.primaryColor,
                    back: skin.primaryColor,
                    right: skin.secondaryColor,
                    left: skin.secondaryColor,
                    top: skin.secondaryColor,
                    bottom: skin.secondaryColor,
                  }
            }
          />
          {textures && showOverlay && !textures.isLegacy64x32 && (
            <SkinBox
              x={rightLegX - layerPad}
              y={headSize + limbH - layerPad}
              w={legW + layerPad * 2}
              h={limbH + layerPad * 2}
              d={depth + layerPad * 2}
              textures={textures.rightPants}
              isOverlay
            />
          )}

          {/* Character Left Leg (Viewer Right) */}
          <SkinBox
            x={leftLegX}
            y={headSize + limbH}
            w={legW}
            h={limbH}
            d={depth}
            textures={textures?.leftLeg}
            colors={
              textures
                ? undefined
                : {
                    front: skin.primaryColor,
                    back: skin.primaryColor,
                    right: skin.secondaryColor,
                    left: skin.secondaryColor,
                    top: skin.secondaryColor,
                    bottom: skin.secondaryColor,
                  }
            }
          />
          {textures && showOverlay && !textures.isLegacy64x32 && (
            <SkinBox
              x={leftLegX - layerPad}
              y={headSize + limbH - layerPad}
              w={legW + layerPad * 2}
              h={limbH + layerPad * 2}
              d={depth + layerPad * 2}
              textures={textures.leftPants}
              isOverlay
            />
          )}
        </div>
      )}

      {/* Top badge for resolution/format */}
      {textures && (
        <div className="absolute top-3 start-3 px-2 py-0.5 rounded bg-black/50 border border-white/10 text-[10px] font-mono text-slate-300 pointer-events-none">
          {textures.detectedResolution} · {textures.isLegacy64x32 ? 'Legacy' : skin.model}
        </div>
      )}

      {/* Controls Bar */}
      <div
        className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2 text-[11px] text-slate-400"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <span className="truncate hidden sm:inline">Drag to rotate · Scroll to zoom</span>
        <div className="flex items-center gap-1 ms-auto">
          {textures && (
            <button
              type="button"
              onClick={() => setShowOverlay((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] cursor-pointer transition-colors ${
                showOverlay
                  ? 'bg-purple-500/20 border-purple-500/50 text-purple-200'
                  : 'bg-black/40 border-white/10 text-slate-400 hover:text-white'
              }`}
              title="Toggle outer skin layer (hat, jacket, sleeves, pants)"
            >
              <Layers className="w-3 h-3" />
              <span>Layer</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
            className="p-1 rounded-md bg-black/40 border border-white/10 text-slate-300 hover:text-white cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.65, Number((z + 0.15).toFixed(2))))}
            className="p-1 rounded-md bg-black/40 border border-white/10 text-slate-300 hover:text-white cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setRotY(-24);
              setRotX(-8);
              setZoom(1);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/40 border border-white/10 text-slate-300 hover:text-white cursor-pointer"
            title="Reset view"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
}
