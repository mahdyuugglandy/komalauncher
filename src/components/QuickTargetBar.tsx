import React from 'react';
import { Layers, Plus, FolderOpen } from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';
import { isDesktopHost, openDesktopFolder } from '../services/desktopBridge';

interface QuickTargetBarProps {
  /** Optional subfolder to open via desktop bridge (e.g. 'saves', 'mods', 'resourcepacks', 'shaderpacks') */
  subFolder?: string;
  /** Optional helper label shown before the selector */
  hint?: string;
}

/**
 * Shared quick-target installation/version picker bar shown identically at the top of
 * Worlds, Mods, Modpacks, Resource Packs, and Shader Packs views so users can switch
 * the active profile / Minecraft version with one click.
 */
export function QuickTargetBar({ subFolder, hint }: QuickTargetBarProps) {
  const {
    installations,
    selectedInstallationId,
    selectedInstallation,
    setSelectedInstallationId,
    setActiveSection,
    settings,
    notify,
  } = useLauncher();

  const isFa = settings.language === 'fa';

  const handleOpenFolder = () => {
    if (!selectedInstallation) return;
    if (isDesktopHost()) {
      const ok = openDesktopFolder(selectedInstallation.id, subFolder || '');
      if (!ok) {
        notify(
          isFa ? 'خطا در باز کردن پوشه' : 'Could Not Open Folder',
          isFa ? 'مسیر پروفایل روی دیسک یافت نشد.' : 'Profile folder could not be opened on disk.',
          'warning'
        );
      }
    } else {
      notify(
        isFa ? 'نیاز به نسخه دسکتاپ' : 'Desktop Client Required',
        isFa
          ? 'باز کردن مستقیم پوشه در نسخه ویندوز لانچر فعال است.'
          : 'Opening local folders is available inside the Windows desktop app.',
        'info'
      );
    }
  };

  return (
    <div
      data-no-i18n
      className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white/85 dark:bg-[#12121B]/85 backdrop-blur-md border border-black/10 dark:border-white/[0.08]"
    >
      <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={{ backgroundColor: `${settings.accentColor}22`, color: settings.accentColor }}
        >
          <Layers className="w-4 h-4" />
        </div>
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
          {hint || (isFa ? 'نسخه / پروفایل هدف:' : 'Target Profile:')}
        </span>

        {installations.length === 0 ? (
          <span className="text-xs text-amber-500 font-medium">
            {isFa ? 'هنوز هیچ پروفایلی ساخته نشده است' : 'No profile created yet'}
          </span>
        ) : (
          <select
            value={selectedInstallation?.id || selectedInstallationId}
            onChange={(e) => setSelectedInstallationId(e.target.value)}
            aria-label={isFa ? 'انتخاب نسخه هدف' : 'Select target profile'}
            className="min-w-[200px] max-w-full sm:max-w-xs px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-[#0B0B12] border border-black/10 dark:border-white/15 text-slate-900 dark:text-white cursor-pointer"
          >
            {installations.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name} — {inst.minecraftVersion} · {inst.loader}
              </option>
            ))}
          </select>
        )}

        {selectedInstallation && (
          <span
            className="hidden md:inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold shrink-0"
            style={{
              backgroundColor: `${settings.secondaryColor}22`,
              color: settings.accentColor,
            }}
          >
            MC {selectedInstallation.minecraftVersion} · {selectedInstallation.loader}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {subFolder && selectedInstallation && (
          <button
            type="button"
            onClick={handleOpenFolder}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-black/10 dark:hover:bg-white/[0.14] cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {isFa ? 'باز کردن پوشه' : 'Open Folder'}
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveSection('installations')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer hover:brightness-110"
          style={{
            background: `linear-gradient(135deg, ${settings.secondaryColor}, ${settings.accentColor})`,
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          {isFa ? 'پروفایل جدید' : 'New Profile'}
        </button>
      </div>
    </div>
  );
}
