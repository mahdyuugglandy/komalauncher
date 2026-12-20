import React from 'react';
import {
  Home,
  Play,
  Layers,
  GitBranch,
  Puzzle,
  Package,
  Image as ImageIcon,
  Sparkles,
  Globe,
  Server,
  Shirt,
  UserCheck,
  Cpu,
  Download,
  Newspaper,
  Settings,
  Info,
} from 'lucide-react';
import type { NavSectionId } from '../types/launcher';
import { useLauncher } from '../context/LauncherContext';

export const NAV_ITEMS: { id: NavSectionId; label: string; faLabel: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'home', label: 'Home', faLabel: 'خانه', icon: Home },
  { id: 'play', label: 'Play', faLabel: 'اجرا و کنسول', icon: Play },
  { id: 'installations', label: 'Installations', faLabel: 'پروفایل‌ها', icon: Layers },
  { id: 'versions', label: 'Versions', faLabel: 'نسخه‌ها', icon: GitBranch },
  { id: 'mods', label: 'Mods', faLabel: 'مادها', icon: Puzzle },
  { id: 'modpacks', label: 'Modpacks', faLabel: 'مادپک‌ها', icon: Package },
  { id: 'resource-packs', label: 'Resource Packs', faLabel: 'ریسورس‌پک‌ها', icon: ImageIcon },
  { id: 'shader-packs', label: 'Shader Packs', faLabel: 'شیدرها', icon: Sparkles },
  { id: 'worlds', label: 'Worlds', faLabel: 'جهان‌ها', icon: Globe },
  { id: 'servers', label: 'Servers', faLabel: 'سرورها', icon: Server },
  { id: 'clothes', label: 'Clothes', faLabel: 'لباس و اسکین', icon: Shirt },
  { id: 'accounts', label: 'Accounts', faLabel: 'حساب‌ها', icon: UserCheck },
  { id: 'java-manager', label: 'Java Manager', faLabel: 'مدیریت جاوا', icon: Cpu },
  { id: 'downloads', label: 'Downloads', faLabel: 'دانلودها', icon: Download },
  { id: 'news', label: 'News', faLabel: 'اخبار', icon: Newspaper },
  { id: 'settings', label: 'Settings', faLabel: 'تنظیمات', icon: Settings },
  { id: 'about', label: 'About KOMA', faLabel: 'درباره کما', icon: Info },
];

export const Sidebar = React.memo(function Sidebar() {
  const { activeSection, setActiveSection, settings, activeAccount, downloads } = useLauncher();
  const collapsed = settings.sidebarCollapsed;
  const activeDownloads = downloads.filter((d) => d.status === 'downloading').length;

  return (
    <aside
      className={`shrink-0 flex flex-col border-e border-black/10 dark:border-white/[0.07] bg-white dark:bg-[#0C0C13] transition-[width] duration-150 select-none ${
        collapsed ? 'w-[68px]' : 'w-[228px]'
      }`}
    >
      <nav className="flex-1 overflow-y-auto koma-scrollbar p-2.5 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const displayLabel = settings.language === 'fa' ? item.faLabel : item.label;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSection(item.id)}
              title={displayLabel}
              className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                collapsed ? 'justify-center' : ''
              } ${
                isActive
                  ? 'text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.05]'
              }`}
              style={
                isActive
                  ? {
                      background: `linear-gradient(135deg, ${settings.secondaryColor}CC, ${settings.accentColor}44)`,
                      boxShadow: `inset 0 0 0 1px ${settings.accentColor}88`,
                    }
                  : undefined
              }
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-white' : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              {!collapsed && (
                <span className="truncate flex-1 text-start">{displayLabel}</span>
              )}
              {!collapsed && item.id === 'downloads' && activeDownloads > 0 && (
                <span
                  className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-white/15 text-white tabular-nums"
                >
                  {activeDownloads}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account Footer */}
      <button
        type="button"
        onClick={() => setActiveSection('accounts')}
        className={`p-3 border-t border-black/10 dark:border-white/[0.07] flex items-center gap-2.5 hover:bg-black/5 dark:hover:bg-white/[0.04] transition-colors cursor-pointer ${
          collapsed ? 'justify-center' : ''
        }`}
        title={activeAccount ? activeAccount.username : 'Sign in'}
      >
        {activeAccount ? (
          <>
            <img
              src={activeAccount.avatarUrl}
              alt={activeAccount.username}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0"
            />
            {!collapsed && (
              <div className="min-w-0 text-start">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {activeAccount.username}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {activeAccount.type}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="w-8 h-8 rounded-lg bg-black/5 dark:bg-white/[0.08] border border-white/10 flex items-center justify-center shrink-0 text-slate-400">
              <UserCheck className="w-4 h-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0 text-start">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {settings.language === 'fa' ? 'بدون حساب' : 'No Account'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {settings.language === 'fa' ? 'ورود یا ساخت پروفایل' : 'Click to add profile'}
                </div>
              </div>
            )}
          </>
        )}
      </button>
    </aside>
  );
});
