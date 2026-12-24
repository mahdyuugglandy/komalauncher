import type {
  AccountProfile,
  ContentKind,
  Installation,
  InstalledContentItem,
  JavaRuntime,
  CosmeticProfile,
  LauncherSettings,
  ServerEntry,
  SkinEntry,
} from '../types/launcher';

interface KomaNativeBridge {
  ping(): string;
  getLauncherInfo(): string;
  getFullState(): string;
  getSettings(): string;
  updateSettings(jsonPatch: string): boolean;
  detectJava(): string;
  testJavaRuntime(path: string): string;
  installManagedJava(major: number): boolean;
  getInstallations(): string;
  saveInstallation(json: string): boolean;
  deleteInstallation(id: string): boolean;
  selectInstallation(id: string): void;
  getRealDiskUsage(installationId: string): string;
  fetchMinecraftVersions(): string;
  getLoaderVersions(loader: string, mcVersion: string): string;
  installMinecraftVersion(versionId: string, loader: string, loaderVersion: string): boolean;
  installModrinthProject(projectId: string, kind: string, installationId: string): boolean;
  installModrinthProjectVersion?(projectId: string, kind: string, installationId: string, versionId: string): boolean;
  scanInstalledContent(installationId: string, kind: string): string;
  toggleContentFile(installationId: string, kind: string, fileName: string, enabled: boolean): boolean;
  deleteContentFile(installationId: string, kind: string, fileName: string): boolean;
  listKomaMods?(installationId: string): string;
  installKomaMod?(installationId: string, modId: string): boolean;
  uninstallKomaMod?(installationId: string, modId: string): boolean;
  getAccounts(): string;
  createOfflineAccount(username: string): string;
  startMicrosoftLogin(optionalClientId: string): boolean;
  cancelMicrosoftLogin(): void;
  setActiveAccount(id: string): void;
  removeAccount(id: string): boolean;
  getServers(): string;
  pingServer(address: string): string;
  saveServer(json: string): boolean;
  deleteServer(id: string): boolean;
  getWorlds(): string;
  scanWorlds(installationId: string): string;
  backupWorld(installationId: string, worldFolderName: string): string;
  restoreWorldBackup(installationId: string, worldFolderName: string, backupFileName: string): string;
  deleteWorld(installationId: string, worldFolderName: string): boolean;
  getSkins(): string;
  saveSkin(json: string): boolean;
  setActiveSkin(id: string): boolean;
  deleteSkin(id: string): boolean;
  getCosmeticProfile?(playerUuid: string): string;
  saveCosmeticProfile?(playerUuid: string, json: string): boolean;
  getCosmeticsDirectory?(): string;
  listCachedCosmeticAssets?(): string;
  readCachedCosmeticAsset?(productId: string): string;
  syncCosmeticInventoryCache?(itemsJson: string): string;
  getDownloads(): string;
  getLaunchState(): string;
  startDownload(title: string, category: string, source: string, sizeMb: number): boolean;
  pauseDownload(id: string): boolean;
  resumeDownload(id: string): boolean;
  cancelDownload(id: string): boolean;
  clearCompletedDownloads(): void;
  openFolder(installationId: string, subFolder: string): boolean;
  launchMinecraft(installationId: string): string;
  stopMinecraft(): void;
  showNotification(title: string, message: string, type: string): void;
  computeOfflineUuid(username: string): string;
  windowMinimize(): void;
  windowToggleMaximize(): void;
  windowToggleFullscreen(): void;
  windowClose(): void;
  checkForUpdates(optionalUrl: string): string;
  checkForUpdatesAsync(optionalUrl: string): void;
  downloadUpdate(): boolean;
  cancelUpdateDownload(): void;
  installUpdateAndRestart(): boolean;
  runBootstrapChecks(optionalManifestUrl: string, optionalStatusUrl: string): void;
  checkDifferentialUpdates(optionalManifestUrl: string, forceRehash: boolean): string;
  startDifferentialUpdate(): boolean;
  cancelDifferentialUpdate(): void;
  installDifferentialUpdateAndRestart(): boolean;
  getSystemMetrics(): string;
}

