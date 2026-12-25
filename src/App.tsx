import React, { useState, useCallback, useRef } from 'react';
import { LauncherProvider, useLauncher } from './context/LauncherContext';
import { useLauncherI18n } from './i18n/useLauncherI18n';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { BackgroundDrawer } from './components/BackgroundDrawer';
import { ToastStack } from './components/ToastStack';
import { StartupBootstrapper } from './components/StartupBootstrapper';
import { PerformanceOverlay } from './components/PerformanceOverlay';
import { ChristmasThemeOverlay } from './components/ChristmasThemeOverlay';
import { HomeView } from './components/views/HomeView';
import { PlayView } from './components/views/PlayView';
import { InstallationsView } from './components/views/InstallationsView';
import { VersionsView } from './components/views/VersionsView';
import { ContentBrowserView } from './components/views/ContentBrowserView';
import { WorldsView, ServersView } from './components/views/WorldsServersSkinsView';
import { ClothesView } from './components/views/ClothesView';
import {
  AccountsView,
  JavaManagerView,
  DownloadsView,
  NewsView,
  SettingsView,
  AboutView,
} from './components/views/SystemViews';

function LauncherShell() {
  const { activeSection, resolvedBackgroundUrl, settings } = useLauncher();
  const isFa = settings.language === 'fa';
  const isChristmas = !settings.customBackgroundUrl && settings.backgroundId === 'koma-christmas';
  const shellRef = useRef<HTMLDivElement>(null);
  useLauncherI18n(isFa, shellRef);
  const [bootDone, setBootDone] = useState(false);
  const handleBootComplete = useCallback(() => setBootDone(true), []);

  const renderView = () => {
    switch (activeSection) {
      case 'home':
        return <HomeView />;
      case 'play':
        return <PlayView />;
      case 'installations':
        return <InstallationsView />;
      case 'versions':
        return <VersionsView />;
      case 'mods':
        return (
          <ContentBrowserView
            kind="mod"
            title="Mods"
            subtitle="Installed mods and live Modrinth discovery"
            acceptExt=".jar"
          />
        );
      case 'modpacks':
        return (
          <ContentBrowserView
            kind="modpack"
            title="Modpacks"
            subtitle="Browse and install .mrpack modpacks"
            acceptExt=".mrpack,.zip"
          />
        );
      case 'resource-packs':
        return (
          <ContentBrowserView
            kind="resourcepack"
            title="Resource Packs"
            subtitle="Manage textures, sounds, and resource packs"
            acceptExt=".zip"
          />
        );
      case 'shader-packs':
        return (
          <ContentBrowserView
            kind="shader"
            title="Shader Packs"
            subtitle="Iris and OptiFine compatible shaders"
            acceptExt=".zip"
          />
        );
      case 'worlds':
        return <WorldsView />;
      case 'servers':
        return <ServersView />;
      case 'clothes':
        return <ClothesView />;
      case 'accounts':
        return <AccountsView />;
      case 'java-manager':
        return <JavaManagerView />;
      case 'downloads':
        return <DownloadsView />;
      case 'news':
        return <NewsView />;
      case 'settings':
        return <SettingsView />;
      case 'about':
        return <AboutView />;
      default:
        return <HomeView />;
    }
  };

  return (
    <div
      ref={shellRef}
      className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 dark:bg-[#09090D] text-slate-900 dark:text-slate-100 relative"
    >
      {/* Lightweight GPU-friendly Ambient Background (no continuous full-screen blur filter) */}
      <img
        src={resolvedBackgroundUrl}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        decoding="async"
        className="fixed inset-0 w-full h-full object-cover pointer-events-none select-none transition-opacity duration-200"
        style={{
          opacity: isChristmas
            ? settings.theme === 'dark'
              ? 0.28
              : 0.16
            : settings.theme === 'dark'
              ? 0.08
              : 0.05,
        }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none"
        style={{
          background: isChristmas
            ? settings.theme === 'dark'
              ? 'linear-gradient(180deg, rgba(6,10,22,0.58) 0%, rgba(9,9,13,0.74) 55%, rgba(9,9,13,0.88) 100%)'
              : 'linear-gradient(180deg, rgba(241,245,249,0.78) 0%, rgba(241,245,249,0.9) 100%)'
            : settings.theme === 'dark'
              ? 'radial-gradient(ellipse 70% 45% at 20% 0%, rgba(91, 33, 182, 0.14), transparent 70%)'
              : 'none',
        }}
      />

      <div className="relative z-10 flex flex-col h-full w-full overflow-hidden">
        <TitleBar />
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <Sidebar />
          <main
            className="flex-1 min-w-0 h-full overflow-hidden"
            style={{ contain: 'layout paint' }}
          >
            {renderView()}
          </main>
        </div>
      </div>

      {isChristmas && <ChristmasThemeOverlay />}
      <BackgroundDrawer />
      <ToastStack />
      <PerformanceOverlay />
      {!bootDone && <StartupBootstrapper onComplete={handleBootComplete} />}
    </div>
  );
}

export default function App() {
  return (
    <LauncherProvider>
      <LauncherShell />
    </LauncherProvider>
  );
}
