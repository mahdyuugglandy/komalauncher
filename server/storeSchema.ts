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
  modelFormat: 'procedural' | 'glb' | 'gltf' | 'texture';
  geometryKey: string;
  attachment: 'head' | 'face' | 'body' | 'back' | 'rightShoulder' | 'leftShoulder' | 'world';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  animated: boolean;
  compatibility: string[];
  price: number; // Always 0 in free release; kept ready for future paid marketplace
  priceCents: number;
  currency: 'USD';
  isFree: boolean;
  enabled: boolean;
  featured: boolean;
  claimCount: number;
  createdAt: string;
  updatedAt: string;
  tags: string[];
}

export interface MinecraftAccountRecord {
  userId: string;
  minecraftUuid: string; // normalized dashed UUID v4 lowercase
  minecraftUuidNoDash: string;
  minecraftUsername: string;
  avatarUrl: string;
  verifiedAt: string;
  verificationSource: 'microsoft_oauth';
  xboxGamertag?: string;
}

export interface CosmeticOwnershipRecord {
  id: string;
  userId: string;
  minecraftUuid: string;
  productId: string;
  claimedAt: string;
  pricePaid: number;
  status: 'OWNED';
  equipped: boolean;
  equippedSlot?: string;
  equippedAt?: string;
}

