import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AccountProfile,
  ContentKind,
  CosmeticCategory,
  CosmeticItem,
  CosmeticProfile,
  CosmeticTransform,
  DiscoveredProject,
  DownloadItem,
  EquippedCosmetic,
  Installation,
  InstalledContentItem,
  JavaRuntime,
  LauncherSettings,
  LoaderType,
  LogLine,
  MinecraftVersionItem,
  NavSectionId,
  ServerEntry,
  SkinEntry,
  ToastNotification,
  WorldSave,
} from '../types/launcher';
import {
  BUILTIN_BACKGROUNDS,
  DEFAULT_AVATAR,
  DEFAULT_SETTINGS,
  FALLBACK_VERSIONS,
  INITIAL_ACCOUNTS,
  INITIAL_CONTENT,
  INITIAL_INSTALLATIONS,
  INITIAL_JAVA_RUNTIMES,
  INITIAL_LOGS,
  INITIAL_SERVERS,
  INITIAL_SKINS,
  INITIAL_WORLDS,
} from '../data/defaults';
import {
  fetchAdoptiumJavaMeta,
  fetchMinecraftVersions,
  pingMinecraftServerPublic,
  resolveModrinthVersion,
} from '../services/apis';
import {
  backupDesktopWorld,
  cancelDesktopDownload,
  cancelDesktopMicrosoftLogin,
  checkDesktopUpdatesAsync,
  clearDesktopDownloads,
  createDesktopOfflineAccount,
  deleteDesktopContentFile,
  deleteDesktopInstallation,
  deleteDesktopServer,
  deleteDesktopSkin,
  deleteDesktopWorld,
  fetchDesktopCosmeticProfile,
  fetchDesktopDiskUsage,
  fetchDesktopFullState,
  fetchDesktopInfo,
  fetchDesktopInstallations,
  fetchDesktopJavaRuntimes,
  installDesktopManagedJava,
  installDesktopModrinthProject,
  isDesktopHost,
  notifyDesktopLaunch,
  notifyDesktopStop,
  pauseDesktopDownload,
  pingDesktopServer,
  pushDesktopNotification,
  removeDesktopAccount,
  restoreDesktopWorldBackup,
  resumeDesktopDownload,
  saveDesktopCosmeticProfile,
  saveDesktopInstallation,
  saveDesktopServer,
  saveDesktopSkin,
  scanDesktopInstalledContent,
  scanDesktopWorlds,
  selectDesktopInstallation,
  setDesktopActiveAccount,
  setDesktopActiveSkin,
  startDesktopMicrosoftLogin,
  syncDesktopSettings,
  testDesktopJavaRuntime,
  toggleDesktopContentFile,
  type DesktopDiskUsage,
} from '../services/desktopBridge';
import {
  fetchCloudCosmeticProfile,
  syncCosmeticProfileToCloud,
} from '../services/cosmeticsSync';
import { computeOfflineUuid } from '../utils/crypto';
import { DEFAULT_TRANSFORM, findCosmeticById } from '../data/cosmeticsCatalog';

const STORAGE_KEY = 'koma_launcher_state_v2';
const LEGACY_STORAGE_KEY = 'koma_launcher_state_v1';

interface LaunchState {
  status: 'idle' | 'preparing' | 'running';
  stage: string;
  progress: number;
  lastCommand: string;
  startedAt?: string;
  pid?: number;
}

export interface MsAuthDeviceState {
  status: 'idle' | 'waiting' | 'error';
  userCode?: string;
  verificationUri?: string;
  expiresInSec?: number;
  error?: string;
}

interface LauncherContextValue {
  activeSection: NavSectionId;
  setActiveSection: (section: NavSectionId) => void;
  settings: LauncherSettings;
  updateSettings: (patch: Partial<LauncherSettings>) => void;
  resetSettings: () => void;
  resolvedBackgroundUrl: string;

  installations: Installation[];
  selectedInstallationId: string;
  selectedInstallation: Installation | null;
  setSelectedInstallationId: (id: string) => void;
  createInstallation: (inst: Omit<Installation, 'id' | 'playTimeHours'>) => void;
  updateInstallation: (id: string, patch: Partial<Installation>) => void;
  duplicateInstallation: (id: string) => void;
  deleteInstallation: (id: string) => void;
  diskUsage: DesktopDiskUsage | null;
  refreshDiskUsage: () => void;

  versions: MinecraftVersionItem[];
  versionsSource: 'live' | 'cached';
  versionsLoading: boolean;
  refreshVersions: () => Promise<void>;

  accounts: AccountProfile[];
  activeAccountId: string;
  activeAccount: AccountProfile | null;
  setActiveAccountId: (id: string) => void;
  addAccount: (username: string, type: 'Microsoft' | 'Offline Profile') => void;
  removeAccount: (id: string) => void;
  msAuthState: MsAuthDeviceState;
  startMicrosoftLogin: (optionalClientId?: string) => void;
  cancelMicrosoftLogin: () => void;

  javaRuntimes: JavaRuntime[];
  addJavaRuntime: (rt: Omit<JavaRuntime, 'id' | 'isDefault' | 'managed'>) => void;
  removeJavaRuntime: (id: string) => void;
  setDefaultJavaRuntime: (id: string) => void;
  installManagedJava: (major: number) => void;
  testJavaRuntime: (rt: JavaRuntime) => void;

  downloads: DownloadItem[];
  queueDownload: (item: {
    title: string;
    category: DownloadItem['category'];
    source: string;
    sizeMb: number;
    hash?: string;
    downloadUrl?: string;
    onComplete?: () => void;
  }) => void;
  installModrinthProject: (project: DiscoveredProject, kind: ContentKind, preferredVersionId?: string) => Promise<void>;
  pauseDownload: (id: string) => void;
  resumeDownload: (id: string) => void;
  cancelDownload: (id: string) => void;
  retryDownload: (id: string) => void;
  clearCompletedDownloads: () => void;

  content: InstalledContentItem[];
  refreshContent: (kind?: ContentKind) => void;
  addContentItem: (item: Omit<InstalledContentItem, 'id'>) => void;
  toggleContentEnabled: (id: string) => void;
  removeContentItem: (id: string) => void;
  getContentByKind: (kind: ContentKind) => InstalledContentItem[];

  worlds: WorldSave[];
  refreshWorlds: () => void;
  backupWorld: (id: string) => void;
  restoreWorldBackup: (worldId: string, backupId: string) => void;
  importWorld: (name: string, mcVersion: string, gameMode: WorldSave['gameMode']) => void;
  deleteWorld: (id: string) => void;

  servers: ServerEntry[];
  addServer: (srv: Omit<ServerEntry, 'id' | 'online' | 'playersOnline' | 'playersMax' | 'latencyMs'>) => void;
  updateServer: (id: string, patch: Partial<ServerEntry>) => void;
  deleteServer: (id: string) => void;
  pingServer: (id: string) => void;

  skins: SkinEntry[];
  activeSkin: SkinEntry | null;
  setActiveSkin: (id: string) => void;
  addSkin: (skin: Omit<SkinEntry, 'id' | 'active' | 'addedAt'>) => void;
  deleteSkin: (id: string) => void;

  cosmeticProfile: CosmeticProfile;
  cosmeticSaving: boolean;
  setSkinModel: (model: 'Classic' | 'Slim') => void;
  equipCosmetic: (item: CosmeticItem, customTransform?: CosmeticTransform) => void;
  unequipCosmetic: (category: Exclude<CosmeticCategory, 'skin'>) => void;
  updateEquippedCosmetic: (
    category: Exclude<CosmeticCategory, 'skin'>,
    patch: Partial<Omit<EquippedCosmetic, 'category'>>
  ) => void;
  setActiveCape: (capeId: string | null, customColor?: string) => void;
  setCustomCapeTexture: (dataUrl: string | null) => void;
  addCustomCosmeticAsset: (asset: Omit<CosmeticItem, 'id' | 'addedAt'>) => CosmeticItem;
  upsertSyncedCosmetic: (item: CosmeticItem) => void;
  pruneSyncedCosmetics: (keepProductIds: string[]) => void;
  removeCustomCosmeticAsset: (id: string) => void;
  saveCosmeticProfileChanges: () => Promise<void>;

  logs: LogLine[];
  addLog: (level: LogLine['level'], source: string, message: string) => void;
  clearLogs: () => void;

  launchState: LaunchState;
  launchGame: (installationId?: string) => void;
  stopGame: () => void;

  notifications: ToastNotification[];
  notify: (title: string, message: string, type?: ToastNotification['type']) => void;
  dismissNotification: (id: string) => void;

  isBgDrawerOpen: boolean;
  setIsBgDrawerOpen: (open: boolean) => void;
}

const LauncherContext = createContext<LauncherContextValue | null>(null);

function nowTime() {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
}

