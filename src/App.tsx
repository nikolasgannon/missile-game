import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveHardwareId,
  BOOSTER_UNLOCK_GEM_COST,
  CRAFT_CATALOG,
  CRATE_TIERS,
  LEVEL_CATALOG,
  MAX_UPGRADE_TIER,
  PASSIVE_MODULES,
  PassiveModuleId,
  WHEEL_SPIN_GEM_COST,
  WheelSegment,
} from './game/config';
import {
  advanceSaveToNextLevel,
  calculateRunPayout,
  commitBoosterGem,
  CrateReward,
  createDefaultSave,
  getBoosterUpgradeCost,
  getHardwareCoreCost,
  getLevelById,
  getUpgradeCost,
  getUpgradeMilestoneLabel,
  loadPlayerSave,
  PlayerSave,
  PlayerSettings,
  RunPayout,
  RunTelemetrySummary,
  savePlayerSave,
  upgradeBooster,
  UpgradeMilestoneInfo,
} from './game/economy';
import { HudSnapshot, LaunchState, MissileGameEngine } from './game/engine';
import { soundEngine } from './game/audio';
import { TopHud } from './components/TopHud';
import { UpgradeDock } from './components/UpgradeDock';
import { FlightHud } from './components/FlightHud';
import {
  BoosterModal,
  CraftHangarModal,
  PauseModal,
  RunSummaryModal,
  SettingsModal,
  SpinWheelModal,
  SupplyCrateModal,
  TechLabModal,
} from './components/Modals';
import {
  BoosterFlameIcon,
  CrateIcon,
  HangarJetIcon,
  SpinWheelIcon,
  TechLabIcon,
} from './components/SvgIcons';

type ActiveModal =
  | null
  | 'techlab'
  | 'hangar'
  | 'booster'
  | 'crates'
  | 'wheel'
  | 'settings';

