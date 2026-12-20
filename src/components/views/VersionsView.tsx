import React, { useMemo, useState } from 'react';
import { Sparkles, RefreshCw, Search, Download, Check } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { recommendJavaForVersion } from '../../services/apis';
import { installDesktopMinecraftVersion, isDesktopHost } from '../../services/desktopBridge';
import type { MinecraftVersionItem, VersionType } from '../../types/launcher';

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

  const isVersionInstalled = (v: MinecraftVersionItem) => {
    if (v.installed) return true;
    if (v.custom || v.type === 'custom') {
      const targetMc = v.baseVersion || v.id;
      const targetLoader = v.loader || 'Forge';
      const targetLoaderVer = v.loaderVersion || '';
      return installations.some(
        (inst) =>
          inst.name === v.id ||
          (inst.minecraftVersion === targetMc &&
            inst.loader === targetLoader &&
            (!targetLoaderVer || inst.loaderVersion === targetLoaderVer))
      );
    }
    return installedVersionSet.has(v.id);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = versions.filter((v) => {
      if (typeFilter !== 'all' && v.type !== typeFilter) return false;
      const label = (v.displayName || v.id).toLowerCase();
      if (q && !label.includes(q) && !(v.baseVersion || '').toLowerCase().includes(q)) return false;
      return true;
    });
    return [...matched].sort((a, b) => {
      const aCustom = a.custom || a.type === 'custom' ? 0 : 1;
      const bCustom = b.custom || b.type === 'custom' ? 0 : 1;
      return aCustom - bCustom;
    });
  }, [versions, typeFilter, query]);

  const handleInstall = async (v: MinecraftVersionItem) => {
    const isCustom = Boolean(v.custom || v.type === 'custom');
    const targetMc = v.baseVersion || v.id;
    const targetLoader = v.loader || 'Vanilla';
    const targetLoaderVersion = v.loaderVersion || 'Official';
    const displayName = v.displayName || v.id;
    const recMajor = recommendJavaForVersion(targetMc).major;
    const matchedJava = javaRuntimes.find((j) => j.major === recMajor) || javaRuntimes[0];

    if (isDesktopHost()) {
      const ok = installDesktopMinecraftVersion(targetMc, targetLoader, targetLoaderVersion);
      if (ok) {
        notify(
          'Version Download Started',
          isCustom
            ? `Installing ${displayName} (Forge ${targetLoaderVersion})…`
            : `Installing & verifying Minecraft ${targetMc} from Mojang…`,
          'info'
        );
        createInstallation({
          name: isCustom ? displayName : `Minecraft ${targetMc}`,
          description: isCustom
            ? `کلاینت اختصاصی KOMA — Forge ${targetMc} (${targetLoaderVersion}) با پوشه مود اختصاصی`
            : `Official Vanilla ${targetMc} installed via Version Manager.`,
          minecraftVersion: targetMc,
          loader: targetLoader,
          loaderVersion: targetLoaderVersion,
          gameDir: settings.defaultMcDir
            ? `${settings.defaultMcDir}\\instances\\${isCustom ? 'koma-client-1.8.9' : `mc-${targetMc}`}`
            : '',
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
    const meta = versions.find((item) => item.id === targetMc) || v;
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
      title: isCustom ? `${displayName} (Forge ${targetLoaderVersion})` : `Minecraft ${targetMc} client.jar`,
      category: isCustom ? 'Loader' : 'Version',
      source: isCustom ? 'KOMA Client / Forge' : 'Mojang Official',
      sizeMb: realSizeMb || 25,
      hash: realSha1,
      downloadUrl: clientUrl || undefined,
      onComplete: () => {
        createInstallation({
          name: isCustom ? displayName : `Minecraft ${targetMc}`,
          description: isCustom
            ? `کلاینت اختصاصی KOMA — Forge ${targetMc} (${targetLoaderVersion}) با پوشه مود اختصاصی`
            : `Official Vanilla ${targetMc} profile.`,
          minecraftVersion: targetMc,
          loader: targetLoader,
          loaderVersion: targetLoaderVersion,
          gameDir: settings.defaultMcDir
            ? `${settings.defaultMcDir}\\instances\\${isCustom ? 'koma-client-1.8.9' : `mc-${targetMc}`}`
            : '',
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
      notify('Version Metadata Verified', `${displayName} (${realSizeMb} MB · SHA-1 ${realSha1.slice(0, 8)}…)`, 'success');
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
          {(['all', 'custom', 'release', 'snapshot', 'old_beta', 'old_alpha'] as const).map((t) => (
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
              {t === 'all'
                ? 'All'
                : t === 'custom'
                ? 'KOMA Client'
                : t === 'old_beta'
                ? 'Beta'
                : t === 'old_alpha'
                ? 'Alpha'
                : t.charAt(0).toUpperCase() + t.slice(1)}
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
                const isCustom = Boolean(v.custom || v.type === 'custom');
                const isInstalled = isVersionInstalled(v);
                const recJava = recommendJavaForVersion(v.baseVersion || v.id);
                return (
                  <tr
                    key={v.id}
                    className={
                      isCustom
                        ? 'bg-purple-500/[0.08] hover:bg-purple-500/[0.13]'
                        : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.02]'
                    }
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-white">
                      <div className="flex items-center gap-2">
                        {isCustom && <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0" />}
                        <span>{v.displayName || v.id}</span>
                      </div>
                      {isCustom && v.loader && v.loaderVersion && (
                        <div className="text-[11px] font-sans font-normal text-purple-400/90 mt-0.5">
                          {v.baseVersion} · {v.loader} {v.loaderVersion}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 capitalize">
                      {isCustom ? (
                        <span className="font-semibold text-purple-400">KOMA Client</span>
                      ) : (
                        v.type.replace('_', ' ')
                      )}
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
                          onClick={() => handleInstall(v)}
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
