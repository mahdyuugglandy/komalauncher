import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Download, Trash2, Upload, FileDown, Loader2, RefreshCw, Sparkles, Music2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import {
  fetchModrinthProjectVersions,
  formatDownloads,
  searchModrinthProjects,
  type ModrinthVersionOption,
} from '../../services/apis';
import {
  installDesktopKomaMod,
  isDesktopHost,
  listDesktopKomaMods,
  uninstallDesktopKomaMod,
  type KomaModStatus,
} from '../../services/desktopBridge';
import { sha1OfFile } from '../../utils/crypto';
import { QuickTargetBar } from '../QuickTargetBar';
import type { ContentKind, DiscoveredProject } from '../../types/launcher';

interface KomaExclusiveModDef {
  id: 'koma-cosmetics' | 'koma-boombox';
  name: string;
  version: string;
  keybind: string;
  supported: string[];
  descriptionEn: string;
  descriptionFa: string;
  accent: string;
}

const KOMA_EXCLUSIVE_MODS: KomaExclusiveModDef[] = [
  {
    id: 'koma-cosmetics',
    name: 'KOMA Cosmetics',
    version: '1.2.0',
    keybind: 'K',
    supported: ['26.3 Fabric', '26.3 Forge', '1.20.1 Fabric', '1.20.1 Forge', '1.8.9 Forge'],
    descriptionEn: 'Live 3D hats, glasses, wings, accessories, and WebP-converted PNG capes with instant in-game editing and Appwrite multiplayer sync.',
    descriptionFa: 'کلاه، عینک، بال، اکسسوری سه‌بعدی و شنل PNG/WebP با تغییر زنده داخل بازی (کلید K) و همگام‌سازی چندنفره با اکانت KOMA.',
    accent: '#9333EA',
  },
  {
    id: 'koma-boombox',
    name: 'KOMA Boombox',
    version: '1.0.0',
    keybind: 'B / /boombox',
    supported: ['26.3 Fabric', '26.3 Forge', '1.20.1 Forge', '1.20.1 Fabric'],
    descriptionEn: 'Portable & placed 3D Boombox with streaming MP3/OGG/WAV spatial audio, black-and-purple GUI, playlist, and Render-ready WebSocket relay sync (heartbeat + auto-reconnect).',
    descriptionFa: 'بوم‌باکس سه‌بعدی قابل‌حمل و روی زمین با پخش استریم MP3/OGG/WAV سه‌بعدی، رابط مشکی-بنفش و سرور رله WebSocket همراه با Heartbeat و اتصال مجدد خودکار (کلید B یا /boombox).',
    accent: '#10B981',
  },
];

interface ContentBrowserViewProps {
  kind: ContentKind;
  title: string;
  subtitle: string;
  acceptExt: string;
}

/**
 * Renders Modrinth project icons reliably inside JavaFX WebView:
 * JavaFX WebView cannot decode `.webp` thumbnails returned by Modrinth search
 * (e.g. `..._96.webp`), so we try Modrinth's canonical PNG URL first, then the
 * original `iconUrl`, and fall back to a clean monogram badge instead of a blank box.
 */
function ModrinthIcon({
  projectId,
  iconUrl,
  title,
  color,
  sizeClass = 'w-12 h-12',
}: {
  projectId?: string;
  iconUrl?: string;
  title: string;
  color: string;
  sizeClass?: string;
}) {
  const candidates = useMemo(() => {
    const list: string[] = [];
    const raw = (iconUrl || '').trim();
    const isWebp = /\.webp(\?|$)/i.test(raw);
    if (isWebp && projectId && /^[a-zA-Z0-9]+$/.test(projectId)) {
      list.push(`https://cdn.modrinth.com/data/${projectId}/icon.png`);
    }
    if (raw) {
      list.push(raw);
    }
    return list;
  }, [projectId, iconUrl]);

  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [projectId, iconUrl]);

  const src = candidates[idx];
  if (!src) {
    return (
      <div
        className={`${sizeClass} rounded-lg shrink-0 flex items-center justify-center font-display font-bold text-white`}
        style={{ backgroundColor: color }}
      >
        {title.slice(0, 1).toUpperCase()}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title}
      referrerPolicy="no-referrer"
      onError={() => setIdx((n) => n + 1)}
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth === 0) {
          setIdx((n) => n + 1);
        }
      }}
      className={`${sizeClass} rounded-lg object-cover bg-black/20 shrink-0`}
    />
  );
}

