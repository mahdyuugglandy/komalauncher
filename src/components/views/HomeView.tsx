import React from 'react';
import {
  Play,
  Square,
  ChevronDown,
  Palette,
  ArrowUpRight,
  Server,
  Clock,
  Cpu,
  Download,
  Plus,
  Package,
} from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { DEFAULT_AVATAR, INITIAL_NEWS } from '../../data/defaults';
import { recommendJavaForVersion } from '../../services/apis';

export function HomeView() {
  const {
    installations,
    selectedInstallation,
    setSelectedInstallationId,
    activeAccount,
    launchState,
    launchGame,
    stopGame,
    downloads,
    servers,
    content,
    setActiveSection,
    settings,
    setIsBgDrawerOpen,
    resolvedBackgroundUrl,
    notify,
  } = useLauncher();

  const isRunning = launchState.status === 'running';
  const isPreparing = launchState.status === 'preparing';
  const activeDownload = downloads.find((d) => d.status === 'downloading');
  const installedModpacks = content.filter((c) => c.kind === 'modpack');
  const recommendedJava = selectedInstallation
    ? recommendJavaForVersion(selectedInstallation.minecraftVersion)
    : null;

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-8">
      {/* Main Hero Launcher Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-white/15 min-h-[300px] flex flex-col justify-between p-6 lg:p-8">
        <img
          src={resolvedBackgroundUrl}
          alt="KOMA Launcher Backdrop"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
          style={{
            filter: settings.backgroundBlur ? `blur(${settings.blurIntensity}px)` : undefined,
            transform: settings.backgroundBlur ? 'scale(1.06)' : undefined,
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(105deg, rgba(9,9,13,0.92) 0%, rgba(9,9,13,0.68) 52%, rgba(9,9,13,0.38) 100%)',
          }}
        />

        {/* Top Row: Welcome & Quick Theme */}
        <div className="relative z-10 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={activeAccount?.avatarUrl || DEFAULT_AVATAR}
              alt={activeAccount?.username || 'Player'}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-xl object-cover border border-white/20"
            />
            <div>
              <p className="text-xs font-medium text-slate-300">
                {activeAccount
                  ? settings.language === 'fa'
                    ? 'خوش آمدید،'
                    : 'Welcome back,'
                  : settings.language === 'fa'
                  ? 'شروع کار با'
                  : 'Get started with'}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {activeAccount ? activeAccount.username : 'KOMA Launcher'}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsBgDrawerOpen(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-black/45 hover:bg-black/65 border border-white/15 backdrop-blur-md cursor-pointer transition-colors"
          >
            <Palette className="w-3.5 h-3.5" style={{ color: settings.accentColor }} />
            <span className="hidden sm:inline">
              {settings.language === 'fa' ? 'شخصی‌سازی پس‌زمینه' : 'Customize Background'}
            </span>
          </button>
        </div>

        {/* Bottom Row: Active Profile + Giant Play Action */}
        <div className="relative z-10 mt-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            {selectedInstallation ? (
              <>
                <div className="text-xs text-slate-300">
                  <span>{selectedInstallation.loader}</span>
                  <span className="mx-2 text-slate-500">·</span>
                  <span className="font-mono">{selectedInstallation.minecraftVersion}</span>
                  <span className="mx-2 text-slate-500">·</span>
                  <span className="font-mono">{(selectedInstallation.maxRamMb / 1024).toFixed(1)} GB RAM</span>
                  {recommendedJava && (
                    <>
                      <span className="mx-2 text-slate-500">·</span>
                      <span>{recommendedJava.label}</span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <select
                      aria-label="Select Minecraft installation"
                      value={selectedInstallation.id}
                      onChange={(e) => setSelectedInstallationId(e.target.value)}
                      className="appearance-none bg-black/60 hover:bg-black/75 border border-white/20 rounded-xl ps-4 pe-9 py-2.5 text-sm font-semibold text-white backdrop-blur-md focus:outline-none focus:border-white/40 cursor-pointer min-w-[240px]"
                    >
                      {installations.map((inst) => (
                        <option key={inst.id} value={inst.id} className="bg-[#111119] text-white">
                          {inst.name} ({inst.minecraftVersion})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-300 absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveSection('installations')}
                    className="px-3.5 py-2.5 rounded-xl text-xs font-medium text-slate-200 bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md cursor-pointer"
                  >
                    {settings.language === 'fa' ? 'مدیریت پروفایل' : 'Configure'}
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-200">
                  {settings.language === 'fa'
                    ? 'هنوز هیچ پروفایلی نساخته‌اید. اولین نسخه ماینکرفت خود را اضافه کنید.'
                    : 'No installation configured yet. Create your first Minecraft profile or install a version.'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveSection('installations')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-white/15 hover:bg-white/20 border border-white/20 backdrop-blur-md cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {settings.language === 'fa' ? 'ساخت پروفایل جدید' : 'Create Installation'}
                  </button>
                  {!activeAccount && (
                    <button
                      type="button"
                      onClick={() => setActiveSection('accounts')}
                      className="px-4 py-2.5 rounded-xl text-xs font-medium text-slate-200 bg-black/50 hover:bg-black/70 border border-white/15 backdrop-blur-md cursor-pointer"
                    >
                      {settings.language === 'fa' ? 'افزودن حساب' : 'Add Account'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {isRunning ? (
              <button
                type="button"
                onClick={stopGame}
                className="flex items-center justify-center gap-2.5 px-10 py-4 rounded-xl text-base font-bold text-white bg-red-600 hover:bg-red-500 transition-all cursor-pointer shadow-lg shadow-red-900/40"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>{settings.language === 'fa' ? 'توقف بازی' : 'STOP'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => launchGame()}
                disabled={isPreparing}
                className="flex items-center justify-center gap-3 px-12 py-4 rounded-xl text-base font-bold text-white transition-all cursor-pointer hover:brightness-110 active:scale-[0.98] disabled:opacity-75"
                style={{
                  background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                  boxShadow: `0 12px 32px -8px ${settings.accentColor}99`,
                }}
              >
                <Play className="w-5 h-5 fill-current" />
                <span>
                  {isPreparing
                    ? settings.language === 'fa'
                      ? 'در حال آماده‌سازی...'
                      : 'LAUNCHING…'
                    : settings.language === 'fa'
                    ? 'شروع بازی'
                    : 'PLAY'}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Active Status Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setActiveSection('play')}
          className="text-start bg-white/80 dark:bg-[#12121B]/80 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl p-4 hover:border-white/25 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Game Status</span>
            <Clock className="w-3.5 h-3.5" />
          </div>
          <div className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-white truncate">
            {launchState.status !== 'idle'
              ? launchState.stage
              : selectedInstallation
              ? `Ready · ${selectedInstallation.playTimeHours}h played`
              : 'No profile selected'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('downloads')}
          className="text-start bg-white/80 dark:bg-[#12121B]/80 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl p-4 hover:border-white/25 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Download Queue</span>
            <Download className="w-3.5 h-3.5" />
          </div>
          <div className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-white truncate">
            {activeDownload
              ? `${activeDownload.title} · ${activeDownload.progress}%`
              : `${downloads.filter((d) => d.status === 'completed').length} completed · Idle`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('java-manager')}
          className="text-start bg-white/80 dark:bg-[#12121B]/80 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl p-4 hover:border-white/25 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Recommended Runtime</span>
            <Cpu className="w-3.5 h-3.5" />
          </div>
          <div className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-white truncate">
            {recommendedJava ? `${recommendedJava.label} · ${settings.gcType}` : `Auto-detect · ${settings.gcType}`}
          </div>
        </button>
      </section>

      {/* Modpacks & Servers */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Modpacks
            </h2>
            <button
              type="button"
              onClick={() => setActiveSection('modpacks')}
              className="flex items-center gap-1 text-xs font-medium hover:underline cursor-pointer"
              style={{ color: settings.accentColor }}
            >
              Browse Modrinth
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {installedModpacks.length === 0 ? (
            <div className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl p-8 text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-black/5 dark:bg-white/[0.06] flex items-center justify-center mx-auto text-slate-400">
                <Package className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  No modpacks installed yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Search real modpacks directly from Modrinth API v2 or import a local <code className="font-mono">.mrpack</code> file.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection('modpacks')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
                style={{
                  background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                }}
              >
                Explore Modrinth
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {installedModpacks.slice(0, 4).map((pack) => (
                <div
                  key={pack.id}
                  className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl p-4 space-y-2"
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {pack.loader} · <span className="font-mono">{pack.mcVersion}</span>
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                    {pack.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {pack.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Saved Servers */}
        <div className="xl:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Saved Servers
            </h2>
            <button
              type="button"
              onClick={() => setActiveSection('servers')}
              className="flex items-center gap-1 text-xs font-medium hover:underline cursor-pointer"
              style={{ color: settings.accentColor }}
            >
              Manage
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl divide-y divide-black/5 dark:divide-white/[0.06]">
            {servers.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Server className="w-5 h-5 mx-auto text-slate-400" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No servers added yet
                </p>
                <button
                  type="button"
                  onClick={() => setActiveSection('servers')}
                  className="text-xs font-semibold hover:underline cursor-pointer"
                  style={{ color: settings.accentColor }}
                >
                  Add your first server
                </button>
              </div>
            ) : (
              servers.slice(0, 4).map((srv) => (
                <div key={srv.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-black/5 dark:bg-white/[0.06] flex items-center justify-center shrink-0">
                      <Server className="w-4 h-4" style={{ color: settings.accentColor }} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {srv.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                        {srv.address} · {srv.playersOnline.toLocaleString()} online · {srv.latencyMs ?? '--'}ms
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(srv.address).catch(() => {});
                      notify('Server Address Copied', srv.address, 'info');
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer shrink-0"
                  >
                    Copy IP
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Latest News */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Latest News
          </h2>
          <button
            type="button"
            onClick={() => setActiveSection('news')}
            className="flex items-center gap-1 text-xs font-medium hover:underline cursor-pointer"
            style={{ color: settings.accentColor }}
          >
            View all news
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {INITIAL_NEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSection('news')}
              className="text-start bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-xl overflow-hidden hover:border-white/25 transition-colors cursor-pointer"
            >
              {item.imageUrl && (
                <div className="aspect-[16/9] overflow-hidden bg-[#181826]">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="p-4 space-y-1.5">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {item.category} · {item.date}
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {item.summary}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
