export type NavSectionId =
  | 'home'
  | 'play'
  | 'installations'
  | 'versions'
  | 'mods'
  | 'modpacks'
  | 'resource-packs'
  | 'shader-packs'
  | 'worlds'
  | 'servers'
  | 'skins'
  | 'accounts'
  | 'java-manager'
  | 'downloads'
  | 'news'
  | 'settings'
  | 'about';

export type LoaderType = 'Vanilla' | 'Fabric' | 'Forge' | 'NeoForge' | 'Quilt';

export type VersionType = 'release' | 'snapshot' | 'old_beta' | 'old_alpha' | 'rc';

export interface MinecraftVersionItem {
  id: string;
  type: VersionType;
  releaseTime: string;
  url?: string;
  installed?: boolean;
}

export interface Installation {
  id: string;
  name: string;
  description: string;
  minecraftVersion: string;
  loader: LoaderType;
  loaderVersion: string;
  gameDir: string;
  javaId: string;
  minRamMb: number;
  maxRamMb: number;
  jvmArgs: string;
  gameArgs: string;
  resolutionW: number;
  resolutionH: number;
  fullscreen: boolean;
  iconColor: string;
  lastPlayed?: string;
  playTimeHours: number;
}

export interface AccountProfile {
  id: string;
  username: string;
  uuid: string;
  type: 'Microsoft' | 'Offline Profile';
  avatarUrl: string;
  verified: boolean;
  addedAt: string;
}

export interface JavaRuntime {
  id: string;
  name: string;
  version: string;
  major: number;
  vendor: string;
  arch: string;
  path: string;
  isDefault: boolean;
  managed: boolean;
}

export type DownloadStatus = 'queued' | 'downloading' | 'paused' | 'completed' | 'failed' | 'cancelled';

export interface DownloadItem {
  id: string;
  title: string;
  category: 'Version' | 'Loader' | 'Mod' | 'Modpack' | 'Resource Pack' | 'Shader Pack' | 'Java Runtime';
  source: string;
  sizeMb: number;
  downloadedMb: number;
  speedMbps: number;
  progress: number;
  status: DownloadStatus;
  hash: string;
  createdAt: string;
  downloadUrl?: string;
  errorMessage?: string;
}

export type ContentKind = 'mod' | 'modpack' | 'resourcepack' | 'shader';

export interface InstalledContentItem {
  id: string;
  kind: ContentKind;
  name: string;
  author: string;
  version: string;
  mcVersion: string;
  loader: LoaderType | 'Any';
  description: string;
  enabled: boolean;
  iconUrl?: string;
  fileName: string;
  sizeKb: number;
  downloads?: number;
  sha1?: string;
  source: 'Modrinth' | 'Local Import';
}

export interface DiscoveredProject {
  id: string;
  slug: string;
  title: string;
  author: string;
  description: string;
  downloads: number;
  follows: number;
  updated: string;
  categories: string[];
  iconUrl?: string;
  versions: string[];
  loaders: string[];
  projectType: ContentKind;
}

export interface WorldSave {
  id: string;
  name: string;
  folderName?: string;
  mcVersion: string;
  gameMode: 'Survival' | 'Creative' | 'Hardcore' | 'Adventure';
  lastPlayed: string;
  sizeMb: number;
  backups: { id: string; createdAt: string; sizeMb: number }[];
}

export interface ServerEntry {
  id: string;
  name: string;
  address: string;
  group: string;
  description: string;
  online: boolean | null;
  playersOnline: number;
  playersMax: number;
  latencyMs: number | null;
  motd?: string;
  serverVersion?: string;
}

export interface SkinEntry {
  id: string;
  name: string;
  model: 'Classic' | 'Slim';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  imageDataUrl?: string;
  active: boolean;
  addedAt: string;
}

export interface LogLine {
  id: string;
  time: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';
  source: string;
  message: string;
}

export interface NewsEntry {
  id: string;
  title: string;
  category: string;
  date: string;
  summary: string;
  imageUrl?: string;
}

export interface ToastNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

export interface LauncherSettings {
  language: 'en' | 'fa';
  theme: 'dark' | 'light';
  accentColor: string;
  secondaryColor: string;
  backgroundId: string;
  customBackgroundUrl: string;
  backgroundOpacity: number;
  backgroundBlur: boolean;
  blurIntensity: number;
  sidebarCollapsed: boolean;
  defaultRamMb: number;
  defaultMinRamMb: number;
  defaultMcDir: string;
  downloadConcurrency: number;
  downloadRetryCount: number;
  bandwidthLimitMbps: number;
  confirmBeforeDelete: boolean;
  minimizeToTray: boolean;
  autoUpdates: boolean;
  debugLogging: boolean;
  showConsoleOnLaunch: boolean;
  gcType: 'G1GC' | 'ZGC' | 'Shenandoah';
  vsync: boolean;
  fpsLimit: number;
  msClientId?: string;
  updateManifestUrl?: string;
  updateStatusUrl?: string;
  developerMode?: boolean;
}
