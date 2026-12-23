import React, { useMemo, useState } from 'react';
import { Sparkles, RefreshCw, Search, Download, Check, HardDrive, Loader2, X } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { recommendJavaForVersion } from '../../services/apis';
import { installDesktopMinecraftVersion, isDesktopHost } from '../../services/desktopBridge';
import type { MinecraftVersionItem, VersionType } from '../../types/launcher';

interface VersionSizeEstimate {
  loading: boolean;
  totalMb: number;
  clientMb: number;
  librariesMb: number;
  assetsMb: number;
  estimated: boolean;
  clientUrl: string;
  clientSha1: string;
  realClientSizeMb: number;
}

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
  const [pendingVersion, setPendingVersion] = useState<MinecraftVersionItem | null>(null);
  const [sizeInfo, setSizeInfo] = useState<VersionSizeEstimate | null>(null);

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

  const requestInstallConfirmation = async (v: MinecraftVersionItem) => {
    const isCustom = Boolean(v.custom || v.type === 'custom');
    const targetMc = v.baseVersion || v.id;
    setPendingVersion(v);
    setSizeInfo({
      loading: true,
      totalMb: 0,
      clientMb: 0,
      librariesMb: 0,
      assetsMb: 0,
      estimated: false,
      clientUrl: '',
      clientSha1: '',
      realClientSizeMb: 0,
    });

    const meta = versions.find((item) => item.id === targetMc) || v;
    if (meta?.url) {
      try {
        const res = await fetch(meta.url);
        if (res.ok) {
          const json = (await res.json()) as {
            downloads?: { client?: { size?: number; sha1?: string; url?: string } };
            libraries?: Array<{
              downloads?: {
                artifact?: { size?: number };
                classifiers?: Record<string, { size?: number }>;
              };
            }>;
            assetIndex?: { totalSize?: number };
          };
          const clientBytes = Number(json.downloads?.client?.size || 0);
          const clientUrl = String(json.downloads?.client?.url || '');
          const clientSha1 = String(json.downloads?.client?.sha1 || '');
          let libsBytes = 0;
          for (const lib of json.libraries || []) {
            libsBytes += Number(lib.downloads?.artifact?.size || 0);
          }
          const assetsBytes = Number(json.assetIndex?.totalSize || 0);
          const extraCustomBytes = isCustom ? 65 * 1024 * 1024 : 0; // Forge + KOMA client mods approx
          const clientMb = clientBytes / (1024 * 1024);
          const librariesMb = (libsBytes + extraCustomBytes) / (1024 * 1024);
          const assetsMb = assetsBytes / (1024 * 1024);
          const totalMb = clientMb + librariesMb + assetsMb;
          setSizeInfo({
            loading: false,
            totalMb: Number(totalMb.toFixed(1)),
            clientMb: Number(clientMb.toFixed(1)),
            librariesMb: Number(librariesMb.toFixed(1)),
            assetsMb: Number(assetsMb.toFixed(1)),
            estimated: assetsBytes === 0,
            clientUrl,
            clientSha1,
            realClientSizeMb: Number(clientMb.toFixed(2)),
          });
          return;
        }
      } catch {
        // fallback estimate below
      }
    }

    const fallbackTotal = isCustom ? 220 : targetMc.startsWith('1.8') ? 160 : 350;
    setSizeInfo({
      loading: false,
      totalMb: fallbackTotal,
      clientMb: 0,
      librariesMb: 0,
      assetsMb: 0,
      estimated: true,
      clientUrl: '',
      clientSha1: '',
      realClientSizeMb: 0,
    });
  };

  const confirmAndInstall = () => {
    if (!pendingVersion) return;
    const v = pendingVersion;
    const info = sizeInfo;
    setPendingVersion(null);
    setSizeInfo(null);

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
            : `Installing & verifying Minecraft ${targetMc} (~${info?.totalMb || '?'} MB)…`,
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

    queueDownload({
      title: isCustom ? `${displayName} (Forge ${targetLoaderVersion})` : `Minecraft ${targetMc} client.jar`,
      category: isCustom ? 'Loader' : 'Version',
      source: isCustom ? 'KOMA Client / Forge' : 'Mojang Official',
      sizeMb: info?.realClientSizeMb || info?.totalMb || 25,
      hash: info?.clientSha1 || '',
      downloadUrl: info?.clientUrl || undefined,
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
    if (info?.clientUrl) {
      notify('Version Metadata Verified', `${displayName} (${info.realClientSizeMb} MB · SHA-1 ${info.clientSha1.slice(0, 8)}…)`, 'success');
    }
  };

  const pendingIsCustom = Boolean(pendingVersion?.custom || pendingVersion?.type === 'custom');
  const pendingMc = pendingVersion ? (pendingVersion.baseVersion || pendingVersion.id) : '';
  const pendingDisplay = pendingVersion ? (pendingVersion.displayName || pendingVersion.id) : '';
  const pendingJava = pendingMc ? recommendJavaForVersion(pendingMc).label : '';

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
                          onClick={() => void requestInstallConfirmation(v)}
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

      {/* Download Size Confirmation Modal */}
      {pendingVersion && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => {
            setPendingVersion(null);
            setSizeInfo(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-purple-500/35 bg-[#12101F] shadow-2xl shadow-purple-950/60 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
                  style={{
                    background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                  }}
                >
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    Confirm Version Download
                  </h2>
                  <p className="text-xs text-slate-400 font-mono">
                    {pendingDisplay}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingVersion(null);
                  setSizeInfo(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {sizeInfo?.loading ? (
                <div className="rounded-xl border border-white/[0.08] bg-black/30 p-5 flex items-center justify-center gap-3 text-xs text-slate-300">
                  <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
                  Calculating exact download size from Mojang…
                </div>
              ) : (
                <div className="rounded-xl border border-purple-500/25 bg-purple-500/[0.08] p-5 space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-purple-200 font-medium">
                      Total Download Size{sizeInfo?.estimated ? ' (approx.)' : ''}
                    </span>
                    <span className="font-mono text-2xl font-bold text-white tabular-nums">
                      {sizeInfo?.totalMb || 0} MB
                    </span>
                  </div>
                  {(sizeInfo?.clientMb || 0) > 0 && (
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.08] text-[11px]">
                      <div>
                        <div className="text-slate-400">Client JAR</div>
                        <div className="font-mono text-slate-200 font-semibold">{sizeInfo?.clientMb} MB</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Libraries{pendingIsCustom ? ' + Mods' : ''}</div>
                        <div className="font-mono text-slate-200 font-semibold">{sizeInfo?.librariesMb} MB</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Assets</div>
                        <div className="font-mono text-slate-200 font-semibold">{sizeInfo?.assetsMb} MB</div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="text-xs text-slate-300 leading-relaxed space-y-1">
                <p>
                  Do you want to download <span className="font-semibold text-white">{pendingDisplay}</span> now?
                  Shared assets and verified libraries already on disk will be skipped automatically.
                </p>
                <p className="text-[11px] text-slate-400">
                  Recommended Java: <span className="font-mono text-slate-300">{pendingJava}</span>
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingVersion(null);
                    setSizeInfo(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/[0.07] hover:bg-white/[0.14] text-slate-200 cursor-pointer"
                >
                  No, Cancel
                </button>
                <button
                  type="button"
                  disabled={sizeInfo?.loading}
                  onClick={confirmAndInstall}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer hover:brightness-110 disabled:opacity-50"
                  style={{
                    background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  Yes, Download
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
