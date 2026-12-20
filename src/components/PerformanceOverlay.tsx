import React, { useEffect, useRef, useState } from 'react';
import { Activity } from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';
import {
  fetchDesktopSystemMetrics,
  isDesktopHost,
  type DesktopSystemMetrics,
} from '../services/desktopBridge';

interface PerfSnapshot {
  fps: number;
  droppedFrames: number;
  avgFrameMs: number;
  jsHeapMb: number | null;
  native: DesktopSystemMetrics | null;
}

export const PerformanceOverlay = React.memo(function PerformanceOverlay() {
  const { settings } = useLauncher();
  const [snap, setSnap] = useState<PerfSnapshot>({
    fps: 0,
    droppedFrames: 0,
    avgFrameMs: 0,
    jsHeapMb: null,
    native: null,
  });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!settings.developerMode) return;

    let frames = 0;
    let dropped = 0;
    let lastSample = performance.now();
    let lastFrame = lastSample;
    let totalFrameMs = 0;

    const tick = (now: number) => {
      const delta = now - lastFrame;
      lastFrame = now;
      frames++;
      totalFrameMs += delta;
      if (delta > 34) {
        dropped++;
      }

      if (now - lastSample >= 750) {
        const elapsedSec = (now - lastSample) / 1000;
        const fps = Math.round(frames / elapsedSec);
        const avgFrameMs = Math.round((totalFrameMs / Math.max(1, frames)) * 10) / 10;

        const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
        const jsHeapMb = perfMem ? Math.round((perfMem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null;
        const native = isDesktopHost() ? fetchDesktopSystemMetrics() : null;

        setSnap({
          fps,
          droppedFrames: dropped,
          avgFrameMs,
          jsHeapMb,
          native,
        });

        frames = 0;
        totalFrameMs = 0;
        lastSample = now;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [settings.developerMode]);

  if (!settings.developerMode) return null;

  const healthColor =
    snap.fps >= 50 ? 'text-emerald-400' : snap.fps >= 30 ? 'text-amber-400' : 'text-red-400';

  return (
    <div
      className="fixed top-14 end-4 z-40 rounded-xl border border-white/15 bg-[#0C0C14]/95 px-3.5 py-2.5 text-[11px] font-mono text-slate-200 shadow-lg pointer-events-none select-none w-56 space-y-1"
      aria-live="off"
    >
      <div className="flex items-center justify-between text-slate-400 pb-1 border-b border-white/[0.08]">
        <span className="inline-flex items-center gap-1.5 font-sans font-semibold text-white">
          <Activity className="w-3.5 h-3.5 text-purple-400" />
          Perf Monitor
        </span>
        <span className={healthColor}>{snap.fps >= 50 ? 'SMOOTH' : snap.fps >= 30 ? 'FAIR' : 'LOW'}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-slate-400">FPS</span>
        <span className={`tabular-nums font-semibold ${healthColor}`}>{snap.fps}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-slate-400">Frame Time</span>
        <span className="tabular-nums">{snap.avgFrameMs} ms</span>
      </div>
      <div className="flex justify-between">
        <span className="text-slate-400">Drops (&gt;34ms)</span>
        <span className="tabular-nums">{snap.droppedFrames}</span>
      </div>
      {snap.native ? (
        <>
          <div className="flex justify-between">
            <span className="text-slate-400">JVM RAM</span>
            <span className="tabular-nums">
              {snap.native.jvmHeapUsedMb} / {snap.native.jvmHeapMaxMb} MB
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">CPU (App)</span>
            <span className="tabular-nums">
              {snap.native.processCpuPct >= 0 ? `${snap.native.processCpuPct}%` : 'n/a'}
            </span>
          </div>
        </>
      ) : (
        snap.jsHeapMb !== null && (
          <div className="flex justify-between">
            <span className="text-slate-400">JS Heap</span>
            <span className="tabular-nums">{snap.jsHeapMb} MB</span>
          </div>
        )
      )}
    </div>
  );
});
