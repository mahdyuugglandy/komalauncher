import React, { useMemo, useState } from 'react';
import { Play, Square, Copy, Trash2, Download, Terminal, Plus } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';

export function PlayView() {
  const {
    selectedInstallation,
    updateInstallation,
    javaRuntimes,
    launchState,
    launchGame,
    stopGame,
    logs,
    clearLogs,
    settings,
    setActiveSection,
    notify,
  } = useLauncher();

  const [levelFilter, setLevelFilter] = useState<'ALL' | 'INFO' | 'WARN' | 'ERROR' | 'DEBUG'>('ALL');
  const [query, setQuery] = useState('');

  const java = selectedInstallation
    ? javaRuntimes.find((j) => j.id === selectedInstallation.javaId) || javaRuntimes[0]
    : undefined;

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((l) => {
      if (levelFilter !== 'ALL' && l.level !== levelFilter) return false;
      if (q && !l.message.toLowerCase().includes(q) && !l.source.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logs, levelFilter, query]);

  const exportLogs = () => {
    const text = logs.map((l) => `[${l.time}] [${l.level}] [${l.source}] ${l.message}`).join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `koma-logs-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Logs Exported', 'Downloaded console log file.', 'success');
  };

  const copyCommand = () => {
    if (!launchState.lastCommand) {
      notify('No Command Yet', 'Press Play once to generate the launch command.', 'info');
      return;
    }
    navigator.clipboard?.writeText(launchState.lastCommand).catch(() => {});
    notify('Command Copied', 'Copied JVM launch command to clipboard.', 'success');
  };

  return (
    <div className="h-full overflow-y-auto koma-scrollbar p-6 lg:p-8 space-y-6">
      {/* Header & Launch Control */}
      {selectedInstallation ? (
        <div className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {selectedInstallation.loader} {selectedInstallation.loaderVersion} · MC{' '}
              {selectedInstallation.minecraftVersion} · {java ? java.name : 'No Java selected'}
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {selectedInstallation.name}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {selectedInstallation.description}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={copyCommand}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy CLI
            </button>

            {launchState.status === 'running' ? (
              <button
                type="button"
                onClick={stopGame}
                className="flex items-center gap-2 px-8 py-3 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-500 cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current" />
                Stop Game
              </button>
            ) : (
              <button
                type="button"
                onClick={() => launchGame()}
                disabled={launchState.status === 'preparing'}
                className="flex items-center gap-2.5 px-8 py-3 rounded-xl text-sm font-bold text-white cursor-pointer hover:brightness-110 disabled:opacity-70"
                style={{
                  background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
                }}
              >
                <Play className="w-4 h-4 fill-current" />
                {launchState.status === 'preparing' ? 'Preparing…' : 'Launch Minecraft'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              No Installation Selected
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create an installation profile first to launch Minecraft and view live JVM logs here.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('installations')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer shrink-0"
            style={{
              background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
            }}
          >
            <Plus className="w-4 h-4" />
            Create Installation
          </button>
        </div>
      )}

      {/* Launch Progress */}
      {launchState.status !== 'idle' && (
        <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-900 dark:text-white">{launchState.stage}</span>
            <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {launchState.progress}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full transition-all duration-300 rounded-full"
              style={{
                width: `${launchState.progress}%`,
                background: `linear-gradient(90deg, ${settings.secondaryColor}, ${settings.accentColor})`,
              }}
            />
          </div>
        </div>
      )}

      {/* Quick Memory Tune */}
      {selectedInstallation && (
        <div className="bg-white/85 dark:bg-[#12121B]/85 border border-black/10 dark:border-white/[0.08] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 flex-1 max-w-md">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Allocated RAM (Max)</span>
              <span className="font-mono text-slate-900 dark:text-white font-semibold">
                {selectedInstallation.maxRamMb} MB ({(selectedInstallation.maxRamMb / 1024).toFixed(1)} GB)
              </span>
            </div>
            <input
              type="range"
              min={1024}
              max={16384}
              step={512}
              value={selectedInstallation.maxRamMb}
              onChange={(e) =>
                updateInstallation(selectedInstallation.id, { maxRamMb: Number(e.target.value) })
              }
              className="w-full accent-purple-500 cursor-pointer"
            />
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            {selectedInstallation.resolutionW}×{selectedInstallation.resolutionH} · {settings.gcType}
          </div>
        </div>
      )}

      {/* Live Console */}
      <section className="bg-[#0B0B11] border border-white/10 rounded-xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#101018]">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Terminal className="w-4 h-4" style={{ color: settings.accentColor }} />
            <span>Live Game Console</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter logs…"
              className="px-2.5 py-1 text-xs rounded-md bg-black/50 border border-white/10 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
            />
            <div className="flex items-center gap-0.5 p-0.5 bg-black/40 rounded-md border border-white/10">
              {(['ALL', 'INFO', 'WARN', 'ERROR', 'DEBUG'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter(lvl)}
                  className={`px-2 py-1 text-[11px] font-mono rounded cursor-pointer ${
                    levelFilter === lvl ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={exportLogs}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              title="Export logs"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={clearLogs}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              title="Clear logs"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="h-[320px] overflow-y-auto koma-scrollbar p-4 font-mono text-xs space-y-1.5">
          {filteredLogs.length === 0 ? (
            <div className="h-full flex items-center justify-center text-slate-500">
              No console output yet. Launch Minecraft to stream live logs.
            </div>
          ) : (
            filteredLogs.map((line) => (
              <div key={line.id} className="flex items-start gap-2.5 leading-relaxed">
                <span className="text-slate-500 shrink-0">{line.time}</span>
                <span
                  className={`shrink-0 w-12 font-semibold ${
                    line.level === 'ERROR'
                      ? 'text-red-400'
                      : line.level === 'WARN'
                      ? 'text-amber-400'
                      : line.level === 'DEBUG'
                      ? 'text-purple-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {line.level}
                </span>
                <span className="text-slate-400 shrink-0">[{line.source}]</span>
                <span className="text-slate-200 break-all">{line.message}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
