import React, { useEffect, useRef, useState } from 'react';
import {
  ACTIVE_HARDWARE_SPECS,
  ActiveHardwareId,
  BOOSTER_UNLOCK_GEM_COST,
  CRAFT_CATALOG,
  CRATE_TIERS,
  getBoosterSpec,
  MAX_BOOSTER_LEVEL,
  PASSIVE_MODULES,
  PassiveModuleId,
  WHEEL_SEGMENTS,
  WHEEL_SPIN_GEM_COST,
  WheelSegment,
} from '../game/config';
import {
  CrateReward,
  getBoosterUpgradeCost,
  getHardwareCoreCost,
  getLevelScale,
  PlayerSave,
  PlayerSettings,
  rollCrateReward,
  rollSpinWheel,
  RunPayout,
  RunTelemetrySummary,
} from '../game/economy';
import { soundEngine } from '../game/audio';
import { formatCompactNumber } from './TopHud';
import {
  BoosterFlameIcon,
  CashIcon,
  CrateIcon,
  HangarJetIcon,
  SpinWheelIcon,
  TechCoreIcon,
  TechLabIcon,
} from './SvgIcons';
import { X } from 'lucide-react';

const ModalShell: React.FC<{
  title: string;
  accentClass: string;
  icon: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, accentClass, icon, onClose, children }) => (
  <div
    className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/78 p-3"
    role="dialog"
    aria-modal="true"
    aria-label={title}
  >
    <div className="flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border-4 border-slate-950 bg-slate-900 shadow-[0_10px_0_#020617,0_20px_40px_rgba(0,0,0,0.65)]">
      {/* Header Banner */}
      <div
        className={`flex items-center justify-between border-b-4 border-slate-950 bg-gradient-to-b px-4 py-3 ${accentClass}`}
      >
        <div className="flex items-center gap-2.5">
          {icon}
          <h2 className="font-arcade arcade-shadow text-lg tracking-wide text-white">
            {title}
          </h2>
        </div>
        <button
          type="button"
          aria-label={`Close ${title}`}
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-xl border-2 border-b-4 border-slate-950 bg-red-500 text-white active:translate-y-0.5"
        >
          <X className="h-5 w-5 stroke-[3]" />
        </button>
      </div>
      <div className="overflow-y-auto p-4">{children}</div>
    </div>
  </div>
);

/* -------------------------------------------------------------------------- */
/* 1. RUN SUMMARY / VICTORY / IMPACT MODAL                                    */
/* -------------------------------------------------------------------------- */

