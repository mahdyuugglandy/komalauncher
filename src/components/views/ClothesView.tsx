import React, { useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  Cloud,
  CloudOff,
  Crown,
  Glasses,
  HardDrive,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  Shirt,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  fetchPublicStoreCatalog,
  fetchServerCosmeticsByUuid,
  resolveCatalogAssetUrl,
} from '../../services/cosmeticsSync';
import {
  isDesktopCosmeticCacheAvailable,
  readDesktopCosmeticAsset,
  syncDesktopCosmeticAssets,
} from '../../services/desktopBridge';
import { useLauncher } from '../../context/LauncherContext';
import type {
  CosmeticAttachment,
  CosmeticCategory,
  CosmeticItem,
  CosmeticTransform,
} from '../../types/launcher';
import {
  CLOTHES_CATEGORIES,
  COLOR_SWATCHES,
  DEFAULT_TRANSFORM,
  findCosmeticById,
  getCosmeticsForCategory,
} from '../../data/cosmeticsCatalog';
import { KomaCharacterViewer3D } from '../clothes/KomaCharacterViewer3D';

const CATEGORY_ICONS: Record<CosmeticCategory, React.FC<{ className?: string }>> = {
  skin: User,
  capes: Shield,
  glasses: Glasses,
  hats: Crown,
  back: Shirt,
  other: Sparkles,
};

const ATTACHMENT_OPTIONS: Array<{ value: CosmeticAttachment; label: string }> = [
  { value: 'head', label: 'Head (Top)' },
  { value: 'face', label: 'Face (Eyes)' },
  { value: 'body', label: 'Body (Torso)' },
  { value: 'back', label: 'Back' },
  { value: 'rightShoulder', label: 'Right Shoulder' },
  { value: 'leftShoulder', label: 'Left Shoulder' },
  { value: 'world', label: 'Orbit / Floating' },
];

const MAX_MODEL_BYTES = 4 * 1024 * 1024; // 4 MB limit for safe local persistence
const MAX_TEXTURE_BYTES = 2 * 1024 * 1024; // 2 MB PNG limit

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono text-slate-200 tabular-nums">
          {value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 rounded-lg appearance-none bg-white/[0.1] accent-purple-500 cursor-pointer"
      />
    </div>
  );
}

