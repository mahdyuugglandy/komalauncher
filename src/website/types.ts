export type UserRole = 'USER' | 'ADMIN';

export interface WebUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  createdAt: string;
  createdAtFa: string;
  provider?: 'appwrite' | 'github' | 'api';
}

export interface LauncherRelease {
  id: string;
  version: string;
  name: string;
  channel: 'stable' | 'beta';
  releaseDate: string;
  releaseDateFa: string;
  fileName: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  os: string;
  downloadUrl: string;
  sha256: string;
  mandatory: boolean;
  isLatest: boolean;
  changelog: string[];
}

export interface NewsArticle {
  id: string;
  slug: string;
  title: string;
  category: string;
  author: string;
  date: string;
  dateFa: string;
  readTime: string;
  imageUrl: string;
  summary: string;
  content: string[];
  pinned: boolean;
}

export interface SiteStatusConfig {
  online: boolean;
  maintenance: boolean;
  maintenanceMessage: string;
  estimatedReturn: string;
  latestVersion: string;
  minimumVersion: string;
}

export type StoreCategoryId =
  | 'all'
  | 'skins'
  | 'capes'
  | 'glasses'
  | 'hats'
  | 'back'
  | 'wings'
  | 'accessories'
  | 'other';

export type StoreRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';

export interface StoreCategory {
  id: StoreCategoryId;
  name: string;
  faName: string;
  description: string;
  sortOrder: number;
  count?: number;
}

export interface StoreProduct {
  id: string;
  slug: string;
  name: string;
  category: Exclude<StoreCategoryId, 'all'>;
  rarity: StoreRarity;
  description: string;
  imageUrl: string;
  galleryImages: string[];
  modelUrl: string;
  modelFormat: 'procedural' | 'glb' | 'gltf' | 'texture';
  geometryKey: string;
  attachment: 'head' | 'face' | 'body' | 'back' | 'rightShoulder' | 'leftShoulder' | 'world';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  animated: boolean;
  compatibility: string[];
  price: number;
  priceCents: number;
  currency: 'USD';
  isFree: boolean;
  enabled: boolean;
  featured: boolean;
  claimCount: number;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  owned?: boolean;
  equipped?: boolean;
  claimedAt?: string | null;
}

export interface InventoryItem {
  ownershipId: string;
  productId: string;
  name: string;
  category: Exclude<StoreCategoryId, 'all'>;
  clothesSlot: 'skin' | 'capes' | 'glasses' | 'hats' | 'back' | 'other';
  rarity: StoreRarity;
  description: string;
  imageUrl: string;
  modelUrl: string;
  modelFormat: 'procedural' | 'glb' | 'gltf' | 'texture';
  geometryKey: string;
  attachment: 'head' | 'face' | 'body' | 'back' | 'rightShoulder' | 'leftShoulder' | 'world';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  animated: boolean;
  claimedAt: string;
  ownershipStatus: 'OWNED';
  equipped: boolean;
  equippedAt: string | null;
  minecraftUuid: string;
}

export interface InventoryResponse {
  minecraftConnected: boolean;
  minecraftUuid: string | null;
  minecraftUsername: string | null;
  totalOwned: number;
  items: InventoryItem[];
}

export interface MinecraftAccountInfo {
  connected: boolean;
  verified: boolean;
  oauthConfigured: boolean;
  redirectUri: string | null;
  account: {
    minecraftUsername: string;
    minecraftUuid: string;
    avatarUrl: string;
    verifiedAt: string;
    verificationSource: 'microsoft_oauth';
  } | null;
}

export interface AdminStoreStats {
  totalProducts: number;
  enabledProducts: number;
  disabledProducts: number;
  totalClaims: number;
  linkedAccounts: number;
  uniqueOwners: number;
}

export type WebsiteRoute =
  | { page: 'home' }
  | { page: 'store'; productId?: string }
  | { page: 'download' }
  | { page: 'news' }
  | { page: 'news-detail'; id: string }
  | { page: 'auth'; mode?: 'login' | 'register' | 'forgot' }
  | { page: 'dashboard'; tab?: 'profile' | 'inventory' | 'minecraft' }
  | { page: 'admin' };
