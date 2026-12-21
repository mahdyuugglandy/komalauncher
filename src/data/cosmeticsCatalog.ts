import type { CosmeticCategory, CosmeticItem, CosmeticTransform } from '../types/launcher';

export const DEFAULT_TRANSFORM: CosmeticTransform = {
  posX: 0,
  posY: 0,
  posZ: 0,
  rotX: 0,
  rotY: 0,
  rotZ: 0,
  scale: 1,
};

export const CLOTHES_CATEGORIES: Array<{
  id: CosmeticCategory;
  label: string;
  faLabel: string;
  description: string;
}> = [
  { id: 'skin', label: 'Skin', faLabel: 'اسکین', description: 'PNG skins, presets & Steve/Alex models' },
  { id: 'capes', label: 'Capes', faLabel: 'شنل', description: 'Owned capes synced from KOMA Store' },
  { id: 'glasses', label: 'Glasses', faLabel: 'عینک', description: 'Owned 3D glasses synced from KOMA Store' },
  { id: 'hats', label: 'Hats', faLabel: 'کلاه', description: 'Owned hats & crowns synced from KOMA Store' },
  { id: 'back', label: 'Back Accessories', faLabel: 'پشت', description: 'Owned wings & back items from KOMA Store' },
  { id: 'other', label: 'Other Accessories', faLabel: 'سایر', description: 'Owned companions & accessories from KOMA Store' },
];

// No built-in/default cosmetics — players only unlock items claimed/purchased on KOMA Store.
export const BUILTIN_COSMETICS: CosmeticItem[] = [];

export const COLOR_SWATCHES = [
  '#A855F7',
  '#7C3AED',
  '#EC4899',
  '#38BDF8',
  '#22D3EE',
  '#34D399',
  '#F59E0B',
  '#EF4444',
  '#F8FAFC',
  '#1E1B2E',
  '#0F172A',
];

export function findCosmeticById(id: string | null | undefined, ownedAssets: CosmeticItem[] = []): CosmeticItem | null {
  if (!id) return null;
  return ownedAssets.find((c) => c.id === id) || null;
}

export function getCosmeticsForCategory(
  category: Exclude<CosmeticCategory, 'skin'>,
  ownedAssets: CosmeticItem[] = []
): CosmeticItem[] {
  return ownedAssets.filter((c) => c.category === category);
}
