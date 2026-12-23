import React, { useEffect, useRef, useState } from 'react';
import {
  ArchiveRestore,
  Archive,
  Trash2,
  Plus,
  RefreshCw,
  Upload,
  Check,
  Server as ServerIcon,
  Copy,
  Globe,
  FolderOpen,
} from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { isDesktopHost, openDesktopFolder } from '../../services/desktopBridge';
import { QuickTargetBar } from '../QuickTargetBar';
import { SkinViewer3D } from '../SkinViewer3D';
import type { WorldSave } from '../../types/launcher';

export function WorldsView() {
  const {
    worlds,
    selectedInstallation,
    selectedInstallationId,
    refreshWorlds,
    backupWorld,
    restoreWorldBackup,
    importWorld,
    deleteWorld,
    settings,
  } = useLauncher();
  const [name, setName] = useState('');
  const [mcVersion, setMcVersion] = useState(selectedInstallation?.minecraftVersion || '1.21.4');
  const [gameMode, setGameMode] = useState<WorldSave['gameMode']>('Survival');
  const [showAdd, setShowAdd] = useState(false);

  const isFa = settings.language === 'fa';
  const savesPathHint = selectedInstallation?.gameDir
    ? `${selectedInstallation.gameDir.replace(/[\\/]+$/, '')}\\saves`
    : 'saves/';

  useEffect(() => {
    refreshWorlds();
    if (selectedInstallation?.minecraftVersion) {
      setMcVersion(selectedInstallation.minecraftVersion);
    }
  }, [selectedInstallationId, selectedInstallation?.minecraftVersion, refreshWorlds]);

  const handleImport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    importWorld(name, mcVersion, gameMode);
    setName('');
    setShowAdd(false);
  };

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Worlds</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage local saves, create instant backups, restore archives, and import worlds.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refreshWorlds}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Scan Disk
          </button>
          {isDesktopHost() && selectedInstallation ? (
            <button
              type="button"
              onClick={() => openDesktopFolder(selectedInstallation.id, 'saves')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{
                background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
              }}
            >
              <FolderOpen className="w-4 h-4" />
              {isFa ? 'باز کردن پوشه saves' : 'Open Saves Folder'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowAdd(!showAdd)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{
                background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
              }}
            >
              <Plus className="w-4 h-4" />
              Import World
            </button>
          )}
        </div>
      </div>

      <QuickTargetBar subFolder="saves" />

      {showAdd && (
        <form
          onSubmit={handleImport}
          className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
        >
          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="text-slate-500 dark:text-slate-400">World Name</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Skyblock Base"
              className="w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">MC Version</span>
            <input
              required
              value={mcVersion}
              onChange={(e) => setMcVersion(e.target.value)}
              placeholder="1.21.4"
              className="w-full px-3 py-2 font-mono rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Game Mode</span>
            <select
              value={gameMode}
              onChange={(e) => setGameMode(e.target.value as WorldSave['gameMode'])}
              className="w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-[#0B0B12] border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
            >
              <option>Survival</option>
              <option>Creative</option>
              <option>Hardcore</option>
              <option>Adventure</option>
            </select>
          </label>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
            style={{ backgroundColor: settings.accentColor }}
          >
            Add World
          </button>
        </form>
      )}

      <div className="space-y-4">
        {worlds.length === 0 ? (
          <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-12 text-center space-y-2.5">
            <Globe className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {selectedInstallation
                ? isFa
                  ? `هنوز هیچ دنیایی در پروفایل «${selectedInstallation.name}» پیدا نشد`
                  : `No worlds found in "${selectedInstallation.name}"`
                : 'No worlds found yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono break-all" dir="ltr">
              {savesPathHint}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isFa
                ? 'یک دنیا داخل بازی بسازید یا پوشه دنیا (حاوی level.dat) را در مسیر بالا کپی کرده و «اسکن دیسک» را بزنید.'
                : 'Create a world in Minecraft or copy a world folder containing level.dat into the path above, then click Scan Disk.'}
            </p>
          </div>
        ) : (
          worlds.map((world) => (
          <div
            key={world.id}
            className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {world.name}
                </h2>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  {world.gameMode} · MC {world.mcVersion} · {world.sizeMb} MB · Last played {world.lastPlayed}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => backupWorld(world.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Backup Now
                </button>
                <button
                  type="button"
                  onClick={() => deleteWorld(world.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  title="Delete world"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {world.backups.length > 0 && (
              <div className="pt-3 border-t border-black/5 dark:border-white/[0.06] space-y-2">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Saved Backups ({world.backups.length})
                </div>
                {world.backups.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between text-xs bg-black/[0.03] dark:bg-black/25 rounded-lg px-3 py-2"
                  >
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {b.createdAt} · {b.sizeMb} MB
                    </span>
                    <button
                      type="button"
                      onClick={() => restoreWorldBackup(world.id, b.id)}
                      className="inline-flex items-center gap-1 font-medium cursor-pointer hover:underline"
                      style={{ color: settings.accentColor }}
                    >
                      <ArchiveRestore className="w-3.5 h-3.5" />
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          ))
        )}
      </div>
    </div>
  );
}

export function ServersView() {
  const { servers, addServer, deleteServer, pingServer, settings, notify } = useLauncher();
  const [groupFilter, setGroupFilter] = useState('All');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [group, setGroup] = useState('Survival');
  const [desc, setDesc] = useState('');

  const groups = ['All', ...Array.from(new Set(servers.map((s) => s.group)))];
  const visible = groupFilter === 'All' ? servers : servers.filter((s) => s.group === groupFilter);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !address.trim()) return;
    addServer({ name: name.trim(), address: address.trim(), group, description: desc.trim() });
    setName('');
    setAddress('');
    setDesc('');
  };

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Servers</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Organize multiplayer servers by group and run status checks.
        </p>
      </div>

      {/* Add Server Form */}
      <form
        onSubmit={handleAdd}
        className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
      >
        <label className="text-xs space-y-1">
          <span className="text-slate-500 dark:text-slate-400">Server Name</span>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="My SMP"
            className="w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
          />
        </label>
        <label className="text-xs space-y-1">
          <span className="text-slate-500 dark:text-slate-400">Server Address</span>
          <input
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="play.example.net"
            className="w-full px-3 py-2 font-mono rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
          />
        </label>
        <label className="text-xs space-y-1">
          <span className="text-slate-500 dark:text-slate-400">Group</span>
          <input
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
          />
        </label>
        <label className="text-xs space-y-1">
          <span className="text-slate-500 dark:text-slate-400">Description</span>
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Optional note"
            className="w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
          />
        </label>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
          style={{
            background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
          }}
        >
          Add Server
        </button>
      </form>

      {/* Group Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-black/5 dark:bg-[#12121B] border border-black/10 dark:border-white/[0.08] self-start w-fit">
        {groups.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGroupFilter(g)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              groupFilter === g
                ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {/* Server List */}
      {visible.length === 0 ? (
        <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-12 text-center space-y-2">
          <ServerIcon className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No servers saved yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Add any Minecraft Java Edition server above to check real online status, player count, and ping.
          </p>
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visible.map((srv) => (
          <div
            key={srv.id}
            className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-black/5 dark:bg-white/[0.06] flex items-center justify-center shrink-0">
                  <ServerIcon className="w-5 h-5" style={{ color: settings.accentColor }} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {srv.name}
                  </h3>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {srv.address} · {srv.group}
                  </div>
                  {(srv.motd || srv.description) && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                      {srv.motd || srv.description}
                    </p>
                  )}
                  {srv.serverVersion && (
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                      {srv.serverVersion}
                    </div>
                  )}
                </div>
              </div>
              <span
                className={`text-xs font-semibold shrink-0 ${
                  srv.online === null
                    ? 'text-slate-400'
                    : srv.online
                    ? 'text-emerald-500'
                    : 'text-red-400'
                }`}
              >
                {srv.online === null ? 'Pinging…' : srv.online ? 'Online' : 'Offline'}
              </span>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-black/5 dark:border-white/[0.06] text-xs">
              <span className="font-mono text-slate-500 dark:text-slate-400">
                {srv.playersOnline.toLocaleString()} / {srv.playersMax.toLocaleString()} ·{' '}
                {srv.latencyMs !== null ? `${srv.latencyMs}ms` : '—'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => pingServer(srv.id)}
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  title="Check Status"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${srv.online === null ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(srv.address).catch(() => {});
                    notify('IP Copied', srv.address, 'info');
                  }}
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  title="Copy Address"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteServer(srv.id)}
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  title="Delete Server"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      )}
    </div>
  );
}