export function ContentBrowserView({ kind, title, subtitle, acceptExt }: ContentBrowserViewProps) {
  const {
    installations,
    getContentByKind,
    refreshContent,
    toggleContentEnabled,
    removeContentItem,
    addContentItem,
    installModrinthProject,
    selectedInstallation,
    setSelectedInstallationId,
    setActiveSection,
    launchGame,
    settings,
    notify,
  } = useLauncher();

  const isModpack = kind === 'modpack';
  const isMod = kind === 'mod';
  const isFa = settings.language === 'fa';
  const [tab, setTab] = useState<'installed' | 'koma' | 'discover'>('installed');
  const [installedQuery, setInstalledQuery] = useState('');
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [sort, setSort] = useState<'relevance' | 'downloads' | 'follows' | 'updated'>('downloads');
  const [filterByActive, setFilterByActive] = useState(!isModpack);
  const [results, setResults] = useState<DiscoveredProject[]>([]);
  const [source, setSource] = useState<'live' | 'cached'>('live');
  const [loading, setLoading] = useState(false);
  const [komaStatuses, setKomaStatuses] = useState<Record<string, KomaModStatus>>({});
  const [komaBusyId, setKomaBusyId] = useState<string | null>(null);
  const [versionsByProject, setVersionsByProject] = useState<Record<string, ModrinthVersionOption[]>>({});
  const [loadingVersionsFor, setLoadingVersionsFor] = useState<Record<string, boolean>>({});
  const [selectedVersionByProject, setSelectedVersionByProject] = useState<Record<string, string>>({});
  const searchReqIdRef = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshKomaMods = () => {
    if (!isMod || !selectedInstallation) {
      setKomaStatuses({});
      return;
    }
    const list = listDesktopKomaMods(selectedInstallation.id);
    if (!list) {
      setKomaStatuses({});
      return;
    }
    const map: Record<string, KomaModStatus> = {};
    for (const row of list) {
      map[row.id] = row;
    }
    setKomaStatuses(map);
  };

  const subFolder =
    kind === 'mod'
      ? 'mods'
      : kind === 'resourcepack'
        ? 'resourcepacks'
        : kind === 'shader'
          ? 'shaderpacks'
          : undefined;

  const installedItems = getContentByKind(kind).filter((item) => {
    const q = installedQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.author.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  // Modpacks are standalone Installations, not files inside another installation's mods folder
  const modpackInstallations = useMemo(() => {
    if (!isModpack) return [];
    const q = installedQuery.trim().toLowerCase();
    return installations.filter((inst) => {
      const looksLikeModpack =
        inst.id.startsWith('mp-') ||
        inst.description.toLowerCase().includes('modpack');
      if (!looksLikeModpack) return false;
      if (!q) return true;
      return (
        inst.name.toLowerCase().includes(q) ||
        inst.description.toLowerCase().includes(q) ||
        inst.minecraftVersion.toLowerCase().includes(q)
      );
    });
  }, [isModpack, installations, installedQuery]);

  const runSearch = async (
    searchText = discoverQuery,
    sortBy = sort,
    useActiveFilter = filterByActive
  ) => {
    const reqId = ++searchReqIdRef.current;
    setLoading(true);
    try {
      const filter =
        useActiveFilter && !isModpack && selectedInstallation
          ? {
              mcVersion: selectedInstallation.minecraftVersion,
              loader: selectedInstallation.loader,
            }
          : undefined;
      const res = await searchModrinthProjects(kind, searchText, sortBy, filter);
      if (reqId !== searchReqIdRef.current) return;
      setResults(res.items);
      setSource(res.source);
    } finally {
      if (reqId === searchReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  const ensureProjectVersions = async (projectId: string) => {
    if (versionsByProject[projectId] || loadingVersionsFor[projectId]) return;
    setLoadingVersionsFor((prev) => ({ ...prev, [projectId]: true }));
    try {
      const list = await fetchModrinthProjectVersions(
        projectId,
        kind,
        isModpack ? undefined : selectedInstallation?.minecraftVersion,
        isModpack ? undefined : selectedInstallation?.loader
      );
      setVersionsByProject((prev) => ({ ...prev, [projectId]: list }));
    } finally {
      setLoadingVersionsFor((prev) => ({ ...prev, [projectId]: false }));
    }
  };

  useEffect(() => {
    setTab('installed');
    setDiscoverQuery('');
    setResults([]);
    setSource('live');
    setLoading(false);
    setFilterByActive(!isModpack);
    setVersionsByProject({});
    setSelectedVersionByProject({});
    searchReqIdRef.current++;
    refreshContent(kind);
  }, [kind, isModpack, selectedInstallation?.id, refreshContent]);

  useEffect(() => {
    if (tab === 'installed') {
      refreshContent(kind);
    } else if (tab === 'koma') {
      refreshKomaMods();
    } else if (tab === 'discover' && (results.length === 0 || source === 'cached')) {
      void runSearch(discoverQuery, sort, filterByActive);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, kind, selectedInstallation?.id]);

  // Automatically re-fetch live Modrinth results when connectivity returns
  useEffect(() => {
    const onOnline = () => {
      if (tab === 'discover') {
        void runSearch(discoverQuery, sort, filterByActive);
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, kind, discoverQuery, sort, filterByActive]);

  const handleInstall = (project: DiscoveredProject) => {
    const preferredVersionId = selectedVersionByProject[project.id] || undefined;
    if (isModpack) {
      void installModrinthProject(project, 'modpack', preferredVersionId);
      return;
    }
    if (!selectedInstallation) {
      notify('No Installation Selected', 'Create an installation profile before installing content.', 'warning');
      return;
    }
    const targetLoader = selectedInstallation.loader.toLowerCase();
    const compatible =
      kind === 'resourcepack' ||
      kind === 'shader' ||
      project.loaders.length === 0 ||
      project.loaders.includes(targetLoader) ||
      targetLoader === 'vanilla';

    if (!compatible && !preferredVersionId) {
      notify(
        'Compatibility Warning',
        `${project.title} targets ${project.loaders.join('/')} while active profile uses ${selectedInstallation.loader}.`,
        'warning'
      );
    }

    void installModrinthProject(project, kind, preferredVersionId);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const sha1 = await sha1OfFile(file);
    addContentItem({
      kind,
      name: file.name.replace(/\.(jar|zip|mrpack)$/i, ''),
      author: 'Local File',
      version: 'Imported',
      mcVersion: selectedInstallation?.minecraftVersion || 'Any',
      loader: kind === 'mod' && selectedInstallation ? selectedInstallation.loader : 'Any',
      description: `Imported locally from ${file.name}.`,
      enabled: true,
      fileName: file.name,
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
      sha1,
      source: 'Local Import',
    });
    notify(
      'File Imported',
      `Added ${file.name}${sha1 ? ` (SHA-1 ${sha1.slice(0, 8)}…)` : ''}.`,
      'success'
    );
    e.target.value = '';
  };

  const handleExportList = () => {
    const data = JSON.stringify(getContentByKind(kind), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `koma-${kind}-list.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('List Exported', `Saved koma-${kind}-list.json.`, 'success');
  };

  const installedCount = isModpack ? modpackInstallations.length : getContentByKind(kind).length;

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {title}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {subtitle}
            {isModpack
              ? ' · Each installed modpack creates its own isolated Installation'
              : selectedInstallation
                ? ` · Active: ${selectedInstallation.name} (${selectedInstallation.loader} ${selectedInstallation.minecraftVersion})`
                : ' · No active profile selected'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept={acceptExt}
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => {
              if (tab === 'discover') {
                void runSearch(discoverQuery, sort);
              } else if (tab === 'koma') {
                refreshKomaMods();
              } else {
                refreshContent(kind);
              }
            }}
            title={tab === 'discover' ? 'Reload live Modrinth results' : 'Rescan folder'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <button
            type="button"
            onClick={handleExportList}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export List
          </button>
        </div>
      </div>

      <QuickTargetBar subFolder={subFolder} />

      {/* Mode Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-black/5 dark:bg-[#12121B] border border-black/10 dark:border-white/[0.08] self-start">
          <button
            type="button"
            onClick={() => setTab('installed')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === 'installed'
                ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {isFa ? `نصب‌شده (${installedCount})` : `Installed (${installedCount})`}
          </button>
          {isMod && (
            <button
              type="button"
              onClick={() => setTab('koma')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                tab === 'koma'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-purple-500 dark:text-purple-300 hover:text-purple-600 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isFa ? `مودهای KOMA (${KOMA_EXCLUSIVE_MODS.length})` : `KOMA Mods (${KOMA_EXCLUSIVE_MODS.length})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('discover')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === 'discover'
                ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {isFa ? 'کشف (Modrinth)' : 'Discover (Modrinth)'}
          </button>
        </div>

        {tab === 'installed' ? (
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              value={installedQuery}
              onChange={(e) => setInstalledQuery(e.target.value)}
              placeholder={`Search installed ${title.toLowerCase()}…`}
              className="w-full ps-9 pe-3 py-2 text-xs rounded-xl bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
            />
          </div>
        ) : tab === 'koma' ? (
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isFa
              ? 'مودهای اختصاصی KOMA با پشتیبانی از Forge و Fabric'
              : 'Exclusive KOMA mods built for Forge & Fabric'}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch(discoverQuery, sort);
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={discoverQuery}
                onChange={(e) => setDiscoverQuery(e.target.value)}
                placeholder={`Search Modrinth ${title.toLowerCase()}…`}
                className="w-full ps-9 pe-3 py-2 text-xs rounded-xl bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
              />
            </div>
            <select
              value={sort}
              onChange={(e) => {
                const next = e.target.value as typeof sort;
                setSort(next);
                void runSearch(discoverQuery, next, filterByActive);
              }}
              className="px-3 py-2 text-xs rounded-xl bg-white/85 dark:bg-[#12121B] border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
            >
              <option value="downloads">Most Downloads</option>
              <option value="follows">Most Popular</option>
              <option value="updated">Recently Updated</option>
              <option value="relevance">Relevance</option>
            </select>
            {!isModpack && selectedInstallation && (
              <button
                type="button"
                onClick={() => {
                  const next = !filterByActive;
                  setFilterByActive(next);
                  void runSearch(discoverQuery, sort, next);
                }}
                className={`px-3 py-2 text-xs font-medium rounded-xl border cursor-pointer transition-colors ${
                  filterByActive
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500'
                    : 'border-black/10 dark:border-white/10 bg-white/85 dark:bg-[#12121B] text-slate-600 dark:text-slate-300'
                }`}
              >
                {filterByActive
                  ? isFa
                    ? `سازگار با ${selectedInstallation.minecraftVersion}`
                    : `Compatible: ${selectedInstallation.minecraftVersion}`
                  : isFa
                    ? 'همه نسخه‌ها'
                    : 'All Versions'}
              </button>
            )}
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-xl text-white cursor-pointer"
              style={{
                background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
              }}
            >
              Search
            </button>
          </form>
        )}
      </div>

      {/* Installed List */}
      {tab === 'installed' && isModpack && (
        <div className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl divide-y divide-black/5 dark:divide-white/[0.06]">
          {modpackInstallations.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No modpack installations created yet.
              </p>
              <button
                type="button"
                onClick={() => setTab('discover')}
                className="text-xs font-semibold hover:underline cursor-pointer"
                style={{ color: settings.accentColor }}
              >
                Browse Modrinth modpacks
              </button>
            </div>
          ) : (
            modpackInstallations.map((inst) => (
              <div
                key={inst.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className="w-11 h-11 rounded-lg shrink-0 flex items-center justify-center font-display font-bold text-white"
                    style={{ backgroundColor: inst.iconColor || '#10B981' }}
                  >
                    {inst.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {inst.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Installation · {inst.loader} · <span className="font-mono">{inst.minecraftVersion}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-1">
                      {inst.description}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedInstallationId(inst.id);
                      setActiveSection('installations');
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
                  >
                    Open Instance
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedInstallationId(inst.id);
                      launchGame(inst.id);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                    style={{
                      background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                    }}
                  >
                    Play
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'installed' && !isModpack && (
        <div className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl divide-y divide-black/5 dark:divide-white/[0.06]">
          {installedItems.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No {title.toLowerCase()} installed yet.
              </p>
              <button
                type="button"
                onClick={() => setTab('discover')}
                className="text-xs font-semibold hover:underline cursor-pointer"
                style={{ color: settings.accentColor }}
              >
                Browse Modrinth catalog
              </button>
            </div>
          ) : (
            installedItems.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <ModrinthIcon
                    iconUrl={item.iconUrl}
                    title={item.name}
                    color={settings.secondaryColor}
                    sizeClass="w-11 h-11"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <span className={!item.enabled ? 'line-through opacity-50' : ''}>
                        {item.name}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      by {item.author} · {item.version} · {item.loader} · {Math.round(item.sizeKb)} KB
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-1">
                      {item.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleContentEnabled(item.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      item.enabled
                        ? 'bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25'
                        : 'bg-black/5 dark:bg-white/10 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeContentItem(item.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                    title="Remove"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Exclusive KOMA Mods Tab */}
      {tab === 'koma' && isMod && (
        <div className="space-y-4">
          {!selectedInstallation && (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {isFa
                ? 'ابتدا یک پروفایل (Installation) در بالای صفحه انتخاب کنید تا مودهای KOMA روی همان نسخه نصب شوند.'
                : 'Select an Installation profile above to install or remove KOMA mods for it.'}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {KOMA_EXCLUSIVE_MODS.map((mod) => {
              const st = komaStatuses[mod.id];
              const mc = selectedInstallation?.minecraftVersion?.toLowerCase() || '';
              const loader = selectedInstallation?.loader?.toLowerCase() || '';
              const isCompatibleFallback =
                mod.id === 'koma-cosmetics'
                  ? ((mc === '26.3' || mc === '1.20.1') && (loader === 'fabric' || loader === 'forge')) ||
                    (mc === '1.8.9' && loader === 'forge') ||
                    mc.includes('koma-client')
                  : (mc === '26.3' || mc === '1.20.1') && (loader === 'forge' || loader === 'fabric');
              const compatible = st ? st.compatible : isCompatibleFallback;
              const installed = Boolean(st?.installed);
              const busy = komaBusyId === mod.id;
              const desktop = isDesktopHost();

              const handleToggleInstall = () => {
                if (!selectedInstallation) {
                  notify(
                    isFa ? 'پروفایلی انتخاب نشده' : 'No Installation Selected',
                    isFa ? 'ابتدا یک پروفایل بسازید یا انتخاب کنید.' : 'Create or select an installation first.',
                    'warning'
                  );
                  return;
                }
                if (!desktop) {
                  notify(
                    isFa ? 'نیازمند لانچر دسکتاپ' : 'Desktop Launcher Required',
                    isFa ? 'نصب مستقیم مودهای KOMA داخل نسخه دسکتاپ انجام می‌شود.' : 'Direct KOMA mod installation runs inside the desktop launcher.',
                    'info'
                  );
                  return;
                }
                setKomaBusyId(mod.id);
                try {
                  if (installed) {
                    const ok = uninstallDesktopKomaMod(selectedInstallation.id, mod.id);
                    notify(
                      mod.name,
                      ok
                        ? isFa ? 'از این پروفایل حذف شد.' : 'Removed from active installation.'
                        : isFa ? 'حذف ناموفق بود.' : 'Could not remove mod.',
                      ok ? 'success' : 'error'
                    );
                  } else {
                    const ok = installDesktopKomaMod(selectedInstallation.id, mod.id);
                    notify(
                      mod.name,
                      ok
                        ? isFa ? 'با موفقیت روی پروفایل فعال نصب شد!' : 'Installed to active installation!'
                        : isFa
                          ? 'فایل JAR این مود برای نسخه/لودر انتخابی در پکیج یافت نشد.'
                          : 'No bundled JAR found for the selected Minecraft version/loader.',
                      ok ? 'success' : 'warning'
                    );
                  }
                  refreshKomaMods();
                  refreshContent('mod');
                } finally {
                  setKomaBusyId(null);
                }
              };

              return (
                <div
                  key={mod.id}
                  className="bg-white/85 dark:bg-[#12121B]/90 backdrop-blur-md border border-purple-500/25 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0 shadow-lg"
                          style={{ background: `linear-gradient(135deg, ${mod.accent}, #1e1b4b)` }}
                        >
                          {mod.id === 'koma-boombox' ? <Music2 className="w-6 h-6" /> : <Sparkles className="w-6 h-6" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-bold text-slate-900 dark:text-white">
                              {mod.name}
                            </h3>
                            <span className="text-[11px] font-mono text-purple-400">v{mod.version}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {isFa ? `کلید: ${mod.keybind}` : `Keybind: ${mod.keybind}`}
                          </div>
                        </div>
                      </div>
                      {installed && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isFa ? 'نصب‌شده' : 'Installed'}
                        </span>
                      )}
                    </div>

                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {isFa ? mod.descriptionFa : mod.descriptionEn}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {mod.supported.map((label) => (
                        <span
                          key={label}
                          className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-black/5 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 border border-black/10 dark:border-white/[0.08]"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-black/5 dark:border-white/[0.06] flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-medium ${compatible ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {selectedInstallation
                        ? compatible
                          ? isFa
                            ? `سازگار با ${selectedInstallation.loader} ${selectedInstallation.minecraftVersion}`
                            : `Compatible with ${selectedInstallation.loader} ${selectedInstallation.minecraftVersion}`
                          : isFa
                            ? `ناسازگار با ${selectedInstallation.loader} ${selectedInstallation.minecraftVersion}`
                            : `Requires ${mod.supported.join(' / ')}`
                        : isFa
                          ? 'پروفایلی انتخاب نشده'
                          : 'No active profile'}
                    </span>

                    <button
                      type="button"
                      disabled={busy || !selectedInstallation || (!installed && !compatible)}
                      onClick={handleToggleInstall}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                        installed
                          ? 'bg-red-500/15 text-red-400 hover:bg-red-500/25'
                          : 'text-white hover:brightness-110'
                      }`}
                      style={
                        installed
                          ? undefined
                          : { background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})` }
                      }
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : installed ? (
                        <Trash2 className="w-3.5 h-3.5" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      {installed
                        ? isFa ? 'حذف' : 'Remove'
                        : isFa ? 'نصب' : 'Install'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Discover List */}
      {tab === 'discover' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Showing {results.length} results · Source: {source === 'live' ? 'Live Modrinth API v2' : 'Offline catalog'}
            </span>
            {source === 'cached' && (
              <button
                type="button"
                onClick={() => void runSearch(discoverQuery, sort)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                Retry Live Connection
              </button>
            )}
          </div>

          {loading ? (
            <div className="p-12 flex items-center justify-center gap-2 text-sm text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              Searching Modrinth…
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {results.map((proj) => (
                <div
                  key={proj.id}
                  className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl p-4 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <ModrinthIcon
                      projectId={proj.id}
                      iconUrl={proj.iconUrl}
                      title={proj.title}
                      color={settings.secondaryColor}
                      sizeClass="w-12 h-12"
                    />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {proj.title}
                      </h3>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {proj.author} · {formatDownloads(proj.downloads)} downloads
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 line-clamp-2">
                        {proj.description}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-black/5 dark:border-white/[0.06]">
                    <div className="flex items-center gap-2">
                      <select
                        value={selectedVersionByProject[proj.id] || ''}
                        onFocus={() => void ensureProjectVersions(proj.id)}
                        onMouseDown={() => void ensureProjectVersions(proj.id)}
                        onChange={(e) =>
                          setSelectedVersionByProject((prev) => ({
                            ...prev,
                            [proj.id]: e.target.value,
                          }))
                        }
                        aria-label={isFa ? `انتخاب نسخه ${proj.title}` : `Select version for ${proj.title}`}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-[11px] bg-black/5 dark:bg-[#0B0B12] border border-black/10 dark:border-white/10 text-slate-800 dark:text-slate-200 cursor-pointer"
                      >
                        <option value="">
                          {loadingVersionsFor[proj.id]
                            ? isFa
                              ? 'در حال دریافت نسخه‌ها…'
                              : 'Loading versions…'
                            : isFa
                              ? 'آخرین نسخه سازگار (پیش‌فرض)'
                              : 'Latest compatible (default)'}
                        </option>
                        {(versionsByProject[proj.id] || []).map((ver) => (
                          <option key={ver.id} value={ver.id}>
                            {ver.versionNumber}
                            {ver.versionType !== 'release' ? ` [${ver.versionType}]` : ''}
                            {ver.gameVersions.length ? ` · ${ver.gameVersions.slice(-2).join(', ')}` : ''}
                            {ver.compatible ? '' : isFa ? ' (ناسازگار)' : ' (other)'}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {proj.loaders.length ? proj.loaders.join(' · ') : 'Universal'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleInstall(proj)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer hover:brightness-110 shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                        }}
                      >
                        <Download className="w-3.5 h-3.5" />
                        {isModpack ? 'Install Instance' : 'Install'}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
