import React, { useMemo, useState } from 'react';
import { RefreshCw, Search, Download, Check } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { recommendJavaForVersion } from '../../services/apis';
import { installDesktopMinecraftVersion, isDesktopHost } from '../../services/desktopBridge';
import type { VersionType } from '../../types/launcher';

export function VersionsView() {
  const {
    versions,
    versionsSource,
    versionsLoading,
    refreshVersions,
    queueDownload,
    createInstallation,
    installations,
    javaRuntimes,
    notify,
    settings,
  } = useLauncher();

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | VersionType>('all');

  const installedVersionSet = useMemo(
    () => new Set(installations.map((i) => i.minecraftVersion)),
    [installations]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return versions.filter((v) => {
      if (typeFilter !== 'all' && v.type !== typeFilter) return false;
      if (q && !v.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [versions, typeFilter, query]);

  const handleInstall = async (id: string) => {
    const recMajor = recommendJavaForVersion(id).major;
    const matchedJava = javaRuntimes.find((j) => j.major === recMajor) || javaRuntimes[0];

    if (isDesktopHost()) {
      const ok = installDesktopMinecraftVersion(id, 'Vanilla', 'Official');
      if (ok) {
        notify('Version Download Started', `Installing & verifying Minecraft ${id} from Mojang…`, 'info');
        createInstallation({
          name: `Minecraft ${id}`,
          description: `Official Vanilla ${id} installed via Version Manager.`,
          minecraftVersion: id,
          loader: 'Vanilla',
          loaderVersion: 'Official',
          gameDir: settings.defaultMcDir ? `${settings.defaultMcDir}\\instances\\mc-${id}` : '',
          javaId: matchedJava?.id || '',
          minRamMb: settings.defaultMinRamMb,
          maxRamMb: settings.defaultRamMb,
          jvmArgs: '-XX:+UseG1GC',
          gameArgs: '',
          resolutionW: 1920,
          resolutionH: 1080,
          fullscreen: false,
          iconColor: settings.accentColor,
        });
        return;
      }
    }

    // In browser preview: fetch the real Mojang version JSON for exact client.jar size & SHA-1
    const meta = versions.find((v) => v.id === id);
    let realSizeMb = 0;
    let realSha1 = '';
    let clientUrl = '';
    if (meta?.url) {
      try {
        const res = await fetch(meta.url);
        if (res.ok) {
          const json = await res.json();
          const client = json.downloads?.client;
          if (client) {
            realSizeMb = Number((Number(client.size || 0) / (1024 * 1024)).toFixed(2));
            realSha1 = String(client.sha1 || '');
            clientUrl = String(client.url || '');
          }
        }
      } catch {
        // ignore network errors
      }
    }

    queueDownload({
      title: `Minecraft ${id} client.jar`,
      category: 'Version',
      source: 'Mojang Official',
      sizeMb: realSizeMb || 25,
      hash: realSha1,
      downloadUrl: clientUrl || undefined,
      onComplete: () => {
        createInstallation({
          name: `Minecraft ${id}`,
          description: `Official Vanilla ${id} profile.`,
          minecraftVersion: id,
          loader: 'Vanilla',
          loaderVersion: 'Official',
          gameDir: settings.defaultMcDir ? `${settings.defaultMcDir}\\instances\\mc-${id}` : '',
          javaId: matchedJava?.id || '',
          minRamMb: settings.defaultMinRamMb,
          maxRamMb: settings.defaultRamMb,
          jvmArgs: '-XX:+UseG1GC',
          gameArgs: '',
          resolutionW: 1920,
          resolutionH: 1080,
          fullscreen: false,
          iconColor: settings.accentColor,
        });
      },
    });
    if (clientUrl) {
      notify('Version Metadata Verified', `Minecraft ${id} (${realSizeMb} MB · SHA-1 ${realSha1.slice(0, 8)}…)`, 'success');
    }
  };

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Version Manager
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Official Mojang version manifest · Source: {versionsSource === 'live' ? 'Live API' : 'Cached catalog'} ({versions.length} versions)
          </p>
        </div>

        <button
          type="button"
          onClick={refreshVersions}
          disabled={versionsLoading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${versionsLoading ? 'animate-spin' : ''}`} />
          Refresh Manifest
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search version (e.g. 1.21.4, 25w06a)…"
            className="w-full ps-9 pe-3 py-2 text-xs rounded-xl bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-purple-500"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-black/5 dark:bg-[#12121B] border border-black/10 dark:border-white/[0.08] overflow-x-auto">
          {(['all', 'release', 'snapshot', 'old_beta', 'old_alpha'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                typeFilter === t
                  ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t === 'all' ? 'All' : t === 'old_beta' ? 'Beta' : t === 'old_alpha' ? 'Alpha' : t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-black/10 dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 text-start font-medium">Version</th>
                <th className="py-3 px-4 text-start font-medium">Type</th>
                <th className="py-3 px-4 text-start font-medium">Release Date</th>
                <th className="py-3 px-4 text-start font-medium">Recommended Java</th>
                <th className="py-3 px-4 text-end font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 dark:divide-white/[0.05] text-sm">
              {filtered.map((v) => {
                const isInstalled = v.installed || installedVersionSet.has(v.id);
                const recJava = recommendJavaForVersion(v.id);
                return (
                  <tr key={v.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-white">
                      {v.id}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 capitalize">
                      {v.type.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {v.releaseTime}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {recJava.label}
                    </td>
                    <td className="py-3 px-4 text-end">
                      {isInstalled ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-500">
                          <Check className="w-3.5 h-3.5" />
                          Installed
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleInstall(v.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer hover:brightness-110"
                          style={{
                            background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                          }}
                        >
                          <Download className="w-3.5 h-3.5" />
                          Install
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