export function ClothesView() {
  const {
    skins,
    activeSkin,
    setActiveSkin,
    addSkin,
    deleteSkin,
    activeAccount,
    cosmeticProfile,
    cosmeticSaving,
    setSkinModel,
    equipCosmetic,
    unequipCosmetic,
    updateEquippedCosmetic,
    setActiveCape,
    setCustomCapeTexture,
    addCustomCosmeticAsset,
    upsertSyncedCosmetic,
    pruneSyncedCosmetics,
    removeCustomCosmeticAsset,
    saveCosmeticProfileChanges,
    settings,
    notify,
  } = useLauncher();

  const isFa = settings.language === 'fa';
  const [category, setCategory] = useState<CosmeticCategory>('skin');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'builtin' | 'custom'>('all');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [syncingStore, setSyncingStore] = useState(false);

  const handleSyncFromStore = async () => {
    const uuid = cosmeticProfile.playerUuid;
    if (!uuid) {
      notify('No Active UUID', isFa ? 'ابتدا حساب ماینکرفت خود را انتخاب کنید.' : 'Select a Minecraft account first.', 'warning');
      return;
    }
    setSyncingStore(true);
    try {
      const res = await fetchServerCosmeticsByUuid(uuid);
      if (!res.ok || !res.data) {
        notify(
          'Sync Failed',
          res.error || (isFa ? 'ارتباط با سرور KOMA Store یا Appwrite برقرار نشد.' : 'Could not reach KOMA Store or Appwrite.'),
          'error'
        );
        return;
      }
      if (!res.data.verified) {
        notify(
          isFa ? 'آیتمی یافت نشد' : 'No Synced Cosmetics',
          res.source === 'appwrite-profile'
            ? isFa
              ? 'پروفایل ابری در Appwrite بررسی شد، اما هنوز آیتم تجهیزشده‌ای برای این UUID ثبت نشده است.'
              : 'Checked Appwrite cloud profile, but no equipped cosmetics were found for this UUID yet.'
            : isFa
              ? 'نشست فعالی برای این UUID روی حساب KOMA ثبت نشده است. با حساب KOMA وارد شوید یا از Store همگام‌سازی کنید.'
              : 'No active KOMA game session found for this UUID. Sign in with your KOMA account to sync Store items.',
          'warning'
        );
        return;
      }
      const equippedEntries = Object.entries(res.data.equipped || {});
      const keepIdsSet = new Set<string>(res.data.ownedProductIds || []);
      for (const [, item] of equippedEntries) {
        const itemId = item.itemId || item.productId;
        if (itemId) keepIdsSet.add(itemId);
      }
      const keepIds = Array.from(keepIdsSet);

      // Sync local launcher disk cache: download ALL owned items ONCE, skip existing, delete removed items!
      const catalogMap = await fetchPublicStoreCatalog();
      let cacheSummary: { downloaded: number; skipped: number; removed: number; failed: number } | null = null;
      if (isDesktopCosmeticCacheAvailable()) {
        const cachePayload = keepIds.map((id) => {
          const matchedEntry = equippedEntries.find(([, v]) => (v.itemId || v.productId) === id)?.[1];
          const catalogEntry = catalogMap.get(id);
          const url =
            matchedEntry?.modelUrl ||
            resolveCatalogAssetUrl(catalogEntry?.modelUrl || catalogEntry?.imageUrl);
          return { productId: id, url };
        });
        const syncRes = syncDesktopCosmeticAssets(cachePayload);
        if (syncRes && syncRes.ok) {
          cacheSummary = {
            downloaded: syncRes.downloaded,
            skipped: syncRes.skipped,
            removed: syncRes.removed,
            failed: syncRes.failed,
          };
        }
      }

      // Remove any previously synced Store items that are no longer in player's inventory
      pruneSyncedCosmetics(keepIds);

      // Register any owned (but currently unequipped) items so they appear in Owned Cosmetics offline
      for (const id of keepIds) {
        const alreadyEquipped = equippedEntries.some(([, v]) => (v.itemId || v.productId) === id);
        if (alreadyEquipped) continue;
        const meta = catalogMap.get(id);
        if (!meta) continue;
        const cat =
          meta.category === 'capes' ||
          meta.category === 'glasses' ||
          meta.category === 'hats' ||
          meta.category === 'back' ||
          meta.category === 'other'
            ? meta.category
            : meta.category === 'wings'
              ? 'back'
              : 'other';
        const localDataUrl = readDesktopCosmeticAsset(id);
        const resolvedUrl = resolveCatalogAssetUrl(meta.modelUrl || meta.imageUrl);
        upsertSyncedCosmetic({
          id,
          name: meta.name || id,
          category: cat,
          description: 'Synced from KOMA Store',
          geometryKey:
            cat === 'capes'
              ? 'cape_plain'
              : meta.modelFormat === 'mcjson'
                ? 'custom_mcjson'
                : 'custom_glb',
          attachment:
            meta.attachment === 'head' ||
            meta.attachment === 'face' ||
            meta.attachment === 'body' ||
            meta.attachment === 'back' ||
            meta.attachment === 'rightShoulder' ||
            meta.attachment === 'leftShoulder' ||
            meta.attachment === 'world'
              ? meta.attachment
              : cat === 'glasses'
                ? 'face'
                : cat === 'hats'
                  ? 'head'
                  : 'back',
          primaryColor: meta.primaryColor || '#7C3AED',
          secondaryColor: meta.secondaryColor || '#1E1B2E',
          accentColor: meta.accentColor || '#A855F7',
          supportsColor: true,
          animated: meta.animated,
          custom: false,
          privateAsset: false,
          modelUrl: resolvedUrl,
          textureDataUrl: cat === 'capes' ? localDataUrl || resolvedUrl : undefined,
          modelDataUrl: cat !== 'capes' ? localDataUrl || undefined : undefined,
          modelFormat:
            meta.modelFormat === 'mcjson' || meta.modelFormat === 'gltf' || meta.modelFormat === 'glb'
              ? meta.modelFormat
              : undefined,
          defaultTransform: { ...DEFAULT_TRANSFORM },
          tags: ['store', 'synced'],
          addedAt: new Date().toISOString().slice(0, 10),
        });
      }

      let applied = 0;
      for (const [slot, item] of equippedEntries) {
        const itemId = item.itemId || item.productId;
        if (!itemId) continue;
        // Prefer local disk cached data URL so reopening the launcher never re-downloads!
        const localDataUrl = readDesktopCosmeticAsset(itemId);
        if (slot === 'capes') {
          const prev = findCosmeticById(itemId, cosmeticProfile.customAssets);
          const syncedCape: CosmeticItem = {
            ...(prev || {}),
            id: itemId,
            name: item.name || prev?.name || itemId,
            category: 'capes',
            description: prev?.description || 'Synced from KOMA Store',
            geometryKey: 'cape_plain',
            attachment: 'back',
            primaryColor: item.primaryColor || prev?.primaryColor || '#7C3AED',
            secondaryColor: item.secondaryColor || prev?.secondaryColor || '#0A2540',
            accentColor: item.accentColor || prev?.accentColor || '#A855F7',
            supportsColor: true,
            animated: item.animated ?? prev?.animated,
            custom: false,
            privateAsset: false,
            modelUrl: item.modelUrl || prev?.modelUrl,
            textureDataUrl: localDataUrl || prev?.textureDataUrl || item.modelUrl,
            defaultTransform: prev?.defaultTransform || { ...DEFAULT_TRANSFORM },
            tags: ['store', 'synced'],
            addedAt: prev?.addedAt || new Date().toISOString().slice(0, 10),
          };
          upsertSyncedCosmetic(syncedCape);
          setActiveCape(itemId, syncedCape.primaryColor);
          applied++;
        } else if (slot === 'glasses' || slot === 'hats' || slot === 'back' || slot === 'other') {
          const prev = findCosmeticById(itemId, cosmeticProfile.customAssets);
          const fmt =
            item.modelFormat === 'mcjson' || item.modelFormat === 'gltf' || item.modelFormat === 'glb'
              ? item.modelFormat
              : prev?.modelFormat;
          const validAttachment: CosmeticAttachment =
            item.attachment === 'head' ||
            item.attachment === 'face' ||
            item.attachment === 'body' ||
            item.attachment === 'back' ||
            item.attachment === 'rightShoulder' ||
            item.attachment === 'leftShoulder' ||
            item.attachment === 'world'
              ? item.attachment
              : prev?.attachment || (slot === 'glasses' ? 'face' : slot === 'hats' ? 'head' : 'back');
          const syncedItem: CosmeticItem = {
            ...(prev || {}),
            id: itemId,
            name: item.name || prev?.name || itemId,
            category: slot,
            description: prev?.description || 'Synced from KOMA Store',
            geometryKey: fmt === 'mcjson' ? 'custom_mcjson' : prev?.geometryKey || 'custom_glb',
            attachment: validAttachment,
            primaryColor: item.primaryColor || prev?.primaryColor || '#7C3AED',
            secondaryColor: item.secondaryColor || prev?.secondaryColor || '#1E1B2E',
            accentColor: item.accentColor || prev?.accentColor || '#A855F7',
            supportsColor: true,
            animated: item.animated ?? prev?.animated,
            custom: false,
            privateAsset: false,
            modelUrl: item.modelUrl || prev?.modelUrl,
            modelDataUrl: localDataUrl || prev?.modelDataUrl,
            modelFormat: fmt,
            modelTextures: item.modelTextures || prev?.modelTextures,
            defaultTransform: prev?.defaultTransform || { ...DEFAULT_TRANSFORM },
            tags: ['store', 'synced'],
            addedAt: prev?.addedAt || new Date().toISOString().slice(0, 10),
          };
          upsertSyncedCosmetic(syncedItem);
          equipCosmetic(syncedItem);
          applied++;
        }
      }
      const cacheNoteFa = cacheSummary
        ? ` (دانلود جدید: ${cacheSummary.downloaded}، کش محلی: ${cacheSummary.skipped}${cacheSummary.removed > 0 ? `، حذف‌شده: ${cacheSummary.removed}` : ''})`
        : '';
      const cacheNoteEn = cacheSummary
        ? ` (downloaded: ${cacheSummary.downloaded}, cached: ${cacheSummary.skipped}${cacheSummary.removed > 0 ? `, removed: ${cacheSummary.removed}` : ''})`
        : '';
      notify(
        res.source === 'appwrite-profile' ? 'Appwrite Profile Synced' : 'Store Inventory Synced',
        res.source === 'appwrite-profile'
          ? isFa
            ? `${applied} آیتم از جدول cosmetics_profiles در Appwrite همگام‌سازی شد${cacheNoteFa}.`
            : `Synced ${applied} items from Appwrite cloud profile${cacheNoteEn}.`
          : isFa
            ? `${res.data.ownedProductIds.length} آیتم تأییدشده دریافت شد (${applied} آیتم تجهیز شد)${cacheNoteFa}.`
            : `Synced ${res.data.ownedProductIds.length} verified items (${applied} equipped)${cacheNoteEn}.`,
        'success'
      );
    } finally {
      setSyncingStore(false);
    }
  };

  // Skin preset form state (migrated from legacy SkinsView)
  const [skinName, setSkinName] = useState('');
  const [skinPrimary, setSkinPrimary] = useState('#5B21B6');
  const [skinAccent, setSkinAccent] = useState('#C084FC');
  const skinInputRef = useRef<HTMLInputElement>(null);
  const capeInputRef = useRef<HTMLInputElement>(null);
  const modelInputRef = useRef<HTMLInputElement>(null);

  // Custom 3D model upload staging state (preview before saving!)
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [draftModelName, setDraftModelName] = useState('');
  const [draftModelDataUrl, setDraftModelDataUrl] = useState<string | null>(null);
  const [draftModelFormat, setDraftModelFormat] = useState<'glb' | 'gltf' | 'mcjson'>('glb');
  const [draftAttachment, setDraftAttachment] = useState<CosmeticAttachment>('head');
  const [draftTransform, setDraftTransform] = useState<CosmeticTransform>({ ...DEFAULT_TRANSFORM });
  const [draftError, setDraftError] = useState<string | null>(null);

  const categoryItems = useMemo(() => {
    if (category === 'skin') return [];
    const list = getCosmeticsForCategory(category, cosmeticProfile.customAssets);
    const q = searchQuery.trim().toLowerCase();
    return list.filter((item) => {
      if (filterMode === 'builtin' && item.custom) return false;
      if (filterMode === 'custom' && !item.custom) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [category, cosmeticProfile.customAssets, searchQuery, filterMode]);

  const filteredSkins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return skins.filter((s) => {
      if (filterMode === 'custom' && !s.imageDataUrl) return false;
      if (filterMode === 'builtin' && s.imageDataUrl) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.model.toLowerCase().includes(q);
    });
  }, [skins, searchQuery, filterMode]);

  const recentlyUsedItems = useMemo(() => {
    return cosmeticProfile.recentItemIds
      .map((id) => findCosmeticById(id, cosmeticProfile.customAssets))
      .filter((x): x is CosmeticItem => Boolean(x))
      .slice(0, 6);
  }, [cosmeticProfile.recentItemIds, cosmeticProfile.customAssets]);

  const equippedForCategory =
    category === 'skin' || category === 'capes' ? null : cosmeticProfile.equipped[category] || null;

  const selectedItem = useMemo<CosmeticItem | null>(() => {
    if (category === 'skin') return null;
    if (selectedItemId) {
      const found = findCosmeticById(selectedItemId, cosmeticProfile.customAssets);
      if (found && found.category === category) return found;
    }
    if (category === 'capes') {
      return findCosmeticById(cosmeticProfile.capeId, cosmeticProfile.customAssets) || categoryItems[0] || null;
    }
    if (equippedForCategory) {
      return findCosmeticById(equippedForCategory.itemId, cosmeticProfile.customAssets);
    }
    return categoryItems[0] || null;
  }, [category, selectedItemId, cosmeticProfile.capeId, cosmeticProfile.customAssets, equippedForCategory, categoryItems]);

  const isSelectedEquipped = useMemo(() => {
    if (!selectedItem) return false;
    if (selectedItem.category === 'capes') return cosmeticProfile.capeId === selectedItem.id;
    return cosmeticProfile.equipped[selectedItem.category]?.itemId === selectedItem.id;
  }, [selectedItem, cosmeticProfile.capeId, cosmeticProfile.equipped]);

  const draftPreviewItem = useMemo<CosmeticItem | null>(() => {
    if (!draftModelDataUrl || category === 'skin' || category === 'capes') return null;
    return {
      id: '__draft_preview__',
      name: draftModelName.trim() || 'Draft 3D Model',
      category,
      description: 'Live unsaved preview',
      geometryKey: draftModelFormat === 'mcjson' ? 'custom_mcjson' : 'custom_glb',
      attachment: draftAttachment,
      primaryColor: '#A855F7',
      secondaryColor: '#5B21B6',
      accentColor: '#E879F9',
      supportsColor: false,
      custom: true,
      privateAsset: true,
      modelDataUrl: draftModelDataUrl,
      modelFormat: draftModelFormat,
      defaultTransform: draftTransform,
      tags: ['custom', 'private'],
      addedAt: '',
    };
  }, [draftModelDataUrl, draftModelName, category, draftAttachment, draftModelFormat, draftTransform]);

  // --- Handlers ---
  const handleSkinUpload = (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.png') && file.type !== 'image/png') {
      notify('Invalid Skin File', 'Please select a valid Minecraft .png skin file.', 'error');
      return;
    }
    if (file.size > MAX_TEXTURE_BYTES) {
      notify('File Too Large', 'Skin PNG must be smaller than 2 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const baseName = file.name.replace(/^.*[/\\]/, '').replace(/\.png$/i, '');
      addSkin({
        name: baseName || 'Custom Skin',
        model: cosmeticProfile.skinModel,
        primaryColor: '#5B21B6',
        secondaryColor: '#1E1B2E',
        accentColor: '#A855F7',
        imageDataUrl: dataUrl,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleCapeUpload = (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isValidCape =
      lower.endsWith('.png') ||
      lower.endsWith('.webp') ||
      file.type === 'image/png' ||
      file.type === 'image/webp';
    if (!isValidCape) {
      notify('Invalid Cape File', 'Please upload a PNG or WEBP cape texture.', 'error');
      return;
    }
    if (file.size > MAX_TEXTURE_BYTES) {
      notify('File Too Large', 'Cape image must be under 2 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setCustomCapeTexture(dataUrl);
      notify('Custom Cape Applied', 'Loaded private cape texture onto your 3D character.', 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleModelFileSelect = (file: File | undefined) => {
    setDraftError(null);
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.glb') && !lower.endsWith('.gltf') && !lower.endsWith('.json')) {
      setDraftError('Only .glb, self-contained .gltf, and Minecraft .json 3D models are supported.');
      return;
    }
    if (file.size > MAX_MODEL_BYTES) {
      setDraftError(`File size ${(file.size / 1024 / 1024).toFixed(1)} MB exceeds the 4.0 MB limit.`);
      return;
    }
    const fmt: 'glb' | 'gltf' | 'mcjson' = lower.endsWith('.json')
      ? 'mcjson'
      : lower.endsWith('.glb')
        ? 'glb'
        : 'gltf';
    const reader = new FileReader();
    reader.onload = () => {
      setDraftModelDataUrl(String(reader.result || ''));
      setDraftModelFormat(fmt);
      setDraftModelName((prev) => prev || file.name.replace(/\.(glb|gltf|json)$/i, ''));
      setShowUploadPanel(true);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCustomModel = () => {
    if (!draftModelDataUrl || category === 'skin' || category === 'capes') return;
    const created = addCustomCosmeticAsset({
      name: draftModelName.trim() || 'Private 3D Cosmetic',
      category,
      description: `Private uploaded ${draftModelFormat.toUpperCase()} model (not shared publicly).`,
      geometryKey: draftModelFormat === 'mcjson' ? 'custom_mcjson' : 'custom_glb',
      attachment: draftAttachment,
      primaryColor: '#A855F7',
      secondaryColor: '#5B21B6',
      accentColor: '#E879F9',
      supportsColor: false,
      custom: true,
      privateAsset: true,
      modelDataUrl: draftModelDataUrl,
      modelFormat: draftModelFormat,
      defaultTransform: { ...draftTransform },
      tags: ['custom', 'private', draftModelFormat],
    });
    equipCosmetic(created, draftTransform);
    setSelectedItemId(created.id);
    setDraftModelDataUrl(null);
    setDraftModelName('');
    setDraftTransform({ ...DEFAULT_TRANSFORM });
    setShowUploadPanel(false);
  };

  const updateSelectedTransform = (patch: Partial<CosmeticTransform>) => {
    if (!selectedItem || selectedItem.category === 'capes') return;
    const current =
      cosmeticProfile.equipped[selectedItem.category]?.itemId === selectedItem.id
        ? cosmeticProfile.equipped[selectedItem.category]!.transform
        : selectedItem.defaultTransform;
    const next = { ...current, ...patch };
    if (!isSelectedEquipped) {
      equipCosmetic(selectedItem, next);
    } else {
      updateEquippedCosmetic(selectedItem.category, { transform: next });
    }
  };

  const currentTransform: CosmeticTransform =
    selectedItem && selectedItem.category !== 'capes' && isSelectedEquipped
      ? cosmeticProfile.equipped[selectedItem.category]?.transform || DEFAULT_TRANSFORM
      : selectedItem?.defaultTransform || DEFAULT_TRANSFORM;

  const activeColor =
    selectedItem?.category === 'capes'
      ? cosmeticProfile.capeColor || selectedItem.primaryColor
      : isSelectedEquipped && selectedItem
        ? cosmeticProfile.equipped[selectedItem.category]?.primaryColor || selectedItem.primaryColor
        : selectedItem?.primaryColor || '#A855F7';

  const activeAccentColor =
    selectedItem && selectedItem.category !== 'capes' && isSelectedEquipped
      ? cosmeticProfile.equipped[selectedItem.category]?.accentColor || selectedItem.accentColor
      : selectedItem?.accentColor || '#E879F9';

  const getEquippedCount = (cat: CosmeticCategory): number => {
    if (cat === 'skin') return activeSkin ? 1 : 0;
    if (cat === 'capes') return cosmeticProfile.capeId ? 1 : 0;
    return cosmeticProfile.equipped[cat] ? 1 : 0;
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#09090D] text-slate-100">
      {/* Hidden File Inputs */}
      <input
        ref={skinInputRef}
        type="file"
        accept=".png,image/png"
        className="hidden"
        onChange={(e) => {
          handleSkinUpload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={capeInputRef}
        type="file"
        accept=".png,.webp,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          handleCapeUpload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={modelInputRef}
        type="file"
        accept=".glb,.gltf,.json"
        className="hidden"
        onChange={(e) => {
          handleModelFileSelect(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Top Header Bar */}
      <header className="shrink-0 px-5 py-3.5 border-b border-white/[0.07] bg-[#0B0A12] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-bold tracking-tight text-white">KOMA Clothes</h1>
            <span className="px-2 py-0.5 rounded bg-purple-600/20 border border-purple-500/35 text-[10px] font-semibold text-purple-300 uppercase tracking-wider">
              3D Studio
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5 truncate">
            {isFa
              ? 'شخصی‌سازی یکپارچه اسکین، شنل و اکسسوری‌های سه‌بعدی با هماهنگی پروفایل UUID'
              : 'Unified 3D skin, cape, and cosmetic customization synced to your player UUID.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={syncingStore}
            onClick={() => void handleSyncFromStore()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600/15 hover:bg-purple-600/25 border border-purple-500/35 text-[11px] font-semibold text-purple-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingStore ? 'animate-spin' : ''}`} />
            {isFa ? 'همگام‌سازی Store' : 'Sync Store'}
          </button>
          {/* Sync / Storage status */}
          <div
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] text-slate-300"
            title={activeAccount ? `UUID: ${cosmeticProfile.playerUuid}` : 'No active account'}
          >
            {cosmeticProfile.syncStatus === 'synced' ? (
              <Cloud className="w-3.5 h-3.5 text-emerald-400" />
            ) : cosmeticProfile.syncStatus === 'offline' ? (
              <CloudOff className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <HardDrive className="w-3.5 h-3.5 text-purple-300" />
            )}
            <span>
              {cosmeticProfile.syncStatus === 'synced'
                ? isFa ? 'همگام ابری' : 'Cloud Synced'
                : cosmeticProfile.syncStatus === 'offline'
                  ? isFa ? 'آفلاین' : 'Offline'
                  : isFa ? 'ذخیره محلی' : 'Local Profile'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => saveCosmeticProfileChanges()}
            disabled={cosmeticSaving}
            className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#5B21B6] to-[#9333EA] hover:from-[#6D28D9] hover:to-[#A855F7] border border-purple-400/40 shadow-[0_0_16px_rgba(168,85,247,0.28)] transition-all disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {cosmeticSaving
              ? isFa ? 'در حال ذخیره...' : 'Saving...'
              : isFa ? 'ذخیره تغییرات' : 'Save Changes'}
          </button>
        </div>
      </header>

      {/* Main 3-Zone Studio (LEFT Categories | CENTER 3D Preview | RIGHT Inspector) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* LEFT: Unified Category Rail */}
        <aside className="shrink-0 lg:w-[218px] border-b lg:border-b-0 lg:border-e border-white/[0.07] bg-[#0B0A12] p-2.5 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto koma-scrollbar">
          {CLOTHES_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const active = category === cat.id;
            const equippedCount = getEquippedCount(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategory(cat.id);
                  setSelectedItemId(null);
                  setShowUploadPanel(false);
                  setDraftModelDataUrl(null);
                  setDraftError(null);
                }}
                className={`shrink-0 lg:w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-start transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#5B21B6]/70 to-[#9333EA]/35 text-white border border-purple-400/45 shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.05] border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-purple-200' : 'text-slate-500'}`} />
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-semibold leading-tight truncate">
                    {isFa ? cat.faLabel : cat.label}
                  </div>
                  <div className="hidden lg:block text-[10px] text-slate-400 truncate mt-0.5">
                    {equippedCount > 0
                      ? isFa ? 'تجهیز شده' : 'Equipped'
                      : isFa ? 'بدون مورد' : 'None'}
                  </div>
                </div>
                {equippedCount > 0 && (
                  <span className="w-2 h-2 rounded-full bg-purple-400 shrink-0" />
                )}
              </button>
            );
          })}

          {/* Equipped Summary Card (Desktop) */}
          <div className="hidden lg:block mt-auto pt-3 border-t border-white/[0.07] space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-1">
              {isFa ? 'آواتار فعال' : 'Active Loadout'}
            </div>
            <div className="px-2.5 py-2 rounded-xl bg-white/[0.03] border border-white/[0.07] space-y-1 text-[11px]">
              <div className="flex justify-between text-slate-300">
                <span className="text-slate-500">{isFa ? 'کاربر' : 'Player'}</span>
                <span className="font-medium truncate max-w-[100px]">{activeAccount?.username || 'Player'}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span className="text-slate-500">{isFa ? 'مدل' : 'Model'}</span>
                <span className="font-mono text-purple-300">{cosmeticProfile.skinModel}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span className="text-slate-500">{isFa ? 'شنل' : 'Cape'}</span>
                <span className="truncate max-w-[100px]">
                  {cosmeticProfile.capeId ? (findCosmeticById(cosmeticProfile.capeId, cosmeticProfile.customAssets)?.name || 'Custom') : '—'}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span className="text-slate-500">{isFa ? 'آیتم‌ها' : '3D Items'}</span>
                <span className="font-mono text-purple-300">{Object.keys(cosmeticProfile.equipped).length}</span>
              </div>
            </div>
          </div>
        </aside>

        {/* CENTER: Large Interactive 3D Character Preview */}
        <section className="flex-1 min-w-0 min-h-[340px] p-3 lg:p-4 flex flex-col gap-2 bg-[#09090D]">
          <KomaCharacterViewer3D
            skin={activeSkin}
            profile={cosmeticProfile}
            previewAsset={draftPreviewItem}
            previewTransform={draftPreviewItem ? draftTransform : null}
            className="flex-1 min-h-0"
          />
        </section>

        {/* RIGHT: Context Inspector & Customization Controls */}
        <aside className="shrink-0 lg:w-[318px] border-t lg:border-t-0 lg:border-s border-white/[0.07] bg-[#0B0A12] overflow-y-auto koma-scrollbar p-4 space-y-4">
          {category === 'skin' ? (
            <>
              <div>
                <h2 className="text-sm font-bold text-white">
                  {isFa ? 'تنظیمات اسکین و مدل' : 'Skin & Model'}
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {isFa
                    ? 'آپلود اسکین PNG استاندارد (64×64، 64×32، HD) و انتخاب مدل دست.'
                    : 'Upload standard PNG skins (64×64, 64×32 legacy, HD) or create presets.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => skinInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-[#5B21B6] to-[#7C3AED] hover:from-[#6D28D9] hover:to-[#9333EA] text-white text-xs font-semibold border border-purple-400/35 transition-all cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {isFa ? 'آپلود فایل اسکین PNG' : 'Upload Skin PNG'}
              </button>

              {/* Model Type Toggle: Classic (Steve) vs Slim (Alex) */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-slate-400">
                  {isFa ? 'مدل کاراکتر' : 'Character Model'}
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['Classic', 'Slim'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSkinModel(m)}
                      className={`py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        cosmeticProfile.skinModel === m
                          ? 'bg-purple-600/30 border-purple-400/60 text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white'
                      }`}
                    >
                      {m === 'Classic' ? 'Steve (4px)' : 'Alex (3px)'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Migrated Custom Color Preset Creator */}
              <div className="pt-3 border-t border-white/[0.08] space-y-3">
                <div className="text-xs font-semibold text-white">
                  {isFa ? 'ساخت اسکین رنگی سریع' : 'Create Color Preset Skin'}
                </div>
                <input
                  type="text"
                  value={skinName}
                  onChange={(e) => setSkinName(e.target.value)}
                  placeholder={isFa ? 'نام اسکین (مثلاً Amethyst Knight)' : 'Preset name (e.g. Amethyst Knight)'}
                  className="w-full px-3 py-2 rounded-lg bg-[#09090D] border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500/60"
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-white/[0.03] border border-white/[0.08] text-[11px] text-slate-300 cursor-pointer">
                    <span>{isFa ? 'رنگ اصلی' : 'Armor'}</span>
                    <input
                      type="color"
                      value={skinPrimary}
                      onChange={(e) => setSkinPrimary(e.target.value)}
                      className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-white/[0.03] border border-white/[0.08] text-[11px] text-slate-300 cursor-pointer">
                    <span>{isFa ? 'اکسنت' : 'Visor'}</span>
                    <input
                      type="color"
                      value={skinAccent}
                      onChange={(e) => setSkinAccent(e.target.value)}
                      className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const name = skinName.trim() || `KOMA Preset ${skins.length + 1}`;
                    addSkin({
                      name,
                      model: cosmeticProfile.skinModel,
                      primaryColor: skinPrimary,
                      secondaryColor: '#1E1B2E',
                      accentColor: skinAccent,
                    });
                    setSkinName('');
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-white/[0.06] hover:bg-purple-600/25 border border-white/[0.1] hover:border-purple-400/50 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {isFa ? 'ساخت و پوشیدن اسکین' : 'Save & Equip Skin'}
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Store-Only Ownership Notice (no local bypass or default unlocks) */}
              <div className="rounded-xl border border-purple-500/30 bg-purple-950/25 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-200">
                  <Lock className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span>{isFa ? 'فقط از طریق KOMA Store' : 'KOMA Store Only'}</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {isFa
                    ? 'کاسمتیک‌ها به‌صورت پیش‌فرض فعال نیستند. برای افزودن آیتم به حساب خود، ابتدا آن را از KOMA Store در وب‌سایت دریافت کنید و سپس روی دکمه همگام‌سازی Store بزنید.'
                    : 'Cosmetics are not unlocked by default. Claim or purchase items on KOMA Store on the website, then click Sync Store to equip them here.'}
                </p>
                <button
                  type="button"
                  disabled={syncingStore}
                  onClick={() => void handleSyncFromStore()}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/40 text-[11px] font-semibold text-purple-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingStore ? 'animate-spin' : ''}`} />
                  {isFa ? 'همگام‌سازی آیتم‌های خریداری‌شده' : 'Sync Owned Store Items'}
                </button>
              </div>

              {/* Staged Custom GLB/glTF Preview & Save Form */}
              {showUploadPanel && draftModelDataUrl && category !== 'capes' && (
                <div className="p-3 rounded-xl bg-purple-950/30 border border-purple-500/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-200 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" />
                      {isFa ? 'پیش‌نمایش مدل خصوصی' : 'Preview Private Model'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowUploadPanel(false);
                        setDraftModelDataUrl(null);
                      }}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={draftModelName}
                    onChange={(e) => setDraftModelName(e.target.value)}
                    placeholder="Cosmetic Name"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-xs text-white focus:outline-none focus:border-purple-500/60"
                  />
                  <select
                    value={draftAttachment}
                    onChange={(e) => setDraftAttachment(e.target.value as CosmeticAttachment)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-xs text-white focus:outline-none focus:border-purple-500/60"
                  >
                    {ATTACHMENT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <SliderRow
                    label="Scale"
                    value={draftTransform.scale}
                    min={0.3}
                    max={2.4}
                    step={0.05}
                    suffix="×"
                    onChange={(scale) => setDraftTransform((p) => ({ ...p, scale }))}
                  />
                  <SliderRow
                    label="Offset Y"
                    value={draftTransform.posY}
                    min={-8}
                    max={8}
                    step={0.2}
                    onChange={(posY) => setDraftTransform((p) => ({ ...p, posY }))}
                  />
                  <SliderRow
                    label="Rotate Y"
                    value={draftTransform.rotY}
                    min={-180}
                    max={180}
                    step={5}
                    suffix="°"
                    onChange={(rotY) => setDraftTransform((p) => ({ ...p, rotY }))}
                  />
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    {isFa
                      ? 'این فایل فقط در پروفایل خصوصی شما ذخیره می‌شود و به‌صورت عمومی منتشر نمی‌شود.'
                      : 'Stored privately in your profile only. Never published to other players.'}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftTransform({ ...DEFAULT_TRANSFORM })}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] text-[11px] text-slate-300 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveCustomModel}
                      className="flex-1 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white cursor-pointer"
                    >
                      {isFa ? 'ذخیره و تجهیز' : 'Save & Equip'}
                    </button>
                  </div>
                </div>
              )}

              {/* Selected Item Details & Controls */}
              {selectedItem && (
                <div className="space-y-4 pt-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-white truncate">{selectedItem.name}</h2>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] text-slate-300 capitalize">
                          {selectedItem.attachment}
                        </span>
                        {selectedItem.animated && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-[10px] text-purple-300">
                            Animated
                          </span>
                        )}
                        {selectedItem.privateAsset && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] text-amber-300 flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> Private
                          </span>
                        )}
                      </div>
                    </div>
                    {selectedItem.custom && (
                      <button
                        type="button"
                        onClick={() => removeCustomCosmeticAsset(selectedItem.id)}
                        title="Delete private cosmetic"
                        className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed">{selectedItem.description}</p>

                  {/* Equip / Unequip Primary Button */}
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedItem.category === 'capes') {
                        setActiveCape(isSelectedEquipped ? null : selectedItem.id, selectedItem.primaryColor);
                      } else if (isSelectedEquipped) {
                        unequipCosmetic(selectedItem.category);
                      } else {
                        equipCosmetic(selectedItem);
                      }
                    }}
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      isSelectedEquipped
                        ? 'bg-white/[0.06] hover:bg-red-500/15 border-white/[0.12] hover:border-red-500/40 text-slate-200 hover:text-red-200'
                        : 'bg-gradient-to-r from-[#5B21B6] to-[#9333EA] hover:from-[#6D28D9] hover:to-[#A855F7] border-purple-400/45 text-white'
                    }`}
                  >
                    {isSelectedEquipped ? (
                      <>
                        <X className="w-3.5 h-3.5" />
                        {isFa ? 'درآوردن آیتم' : 'Unequip'}
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        {isFa ? 'پوشیدن روی کاراکتر' : 'Equip'}
                      </>
                    )}
                  </button>

                  {/* Color Swatches */}
                  {selectedItem.supportsColor && (
                    <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                        <span>{isFa ? 'رنگ اصلی' : 'Primary Color'}</span>
                        <input
                          type="color"
                          value={activeColor}
                          onChange={(e) => {
                            const color = e.target.value;
                            if (selectedItem.category === 'capes') {
                              setActiveCape(selectedItem.id, color);
                            } else {
                              if (!isSelectedEquipped) equipCosmetic(selectedItem);
                              updateEquippedCosmetic(selectedItem.category, { primaryColor: color });
                            }
                          }}
                          className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => {
                              if (selectedItem.category === 'capes') {
                                setActiveCape(selectedItem.id, hex);
                              } else {
                                if (!isSelectedEquipped) equipCosmetic(selectedItem);
                                updateEquippedCosmetic(selectedItem.category, { primaryColor: hex });
                              }
                            }}
                            className={`w-6 h-6 rounded-md border transition-transform cursor-pointer hover:scale-110 ${
                              activeColor.toLowerCase() === hex.toLowerCase()
                                ? 'border-white ring-1 ring-purple-400'
                                : 'border-white/[0.15]'
                            }`}
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                      </div>
                      {selectedItem.category !== 'capes' && (
                        <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                          <span>{isFa ? 'رنگ درخشان (Accent)' : 'Glow Accent'}</span>
                          <input
                            type="color"
                            value={activeAccentColor}
                            onChange={(e) => {
                              if (!isSelectedEquipped) equipCosmetic(selectedItem);
                              updateEquippedCosmetic(selectedItem.category, { accentColor: e.target.value });
                            }}
                            className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Position / Rotation / Scale Sliders for 3D Accessories */}
                  {selectedItem.category !== 'capes' && (
                    <div className="space-y-2.5 pt-2 border-t border-white/[0.07]">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-300">
                          {isFa ? 'مکان، چرخش و اندازه' : 'Transform & Fit'}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateSelectedTransform({ ...selectedItem.defaultTransform })}
                          className="flex items-center gap-1 text-[10px] text-purple-300 hover:text-purple-200 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          {isFa ? 'بازنشانی' : 'Reset'}
                        </button>
                      </div>
                      <SliderRow
                        label="Scale"
                        value={currentTransform.scale}
                        min={0.4}
                        max={2.2}
                        step={0.05}
                        suffix="×"
                        onChange={(scale) => updateSelectedTransform({ scale })}
                      />
                      <SliderRow
                        label="Position X"
                        value={currentTransform.posX}
                        min={-8}
                        max={8}
                        step={0.2}
                        onChange={(posX) => updateSelectedTransform({ posX })}
                      />
                      <SliderRow
                        label="Position Y"
                        value={currentTransform.posY}
                        min={-8}
                        max={8}
                        step={0.2}
                        onChange={(posY) => updateSelectedTransform({ posY })}
                      />
                      <SliderRow
                        label="Position Z"
                        value={currentTransform.posZ}
                        min={-8}
                        max={8}
                        step={0.2}
                        onChange={(posZ) => updateSelectedTransform({ posZ })}
                      />
                      <SliderRow
                        label="Rotation Y"
                        value={currentTransform.rotY}
                        min={-180}
                        max={180}
                        step={5}
                        suffix="°"
                        onChange={(rotY) => updateSelectedTransform({ rotY })}
                      />
                      <SliderRow
                        label="Rotation X"
                        value={currentTransform.rotX}
                        min={-90}
                        max={90}
                        step={5}
                        suffix="°"
                        onChange={(rotX) => updateSelectedTransform({ rotX })}
                      />
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </aside>
      </div>

      {/* BOTTOM: Inventory Shelf + Search / Filter + Recently Used */}
      <footer className="shrink-0 h-[190px] border-t border-white/[0.08] bg-[#0B0A12] px-4 py-3 flex flex-col gap-2.5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-white whitespace-nowrap">
              {isFa ? 'آیتم‌های خریداری‌شده' : 'Owned Cosmetics'}
            </span>
            {category === 'skin' && (
              <div className="flex items-center gap-1">
                {(['all', 'custom'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFilterMode(mode)}
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium transition-colors cursor-pointer ${
                      filterMode === mode
                        ? 'bg-purple-600/35 text-purple-200 border border-purple-400/40'
                        : 'text-slate-400 hover:text-white border border-transparent hover:bg-white/[0.05]'
                    }`}
                  >
                    {mode === 'all' ? (isFa ? 'همه' : 'All') : (isFa ? 'آپلودی' : 'Uploaded')}
                  </button>
                ))}
              </div>
            )}

            {/* Recently Used Quick Strip */}
            {recentlyUsedItems.length > 0 && (
              <div className="hidden xl:flex items-center gap-1.5 ps-3 ms-2 border-s border-white/[0.1] min-w-0">
                <span className="text-[10px] text-slate-500 whitespace-nowrap">
                  {isFa ? 'اخیر:' : 'Recent:'}
                </span>
                {recentlyUsedItems.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setCategory(item.category);
                      setSelectedItemId(item.id);
                    }}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.04] hover:bg-purple-600/20 border border-white/[0.07] text-[10px] text-slate-300 truncate max-w-[110px] cursor-pointer"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.accentColor }}
                    />
                    <span className="truncate">{item.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative w-52">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isFa ? 'جستجو...' : 'Search cosmetics...'}
              className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-[#09090D] border border-white/[0.1] text-[11px] text-white placeholder-slate-500 focus:outline-none focus:border-purple-500/60"
            />
          </div>
        </div>

        {/* Scrollable Cards */}
        <div className="flex-1 min-h-0 flex items-stretch gap-2.5 overflow-x-auto overflow-y-hidden koma-scrollbar pb-1">
          {category === 'skin' ? (
            filteredSkins.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                No skins match your filter.
              </div>
            ) : (
              filteredSkins.map((s) => (
                <div
                  key={s.id}
                  onClick={() => setActiveSkin(s.id)}
                  className={`shrink-0 w-[166px] p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                    s.active
                      ? 'bg-purple-600/18 border-purple-400/60'
                      : 'bg-white/[0.03] border-white/[0.07] hover:border-purple-500/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="w-10 h-10 rounded-lg border border-white/[0.14] shrink-0 overflow-hidden"
                      style={
                        s.imageDataUrl
                          ? undefined
                          : { background: `linear-gradient(135deg, ${s.primaryColor}, ${s.accentColor})` }
                      }
                    >
                      {s.imageDataUrl && (
                        <img
                          src={s.imageDataUrl}
                          alt={s.name}
                          className="w-full h-full object-cover"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {s.active && (
                        <span className="p-1 rounded-md bg-purple-500/30 text-purple-200">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                      {skins.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteSkin(s.id);
                          }}
                          className="p-1 rounded-md text-slate-500 hover:text-red-300 hover:bg-red-500/15 cursor-pointer"
                          title="Delete skin"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {s.name.replace(/^.*[/\\]/, '').replace(/\.png$/i, '')}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {s.model} · {s.imageDataUrl ? 'PNG' : 'Preset'}
                    </div>
                  </div>
                </div>
              ))
            )
          ) : categoryItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-1 text-center px-4">
              <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-purple-400" />
                {isFa
                  ? 'هنوز آیتمی در این دسته خریداری/دریافت نشده است'
                  : 'No owned cosmetics in this category yet'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isFa
                  ? 'برای دریافت به KOMA Store در وب‌سایت مراجعه کرده و سپس Sync Store را بزنید.'
                  : 'Claim or purchase cosmetics from KOMA Store on the website, then click Sync Store.'}
              </div>
            </div>
          ) : (
            categoryItems.map((item) => {
              const isEquipped =
                item.category === 'capes'
                  ? cosmeticProfile.capeId === item.id
                  : cosmeticProfile.equipped[item.category]?.itemId === item.id;
              const isSelected = selectedItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedItemId(item.id);
                    if (item.category === 'capes') {
                      setActiveCape(item.id, item.primaryColor);
                    } else {
                      equipCosmetic(item);
                    }
                  }}
                  className={`shrink-0 w-[166px] p-2.5 rounded-xl border text-start transition-all cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'bg-purple-600/22 border-purple-400/70'
                      : isEquipped
                        ? 'bg-purple-600/10 border-purple-500/40'
                        : 'bg-white/[0.03] border-white/[0.07] hover:border-purple-500/35'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="w-10 h-10 rounded-lg border border-white/[0.15] flex items-center justify-center shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${item.primaryColor}, ${item.secondaryColor})`,
                        boxShadow: `inset 0 -2px 0 ${item.accentColor}`,
                      }}
                    >
                      {item.custom ? (
                        <Box className="w-4 h-4 text-white" />
                      ) : (
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: item.accentColor }}
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {item.privateAsset && (
                        <span className="p-1 rounded bg-amber-500/15 text-amber-300" title="Private">
                          <Lock className="w-2.5 h-2.5" />
                        </span>
                      )}
                      {isEquipped && (
                        <span className="p-1 rounded bg-purple-500/30 text-purple-200">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{item.name}</div>
                    <div className="text-[10px] text-slate-400 truncate capitalize">
                      {item.attachment}
                      {item.animated ? ' · Animated' : ''}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </footer>
    </div>
  );
}