export interface DesktopLauncherInfo {
  name: string;
  version: string;
  runtime: string;
  javaVersion: string;
  osName: string;
  osArch: string;
  dataRoot: string;
  databaseFile: string;
  instancesDir?: string;
  hasMsClientId?: boolean;
}

export interface DesktopJavaProbe {
  ok: boolean;
  version?: string;
  major?: number;
  vendor?: string;
  arch?: string;
  output: string;
}

export interface DesktopPingResult {
  online: boolean;
  playersOnline: number;
  playersMax: number;
  latencyMs: number;
  serverVersion: string;
  motd: string;
  resolvedHost: string;
  resolvedPort: number;
}

export interface DesktopWorldItem {
  id: string;
  name: string;
  folderName: string;
  mcVersion: string;
  gameMode: string;
  lastPlayed: string;
  sizeMb: number;
  backups: string[];
}

export interface DesktopDiskUsage {
  modsMb: number;
  resourcePacksMb: number;
  shaderPacksMb: number;
  worldsMb: number;
  instanceMb: number;
  assetsMb: number;
  librariesMb: number;
  versionsMb: number;
  runtimesMb: number;
  backupsMb: number;
  totalMb: number;
  totalBytes: number;
}

declare global {
  interface Window {
    komaBridge?: KomaNativeBridge;
    __KOMA_DESKTOP__?: boolean;
    __onKomaEvent?: (eventName: string, payload: Record<string, unknown>) => void;
  }
}

export function getDesktopBridge(): KomaNativeBridge | null {
  if (typeof window === 'undefined') return null;
  return window.komaBridge || null;
}

export function isDesktopHost(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.__KOMA_DESKTOP__ || window.komaBridge);
}

export function fetchDesktopInfo(): DesktopLauncherInfo | null {
  try {
    const raw = getDesktopBridge()?.getLauncherInfo();
    return raw ? (JSON.parse(raw) as DesktopLauncherInfo) : null;
  } catch {
    return null;
  }
}

export function fetchDesktopJavaRuntimes(): JavaRuntime[] | null {
  try {
    const raw = getDesktopBridge()?.detectJava();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as JavaRuntime[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function testDesktopJavaRuntime(path: string): DesktopJavaProbe | null {
  try {
    const raw = getDesktopBridge()?.testJavaRuntime(path);
    return raw ? (JSON.parse(raw) as DesktopJavaProbe) : null;
  } catch {
    return null;
  }
}

export function installDesktopManagedJava(major: number): boolean {
  try {
    return Boolean(getDesktopBridge()?.installManagedJava(major));
  } catch {
    return false;
  }
}

export interface DesktopFullState {
  dataRoot: string;
  instancesDir: string;
  settings: Partial<LauncherSettings>;
  installations: Installation[];
  selectedInstallationId: string;
  accounts: AccountProfile[];
  activeAccountId: string;
  servers: ServerEntry[];
  skins: SkinEntry[];
  javaRuntimes: JavaRuntime[];
}

export function fetchDesktopFullState(): DesktopFullState | null {
  try {
    const raw = getDesktopBridge()?.getFullState();
    return raw ? (JSON.parse(raw) as DesktopFullState) : null;
  } catch {
    return null;
  }
}

export function fetchDesktopInstallations(): Installation[] | null {
  try {
    const raw = getDesktopBridge()?.getInstallations();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Installation[];
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveDesktopInstallation(inst: Installation): boolean {
  try {
    return Boolean(getDesktopBridge()?.saveInstallation(JSON.stringify(inst)));
  } catch {
    return false;
  }
}

export function deleteDesktopInstallation(id: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.deleteInstallation(id));
  } catch {
    return false;
  }
}

export function selectDesktopInstallation(id: string): void {
  try {
    getDesktopBridge()?.selectInstallation(id);
  } catch {
    // ignore
  }
}

export function fetchDesktopDiskUsage(installationId: string): DesktopDiskUsage | null {
  try {
    const raw = getDesktopBridge()?.getRealDiskUsage(installationId);
    return raw ? (JSON.parse(raw) as DesktopDiskUsage) : null;
  } catch {
    return null;
  }
}

export function installDesktopMinecraftVersion(versionId: string, loader: string, loaderVersion: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.installMinecraftVersion(versionId, loader, loaderVersion));
  } catch {
    return false;
  }
}

export function installDesktopModrinthProject(
  projectId: string,
  kind: ContentKind,
  installationId: string,
  versionId?: string
): boolean {
  try {
    const bridge = getDesktopBridge();
    if (!bridge) return false;
    if (versionId && versionId.trim() && bridge.installModrinthProjectVersion) {
      return Boolean(bridge.installModrinthProjectVersion(projectId, kind, installationId, versionId.trim()));
    }
    return Boolean(bridge.installModrinthProject(projectId, kind, installationId));
  } catch {
    return false;
  }
}

export function scanDesktopInstalledContent(installationId: string, kind: ContentKind): InstalledContentItem[] | null {
  try {
    const raw = getDesktopBridge()?.scanInstalledContent(installationId, kind);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as InstalledContentItem[];
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function toggleDesktopContentFile(installationId: string, kind: ContentKind, fileName: string, enabled: boolean): boolean {
  try {
    return Boolean(getDesktopBridge()?.toggleContentFile(installationId, kind, fileName, enabled));
  } catch {
    return false;
  }
}

export function deleteDesktopContentFile(installationId: string, kind: ContentKind, fileName: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.deleteContentFile(installationId, kind, fileName));
  } catch {
    return false;
  }
}

export interface KomaModStatus {
  id: string;
  mcVersion: string;
  loader: string;
  compatible: boolean;
  bundledAvailable: boolean;
  installed: boolean;
  enabled: boolean;
  fileName: string;
}

export function listDesktopKomaMods(installationId: string): KomaModStatus[] | null {
  try {
    const raw = getDesktopBridge()?.listKomaMods?.(installationId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as KomaModStatus[];
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function installDesktopKomaMod(installationId: string, modId: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.installKomaMod?.(installationId, modId));
  } catch {
    return false;
  }
}

export function uninstallDesktopKomaMod(installationId: string, modId: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.uninstallKomaMod?.(installationId, modId));
  } catch {
    return false;
  }
}

