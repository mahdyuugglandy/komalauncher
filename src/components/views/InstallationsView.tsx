import React, { useMemo, useState } from 'react';
import { Plus, Play, Copy, Trash2, Pencil, X, Layers } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import {
  KOMA_CLIENT_BASE_MC,
  KOMA_CLIENT_FORGE_VERSION,
  KOMA_CLIENT_VERSION_ID,
} from '../../data/defaults';
import type { Installation, LoaderType, VersionType } from '../../types/launcher';

const LOADERS: LoaderType[] = ['Vanilla', 'Fabric', 'Forge', 'NeoForge', 'Quilt'];

export function InstallationsView() {
  const {
    installations,
    selectedInstallationId,
    setSelectedInstallationId,
    createInstallation,
    updateInstallation,
    duplicateInstallation,
    deleteInstallation,
    javaRuntimes,
    versions,
    launchGame,
    settings,
  } = useLauncher();

  const [editing, setEditing] = useState<Installation | 'new' | null>(null);
  const [versionTypeFilter, setVersionTypeFilter] = useState<'all' | VersionType>('all');
  const [form, setForm] = useState({
    name: '',
    description: '',
    minecraftVersion: '1.21.4',
    loader: 'Vanilla' as LoaderType,
    loaderVersion: 'Official',
    gameDir: settings.defaultMcDir ? `${settings.defaultMcDir}\\instances\\new-instance` : '',
    javaId: javaRuntimes[0]?.id || '',
    minRamMb: settings.defaultMinRamMb,
    maxRamMb: settings.defaultRamMb,
    jvmArgs: '-XX:+UseG1GC',
    gameArgs: '',
    resolutionW: 1920,
    resolutionH: 1080,
    fullscreen: false,
    iconColor: settings.accentColor,
  });

  const groupedVersions = useMemo(() => {
    const filtered =
      versionTypeFilter === 'all'
        ? versions
        : versions.filter((v) => v.type === versionTypeFilter);
    return {
      custom: filtered.filter((v) => v.custom || v.type === 'custom'),
      release: filtered.filter((v) => v.type === 'release'),
      snapshot: filtered.filter((v) => v.type === 'snapshot' || v.type === 'rc'),
      old_beta: filtered.filter((v) => v.type === 'old_beta'),
      old_alpha: filtered.filter((v) => v.type === 'old_alpha'),
    };
  }, [versions, versionTypeFilter]);

  const openCreate = () => {
    const latestRelease =
      versions.find((v) => v.type === 'release' && !v.custom) ||
      versions.find((v) => !v.custom && v.type !== 'custom') ||
      versions[0];
    const defaultMc = latestRelease?.id || '1.21.4';
    const instSlug = `inst-${Date.now().toString().slice(-5)}`;
    setVersionTypeFilter('all');
    setForm({
      name: '',
      description: '',
      minecraftVersion: defaultMc,
      loader: 'Vanilla',
      loaderVersion: 'Official',
      gameDir: settings.defaultMcDir
        ? `${settings.defaultMcDir}\\instances\\${instSlug}`
        : `instances/${instSlug}`,
      javaId: javaRuntimes[0]?.id || '',
      minRamMb: settings.defaultMinRamMb,
      maxRamMb: settings.defaultRamMb,
      jvmArgs: '-XX:+UseG1GC',
      gameArgs: '',
      resolutionW: 1920,
      resolutionH: 1080,
      fullscreen: false,
      iconColor: settings.accentColor,
    });
    setEditing('new');
  };

  const openEdit = (inst: Installation) => {
    const isKomaClient =
      inst.name === KOMA_CLIENT_VERSION_ID ||
      (inst.minecraftVersion === KOMA_CLIENT_BASE_MC &&
        inst.loader === 'Forge' &&
        inst.loaderVersion === KOMA_CLIENT_FORGE_VERSION);
    setVersionTypeFilter('all');
    setForm({
      name: inst.name,
      description: inst.description,
      minecraftVersion: isKomaClient ? KOMA_CLIENT_VERSION_ID : inst.minecraftVersion,
      loader: inst.loader,
      loaderVersion: inst.loaderVersion,
      gameDir: inst.gameDir,
      javaId: inst.javaId,
      minRamMb: inst.minRamMb,
      maxRamMb: inst.maxRamMb,
      jvmArgs: inst.jvmArgs,
      gameArgs: inst.gameArgs,
      resolutionW: inst.resolutionW,
      resolutionH: inst.resolutionH,
      fullscreen: inst.fullscreen,
      iconColor: inst.iconColor,
    });
    setEditing(inst);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const isCustom = form.minecraftVersion === KOMA_CLIENT_VERSION_ID;
    const normalized = {
      ...form,
      minecraftVersion: isCustom ? KOMA_CLIENT_BASE_MC : form.minecraftVersion,
      loader: isCustom ? ('Forge' as LoaderType) : form.loader,
      loaderVersion: isCustom
        ? KOMA_CLIENT_FORGE_VERSION
        : form.loader === 'Vanilla'
        ? 'Official'
        : form.loaderVersion || 'Latest',
    };
    if (editing === 'new') {
      createInstallation(normalized);
    } else if (editing) {
      updateInstallation(editing.id, normalized);
    }
    setEditing(null);
  };

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Installations
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Isolated Minecraft profiles with separate mods, worlds, saves, and JVM arguments.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer hover:brightness-110 shrink-0"
          style={{
            background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
          }}
        >
          <Plus className="w-4 h-4" />
          New Installation
        </button>
      </div>

      {installations.length === 0 ? (
        <div className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-black/5 dark:bg-white/[0.06] flex items-center justify-center mx-auto text-slate-400">
            <Layers className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              No installations created yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create your first profile with any official Minecraft version — from latest releases down to 1.12.2, 1.8.9, 1.7.10, Beta, and Alpha.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
            style={{
              background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
            }}
          >
            <Plus className="w-4 h-4" />
            Create First Installation
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {installations.map((inst) => {
            const isSelected = inst.id === selectedInstallationId;
            return (
              <div
                key={inst.id}
                onClick={() => setSelectedInstallationId(inst.id)}
                className={`bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md rounded-xl p-5 border transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
                  isSelected
                    ? 'border-purple-500/70'
                    : 'border-black/10 dark:border-white/[0.08] hover:border-white/25'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className="w-11 h-11 rounded-xl shrink-0 flex items-center justify-center text-white font-display font-bold text-lg"
                      style={{ backgroundColor: inst.iconColor }}
                    >
                      {inst.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                        {inst.name}
                      </h2>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {inst.loader} · <span className="font-mono">{inst.minecraftVersion}</span> ·{' '}
                        <span className="font-mono">{(inst.maxRamMb / 1024).toFixed(1)} GB</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 line-clamp-2">
                        {inst.description || 'Custom isolated profile'}
                      </p>
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center justify-between gap-2 pt-3 border-t border-black/5 dark:border-white/[0.06]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {inst.lastPlayed || 'Never played'} · {inst.playTimeHours}h
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(inst)}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      title="Edit"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateInstallation(inst.id)}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      title="Duplicate"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteInstallation(inst.id)}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => launchGame(inst.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer hover:brightness-110"
                      style={{
                        background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                      }}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      Play
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg bg-white dark:bg-[#13131E] border border-black/10 dark:border-white/15 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto koma-scrollbar"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editing === 'new' ? 'Create Installation' : 'Edit Installation'}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 rounded-md text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="sm:col-span-2 space-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Name</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="My Fabric Survival"
                  className="w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-purple-500"
                />
              </label>

              <div className="sm:col-span-2 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    Minecraft Version ({versions.length} available)
                  </span>
                  <div className="flex items-center gap-1">
                    {(['all', 'custom', 'release', 'snapshot', 'old_beta', 'old_alpha'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setVersionTypeFilter(t)}
                        className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                          versionTypeFilter === t
                            ? 'bg-purple-500/25 text-purple-200'
                            : 'text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        {t === 'all'
                          ? 'All'
                          : t === 'custom'
                          ? 'KOMA'
                          : t === 'old_beta'
                          ? 'Beta'
                          : t === 'old_alpha'
                          ? 'Alpha'
                          : t === 'release'
                          ? 'Release'
                          : 'Snap'}
                      </button>
                    ))}
                  </div>
                </div>
                <select
                  value={form.minecraftVersion}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    if (nextVal === KOMA_CLIENT_VERSION_ID) {
                      setForm({
                        ...form,
                        minecraftVersion: nextVal,
                        loader: 'Forge',
                        loaderVersion: KOMA_CLIENT_FORGE_VERSION,
                        name: form.name.trim() ? form.name : KOMA_CLIENT_VERSION_ID,
                        gameDir:
                          editing === 'new' && settings.defaultMcDir
                            ? `${settings.defaultMcDir}\\instances\\koma-client-1.8.9`
                            : form.gameDir,
                      });
                    } else {
                      const nextDir =
                        editing === 'new' && form.gameDir.toLowerCase().endsWith('koma-client-1.8.9')
                          ? settings.defaultMcDir
                            ? `${settings.defaultMcDir}\\instances\\inst-${Date.now().toString().slice(-5)}`
                            : `instances/inst-${Date.now().toString().slice(-5)}`
                          : form.gameDir;
                      setForm({
                        ...form,
                        minecraftVersion: nextVal,
                        loader: form.minecraftVersion === KOMA_CLIENT_VERSION_ID ? 'Vanilla' : form.loader,
                        loaderVersion: form.minecraftVersion === KOMA_CLIENT_VERSION_ID ? 'Official' : form.loaderVersion,
                        gameDir: nextDir,
                      });
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-[#0B0B12] border border-black/10 dark:border-white/10 text-slate-900 dark:text-white font-mono"
                >
                  {groupedVersions.custom.length > 0 && (
                    <optgroup label="KOMA Custom Client">
                      {groupedVersions.custom.map((v) => (
                        <option key={v.id} value={v.id}>
                          ★ {v.displayName || v.id} (Forge {v.loaderVersion})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedVersions.release.length > 0 && (
                    <optgroup label={`Releases (${groupedVersions.release.length})`}>
                      {groupedVersions.release.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id} ({v.releaseTime})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedVersions.snapshot.length > 0 && (
                    <optgroup label={`Snapshots & Pre-releases (${groupedVersions.snapshot.length})`}>
                      {groupedVersions.snapshot.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id} ({v.releaseTime})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedVersions.old_beta.length > 0 && (
                    <optgroup label={`Old Beta (${groupedVersions.old_beta.length})`}>
                      {groupedVersions.old_beta.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id} ({v.releaseTime})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedVersions.old_alpha.length > 0 && (
                    <optgroup label={`Old Alpha (${groupedVersions.old_alpha.length})`}>
                      {groupedVersions.old_alpha.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id} ({v.releaseTime})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <label className="space-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Mod Loader</span>
                <select
                  value={form.loader}
                  onChange={(e) => setForm({ ...form, loader: e.target.value as LoaderType })}
                  className="w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-[#0B0B12] border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
                >
                  {LOADERS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Java Runtime</span>
                <select
                  value={form.javaId}
                  onChange={(e) => setForm({ ...form, javaId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-[#0B0B12] border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
                >
                  {javaRuntimes.length === 0 ? (
                    <option value="">Auto-detect / Install in Java Manager</option>
                  ) : (
                    javaRuntimes.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.name} ({j.version})
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="sm:col-span-2 space-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Max RAM: {form.maxRamMb} MB</span>
                <input
                  type="range"
                  min={1024}
                  max={16384}
                  step={512}
                  value={form.maxRamMb}
                  onChange={(e) => setForm({ ...form, maxRamMb: Number(e.target.value) })}
                  className="w-full accent-purple-500 mt-2"
                />
              </label>

              <label className="sm:col-span-2 space-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Description</span>
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Optional note about this profile"
                  className="w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </label>

              <label className="sm:col-span-2 space-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Game Directory</span>
                <input
                  value={form.gameDir}
                  onChange={(e) => setForm({ ...form, gameDir: e.target.value })}
                  className="w-full px-3 py-2 font-mono text-[11px] rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </label>

              <label className="sm:col-span-2 space-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">JVM Arguments</span>
                <input
                  value={form.jvmArgs}
                  onChange={(e) => setForm({ ...form, jvmArgs: e.target.value })}
                  className="w-full px-3 py-2 font-mono text-[11px] rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
                style={{
                  background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                }}
              >
                Save Installation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
