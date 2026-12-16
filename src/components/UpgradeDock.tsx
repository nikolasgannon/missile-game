import React from 'react';
import { MAX_UPGRADE_TIER } from '../game/config';
import {
  computeFlightStats,
  getUpgradeCost,
  PlayerSave,
} from '../game/economy';
import { formatCompactNumber } from './TopHud';
import { FuelTankIcon, ProfitStackIcon, WingsCraftIcon } from './SvgIcons';

interface UpgradeDockProps {
  save: PlayerSave;
  disabled?: boolean;
  onUpgrade: (kind: 'shape' | 'fuel' | 'profit') => void;
}

interface CardDef {
  kind: 'shape' | 'fuel' | 'profit';
  title: string;
  tier: number;
  statText: string;
  cardGrad: string;
  cardBorder: string;
  pipColor: string;
  icon: React.ReactNode;
}

/**
 * Rule 1 Exact UI Bounding:
 * - Total dock height strictly <= 118px (max-h-[118px])
 * - gap: 6px, padding: 0 8px
 * - Card text clamped between 10px and 13px
 * - SVG icons capped at 24px x 24px
 */
export const UpgradeDock: React.FC<UpgradeDockProps> = ({
  save,
  disabled = false,
  onUpgrade,
}) => {
  const stats = computeFlightStats(save);
  const levelIndex = Math.max(0, save.currentLevelId - 1);
  const profitPct = Math.round(Math.pow(1.035, Math.max(0, save.profitTier - 1)) * 100);

  const cards: CardDef[] = [
    {
      kind: 'shape',
      title: 'CRAFT',
      tier: save.shapeTier,
      statText: `L/D ${stats.glideRatio.toFixed(1)}`,
      cardGrad: 'from-sky-500 via-blue-600 to-blue-800',
      cardBorder: 'border-blue-950 shadow-[0_4px_0_#172554]',
      pipColor: 'bg-cyan-300',
      icon: <WingsCraftIcon className="h-6 w-6 max-h-[24px] max-w-[24px] shrink-0" />,
    },
    {
      kind: 'fuel',
      title: 'FUEL',
      tier: save.fuelTier,
      statText: `${stats.fuelSeconds.toFixed(1)}s`,
      cardGrad: 'from-amber-400 via-orange-500 to-orange-700',
      cardBorder: 'border-orange-950 shadow-[0_4px_0_#7c2d12]',
      pipColor: 'bg-yellow-300',
      icon: <FuelTankIcon className="h-6 w-6 max-h-[24px] max-w-[24px] shrink-0" />,
    },
    {
      kind: 'profit',
      title: 'PROFIT',
      tier: save.profitTier,
      statText: `${profitPct}%`,
      cardGrad: 'from-emerald-400 via-emerald-600 to-green-800',
      cardBorder: 'border-emerald-950 shadow-[0_4px_0_#052e16]',
      pipColor: 'bg-lime-300',
      icon: <ProfitStackIcon className="h-6 w-6 max-h-[24px] max-w-[24px] shrink-0" />,
    },
  ];

  return (
    <div
      data-testid="upgrade-dock"
      className="pointer-events-auto mx-auto grid max-h-[118px] w-full max-w-xl grid-cols-3 gap-[6px] px-[8px]"
    >
      {cards.map((c) => {
        const maxed = c.tier >= MAX_UPGRADE_TIER;
        const cost = getUpgradeCost(c.kind, c.tier, levelIndex);
        const canAfford = !disabled && !maxed && save.cash >= cost;
        // 10 small increment tabs per milestone cycle (L1=1..L10=10, L11=1..L20=10, L30=new missile!)
        const filledTabs = maxed ? 10 : ((c.tier - 1) % 10) + 1;

        return (
          <button
            key={c.kind}
            type="button"
            data-testid={`upgrade-${c.kind}`}
            aria-label={`Upgrade ${c.title} level ${c.tier + 1} for $${cost}`}
            disabled={!canAfford}
            onClick={() => onUpgrade(c.kind)}
            className={`group flex max-h-[112px] flex-col items-center justify-between rounded-xl border-2 border-b-[4px] bg-gradient-to-b px-1.5 py-1.5 text-center transition-transform ${c.cardGrad} ${c.cardBorder} ${
              canAfford
                ? 'cursor-pointer hover:brightness-110 active:translate-y-0.5'
                : 'cursor-default opacity-90'
            }`}
          >
            {/* Header + Level L# (10px-12px) */}
            <div className="flex w-full items-center justify-between gap-0.5 leading-none">
              <span className="font-arcade arcade-shadow-sm truncate text-[clamp(10px,2.6vw,12px)] tracking-tight text-white">
                {c.title}
              </span>
              <span
                data-testid={`upgrade-level-${c.kind}`}
                className="font-hud arcade-shadow-sm shrink-0 text-[10px] font-bold text-yellow-200"
              >
                L{c.tier}
              </span>
            </div>

            {/* 24px Icon + Live Stat (10px-12px) */}
            <div className="my-0.5 flex items-center justify-center gap-1">
              {c.icon}
              <span className="font-hud arcade-shadow-sm text-[clamp(10px,2.5vw,12px)] font-bold leading-none text-white whitespace-nowrap">
                {c.statText}
              </span>
            </div>

            {/* 10 Small Increment Tabs toward each 10-slot Part Upgrade / 30-level New Missile */}
            <div
              data-testid={`upgrade-tabs-${c.kind}`}
              className="mb-1 flex w-full gap-[2px]"
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((idx) => (
                <span
                  key={idx}
                  className={`h-1.5 flex-1 rounded-[2px] border border-black/55 ${
                    idx < filledTabs ? c.pipColor : 'bg-slate-950/65'
                  }`}
                />
              ))}
            </div>

            {/* Price Pill (11px-13px) */}
            <div
              className={`font-arcade arcade-shadow-sm flex w-full items-center justify-center rounded-lg border border-b-[3px] py-0.5 text-[clamp(11px,2.8vw,13px)] leading-tight whitespace-nowrap ${
                maxed
                  ? 'border-amber-900 bg-amber-500 text-slate-950'
                  : canAfford
                    ? 'border-green-950 bg-gradient-to-b from-lime-400 via-emerald-500 to-green-600 text-white'
                    : 'border-slate-900 bg-slate-800/90 text-slate-300'
              }`}
            >
              {maxed ? 'MAX' : `$${formatCompactNumber(cost)}`}
            </div>
          </button>
        );
      })}
    </div>
  );
};