export interface ClaimHistoryRecord {
  id: string;
  userId: string;
  minecraftUuid: string;
  productId: string;
  productName: string;
  pricePaid: number;
  currency: 'USD';
  claimedAt: string;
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

export function buildSeedStoreProducts(): StoreProductRecord[] {
  const now = '2026-12-20T12:00:00.000Z';
  const baseCompat = ['KOMA Launcher', 'Forge 1.8.9 Mod', 'Java Edition (Classic & Slim)'];
  const items: Array<
    Omit<StoreProductRecord, 'slug' | 'galleryImages' | 'modelUrl' | 'imageUrl' | 'price' | 'priceCents' | 'currency' | 'isFree' | 'enabled' | 'claimCount' | 'createdAt' | 'updatedAt' | 'compatibility'> & {
      compatibility?: string[];
      featured?: boolean;
    }
  > = [
    // SKINS
    {
      id: 'skin-koma-void-walker',
      name: 'KOMA Void Walker Skin',
      category: 'skins',
      rarity: 'EPIC',
      description: 'Signature obsidian armor player skin with neon royal violet accents crafted for KOMA players.',
      modelFormat: 'texture',
      geometryKey: 'skin_preset',
      attachment: 'body',
      primaryColor: '#1E1033',
      secondaryColor: '#5B21B6',
      accentColor: '#C084FC',
      animated: false,
      featured: true,
      tags: ['skin', 'koma', 'purple', 'armor'],
    },
    {
      id: 'skin-cyber-phantom',
      name: 'Cyber Phantom Skin',
      category: 'skins',
      rarity: 'RARE',
      description: 'Stealth cybernetic hoodie skin with glowing cyan visor highlights and crisp pixel shading.',
      modelFormat: 'texture',
      geometryKey: 'skin_preset',
      attachment: 'body',
      primaryColor: '#0F172A',
      secondaryColor: '#0E7490',
      accentColor: '#22D3EE',
      animated: false,
      featured: false,
      tags: ['skin', 'cyber', 'cyan'],
    },
    {
      id: 'skin-royal-sovereign',
      name: 'Royal Sovereign Skin',
      category: 'skins',
      rarity: 'LEGENDARY',
      description: 'Obsidian and brushed gold knight skin tailored to match the Royal Amethyst Crown.',
      modelFormat: 'texture',
      geometryKey: 'skin_preset',
      attachment: 'body',
      primaryColor: '#171722',
      secondaryColor: '#78350F',
      accentColor: '#F59E0B',
      animated: false,
      featured: false,
      tags: ['skin', 'gold', 'knight', 'royal'],
    },

    // CAPES
    {
      id: 'cape-koma-void',
      name: 'KOMA Void Cape',
      category: 'capes',
      rarity: 'LEGENDARY',
      description: 'Signature royal violet woven cape with subtle animated neon edge trim.',
      modelFormat: 'procedural',
      geometryKey: 'cape_animated',
      attachment: 'back',
      primaryColor: '#1E1033',
      secondaryColor: '#5B21B6',
      accentColor: '#C084FC',
      animated: true,
      featured: true,
      tags: ['koma', 'animated', 'purple', 'cape'],
    },
    {
      id: 'cape-amethyst-pulse',
      name: 'Amethyst Pulse Cape',
      category: 'capes',
      rarity: 'EPIC',
      description: 'Animated crystal gradient cape flowing smoothly in the wind.',
      modelFormat: 'procedural',
      geometryKey: 'cape_animated',
      attachment: 'back',
      primaryColor: '#4C1D95',
      secondaryColor: '#9333EA',
      accentColor: '#E879F9',
      animated: true,
      featured: false,
      tags: ['animated', 'crystal', 'neon', 'cape'],
    },
    {
      id: 'cape-royal-gold',
      name: 'Royal Sovereign Cape',
      category: 'capes',
      rarity: 'RARE',
      description: 'Deep obsidian banner framed with brushed royal gold trim.',
      modelFormat: 'procedural',
      geometryKey: 'cape_plain',
      attachment: 'back',
      primaryColor: '#171722',
      secondaryColor: '#3B2F1E',
      accentColor: '#F59E0B',
      animated: false,
      featured: false,
      tags: ['gold', 'royal', 'classic'],
    },
    {
      id: 'cape-cyber-cyan',
      name: 'Cyber Horizon Cape',
      category: 'capes',
      rarity: 'EPIC',
      description: 'Dark slate holographic cape accented with arctic cyan stripes.',
      modelFormat: 'procedural',
      geometryKey: 'cape_animated',
      attachment: 'back',
      primaryColor: '#0F172A',
      secondaryColor: '#0E7490',
      accentColor: '#22D3EE',
      animated: true,
      featured: false,
      tags: ['cyber', 'cyan', 'animated'],
    },

    // WINGS
    {
      id: 'back-void-wings',
      name: 'KOMA Void Wings',
      category: 'wings',
      rarity: 'MYTHIC',
      description: 'Multi-blade crystalline dragon wings with gentle flapping motion and neon violet glow.',
      modelFormat: 'procedural',
      geometryKey: 'back_wings_void',
      attachment: 'back',
      primaryColor: '#1A102E',
      secondaryColor: '#7E22CE',
      accentColor: '#E879F9',
      animated: true,
      featured: true,
      tags: ['wings', 'animated', 'dragon', 'koma'],
    },
    {
      id: 'back-angel-wings',
      name: 'Seraphim Wings',
      category: 'wings',
      rarity: 'LEGENDARY',
      description: 'Layered feathered wings with pearlescent glow and gentle flap cycle.',
      modelFormat: 'procedural',
      geometryKey: 'back_wings_angel',
      attachment: 'back',
      primaryColor: '#F8FAFC',
      secondaryColor: '#CBD5E1',
      accentColor: '#FDE68A',
      animated: true,
      featured: true,
      tags: ['wings', 'angel', 'animated'],
    },

    // 3D GLASSES
    {
      id: 'glasses-neon-visor',
      name: 'KOMA Neon Visor',
      category: 'glasses',
      rarity: 'EPIC',
      description: 'Sleek futuristic wrap-around visor with glowing neon violet lens.',
      modelFormat: 'procedural',
      geometryKey: 'glasses_visor',
      attachment: 'face',
      primaryColor: '#1A1A26',
      secondaryColor: '#5B21B6',
      accentColor: '#C084FC',
      animated: false,
      featured: false,
      tags: ['futuristic', 'visor', 'gaming', 'neon'],
    },
    {
      id: 'glasses-cyber-shades',
      name: 'Cyber Shades',
      category: 'glasses',
      rarity: 'RARE',
      description: 'Angular stealth frames with dark tinted polycarbonate lenses.',
      modelFormat: 'procedural',
      geometryKey: 'glasses_cyber',
      attachment: 'face',
      primaryColor: '#14141C',
      secondaryColor: '#312E81',
      accentColor: '#38BDF8',
      animated: false,
      featured: false,
      tags: ['cyber', 'shades', 'dark'],
    },
    {
      id: 'glasses-pixel-deal',
      name: 'Pixel Legends Shades',
      category: 'glasses',
      rarity: 'COMMON',
      description: 'Classic stepped voxel shades built for Minecraft PvP legends.',
      modelFormat: 'procedural',
      geometryKey: 'glasses_pixel',
      attachment: 'face',
      primaryColor: '#0D0D12',
      secondaryColor: '#1F2937',
      accentColor: '#E5E7EB',
      animated: false,
      featured: false,
      tags: ['pixel', 'pvp', 'classic'],
    },
    {
      id: 'glasses-aviator',
      name: 'Pilot Aviators',
      category: 'glasses',
      rarity: 'RARE',
      description: 'Twin metallic teardrop rims with thin bridge and warm amber tint.',
      modelFormat: 'procedural',
      geometryKey: 'glasses_aviator',
      attachment: 'face',
      primaryColor: '#D97706',
      secondaryColor: '#78350F',
      accentColor: '#FDE68A',
      animated: false,
      featured: false,
      tags: ['aviator', 'metal', 'classic'],
    },
    {
      id: 'glasses-round-scholar',
      name: 'Round Scholar Glasses',
      category: 'glasses',
      rarity: 'COMMON',
      description: 'Minimalist circular frames with clear optical glass lenses.',
      modelFormat: 'procedural',
      geometryKey: 'glasses_round',
      attachment: 'face',
      primaryColor: '#CBD5E1',
      secondaryColor: '#475569',
      accentColor: '#A78BFA',
      animated: false,
      featured: false,
      tags: ['round', 'minimal', 'glass'],
    },
    {
      id: 'glasses-holo-hud',
      name: 'Holo Scouter HUD',
      category: 'glasses',
      rarity: 'EPIC',
      description: 'Asymmetric tactical mono-lens targeting HUD with glowing side arm.',
      modelFormat: 'procedural',
      geometryKey: 'glasses_holo',
      attachment: 'face',
      primaryColor: '#27272A',
      secondaryColor: '#059669',
      accentColor: '#34D399',
      animated: true,
      featured: false,
      tags: ['hud', 'sci-fi', 'tactical'],
    },

    // HATS
    {
      id: 'hat-royal-crown',
      name: 'Royal Amethyst Crown',
      category: 'hats',
      rarity: 'MYTHIC',
      description: 'Forged gold crown inlaid with glowing amethyst jewels.',
      modelFormat: 'procedural',
      geometryKey: 'hat_crown',
      attachment: 'head',
      primaryColor: '#F59E0B',
      secondaryColor: '#B45309',
      accentColor: '#A855F7',
      animated: false,
      featured: true,
      tags: ['crown', 'royal', 'gold'],
    },
    {
      id: 'hat-cyber-helmet',
      name: 'Void Striker Helmet',
      category: 'hats',
      rarity: 'LEGENDARY',
      description: 'Armored futuristic crest helmet with side comms fins.',
      modelFormat: 'procedural',
      geometryKey: 'hat_helmet',
      attachment: 'head',
      primaryColor: '#1E1B2E',
      secondaryColor: '#5B21B6',
      accentColor: '#E879F9',
      animated: false,
      featured: false,
      tags: ['helmet', 'cyber', 'armor'],
    },
    {
      id: 'hat-street-beanie',
      name: 'KOMA Knit Beanie',
      category: 'hats',
      rarity: 'COMMON',
      description: 'Cozy cuffed beanie with a subtle front woven emblem.',
      modelFormat: 'procedural',
      geometryKey: 'hat_beanie',
      attachment: 'head',
      primaryColor: '#2D1B4E',
      secondaryColor: '#171124',
      accentColor: '#C084FC',
      animated: false,
      featured: false,
      tags: ['beanie', 'casual', 'street'],
    },
    {
      id: 'hat-void-cap',
      name: 'Stealth Cap',
      category: 'hats',
      rarity: 'COMMON',
      description: 'Sharp forward-billed cap accented with neon stitching.',
      modelFormat: 'procedural',
      geometryKey: 'hat_cap',
      attachment: 'head',
      primaryColor: '#111827',
      secondaryColor: '#374151',
      accentColor: '#A855F7',
      animated: false,
      featured: false,
      tags: ['cap', 'sport', 'casual'],
    },
    {
      id: 'hat-amethyst-halo',
      name: 'Celestial Halo',
      category: 'hats',
      rarity: 'LEGENDARY',
      description: 'Floating luminescent halo hovering softly above the head.',
      modelFormat: 'procedural',
      geometryKey: 'hat_halo',
      attachment: 'head',
      primaryColor: '#FDE68A',
      secondaryColor: '#F59E0B',
      accentColor: '#FFFFFF',
      animated: true,
      featured: false,
      tags: ['halo', 'floating', 'animated'],
    },
    {
      id: 'hat-wizard',
      name: 'Arcane Wizard Hat',
      category: 'hats',
      rarity: 'EPIC',
      description: 'Wide-brimmed mystic hat with a glowing runic band.',
      modelFormat: 'procedural',
      geometryKey: 'hat_wizard',
      attachment: 'head',
      primaryColor: '#1E1438',
      secondaryColor: '#3B0764',
      accentColor: '#E879F9',
      animated: false,
      featured: false,
      tags: ['wizard', 'fantasy', 'magic'],
    },

    // BACK ACCESSORIES
    {
      id: 'back-jetpack',
      name: 'Orbital Jetpack',
      category: 'back',
      rarity: 'EPIC',
      description: 'Twin-thruster metallic jetpack with violet plasma exhaust cores.',
      modelFormat: 'procedural',
      geometryKey: 'back_jetpack',
      attachment: 'back',
      primaryColor: '#334155',
      secondaryColor: '#0F172A',
      accentColor: '#A855F7',
      animated: true,
      featured: false,
      tags: ['jetpack', 'sci-fi', 'metal'],
    },
    {
      id: 'back-backpack',
      name: 'Explorer Pack',
      category: 'back',
      rarity: 'RARE',
      description: 'Rugged voxel adventure backpack with bedroll and glowing flask.',
      modelFormat: 'procedural',
      geometryKey: 'back_backpack',
      attachment: 'back',
      primaryColor: '#3F2D20',
      secondaryColor: '#1F2937',
      accentColor: '#38BDF8',
      animated: false,
      featured: false,
      tags: ['backpack', 'survival', 'adventure'],
    },
    {
      id: 'back-holo-ring',
      name: 'Chrono Back Ring',
      category: 'back',
      rarity: 'LEGENDARY',
      description: 'Floating geometric energy ring rotating behind the shoulders.',
      modelFormat: 'procedural',
      geometryKey: 'back_holo_ring',
      attachment: 'back',
      primaryColor: '#5B21B6',
      secondaryColor: '#1E1B4B',
      accentColor: '#C084FC',
      animated: true,
      featured: false,
      tags: ['floating', 'ring', 'animated'],
    },
    {
      id: 'back-crystal-mantle',
      name: 'Amethyst Shard Mantle',
      category: 'back',
      rarity: 'EPIC',
      description: 'Fan of levitating crystal shards arrayed behind the torso.',
      modelFormat: 'procedural',
      geometryKey: 'back_crystal_mantle',
      attachment: 'back',
      primaryColor: '#6D28D9',
      secondaryColor: '#4C1D95',
      accentColor: '#F0ABFC',
      animated: true,
      featured: false,
      tags: ['crystal', 'floating', 'animated'],
    },

    // 3D ACCESSORIES
    {
      id: 'other-floating-crystal',
      name: 'Astral Crystal',
      category: 'accessories',
      rarity: 'EPIC',
      description: 'Levitating octahedron crystal orbiting beside your right shoulder.',
      modelFormat: 'procedural',
      geometryKey: 'other_crystal',
      attachment: 'rightShoulder',
      primaryColor: '#7C3AED',
      secondaryColor: '#4C1D95',
      accentColor: '#F0ABFC',
      animated: true,
      featured: false,
      tags: ['crystal', 'floating', 'animated'],
    },
    {
      id: 'other-shoulder-bot',
      name: 'KOMA Mini-Bot',
      category: 'accessories',
      rarity: 'LEGENDARY',
      description: 'Compact hovering companion robot with glowing visor and antenna.',
      modelFormat: 'procedural',
      geometryKey: 'other_robot',
      attachment: 'leftShoulder',
      primaryColor: '#E2E8F0',
      secondaryColor: '#334155',
      accentColor: '#A855F7',
      animated: true,
      featured: true,
      tags: ['robot', 'pet', 'shoulder', 'animated'],
    },
    {
      id: 'other-energy-orbs',
      name: 'Orbiting Void Orbs',
      category: 'accessories',
      rarity: 'MYTHIC',
      description: 'Trio of luminous energy spheres orbiting smoothly around you.',
      modelFormat: 'procedural',
      geometryKey: 'other_orbs',
      attachment: 'world',
      primaryColor: '#7C3AED',
      secondaryColor: '#2563EB',
      accentColor: '#E879F9',
      animated: true,
      featured: false,
      tags: ['orbs', 'aura', 'floating', 'animated'],
    },

    // OTHER COSMETICS (PETS)
    {
      id: 'other-amethyst-slime',
      name: 'Amethyst Slime Pet',
      category: 'other',
      rarity: 'RARE',
      description: 'Translucent bouncing voxel slime resting on your right shoulder.',
      modelFormat: 'procedural',
      geometryKey: 'other_slime',
      attachment: 'rightShoulder',
      primaryColor: '#A855F7',
      secondaryColor: '#6B21A8',
      accentColor: '#FAF5FF',
      animated: true,
      featured: false,
      tags: ['pet', 'slime', 'shoulder', 'cute'],
    },
    {
      id: 'other-shoulder-raven',
      name: 'Void Raven Pet',
      category: 'other',
      rarity: 'EPIC',
      description: 'Dark stylized bird companion perched quietly on your left shoulder.',
      modelFormat: 'procedural',
      geometryKey: 'other_raven',
      attachment: 'leftShoulder',
      primaryColor: '#18181B',
      secondaryColor: '#3F3F46',
      accentColor: '#C084FC',
      animated: true,
      featured: false,
      tags: ['pet', 'bird', 'raven', 'shoulder'],
    },
  ];

  return items.map((item) => ({
    ...item,
    slug: item.id,
    imageUrl: '',
    galleryImages: [],
    modelUrl: '',
    compatibility: item.compatibility || baseCompat,
    price: 0,
    priceCents: 0,
    currency: 'USD',
    isFree: true,
    enabled: true,
    featured: Boolean(item.featured),
    claimCount: 0,
    createdAt: now,
    updatedAt: now,
  }));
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