export function SkinsView() {
  const { skins, activeSkin, setActiveSkin, addSkin, deleteSkin, settings, notify } = useLauncher();
  const [newName, setNewName] = useState('');
  const [model, setModel] = useState<'Classic' | 'Slim'>('Classic');
  const [primaryColor, setPrimaryColor] = useState('#1E1B2E');
  const [accentColor, setAccentColor] = useState(settings.accentColor);
  const fileRef = useRef<HTMLInputElement>(null);

  const handlePngUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.includes('png') && !file.name.toLowerCase().endsWith('.png')) {
      notify('Invalid File', 'Please select a PNG image file for Minecraft skins.', 'error');
      e.target.value = '';
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      notify('File Too Large', 'Skin PNG must be smaller than 4 MB.', 'error');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const probe = new Image();
      probe.onload = () => {
        const w = probe.naturalWidth;
        const h = probe.naturalHeight;
        const isModern = Math.abs(w / h - 1) < 0.05 && w >= 64;
        const isLegacy = Math.abs(w / h - 2) < 0.05 && w >= 64;
        if (!isModern && !isLegacy) {
          notify(
            'Invalid Skin Dimensions',
            `Got ${w}×${h}. Minecraft skins must be 64×64, 64×32, or an HD multiple (e.g. 128×128).`,
            'error'
          );
          return;
        }
        addSkin({
          name: file.name.replace(/\.png$/i, ''),
          model: isLegacy ? 'Classic' : model,
          primaryColor,
          secondaryColor: settings.secondaryColor,
          accentColor,
          imageDataUrl: dataUrl,
        });
      };
      probe.onerror = () => {
        notify('Invalid PNG', 'Could not decode the selected image file.', 'error');
      };
      probe.src = dataUrl;
    };
    reader.onerror = () => {
      notify('Read Failed', 'Could not read the selected file.', 'error');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    addSkin({
      name: newName.trim(),
      model,
      primaryColor,
      secondaryColor: settings.secondaryColor,
      accentColor,
    });
    setNewName('');
  };

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Skins</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Interactive 3D skin viewer with full UV mapping (64×64, 64×32 legacy, HD), outer overlay toggle, and Classic/Slim models.
          </p>
        </div>
        <div>
          <input ref={fileRef} type="file" accept="image/png,.png" onChange={handlePngUpload} className="hidden" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
            style={{
              background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
            }}
          >
            <Upload className="w-3.5 h-3.5" />
            Import Skin PNG
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <SkinViewer3D skin={activeSkin} />
          {activeSkin && (
            <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{activeSkin.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {activeSkin.model} model · {activeSkin.imageDataUrl ? 'Custom PNG' : 'Color preset'} · Added {activeSkin.addedAt}
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-500 inline-flex items-center gap-1 shrink-0">
                <Check className="w-3.5 h-3.5" />
                Active
              </span>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-5">
          <form
            onSubmit={handleCreate}
            className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5"
          >
            <div className="sm:col-span-2 text-sm font-semibold text-slate-900 dark:text-white">
              Create Custom Skin Preset
            </div>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Preset name (e.g. Amethyst Mage)"
              className="px-3 py-2 text-xs rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
            />
            <select
              value={model}
              onChange={(e) => setModel(e.target.value as 'Classic' | 'Slim')}
              className="px-3 py-2 text-xs rounded-lg bg-black/5 dark:bg-[#0B0B12] border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
            >
              <option value="Classic">Classic (Steve 4px arms)</option>
              <option value="Slim">Slim (Alex 3px arms)</option>
            </select>
            <label className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-black/5 dark:bg-black/30">
              <span className="text-slate-600 dark:text-slate-300">Armor Color</span>
              <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} />
            </label>
            <label className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-black/5 dark:bg-black/30">
              <span className="text-slate-600 dark:text-slate-300">Visor Accent</span>
              <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} />
            </label>
            <button
              type="submit"
              className="sm:col-span-2 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
              style={{
                background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
              }}
            >
              Save &amp; Equip Skin
            </button>
          </form>

          {skins.length === 0 ? (
            <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Your skin library is empty. Import a PNG skin above or create a color preset.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {skins.map((s) => (
                <div
                  key={s.id}
                  onClick={() => setActiveSkin(s.id)}
                  className={`bg-white/85 dark:bg-[#12121B]/85 rounded-xl p-4 border cursor-pointer flex items-center justify-between gap-3 ${
                    s.active ? 'border-purple-500' : 'border-black/10 dark:border-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {s.imageDataUrl ? (
                      <img
                        src={s.imageDataUrl}
                        alt={s.name}
                        className="w-9 h-9 rounded-lg border border-white/15 shrink-0 object-contain bg-black/40"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    ) : (
                      <div
                        className="w-9 h-9 rounded-lg border border-white/15 shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${s.primaryColor} 50%, ${s.accentColor} 100%)`,
                        }}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {s.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {s.model} · {s.imageDataUrl ? 'PNG' : 'Preset'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSkin(s.id);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-400 cursor-pointer"
                    title="Delete skin"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