export function pauseDesktopDownload(id: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.pauseDownload(id));
  } catch {
    return false;
  }
}

export function resumeDesktopDownload(id: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.resumeDownload(id));
  } catch {
    return false;
  }
}

export function cancelDesktopDownload(id: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.cancelDownload(id));
  } catch {
    return false;
  }
}

export function clearDesktopDownloads(): void {
  try {
    getDesktopBridge()?.clearCompletedDownloads();
  } catch {
    // ignore
  }
}

export function createDesktopOfflineAccount(username: string): AccountProfile | null {
  try {
    const raw = getDesktopBridge()?.createOfflineAccount(username);
    return raw ? (JSON.parse(raw) as AccountProfile) : null;
  } catch {
    return null;
  }
}

export function startDesktopMicrosoftLogin(clientId = ''): boolean {
  try {
    return Boolean(getDesktopBridge()?.startMicrosoftLogin(clientId));
  } catch {
    return false;
  }
}

export function cancelDesktopMicrosoftLogin(): void {
  try {
    getDesktopBridge()?.cancelMicrosoftLogin();
  } catch {
    // ignore
  }
}

export function setDesktopActiveAccount(id: string): void {
  try {
    getDesktopBridge()?.setActiveAccount(id);
  } catch {
    // ignore
  }
}

export function removeDesktopAccount(id: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.removeAccount(id));
  } catch {
    return false;
  }
}

export function saveDesktopSkin(skin: SkinEntry): boolean {
  try {
    return Boolean(getDesktopBridge()?.saveSkin(JSON.stringify(skin)));
  } catch {
    return false;
  }
}

export function setDesktopActiveSkin(id: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.setActiveSkin(id));
  } catch {
    return false;
  }
}

export function deleteDesktopSkin(id: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.deleteSkin(id));
  } catch {
    return false;
  }
}

