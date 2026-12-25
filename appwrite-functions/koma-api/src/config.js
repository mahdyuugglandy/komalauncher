export const DEFAULT_APPWRITE_ENDPOINT = 'https://sgp.cloud.appwrite.io/v1';
export const DEFAULT_APPWRITE_PROJECT_ID = '6b27c21f000868e9a7bc';
export const DEFAULT_DATABASE_ID = '6b27c2cb0008f0845006';

export const TABLES = {
  STORE_PRODUCTS: 'store_products',
  OWNERSHIP: 'cosmetics_ownership',
  PROFILES: 'cosmetics_profiles',
  GAME_TICKETS: 'game_tickets',
  GAME_SESSIONS: 'game_sessions',
  COIN_WALLETS: 'coin_wallets',
  REFERRAL_CODES: 'referral_codes',
  REFERRALS: 'referrals',
  REFERRAL_REWARDS: 'referral_rewards',
  COIN_TRANSACTIONS: 'coin_transactions',
  ECONOMY_SETTINGS: 'economy_settings',
};

export const ADMIN_TEAM_ID = 'admins';
export const GAME_TICKET_TTL_MS = 5 * 60 * 1000;
export const GAME_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
export const MAX_ACTIVE_GAME_SESSIONS = 1000;
export const APPWRITE_TIMEOUT_MS = 8000;

export const STORE_CATEGORIES = [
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

export const VALID_CATEGORIES = new Set([
  'skins',
  'capes',
  'glasses',
  'hats',
  'back',
  'wings',
  'accessories',
  'other',
]);

export const VALID_RARITIES = new Set([
  'COMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
  'MYTHIC',
]);

export const RARITY_RANK = {
  COMMON: 1,
  RARE: 2,
  EPIC: 3,
  LEGENDARY: 4,
  MYTHIC: 5,
};

export const VALID_ATTACHMENTS = new Set([
  'head',
  'face',
  'body',
  'back',
  'rightShoulder',
  'leftShoulder',
  'world',
]);

export const VALID_MODEL_FORMATS = new Set([
  'procedural',
  'glb',
  'gltf',
  'mcjson',
  'texture',
]);

export const MODEL_TEXTURE_SLOTS = ['primary', 'secondary', 'metal', 'glow', 'lens'];

export function getRuntimeConfig() {
  const endpoint = (
    process.env.APPWRITE_FUNCTION_API_ENDPOINT ||
    process.env.APPWRITE_ENDPOINT ||
    DEFAULT_APPWRITE_ENDPOINT
  )
    .trim()
    .replace(/\/+$/, '');

  const projectId = (
    process.env.APPWRITE_FUNCTION_PROJECT_ID ||
    process.env.APPWRITE_PROJECT_ID ||
    DEFAULT_APPWRITE_PROJECT_ID
  ).trim();

  const databaseId = (
    process.env.KOMA_DATABASE_ID ||
    process.env.APPWRITE_DATABASE_ID ||
    DEFAULT_DATABASE_ID
  ).trim();

  const apiKey = (
    process.env.KOMA_API_KEY ||
    process.env.APPWRITE_API_KEY ||
    ''
  ).trim();

  const defaultAllowedOrigins = [
    'https://mahdyuugglandy.github.io',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ];

  const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter((s) => s && s !== '*');

  const allowedOrigins = Array.from(new Set([...defaultAllowedOrigins, ...extraOrigins]));

  const catalogUrl = (process.env.KOMA_PUBLIC_CATALOG_URL || '').trim();

  return {
    endpoint,
    projectId,
    databaseId,
    apiKey,
    allowedOrigins,
    catalogUrl,
  };
}