function loadPersisted() {
  try {
    // Purge legacy pre-populated test data cache from earlier versions
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function mapJavaStatus(raw: string | undefined): DownloadItem['status'] {
  const s = (raw || '').toLowerCase();
  if (s === 'completed') return 'completed';
  if (s === 'paused') return 'paused';
  if (s === 'cancelled') return 'cancelled';
  if (s === 'failed') return 'failed';
  if (s === 'queued') return 'queued';
  return 'downloading';
}

export function LauncherProvider({ children }: { children: React.ReactNode }) {
  const persisted = useMemo(() => loadPersisted(), []);

  const [activeSection, setActiveSection] = useState<NavSectionId>(() => {
    const raw = persisted?.activeSection;
    if (!raw) return 'home';
    if (raw === 'skins') return 'clothes';
    return raw as NavSectionId;
  });
  const sanitizedPersistedDir = (() => {
    const raw = String(persisted?.settings?.defaultMcDir || '');
    return raw.toLowerCase().replace(/\//g, '\\').startsWith('c:\\users\\player') ? '' : raw;
  })();

  const [settings, setSettings] = useState<LauncherSettings>({
    ...DEFAULT_SETTINGS,
    ...(persisted?.settings || {}),
    defaultMcDir: sanitizedPersistedDir,
  });
  const [installations, setInstallations] = useState<Installation[]>(
    Array.isArray(persisted?.installations)
      ? persisted.installations.map((inst: Installation) => ({
          ...inst,
          gameDir: String(inst.gameDir || '').toLowerCase().replace(/\//g, '\\').startsWith('c:\\users\\player')
            ? ''
            : inst.gameDir,
        }))
      : INITIAL_INSTALLATIONS
  );
  const [selectedInstallationId, setSelectedInstallationIdState] = useState<string>(
    persisted?.selectedInstallationId || INITIAL_INSTALLATIONS[0]?.id || ''
  );
  const [versions, setVersions] = useState<MinecraftVersionItem[]>(FALLBACK_VERSIONS);
  const [versionsSource, setVersionsSource] = useState<'live' | 'cached'>('cached');
  const [versionsLoading, setVersionsLoading] = useState(false);

  const [accounts, setAccounts] = useState<AccountProfile[]>(
    Array.isArray(persisted?.accounts)
      ? persisted.accounts
      : INITIAL_ACCOUNTS.map((a) =>
          a.type === 'Offline Profile' ? { ...a, uuid: computeOfflineUuid(a.username) } : a
        )
  );
  const [activeAccountId, setActiveAccountIdState] = useState<string>(
    persisted?.activeAccountId || INITIAL_ACCOUNTS[0]?.id || ''
  );
  const setActiveAccountId = useCallback((id: string) => {
    setActiveAccountIdState(id);
    if (isDesktopHost()) setDesktopActiveAccount(id);
  }, []);
  const [msAuthState, setMsAuthState] = useState<MsAuthDeviceState>({ status: 'idle' });
  const [javaRuntimes, setJavaRuntimes] = useState<JavaRuntime[]>(
    Array.isArray(persisted?.javaRuntimes) ? persisted.javaRuntimes : INITIAL_JAVA_RUNTIMES
  );
  const [downloads, setDownloads] = useState<DownloadItem[]>(
    Array.isArray(persisted?.downloads) ? persisted.downloads : []
  );
  const [content, setContent] = useState<InstalledContentItem[]>(
    Array.isArray(persisted?.content) ? persisted.content : INITIAL_CONTENT
  );
  const [worlds, setWorlds] = useState<WorldSave[]>(
    Array.isArray(persisted?.worlds) ? persisted.worlds : INITIAL_WORLDS
  );
  const [servers, setServers] = useState<ServerEntry[]>(
    Array.isArray(persisted?.servers) ? persisted.servers : INITIAL_SERVERS
  );
  const [skins, setSkins] = useState<SkinEntry[]>(
    Array.isArray(persisted?.skins) ? persisted.skins : INITIAL_SKINS
  );
  const [cosmeticProfile, setCosmeticProfile] = useState<CosmeticProfile>(() => {
    const existing = persisted?.cosmeticProfile as CosmeticProfile | undefined;
    if (existing && typeof existing === 'object' && existing.equipped) {
      const assets = Array.isArray(existing.customAssets) ? existing.customAssets : [];
      const assetIds = new Set(assets.map((a) => a.id));
      const cleanEquipped: CosmeticProfile['equipped'] = {};
      for (const [slot, item] of Object.entries(existing.equipped)) {
        if (item && assetIds.has(item.itemId)) {
          cleanEquipped[slot as keyof CosmeticProfile['equipped']] = item;
        }
      }
      const cleanCapeId =
        existing.capeId && (assetIds.has(existing.capeId) || Boolean(existing.capeTextureDataUrl))
          ? existing.capeId
          : null;
      const cleanRecent = Array.isArray(existing.recentItemIds)
        ? existing.recentItemIds.filter((id) => assetIds.has(id))
        : [];
      return {
        ...existing,
        capeId: cleanCapeId,
        equipped: cleanEquipped,
        customAssets: assets,
        recentItemIds: cleanRecent,
        syncStatus: existing.syncStatus || 'local',
      };
    }
    const defaultSkin = (Array.isArray(persisted?.skins) ? persisted.skins : INITIAL_SKINS).find(
      (s: SkinEntry) => s.active
    ) || INITIAL_SKINS[0];
    return {
      playerUuid: '',
      username: 'Player',
      selectedSkinId: defaultSkin?.id || '',
      skinModel: defaultSkin?.model || 'Classic',
      capeId: null,
      equipped: {},
      customAssets: [],
      recentItemIds: [],
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    };
  });
  const [cosmeticSaving, setCosmeticSaving] = useState(false);
  const [diskUsage, setDiskUsage] = useState<DesktopDiskUsage | null>(null);
  const [logs, setLogs] = useState<LogLine[]>(INITIAL_LOGS);
  const [notifications, setNotifications] = useState<ToastNotification[]>([]);
  const [isBgDrawerOpen, setIsBgDrawerOpen] = useState(false);
  const [launchState, setLaunchState] = useState<LaunchState>({
    status: 'idle',
    stage: 'Ready to launch',
    progress: 0,
    lastCommand: '',
  });

  const hydratedRef = useRef(false);

  const setSelectedInstallationId = useCallback((id: string) => {
    setSelectedInstallationIdState(id);
    if (isDesktopHost()) selectDesktopInstallation(id);
  }, []);

  // Apply theme, accent CSS variables, and RTL direction
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dir = settings.language === 'fa' ? 'rtl' : 'ltr';
    root.lang = settings.language;
    root.style.setProperty('--koma-accent', settings.accentColor);
    root.style.setProperty('--koma-royal', settings.secondaryColor);
  }, [settings.theme, settings.accentColor, settings.secondaryColor, settings.language]);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          activeSection,
          settings,
          installations,
          selectedInstallationId,
          accounts,
          activeAccountId,
          javaRuntimes,
          downloads: downloads.slice(0, 40),
          content,
          worlds,
          servers,
          skins,
          cosmeticProfile,
        })
      );
    } catch {
      // ignore quota errors
    }
  }, [
    activeSection,
    settings,
    installations,
    selectedInstallationId,
    accounts,
    activeAccountId,
    javaRuntimes,
    downloads,
    content,
    worlds,
    servers,
    skins,
    cosmeticProfile,
  ]);

  const notify = useCallback(
    (title: string, message: string, type: ToastNotification['type'] = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setNotifications((prev) => [{ id, title, message, type }, ...prev].slice(0, 4));
      pushDesktopNotification(title, message, type);
      window.setTimeout(() => {
        setNotifications((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addLog = useCallback((level: LogLine['level'], source: string, message: string) => {
    setLogs((prev) => [
      ...prev.slice(-499),
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: nowTime(),
        level,
        source,
        message,
      },
    ]);
  }, []);

  const refreshVersions = useCallback(async () => {
    setVersionsLoading(true);
    const res = await fetchMinecraftVersions();
    setVersions(res.versions);
    setVersionsSource(res.source);
    setVersionsLoading(false);
    addLog(
      'INFO',
      'VersionManager',
      res.source === 'live'
        ? `Fetched ${res.versions.length} official versions from Mojang manifest v2.`
        : `Using local cached version catalog (${res.versions.length} versions).`
    );
  }, [addLog]);

  const refreshDiskUsage = useCallback(() => {
    if (!isDesktopHost() || !selectedInstallationId) return;
    const usage = fetchDesktopDiskUsage(selectedInstallationId);
    if (usage) setDiskUsage(usage);
  }, [selectedInstallationId]);

  const refreshWorlds = useCallback(() => {
    if (!isDesktopHost() || !selectedInstallationId) return;
    const scanned = scanDesktopWorlds(selectedInstallationId);
    if (scanned) {
      setWorlds(
        scanned.map((w) => ({
          id: w.id,
          name: w.name,
          folderName: w.folderName,
          mcVersion: w.mcVersion,
          gameMode: (w.gameMode as WorldSave['gameMode']) || 'Survival',
          lastPlayed: w.lastPlayed,
          sizeMb: w.sizeMb,
          backups: (w.backups || []).map((b) => ({
            id: b,
            createdAt: b,
            sizeMb: Number((b.match(/\(([\d.]+)\s*MB\)/)?.[1] || 0)),
          })),
        }))
      );
    } else {
      setWorlds([]);
    }
  }, [selectedInstallationId]);

  const refreshContent = useCallback(
    (kindFilter?: ContentKind) => {
      if (!isDesktopHost() || !selectedInstallationId) return;
      const kinds: ContentKind[] = kindFilter
        ? [kindFilter]
        : ['mod', 'modpack', 'resourcepack', 'shader'];
      const scannedByKind = new Map<ContentKind, InstalledContentItem[]>();
      for (const k of kinds) {
        const list = scanDesktopInstalledContent(selectedInstallationId, k);
        if (list) scannedByKind.set(k, list);
      }
      if (scannedByKind.size === 0) return;
      setContent((prev) => {
        const retained = prev.filter((item) => !scannedByKind.has(item.kind));
        const merged: InstalledContentItem[] = [];
        for (const [k, items] of scannedByKind.entries()) {
          for (const diskItem of items) {
            const existingMeta = prev.find(
              (p) => p.kind === k && p.fileName.toLowerCase() === diskItem.fileName.toLowerCase()
            );
            merged.push(
              existingMeta
                ? {
                    ...diskItem,
                    name: existingMeta.name && existingMeta.name !== diskItem.fileName ? existingMeta.name : diskItem.name,
                    author: existingMeta.author && existingMeta.author !== 'Local File' ? existingMeta.author : diskItem.author,
                    version: existingMeta.version && existingMeta.version !== 'On Disk' ? existingMeta.version : diskItem.version,
                    description: existingMeta.description && !existingMeta.description.startsWith('Stored at ')
                      ? existingMeta.description
                      : diskItem.description,
                    iconUrl: existingMeta.iconUrl || diskItem.iconUrl,
                  }
                : diskItem
            );
          }
        }
        return [...merged, ...retained];
      });
    },
    [selectedInstallationId]
  );

  useEffect(() => {
    refreshVersions();
  }, [refreshVersions]);

  // Hydrate real Java host state ONCE per bridge connection
  useEffect(() => {
    const hydrateFromDesktop = () => {
      if (!isDesktopHost() || hydratedRef.current) return;
      hydratedRef.current = true;

      const full = fetchDesktopFullState();
      if (full) {
        if (full.settings) {
          setSettings((prev) => ({
            ...prev,
            ...full.settings,
            defaultMcDir: full.settings.defaultMcDir || full.dataRoot || prev.defaultMcDir,
          }));
        } else if (full.dataRoot) {
          setSettings((prev) => ({ ...prev, defaultMcDir: full.dataRoot }));
        }
        if (Array.isArray(full.javaRuntimes) && full.javaRuntimes.length > 0) {
          setJavaRuntimes(full.javaRuntimes);
        }
        if (Array.isArray(full.installations)) {
          setInstallations(full.installations);
          const sel = full.selectedInstallationId && full.installations.some((i) => i.id === full.selectedInstallationId)
            ? full.selectedInstallationId
            : full.installations[0]?.id || '';
          setSelectedInstallationIdState(sel);
        }
        if (Array.isArray(full.accounts)) {
          setAccounts(full.accounts.map((a) => ({ ...a, avatarUrl: a.avatarUrl || DEFAULT_AVATAR })));
          const accId = full.activeAccountId && full.accounts.some((a) => a.id === full.activeAccountId)
            ? full.activeAccountId
            : full.accounts[0]?.id || '';
          setActiveAccountIdState(accId);
        }
        if (Array.isArray(full.servers)) {
          setServers(full.servers);
        }
        if (Array.isArray(full.skins)) {
          setSkins(full.skins);
        }
        addLog(
          'INFO',
          'DesktopBridge',
          `Connected to JavaFX host (${full.javaRuntimes?.length || 0} real JDK/JRE runtimes · SQLite state loaded).`
        );
        if (full.settings?.autoUpdates !== false) {
          checkDesktopUpdatesAsync(full.settings?.updateManifestUrl || '');
        }
      } else {
        const info = fetchDesktopInfo();
        if (info?.dataRoot) {
          setSettings((prev) => ({
            ...prev,
            defaultMcDir: prev.defaultMcDir && !prev.defaultMcDir.toLowerCase().includes('c:\\users\\player')
              ? prev.defaultMcDir
              : info.dataRoot,
          }));
        }
        const detected = fetchDesktopJavaRuntimes();
        if (detected && detected.length > 0) {
          setJavaRuntimes(detected);
          addLog('INFO', 'DesktopBridge', `Connected to JavaFX host (${detected.length} real JDK/JRE runtimes detected).`);
        }
        const realInsts = fetchDesktopInstallations();
        if (realInsts) {
          setInstallations(realInsts);
          if (realInsts.length > 0) {
            setSelectedInstallationIdState(realInsts[0].id);
          }
        }
      }
    };

    window.addEventListener('koma-bridge-ready', hydrateFromDesktop);
    window.__onKomaEvent = (eventName, payload) => {
      try {
        window.dispatchEvent(new CustomEvent('koma-event', { detail: { eventName, payload } }));
      } catch {
        // ignore
      }
      if (eventName === 'download-updated') {
        const id = String(payload.id || `dl-${Date.now()}`);
        const incoming: DownloadItem = {
          id,
          title: String(payload.title || 'Download'),
          category: (payload.category as DownloadItem['category']) || 'Mod',
          source: String(payload.source || 'Modrinth'),
          sizeMb: Number(payload.sizeMb || 0),
          downloadedMb: Number(payload.downloadedMb || 0),
          speedMbps: Number(payload.speedMbps || 0),
          progress: Number(payload.progress || 0),
          status: mapJavaStatus(String(payload.status || 'Downloading')),
          hash: String(payload.sha1 || ''),
          createdAt: nowTime(),
          errorMessage: payload.errorMessage ? String(payload.errorMessage) : undefined,
        };
        setDownloads((prev) => {
          const exists = prev.findIndex((d) => d.id === id);
          if (exists >= 0) {
            const copy = [...prev];
            copy[exists] = { ...copy[exists], ...incoming };
            return copy;
          }
          return [incoming, ...prev];
        });
      } else if (eventName === 'installation-created') {
        const created = payload.installation as unknown as Installation | undefined;
        if (created && created.id) {
          setInstallations((prev) => {
            const filtered = prev.filter((x) => x.id !== created.id);
            return [created, ...filtered];
          });
          setSelectedInstallationId(created.id);
          addLog('INFO', 'Modpack', `Created isolated modpack installation: ${created.name} (${created.loader} ${created.minecraftVersion})`);
          notify('Modpack Installation Created', `${created.name} is ready as its own installation.`, 'success');
          refreshDiskUsage();
        }
      } else if (eventName === 'download-completed') {
        const title = String(payload.title || 'File');
        const sha1 = String(payload.sha1 || '');
        const kind = payload.kind ? (String(payload.kind) as ContentKind) : undefined;
        const isModpackInstance = Boolean(payload.isModpackInstance);
        addLog('INFO', 'Downloads', `Verified & completed: ${title}${sha1 ? ` (SHA-1 ${sha1.slice(0, 8)}…)` : ''}`);
        notify('Download Complete', `${title} verified and saved.`, 'success');
        refreshDiskUsage();
        if (isModpackInstance) {
          refreshContent();
        } else if (kind === 'modpack') {
          refreshContent();
        } else {
          refreshContent(kind);
        }
      } else if (eventName === 'download-failed') {
        const title = String(payload.title || 'Download');
        const err = String(payload.error || 'Unknown error');
        addLog('ERROR', 'Downloads', `Failed ${title}: ${err}`);
        notify('Download Failed', `${title}: ${err}`, 'error');
      } else if (eventName === 'java-installed') {
        const rt = payload as unknown as JavaRuntime;
        setJavaRuntimes((prev) => [...prev.filter((x) => x.path !== rt.path), rt]);
        addLog('INFO', 'JavaManager', `Installed & probed ${rt.name} (${rt.version}).`);
      } else if (eventName === 'launch-stage') {
        const stage = String(payload.stage || 'Preparing…');
        const progress = Number(payload.progress || 0);
        const running = Boolean(payload.running);
        const pid = typeof payload.pid === 'number' ? payload.pid : undefined;
        const cmd = typeof payload.command === 'string' ? payload.command : undefined;
        setLaunchState((prev) => ({
          ...prev,
          status: running ? 'running' : 'preparing',
          stage,
          progress,
          pid: pid ?? prev.pid,
          lastCommand: cmd || prev.lastCommand,
          startedAt: running ? nowTime() : prev.startedAt,
        }));
        addLog('INFO', 'Launcher', stage);
      } else if (eventName === 'game-log') {
        const level = (String(payload.level || 'INFO').toUpperCase() as LogLine['level']);
        addLog(level, String(payload.source || 'Minecraft'), String(payload.message || ''));
      } else if (eventName === 'launch-exited') {
        const exitCode = Number(payload.exitCode ?? 0);
        const sessionHours = Number(payload.sessionHours ?? 0);
        const totalHours = Number(payload.totalPlayTimeHours ?? 0);
        const instId = String(payload.installationId || '');
        setLaunchState((prev) => ({
          ...prev,
          status: 'idle',
          stage: `Exited (code ${exitCode})`,
          progress: 0,
          pid: undefined,
        }));
        if (instId && totalHours > 0) {
          setInstallations((prev) =>
            prev.map((i) => (i.id === instId ? { ...i, playTimeHours: totalHours } : i))
          );
        }
        addLog(
          exitCode === 0 ? 'INFO' : 'WARN',
          'Minecraft',
          `Process exited with code ${exitCode} (session: ${sessionHours}h).`
        );
        notify('Game Closed', `Exit code ${exitCode} · ${sessionHours}h played.`, exitCode === 0 ? 'info' : 'warning');
      } else if (eventName === 'launch-failed') {
        const reason = String(payload.reason || 'Unknown launch failure');
        setLaunchState((prev) => ({ ...prev, status: 'idle', stage: 'Ready to launch', progress: 0, pid: undefined }));
        addLog('ERROR', 'Launcher', reason);
        notify('Launch Failed', reason, 'error');
      } else if (eventName === 'launch-stopped') {
        setLaunchState((prev) => ({ ...prev, status: 'idle', stage: 'Ready to launch', progress: 0, pid: undefined }));
      } else if (eventName === 'ms-auth-code') {
        setMsAuthState({
          status: 'waiting',
          userCode: String(payload.userCode || ''),
          verificationUri: String(payload.verificationUri || 'https://www.microsoft.com/link'),
          expiresInSec: Number(payload.expiresInSec || 900),
        });
      } else if (eventName === 'ms-auth-success') {
        const profile = payload as unknown as AccountProfile;
        setMsAuthState({ status: 'idle' });
        setAccounts((prev) => [...prev.filter((a) => a.id !== profile.id), { ...profile, avatarUrl: DEFAULT_AVATAR, verified: true }]);
        setActiveAccountId(profile.id);
        notify('Microsoft Connected', `Signed in as ${profile.username}.`, 'success');
      } else if (eventName === 'ms-auth-error') {
        const message = String(payload.message || 'Sign-in failed');
        setMsAuthState({ status: 'error', error: message });
        notify('Sign-In Failed', message, 'error');
      } else if (eventName === 'update-available') {
        const latestVer = String(payload.latestVersion || '');
        const mandatory = Boolean(payload.mandatory);
        if (latestVer) {
          addLog('INFO', 'Updater', `Update ${latestVer} available (${mandatory ? 'mandatory' : 'optional'}).`);
          notify(
            mandatory ? 'Mandatory Update Available' : 'Update Available',
            `KOMA Launcher ${latestVer} is ready. Open About to download and install.`,
            mandatory ? 'warning' : 'info'
          );
        }
      }
    };

    hydrateFromDesktop();
    return () => {
      window.removeEventListener('koma-bridge-ready', hydrateFromDesktop);
    };
  }, [addLog, notify, refreshDiskUsage, refreshContent, setActiveAccountId]);

  // Refresh disk usage, worlds & installed content when selected installation changes on desktop
  useEffect(() => {
    if (!isDesktopHost() || !selectedInstallationId) return;
    refreshDiskUsage();
    refreshWorlds();
    refreshContent();
  }, [selectedInstallationId, refreshDiskUsage, refreshWorlds, refreshContent]);

  const queueDownload = useCallback(
    (payload: {
      title: string;
      category: DownloadItem['category'];
      source: string;
      sizeMb: number;
      hash?: string;
      downloadUrl?: string;
      onComplete?: () => void;
    }) => {
      const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newItem: DownloadItem = {
        id,
        title: payload.title,
        category: payload.category,
        source: payload.source,
        sizeMb: Math.max(0.01, Number(payload.sizeMb.toFixed(2))),
        downloadedMb: 0,
        speedMbps: 0,
        progress: 0,
        status: payload.downloadUrl ? 'completed' : 'queued',
        hash: payload.hash || '',
        createdAt: nowTime(),
        downloadUrl: payload.downloadUrl,
      };
      setDownloads((prev) => [newItem, ...prev]);
      addLog(
        'INFO',
        'Downloads',
        `Recorded ${payload.category}: ${payload.title} (${newItem.sizeMb} MB)${payload.hash ? ` [hash ${payload.hash.slice(0, 10)}…]` : ''}.`
      );
      if (payload.onComplete) payload.onComplete();
    },
    [addLog]
  );

  const installModrinthProject = useCallback(
    async (project: DiscoveredProject, kind: ContentKind, preferredVersionId?: string) => {
      const isModpack = kind === 'modpack';
      const inst = installations.find((i) => i.id === selectedInstallationId) || installations[0];
      if (!isModpack && !inst) {
        notify('No Installation Selected', 'Create an installation profile first before installing content.', 'warning');
        setActiveSection('installations');
        return;
      }
      if (isDesktopHost()) {
        const started = installDesktopModrinthProject(
          project.id,
          kind,
          isModpack ? '' : (inst?.id || ''),
          preferredVersionId
        );
        if (started) {
          addLog(
            'INFO',
            'Modrinth',
            isModpack
              ? `Downloading modpack ${project.title}${preferredVersionId ? ` (version ${preferredVersionId})` : ''} as a new isolated installation…`
              : `Resolving & downloading ${project.title}${preferredVersionId ? ` (version ${preferredVersionId})` : ''} for ${inst.loader} ${inst.minecraftVersion}…`
          );
          notify(
            isModpack ? 'Installing Modpack' : 'Download Started',
            isModpack
              ? `Creating a new installation for ${project.title}…`
              : `Fetching ${project.title} from Modrinth…`,
            'info'
          );
          return;
        }
      }

      // Real Modrinth API v2 file resolution in web preview
      const resolved = await resolveModrinthVersion(
        project.id,
        kind,
        isModpack ? '' : (inst?.minecraftVersion || ''),
        isModpack ? '' : (inst?.loader || ''),
        preferredVersionId
      );
      if (!resolved) {
        notify('Modrinth Unavailable', `Could not resolve a downloadable file for ${project.title}.`, 'error');
        addLog('ERROR', 'Modrinth', `Failed to resolve downloadable version for ${project.title}.`);
        return;
      }

      const sizeMb = Math.max(0.01, resolved.sizeBytes / (1024 * 1024));
      queueDownload({
        title: `${project.title} (${resolved.fileName})`,
        category:
          kind === 'mod'
            ? 'Mod'
            : kind === 'modpack'
            ? 'Modpack'
            : kind === 'resourcepack'
            ? 'Resource Pack'
            : 'Shader Pack',
        source: 'Modrinth API v2',
        sizeMb,
        hash: resolved.sha1 || resolved.sha512,
        downloadUrl: resolved.url,
        onComplete: () => {
          if (isModpack) {
            const rawLoader = (resolved.loaders[0] || 'fabric').toLowerCase();
            const loader: LoaderType =
              rawLoader === 'fabric'
                ? 'Fabric'
                : rawLoader === 'forge'
                ? 'Forge'
                : rawLoader === 'neoforge'
                ? 'NeoForge'
                : rawLoader === 'quilt'
                ? 'Quilt'
                : 'Vanilla';
            const slug = project.slug || project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'modpack';
            const newInst: Installation = {
              id: `mp-${Date.now()}`,
              name: project.title,
              description: project.description || `Modpack ${project.title} (${resolved.versionNumber})`,
              minecraftVersion: resolved.gameVersions[0] || '1.21.4',
              loader,
              loaderVersion: resolved.versionNumber || 'Latest',
              gameDir: settings.defaultMcDir ? `${settings.defaultMcDir}\\instances\\${slug}` : `instances/${slug}`,
              javaId: javaRuntimes[0]?.id || '',
              minRamMb: settings.defaultMinRamMb,
              maxRamMb: Math.max(4096, settings.defaultRamMb),
              jvmArgs: '-XX:+UseG1GC',
              gameArgs: '',
              resolutionW: 1920,
              resolutionH: 1080,
              fullscreen: false,
              iconColor: '#10B981',
              lastPlayed: 'Never',
              playTimeHours: 0,
            };
            setInstallations((prev) => [newInst, ...prev]);
            setSelectedInstallationId(newInst.id);
            notify('Modpack Installation Created', `${newInst.name} was added as its own installation.`, 'success');
            return;
          }
          if (!inst) return;
          setContent((prev) => [
            {
              id: `cnt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              kind,
              name: project.title,
              author: project.author,
              version: resolved.versionNumber,
              mcVersion: inst.minecraftVersion,
              loader:
                kind === 'resourcepack' || kind === 'shader'
                  ? 'Any'
                  : (inst.loader as LoaderType),
              description: project.description,
              enabled: true,
              iconUrl: project.iconUrl,
              fileName: resolved.fileName,
              sizeKb: Math.max(1, Math.round(resolved.sizeBytes / 1024)),
              downloads: project.downloads,
              sha1: resolved.sha1,
              source: 'Modrinth',
            },
            ...prev,
          ]);
        },
      });

      // Trigger real browser file download from official Modrinth CDN
      const a = document.createElement('a');
      a.href = resolved.url;
      a.download = resolved.fileName;
      a.rel = 'noopener noreferrer';
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      notify(
        'Verified Modrinth File Ready',
        `${resolved.fileName} (${sizeMb.toFixed(2)} MB) · SHA-1 ${resolved.sha1.slice(0, 8)}…`,
        'success'
      );
    },
    [installations, selectedInstallationId, javaRuntimes, settings.defaultMcDir, settings.defaultMinRamMb, settings.defaultRamMb, addLog, notify, queueDownload]
  );

  const pauseDownload = useCallback((id: string) => {
    if (isDesktopHost()) pauseDesktopDownload(id);
    setDownloads((prev) =>
      prev.map((d) => (d.id === id && d.status === 'downloading' ? { ...d, status: 'paused', speedMbps: 0 } : d))
    );
  }, []);

  const resumeDownload = useCallback((id: string) => {
    if (isDesktopHost()) resumeDesktopDownload(id);
    setDownloads((prev) =>
      prev.map((d) => (d.id === id && (d.status === 'paused' || d.status === 'failed') ? { ...d, status: 'downloading' } : d))
    );
  }, []);

  const cancelDownload = useCallback((id: string) => {
    if (isDesktopHost()) cancelDesktopDownload(id);
    setDownloads((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: 'cancelled', speedMbps: 0 } : d))
    );
  }, []);

  const retryDownload = useCallback((id: string) => {
    if (isDesktopHost()) {
      resumeDesktopDownload(id);
      return;
    }
    const target = downloads.find((d) => d.id === id);
    if (target?.downloadUrl) {
      window.open(target.downloadUrl, '_blank', 'noopener,noreferrer');
    }
  }, [downloads]);

  const clearCompletedDownloads = useCallback(() => {
    if (isDesktopHost()) clearDesktopDownloads();
    setDownloads((prev) => prev.filter((d) => d.status !== 'completed' && d.status !== 'cancelled'));
  }, []);

  const updateSettings = useCallback((patch: Partial<LauncherSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    syncDesktopSettings(patch);
  }, []);

  const resetSettings = useCallback(() => {
    const dataRoot = isDesktopHost() ? (fetchDesktopInfo()?.dataRoot || '') : '';
    const nextSettings = { ...DEFAULT_SETTINGS, defaultMcDir: dataRoot };
    setSettings(nextSettings);
    if (isDesktopHost()) syncDesktopSettings(nextSettings);
    notify('Settings Reset', 'Launcher preferences restored to defaults.', 'info');
  }, [notify]);

  const resolvedBackgroundUrl = useMemo(() => {
    if (settings.customBackgroundUrl) return settings.customBackgroundUrl;
    return (
      BUILTIN_BACKGROUNDS.find((bg) => bg.id === settings.backgroundId)?.url ||
      BUILTIN_BACKGROUNDS[0].url
    );
  }, [settings.backgroundId, settings.customBackgroundUrl]);

  const selectedInstallation = useMemo<Installation | null>(
    () => installations.find((i) => i.id === selectedInstallationId) || installations[0] || null,
    [installations, selectedInstallationId]
  );

  const activeAccount = useMemo<AccountProfile | null>(
    () => accounts.find((a) => a.id === activeAccountId) || accounts[0] || null,
    [accounts, activeAccountId]
  );

  const activeSkin = useMemo<SkinEntry | null>(
    () => skins.find((s) => s.active) || skins[0] || null,
    [skins]
  );

  const createInstallation = useCallback(
    (inst: Omit<Installation, 'id' | 'playTimeHours'>) => {
      const id = `inst-${Date.now()}`;
      const created: Installation = { ...inst, id, playTimeHours: 0 };
      setInstallations((prev) => [created, ...prev]);
      setSelectedInstallationId(id);
      if (isDesktopHost()) saveDesktopInstallation(created);
      notify('Installation Created', `${inst.name} (${inst.minecraftVersion}) is ready.`, 'success');
      addLog('INFO', 'Installations', `Created installation "${inst.name}" (${inst.loader} ${inst.minecraftVersion}).`);
    },
    [notify, addLog, setSelectedInstallationId]
  );

  const updateInstallation = useCallback(
    (id: string, patch: Partial<Installation>) => {
      setInstallations((prev) =>
        prev.map((i) => {
          if (i.id !== id) return i;
          const updated = { ...i, ...patch };
          if (isDesktopHost()) saveDesktopInstallation(updated);
          return updated;
        })
      );
      notify('Installation Updated', 'Saved profile configuration.', 'success');
    },
    [notify]
  );

  const duplicateInstallation = useCallback(
    (id: string) => {
      const src = installations.find((i) => i.id === id);
      if (!src) return;
      const copy: Installation = {
        ...src,
        id: `inst-${Date.now()}`,
        name: `${src.name} (Copy)`,
        playTimeHours: 0,
      };
      setInstallations((prev) => [copy, ...prev]);
      if (isDesktopHost()) saveDesktopInstallation(copy);
      notify('Installation Duplicated', `Created ${copy.name}.`, 'info');
    },
    [installations, notify]
  );

  const deleteInstallation = useCallback(
    (id: string) => {
      if (isDesktopHost()) deleteDesktopInstallation(id);
      setInstallations((prev) => {
        const next = prev.filter((i) => i.id !== id);
        if (selectedInstallationId === id) {
          setSelectedInstallationId(next[0]?.id || '');
        }
        return next;
      });
      notify('Installation Removed', 'Deleted selected profile.', 'info');
    },
    [selectedInstallationId, notify, setSelectedInstallationId]
  );

  const startMicrosoftLogin = useCallback(
    (optionalClientId?: string) => {
      if (!isDesktopHost()) {
        notify(
          'Desktop Client Required',
          'Live Microsoft OAuth 2.0 Device Code sign-in runs inside the Windows JavaFX desktop app.',
          'warning'
        );
        return;
      }
      setMsAuthState({ status: 'waiting' });
      startDesktopMicrosoftLogin(optionalClientId || settings.msClientId || '');
    },
    [notify, settings.msClientId]
  );

  const cancelMicrosoftLogin = useCallback(() => {
    cancelDesktopMicrosoftLogin();
    setMsAuthState({ status: 'idle' });
  }, []);

  const addAccount = useCallback(
    (username: string, type: 'Microsoft' | 'Offline Profile') => {
      const clean = username.trim();
      if (!clean) return;
      if (type === 'Microsoft') {
        startMicrosoftLogin();
        return;
      }

      if (isDesktopHost()) {
        const created = createDesktopOfflineAccount(clean);
        if (created) {
          setAccounts((prev) => [...prev, { ...created, avatarUrl: DEFAULT_AVATAR, verified: false }]);
          setActiveAccountId(created.id);
          addLog('INFO', 'Auth', `Created offline profile "${created.username}" (UUID v3: ${created.uuid}).`);
          notify('Account Added', `Switched to ${created.username}.`, 'success');
          return;
        }
      }

      const id = `acc-${Date.now()}`;
      const realUuid = computeOfflineUuid(clean);
      const newAcc: AccountProfile = {
        id,
        username: clean,
        uuid: realUuid,
        type: 'Offline Profile',
        avatarUrl: DEFAULT_AVATAR,
        verified: false,
        addedAt: new Date().toISOString().slice(0, 10),
      };
      setAccounts((prev) => [...prev, newAcc]);
      setActiveAccountId(id);
      addLog('INFO', 'Auth', `Added offline profile "${clean}" (UUID v3: ${realUuid}).`);
      notify('Account Added', `Switched to ${clean}.`, 'success');
    },
    [addLog, notify, startMicrosoftLogin]
  );

  const removeAccount = useCallback(
    (id: string) => {
      if (isDesktopHost()) removeDesktopAccount(id);
      setAccounts((prev) => {
        const next = prev.filter((a) => a.id !== id);
        if (activeAccountId === id) setActiveAccountId(next[0]?.id || '');
        return next;
      });
      notify('Account Signed Out', 'Removed profile from KOMA Launcher.', 'info');
    },
    [activeAccountId, notify]
  );

  const addJavaRuntime = useCallback(
    (rt: Omit<JavaRuntime, 'id' | 'isDefault' | 'managed'>) => {
      const id = `java-${Date.now()}`;
      setJavaRuntimes((prev) => [...prev, { ...rt, id, isDefault: prev.length === 0, managed: false }]);
      addLog('INFO', 'JavaManager', `Registered Java runtime ${rt.version} at ${rt.path}.`);
      notify('Java Added', `${rt.name} (${rt.version}) added.`, 'success');
    },
    [addLog, notify]
  );

  const removeJavaRuntime = useCallback(
    (id: string) => {
      setJavaRuntimes((prev) => {
        const next = prev.filter((j) => j.id !== id);
        if (next.length > 0 && !next.some((j) => j.isDefault)) {
          next[0] = { ...next[0], isDefault: true };
        }
        return next;
      });
      notify('Java Removed', 'Removed entry from Java Manager.', 'info');
    },
    [notify]
  );

  const setDefaultJavaRuntime = useCallback(
    (id: string) => {
      setJavaRuntimes((prev) => prev.map((j) => ({ ...j, isDefault: j.id === id })));
      notify('Default Java Updated', 'Updated global default JVM executable.', 'success');
    },
    [notify]
  );

  const testJavaRuntime = useCallback(
    (rt: JavaRuntime) => {
      if (!isDesktopHost()) {
        notify(
          'Desktop Check Required',
          `Executing "${rt.path} -version" requires the Windows JavaFX desktop host.`,
          'info'
        );
        return;
      }
      const probe = testDesktopJavaRuntime(rt.path);
      if (probe?.ok) {
        addLog('INFO', 'JavaManager', `${rt.name}: Java ${probe.version} (${probe.vendor}, ${probe.arch}) verified.`);
        notify('Java Verified', `${probe.vendor} Java ${probe.version} (${probe.arch}) responded cleanly.`, 'success');
      } else {
        addLog('ERROR', 'JavaManager', `${rt.name}: ${probe?.output || 'Probe failed'}`);
        notify('Java Test Failed', probe?.output || 'Executable did not respond.', 'error');
      }
    },
    [addLog, notify]
  );

  const installManagedJava = useCallback(
    (major: number) => {
      if (isDesktopHost()) {
        const ok = installDesktopManagedJava(major);
        if (ok) {
          addLog('INFO', 'JavaManager', `Downloading & SHA-256 verifying Eclipse Temurin ${major} from Adoptium API v3…`);
          notify('Java Download Started', `Installing Eclipse Temurin ${major} LTS…`, 'info');
          return;
        }
      }
      // Web preview: query real Adoptium API v3 metadata & offer direct official download
      fetchAdoptiumJavaMeta(major).then((meta) => {
        if (!meta) {
          notify('Adoptium Unavailable', `Could not reach Adoptium API for Java ${major}.`, 'error');
          return;
        }
        const sizeMb = meta.sizeBytes / (1024 * 1024);
        queueDownload({
          title: `Eclipse Temurin ${major} (${meta.version})`,
          category: 'Java Runtime',
          source: 'Adoptium API v3',
          sizeMb,
          hash: meta.sha256,
          downloadUrl: meta.downloadUrl,
        });
        const a = document.createElement('a');
        a.href = meta.downloadUrl;
        a.download = meta.fileName;
        a.rel = 'noopener noreferrer';
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        notify(
          `Temurin ${major} Ready`,
          `${meta.fileName} (${sizeMb.toFixed(1)} MB) · SHA-256 ${meta.sha256.slice(0, 10)}…`,
          'success'
        );
      });
    },
    [addLog, notify, queueDownload]
  );

  const addContentItem = useCallback((item: Omit<InstalledContentItem, 'id'>) => {
    setContent((prev) => [{ ...item, id: `cnt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` }, ...prev]);
  }, []);

  const toggleContentEnabled = useCallback(
    (id: string) => {
      setContent((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          const nextEnabled = !c.enabled;
          if (isDesktopHost() && selectedInstallationId) {
            toggleDesktopContentFile(selectedInstallationId, c.kind, c.fileName, nextEnabled);
          }
          return { ...c, enabled: nextEnabled };
        })
      );
    },
    [selectedInstallationId]
  );

  const removeContentItem = useCallback(
    (id: string) => {
      const target = content.find((c) => c.id === id);
      if (target && isDesktopHost() && selectedInstallationId) {
        deleteDesktopContentFile(selectedInstallationId, target.kind, target.fileName);
      }
      setContent((prev) => prev.filter((c) => c.id !== id));
      notify('Item Removed', 'Deleted from installation folder.', 'info');
    },
    [content, selectedInstallationId, notify]
  );

  const getContentByKind = useCallback(
    (kind: ContentKind) => content.filter((c) => c.kind === kind),
    [content]
  );

  const backupWorld = useCallback(
    (id: string) => {
      const world = worlds.find((w) => w.id === id);
      if (!world) return;
      if (isDesktopHost()) {
        const res = backupDesktopWorld(selectedInstallationId, world.folderName || world.name);
        if (res?.ok && res.backup) {
          refreshWorlds();
          notify('Backup Created', res.backup, 'success');
          addLog('INFO', 'WorldManager', `Created real ZIP backup: ${res.backup}`);
          return;
        }
        notify('Backup Failed', res?.error || 'World directory not found on disk.', 'error');
        return;
      }
      notify('Desktop Client Required', 'Real ZIP world backups run inside the Windows JavaFX desktop host.', 'info');
    },
    [worlds, selectedInstallationId, refreshWorlds, notify, addLog]
  );

  const restoreWorldBackup = useCallback(
    (worldId: string, backupId: string) => {
      const world = worlds.find((w) => w.id === worldId);
      if (!world) return;
      if (isDesktopHost()) {
        const res = restoreDesktopWorldBackup(selectedInstallationId, world.folderName || world.name, backupId);
        if (res?.ok) {
          refreshWorlds();
          notify('Backup Restored', `Restored ${world.name}.`, 'success');
          addLog('INFO', 'WorldManager', `Restored backup ${backupId} for "${world.name}".`);
          return;
        }
        notify('Restore Failed', res?.error || 'Could not extract backup archive.', 'error');
        return;
      }
      notify('Desktop Client Required', 'Restoring ZIP backups runs inside the Windows JavaFX desktop host.', 'info');
    },
    [worlds, selectedInstallationId, refreshWorlds, notify, addLog]
  );

  const importWorld = useCallback(
    (name: string, mcVersion: string, gameMode: WorldSave['gameMode']) => {
      if (isDesktopHost()) {
        notify(
          'Copy Into saves/ Folder',
          'In the desktop app, place a world folder (containing level.dat) into the profile saves/ folder and click Scan Disk.',
          'info'
        );
        return;
      }
      setWorlds((prev) => [
        {
          id: `world-${Date.now()}`,
          name: name.trim() || 'Imported World',
          folderName: name.trim() || 'Imported World',
          mcVersion,
          gameMode,
          lastPlayed: 'Just added',
          sizeMb: 0,
          backups: [],
        },
        ...prev,
      ]);
      notify('World Entry Added', `Added "${name}".`, 'info');
    },
    [notify]
  );

  const deleteWorld = useCallback(
    (id: string) => {
      const world = worlds.find((w) => w.id === id);
      if (world && isDesktopHost()) {
        deleteDesktopWorld(selectedInstallationId, world.folderName || world.name);
      }
      setWorlds((prev) => prev.filter((w) => w.id !== id));
      notify('World Deleted', 'Removed world save.', 'info');
    },
    [worlds, selectedInstallationId, notify]
  );

  const pingServer = useCallback(
    (id: string) => {
      const target = servers.find((s) => s.id === id);
      if (!target) return;

      setServers((prev) =>
        prev.map((s) => (s.id === id ? { ...s, online: null, latencyMs: null } : s))
      );

      if (isDesktopHost()) {
        // Real Minecraft SLP TCP ping via Java
        window.setTimeout(() => {
          const result = pingDesktopServer(target.address);
          if (result) {
            setServers((prev) =>
              prev.map((s) =>
                s.id === id
                  ? {
                      ...s,
                      online: result.online,
                      playersOnline: result.playersOnline,
                      playersMax: result.playersMax,
                      latencyMs: result.online ? result.latencyMs : null,
                      motd: result.motd,
                      serverVersion: result.serverVersion,
                    }
                  : s
              )
            );
            addLog(
              'INFO',
              'ServerPing',
              `${target.address}: ${result.online ? `Online (${result.playersOnline}/${result.playersMax}, ${result.latencyMs}ms)` : 'Offline'}`
            );
          }
        }, 0);
        return;
      }

      // Real live server status check in browser via mcsrvstat.us API v3
      pingMinecraftServerPublic(target.address).then((result) => {
        setServers((prev) =>
          prev.map((s) =>
            s.id === id
              ? {
                  ...s,
                  online: result.online,
                  playersOnline: result.playersOnline,
                  playersMax: result.playersMax,
                  latencyMs: result.latencyMs,
                  motd: result.motd,
                  serverVersion: result.serverVersion,
                }
              : s
          )
        );
      });
    },
    [servers, addLog]
  );

  const addServer = useCallback(
    (srv: Omit<ServerEntry, 'id' | 'online' | 'playersOnline' | 'playersMax' | 'latencyMs'>) => {
      const newServer: ServerEntry = {
        ...srv,
        id: `srv-${Date.now()}`,
        online: null,
        playersOnline: 0,
        playersMax: 0,
        latencyMs: null,
      };
      setServers((prev) => [newServer, ...prev]);
      if (isDesktopHost()) saveDesktopServer(newServer);
      notify('Server Added', `${srv.name} added. Checking real status…`, 'success');
      // Immediately run real ping
      window.setTimeout(() => {
        if (isDesktopHost()) {
          const r = pingDesktopServer(newServer.address);
          if (r) {
            setServers((prev) =>
              prev.map((s) =>
                s.id === newServer.id
                  ? {
                      ...s,
                      online: r.online,
                      playersOnline: r.playersOnline,
                      playersMax: r.playersMax,
                      latencyMs: r.online ? r.latencyMs : null,
                      motd: r.motd,
                      serverVersion: r.serverVersion,
                    }
                  : s
              )
            );
          }
        } else {
          pingMinecraftServerPublic(newServer.address).then((r) => {
            setServers((prev) =>
              prev.map((s) =>
                s.id === newServer.id
                  ? {
                      ...s,
                      online: r.online,
                      playersOnline: r.playersOnline,
                      playersMax: r.playersMax,
                      latencyMs: r.latencyMs,
                      motd: r.motd,
                      serverVersion: r.serverVersion,
                    }
                  : s
              )
            );
          });
        }
      }, 50);
    },
    [notify]
  );

  const updateServer = useCallback(
    (id: string, patch: Partial<ServerEntry>) => {
      setServers((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const updated = { ...s, ...patch };
          if (isDesktopHost()) saveDesktopServer(updated);
          return updated;
        })
      );
      notify('Server Updated', 'Saved multiplayer server details.', 'success');
    },
    [notify]
  );

  const deleteServer = useCallback(
    (id: string) => {
      if (isDesktopHost()) deleteDesktopServer(id);
      setServers((prev) => prev.filter((s) => s.id !== id));
      notify('Server Removed', 'Deleted from server list.', 'info');
    },
    [notify]
  );

  const setActiveSkin = useCallback(
    (id: string) => {
      let nextModel: 'Classic' | 'Slim' | undefined;
      setSkins((prev) =>
        prev.map((s) => {
          if (s.id === id) nextModel = s.model;
          return { ...s, active: s.id === id };
        })
      );
      setCosmeticProfile((prev) => ({
        ...prev,
        selectedSkinId: id,
        skinModel: nextModel || prev.skinModel,
        updatedAt: new Date().toISOString(),
      }));
      if (isDesktopHost()) setDesktopActiveSkin(id);
      notify('Skin Applied', 'Updated active Minecraft skin selection.', 'success');
    },
    [notify]
  );

  const addSkin = useCallback(
    (skin: Omit<SkinEntry, 'id' | 'active' | 'addedAt'>) => {
      const id = `skin-${Date.now()}`;
      const newSkin: SkinEntry = {
        ...skin,
        id,
        active: true,
        addedAt: new Date().toISOString().slice(0, 10),
      };
      setSkins((prev) => [...prev.map((s) => ({ ...s, active: false })), newSkin]);
      setCosmeticProfile((prev) => ({
        ...prev,
        selectedSkinId: id,
        skinModel: skin.model,
        updatedAt: new Date().toISOString(),
      }));
      if (isDesktopHost()) saveDesktopSkin(newSkin);
      notify('Skin Added', `Saved and applied "${skin.name}".`, 'success');
    },
    [notify]
  );

  const deleteSkin = useCallback((id: string) => {
    if (isDesktopHost()) deleteDesktopSkin(id);
    setSkins((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (!next.some((s) => s.active) && next[0]) next[0] = { ...next[0], active: true };
      return next;
    });
    notify('Skin Deleted', 'Removed skin from library.', 'info');
  }, [notify]);

  // Synchronize cosmetic profile identity with active account UUID (single auth source)
  useEffect(() => {
    const uuid = activeAccount
      ? activeAccount.type === 'Microsoft'
        ? activeAccount.uuid
        : computeOfflineUuid(activeAccount.username)
      : '';
    const uname = activeAccount?.username || 'Player';
    setCosmeticProfile((prev) => {
      if (prev.playerUuid === uuid && prev.username === uname) return prev;
      return {
        ...prev,
        playerUuid: uuid,
        username: uname,
      };
    });
    if (!uuid) return;
    if (isDesktopHost()) {
      const nativeProfile = fetchDesktopCosmeticProfile(uuid);
      if (nativeProfile && nativeProfile.playerUuid === uuid) {
        setCosmeticProfile((prev) => ({
          ...prev,
          ...nativeProfile,
          customAssets: Array.isArray(nativeProfile.customAssets) ? nativeProfile.customAssets : prev.customAssets,
          recentItemIds: Array.isArray(nativeProfile.recentItemIds) ? nativeProfile.recentItemIds : prev.recentItemIds,
        }));
      }
    }
    fetchCloudCosmeticProfile(uuid).then((res) => {
      if (res.ok && res.profile) {
        setCosmeticProfile((prev) => {
          // Only adopt cloud state if it is strictly newer than local edits
          if (new Date(res.profile!.updatedAt).getTime() <= new Date(prev.updatedAt).getTime()) {
            return { ...prev, syncStatus: 'synced' };
          }
          return {
            ...prev,
            capeId: res.profile!.capeId,
            capeColor: res.profile!.capeColor ?? prev.capeColor,
            skinModel: res.profile!.skinModel,
            equipped: { ...prev.equipped, ...res.profile!.equipped },
            updatedAt: res.profile!.updatedAt,
            syncStatus: 'synced',
          };
        });
      }
    });
  }, [activeAccount]);

  const setSkinModel = useCallback((model: 'Classic' | 'Slim') => {
    setCosmeticProfile((prev) => ({
      ...prev,
      skinModel: model,
      updatedAt: new Date().toISOString(),
    }));
    setSkins((prev) => prev.map((s) => (s.active ? { ...s, model } : s)));
  }, []);

  const equipCosmetic = useCallback((item: CosmeticItem, customTransform?: CosmeticTransform) => {
    setCosmeticProfile((prev) => {
      const nextRecent = [item.id, ...prev.recentItemIds.filter((id) => id !== item.id)].slice(0, 12);
      if (item.category === 'capes') {
        return {
          ...prev,
          capeId: item.id,
          capeColor: item.primaryColor,
          capeTextureDataUrl: item.textureDataUrl || undefined,
          recentItemIds: nextRecent,
          updatedAt: new Date().toISOString(),
        };
      }
      // Prevent conflicting accessories on the exact same attachment point
      const nextEquipped: CosmeticProfile['equipped'] = { ...prev.equipped };
      if (item.category === 'other' && (item.attachment === 'leftShoulder' || item.attachment === 'rightShoulder')) {
        const existing = nextEquipped.other;
        if (existing && existing.attachment === item.attachment) {
          delete nextEquipped.other;
        }
      }
      nextEquipped[item.category] = {
        itemId: item.id,
        category: item.category,
        attachment: item.attachment,
        primaryColor: item.primaryColor,
        secondaryColor: item.secondaryColor,
        accentColor: item.accentColor,
        transform: customTransform ? { ...customTransform } : { ...(item.defaultTransform || DEFAULT_TRANSFORM) },
      };
      return {
        ...prev,
        equipped: nextEquipped,
        recentItemIds: nextRecent,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const unequipCosmetic = useCallback((category: Exclude<CosmeticCategory, 'skin'>) => {
    setCosmeticProfile((prev) => {
      if (category === 'capes') {
        return {
          ...prev,
          capeId: null,
          capeTextureDataUrl: undefined,
          updatedAt: new Date().toISOString(),
        };
      }
      const nextEquipped = { ...prev.equipped };
      delete nextEquipped[category];
      return {
        ...prev,
        equipped: nextEquipped,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const updateEquippedCosmetic = useCallback(
    (
      category: Exclude<CosmeticCategory, 'skin'>,
      patch: Partial<Omit<EquippedCosmetic, 'category'>>
    ) => {
      setCosmeticProfile((prev) => {
        if (category === 'capes') {
          return {
            ...prev,
            capeColor: patch.primaryColor ?? prev.capeColor,
            updatedAt: new Date().toISOString(),
          };
        }
        const current = prev.equipped[category];
        if (!current) return prev;
        return {
          ...prev,
          equipped: {
            ...prev.equipped,
            [category]: {
              ...current,
              ...patch,
              transform: patch.transform ? { ...patch.transform } : current.transform,
            },
          },
          updatedAt: new Date().toISOString(),
        };
      });
    },
    []
  );

  const setActiveCape = useCallback((capeId: string | null, customColor?: string) => {
    setCosmeticProfile((prev) => {
      const nextRecent = capeId
        ? [capeId, ...prev.recentItemIds.filter((id) => id !== capeId)].slice(0, 12)
        : prev.recentItemIds;
      const item = findCosmeticById(capeId, prev.customAssets);
      return {
        ...prev,
        capeId,
        capeColor: customColor ?? item?.primaryColor ?? prev.capeColor,
        capeTextureDataUrl: item?.textureDataUrl,
        recentItemIds: nextRecent,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const setCustomCapeTexture = useCallback((dataUrl: string | null) => {
    setCosmeticProfile((prev) => ({
      ...prev,
      capeId: dataUrl ? 'cape-custom-private' : prev.capeId === 'cape-custom-private' ? null : prev.capeId,
      capeTextureDataUrl: dataUrl || undefined,
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const addCustomCosmeticAsset = useCallback(
    (asset: Omit<CosmeticItem, 'id' | 'addedAt'>): CosmeticItem => {
      const created: CosmeticItem = {
        ...asset,
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        custom: true,
        privateAsset: true,
        addedAt: new Date().toISOString().slice(0, 10),
      };
      setCosmeticProfile((prev) => ({
        ...prev,
        customAssets: [created, ...prev.customAssets],
        recentItemIds: [created.id, ...prev.recentItemIds.filter((id) => id !== created.id)].slice(0, 12),
        updatedAt: new Date().toISOString(),
      }));
      notify('Private Cosmetic Saved', `Saved "${created.name}" privately to your profile.`, 'success');
      return created;
    },
    [notify]
  );

  const upsertSyncedCosmetic = useCallback((item: CosmeticItem) => {
    setCosmeticProfile((prev) => {
      const idx = prev.customAssets.findIndex((a) => a.id === item.id);
      const nextAssets =
        idx >= 0
          ? prev.customAssets.map((a, i) => (i === idx ? { ...a, ...item } : a))
          : [item, ...prev.customAssets];
      return {
        ...prev,
        customAssets: nextAssets,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const pruneSyncedCosmetics = useCallback((keepProductIds: string[]) => {
    const keepSet = new Set(keepProductIds.filter(Boolean));
    setCosmeticProfile((prev) => {
      const nextAssets = prev.customAssets.filter(
        (a) => a.privateAsset === true || a.custom === true || keepSet.has(a.id)
      );
      const nextCapeId =
        prev.capeId &&
        prev.customAssets.some((a) => a.id === prev.capeId && a.privateAsset !== true && a.custom !== true) &&
        !keepSet.has(prev.capeId)
          ? null
          : prev.capeId;
      const nextEquipped = { ...prev.equipped };
      for (const [slot, eq] of Object.entries(nextEquipped)) {
        if (!eq) continue;
        const wasSyncedStore = prev.customAssets.some(
          (a) => a.id === eq.itemId && a.privateAsset !== true && a.custom !== true
        );
        if (wasSyncedStore && !keepSet.has(eq.itemId)) {
          delete nextEquipped[slot as keyof typeof nextEquipped];
        }
      }
      if (
        nextAssets.length === prev.customAssets.length &&
        nextCapeId === prev.capeId &&
        Object.keys(nextEquipped).length === Object.keys(prev.equipped).length
      ) {
        return prev;
      }
      return {
        ...prev,
        capeId: nextCapeId,
        capeTextureDataUrl: nextCapeId ? prev.capeTextureDataUrl : undefined,
        equipped: nextEquipped,
        customAssets: nextAssets,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const removeCustomCosmeticAsset = useCallback(
    (id: string) => {
      setCosmeticProfile((prev) => {
        const nextEquipped = { ...prev.equipped };
        for (const [k, v] of Object.entries(nextEquipped)) {
          if (v?.itemId === id) {
            delete nextEquipped[k as Exclude<CosmeticCategory, 'skin'>];
          }
        }
        return {
          ...prev,
          capeId: prev.capeId === id ? null : prev.capeId,
          customAssets: prev.customAssets.filter((a) => a.id !== id),
          equipped: nextEquipped,
          recentItemIds: prev.recentItemIds.filter((rid) => rid !== id),
          updatedAt: new Date().toISOString(),
        };
      });
      notify('Cosmetic Removed', 'Deleted private custom asset from your profile.', 'info');
    },
    [notify]
  );

  const saveCosmeticProfileChanges = useCallback(async () => {
    setCosmeticSaving(true);
    const snapshot: CosmeticProfile = {
      ...cosmeticProfile,
      updatedAt: new Date().toISOString(),
    };

    let savedDesktop = false;
    if (isDesktopHost() && snapshot.playerUuid) {
      savedDesktop = saveDesktopCosmeticProfile(snapshot);
    }

    const cloudRes = snapshot.playerUuid
      ? await syncCosmeticProfileToCloud(snapshot)
      : { ok: false, status: 'local' as const, error: 'Create or select an account UUID first.' };

    setCosmeticProfile((prev) => ({
      ...prev,
      updatedAt: snapshot.updatedAt,
      syncStatus: cloudRes.status,
    }));
    setCosmeticSaving(false);

    if (cloudRes.ok) {
      notify('KOMA Clothes Saved', 'Profile saved locally & synced to Appwrite for multiplayer.', 'success');
      addLog('INFO', 'Clothes', `Synced cosmetic profile for UUID ${snapshot.playerUuid}.`);
    } else if (savedDesktop) {
      notify('Saved Locally for In-Game', cloudRes.error || 'Saved to koma-cosmetics/<uuid>.json.', 'info');
      addLog('INFO', 'Clothes', `Saved local cosmetic profile (${snapshot.playerUuid}). ${cloudRes.error || ''}`);
    } else {
      notify('Saved Locally', cloudRes.error || 'Profile saved in launcher storage.', 'info');
    }
  }, [cosmeticProfile, notify, addLog]);

  const clearLogs = useCallback(() => {
    setLogs([
      {
        id: `log-clr-${Date.now()}`,
        time: nowTime(),
        level: 'INFO',
        source: 'Console',
        message: 'Console buffer cleared.',
      },
    ]);
  }, []);

  const stopGame = useCallback(() => {
    notifyDesktopStop();
    setLaunchState((prev) => ({
      ...prev,
      status: 'idle',
      stage: 'Ready to launch',
      progress: 0,
      pid: undefined,
    }));
    addLog('INFO', 'Launcher', 'Stop signal sent to Minecraft process.');
    notify('Game Stopped', 'Returned to launcher.', 'info');
  }, [addLog, notify]);

  const launchGame = useCallback(
    (installationId?: string) => {
      if (launchState.status !== 'idle') return;
      const inst =
        installations.find((i) => i.id === (installationId || selectedInstallationId)) ||
        selectedInstallation;
      if (!inst) {
        notify('No Installation', 'Create an installation profile before launching Minecraft.', 'warning');
        setActiveSection('installations');
        return;
      }
      if (!activeAccount) {
        notify('No Account Selected', 'Add an offline profile or sign in with Microsoft first.', 'warning');
        setActiveSection('accounts');
        return;
      }
      const java = javaRuntimes.find((j) => j.id === inst.javaId) || javaRuntimes[0];
      const javaPath = java?.path || 'javaw';
      const realUuid =
        activeAccount.type === 'Microsoft'
          ? activeAccount.uuid
          : computeOfflineUuid(activeAccount.username);

      const resolveForgeMainClass = (ver: string) => {
        const parts = (ver || '').split('.').map((p) => parseInt(p, 10));
        const major = Number.isFinite(parts[0]) ? parts[0] : 1;
        const minor = Number.isFinite(parts[1]) ? parts[1] : 0;
        if (major > 1 || minor >= 17) return 'cpw.mods.bootstraplauncher.BootstrapLauncher';
        if (minor >= 13) return 'cpw.mods.modlauncher.Launcher';
        return 'net.minecraft.launchwrapper.Launch';
      };

      const cli = `"${javaPath}" -Xms${inst.minRamMb}M -Xmx${inst.maxRamMb}M -XX:+Use${settings.gcType} ${inst.jvmArgs} -Dminecraft.launcher.brand=KOMA -Dminecraft.launcher.version=1.0.0 -cp "libraries/*;versions/${inst.minecraftVersion}/${inst.minecraftVersion}.jar" ${
        inst.loader === 'Fabric'
          ? 'net.fabricmc.loader.impl.launch.knot.KnotClient'
          : inst.loader === 'Quilt'
          ? 'org.quiltmc.loader.impl.launch.knot.KnotClient'
          : inst.loader === 'NeoForge'
          ? 'cpw.mods.bootstraplauncher.BootstrapLauncher'
          : inst.loader === 'Forge'
          ? resolveForgeMainClass(inst.minecraftVersion)
          : 'net.minecraft.client.main.Main'
      } --username ${activeAccount.username} --version ${inst.minecraftVersion} --gameDir "${inst.gameDir}" --uuid ${realUuid} --width ${inst.resolutionW} --height ${inst.resolutionH}`;

      setSelectedInstallationId(inst.id);
      if (settings.showConsoleOnLaunch) {
        setActiveSection('play');
      }

      if (isDesktopHost()) {
        const desktopCli = notifyDesktopLaunch(inst.id);
        setLaunchState({
          status: 'preparing',
          stage: 'Verifying Java runtime, Mojang manifest, libraries & assets…',
          progress: 5,
          lastCommand: desktopCli || cli,
        });
        addLog('INFO', 'Launcher', `Launching real process for ${inst.name} (${inst.loader} ${inst.minecraftVersion})…`);
        return;
      }

      // Honest browser mode: display real computed launch command without faking a running JVM
      setLaunchState({
        status: 'idle',
        stage: 'Desktop app required to spawn javaw.exe',
        progress: 0,
        lastCommand: cli,
      });
      addLog('WARN', 'Launcher', 'Browser preview cannot spawn local Java processes. Run KOMA Desktop (koma-launcher/) to launch Minecraft.');
      addLog('DEBUG', 'Command', cli);
      notify(
        'Desktop Client Required',
        'Generated real launch command in console. Use KOMA Desktop app on Windows to launch Minecraft.',
        'info'
      );
    },
    [
      launchState.status,
      installations,
      selectedInstallationId,
      selectedInstallation,
      javaRuntimes,
      activeAccount,
      settings.showConsoleOnLaunch,
      settings.gcType,
      setSelectedInstallationId,
      addLog,
      notify,
    ]
  );

  const value: LauncherContextValue = {
    activeSection,
    setActiveSection,
    settings,
    updateSettings,
    resetSettings,
    resolvedBackgroundUrl,
    installations,
    selectedInstallationId,
    selectedInstallation,
    setSelectedInstallationId,
    createInstallation,
    updateInstallation,
    duplicateInstallation,
    deleteInstallation,
    diskUsage,
    refreshDiskUsage,
    versions,
    versionsSource,
    versionsLoading,
    refreshVersions,
    accounts,
    activeAccountId,
    activeAccount,
    setActiveAccountId,
    addAccount,
    removeAccount,
    msAuthState,
    startMicrosoftLogin,
    cancelMicrosoftLogin,
    javaRuntimes,
    addJavaRuntime,
    removeJavaRuntime,
    setDefaultJavaRuntime,
    installManagedJava,
    testJavaRuntime,
    downloads,
    queueDownload,
    installModrinthProject,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    retryDownload,
    clearCompletedDownloads,
    content,
    refreshContent,
    addContentItem,
    toggleContentEnabled,
    removeContentItem,
    getContentByKind,
    worlds,
    refreshWorlds,
    backupWorld,
    restoreWorldBackup,
    importWorld,
    deleteWorld,
    servers,
    addServer,
    updateServer,
    deleteServer,
    pingServer,
    skins,
    activeSkin,
    setActiveSkin,
    addSkin,
    deleteSkin,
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
    logs,
    addLog,
    clearLogs,
    launchState,
    launchGame,
    stopGame,
    notifications,
    notify,
    dismissNotification,
    isBgDrawerOpen,
    setIsBgDrawerOpen,
  };

  return <LauncherContext.Provider value={value}>{children}</LauncherContext.Provider>;
}

export function useLauncher() {
  const ctx = useContext(LauncherContext);
  if (!ctx) throw new Error('useLauncher must be used inside LauncherProvider');
  return ctx;
}