const INITIAL_HUD: HudSnapshot = {
  launchState: 'MENU_IDLE',
  paused: false,
  aimPitchDeg: 38,
  spoolProgress: 0,
  speedKmh: 0,
  fuelPct: 100,
  fuelBurnRate: 1.0,
  engineEnabled: true,
  throttleHeld: false,
  boosterLevel: 0,
  boosterPct: 0,
  boosting: false,
  lowLevelFlow: 0,
  momentumLevel: 0,
  speedSurgeActive: false,
  distanceMeters: 0,
  levelDistanceMeters: 5000,
  altitudeMeters: 8,
  depthMeters: 0,
  underwater: false,
  cameraUnderwater: false,
  waterTransitionPulse: null,
  waterFizzling: false,
  skidding: false,
  fuelCutoff: false,
  stalling: false,
  windKmh: 0,
  windDir: 0,
  radarLockProgress: 0,
  stageJettisonAvailable: false,
  groundSkimSeconds: 0,
  targetsDestroyed: 0,
  bossRemainingChunks: 2,
  bossTotalChunks: 2,
  craterCount: 0,
  projectedTargets: [],
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MissileGameEngine | null>(null);
  const showcaseTimeoutRef = useRef<number | null>(null);

  const [save, setSave] = useState<PlayerSave>(() => loadPlayerSave());
  const saveRef = useRef<PlayerSave>(save);

  const [launchState, setLaunchState] = useState<LaunchState>('MENU_IDLE');
  const [paused, setPaused] = useState(false);
  const [showcaseLocked, setShowcaseLocked] = useState(false);
  const [milestoneBanner, setMilestoneBanner] =
    useState<UpgradeMilestoneInfo | null>(null);
  const milestoneTimeoutRef = useRef<number | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [runResult, setRunResult] = useState<{
    summary: RunTelemetrySummary;
    payout: RunPayout;
  } | null>(null);

  const updateSave = useCallback((updater: (prev: PlayerSave) => PlayerSave) => {
    setSave((prev) => {
      const next = updater(prev);
      saveRef.current = next;
      savePlayerSave(next);
      engineRef.current?.syncSave(next);
      return next;
    });
  }, []);

  // Sync document.body.dataset.launchState & dataset.state accurately with strict Rule 2 machine
  useEffect(() => {
    document.body.dataset.launchState = launchState;
    if (launchState === 'POST_RUN' || runResult) {
      document.body.dataset.state = 'gameover';
    } else if (paused) {
      document.body.dataset.state = 'paused';
    } else if (
      launchState === 'READY_TO_AIM' ||
      launchState === 'SPOOLING_AIM' ||
      launchState === 'IN_FLIGHT'
    ) {
      document.body.dataset.state = 'playing';
    } else {
      document.body.dataset.state = 'title';
    }
  }, [launchState, paused, runResult]);

  // Mount Three.js WebGL Engine ONCE in isolated sibling div ref
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new MissileGameEngine(mount, saveRef.current, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onStateChange: (nextState, nextPaused) => {
        setLaunchState(nextState);
        setPaused(nextPaused);
      },
      onRunComplete: (summary) => {
        const current = saveRef.current;
        const level = getLevelById(current.currentLevelId);
        const payout = calculateRunPayout(current, level, summary);

        updateSave((prev) => {
          const prevBest = prev.bestDistanceByLevel[level.id] ?? 0;
          const prevBossDestroyed = prev.bossChunksDestroyedByLevel[level.id] ?? 0;
          const nextCleared =
            summary.levelCleared && !prev.clearedLevels.includes(level.id)
              ? [...prev.clearedLevels, level.id]
              : prev.clearedLevels;
          const nextHighest = summary.levelCleared
            ? Math.min(
                LEVEL_CATALOG.length,
                Math.max(prev.highestUnlockedLevelId, level.id + 1),
              )
            : prev.highestUnlockedLevelId;

          const prevDestroyedTargets =
            prev.destroyedTargetIdsByLevel[level.id] ?? [];
          const newlyDestroyedTargets = summary.destroyedTargetIds ?? [];
          const mergedDestroyedTargets =
            newlyDestroyedTargets.length > 0
              ? Array.from(
                  new Set([...prevDestroyedTargets, ...newlyDestroyedTargets]),
                )
              : prevDestroyedTargets;

          const prevCraters = prev.cratersByLevel[level.id] ?? [];
          const newlyAddedCraters = summary.newCraters ?? [];
          const mergedCraters =
            newlyAddedCraters.length > 0
              ? [...prevCraters, ...newlyAddedCraters].slice(-40)
              : prevCraters;

          return {
            ...prev,
            cash: prev.cash + payout.totalCash,
            cores: prev.cores + payout.totalCores,
            tickets: 0,
            runsCompleted: prev.runsCompleted + 1,
            overdriveCharges: Math.max(0, prev.overdriveCharges - 1),
            highestUnlockedLevelId: nextHighest,
            clearedLevels: nextCleared,
            bestDistanceByLevel: {
              ...prev.bestDistanceByLevel,
              [level.id]: Math.max(prevBest, summary.distanceMeters),
            },
            bossChunksDestroyedByLevel: {
              ...prev.bossChunksDestroyedByLevel,
              [level.id]: Math.max(
                prevBossDestroyed,
                summary.bossChunksDestroyedAfterRun,
              ),
            },
            destroyedTargetIdsByLevel: {
              ...prev.destroyedTargetIdsByLevel,
              [level.id]: mergedDestroyedTargets,
            },
            cratersByLevel: {
              ...prev.cratersByLevel,
              [level.id]: mergedCraters,
            },
          };
        });

        setRunResult({ summary, payout });
      },
    });

    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.enterReadyToAim();
    }

    return () => {
      if (showcaseTimeoutRef.current) {
        window.clearTimeout(showcaseTimeoutRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, [updateSave]);

  // Rule 2: Tapping TAP TO LAUNCH transitions exclusively from MENU_IDLE -> READY_TO_AIM
  const handleTapToLaunch = useCallback(() => {
    if (activeModal || showcaseLocked) return;
    soundEngine.unlock();
    setRunResult(null);
    engineRef.current?.enterReadyToAim();
  }, [activeModal, showcaseLocked]);

  // Global keyboard shortcuts (Escape/P to pause, Enter from MENU_IDLE -> READY_TO_AIM)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (activeModal) {
          setActiveModal(null);
          return;
        }
        if (launchState === 'IN_FLIGHT') {
          engineRef.current?.setPaused(!paused);
        } else if (launchState === 'READY_TO_AIM') {
          engineRef.current?.returnToMenuIdle();
        }
      } else if (e.code === 'Enter') {
        if (activeModal || showcaseLocked) return;
        if (launchState === 'POST_RUN' || runResult) {
          e.preventDefault();
          setRunResult(null);
          engineRef.current?.enterReadyToAim();
        } else if (launchState === 'MENU_IDLE') {
          e.preventDefault();
          handleTapToLaunch();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, launchState, paused, runResult, showcaseLocked, handleTapToLaunch]);

  // Rule 4 Upgrade Dock handler + 10-Tier 0.9s Showcase Spin trigger
  const handleUpgrade = (kind: 'shape' | 'fuel' | 'profit') => {
    if (showcaseLocked) return;
    soundEngine.unlock();

    const prev = saveRef.current;
    const levelIndex = Math.max(0, prev.currentLevelId - 1);
    const currentTier =
      kind === 'shape'
        ? prev.shapeTier
        : kind === 'fuel'
          ? prev.fuelTier
          : prev.profitTier;

    if (currentTier >= MAX_UPGRADE_TIER) return;
    const cost = getUpgradeCost(kind, currentTier, levelIndex);
    if (prev.cash < cost) return;

    const nextTier = currentTier + 1;
    const hitShowcaseMilestone = nextTier % 10 === 0;

    const nextSave: PlayerSave = {
      ...prev,
      cash: prev.cash - cost,
      shapeTier: kind === 'shape' ? nextTier : prev.shapeTier,
      fuelTier: kind === 'fuel' ? nextTier : prev.fuelTier,
      profitTier: kind === 'profit' ? nextTier : prev.profitTier,
      evolutionStage: hitShowcaseMilestone
        ? prev.evolutionStage + 1
        : prev.evolutionStage,
    };

    saveRef.current = nextSave;
    setSave(nextSave);
    savePlayerSave(nextSave);

    if (hitShowcaseMilestone) {
      const milestone = getUpgradeMilestoneLabel(kind, nextTier);
      if (milestone) {
        setMilestoneBanner(milestone);
        if (milestoneTimeoutRef.current) {
          window.clearTimeout(milestoneTimeoutRef.current);
        }
        milestoneTimeoutRef.current = window.setTimeout(() => {
          setMilestoneBanner(null);
        }, milestone.isNewMissile ? 2600 : 1800);
      }
      setShowcaseLocked(true);
      engineRef.current?.triggerShowcaseSpin(nextSave);
      if (showcaseTimeoutRef.current) {
        window.clearTimeout(showcaseTimeoutRef.current);
      }
      showcaseTimeoutRef.current = window.setTimeout(() => {
        setShowcaseLocked(false);
      }, 900);
    } else {
      soundEngine.playUpgradeBolt();
      engineRef.current?.syncSave(nextSave);
    }
  };

  // Tech Lab handlers
  const handleUnlockHardware = (id: ActiveHardwareId) => {
    soundEngine.unlock();
    const cost = getHardwareCoreCost(id);
    updateSave((prev) => {
      if (prev.unlockedHardware[id] || prev.cores < cost) return prev;
      soundEngine.playRewardFanfare();
      return {
        ...prev,
        cores: prev.cores - cost,
        unlockedHardware: { ...prev.unlockedHardware, [id]: true },
      };
    });
  };

  const handleUnlockModule = (id: PassiveModuleId) => {
    soundEngine.unlock();
    const spec = PASSIVE_MODULES.find((m) => m.id === id);
    if (!spec) return;
    updateSave((prev) => {
      if (prev.unlockedModules.includes(id) || prev.cores < spec.coreCost) {
        return prev;
      }
      soundEngine.playUpgradeBolt();
      const autoEquip =
        prev.equippedModules.length < 3
          ? [...prev.equippedModules, id]
          : prev.equippedModules;
      return {
        ...prev,
        cores: prev.cores - spec.coreCost,
        unlockedModules: [...prev.unlockedModules, id],
        equippedModules: autoEquip,
      };
    });
  };

  const handleToggleEquipModule = (id: PassiveModuleId) => {
    soundEngine.playTick(1.1);
    updateSave((prev) => {
      if (!prev.unlockedModules.includes(id)) return prev;
      const isEquipped = prev.equippedModules.includes(id);
      if (isEquipped) {
        return {
          ...prev,
          equippedModules: prev.equippedModules.filter((m) => m !== id),
        };
      }
      if (prev.equippedModules.length >= 3) {
        return {
          ...prev,
          equippedModules: [...prev.equippedModules.slice(1), id],
        };
      }
      return {
        ...prev,
        equippedModules: [...prev.equippedModules, id],
      };
    });
  };

  // Craft Hangar handler
  const handleUnlockOrSelectCraft = (craftId: string) => {
    soundEngine.unlock();
    const spec = CRAFT_CATALOG.find((c) => c.id === craftId);
    if (!spec) return;
    updateSave((prev) => {
      if (prev.unlockedCraftIds.includes(craftId)) {
        soundEngine.playUpgradeBolt();
        return { ...prev, selectedCraftId: craftId };
      }
      if (spec.costCurrency === 'cash') {
        if (prev.cash < spec.cost) return prev;
        soundEngine.playRewardFanfare();
        return {
          ...prev,
          cash: prev.cash - spec.cost,
          unlockedCraftIds: [...prev.unlockedCraftIds, craftId],
          selectedCraftId: craftId,
        };
      }
      if (prev.cores < spec.cost) return prev;
      soundEngine.playRewardFanfare();
      return {
        ...prev,
        cores: prev.cores - spec.cost,
        unlockedCraftIds: [...prev.unlockedCraftIds, craftId],
        selectedCraftId: craftId,
      };
    });
  };

  // Gem-only Supply Crate claim (strictly non-looping: costs Gems, returns modest Cash + rare part)
  const handleClaimCrate = (
    tierId: 'recon' | 'tactical' | 'apex',
    reward: CrateReward,
  ) => {
    const tier = CRATE_TIERS.find((t) => t.id === tierId);
    if (!tier) return;
    updateSave((prev) => {
      if (prev.cores < tier.gemCost) return prev;
      return {
        ...prev,
        cash: prev.cash + reward.cash,
        cores: prev.cores - tier.gemCost,
        shapeTier:
          reward.freeUpgrade === 'shape'
            ? Math.min(MAX_UPGRADE_TIER, prev.shapeTier + 1)
            : prev.shapeTier,
        fuelTier:
          reward.freeUpgrade === 'fuel'
            ? Math.min(MAX_UPGRADE_TIER, prev.fuelTier + 1)
            : prev.fuelTier,
        profitTier:
          reward.freeUpgrade === 'profit'
            ? Math.min(MAX_UPGRADE_TIER, prev.profitTier + 1)
            : prev.profitTier,
      };
    });
  };

  // Gem-only Tactical Spin Wheel claim (modest rewards, no cash farm)
  const handleClaimSpin = (segment: WheelSegment) => {
    updateSave((prev) => {
      if (prev.cores < WHEEL_SPIN_GEM_COST) return prev;
      let cash = prev.cash;
      let cores = prev.cores - WHEEL_SPIN_GEM_COST;
      let overdrive = prev.overdriveCharges;

      if (segment.rewardType === 'cash') cash += segment.amount;
      else if (segment.rewardType === 'gems') cores += segment.amount;
      else if (segment.rewardType === 'overdrive') overdrive += segment.amount;

      return { ...prev, cash, cores, overdriveCharges: overdrive };
    });
  };

  // Dedicated Gem-only Auxiliary Booster: separate +1 Gem commit (0/5 -> LV 1) & Gem upgrades
  const handleCommitBoosterGem = () => {
    soundEngine.unlock();
    updateSave((prev) => {
      const next = commitBoosterGem(prev);
      if (next === prev) return prev;
      if (next.boosterLevel >= 1 && prev.boosterLevel === 0) {
        soundEngine.playRewardFanfare();
      } else {
        soundEngine.playUpgradeBolt();
      }
      return next;
    });
  };

  const handleUpgradeBooster = () => {
    soundEngine.unlock();
    updateSave((prev) => {
      const next = upgradeBooster(prev);
      if (next === prev) return prev;
      soundEngine.playRewardFanfare();
      return next;
    });
  };

  const handleSettingsChange = (patch: Partial<PlayerSettings>) => {
    updateSave((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  // Rule 5: Advancing to another level resets tiers to 1 & overwrites cash to 8 * 3.2^levelIndex
  const handleSelectLevel = (levelId: number) => {
    if (levelId > save.highestUnlockedLevelId || levelId === save.currentLevelId) {
      return;
    }
    soundEngine.playTick(1.15);
    updateSave((prev) => advanceSaveToNextLevel(prev, levelId));
  };

  const isMenuIdle = launchState === 'MENU_IDLE' && !runResult;
  const isFlightOrAim =
    launchState === 'READY_TO_AIM' ||
    launchState === 'SPOOLING_AIM' ||
    launchState === 'IN_FLIGHT';

  return (
    <main className="relative h-dvh w-screen overflow-hidden select-none">
      {/* Isolated WebGL Canvas Container */}
      <div
        ref={canvasMountRef}
        data-testid="game-canvas"
        className="fixed inset-0 h-full w-full"
      />

      {/* Top Arcade HUD */}
      <TopHud
        save={save}
        isFlying={launchState === 'IN_FLIGHT'}
        liveDistanceMeters={hud.distanceMeters}
        onSelectLevel={handleSelectLevel}
        onOpenSettings={() => {
          soundEngine.unlock();
          setActiveModal('settings');
        }}
        onToggleMute={() => {
          soundEngine.unlock();
          handleSettingsChange({ muted: !save.settings.muted });
        }}
        onPause={() => engineRef.current?.setPaused(true)}
      />

      {/* 10-Tab Small Part Upgrade / 30-Level New Missile Evolution Banner */}
      {(milestoneBanner || showcaseLocked) && (
        <div
          data-testid="milestone-banner"
          className={`pointer-events-none fixed top-[17%] left-1/2 z-30 -translate-x-1/2 rounded-full border-2 border-b-4 px-4 py-1 text-center whitespace-nowrap ${
            milestoneBanner?.isNewMissile
              ? 'border-amber-950 bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 text-slate-950 shadow-[0_4px_18px_rgba(250,204,21,0.55)]'
              : 'border-sky-950 bg-gradient-to-b from-cyan-400 via-sky-500 to-blue-700 text-white shadow-[0_4px_16px_rgba(56,189,248,0.45)]'
          }`}
        >
          <span className="font-arcade arcade-shadow-sm text-xs tracking-wider">
            {milestoneBanner?.title ?? 'EVOLUTION MILESTONE!'}
          </span>
        </div>
      )}

      {/* MENU_IDLE: Rule 1 Exact Compact Viewport Budget (>=68% unobstructed center) */}
      {isMenuIdle && (
        <>
          {/* Left Side Badges: 54px x 46px, 18px icon, 9px font, 6px safe-area inset */}
          <div
            data-testid="left-badges"
            className="pointer-events-auto fixed top-[42%] z-20 flex -translate-y-1/2 flex-col gap-2"
            style={{ left: 'max(6px, env(safe-area-inset-left))' }}
          >
            <button
              type="button"
              data-testid="badge-crates"
              aria-label="Open Supply Crates"
              disabled={showcaseLocked}
              onClick={() => {
                soundEngine.unlock();
                setActiveModal('crates');
              }}
              className="relative flex h-[46px] w-[54px] flex-col items-center justify-center rounded-xl border-2 border-b-[4px] border-amber-950 bg-gradient-to-b from-amber-400 via-orange-500 to-orange-700 shadow-[0_3px_0_#7c2d12] active:translate-y-0.5"
            >
              <CrateIcon className="h-[18px] w-[18px]" />
              <span className="font-arcade arcade-shadow-sm mt-0.5 text-[9px] leading-none text-white">
                CRATES
              </span>
              {save.cores >= CRATE_TIERS[0].gemCost && (
                <span className="font-arcade absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-slate-950 bg-cyan-400 px-1 text-[9px] leading-none text-slate-950">
                  !
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="badge-wheel"
              aria-label="Open Tactical Spin Wheel"
              disabled={showcaseLocked}
              onClick={() => {
                soundEngine.unlock();
                setActiveModal('wheel');
              }}
              className="flex h-[46px] w-[54px] flex-col items-center justify-center rounded-xl border-2 border-b-[4px] border-purple-950 bg-gradient-to-b from-fuchsia-400 via-purple-600 to-indigo-800 shadow-[0_3px_0_#3b0764] active:translate-y-0.5"
            >
              <SpinWheelIcon className="h-[18px] w-[18px]" />
              <span className="font-arcade arcade-shadow-sm mt-0.5 text-[9px] leading-none text-white">
                WHEEL
              </span>
            </button>
          </div>

          {/* Right Side Badges: 54px x 46px, 18px icon, 9px font, 6px safe-area inset */}
          <div
            data-testid="right-badges"
            className="pointer-events-auto fixed top-[42%] z-20 flex -translate-y-1/2 flex-col gap-2"
            style={{ right: 'max(6px, env(safe-area-inset-right))' }}
          >
            <button
              type="button"
              data-testid="badge-techlab"
              aria-label="Open Tech Lab"
              disabled={showcaseLocked}
              onClick={() => {
                soundEngine.unlock();
                setActiveModal('techlab');
              }}
              className="flex h-[46px] w-[54px] flex-col items-center justify-center rounded-xl border-2 border-b-[4px] border-indigo-950 bg-gradient-to-b from-cyan-400 via-indigo-500 to-violet-700 shadow-[0_3px_0_#1e1b4b] active:translate-y-0.5"
            >
              <TechLabIcon className="h-[18px] w-[18px]" />
              <span className="font-arcade arcade-shadow-sm mt-0.5 text-[9px] leading-none text-white">
                TECH LAB
              </span>
            </button>

            <button
              type="button"
              data-testid="badge-hangar"
              aria-label="Open Aero Hangar"
              disabled={showcaseLocked}
              onClick={() => {
                soundEngine.unlock();
                setActiveModal('hangar');
              }}
              className="flex h-[46px] w-[54px] flex-col items-center justify-center rounded-xl border-2 border-b-[4px] border-sky-950 bg-gradient-to-b from-sky-400 via-blue-600 to-blue-800 shadow-[0_3px_0_#082f49] active:translate-y-0.5"
            >
              <HangarJetIcon className="h-[18px] w-[18px]" />
              <span className="font-arcade arcade-shadow-sm mt-0.5 text-[9px] leading-none text-white">
                HANGAR
              </span>
            </button>

            <button
              type="button"
              data-testid="badge-booster"
              aria-label="Open Auxiliary Gem Booster"
              disabled={showcaseLocked}
              onClick={() => {
                soundEngine.unlock();
                setActiveModal('booster');
              }}
              className="relative flex h-[46px] w-[54px] flex-col items-center justify-center rounded-xl border-2 border-b-[4px] border-indigo-950 bg-gradient-to-b from-cyan-400 via-violet-600 to-purple-900 shadow-[0_3px_0_#1e1b4b] active:translate-y-0.5"
            >
              <BoosterFlameIcon className="h-[18px] w-[18px]" />
              <span className="font-arcade arcade-shadow-sm mt-0.5 text-[9px] leading-none text-white">
                BOOSTER
              </span>
              <span className="font-arcade absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-slate-950 bg-cyan-300 px-1 text-[8px] leading-none text-slate-950">
                {save.boosterLevel >= 1
                  ? `L${save.boosterLevel}`
                  : `${save.boosterGemsCommitted}/${BOOSTER_UNLOCK_GEM_COST}`}
              </span>
              {((save.boosterLevel === 0 && save.cores >= 1) ||
                (save.boosterLevel >= 1 &&
                  getBoosterUpgradeCost(save.boosterLevel) !== null &&
                  save.cores >= (getBoosterUpgradeCost(save.boosterLevel) ?? 999))) && (
                <span className="absolute -bottom-1 -left-1 h-2.5 w-2.5 rounded-full border border-slate-950 bg-lime-400" />
              )}
            </button>
          </div>

          {/* Unified Bottom Launch Banner (<=40px, 62% width, 10px gap above dock) + 3-Card Dock (<=118px) */}
          <div
            className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-[10px]"
            style={{ paddingBottom: 'max(6px, env(safe-area-inset-bottom))' }}
          >
            <div className="flex flex-col items-center gap-1">
              {save.overdriveCharges > 0 && (
                <div className="font-arcade arcade-shadow-sm rounded-full border border-amber-950 bg-amber-400 px-2.5 py-0.5 text-[10px] leading-none text-slate-950">
                  +25% OVERDRIVE FUEL READY
                </div>
              )}
              <button
                type="button"
                data-testid="tap-to-launch"
                data-start="true"
                aria-label="Tap to Launch"
                disabled={showcaseLocked}
                onClick={handleTapToLaunch}
                className="animate-tap-banner pointer-events-auto flex h-[40px] max-h-[40px] w-[62vw] max-w-[380px] cursor-pointer items-center justify-center rounded-full border-2 border-b-[4px] border-amber-950 bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 shadow-[0_4px_0_#78350f,0_8px_18px_rgba(0,0,0,0.45)] active:translate-y-0.5"
              >
                <span className="font-arcade arcade-shadow text-[clamp(11px,3.2vw,14px)] tracking-wider text-white whitespace-nowrap">
                  &gt;&gt; TAP TO LAUNCH &lt;&lt;
                </span>
              </button>
            </div>

            <UpgradeDock
              save={save}
              disabled={showcaseLocked}
              onUpgrade={handleUpgrade}
            />
          </div>
        </>
      )}

      {/* Active Aiming (READY_TO_AIM / SPOOLING_AIM) & In-Flight HUD */}
      {isFlightOrAim && (
        <FlightHud
          hud={hud}
          precisionIgnitionUnlocked={save.unlockedHardware.precisionIgnition}
          onBackToMenu={() => engineRef.current?.returnToMenuIdle()}
          onTriggerJettison={() => engineRef.current?.activateStageJettison()}
          onSetBoostActive={(active) => engineRef.current?.setBoostActive(active)}
        />
      )}

      {/* Pause Modal */}
      {paused && launchState === 'IN_FLIGHT' && (
        <PauseModal
          onResume={() => engineRef.current?.setPaused(false)}
          onRestart={() => {
            // Rule 2: RESET transitions strictly to READY_TO_AIM, never IN_FLIGHT
            engineRef.current?.enterReadyToAim();
          }}
          onReturnToPad={() => engineRef.current?.returnToMenuIdle()}
        />
      )}

      {/* Post-Impact Run Summary Modal (POST_RUN) */}
      {runResult && (
        <RunSummaryModal
          summary={runResult.summary}
          payout={runResult.payout}
          bestDistanceMeters={
            save.bestDistanceByLevel[save.currentLevelId] ??
            runResult.summary.distanceMeters
          }
          hasNextLevel={save.currentLevelId < LEVEL_CATALOG.length}
          onReturnToPad={() => {
            setRunResult(null);
            engineRef.current?.returnToMenuIdle();
          }}
          onLaunchAgain={() => {
            // Rule 2: LAUNCH AGAIN transitions exclusively to READY_TO_AIM (never IN_FLIGHT!)
            setRunResult(null);
            engineRef.current?.enterReadyToAim();
          }}
          onNextLevel={() => {
            // Rule 5: Level-Advance Cash Reset Rule
            const nextId = Math.min(LEVEL_CATALOG.length, save.currentLevelId + 1);
            setRunResult(null);
            updateSave((prev) => advanceSaveToNextLevel(prev, nextId));
            engineRef.current?.returnToMenuIdle();
          }}
        />
      )}

      {/* Secondary Feature Modals */}
      {activeModal === 'techlab' && (
        <TechLabModal
          save={save}
          onUnlockHardware={handleUnlockHardware}
          onUnlockModule={handleUnlockModule}
          onToggleEquipModule={handleToggleEquipModule}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'hangar' && (
        <CraftHangarModal
          save={save}
          onUnlockOrSelectCraft={handleUnlockOrSelectCraft}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'booster' && (
        <BoosterModal
          save={save}
          onCommitGem={handleCommitBoosterGem}
          onUpgradeBooster={handleUpgradeBooster}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'crates' && (
        <SupplyCrateModal
          save={save}
          onClaimCrate={handleClaimCrate}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'wheel' && (
        <SpinWheelModal
          save={save}
          onClaimSpin={handleClaimSpin}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          settings={save.settings}
          onChange={handleSettingsChange}
          onResetProgress={() => {
            const fresh = createDefaultSave();
            updateSave(() => fresh);
            setRunResult(null);
            setActiveModal(null);
            engineRef.current?.returnToMenuIdle();
          }}
          onClose={() => setActiveModal(null)}
        />
      )}
    </main>
  );
}
