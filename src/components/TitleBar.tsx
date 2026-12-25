import React from 'react';
import {
  PanelLeftClose,
  PanelLeftOpen,
  Minus,
  Maximize2,
  X,
  Download,
  Palette,
  Coins,
} from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';
import { NAV_ITEMS } from './Sidebar';
import { isDesktopHost } from '../services/desktopBridge';
import { isAppwriteConfigured } from '../website/appwrite';
import { getCurrentAppwriteUser } from '../website/appwriteService';
import { economyApi, formatCoins } from '../website/economyApi';

export const TitleBar = React.memo(function TitleBar() {
  const {
    activeSection,
    setActiveSection,
    settings,
    updateSettings,
    downloads,
    isBgDrawerOpen,
    setIsBgDrawerOpen,
    notify,
  } = useLauncher();

  const [desktopHost, setDesktopHost] = React.useState(isDesktopHost);
  const [coinBalance, setCoinBalance] = React.useState<number | null>(null);

  React.useEffect(() => {
    const sync = () => setDesktopHost(isDesktopHost());
    window.addEventListener('koma-bridge-ready', sync);
    sync();
    return () => window.removeEventListener('koma-bridge-ready', sync);
  }, []);

  React.useEffect(() => {
    if (!isAppwriteConfigured()) return;
    let cancelled = false;
    const loadCoins = async () => {
      try {
        const awUser = await getCurrentAppwriteUser();
        if (!awUser || cancelled) return;
        const res = await economyApi.getMe(awUser, null);
        if (!cancelled && res.ok && res.data?.wallet) {
          setCoinBalance(res.data.wallet.balance);
        }
      } catch {
        // fail silently when offline or backend unavailable (never show mock balance)
      }
    };
    void loadCoins();
    const onEconUpdate = () => void loadCoins();
    window.addEventListener('koma-economy-updated', onEconUpdate);
    window.addEventListener('focus', onEconUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener('koma-economy-updated', onEconUpdate);
      window.removeEventListener('focus', onEconUpdate);
    };
  }, []);

  const currentItem = NAV_ITEMS.find((i) => i.id === activeSection);
  const currentTitle = currentItem
    ? settings.language === 'fa'
      ? currentItem.faLabel
      : currentItem.label
    : 'Home';
  const activeDl = downloads.filter((d) => d.status === 'downloading').length;

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <header className="h-12 shrink-0 flex items-center justify-between gap-4 px-3.5 border-b border-black/10 dark:border-white/[0.07] bg-white dark:bg-[#0A0A10] select-none z-30">
      {/* Left: Brand & Section */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.06] cursor-pointer"
          title="Toggle Sidebar"
        >
          {settings.sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>

        <div className="flex items-center gap-2.5 shrink-0">
          <svg viewBox="0 0 32 32" className="w-6 h-6 shrink-0" aria-hidden="true">
            <defs>
              <linearGradient id="komaMarkGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={settings.secondaryColor} />
                <stop offset="100%" stopColor={settings.accentColor} />
              </linearGradient>
            </defs>
            <rect x="1" y="1" width="30" height="30" rx="7" fill="url(#komaMarkGrad)" />
            <path d="M9 7 H13 V14.5 L20 7 H24.5 L16.8 15.6 L24.8 25 H20 L13 17 V25 H9 Z" fill="#FFFFFF" />
          </svg>
          <span className="font-display text-[13px] font-bold tracking-wider text-slate-900 dark:text-white whitespace-nowrap">
            KOMA
          </span>
        </div>

        <span className="text-slate-400 dark:text-slate-600 text-xs">/</span>
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
          {currentTitle}
        </span>
      </div>

      {/* Right: Quick Tools & Window Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        {typeof coinBalance === 'number' && (
          <button
            type="button"
            onClick={() => setActiveSection('accounts')}
            title="KOMA Coin Balance"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold font-mono tabular-nums text-amber-300 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 cursor-pointer whitespace-nowrap"
            dir="ltr"
          >
            <Coins className="w-3.5 h-3.5 shrink-0" />
            <span>{formatCoins(coinBalance)}</span>
          </button>
        )}

        {activeDl > 0 && (
          <button
            type="button"
            onClick={() => setActiveSection('downloads')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-white bg-white/10 hover:bg-white/15 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" style={{ color: settings.accentColor }} />
            <span className="font-mono tabular-nums">{activeDl}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setIsBgDrawerOpen(!isBgDrawerOpen)}
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.06] cursor-pointer"
          title="Customize Appearance & Background"
        >
          <Palette className="w-4 h-4" />
        </button>

        {!desktopHost && (
          <>
            <div className="w-px h-4 bg-black/10 dark:bg-white/10 mx-1" />

            <button
              type="button"
              onClick={() => notify('Window Minimized', 'Desktop minimize is simulated in browser preview.', 'info')}
              className="w-8 h-7 flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/[0.08] cursor-pointer"
              title="Minimize"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="w-8 h-7 flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/[0.08] cursor-pointer"
              title="Toggle Fullscreen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => notify('KOMA Launcher', 'Desktop close button simulated in browser preview.', 'info')}
              className="w-8 h-7 flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-red-600 hover:text-white cursor-pointer transition-colors"
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
    </header>
  );
});
