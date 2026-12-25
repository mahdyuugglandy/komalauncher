import type {
  AccountProfile,
  Installation,
  InstalledContentItem,
  JavaRuntime,
  LauncherSettings,
  LogLine,
  MinecraftVersionItem,
  NewsEntry,
  ServerEntry,
  SkinEntry,
  WorldSave,
} from '../types/launcher';

export const BUILTIN_BACKGROUNDS = [
  {
    id: 'koma-christmas',
    name: 'Christmas Wonderland',
    url: '/src/assets/images/koma_christmas_scene_1798200045248.jpg',
  },
  {
    id: 'amethyst-valley',
    name: 'Amethyst Valley',
    url: '/src/assets/images/koma_hero_bg_1797621552435.jpg',
  },
  {
    id: 'obsidian-portal',
    name: 'Obsidian Portal',
    url: '/src/assets/images/koma_bg_portal_1797621553458.jpg',
  },
  {
    id: 'void-islands',
    name: 'Void Islands',
    url: '/src/assets/images/koma_bg_void_1797621553207.jpg',
  },
  {
    id: 'fantasy-citadel',
    name: 'Fantasy Citadel',
    url: '/src/assets/images/koma_modpack_fantasy_1797621553661.jpg',
  },
];

export const CHRISTMAS_SCENE_IMG = '/src/assets/images/koma_christmas_scene_1798200045248.jpg';
export const CHRISTMAS_SNOWMAN_IMG = '/src/assets/images/koma_christmas_snowman_1798200044897.jpg';
export const DEFAULT_AVATAR = '/src/assets/images/koma_avatar_default_1797621553150.jpg';
export const MODPACK_COVER = '/src/assets/images/koma_modpack_fantasy_1797621553661.jpg';

export const ACCENT_PRESETS = [
  { name: 'Christmas Holly', accent: '#EF4444', secondary: '#15803D' },
  { name: 'Neon Violet', accent: '#A855F7', secondary: '#5B21B6' },
  { name: 'Royal Amethyst', accent: '#9333EA', secondary: '#4C1D95' },
  { name: 'Electric Indigo', accent: '#818CF8', secondary: '#4338CA' },
  { name: 'Emerald Craft', accent: '#10B981', secondary: '#047857' },
  { name: 'Arctic Cyan', accent: '#06B6D4', secondary: '#0E7490' },
];

export const DEFAULT_SETTINGS: LauncherSettings = {
  language: 'en',
  theme: 'dark',
  accentColor: '#EF4444',
  secondaryColor: '#15803D',
  backgroundId: 'koma-christmas',
  customBackgroundUrl: '',
  backgroundOpacity: 0.42,
  backgroundBlur: false,
  blurIntensity: 6,
  sidebarCollapsed: false,
  defaultRamMb: 4096,
  defaultMinRamMb: 1024,
  defaultMcDir: '',
  downloadConcurrency: 10,
  downloadRetryCount: 3,
  bandwidthLimitMbps: 0,
  confirmBeforeDelete: true,
  minimizeToTray: false,
  autoUpdates: true,
  debugLogging: false,
  showConsoleOnLaunch: true,
  gcType: 'G1GC',
  vsync: true,
  fpsLimit: 165,
  updateManifestUrl: 'https://api.github.com/repos/mahdyuugglandy/komalauncher/releases/latest',
  updateStatusUrl: 'https://mahdyuugglandy.github.io/komalauncher/data/status.json',
  developerMode: false,
};

export const KOMA_CLIENT_VERSION_ID = 'koma-Client 1.8.9';
export const KOMA_CLIENT_BASE_MC = '1.8.9';
export const KOMA_CLIENT_FORGE_VERSION = '11.15.1.2318-1.8.9';

export const KOMA_CLIENT_VERSION: MinecraftVersionItem = {
  id: KOMA_CLIENT_VERSION_ID,
  displayName: KOMA_CLIENT_VERSION_ID,
  type: 'custom',
  releaseTime: 'Custom Client',
  installed: false,
  baseVersion: KOMA_CLIENT_BASE_MC,
  loader: 'Forge',
  loaderVersion: KOMA_CLIENT_FORGE_VERSION,
  custom: true,
};

export const KOMA_CLIENT_INSTALLATION: Installation = {
  id: 'koma-client-1.8.9',
  name: KOMA_CLIENT_VERSION_ID,
  description: 'کلاینت اختصاصی KOMA — Forge 1.8.9 (11.15.1.2318-1.8.9) با پوشه مود اختصاصی',
  minecraftVersion: KOMA_CLIENT_BASE_MC,
  loader: 'Forge',
  loaderVersion: KOMA_CLIENT_FORGE_VERSION,
  gameDir: '',
  javaId: '',
  minRamMb: 1024,
  maxRamMb: 4096,
  jvmArgs: '-XX:+UseG1GC',
  gameArgs: '',
  resolutionW: 1920,
  resolutionH: 1080,
  fullscreen: false,
  iconColor: '#A855F7',
  playTimeHours: 0,
};