export const RunSummaryModal: React.FC<{
  summary: RunTelemetrySummary;
  payout: RunPayout;
  bestDistanceMeters: number;
  hasNextLevel: boolean;
  onReturnToPad: () => void;
  onLaunchAgain: () => void;
  onNextLevel: () => void;
}> = ({
  summary,
  payout,
  bestDistanceMeters,
  hasNextLevel,
  onReturnToPad,
  onLaunchAgain,
  onNextLevel,
}) => {
  const pct = Math.min(
    100,
    Math.round((summary.distanceMeters / Math.max(1, summary.levelDistanceMeters)) * 100),
  );

  const headline = summary.bossFullyDemolishedThisRun
    ? 'BOSS DEMOLISHED!'
    : summary.impactKind === 'boss'
      ? 'BOSS CHUNK HIT!'
      : summary.levelCleared
        ? 'LEVEL COMPLETE!'
        : summary.impactKind === 'bullseye'
          ? 'BULLSEYE HIT!'
          : summary.impactKind === 'target'
            ? 'TARGET DESTROYED!'
            : summary.impactKind === 'water'
              ? 'FIZZLED OUT!'
              : 'GROUND IMPACT!';

  const bannerGrad =
    summary.bossFullyDemolishedThisRun || summary.levelCleared
      ? 'from-lime-400 via-emerald-500 to-green-700'
      : summary.impactKind === 'boss' ||
          summary.impactKind === 'bullseye' ||
          summary.impactKind === 'target'
        ? 'from-amber-400 via-orange-500 to-red-600'
        : summary.impactKind === 'water'
          ? 'from-cyan-500 via-teal-600 to-slate-800'
          : 'from-sky-500 via-blue-600 to-indigo-800';

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Run Results"
    >
      <div className="w-full max-w-sm overflow-hidden rounded-3xl border-4 border-slate-950 bg-slate-900 shadow-[0_10px_0_#020617]">
        <div
          className={`border-b-4 border-slate-950 bg-gradient-to-b px-4 py-4 text-center ${bannerGrad}`}
        >
          <h2 className="font-arcade arcade-shadow text-2xl tracking-wide text-white">
            {headline}
          </h2>
          <div className="font-hud arcade-shadow-sm mt-1 text-sm font-bold text-yellow-100">
            {summary.distanceMeters.toLocaleString()}m /{' '}
            {summary.levelDistanceMeters.toLocaleString()}m ({pct}%) · PEAK{' '}
            {summary.peakSpeedKmh} km/h
          </div>
        </div>

        <div className="space-y-3 p-4">
          {/* Distance, Boss & Combat Stat Grid */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border-2 border-slate-800 bg-slate-800/80 p-2">
              <div className="font-hud text-[10px] font-bold text-slate-300">BEST</div>
              <div className="font-arcade arcade-shadow-sm text-sm text-amber-300">
                {bestDistanceMeters.toLocaleString()}m
              </div>
            </div>
            <div className="rounded-xl border-2 border-slate-800 bg-slate-800/80 p-2">
              <div className="font-hud text-[10px] font-bold text-slate-300">
                BOSS CHUNKS
              </div>
              <div className="font-arcade arcade-shadow-sm text-sm text-red-400">
                {summary.bossChunksDestroyedAfterRun}/{summary.bossTotalChunks}
              </div>
            </div>
            <div className="rounded-xl border-2 border-slate-800 bg-slate-800/80 p-2">
              <div className="font-hud text-[10px] font-bold text-slate-300">SKIM</div>
              <div className="font-arcade arcade-shadow-sm text-sm text-lime-300">
                {Math.round(summary.groundSkimSeconds)}s
              </div>
            </div>
          </div>

          {summary.bossFullyDemolishedThisRun && (
            <div className="rounded-xl border-2 border-yellow-400 bg-amber-950/80 px-3 py-1.5 text-center">
              <span className="font-arcade arcade-shadow-sm text-xs tracking-wider text-yellow-300">
                3x FULL DEMOLITION GEM JACKPOT!
              </span>
            </div>
          )}

          {/* Payout Breakdown */}
          <div className="space-y-1.5 rounded-2xl border-2 border-slate-800 bg-slate-950/75 p-3">
            <div className="flex items-center justify-between text-sm font-bold">
              <span className="text-slate-300">Cash Earned</span>
              <span className="font-arcade arcade-shadow-sm flex items-center gap-1 text-lg text-emerald-400">
                <CashIcon className="h-4 w-4" /> +${formatCompactNumber(payout.totalCash)}
              </span>
            </div>
            {payout.totalCores > 0 && (
              <div className="flex items-center justify-between text-sm font-bold">
                <span className="text-slate-300">Gems Earned</span>
                <span className="font-arcade arcade-shadow-sm flex items-center gap-1 text-lg text-cyan-300">
                  <TechCoreIcon className="h-4 w-4" /> +{payout.totalCores}
                </span>
              </div>
            )}
            {payout.milestoneGems > 0 && (
              <div className="flex items-center justify-between text-xs font-bold text-cyan-300">
                <span>5-Flight Milestone Bonus</span>
                <span className="font-arcade">+{payout.milestoneGems} GEM</span>
              </div>
            )}
          </div>

          {/* Primary Actions */}
          <div className="flex flex-col gap-2 pt-1">
            {summary.levelCleared && hasNextLevel && (
              <button
                type="button"
                data-testid="next-level-btn"
                onClick={onNextLevel}
                className="font-arcade arcade-shadow w-full rounded-2xl border-2 border-b-[5px] border-green-950 bg-gradient-to-b from-lime-400 via-emerald-500 to-green-700 py-3 text-base tracking-wide text-white active:translate-y-0.5"
              >
                NEXT LEVEL &gt;&gt;
              </button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="return-pad-btn"
                onClick={onReturnToPad}
                className="font-arcade arcade-shadow-sm rounded-2xl border-2 border-b-[5px] border-blue-950 bg-gradient-to-b from-sky-400 via-blue-500 to-blue-700 py-2.5 text-sm text-white active:translate-y-0.5"
              >
                UPGRADE PAD
              </button>
              <button
                type="button"
                data-testid="launch-again-btn"
                data-start={summary.levelCleared && hasNextLevel ? undefined : 'true'}
                onClick={onLaunchAgain}
                className="font-arcade arcade-shadow-sm rounded-2xl border-2 border-b-[5px] border-amber-950 bg-gradient-to-b from-amber-400 via-orange-500 to-orange-700 py-2.5 text-sm text-white active:translate-y-0.5"
              >
                LAUNCH AGAIN
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. TECH LAB MODAL (Active Hardware + 3-Slot Passive Loadout Modules)       */
/* -------------------------------------------------------------------------- */

export const TechLabModal: React.FC<{
  save: PlayerSave;
  onUnlockHardware: (id: ActiveHardwareId) => void;
  onUnlockModule: (id: PassiveModuleId) => void;
  onToggleEquipModule: (id: PassiveModuleId) => void;
  onClose: () => void;
}> = ({ save, onUnlockHardware, onUnlockModule, onToggleEquipModule, onClose }) => (
  <ModalShell
    title="TECH LAB"
    accentClass="from-cyan-500 via-indigo-600 to-violet-800"
    icon={<TechLabIcon className="h-7 w-7" />}
    onClose={onClose}
  >
    <div className="space-y-4">
      {/* Core Balance Strip */}
      <div className="flex items-center justify-between rounded-xl border-2 border-indigo-900 bg-indigo-950/75 px-3 py-2">
        <span className="font-hud text-xs font-bold text-cyan-200">
          LOADOUT SLOTS: {save.equippedModules.length} / 3
        </span>
        <span className="font-arcade arcade-shadow-sm flex items-center gap-1.5 text-sm text-cyan-300">
          <TechCoreIcon className="h-4 w-4" /> {save.cores} GEMS
        </span>
      </div>

      {/* Active Hardware Unlocks */}
      <div>
        <h3 className="font-arcade mb-2 text-xs tracking-wider text-amber-300">
          ACTIVE HARDWARE SYSTEMS
        </h3>
        <div className="space-y-2">
          {ACTIVE_HARDWARE_SPECS.map((hw) => {
            const owned = save.unlockedHardware[hw.id];
            const cost = getHardwareCoreCost(hw.id);
            const canBuy = !owned && save.cores >= cost;

            return (
              <div
                key={hw.id}
                className="flex items-center justify-between gap-2 rounded-2xl border-2 border-slate-800 bg-slate-800/80 p-3"
              >
                <div className="min-w-0">
                  <div className="font-arcade text-sm text-white">{hw.name}</div>
                  <div className="text-xs text-slate-300">{hw.desc}</div>
                </div>
                {owned ? (
                  <span className="font-arcade shrink-0 rounded-xl border-2 border-emerald-950 bg-emerald-600 px-3 py-1.5 text-xs text-white">
                    ACTIVE
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={() => onUnlockHardware(hw.id)}
                    className={`font-arcade arcade-shadow-sm shrink-0 rounded-xl border-2 border-b-4 px-3 py-1.5 text-xs whitespace-nowrap ${
                      canBuy
                        ? 'border-cyan-950 bg-gradient-to-b from-cyan-400 to-indigo-600 text-white active:translate-y-0.5'
                        : 'border-slate-900 bg-slate-700 text-slate-400'
                    }`}
                  >
                    {cost} GEMS
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3-Slot Passive Loadout Modules */}
      <div>
        <h3 className="font-arcade mb-2 text-xs tracking-wider text-cyan-300">
          PASSIVE LOADOUT MODULES (EQUIP UP TO 3)
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {PASSIVE_MODULES.map((mod) => {
            const unlocked = save.unlockedModules.includes(mod.id);
            const equipped = save.equippedModules.includes(mod.id);
            const canBuy = !unlocked && save.cores >= mod.coreCost;

            return (
              <div
                key={mod.id}
                className={`flex flex-col justify-between gap-2 rounded-2xl border-2 p-2.5 ${
                  equipped
                    ? 'border-cyan-400 bg-indigo-950/90'
                    : 'border-slate-800 bg-slate-800/75'
                }`}
              >
                <div>
                  <div className="font-arcade text-xs text-white">{mod.name}</div>
                  <div className="mt-0.5 text-[11px] font-bold text-emerald-300">
                    {mod.statLabel}
                  </div>
                </div>
                {unlocked ? (
                  <button
                    type="button"
                    onClick={() => onToggleEquipModule(mod.id)}
                    className={`font-arcade w-full rounded-xl border-2 border-b-4 py-1 text-xs ${
                      equipped
                        ? 'border-amber-950 bg-amber-500 text-slate-950'
                        : 'border-emerald-950 bg-emerald-600 text-white'
                    }`}
                  >
                    {equipped ? 'EQUIPPED' : 'EQUIP'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={() => onUnlockModule(mod.id)}
                    className={`font-arcade w-full rounded-xl border-2 border-b-4 py-1 text-xs ${
                      canBuy
                        ? 'border-cyan-950 bg-gradient-to-b from-cyan-400 to-indigo-600 text-white'
                        : 'border-slate-900 bg-slate-700 text-slate-400'
                    }`}
                  >
                    UNLOCK {mod.coreCost} GEMS
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  </ModalShell>
);

/* -------------------------------------------------------------------------- */
/* 3. CRAFT HANGAR MODAL (Rockets, Ballistics, Fighters, Gliders, Scramjets)  */
/* -------------------------------------------------------------------------- */

export const CraftHangarModal: React.FC<{
  save: PlayerSave;
  onUnlockOrSelectCraft: (craftId: string) => void;
  onClose: () => void;
}> = ({ save, onUnlockOrSelectCraft, onClose }) => (
  <ModalShell
    title="AERO HANGAR"
    accentClass="from-sky-500 via-blue-600 to-slate-800"
    icon={<HangarJetIcon className="h-7 w-7" />}
    onClose={onClose}
  >
    <div className="space-y-2.5">
      {CRAFT_CATALOG.map((craft) => {
        const owned = save.unlockedCraftIds.includes(craft.id);
        const equipped = save.selectedCraftId === craft.id;
        const canAfford =
          craft.costCurrency === 'cash'
            ? save.cash >= craft.cost
            : save.cores >= craft.cost;

        const thrustPct = Math.min(100, Math.round((craft.baseThrust / 200) * 100));
        const glidePct = Math.min(100, Math.round((craft.baseLift / 0.003) * 100));

        return (
          <div
            key={craft.id}
            className={`rounded-2xl border-2 p-3 ${
              equipped
                ? 'border-yellow-400 bg-slate-800'
                : 'border-slate-800 bg-slate-800/70'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className="h-8 w-8 shrink-0 rounded-xl border-2 border-slate-950"
                  style={{
                    background: `linear-gradient(135deg, ${craft.bodyColor} 50%, ${craft.accentColor} 50%)`,
                  }}
                />
                <div>
                  <div className="font-arcade text-sm text-white">{craft.name}</div>
                  <div className="text-xs text-slate-300">{craft.role}</div>
                </div>
              </div>

              <button
                type="button"
                disabled={!owned && !canAfford}
                onClick={() => onUnlockOrSelectCraft(craft.id)}
                className={`font-arcade arcade-shadow-sm shrink-0 rounded-xl border-2 border-b-4 px-3 py-1.5 text-xs whitespace-nowrap ${
                  equipped
                    ? 'border-amber-900 bg-amber-400 text-slate-950'
                    : owned
                      ? 'border-blue-950 bg-sky-500 text-white active:translate-y-0.5'
                      : canAfford
                        ? 'border-green-950 bg-gradient-to-b from-lime-400 to-emerald-600 text-white active:translate-y-0.5'
                        : 'border-slate-950 bg-slate-700 text-slate-400'
                }`}
              >
                {equipped
                  ? 'EQUIPPED'
                  : owned
                    ? 'SELECT'
                    : craft.costCurrency === 'cash'
                      ? `$${formatCompactNumber(craft.cost)}`
                      : `${craft.cost} GEMS`}
              </button>
            </div>

            {/* Thrust & Glide Stat Bars */}
            <div className="mt-2.5 grid grid-cols-2 gap-3 text-[10px] font-bold text-slate-300">
              <div>
                <div className="mb-0.5 flex justify-between">
                  <span>THRUST</span>
                  <span>{thrustPct}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-950">
                  <div
                    className="h-full bg-orange-400"
                    style={{ width: `${thrustPct}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-0.5 flex justify-between">
                  <span>GLIDE L/D</span>
                  <span>{glidePct}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-950">
                  <div
                    className="h-full bg-cyan-400"
                    style={{ width: `${glidePct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  </ModalShell>
);

/* -------------------------------------------------------------------------- */
/* 4. NON-AD 3-TIER SUPPLY CRATE MODAL                                        */
/* -------------------------------------------------------------------------- */

export const SupplyCrateModal: React.FC<{
  save: PlayerSave;
  onClaimCrate: (
    tierId: 'recon' | 'tactical' | 'apex',
    reward: CrateReward,
  ) => void;
  onClose: () => void;
}> = ({ save, onClaimCrate, onClose }) => {
  const [openingTier, setOpeningTier] = useState<'recon' | 'tactical' | 'apex' | null>(null);
  const [revealed, setRevealed] = useState<CrateReward | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const levelIndex = Math.max(0, save.currentLevelId - 1);
  const cashScale = Math.max(1, getLevelScale(levelIndex) * 0.35);

  const triggerDrop = (tierId: 'recon' | 'tactical' | 'apex') => {
    if (openingTier) return;
    setOpeningTier(tierId);
    setRevealed(null);

    soundEngine.playTick(0.9);
    window.setTimeout(() => soundEngine.playTick(1.15), 140);
    window.setTimeout(() => soundEngine.playTick(1.4), 290);

    timerRef.current = window.setTimeout(() => {
      const reward = rollCrateReward(tierId, Math.random, levelIndex);
      setRevealed(reward);
      setOpeningTier(null);
      soundEngine.playRewardFanfare();
      onClaimCrate(tierId, reward);
    }, 520);
  };

  return (
    <ModalShell
      title="SUPPLY CRATES"
      accentClass="from-amber-400 via-orange-500 to-red-700"
      icon={<CrateIcon className="h-7 w-7" />}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-xl border-2 border-indigo-900 bg-indigo-950/70 px-3 py-2 text-xs font-bold">
          <div className="flex flex-col">
            <span className="text-cyan-200">GEM BALANCE</span>
            <span className="text-[10px] font-normal text-slate-300">
              Earn Gems from flights, bullseyes &amp; bosses
            </span>
          </div>
          <span
            data-testid="crate-gem-balance"
            className="font-arcade flex items-center gap-1.5 text-base text-cyan-300"
          >
            <TechCoreIcon className="h-4 w-4" /> {save.cores}
          </span>
        </div>

        {/* Crate Drop Animation & Reward Banner */}
        {(openingTier || revealed) && (
          <div className="relative overflow-hidden rounded-2xl border-2 border-yellow-400 bg-slate-950 p-4 text-center">
            {openingTier ? (
              <div className="animate-crate-drop flex flex-col items-center gap-2">
                <CrateIcon className="h-14 w-14" />
                <span className="font-arcade text-sm tracking-wider text-amber-300">
                  DROPPING SUPPLY CRATE...
                </span>
              </div>
            ) : (
              revealed && (
                <div className="space-y-1.5">
                  <div className="font-arcade arcade-shadow text-base text-lime-300">
                    CRATE OPENED!
                  </div>
                  <div className="flex items-center justify-center gap-4 text-base font-bold">
                    <span className="font-arcade flex items-center gap-1 text-emerald-400">
                      <CashIcon className="h-5 w-5" /> +${formatCompactNumber(revealed.cash)}
                    </span>
                  </div>
                  {revealed.freeUpgrade && (
                    <div className="font-arcade text-xs text-yellow-300">
                      BONUS: +1 FREE {revealed.freeUpgrade.toUpperCase()} UPGRADE!
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        )}

        {/* 3 Gem-Only Crate Tiers (modest rewards, zero gem refunds) */}
        <div className="space-y-2.5">
          {CRATE_TIERS.map((tier) => {
            const canAffordGems = save.cores >= tier.gemCost;
            const minCash = Math.round(tier.cashRange[0] * cashScale);
            const maxCash = Math.round(tier.cashRange[1] * cashScale);

            return (
              <div
                key={tier.id}
                style={{ borderColor: tier.borderColor }}
                className="rounded-2xl border-2 border-b-[5px] bg-slate-800/90 p-3"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-arcade text-sm text-white">{tier.name}</div>
                    <div className="text-xs text-slate-300">
                      ${formatCompactNumber(minCash)}–${formatCompactNumber(maxCash)} ·{' '}
                      {Math.round(tier.freeUpgradeChance * 100)}% Free Part
                    </div>
                  </div>
                  <span
                    className="h-8 w-8 rounded-xl border-2 border-slate-950"
                    style={{ backgroundColor: tier.color }}
                  />
                </div>

                <div className="mt-2.5">
                  <button
                    type="button"
                    data-testid={`open-crate-${tier.id}`}
                    disabled={!canAffordGems || Boolean(openingTier)}
                    onClick={() => triggerDrop(tier.id)}
                    className={`font-arcade arcade-shadow-sm flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-b-4 py-2 text-xs ${
                      canAffordGems && !openingTier
                        ? 'border-indigo-950 bg-gradient-to-b from-cyan-400 via-indigo-500 to-violet-700 text-white active:translate-y-0.5'
                        : 'border-slate-950 bg-slate-700 text-slate-400'
                    }`}
                  >
                    <TechCoreIcon className="h-4 w-4" />
                    <span>OPEN · {tier.gemCost} GEMS</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </ModalShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. TACTICAL SPIN WHEEL MODAL                                               */
/* -------------------------------------------------------------------------- */

export const SpinWheelModal: React.FC<{
  save: PlayerSave;
  onClaimSpin: (segment: WheelSegment) => void;
  onClose: () => void;
}> = ({ save, onClaimSpin, onClose }) => {
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [lastWon, setLastWon] = useState<WheelSegment | null>(null);

  const canSpinGems = save.cores >= WHEEL_SPIN_GEM_COST;

  const spin = () => {
    if (spinning || !canSpinGems) return;
    const { index, segment } = rollSpinWheel();
    setSpinning(true);
    setLastWon(null);

    const sliceDeg = 360 / WHEEL_SEGMENTS.length;
    const targetSliceCenter = index * sliceDeg + sliceDeg / 2;
    const nextRot =
      rotation + 1440 + (360 - ((rotation + targetSliceCenter) % 360));
    setRotation(nextRot);

    for (let i = 0; i < 8; i++) {
      window.setTimeout(() => soundEngine.playTick(0.85 + i * 0.08), i * 190);
    }

    window.setTimeout(() => {
      setSpinning(false);
      setLastWon(segment);
      soundEngine.playRewardFanfare();
      onClaimSpin(segment);
    }, 1850);
  };

  const count = WHEEL_SEGMENTS.length;
  const radius = 110;

  return (
    <ModalShell
      title="TACTICAL WHEEL"
      accentClass="from-pink-500 via-purple-600 to-indigo-800"
      icon={<SpinWheelIcon className="h-7 w-7" />}
      onClose={onClose}
    >
      <div className="flex flex-col items-center gap-4">
        <div className="flex w-full items-center justify-between rounded-xl border-2 border-indigo-900 bg-indigo-950/70 px-3 py-1.5 text-xs font-bold">
          <span className="text-cyan-200">GEM BALANCE</span>
          <span className="font-arcade flex items-center gap-1 text-sm text-cyan-300">
            <TechCoreIcon className="h-4 w-4" /> {save.cores}
          </span>
        </div>

        {/* Pointer + Rotating SVG Wheel */}
        <div className="relative flex items-center justify-center">
          <div className="absolute -top-2.5 z-10 h-0 w-0 border-x-[12px] border-t-[20px] border-x-transparent border-t-yellow-300 drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)]" />
          <svg
            width="240"
            height="240"
            viewBox="-120 -120 240 240"
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: spinning
                ? 'transform 1.8s cubic-bezier(0.12, 0.85, 0.18, 1)'
                : 'none',
            }}
          >
            {WHEEL_SEGMENTS.map((seg, i) => {
              const startA = ((i * 360) / count - 90) * (Math.PI / 180);
              const endA = (((i + 1) * 360) / count - 90) * (Math.PI / 180);
              const x1 = Math.cos(startA) * radius;
              const y1 = Math.sin(startA) * radius;
              const x2 = Math.cos(endA) * radius;
              const y2 = Math.sin(endA) * radius;
              const midDeg = (i + 0.5) * (360 / count);

              return (
                <g key={seg.id}>
                  <path
                    d={`M 0 0 L ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2} Z`}
                    fill={seg.color}
                    stroke="#0f172a"
                    strokeWidth="3"
                  />
                  <text
                    x="0"
                    y="-68"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="12"
                    fontWeight="900"
                    fontFamily="Russo One, sans-serif"
                    transform={`rotate(${midDeg})`}
                  >
                    {seg.label}
                  </text>
                </g>
              );
            })}
            <circle
              cx="0"
              cy="0"
              r="22"
              fill="#0f172a"
              stroke="#fde047"
              strokeWidth="4"
            />
          </svg>
        </div>

        {lastWon && (
          <div className="font-arcade arcade-shadow-sm rounded-xl border-2 border-yellow-400 bg-indigo-950 px-4 py-1.5 text-sm text-yellow-300">
            WON: {lastWon.label}!
          </div>
        )}

        <button
          type="button"
          data-testid="spin-wheel-btn"
          disabled={!canSpinGems || spinning}
          onClick={spin}
          className={`font-arcade arcade-shadow-sm flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-b-[5px] py-2.5 text-sm ${
            canSpinGems && !spinning
              ? 'border-indigo-950 bg-gradient-to-b from-cyan-400 via-indigo-500 to-violet-700 text-white active:translate-y-0.5'
              : 'border-slate-950 bg-slate-700 text-slate-400'
          }`}
        >
          <TechCoreIcon className="h-4 w-4" />
          <span>SPIN · {WHEEL_SPIN_GEM_COST} GEMS</span>
        </button>
      </div>
    </ModalShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. SETTINGS MODAL (Invert Vertical ON default, Invert Horiz, Sens, Haptics)*/
/* -------------------------------------------------------------------------- */

export const SettingsModal: React.FC<{
  settings: PlayerSettings;
  onChange: (patch: Partial<PlayerSettings>) => void;
  onResetProgress: () => void;
  onClose: () => void;
}> = ({ settings, onChange, onResetProgress, onClose }) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const ToggleRow: React.FC<{
    label: string;
    checked: boolean;
    onToggle: () => void;
  }> = ({ label, checked, onToggle }) => (
    <div className="flex items-center justify-between rounded-2xl border-2 border-slate-800 bg-slate-800/80 px-3.5 py-2.5">
      <span className="font-arcade text-sm text-white">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className={`font-arcade min-w-[72px] rounded-xl border-2 border-b-4 px-3 py-1 text-xs ${
          checked
            ? 'border-green-950 bg-emerald-500 text-white'
            : 'border-slate-950 bg-slate-700 text-slate-300'
        }`}
      >
        {checked ? 'ON' : 'OFF'}
      </button>
    </div>
  );

  return (
    <ModalShell
      title="SETTINGS"
      accentClass="from-slate-500 via-slate-700 to-slate-900"
      icon={<span className="text-xl" aria-hidden="true">⚙️</span>}
      onClose={onClose}
    >
      <div className="space-y-3">
        <ToggleRow
          label="INVERT VERTICAL"
          checked={settings.invertVertical}
          onToggle={() => onChange({ invertVertical: !settings.invertVertical })}
        />
        <ToggleRow
          label="INVERT HORIZONTAL"
          checked={settings.invertHorizontal}
          onToggle={() =>
            onChange({ invertHorizontal: !settings.invertHorizontal })
          }
        />
        <ToggleRow
          label="ANDROID HAPTICS"
          checked={settings.haptics}
          onToggle={() => onChange({ haptics: !settings.haptics })}
        />
        <ToggleRow
          label="SOUND FX"
          checked={!settings.muted}
          onToggle={() => onChange({ muted: !settings.muted })}
        />

        {/* Steering Sensitivity Slider */}
        <div className="rounded-2xl border-2 border-slate-800 bg-slate-800/80 px-3.5 py-3">
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="steering-sens"
              className="font-arcade text-sm text-white"
            >
              SENSITIVITY
            </label>
            <span className="font-hud text-sm font-bold text-amber-300">
              {settings.sensitivity.toFixed(1)}x
            </span>
          </div>
          <input
            id="steering-sens"
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={settings.sensitivity}
            onChange={(e) => onChange({ sensitivity: Number(e.target.value) })}
            className="h-3 w-full accent-emerald-400"
          />
        </div>

        {/* Reset Save (inline confirm, no window.confirm) */}
        <div className="pt-2">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="font-arcade w-full rounded-xl border-2 border-red-950 bg-red-900/60 py-2 text-xs text-red-200 hover:bg-red-800/70"
            >
              RESET SAVE DATA
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="font-arcade rounded-xl border-2 border-slate-700 bg-slate-800 py-2 text-xs text-white"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onResetProgress();
                }}
                className="font-arcade rounded-xl border-2 border-red-950 bg-red-600 py-2 text-xs text-white"
              >
                CONFIRM RESET
              </button>
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. PAUSE MODAL                                                             */
/* -------------------------------------------------------------------------- */

export const PauseModal: React.FC<{
  onResume: () => void;
  onRestart: () => void;
  onReturnToPad: () => void;
}> = ({ onResume, onRestart, onReturnToPad }) => (
  <div
    className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/78 p-4"
    role="dialog"
    aria-modal="true"
    aria-label="Flight Paused"
  >
    <div className="w-full max-w-xs space-y-3 rounded-3xl border-4 border-slate-950 bg-slate-900 p-5 text-center shadow-[0_10px_0_#020617]">
      <h2 className="font-arcade arcade-shadow text-2xl text-amber-300">
        PAUSED
      </h2>
      <button
        type="button"
        onClick={onResume}
        className="font-arcade arcade-shadow-sm w-full rounded-2xl border-2 border-b-[5px] border-green-950 bg-gradient-to-b from-lime-400 to-emerald-600 py-3 text-base text-white active:translate-y-0.5"
      >
        RESUME FLIGHT
      </button>
      <button
        type="button"
        onClick={onRestart}
        className="font-arcade arcade-shadow-sm w-full rounded-2xl border-2 border-b-[5px] border-amber-950 bg-gradient-to-b from-amber-400 to-orange-600 py-2.5 text-sm text-white active:translate-y-0.5"
      >
        RESTART RUN
      </button>
      <button
        type="button"
        onClick={onReturnToPad}
        className="font-arcade arcade-shadow-sm w-full rounded-2xl border-2 border-b-[5px] border-blue-950 bg-gradient-to-b from-sky-400 to-blue-700 py-2.5 text-sm text-white active:translate-y-0.5"
      >
        RETURN TO PAD
      </button>
    </div>
  </div>
);

/* -------------------------------------------------------------------------- */
/* 8. AUXILIARY GEM BOOSTER MODAL (5-Gem Incremental Commit + Gem Upgrades)   */
/* -------------------------------------------------------------------------- */

export const BoosterModal: React.FC<{
  save: PlayerSave;
  onCommitGem: () => void;
  onUpgradeBooster: () => void;
  onClose: () => void;
}> = ({ save, onCommitGem, onUpgradeBooster, onClose }) => {
  const isUnlocked = save.boosterLevel >= 1;
  const spec = getBoosterSpec(Math.max(1, save.boosterLevel));
  const nextSpec =
    save.boosterLevel >= 1 && save.boosterLevel < MAX_BOOSTER_LEVEL
      ? getBoosterSpec(save.boosterLevel + 1)
      : null;
  const upgradeCost = getBoosterUpgradeCost(save.boosterLevel);
  const canCommit = !isUnlocked && save.cores >= 1;
  const canUpgrade =
    isUnlocked && upgradeCost !== null && save.cores >= upgradeCost;

  return (
    <ModalShell
      title="AUX BOOSTER"
      accentClass="from-cyan-400 via-violet-600 to-indigo-900"
      icon={<BoosterFlameIcon className="h-7 w-7" />}
      onClose={onClose}
    >
      <div data-testid="booster-modal" className="space-y-4">
        {/* Gem Balance Strip */}
        <div className="flex items-center justify-between rounded-xl border-2 border-indigo-900 bg-indigo-950/80 px-3 py-2">
          <div className="flex flex-col">
            <span className="font-hud text-xs font-bold text-cyan-200">
              GEMS ONLY · NO FUEL NEEDED
            </span>
            <span className="text-[10px] text-slate-300">
              High-torque rocket surge · Demands active flight trim
            </span>
          </div>
          <span
            data-testid="booster-gem-balance"
            className="font-arcade arcade-shadow-sm flex shrink-0 items-center gap-1.5 text-base text-cyan-300"
          >
            <TechCoreIcon className="h-4 w-4" /> {save.cores}
          </span>
        </div>

        {!isUnlocked ? (
          /* Locked State: Commit 5 Gems incrementally (+1 GEM at a time) */
          <div className="space-y-3 rounded-2xl border-2 border-violet-800 bg-slate-950/85 p-4 text-center">
            <div className="font-arcade arcade-shadow-sm text-sm tracking-wide text-cyan-300">
              UNLOCK AUXILIARY BOOSTER
            </div>
            <div
              data-testid="booster-commit-readout"
              className="font-arcade arcade-shadow text-xl text-white"
            >
              {save.boosterGemsCommitted} / {BOOSTER_UNLOCK_GEM_COST} GEMS COMMITTED
            </div>

            {/* 5 Individual Gem Commit Sockets */}
            <div className="grid grid-cols-5 gap-2 py-1">
              {Array.from({ length: BOOSTER_UNLOCK_GEM_COST }).map((_, idx) => {
                const filled = idx < save.boosterGemsCommitted;
                return (
                  <div
                    key={idx}
                    className={`flex h-11 items-center justify-center rounded-xl border-2 transition-all ${
                      filled
                        ? 'border-cyan-300 bg-gradient-to-b from-cyan-400/35 to-violet-700/50 shadow-[0_0_12px_rgba(34,211,238,0.45)]'
                        : 'border-slate-800 bg-slate-900/90 opacity-45'
                    }`}
                  >
                    <TechCoreIcon className="h-6 w-6" />
                  </div>
                );
              })}
            </div>

            <p className="text-xs leading-relaxed text-slate-300">
              Work up to <strong className="text-cyan-300">5 Gems</strong> committed to
              forge your Auxiliary Solid Booster. Once unlocked, fire it mid-flight even at{' '}
              <strong className="text-amber-300">0% Fuel</strong>—just brace for heavy
              torque!
            </p>

            <button
              type="button"
              data-testid="commit-booster-gem-btn"
              disabled={!canCommit}
              onClick={onCommitGem}
              className={`font-arcade arcade-shadow-sm flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-b-[5px] py-3 text-sm ${
                canCommit
                  ? 'border-indigo-950 bg-gradient-to-b from-cyan-400 via-violet-500 to-indigo-700 text-white active:translate-y-0.5'
                  : 'border-slate-950 bg-slate-800 text-slate-500'
              }`}
            >
              <TechCoreIcon className="h-4 w-4" />
              <span>
                {canCommit
                  ? `COMMIT +1 GEM (${save.boosterGemsCommitted}/${BOOSTER_UNLOCK_GEM_COST})`
                  : 'NEED 1 GEM TO COMMIT'}
              </span>
            </button>
          </div>
        ) : (
          /* Unlocked State: LV 1 -> LV 5 Steep Gem-Only Upgrades */
          <div className="space-y-3 rounded-2xl border-2 border-cyan-500/60 bg-slate-950/85 p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-arcade arcade-shadow-sm text-base text-white">
                  SOLID BOOSTER · LV {save.boosterLevel}
                </div>
                <div className="text-xs font-bold text-cyan-300">
                  ACTIVE ON LAUNCH · HOLD BOOST IN FLIGHT
                </div>
              </div>
              <span
                data-testid="booster-level-pill"
                className="font-arcade rounded-xl border-2 border-cyan-300 bg-violet-800 px-2.5 py-1 text-xs text-white"
              >
                LV {save.boosterLevel}/{MAX_BOOSTER_LEVEL}
              </span>
            </div>

            {/* Stat Comparison Grid */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-2">
                <div className="font-hud text-[10px] font-bold text-slate-400">
                  BURN TIME
                </div>
                <div className="font-arcade text-sm text-cyan-300">
                  {spec.chargeSeconds.toFixed(2)}s
                </div>
                {nextSpec && (
                  <div className="font-hud text-[10px] font-bold text-emerald-400">
                    → {nextSpec.chargeSeconds.toFixed(2)}s
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-2">
                <div className="font-hud text-[10px] font-bold text-slate-400">
                  IMPULSE
                </div>
                <div className="font-arcade text-sm text-amber-300">
                  +{Math.round(spec.thrust)}
                </div>
                {nextSpec && (
                  <div className="font-hud text-[10px] font-bold text-emerald-400">
                    → +{Math.round(nextSpec.thrust)}
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-2">
                <div className="font-hud text-[10px] font-bold text-slate-400">
                  TORQUE
                </div>
                <div className="font-arcade text-sm text-rose-400">
                  {Math.round(spec.wobble * 100)}%
                </div>
                <div className="font-hud text-[9px] font-bold text-rose-300">
                  DEMANDING
                </div>
              </div>
            </div>

            {upgradeCost !== null ? (
              <button
                type="button"
                data-testid="upgrade-booster-btn"
                disabled={!canUpgrade}
                onClick={onUpgradeBooster}
                className={`font-arcade arcade-shadow-sm flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-b-[5px] py-3 text-sm ${
                  canUpgrade
                    ? 'border-indigo-950 bg-gradient-to-b from-cyan-400 via-violet-500 to-indigo-700 text-white active:translate-y-0.5'
                    : 'border-slate-950 bg-slate-800 text-slate-500'
                }`}
              >
                <TechCoreIcon className="h-4 w-4" />
                <span>
                  UPGRADE TO LV {save.boosterLevel + 1} · {upgradeCost} GEMS
                </span>
              </button>
            ) : (
              <div className="font-arcade rounded-2xl border-2 border-cyan-400 bg-violet-950/90 py-2.5 text-center text-sm text-cyan-200">
                MAX BOOSTER LEVEL REACHED
              </div>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};

