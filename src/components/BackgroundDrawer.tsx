import React, { useRef } from 'react';
import { X, Upload, Snowflake } from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';
import { ACCENT_PRESETS, BUILTIN_BACKGROUNDS } from '../data/defaults';

export function BackgroundDrawer() {
  const { isBgDrawerOpen, setIsBgDrawerOpen, settings, updateSettings } = useLauncher();
  const fileRef = useRef<HTMLInputElement>(null);

  if (!isBgDrawerOpen) return null;

  const isFa = settings.language === 'fa';
  const isChristmas = !settings.customBackgroundUrl && settings.backgroundId === 'koma-christmas';

  const toggleChristmasTheme = () => {
    if (isChristmas) {
      updateSettings({
        backgroundId: 'amethyst-valley',
        customBackgroundUrl: '',
        accentColor: '#A855F7',
        secondaryColor: '#5B21B6',
      });
    } else {
      updateSettings({
        backgroundId: 'koma-christmas',
        customBackgroundUrl: '',
        accentColor: '#EF4444',
        secondaryColor: '#15803D',
      });
    }
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => updateSettings({ customBackgroundUrl: String(reader.result) });
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/55" onClick={() => setIsBgDrawerOpen(false)}>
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

        {/* One-Click Christmas Theme Toggle */}
        <button
          type="button"
          onClick={toggleChristmasTheme}
          className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
            isChristmas
              ? 'bg-gradient-to-r from-red-600/20 via-amber-500/15 to-emerald-600/20 border-amber-300/40 text-amber-100'
              : 'bg-black/5 dark:bg-white/[0.04] border-black/10 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-red-400/50'
          }`}
        >
          <span className="flex items-center gap-2 text-xs font-semibold">
            <Snowflake className={`w-4 h-4 ${isChristmas ? 'text-amber-300' : 'text-sky-400'}`} />
            {isFa ? 'تم ویژه کریسمس' : 'Christmas Theme'}
          </span>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              isChristmas ? 'bg-red-600 text-white' : 'bg-slate-600/40 text-slate-300'
            }`}
          >
            {isChristmas ? (isFa ? 'فعال' : 'ON') : (isFa ? 'خاموش' : 'OFF')}
          </span>
        </button>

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
                className={`relative rounded-lg overflow-hidden border-2 cursor-pointer text-start ${
                  !settings.customBackgroundUrl && settings.backgroundId === bg.id
                    ? bg.id === 'koma-christmas'
                      ? 'border-amber-300'
                      : 'border-purple-500'
                    : 'border-transparent'
                }`}
              >
                <img src={bg.url} alt={bg.name} referrerPolicy="no-referrer" className="w-full h-16 object-cover" />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-1.5 py-1">
                  <span className="block truncate text-[10px] font-semibold text-white">
                    {bg.name}
                  </span>
                </div>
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
