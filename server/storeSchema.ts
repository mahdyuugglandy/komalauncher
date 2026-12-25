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
}

export interface StoreProductRecord {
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
  price: number; // Legacy USD price (kept 0)
  priceCents: number;
  priceCoins?: number; // KOMA Coin price (0 = free)
  currency: 'USD' | 'KOMA_COIN';
  isFree: boolean;
  enabled: boolean;
  featured: boolean;
  claimCount: number;
  createdAt: string;
  updatedAt: string;
  tags: string[];
}

export interface GameSessionSnapshot {
  sessionId: string;
  userId: string;
  username: string;
  playerUuid: string;
  playerName: string;
  serverKey: string;
  identityMode: 'koma_session_uuid';
  profileVersion: number;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

export interface CosmeticOwnershipRecord {
  id: string;
  userId: string;
  minecraftUuid?: string;
  productId: string;
  claimedAt: string;
  pricePaid: number;
  currency?: 'USD' | 'KOMA_COIN';
  status: 'OWNED';
  equipped: boolean;
  equippedSlot?: string;
  equippedAt?: string;
}

export interface ClaimHistoryRecord {
  id: string;
  userId: string;
  minecraftUuid?: string;
  productId: string;
  productName: string;
  pricePaid: number;
  currency: 'USD' | 'KOMA_COIN';
  claimedAt: string;
}

export type CoinTransactionType =
  | 'REFERRAL_INVITER_REWARD'
  | 'REFERRAL_INVITEE_REWARD'
  | 'PURCHASE'
  | 'PURCHASE_REFUND'
  | 'ADMIN_CREDIT'
  | 'ADMIN_DEBIT';

export type ReferralStatus = 'PENDING' | 'COMPLETED' | 'REJECTED' | 'FLAGGED';

export interface CoinWalletRecord {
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

export interface ReferralCodeRecord {
  code: string;
  userId: string;
  username: string;
  email: string;
  createdAt: string;
  active: boolean;
}

export interface ReferralRecord {
  id: string;
  code: string;
  inviterUserId: string;
  inviterUsername: string;
  inviteeUserId: string;
  inviteeUsername: string;
  inviteeEmail: string;
  status: ReferralStatus;
  flagReason?: string;
  inviterReward: number;
  inviteeReward: number;
  rewardedAt?: string | null;
  ipHash?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralRewardRecord {
  id: string;
  referralId: string;
  userId: string;
  role: 'INVITER' | 'INVITEE';
  amount: number;
  transactionId: string;
  createdAt: string;
}

export interface CoinTransactionRecord {
  id: string;
  userId: string;
  username?: string;
  type: CoinTransactionType;
  amount: number; // positive = credit, negative = debit
  balanceAfter: number;
  reason: string;
  referenceId?: string;
  actorUserId?: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface EconomySettingsRecord {
  id: 'default';
  referralEnabled: boolean;
  inviterReward: number;
  inviteeReward: number;
  maxReferralsPerIpPerDay: number;
  requireManualReviewOnFlag: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export const STORE_CATEGORIES: StoreCategory[] = [
  { id: 'all', name: 'All Products', faName: 'همه محصولات', description: 'Complete KOMA Store cosmetics catalog', sortOrder: 0 },
  { id: 'skins', name: 'Skins', faName: 'اسکین‌ها', description: 'Custom HD & classic Minecraft player skins', sortOrder: 1 },
  { id: 'capes', name: 'Capes', faName: 'شنل‌ها', description: 'Animated and royal woven capes', sortOrder: 2 },
  { id: 'glasses', name: '3D Glasses', faName: 'عینک سه‌بعدی', description: 'Futuristic visors, shades & tactical HUDs', sortOrder: 3 },
  { id: 'hats', name: 'Hats', faName: 'کلاه و تاج', description: 'Crowns, helmets, beanies & celestial halos', sortOrder: 4 },
  { id: 'back', name: 'Back Accessories', faName: 'اکسسوری پشت', description: 'Jetpacks, backpacks & floating rings', sortOrder: 5 },
  { id: 'wings', name: 'Wings', faName: 'بال‌ها', description: 'Animated dragon and seraphim wings', sortOrder: 6 },
  { id: 'accessories', name: '3D Accessories', faName: 'اکسسوری سه‌بعدی', description: 'Floating crystals, robots & energy orbs', sortOrder: 7 },
  { id: 'other', name: 'Other Cosmetics', faName: 'سایر آیتم‌ها', description: 'Pets, shoulder companions & aura effects', sortOrder: 8 },
];

// No default/seeded products — only cosmetics explicitly uploaded by the admin appear in KOMA Store.
export function buildSeedStoreProducts(): StoreProductRecord[] {
  return [];
}

export function isValidMinecraftUuid(uuid: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid);
}

export function formatMinecraftUuidDashed(raw: string): string | null {
  const clean = raw.trim().toLowerCase().replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/.test(clean)) return null;
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

export function mapStoreCategoryToClothesSlot(
  category: Exclude<StoreCategoryId, 'all'>
): 'skin' | 'capes' | 'glasses' | 'hats' | 'back' | 'other' {
  switch (category) {
    case 'skins':
      return 'skin';
    case 'capes':
      return 'capes';
    case 'glasses':
      return 'glasses';
    case 'hats':
      return 'hats';
    case 'back':
    case 'wings':
      return 'back';
    case 'accessories':
    case 'other':
    default:
      return 'other';
  }
}
