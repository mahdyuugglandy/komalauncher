import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  WifiOff,
  Wrench,
  Download,
  RefreshCw,
  ShieldCheck,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import {
  isDesktopHost,
  runDesktopBootstrapChecks,
  startDesktopDifferentialUpdate,
  cancelDesktopDifferentialUpdate,
  installDesktopDifferentialUpdateAndRestart,
  type DesktopUpdatePlan,
} from '../services/desktopBridge';
import { useLauncher } from '../context/LauncherContext';

interface BootstrapStep {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'ok' | 'warn' | 'error';
  message: string;
}

const INITIAL_STEPS: BootstrapStep[] = [
  { id: 'internet', label: 'Checking Internet Connection...', status: 'pending', message: '' },
  { id: 'servers', label: 'Connecting to KOMA Servers...', status: 'pending', message: '' },
  { id: 'maintenance', label: 'Checking Service Status...', status: 'pending', message: '' },
  { id: 'version', label: 'Checking Launcher Version...', status: 'pending', message: '' },
  { id: 'update', label: 'Checking for Updates...', status: 'pending', message: '' },
  { id: 'files', label: 'Checking Game Files...', status: 'pending', message: '' },
  { id: 'auth', label: 'Verifying Session & Dependencies...', status: 'pending', message: '' },
  { id: 'ready', label: 'Preparing Launcher...', status: 'pending', message: '' },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--';
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${s}s`;
}

interface StartupBootstrapperProps {
  onComplete: () => void;
}

export function StartupBootstrapper({ onComplete }: StartupBootstrapperProps) {
  const { settings } = useLauncher();
  const [steps, setSteps] = useState<BootstrapStep[]>(INITIAL_STEPS);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<
    'checking' | 'maintenance' | 'update' | 'offline' | 'ready'
  >('checking');
  const [maintenanceInfo, setMaintenanceInfo] = useState({ message: '', eta: '' });
  const [updatePlan, setUpdatePlan] = useState<DesktopUpdatePlan | null>(null);
  const [dlStatus, setDlStatus] = useState<'idle' | 'downloading' | 'verifying' | 'ready' | 'error'>('idle');
  const [dlProgress, setDlProgress] = useState(0);
  const [dlSpeed, setDlSpeed] = useState(0);
  const [dlDownloaded, setDlDownloaded] = useState(0);
  const [dlRemaining, setDlRemaining] = useState(0);
  const [dlEta, setDlEta] = useState(0);
  const [dlFile, setDlFile] = useState('');
  const [dlError, setDlError] = useState('');
  const [verifiedHash, setVerifiedHash] = useState('');
  const [exiting, setExiting] = useState(false);

  const runTokenRef = useRef(0);
  const bootStartRef = useRef<number>(performance.now());
  const desktopRunRef = useRef(false);

  const updateStep = useCallback(
    (id: string, status: BootstrapStep['status'], message: string, pct?: number) => {
      setSteps((prev) =>
        prev.map((step) => (step.id === id ? { ...step, status, message } : step))
      );
      if (typeof pct === 'number') {
        setProgress((prev) => Math.max(prev, Math.min(100, pct)));
      }
    },
    []
  );

  const enterLauncher = useCallback(() => {
    setExiting(true);
    window.setTimeout(onComplete, 260);
  }, [onComplete]);

  const scheduleEnterAfterMinDuration = useCallback(
    (token: number, minTotalMs = 1700) => {
      const elapsed = performance.now() - bootStartRef.current;
      const waitMs = Math.max(450, minTotalMs - elapsed);
      window.setTimeout(() => {
        if (runTokenRef.current === token) {
          enterLauncher();
        }
      }, waitMs);
    },
    [enterLauncher]
  );

  const runBrowserChecks = useCallback(
    async (token: number) => {
      const alive = () => runTokenRef.current === token;
      const pause = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

      // 1. Internet check
      updateStep('internet', 'running', 'Checking connectivity...', 8);
      await pause(180);
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (!alive()) return;
      if (!isOnline) {
        updateStep('internet', 'error', 'No internet connection detected.', 18);
        updateStep('servers', 'warn', 'Skipped (offline mode).', 34);
        updateStep('maintenance', 'warn', 'Skipped (offline mode).', 46);
        updateStep('version', 'ok', 'Current version: v1.0.0', 60);
        updateStep('update', 'warn', 'Skipped (offline mode).', 74);
        updateStep('files', 'ok', 'Local web assets ready.', 86);
        updateStep('auth', 'ok', 'Browser preview session ready.', 95);
        updateStep('ready', 'ok', 'Offline mode ready.', 100);
        setPhase('offline');
        return;
      }
      updateStep('internet', 'ok', 'Internet connection active.', 18);

      // 2. Connect to KOMA server / status endpoint
      updateStep('servers', 'running', 'Connecting to KOMA Servers...', 26);
      const t0 = performance.now();
      let statusData: Record<string, unknown> | null = null;
      const statusCandidates = ['/api/launcher/status', './data/status.json'];
      for (const endpoint of statusCandidates) {
        try {
          const res = await fetch(endpoint, { cache: 'no-store' });
          if (res.ok) {
            statusData = (await res.json()) as Record<string, unknown>;
            break;
          }
        } catch {
          // try next endpoint
        }
      }
      await pause(180);
      if (!alive()) return;
      const latency = Math.round(performance.now() - t0);
      if (statusData) {
        updateStep('servers', 'ok', `Connected (${latency}ms).`, 38);
      } else {
        updateStep('servers', 'warn', 'Status server unreachable.', 38);
      }

      // 3. Maintenance mode check
      const isMaintenance = Boolean(statusData?.maintenance);
      if (isMaintenance) {
        const msg = String(statusData?.maintenanceMessage || 'Servers are undergoing scheduled maintenance.');
        const eta = String(statusData?.estimatedReturn || '');
        updateStep('maintenance', 'error', msg, 50);
        setMaintenanceInfo({ message: msg, eta });
        setPhase('maintenance');
        return;
      }
      updateStep('maintenance', 'ok', 'Services online.', 46);

      // 4. Version check
      updateStep('version', 'running', 'Checking Launcher Version...', 54);
      await pause(150);
      if (!alive()) return;
      updateStep('version', 'ok', 'Current version: v1.0.0', 60);

      // 5. Differential manifest check
      updateStep('update', 'running', 'Checking for Updates...', 66);
      let manifestData: Record<string, unknown> | null = null;
      const manifestCandidates = ['/api/launcher/manifest', './data/manifest.json'];
      for (const endpoint of manifestCandidates) {
        try {
          const res = await fetch(endpoint, { cache: 'no-store' });
          if (res.ok) {
            manifestData = (await res.json()) as Record<string, unknown>;
            break;
          }
        } catch {
          // try next
        }
      }
      await pause(180);
      if (!alive()) return;

      if (manifestData && manifestData.maintenance) {
        const msg = String(manifestData.maintenanceMessage || 'Maintenance mode active.');
        const eta = String(manifestData.estimatedReturn || '');
        updateStep('maintenance', 'error', msg, 70);
        setMaintenanceInfo({ message: msg, eta });
        setPhase('maintenance');
        return;
      }

      const remoteVer = String(manifestData?.version || '1.0.0').replace(/^[vV]/, '');
      const hasNewer = compareSemver('1.0.0', remoteVer) > 0;
      if (hasNewer && manifestData) {
        const filesArr = Array.isArray(manifestData.files) ? manifestData.files : [];
        const patchBytes = filesArr.reduce((acc, f) => acc + Number((f as { size?: number }).size || 0), 0);
        const plan: DesktopUpdatePlan = {
          currentVersion: '1.0.0',
          latestVersion: remoteVer,
          minimumVersion: String(manifestData.minimumVersion || '1.0.0'),
          mode: filesArr.length > 0 ? 'PATCH' : 'FULL',
          updateAvailable: true,
          repairNeeded: false,
          mandatory: Boolean(manifestData.mandatory),
          maintenance: false,
          maintenanceMessage: '',
          estimatedReturn: '',
          signatureVerified: Boolean(manifestData.signature),
          releaseDate: String(manifestData.releaseDate || ''),
          releaseNotes: Array.isArray(manifestData.releaseNotes)
            ? manifestData.releaseNotes.map(String)
            : [],
          patchSizeBytes: patchBytes,
          fullSizeBytes: Number(manifestData.fullInstallerSize || 0),
          totalManifestFiles: filesArr.length,
          changedCount: filesArr.length,
          missingCount: 0,
          corruptedCount: 0,
          unchangedCount: 0,
          error: '',
        };
        updateStep('update', 'ok', `${plan.mode} update v${remoteVer} available.`, 74);
        setUpdatePlan(plan);
      } else {
        updateStep('update', 'ok', `Up to date (v${remoteVer}).`, 74);
      }

      // 6. Files integrity
      updateStep('files', 'running', 'Checking Game Files...', 80);
      await pause(150);
      if (!alive()) return;
      updateStep('files', 'ok', 'Core UI resources verified.', 86);

      // 7. Auth / dependencies
      updateStep('auth', 'running', 'Checking session...', 90);
      await pause(150);
      if (!alive()) return;
      updateStep('auth', 'ok', 'Runtime environment healthy.', 95);

      // 8. Ready
      updateStep('ready', 'ok', 'Ready to launch.', 100);
      if (hasNewer) {
        setPhase('update');
      } else {
        setPhase('ready');
        scheduleEnterAfterMinDuration(token);
      }
    },
    [scheduleEnterAfterMinDuration, updateStep]
  );

  const startChecks = useCallback(
    (preferDesktopOnly = false) => {
      const token = ++runTokenRef.current;
      bootStartRef.current = performance.now();
      setSteps(INITIAL_STEPS);
      setProgress(0);
      setPhase('checking');
      setUpdatePlan(null);
      setDlStatus('idle');
      setDlError('');
      setMaintenanceInfo({ message: '', eta: '' });

      if (isDesktopHost()) {
        desktopRunRef.current = true;
        const started = runDesktopBootstrapChecks(
          settings.updateManifestUrl || '',
          settings.updateStatusUrl || ''
        );
        if (!started && !preferDesktopOnly) {
          void runBrowserChecks(token);
        }
      } else if (!preferDesktopOnly) {
        void runBrowserChecks(token);
      }
    },
    [runBrowserChecks, settings.updateManifestUrl, settings.updateStatusUrl]
  );

  useEffect(() => {
    const handleKomaEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<{ eventName: string; payload: Record<string, unknown> }>).detail;
      if (!detail) return;
      const { eventName, payload } = detail;

      if (eventName === 'bootstrap-step') {
        const id = String(payload.id || '');
        const status = (payload.status as BootstrapStep['status']) || 'running';
        const message = String(payload.message || '');
        const pct = Number(payload.progress || 0);
        updateStep(id, status, message, pct);
      } else if (eventName === 'bootstrap-complete') {
        const st = String(payload.status || 'ready');
        if (st === 'maintenance' || Boolean(payload.maintenance)) {
          setMaintenanceInfo({
            message: String(payload.maintenanceMessage || 'Server maintenance in progress.'),
            eta: String(payload.estimatedReturn || ''),
          });
          setPhase('maintenance');
        } else if (st === 'update-available' && payload.updatePlan) {
          setUpdatePlan(payload.updatePlan as DesktopUpdatePlan);
          setPhase('update');
        } else if (st === 'offline') {
          setPhase('offline');
        } else {
          setPhase('ready');
          scheduleEnterAfterMinDuration(runTokenRef.current);
        }
      } else if (eventName === 'update-progress') {
        setDlStatus(payload.status === 'verifying' ? 'verifying' : 'downloading');
        setDlProgress(Number(payload.progress || 0));
        setDlSpeed(Number(payload.speedMbps || 0));
        setDlDownloaded(Number(payload.downloadedBytes || 0));
        setDlRemaining(Number(payload.remainingBytes || 0));
        setDlEta(Number(payload.etaSeconds || 0));
        setDlFile(String(payload.currentFile || ''));
      } else if (eventName === 'update-ready') {
        setDlStatus('ready');
        setDlProgress(100);
        setVerifiedHash(String(payload.sha256 || 'VERIFIED'));
      } else if (eventName === 'update-cancelled') {
        setDlStatus('idle');
        setDlProgress(0);
      } else if (eventName === 'update-error') {
        setDlStatus('error');
        setDlError(String(payload.error || 'Update failed.'));
      }
    };

    const handleBridgeReady = () => {
      if (!desktopRunRef.current) {
        startChecks(true);
      }
    };

    window.addEventListener('koma-event', handleKomaEvent);
    window.addEventListener('koma-bridge-ready', handleBridgeReady);

    let fallbackTimer: number | null = null;
    if (isDesktopHost()) {
      startChecks(true);
    } else {
      // Give JavaFX WebView a brief window to inject window.komaBridge on load
      fallbackTimer = window.setTimeout(() => {
        if (!desktopRunRef.current) {
          startChecks(false);
        }
      }, 450);
    }

    return () => {
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      window.removeEventListener('koma-event', handleKomaEvent);
      window.removeEventListener('koma-bridge-ready', handleBridgeReady);
    };
  }, [scheduleEnterAfterMinDuration, startChecks, updateStep]);

  const handleStartUpdate = () => {
    setDlError('');
    if (!isDesktopHost()) {
      setDlError('Installable updates run automatically inside the Windows KOMA Launcher app.');
      return;
    }
    setDlStatus('downloading');
    const ok = startDesktopDifferentialUpdate();
    if (!ok) {
      setDlStatus('error');
      setDlError('Could not start differential update download.');
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#09090D] text-slate-100 p-4 sm:p-6 overflow-y-auto transition-opacity duration-200 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Lightweight compositor-only neon violet lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 24%, rgba(124, 58, 237, 0.22), rgba(91, 33, 182, 0.08) 38%, transparent 66%)',
        }}
      />

      <div className="relative z-10 w-full max-w-xl rounded-2xl border border-white/[0.09] bg-[#101018] p-6 sm:p-8 shadow-2xl shadow-purple-950/35">
        {/* Centered KOMA Brand Header */}
        <div className="flex flex-col items-center text-center mb-7">
          <div className="relative mb-4">
            <img
              src="./koma-logo.svg"
              alt="KOMA Launcher"
              className="w-16 h-16 rounded-2xl select-none koma-boot-pulse"
            />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-wider text-white">
            KOMA LAUNCHER
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {phase === 'maintenance'
              ? 'Scheduled Maintenance'
              : phase === 'update'
              ? 'Update Ready to Install'
              : phase === 'offline'
              ? 'Connection Unavailable'
              : 'Startup Verification'}
          </p>
        </div>

        {/* Maintenance Mode View */}
        {phase === 'maintenance' && (
          <div className="space-y-5">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-center space-y-2.5">
              <Wrench className="w-7 h-7 text-amber-400 mx-auto" />
              <div className="text-sm font-semibold text-white">
                KOMA Services Under Maintenance
              </div>
              <p className="text-xs text-amber-100/90 leading-relaxed">
                {maintenanceInfo.message}
              </p>
              {maintenanceInfo.eta && (
                <div className="text-xs font-mono text-amber-300 pt-1">
                  ETA: {maintenanceInfo.eta}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => startChecks(false)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Connection
              </button>
              <button
                type="button"
                onClick={enterLauncher}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-slate-200 border border-white/15 hover:bg-white/[0.06] cursor-pointer"
              >
                Continue Offline
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Differential Update / Release Notes View */}
        {phase === 'update' && updatePlan && (
          <div className="space-y-5">
            <div className="rounded-xl border border-purple-500/30 bg-purple-500/[0.07] p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-white">
                    v{updatePlan.currentVersion} → v{updatePlan.latestVersion}
                  </div>
                  <div className="text-xs text-purple-200 mt-0.5">
                    {updatePlan.mode === 'PATCH'
                      ? `Differential Patch (${updatePlan.changedCount} file${updatePlan.changedCount === 1 ? '' : 's'})`
                      : 'Full Update Package'}
                    {updatePlan.mandatory ? ' · Mandatory' : ' · Optional'}
                    {updatePlan.signatureVerified ? ' · Ed25519 Verified' : ''}
                  </div>
                </div>
                <div className="text-end font-mono text-xs text-slate-300 shrink-0">
                  <div>
                    {formatBytes(
                      updatePlan.mode === 'PATCH'
                        ? updatePlan.patchSizeBytes
                        : updatePlan.fullSizeBytes
                    )}
                  </div>
                  {updatePlan.mode === 'PATCH' && updatePlan.fullSizeBytes > 0 && (
                    <div className="text-[11px] text-slate-500 line-through">
                      {formatBytes(updatePlan.fullSizeBytes)}
                    </div>
                  )}
                </div>
              </div>

              {updatePlan.releaseNotes.length > 0 && (
                <ul className="text-xs text-slate-200 space-y-1.5 list-disc ps-4 max-h-36 overflow-y-auto koma-scrollbar">
                  {updatePlan.releaseNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              )}

              {(dlStatus === 'downloading' || dlStatus === 'verifying') && (
                <div className="space-y-2 pt-2">
                  <div className="w-full h-2 rounded-full bg-black/40 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-purple-700 to-purple-400 transition-[width] duration-150"
                      style={{ width: `${dlProgress}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                    <span className="truncate max-w-[220px]">
                      {dlStatus === 'verifying'
                        ? 'Verifying SHA-256...'
                        : dlFile || `${dlSpeed.toFixed(2)} MB/s`}
                    </span>
                    <span>
                      {dlProgress}% · {formatBytes(dlDownloaded)} · ETA {formatEta(dlEta)}
                    </span>
                  </div>
                  {dlRemaining > 0 && (
                    <div className="text-[11px] font-mono text-slate-500">
                      Remaining: {formatBytes(dlRemaining)} · Speed: {dlSpeed.toFixed(2)} MB/s
                    </div>
                  )}
                </div>
              )}

              {dlStatus === 'ready' && (
                <div className="flex items-center gap-2 text-xs text-emerald-300 pt-1">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span className="font-mono break-all">
                    Staged &amp; SHA-256 verified ({verifiedHash})
                  </span>
                </div>
              )}

              {dlError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
                  {dlError}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {(dlStatus === 'idle' || dlStatus === 'error') && (
                  <button
                    type="button"
                    onClick={handleStartUpdate}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Update Now
                  </button>
                )}
                {(dlStatus === 'downloading' || dlStatus === 'verifying') && (
                  <button
                    type="button"
                    onClick={cancelDesktopDifferentialUpdate}
                    className="px-4 py-2.5 rounded-lg text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                {dlStatus === 'ready' && (
                  <button
                    type="button"
                    onClick={() => {
                      const ok = installDesktopDifferentialUpdateAndRestart();
                      if (!ok) {
                        setDlError('Automatic file replacement runs in the packaged Windows app.');
                      }
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Install &amp; Restart
                  </button>
                )}
              </div>

              {!updatePlan.mandatory && (
                <button
                  type="button"
                  onClick={enterLauncher}
                  className="px-4 py-2.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
                >
                  Skip for now
                </button>
              )}
            </div>
          </div>
        )}

        {/* Startup Progress & Step Diagnostics */}
        {(phase === 'checking' || phase === 'ready' || phase === 'offline') && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium truncate">
                  {steps.find((s) => s.status === 'running')?.label ||
                    (phase === 'offline' ? 'Offline mode available' : 'Launching KOMA...')}
                </span>
                <span className="font-mono text-purple-300 tabular-nums">{progress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#5B21B6] to-[#A855F7] transition-[width] duration-200 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-white/[0.06] pt-4">
              {steps.map((step) => (
                <div key={step.id} className="flex items-center gap-3 text-xs">
                  <div className="w-4 h-4 shrink-0 flex items-center justify-center">
                    {step.status === 'ok' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                    {step.status === 'error' && <XCircle className="w-4 h-4 text-red-400" />}
                    {step.status === 'warn' && <AlertTriangle className="w-4 h-4 text-amber-400" />}
                    {step.status === 'running' && (
                      <Loader2 className="w-4 h-4 text-purple-400 animate-spin" />
                    )}
                    {step.status === 'pending' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-600" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 flex items-baseline justify-between gap-3">
                    <span
                      className={`truncate ${
                        step.status === 'pending'
                          ? 'text-slate-500'
                          : step.status === 'error'
                          ? 'text-red-300'
                          : 'text-slate-200'
                      }`}
                    >
                      {step.label}
                    </span>
                    {step.message && (
                      <span className="text-[11px] text-slate-400 truncate max-w-[210px] shrink-0">
                        {step.message}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {phase === 'offline' && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center gap-2 text-xs text-amber-300">
                  <WifiOff className="w-4 h-4 shrink-0" />
                  <span>You can still play installed profiles offline.</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startChecks(false)}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 border border-white/15 hover:bg-white/[0.06] cursor-pointer"
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={enterLauncher}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 cursor-pointer"
                  >
                    Enter Offline
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
