import React, { useEffect, useRef, useState } from 'react';
import { Search, Download, Trash2, Upload, FileDown, Loader2, RefreshCw } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { formatDownloads, searchModrinthProjects } from '../../services/apis';
import { sha1OfFile } from '../../utils/crypto';
import type { ContentKind, DiscoveredProject } from '../../types/launcher';

interface ContentBrowserViewProps {
  kind: ContentKind;
  title: string;
  subtitle: string;
  acceptExt: string;
}

export function ContentBrowserView({ kind, title, subtitle, acceptExt }: ContentBrowserViewProps) {
  const {
    getContentByKind,
    refreshContent,
    toggleContentEnabled,
    removeContentItem,
    addContentItem,
    installModrinthProject,
    selectedInstallation,
    settings,
    notify,
  } = useLauncher();

  const [tab, setTab] = useState<'installed' | 'discover'>('installed');
  const [installedQuery, setInstalledQuery] = useState('');
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [sort, setSort] = useState<'relevance' | 'downloads' | 'follows' | 'updated'>('downloads');
  const [results, setResults] = useState<DiscoveredProject[]>([]);
  const [source, setSource] = useState<'live' | 'cached'>('live');
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const installedItems = getContentByKind(kind).filter((item) => {
    const q = installedQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.author.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  const runSearch = async (searchText = discoverQuery, sortBy = sort) => {
    setLoading(true);
    const res = await searchModrinthProjects(kind, searchText, sortBy);
    setResults(res.items);
    setSource(res.source);
    setLoading(false);
  };

  useEffect(() => {
    setTab('installed');
    setDiscoverQuery('');
    setResults([]);
    refreshContent(kind);
  }, [kind, selectedInstallation?.id, refreshContent]);

  useEffect(() => {
    if (tab === 'installed') {
      refreshContent(kind);
    } else if (tab === 'discover' && results.length === 0) {
      runSearch('', sort);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, kind]);

  const handleInstall = (project: DiscoveredProject) => {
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

    if (!compatible) {
      notify(
        'Compatibility Warning',
        `${project.title} targets ${project.loaders.join('/')} while active profile uses ${selectedInstallation.loader}.`,
        'warning'
      );
    }

    void installModrinthProject(project, kind);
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

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {title}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {subtitle}
            {selectedInstallation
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
            onClick={() => refreshContent(kind)}
            title="Rescan folder"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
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
            Installed ({getContentByKind(kind).length})
          </button>
          <button
            type="button"
            onClick={() => setTab('discover')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === 'discover'
                ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Discover (Modrinth)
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
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch(discoverQuery, sort);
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
                runSearch(discoverQuery, next);
              }}
              className="px-3 py-2 text-xs rounded-xl bg-white/85 dark:bg-[#12121B] border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
            >
              <option value="downloads">Most Downloads</option>
              <option value="follows">Most Popular</option>
              <option value="updated">Recently Updated</option>
              <option value="relevance">Relevance</option>
            </select>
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
      {tab === 'installed' && (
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
                  {item.iconUrl ? (
                    <img
                      src={item.iconUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-lg object-cover bg-black/20 shrink-0"
                    />
                  ) : (
                    <div
                      className="w-11 h-11 rounded-lg shrink-0 flex items-center justify-center font-display font-bold text-white"
                      style={{ backgroundColor: settings.secondaryColor }}
                    >
                      {item.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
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

      {/* Discover List */}
      {tab === 'discover' && (
        <div className="space-y-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Showing {results.length} results · Source: {source === 'live' ? 'Live Modrinth API v2' : 'Offline catalog'}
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
                    {proj.iconUrl ? (
                      <img
                        src={proj.iconUrl}
                        alt={proj.title}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-lg object-cover bg-black/20 shrink-0"
                      />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-lg shrink-0 flex items-center justify-center font-display font-bold text-white"
                        style={{ backgroundColor: settings.secondaryColor }}
                      >
                        {proj.title.slice(0, 1).toUpperCase()}
                      </div>
                    )}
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

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-black/5 dark:border-white/[0.06]">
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
                      Install
                    </button>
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
