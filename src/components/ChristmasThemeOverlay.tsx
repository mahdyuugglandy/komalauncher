import React, { useMemo, useState } from 'react';
import { CHRISTMAS_SNOWMAN_IMG } from '../data/defaults';
import { useLauncher } from '../context/LauncherContext';

interface Flake {
  id: number;
  left: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
  drift: string;
}

const LIGHT_COLORS = ['#EF4444', '#FBBF24', '#10B981', '#38BDF8', '#F43F5E', '#FDE68A'];

/**
 * Festive GPU-friendly Christmas overlay:
 * - Soft falling snowflakes (compositor transform-only)
 * - Twinkling fairy lights garland beneath the titlebar
 * - Santa Claus & reindeer sleigh gliding softly across the sky
 * - Cozy blocky Minecraft snowman corner badge with Merry Christmas greeting
 */
export function ChristmasThemeOverlay() {
  const { settings, setIsBgDrawerOpen } = useLauncher();
  const [snowmanHidden, setSnowmanHidden] = useState(false);
  const isFa = settings.language === 'fa';

  const flakes = useMemo<Flake[]>(() => {
    const out: Flake[] = [];
    for (let i = 0; i < 28; i++) {
      const seed = (i * 73 + 17) % 100;
      const size = 2.5 + ((i * 19) % 5);
      out.push({
        id: i,
        left: `${(i * 3.7 + (seed % 5)) % 98}%`,
        size,
        duration: `${9 + (i % 9) * 1.4}s`,
        delay: `${-((i * 1.3) % 12)}s`,
        opacity: 0.28 + ((i * 7) % 5) * 0.11,
        drift: `${((i % 2 === 0 ? 1 : -1) * (18 + (i % 4) * 10))}px`,
      });
    }
    return out;
  }, []);

  const bulbs = useMemo(() => Array.from({ length: 22 }, (_, i) => i), []);

  return (
    <>
      <div className="fixed inset-0 pointer-events-none select-none z-[25] overflow-hidden" aria-hidden="true">
        {/* Top Twinkling Fairy Lights Garland beneath 48px TitleBar */}
        <div className="absolute top-[46px] inset-x-0 h-7 flex items-start justify-between px-4 opacity-95">
          <svg className="absolute inset-x-0 top-0 w-full h-6" preserveAspectRatio="none" viewBox="0 0 1200 28">
            <path
              d="M0,4 Q75,20 150,4 T300,4 T450,4 T600,4 T750,4 T900,4 T1050,4 T1200,4"
              fill="none"
              stroke="rgba(226,232,240,0.42)"
              strokeWidth="1.5"
            />
          </svg>
          {bulbs.map((idx) => {
            const color = LIGHT_COLORS[idx % LIGHT_COLORS.length];
            const drop = idx % 2 === 0 ? 6 : 11;
            return (
              <span
                key={idx}
                className="relative rounded-full koma-bulb-twinkle"
                style={{
                  width: 7,
                  height: 10,
                  marginTop: drop,
                  backgroundColor: color,
                  boxShadow: `0 0 8px 2px ${color}AA, 0 0 16px 3px ${color}44`,
                  animationDelay: `${(idx * 0.27) % 2.4}s`,
                }}
              />
            );
          })}
        </div>

        {/* Santa & Reindeer Sleigh gliding across the winter night sky */}
        <div className="koma-santa-fly absolute top-[68px] left-0 flex items-center gap-1 opacity-80">
          <div
            className="h-[2px] w-24 rounded-full"
            style={{
              background: 'linear-gradient(90deg, transparent, rgba(251,191,36,0.55), rgba(253,230,138,0.9))',
            }}
          />
          <svg width="150" height="44" viewBox="0 0 150 44" fill="none">
            {/* Sleigh */}
            <path d="M12 28 C12 34, 42 34, 46 28 L42 18 L18 18 Z" fill="#B91C1C" stroke="#FBBF24" strokeWidth="1.5" />
            <path d="M8 36 C16 39, 44 39, 50 32" stroke="#FBBF24" strokeWidth="2.2" strokeLinecap="round" />
            {/* Gift sack */}
            <rect x="16" y="12" width="9" height="8" rx="2" fill="#15803D" />
            <rect x="24" y="10" width="8" height="10" rx="2" fill="#F59E0B" />
            {/* Santa */}
            <circle cx="34" cy="14" r="4" fill="#FEE2E2" />
            <path d="M30 12 L34 6 L39 12 Z" fill="#DC2626" />
            <circle cx="39" cy="7" r="1.4" fill="#FFFFFF" />
            <path d="M31 16 C32 20, 36 20, 37 16 Z" fill="#FFFFFF" />
            {/* Reins */}
            <path d="M40 20 Q60 25, 76 22 Q98 20, 128 21" stroke="#FDE68A" strokeWidth="1" strokeDasharray="3 2" opacity="0.8" />
            {/* Reindeer 1 */}
            <g transform="translate(74, 15)">
              <rect x="2" y="7" width="16" height="7" rx="3" fill="#92400E" />
              <rect x="15" y="2" width="5" height="6" rx="2" fill="#92400E" />
              <circle cx="22" cy="4" r="1.5" fill="#78350F" />
              <path d="M16 2 L14 -3 M17 2 L19 -3" stroke="#D97706" strokeWidth="1.2" strokeLinecap="round" />
              <path d="M4 14 L2 20 M16 14 L18 20" stroke="#78350F" strokeWidth="1.8" strokeLinecap="round" />
            </g>
            {/* Reindeer 2 (Rudolph) */}
            <g transform="translate(108, 12)">
              <rect x="2" y="7" width="16" height="7" rx="3" fill="#A16207" />
              <rect x="15" y="2" width="5" height="6" rx="2" fill="#A16207" />
              <circle cx="22.5" cy="4.2" r="2" fill="#EF4444" />
              <path d="M16 2 L14 -3 M17 2 L19 -3" stroke="#F59E0B" strokeWidth="1.2" strokeLinecap="round" />
              <path d="M4 14 L2 20 M16 14 L18 20" stroke="#78350F" strokeWidth="1.8" strokeLinecap="round" />
            </g>
          </svg>
        </div>

        {/* Gentle Falling Snowflakes */}
        {flakes.map((f) => (
          <span
            key={f.id}
            className="koma-snowflake rounded-full bg-white"
            style={{
              left: f.left,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              animationDuration: f.duration,
              animationDelay: f.delay,
              ['--snow-drift' as string]: f.drift,
              boxShadow: f.size > 5 ? '0 0 6px rgba(255,255,255,0.65)' : undefined,
            }}
          />
        ))}
      </div>

      {/* Cozy Minecraft Snowman Corner Companion (clickable, dismissible) */}
      {!snowmanHidden && (
        <div className="pointer-events-auto fixed bottom-3 end-3 z-[35] flex items-end gap-2 group">
          <div className="hidden sm:flex flex-col items-end bg-[#0F172A]/90 border border-amber-300/25 rounded-xl px-3 py-1.5 shadow-lg backdrop-blur-sm">
            <span className="text-[11px] font-bold text-amber-200 whitespace-nowrap">
              {isFa ? 'کریسمس مبارک!' : 'Merry Christmas!'}
            </span>
            <button
              type="button"
              onClick={() => setIsBgDrawerOpen(true)}
              className="text-[10px] text-slate-300 hover:text-white underline-offset-2 hover:underline cursor-pointer whitespace-nowrap"
            >
              {isFa ? 'تغییر تم' : 'Change theme'}
            </button>
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setSnowmanHidden(true)}
              title={isFa ? 'مخفی کردن آدم‌برفی' : 'Hide snowman'}
              className="absolute -top-1.5 -end-1.5 w-4 h-4 rounded-full bg-slate-900/95 border border-white/25 text-[9px] text-slate-200 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer"
            >
              ×
            </button>
            <button
              type="button"
              onClick={() => setIsBgDrawerOpen(true)}
              title={isFa ? 'کریسمس مبارک! کلیک برای تنظیمات تم' : 'Merry Christmas! Click for theme settings'}
              className="block w-14 h-14 rounded-2xl overflow-hidden border-2 border-amber-300/70 shadow-xl hover:scale-105 transition-transform cursor-pointer bg-slate-900"
            >
              <img
                src={CHRISTMAS_SNOWMAN_IMG}
                alt="Minecraft Christmas Snowman"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
