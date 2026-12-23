import React, { useRef, useState } from 'react';
import {
  Check,
  Trash2,
  Plus,
  Cpu,
  Download,
  Pause,
  Play,
  RotateCcw,
  X,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { ACCENT_PRESETS, BUILTIN_BACKGROUNDS, INITIAL_NEWS } from '../../data/defaults';
import {
  cancelDesktopUpdateDownload,
  checkDesktopDifferentialUpdates,
  checkDesktopUpdates,
  fetchDesktopInfo,
  installDesktopUpdateAndRestart,
  isDesktopHost,
  startDesktopUpdateDownload,
  type DesktopUpdateInfo,
} from '../../services/desktopBridge';

export function AccountsView() {
  const {
    accounts,
    activeAccountId,
    setActiveAccountId,
    addAccount,
    removeAccount,
    msAuthState,
    startMicrosoftLogin,
    cancelMicrosoftLogin,
    settings,
  } = useLauncher();
  const [username, setUsername] = useState('');
  const [type, setType] = useState<'Microsoft' | 'Offline Profile'>('Offline Profile');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (type === 'Microsoft') {
      startMicrosoftLogin();
      return;
    }
    if (!username.trim()) return;
    addAccount(username, type);
    setUsername('');
  };

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Accounts</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Offline profiles use Minecraft&apos;s exact UUID v3 formula. Live Microsoft OAuth 2.0 Device Code sign-in runs inside the Windows desktop app.
        </p>
      </div>

      <form
        onSubmit={handleAdd}
        className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-5 flex flex-col sm:flex-row gap-3"
      >
        <input
          required={type === 'Offline Profile'}
          disabled={type === 'Microsoft'}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder={type === 'Microsoft' ? 'Sign in via Microsoft device code' : 'Offline Minecraft username'}
          className="flex-1 px-3 py-2 text-xs rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white disabled:opacity-50"
        />
        <select
          value={type}
          onChange={(e) => setType(e.target.value as 'Microsoft' | 'Offline Profile')}
          className="px-3 py-2 text-xs rounded-lg bg-black/5 dark:bg-[#0B0B12] border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
        >
          <option value="Offline Profile">Offline Profile (UUID v3)</option>
          <option value="Microsoft">Microsoft (OAuth 2.0 Device Code)</option>
        </select>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
          style={{
            background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
          }}
        >
          <UserPlus className="w-4 h-4" />
          {type === 'Microsoft' ? 'Sign In with Microsoft' : 'Add Offline Profile'}
        </button>
      </form>

      {msAuthState.status === 'waiting' && (
        <div className="bg-white/90 dark:bg-[#161327] border border-purple-500/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              Waiting for Microsoft Sign-In
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-300">
              {msAuthState.userCode ? (
                <>
                  Visit{' '}
                  <span className="font-mono underline">{msAuthState.verificationUri || 'https://www.microsoft.com/link'}</span>{' '}
                  and enter code:{' '}
                  <span className="font-mono font-bold text-sm px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                    {msAuthState.userCode}
                  </span>
                </>
              ) : (
                'Requesting device code from Microsoft…'
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={cancelMicrosoftLogin}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-black/10 dark:bg-white/10 text-slate-900 dark:text-white cursor-pointer shrink-0"
          >
            Cancel
          </button>
        </div>
      )}

      {msAuthState.status === 'error' && msAuthState.error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 text-xs text-red-400">
          {msAuthState.error}
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-12 text-center space-y-2">
          <UserPlus className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No accounts added yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create an offline profile above or sign in with Microsoft inside the Windows desktop app.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {accounts.map((acc) => {
            const isActive = acc.id === activeAccountId;
            return (
              <div
                key={acc.id}
                onClick={() => setActiveAccountId(acc.id)}
                className={`bg-white/85 dark:bg-[#12121B]/85 rounded-xl p-5 border cursor-pointer flex items-center justify-between gap-4 ${
                  isActive ? 'border-purple-500' : 'border-black/10 dark:border-white/[0.08]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={acc.avatarUrl}
                    alt={acc.username}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-white/15"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {acc.username}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {acc.type} · Added {acc.addedAt}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                      {acc.uuid}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isActive && (
                    <span className="text-xs font-semibold text-emerald-500 inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      Active
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeAccount(acc.id);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-400 cursor-pointer"
                    title="Remove account"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function JavaManagerView() {
  const {
    javaRuntimes,
    addJavaRuntime,
    removeJavaRuntime,
    setDefaultJavaRuntime,
    installManagedJava,
    testJavaRuntime,
    settings,
  } = useLauncher();

  const [name, setName] = useState('');
  const [version, setVersion] = useState('21.0.5');
  const [path, setPath] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !path.trim()) return;
    const major = Number(version.split('.')[0]) || 21;
    addJavaRuntime({ name: name.trim(), version: version.trim(), major, vendor: 'Custom', arch: 'x64', path: path.trim() });
    setName('');
    setPath('');
  };

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Java Manager
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage Java 8, 17, 21, and 25 runtimes. Recommended: Java 8 (≤1.16.5), Java 17 (1.17–1.20.4), Java 21 (1.20.5+), Java 25 (26.x+).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[8, 17, 21, 25].map((major) => (
            <button
              key={major}
              type="button"
              onClick={() => installManagedJava(major)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Java {major}
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={handleAdd}
        className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
      >
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Runtime label (e.g. Zulu 21)"
          className="px-3 py-2 text-xs rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
        />
        <input
          required
          value={version}
          onChange={(e) => setVersion(e.target.value)}
          placeholder="Version (21.0.5)"
          className="px-3 py-2 font-mono text-xs rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
        />
        <input
          required
          value={path}
          onChange={(e) => setPath(e.target.value)}
          placeholder="C:\\Path\\To\\javaw.exe"
          className="px-3 py-2 font-mono text-xs rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
          style={{
            background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          Add Custom Java
        </button>
      </form>

      {javaRuntimes.length === 0 ? (
        <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-12 text-center space-y-2">
          <Cpu className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No Java runtimes registered
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Download Eclipse Temurin 8, 17, 21, or 25 above, register a custom path, or run inside the Windows desktop app to auto-detect local JDK/JRE installs.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {javaRuntimes.map((rt) => (
            <div
              key={rt.id}
              className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-black/5 dark:bg-white/[0.06] flex items-center justify-center shrink-0">
                  <Cpu className="w-5 h-5" style={{ color: settings.accentColor }} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{rt.name}</span>
                    {rt.isDefault && (
                      <span className="text-[11px] font-medium text-emerald-500">Default</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Java {rt.version} · {rt.vendor} · {rt.arch} · {rt.managed ? 'Managed' : 'System'}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">{rt.path}</div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => testJavaRuntime(rt)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white cursor-pointer"
                >
                  Test
                </button>
                {!rt.isDefault && (
                  <button
                    type="button"
                    onClick={() => setDefaultJavaRuntime(rt.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: settings.secondaryColor }}
                  >
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeJavaRuntime(rt.id)}
                  className="p-1.5 text-slate-400 hover:text-red-400 cursor-pointer"
                  title="Remove Java runtime"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DownloadsView() {
  const {
    downloads,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    retryDownload,
    clearCompletedDownloads,
    settings,
  } = useLauncher();

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Downloads
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Queue progress, speed, SHA-1 hash verification, pause/resume, and download history.
          </p>
        </div>

        <button
          type="button"
          onClick={clearCompletedDownloads}
          className="px-3.5 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
        >
          Clear Completed
        </button>
      </div>

      {downloads.length === 0 ? (
        <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-12 text-center space-y-2">
          <Download className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No downloads in queue
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Install a version, mod, modpack, shader, or Java runtime to track progress here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {downloads.map((d) => (
            <div
              key={d.id}
              className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {d.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {d.category} · {d.source} ·{' '}
                    {d.sizeMb > 0
                      ? `${d.downloadedMb}/${d.sizeMb} MB`
                      : d.downloadedMb > 0
                      ? `${d.downloadedMb} MB`
                      : 'Calculating size…'}{' '}
                    · {d.status === 'downloading' ? `${d.speedMbps} MB/s` : d.status}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {d.status === 'downloading' && (
                    <button
                      type="button"
                      onClick={() => pauseDownload(d.id)}
                      className="p-1.5 rounded-lg bg-black/5 dark:bg-white/10 text-slate-700 dark:text-white cursor-pointer"
                      title="Pause"
                    >
                      <Pause className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {d.status === 'paused' && (
                    <button
                      type="button"
                      onClick={() => resumeDownload(d.id)}
                      className="p-1.5 rounded-lg bg-black/5 dark:bg-white/10 text-slate-700 dark:text-white cursor-pointer"
                      title="Resume"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {(d.status === 'cancelled' || d.status === 'failed') && (
                    <button
                      type="button"
                      onClick={() => retryDownload(d.id)}
                      className="p-1.5 rounded-lg bg-black/5 dark:bg-white/10 text-slate-700 dark:text-white cursor-pointer"
                      title="Retry"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {d.status !== 'completed' && d.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => cancelDownload(d.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 hover:bg-red-500/25 hover:text-red-200 text-xs font-medium cursor-pointer"
                      title="Cancel Download"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${d.progress}%`,
                    background:
                      d.status === 'completed'
                        ? '#10B981'
                        : d.status === 'cancelled'
                        ? '#EF4444'
                        : `linear-gradient(90deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                <span className="truncate">
                  {d.errorMessage
                    ? `Error: ${d.errorMessage}`
                    : d.hash
                    ? `Hash: ${d.hash.slice(0, 16)}…`
                    : 'Hash: Pending verification'}
                </span>
                <span>{d.progress}%</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function NewsView() {
  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">News</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Minecraft release highlights, loader updates, and featured community packs.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {INITIAL_NEWS.map((item) => (
          <article
            key={item.id}
            className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl overflow-hidden"
          >
            {item.imageUrl && (
              <div className="aspect-[16/9] overflow-hidden bg-black/20">
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="p-5 space-y-2">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {item.category} · {item.date}
              </div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {item.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {item.summary}
              </p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function SettingsView() {
  const { settings, updateSettings, resetSettings } = useLauncher();
  const [tab, setTab] = useState<'general' | 'appearance' | 'performance' | 'downloads'>('appearance');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => updateSettings({ customBackgroundUrl: String(reader.result) });
    reader.readAsDataURL(file);
  };

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Settings</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            All preferences persist automatically in your browser.
          </p>
        </div>
        <button
          type="button"
          onClick={resetSettings}
          className="px-3.5 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
        >
          Reset Defaults
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-xl bg-black/5 dark:bg-[#12121B] border border-black/10 dark:border-white/[0.08] w-fit">
        {(['general', 'appearance', 'performance', 'downloads'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg capitalize cursor-pointer ${
              tab === t
                ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-6 space-y-6 max-w-3xl">
        {tab === 'general' && (
          <div className="space-y-4">
            <label className="flex items-center justify-between gap-4 text-sm">
              <span className="text-slate-800 dark:text-slate-200">Language / زبان</span>
              <select
                value={settings.language}
                onChange={(e) => updateSettings({ language: e.target.value as 'en' | 'fa' })}
                className="px-3 py-2 text-xs rounded-lg bg-black/5 dark:bg-[#0B0B12] border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
              >
                <option value="en">English (LTR)</option>
                <option value="fa">فارسی (RTL)</option>
              </select>
            </label>
            <label className="flex items-center justify-between gap-4 text-sm">
              <span className="text-slate-800 dark:text-slate-200">Open Live Console on Launch</span>
              <input
                type="checkbox"
                checked={settings.showConsoleOnLaunch}
                onChange={(e) => updateSettings({ showConsoleOnLaunch: e.target.checked })}
                className="accent-purple-500 w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between gap-4 text-sm">
              <span className="text-slate-800 dark:text-slate-200">Confirm Before Deleting Files</span>
              <input
                type="checkbox"
                checked={settings.confirmBeforeDelete}
                onChange={(e) => updateSettings({ confirmBeforeDelete: e.target.checked })}
                className="accent-purple-500 w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between gap-4 text-sm">
              <span className="text-slate-800 dark:text-slate-200">Automatic Update Checks</span>
              <input
                type="checkbox"
                checked={settings.autoUpdates}
                onChange={(e) => updateSettings({ autoUpdates: e.target.checked })}
                className="accent-purple-500 w-4 h-4"
              />
            </label>
            <label className="block space-y-1.5 text-sm pt-2 border-t border-black/5 dark:border-white/[0.06]">
              <span className="text-slate-800 dark:text-slate-200 text-xs font-medium">
                Microsoft Azure App Client ID (for real OAuth 2.0 Device Code sign-in)
              </span>
              <input
                value={settings.msClientId || ''}
                onChange={(e) => updateSettings({ msClientId: e.target.value })}
                placeholder="Optional Azure public Client ID (or set KOMA_MS_CLIENT_ID env var)"
                className="w-full px-3 py-2 font-mono text-xs rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
              />
            </label>
            <label className="block space-y-1.5 text-sm pt-2 border-t border-black/5 dark:border-white/[0.06]">
              <span className="text-slate-800 dark:text-slate-200 text-xs font-medium">
                Update Manifest URL (GitHub Pages releases.json, GitHub Releases API, or /api/launcher/releases/latest)
              </span>
              <input
                value={settings.updateManifestUrl || ''}
                onChange={(e) => updateSettings({ updateManifestUrl: e.target.value })}
                placeholder="https://api.github.com/repos/mahdyuugglandy/komalauncher/releases/latest"
                className="w-full px-3 py-2 font-mono text-xs rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
              />
            </label>
            <label className="block space-y-1.5 text-sm pt-2 border-t border-black/5 dark:border-white/[0.06]">
              <span className="text-slate-800 dark:text-slate-200 text-xs font-medium">
                Server Status &amp; Maintenance URL
              </span>
              <input
                value={settings.updateStatusUrl || ''}
                onChange={(e) => updateSettings({ updateStatusUrl: e.target.value })}
                placeholder="https://mahdyuugglandy.github.io/komalauncher/data/status.json"
                className="w-full px-3 py-2 font-mono text-xs rounded-lg bg-black/5 dark:bg-black/40 border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
              />
            </label>
            <label className="flex items-center justify-between gap-4 text-sm pt-2 border-t border-black/5 dark:border-white/[0.06]">
              <div>
                <div className="text-slate-800 dark:text-slate-200">Developer Mode (Performance Monitor)</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Shows real-time FPS, frame drops, RAM &amp; CPU overlay.
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(settings.developerMode)}
                onChange={(e) => updateSettings({ developerMode: e.target.checked })}
                className="accent-purple-500 w-4 h-4 shrink-0"
              />
            </label>
          </div>
        )}

        {tab === 'appearance' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-slate-800 dark:text-slate-200">Theme Mode</span>
              <div className="flex gap-1 p-1 rounded-lg bg-black/5 dark:bg-black/40">
                {(['dark', 'light'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => updateSettings({ theme: m })}
                    className={`px-3 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                      settings.theme === m ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white' : 'text-slate-500'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-sm text-slate-800 dark:text-slate-200">Accent Color</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {ACCENT_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() =>
                      updateSettings({ accentColor: preset.accent, secondaryColor: preset.secondary })
                    }
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                      settings.accentColor === preset.accent
                        ? 'border-white text-slate-900 dark:text-white'
                        : 'border-black/10 dark:border-white/10 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0"
                      style={{ backgroundColor: preset.accent }}
                    />
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-800 dark:text-slate-200">Background Wallpaper</span>
                <div>
                  <input ref={fileRef} type="file" accept="image/*" onChange={handleBgUpload} className="hidden" />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:underline"
                    style={{ color: settings.accentColor }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Upload Custom
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {BUILTIN_BACKGROUNDS.map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => updateSettings({ backgroundId: bg.id, customBackgroundUrl: '' })}
                    className={`rounded-lg overflow-hidden border-2 cursor-pointer ${
                      !settings.customBackgroundUrl && settings.backgroundId === bg.id
                        ? 'border-purple-500'
                        : 'border-transparent'
                    }`}
                  >
                    <img src={bg.url} alt={bg.name} referrerPolicy="no-referrer" className="w-full h-16 object-cover" />
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between text-sm">
              <span className="text-slate-800 dark:text-slate-200">Enable Background Blur</span>
              <input
                type="checkbox"
                checked={settings.backgroundBlur}
                onChange={(e) => updateSettings({ backgroundBlur: e.target.checked })}
                className="accent-purple-500 w-4 h-4"
              />
            </label>
          </div>
        )}

        {tab === 'performance' && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300">Default Maximum RAM</span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {settings.defaultRamMb} MB
                </span>
              </div>
              <input
                type="range"
                min={2048}
                max={16384}
                step={512}
                value={settings.defaultRamMb}
                onChange={(e) => updateSettings({ defaultRamMb: Number(e.target.value) })}
                className="w-full accent-purple-500"
              />
            </div>

            <label className="flex items-center justify-between text-sm">
              <span className="text-slate-800 dark:text-slate-200">Garbage Collector</span>
              <select
                value={settings.gcType}
                onChange={(e) => updateSettings({ gcType: e.target.value as 'G1GC' | 'ZGC' | 'Shenandoah' })}
                className="px-3 py-2 text-xs rounded-lg bg-black/5 dark:bg-[#0B0B12] border border-black/10 dark:border-white/10 text-slate-900 dark:text-white"
              >
                <option value="G1GC">G1GC (Recommended)</option>
                <option value="ZGC">ZGC (Low Latency)</option>
                <option value="Shenandoah">Shenandoah GC</option>
              </select>
            </label>

            <label className="flex items-center justify-between text-sm">
              <span className="text-slate-800 dark:text-slate-200">VSync Enabled</span>
              <input
                type="checkbox"
                checked={settings.vsync}
                onChange={(e) => updateSettings({ vsync: e.target.checked })}
                className="accent-purple-500 w-4 h-4"
              />
            </label>
          </div>
        )}

        {tab === 'downloads' && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300">Concurrent Downloads</span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {settings.downloadConcurrency}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={16}
                value={settings.downloadConcurrency}
                onChange={(e) => updateSettings({ downloadConcurrency: Number(e.target.value) })}
                className="w-full accent-purple-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300">Retry Count</span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {settings.downloadRetryCount}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                value={settings.downloadRetryCount}
                onChange={(e) => updateSettings({ downloadRetryCount: Number(e.target.value) })}
                className="w-full accent-purple-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300">Bandwidth Limit (0 = Unlimited)</span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {settings.bandwidthLimitMbps === 0 ? 'Unlimited' : `${settings.bandwidthLimitMbps} MB/s`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={settings.bandwidthLimitMbps}
                onChange={(e) => updateSettings({ bandwidthLimitMbps: Number(e.target.value) })}
                className="w-full accent-purple-500"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function AboutView() {
  const { notify, settings } = useLauncher();
  const [checking, setChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<DesktopUpdateInfo | null>(null);
  const [dlState, setDlState] = useState<'idle' | 'downloading' | 'verifying' | 'ready' | 'error'>('idle');
  const [dlProgress, setDlProgress] = useState(0);
  const [dlSpeed, setDlSpeed] = useState(0);
  const [dlError, setDlError] = useState('');
  const [verifiedSha, setVerifiedSha] = useState('');

  React.useEffect(() => {
    const handleKomaEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<{ eventName: string; payload: Record<string, unknown> }>).detail;
      if (!detail) return;
      const { eventName, payload } = detail;
      if (eventName === 'update-progress') {
        const st = String(payload.status || '');
        setDlState(st === 'verifying' ? 'verifying' : 'downloading');
        setDlProgress(Number(payload.progress || 0));
        setDlSpeed(Number(payload.speedMbps || 0));
      } else if (eventName === 'update-ready') {
        setDlState('ready');
        setDlProgress(100);
        setVerifiedSha(String(payload.sha256 || ''));
        notify('Update Ready', 'SHA-256 verified. Click Install & Restart to apply.', 'success');
      } else if (eventName === 'update-cancelled') {
        setDlState('idle');
        setDlProgress(0);
        setDlSpeed(0);
      } else if (eventName === 'update-error') {
        setDlState('error');
        setDlError(String(payload.error || 'Update failed'));
      }
    };
    window.addEventListener('koma-event', handleKomaEvent);
    return () => {
      window.removeEventListener('koma-event', handleKomaEvent);
    };
  }, [notify]);

  const handleCheck = () => {
    setDlError('');
    if (!isDesktopHost()) {
      notify('Desktop Feature', 'Auto-update checks run inside the Windows KOMA Launcher app.', 'info');
      return;
    }
    setChecking(true);
    setTimeout(() => {
      const result = checkDesktopUpdates(settings.updateManifestUrl || '');
      setChecking(false);
      if (!result) {
        setDlError('Could not read update status.');
        return;
      }
      setUpdateInfo(result);
      if (result.error) {
        setDlError(result.error);
      } else if (result.updateAvailable) {
        notify('Update Available', `Version ${result.latestVersion} is ready to download.`, 'info');
      } else {
        notify('Up to Date', `You are running KOMA Launcher ${result.currentVersion}.`, 'success');
      }
    }, 50);
  };

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-2xl p-8 max-w-2xl space-y-5">
        <div className="flex items-center gap-4">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center text-white font-display font-bold text-2xl"
            style={{
              background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
            }}
          >
            K
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              KOMA Launcher
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Version {(isDesktopHost() ? fetchDesktopInfo()?.version : null) || '1.0.0'} · Obsidian &amp; Neon Violet Edition
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Interactive Minecraft launcher featuring isolated installations, live Mojang version manifest &amp; Modrinth API browsing, modpacks, resource &amp; shader packs, worlds, servers, 3D skin preview, Java runtime management, download queue, and verified SHA-256 auto-updates.
        </p>

        {dlError && (
          <div className="text-xs rounded-xl border border-red-500/30 bg-red-500/10 text-red-300 px-4 py-3">
            {dlError}
          </div>
        )}

        {updateInfo && updateInfo.updateAvailable && (
          <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-white">
                Update {updateInfo.latestVersion} {updateInfo.mandatory ? '(Mandatory)' : '(Optional)'}
              </div>
              <div className="text-xs font-mono text-purple-200">{updateInfo.fileSizeLabel}</div>
            </div>
            {updateInfo.changelog.length > 0 && (
              <ul className="text-xs text-slate-200 space-y-1 list-disc pl-4">
                {updateInfo.changelog.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            )}
            {(dlState === 'downloading' || dlState === 'verifying') && (
              <div className="space-y-1.5">
                <div className="w-full h-2 rounded-full bg-black/30 overflow-hidden">
                  <div
                    className="h-full bg-purple-500 transition-all duration-150"
                    style={{ width: `${dlProgress}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] font-mono text-slate-300">
                  <span>{dlState === 'verifying' ? 'Verifying SHA-256…' : `${dlSpeed} MB/s`}</span>
                  <span>{dlProgress}%</span>
                </div>
              </div>
            )}
            {dlState === 'ready' && (
              <div className="text-[11px] font-mono text-emerald-300 break-all">
                SHA-256 verified: {verifiedSha}
              </div>
            )}
            <div className="flex items-center gap-2 pt-1">
              {dlState === 'idle' || dlState === 'error' ? (
                <button
                  type="button"
                  onClick={() => {
                    setDlError('');
                    startDesktopUpdateDownload();
                  }}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 cursor-pointer"
                >
                  Download Update
                </button>
              ) : null}
              {(dlState === 'downloading' || dlState === 'verifying') && (
                <button
                  type="button"
                  onClick={cancelDesktopUpdateDownload}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  Cancel
                </button>
              )}
              {dlState === 'ready' && (
                <button
                  type="button"
                  onClick={() => {
                    const ok = installDesktopUpdateAndRestart();
                    if (!ok) {
                      setDlError('Silent post-exit installer only runs on packaged Windows builds.');
                    }
                  }}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 cursor-pointer"
                >
                  Install &amp; Restart
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={checking}
            onClick={handleCheck}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            style={{
              background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
            }}
          >
            {checking ? 'Checking…' : 'Check for Updates'}
          </button>
          <button
            type="button"
            disabled={checking}
            onClick={() => {
              setDlError('');
              if (!isDesktopHost()) {
                notify('Desktop Feature', 'SHA-256 file verification runs inside the Windows KOMA Launcher app.', 'info');
                return;
              }
              setChecking(true);
              setTimeout(() => {
                const plan = checkDesktopDifferentialUpdates(settings.updateManifestUrl || '', true);
                setChecking(false);
                if (!plan) {
                  setDlError('Could not run file integrity check.');
                  return;
                }
                if (plan.error) {
                  setDlError(plan.error);
                } else if (plan.missingCount + plan.corruptedCount === 0) {
                  notify('Integrity Verified', `All ${plan.totalManifestFiles} tracked file(s) passed SHA-256 verification.`, 'success');
                } else {
                  notify('Repair Needed', `${plan.missingCount + plan.corruptedCount} file(s) need differential repair.`, 'warning');
                }
              }, 50);
            }}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 border border-black/10 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
          >
            Verify &amp; Repair Files
          </button>
          <a
            href="./index.html"
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 border border-black/10 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5"
          >
            Open Official Website
          </a>
        </div>
      </div>
    </div>
  );
}
