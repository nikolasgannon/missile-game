import React from 'react';
import { LEVEL_CATALOG } from '../game/config';
import { PlayerSave } from '../game/economy';
import {
  CashIcon,
  FinishFlagIcon,
  SettingsGearIcon,
  TechCoreIcon,
} from './SvgIcons';
import { Pause, Volume2, VolumeX } from 'lucide-react';

interface TopHudProps {
  save: PlayerSave;
  isFlying: boolean;
  liveDistanceMeters: number;
  onSelectLevel?: (levelId: number) => void;
  onOpenSettings: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}

export function formatCompactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}K`;
  return Math.round(n).toLocaleString();
}

export const TopHud: React.FC<TopHudProps> = ({
  save,
  isFlying,
  liveDistanceMeters,
  onOpenSettings,
  onToggleMute,
  onPause,
}) => {
  const activeLevel =
    LEVEL_CATALOG.find((l) => l.id === save.currentLevelId) ?? LEVEL_CATALOG[0];
  const bestMeters = Math.min(
    activeLevel.distanceMeters,
    Math.max(
      save.bestDistanceByLevel[activeLevel.id] ?? 0,
      isFlying ? liveDistanceMeters : 0,
    ),
  );
  const bestPct = Math.min(
    100,
    Math.round((bestMeters / activeLevel.distanceMeters) * 100),
  );
  const livePct = isFlying
    ? Math.min(100, (liveDistanceMeters / activeLevel.distanceMeters) * 100)
    : bestPct;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-1.5 px-3"
      style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}
    >
      {/* Row 1: Glossy Cash Pill ($), Tech Core Pill (◈), Audio & Settings Gear */}
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2">
          {/* Glossy Emerald Cash Pill */}
          <div
            data-testid="hud-cash"
            className="flex items-center gap-1.5 rounded-full border-2 border-emerald-950 bg-gradient-to-b from-emerald-400 via-emerald-500 to-emerald-700 px-3 py-1 shadow-[0_3px_0_#064e3b,0_4px_12px_rgba(0,0,0,0.45)]"
          >
            <CashIcon className="h-5 w-5 shrink-0" />
            <span className="font-arcade arcade-shadow-sm text-[clamp(0.85rem,2.4vw,1.1rem)] tracking-wide text-white whitespace-nowrap">
              ${formatCompactNumber(save.cash)}
            </span>
          </div>

          {/* Vibrant Cyan/Violet Gem Pill */}
          <div
            data-testid="hud-cores"
            aria-label={`Gems ${save.cores}`}
            className="flex items-center gap-1.5 rounded-full border-2 border-indigo-950 bg-gradient-to-b from-cyan-400 via-indigo-500 to-violet-700 px-3 py-1 shadow-[0_3px_0_#1e1b4b,0_4px_12px_rgba(0,0,0,0.45)]"
          >
            <TechCoreIcon className="h-5 w-5 shrink-0" />
            <span className="font-arcade arcade-shadow-sm text-[clamp(0.85rem,2.4vw,1.1rem)] tracking-wide text-white whitespace-nowrap">
              {formatCompactNumber(save.cores)}
            </span>
          </div>
        </div>

        {/* Top-Right Tactile Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {isFlying && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause Flight"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-slate-900 bg-gradient-to-b from-amber-400 to-amber-600 text-slate-950 shadow-[0_3px_0_#78350f] active:translate-y-0.5"
            >
              <Pause className="h-5 w-5 stroke-[2.75]" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label={save.settings.muted ? 'Unmute Audio' : 'Mute Audio'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-slate-900 bg-gradient-to-b from-sky-400 to-sky-700 text-white shadow-[0_3px_0_#0c4a6e] active:translate-y-0.5"
          >
            {save.settings.muted ? (
              <VolumeX className="h-5 w-5" />
            ) : (
              <Volume2 className="h-5 w-5" />
            )}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Settings"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-slate-900 bg-gradient-to-b from-slate-500 to-slate-700 text-white shadow-[0_3px_0_#0f172a] active:translate-y-0.5"
          >
            <SettingsGearIcon className="h-6 w-6" />
          </button>
        </div>
      </div>

      {/* Row 2: Glowing BEST vs FINISH Progress Bar */}
      <div className="mx-auto flex w-full max-w-lg flex-col gap-1">
        <div className="flex items-center justify-between px-1 text-[11px] font-bold tracking-wider">
          <span className="font-hud arcade-shadow-sm text-amber-300">
            BEST {bestMeters.toLocaleString()}m ({bestPct}%)
          </span>
          <span className="font-arcade arcade-shadow-sm flex items-center gap-1 text-white">
            LVL {activeLevel.id} · {activeLevel.name}
          </span>
          <span className="font-hud arcade-shadow-sm flex items-center gap-1 text-lime-300">
            <FinishFlagIcon className="h-3.5 w-3.5" />
            {activeLevel.distanceMeters.toLocaleString()}m
          </span>
        </div>

        <div className="relative h-3.5 w-full overflow-hidden rounded-full border-2 border-slate-950 bg-slate-900/90 shadow-[0_2px_0_rgba(0,0,0,0.75)]">
          {/* Best Distance Fill */}
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-lime-400 transition-all duration-150"
            style={{ width: `${Math.max(2, livePct)}%` }}
          />
          {/* Best Record Marker Tick */}
          {bestPct > 2 && bestPct < 100 && (
            <div
              className="absolute inset-y-0 w-1 bg-white shadow-[0_0_6px_#ffffff]"
              style={{ left: `${bestPct}%` }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
