import React, { useRef } from 'react';
import { X, Upload } from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';
import { ACCENT_PRESETS, BUILTIN_BACKGROUNDS } from '../data/defaults';

export function BackgroundDrawer() {
  const { isBgDrawerOpen, setIsBgDrawerOpen, settings, updateSettings } = useLauncher();
  const fileRef = useRef<HTMLInputElement>(null);

  if (!isBgDrawerOpen) return null;

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => updateSettings({ customBackgroundUrl: String(reader.result) });
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40 backdrop-blur-[2px]" onClick={() => setIsBgDrawerOpen(false)}>
      <div
        className="w-80 h-full bg-white dark:bg-[#11111A] border-s border-black/10 dark:border-white/10 p-5 space-y-6 overflow-y-auto koma-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Appearance
          </h2>
          <button
            type="button"
            onClick={() => setIsBgDrawerOpen(false)}
            className="p-1.5 rounded-md text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Language */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Language</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => updateSettings({ language: 'en' })}
              className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                settings.language === 'en' ? 'border-purple-500 text-slate-900 dark:text-white' : 'border-black/10 dark:border-white/10 text-slate-500'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ language: 'fa' })}
              className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                settings.language === 'fa' ? 'border-purple-500 text-slate-900 dark:text-white' : 'border-black/10 dark:border-white/10 text-slate-500'
              }`}
            >
              فارسی
            </button>
          </div>
        </div>

        {/* Wallpapers */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Background</span>
            <input ref={fileRef} type="file" accept="image/*" onChange={handleUpload} className="hidden" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer hover:underline"
              style={{ color: settings.accentColor }}
            >
              <Upload className="w-3.5 h-3.5" />
              Upload
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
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

        {/* Blur */}
        <div className="space-y-2">
          <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
            <span>Background Blur</span>
            <input
              type="checkbox"
              checked={settings.backgroundBlur}
              onChange={(e) => updateSettings({ backgroundBlur: e.target.checked })}
              className="accent-purple-500"
            />
          </label>
          {settings.backgroundBlur && (
            <input
              type="range"
              min={2}
              max={20}
              value={settings.blurIntensity}
              onChange={(e) => updateSettings({ blurIntensity: Number(e.target.value) })}
              className="w-full accent-purple-500"
            />
          )}
        </div>

        {/* Accent Color */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Accent Color</div>
          <div className="grid grid-cols-3 gap-2">
            {ACCENT_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => updateSettings({ accentColor: p.accent, secondaryColor: p.secondary })}
                title={p.name}
                className={`h-9 rounded-lg border-2 cursor-pointer ${
                  settings.accentColor === p.accent ? 'border-white' : 'border-transparent'
                }`}
                style={{ background: `linear-gradient(135deg, ${p.secondary}, ${p.accent})` }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