// Clean slate for user accounts/servers/worlds; koma-Client 1.8.9 is pre-pinned as the official custom profile
export const INITIAL_ACCOUNTS: AccountProfile[] = [];
export const INITIAL_JAVA_RUNTIMES: JavaRuntime[] = [];
export const INITIAL_INSTALLATIONS: Installation[] = [KOMA_CLIENT_INSTALLATION];
export const INITIAL_CONTENT: InstalledContentItem[] = [];
export const INITIAL_WORLDS: WorldSave[] = [];
export const INITIAL_SERVERS: ServerEntry[] = [];
export const INITIAL_SKINS: SkinEntry[] = [];
export const INITIAL_LOGS: LogLine[] = [];

export const FALLBACK_VERSIONS: MinecraftVersionItem[] = [
  KOMA_CLIENT_VERSION,
  { id: '1.21.4', type: 'release', releaseTime: '2024-12-03', installed: false },
  { id: '1.21.3', type: 'release', releaseTime: '2024-10-23', installed: false },
  { id: '1.21.1', type: 'release', releaseTime: '2024-08-08', installed: false },
  { id: '1.20.6', type: 'release', releaseTime: '2024-04-29', installed: false },
  { id: '1.20.4', type: 'release', releaseTime: '2023-12-07', installed: false },
  { id: '1.20.1', type: 'release', releaseTime: '2023-06-12', installed: false },
  { id: '1.19.4', type: 'release', releaseTime: '2023-03-14', installed: false },
  { id: '1.18.2', type: 'release', releaseTime: '2022-02-28', installed: false },
  { id: '1.17.1', type: 'release', releaseTime: '2021-07-06', installed: false },
  { id: '1.16.5', type: 'release', releaseTime: '2021-01-15', installed: false },
  { id: '1.15.2', type: 'release', releaseTime: '2020-01-21', installed: false },
  { id: '1.14.4', type: 'release', releaseTime: '2019-07-19', installed: false },
  { id: '1.12.2', type: 'release', releaseTime: '2017-09-18', installed: false },
  { id: '1.11.2', type: 'release', releaseTime: '2016-12-21', installed: false },
  { id: '1.10.2', type: 'release', releaseTime: '2016-06-23', installed: false },
  { id: '1.9.4', type: 'release', releaseTime: '2016-05-10', installed: false },
  { id: '1.8.9', type: 'release', releaseTime: '2015-12-09', installed: false },
  { id: '1.7.10', type: 'release', releaseTime: '2014-06-26', installed: false },
  { id: '1.6.4', type: 'release', releaseTime: '2013-09-19', installed: false },
  { id: '1.5.2', type: 'release', releaseTime: '2013-05-02', installed: false },
  { id: '1.2.5', type: 'release', releaseTime: '2012-04-04', installed: false },
  { id: '1.0', type: 'release', releaseTime: '2011-11-18', installed: false },
  { id: '25w06a', type: 'snapshot', releaseTime: '2025-02-05', installed: false },
  { id: 'b1.7.3', type: 'old_beta', releaseTime: '2011-07-08', installed: false },
  { id: 'a1.2.6', type: 'old_alpha', releaseTime: '2010-12-03', installed: false },
];

export const INITIAL_NEWS: NewsEntry[] = [
  {
    id: 'news-1',
    title: 'Minecraft Java Edition 1.21.4 — The Garden Awakens',
    category: 'Release',
    date: 'Dec 2024',
    summary: 'Explore the eerie Pale Garden biome, face the Creaking, and craft with resin blocks.',
    imageUrl: BUILTIN_BACKGROUNDS[0].url,
  },
  {
    id: 'news-2',
    title: 'Fabric Loader 0.16.10 & Sodium 0.6.5 Ready',
    category: 'Modding',
    date: 'Dec 2024',
    summary: 'Improved frame pacing and full Iris shader compatibility for Minecraft 1.21.4.',
    imageUrl: BUILTIN_BACKGROUNDS[1].url,
  },
  {
    id: 'news-3',
    title: 'Obsidian Fantasy Modpack Showcase',
    category: 'Community',
    date: 'Dec 2024',
    summary: 'A curated medieval citadel RPG pack built with performance-first defaults.',
    imageUrl: MODPACK_COVER,
  },
];
