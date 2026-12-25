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
  modelFormat: 'procedural' | 'glb' | 'gltf' | 'mcjson' | 'texture';
  modelTextures?: Partial<Record<'primary' | 'secondary' | 'metal' | 'glow' | 'lens', string>>;
  geometryKey: string;
  attachment: 'head' | 'face' | 'body' | 'back' | 'rightShoulder' | 'leftShoulder' | 'world';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  animated: boolean;
  compatibility: string[];
  price: number;
  priceCents: number;
  priceCoins?: number;
  currency: 'USD' | 'KOMA_COIN';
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
  modelFormat: 'procedural' | 'glb' | 'gltf' | 'mcjson' | 'texture';
  modelTextures?: Partial<Record<'primary' | 'secondary' | 'metal' | 'glow' | 'lens', string>>;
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
}

export interface InventoryResponse {
  userId: string;
  username: string;
  profileVersion: number;
  totalOwned: number;
  items: InventoryItem[];
}

export interface GameSessionTicketResponse {
  ok: boolean;
  ticket: string;
  userId: string;
  expiresAt: string;
  expiresInSec: number;
}

export interface AdminStoreStats {
  totalProducts: number;
  enabledProducts: number;
  disabledProducts: number;
  totalClaims: number;
  activeGameSessions: number;
  uniqueOwners: number;
}

export type CoinTransactionType =
  | 'REFERRAL_INVITER_REWARD'
  | 'REFERRAL_INVITEE_REWARD'
  | 'PURCHASE'
  | 'PURCHASE_REFUND'
  | 'ADMIN_CREDIT'
  | 'ADMIN_DEBIT';

export type ReferralStatus = 'PENDING' | 'COMPLETED' | 'REJECTED' | 'FLAGGED';

export interface CoinWallet {
  userId: string;
  username: string;
  email: string;
  balance: number;
  totalEarned: number;
  totalSpent: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CoinTransaction {
  id: string;
  userId: string;
  username?: string;
  type: CoinTransactionType;
  amount: number;
  balanceAfter: number;
  reason: string;
  referenceId?: string;
  actorUserId?: string;
  createdAt: string;
}

export interface EconomySettings {
  referralEnabled: boolean;
  inviterReward: number;
  inviteeReward: number;
  maxReferralsPerIpPerDay: number;
  requireManualReviewOnFlag: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export interface EconomyMeResponse {
  wallet: CoinWallet;
  recentTransactions: CoinTransaction[];
  settings: Pick<EconomySettings, 'referralEnabled' | 'inviterReward' | 'inviteeReward'>;
}

export interface ReferralEntry {
  id: string;
  code: string;
  inviterUserId: string;
  inviterUsername: string;
  inviteeUserId: string;
  inviteeUsername: string;
  inviteeEmail?: string;
  status: ReferralStatus;
  flagReason?: string;
  inviterReward: number;
  inviteeReward: number;
  rewardedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralMeResponse {
  code: string;
  link: string;
  stats: {
    total: number;
    pending: number;
    completed: number;
    flagged: number;
    rejected: number;
    totalRewardsEarned: number;
  };
  invitedBy: {
    inviterUsername: string;
    status: ReferralStatus;
    rewardAmount: number;
    createdAt: string;
  } | null;
  referrals: ReferralEntry[];
  settings: Pick<EconomySettings, 'referralEnabled' | 'inviterReward' | 'inviteeReward'>;
}

export interface AdminEconomyOverview {
  totals: {
    totalCoinsDistributed: number;
    totalCoinsSpent: number;
    circulatingSupply: number;
    totalWallets: number;
    totalReferrals: number;
    completedReferrals: number;
    pendingReferrals: number;
    flaggedReferrals: number;
    rejectedReferrals: number;
    suspiciousCount: number;
  };
  settings: EconomySettings;
  wallets: CoinWallet[];
  suspiciousFlags: Array<{
    id: string;
    type: 'REFERRAL_FLAGGED' | 'LARGE_ADJUSTMENT' | 'HIGH_VOLUME_USER';
    subject: string;
    detail: string;
    createdAt: string;
  }>;
}

export type WebsiteRoute =
  | { page: 'home' }
  | { page: 'store'; productId?: string }
  | { page: 'referral' }
  | { page: 'download' }
  | { page: 'news' }
  | { page: 'news-detail'; id: string }
  | { page: 'auth'; mode?: 'login' | 'register' | 'forgot'; refCode?: string }
  | { page: 'dashboard'; tab?: 'profile' | 'inventory' | 'wallet' }
  | { page: 'admin' };