export function fetchDesktopCosmeticProfile(playerUuid: string): CosmeticProfile | null {
  try {
    const raw = getDesktopBridge()?.getCosmeticProfile?.(playerUuid);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CosmeticProfile;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveDesktopCosmeticProfile(profile: CosmeticProfile): boolean {
  try {
    return Boolean(getDesktopBridge()?.saveCosmeticProfile?.(profile.playerUuid, JSON.stringify(profile)));
  } catch {
    return false;
  }
}

export function getDesktopCosmeticsDirectory(): string | null {
  try {
    return getDesktopBridge()?.getCosmeticsDirectory?.() || null;
  } catch {
    return null;
  }
}

export interface DesktopCosmeticAssetMeta {
  productId: string;
  fileName: string;
  ext: string;
  sourceUrl: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface DesktopCosmeticCacheSyncResult {
  ok: boolean;
  dir?: string;
  downloaded: number;
  skipped: number;
  removed: number;
  failed: number;
  error?: string;
  assets?: Record<string, DesktopCosmeticAssetMeta>;
}

export function isDesktopCosmeticCacheAvailable(): boolean {
  const bridge = getDesktopBridge();
  return Boolean(bridge?.syncCosmeticInventoryCache && bridge?.readCachedCosmeticAsset);
}

export function listDesktopCosmeticAssets(): Record<string, DesktopCosmeticAssetMeta> {
  try {
    const raw = getDesktopBridge()?.listCachedCosmeticAssets?.();
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DesktopCosmeticAssetMeta>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function readDesktopCosmeticAsset(productId: string): string | null {
  try {
    const dataUrl = getDesktopBridge()?.readCachedCosmeticAsset?.(productId);
    return dataUrl && dataUrl.startsWith('data:') ? dataUrl : null;
  } catch {
    return null;
  }
}

export function syncDesktopCosmeticAssets(
  items: Array<{ productId: string; url?: string; ext?: string }>
): DesktopCosmeticCacheSyncResult | null {
  try {
    const bridge = getDesktopBridge();
    if (!bridge?.syncCosmeticInventoryCache) return null;
    const raw = bridge.syncCosmeticInventoryCache(JSON.stringify(items));
    if (!raw) return null;
    return JSON.parse(raw) as DesktopCosmeticCacheSyncResult;
  } catch {
    return null;
  }
}

export function pingDesktopServer(address: string): DesktopPingResult | null {
  try {
    const raw = getDesktopBridge()?.pingServer(address);
    return raw ? (JSON.parse(raw) as DesktopPingResult) : null;
  } catch {
    return null;
  }
}

export function saveDesktopServer(srv: ServerEntry): boolean {
  try {
    return Boolean(getDesktopBridge()?.saveServer(JSON.stringify(srv)));
  } catch {
    return false;
  }
}

export function deleteDesktopServer(id: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.deleteServer(id));
  } catch {
    return false;
  }
}

export function scanDesktopWorlds(installationId: string): DesktopWorldItem[] | null {
  try {
    const raw = getDesktopBridge()?.scanWorlds(installationId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DesktopWorldItem[];
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function backupDesktopWorld(installationId: string, folderName: string): { ok: boolean; backup?: string; error?: string } | null {
  try {
    const raw = getDesktopBridge()?.backupWorld(installationId, folderName);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function restoreDesktopWorldBackup(installationId: string, folderName: string, backupFile: string): { ok: boolean; error?: string } | null {
  try {
    const raw = getDesktopBridge()?.restoreWorldBackup(installationId, folderName, backupFile);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function deleteDesktopWorld(installationId: string, folderName: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.deleteWorld(installationId, folderName));
  } catch {
    return false;
  }
}

export function openDesktopFolder(installationId: string, subFolder: string): boolean {
  try {
    return Boolean(getDesktopBridge()?.openFolder(installationId, subFolder));
  } catch {
    return false;
  }
}

export function syncDesktopSettings(patch: Partial<LauncherSettings>): void {
  try {
    getDesktopBridge()?.updateSettings(JSON.stringify(patch));
  } catch {
    // ignore
  }
}

export function notifyDesktopLaunch(installationId: string): string | null {
  try {
    return getDesktopBridge()?.launchMinecraft(installationId) || null;
  } catch {
    return null;
  }
}

export function notifyDesktopStop(): void {
  try {
    getDesktopBridge()?.stopMinecraft();
  } catch {
    // ignore
  }
}

export function queueDesktopDownload(
  title: string,
  category: string,
  source: string,
  sizeMb: number
): void {
  try {
    getDesktopBridge()?.startDownload(title, category, source, sizeMb);
  } catch {
    // ignore
  }
}

export function pushDesktopNotification(
  title: string,
  message: string,
  type: 'info' | 'success' | 'warning' | 'error'
): void {
  try {
    getDesktopBridge()?.showNotification(title, message, type);
  } catch {
    // ignore
  }
}

export interface DesktopUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  mandatory: boolean;
  name: string;
  releaseDate: string;
  fileName: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  downloadUrl: string;
  sha256: string;
  changelog: string[];
  source: string;
  error: string;
}

export function checkDesktopUpdates(optionalUrl = ''): DesktopUpdateInfo | null {
  try {
    const raw = getDesktopBridge()?.checkForUpdates(optionalUrl);
    return raw ? (JSON.parse(raw) as DesktopUpdateInfo) : null;
  } catch {
    return null;
  }
}

export function checkDesktopUpdatesAsync(optionalUrl = ''): void {
  try {
    getDesktopBridge()?.checkForUpdatesAsync(optionalUrl);
  } catch {
    // ignore
  }
}

export function startDesktopUpdateDownload(): boolean {
  try {
    return Boolean(getDesktopBridge()?.downloadUpdate());
  } catch {
    return false;
  }
}

export function cancelDesktopUpdateDownload(): void {
  try {
    getDesktopBridge()?.cancelUpdateDownload();
  } catch {
    // ignore
  }
}

export function installDesktopUpdateAndRestart(): boolean {
  try {
    return Boolean(getDesktopBridge()?.installUpdateAndRestart());
  } catch {
    return false;
  }
}

export interface DesktopUpdatePlan {
  currentVersion: string;
  latestVersion: string;
  minimumVersion: string;
  mode: 'NONE' | 'PATCH' | 'FULL';
  updateAvailable: boolean;
  repairNeeded: boolean;
  mandatory: boolean;
  maintenance: boolean;
  maintenanceMessage: string;
  estimatedReturn: string;
  signatureVerified: boolean;
  releaseDate: string;
  releaseNotes: string[];
  patchSizeBytes: number;
  fullSizeBytes: number;
  totalManifestFiles: number;
  changedCount: number;
  missingCount: number;
  corruptedCount: number;
  unchangedCount: number;
  error: string;
}

export interface DesktopSystemMetrics {
  jvmHeapUsedMb: number;
  jvmHeapMaxMb: number;
  jvmNonHeapMb: number;
  processCpuPct: number;
  systemCpuPct: number;
  systemRamTotalMb: number;
  systemRamFreeMb: number;
  availableProcessors: number;
  uptimeSeconds: number;
}

export function runDesktopBootstrapChecks(manifestUrl = '', statusUrl = ''): boolean {
  try {
    const bridge = getDesktopBridge();
    if (!bridge?.runBootstrapChecks) return false;
    bridge.runBootstrapChecks(manifestUrl, statusUrl);
    return true;
  } catch {
    return false;
  }
}

export function checkDesktopDifferentialUpdates(manifestUrl = '', forceRehash = false): DesktopUpdatePlan | null {
  try {
    const raw = getDesktopBridge()?.checkDifferentialUpdates(manifestUrl, forceRehash);
    return raw ? (JSON.parse(raw) as DesktopUpdatePlan) : null;
  } catch {
    return null;
  }
}

export function startDesktopDifferentialUpdate(): boolean {
  try {
    return Boolean(getDesktopBridge()?.startDifferentialUpdate());
  } catch {
    return false;
  }
}

export function cancelDesktopDifferentialUpdate(): void {
  try {
    getDesktopBridge()?.cancelDifferentialUpdate();
  } catch {
    // ignore
  }
}

export function installDesktopDifferentialUpdateAndRestart(): boolean {
  try {
    return Boolean(getDesktopBridge()?.installDifferentialUpdateAndRestart());
  } catch {
    return false;
  }
}

export function fetchDesktopSystemMetrics(): DesktopSystemMetrics | null {
  try {
    const raw = getDesktopBridge()?.getSystemMetrics();
    return raw ? (JSON.parse(raw) as DesktopSystemMetrics) : null;
  } catch {
    return null;
  }
}
