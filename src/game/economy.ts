import {
  ACTIVE_HARDWARE_SPECS,
  ActiveHardwareId,
  BOOSTER_UNLOCK_GEM_COST,
  BOOSTER_UPGRADE_GEM_COSTS,
  CRAFT_CATALOG,
  CRATE_TIERS,
  CraftSpec,
  EVENT_CONFIG,
  getBoosterSpec,
  LEVEL_CATALOG,
  LevelSpec,
  MAX_BOOSTER_LEVEL,
  MAX_UPGRADE_TIER,
  PASSIVE_MODULES,
  PassiveModuleId,
  UPGRADE_BASE_COSTS,
  WHEEL_SEGMENTS,
  WheelSegment,
} from './config';

export interface PlayerSettings {
  invertVertical: boolean;
  invertHorizontal: boolean;
  sensitivity: number;
  haptics: boolean;
  muted: boolean;
}

export interface SavedCrater {
  x: number;
  z: number;
  radius: number;
  depth: number;
}

export interface PlayerSave {
  cash: number;
  cores: number;
  tickets: number;
  shapeTier: number; // 1..60
  fuelTier: number; // 1..60
  profitTier: number; // 1..60
  boosterGemsCommitted: number; // 0..5 Gems committed toward unlocking Auxiliary Booster
  boosterLevel: number; // 0 = locked, 1..5 = unlocked & Gem-upgradeable
  evolutionStage: number; // increments at every tier % 10 === 0 milestone
  currentLevelId: number;
  highestUnlockedLevelId: number;
  bestDistanceByLevel: Record<number, number>;
  bossChunksDestroyedByLevel: Record<number, number>;
  destroyedTargetIdsByLevel: Record<number, string[]>;
  cratersByLevel: Record<number, SavedCrater[]>;
  clearedLevels: number[];
  selectedCraftId: string;
  unlockedCraftIds: string[];
  unlockedHardware: Record<ActiveHardwareId, boolean>;
  unlockedModules: PassiveModuleId[];
  equippedModules: PassiveModuleId[]; // max 3 slots
  runsCompleted: number;
  overdriveCharges: number; // +25% next-run fuel boost from wheel
  settings: PlayerSettings;
}

export const SAVE_STORAGE_KEY = 'missile_aero_evolve_save_v2';

export function createDefaultSave(): PlayerSave {
  return {
    cash: 0,
    cores: 0, // Gems (unified premium currency)
    tickets: 0, // Legacy field migrated into Gems (cores) on load
    shapeTier: 1,
    fuelTier: 1,
    profitTier: 1,
    boosterGemsCommitted: 0,
    boosterLevel: 0,
    evolutionStage: 0,
    currentLevelId: 1,
    highestUnlockedLevelId: 1,
    bestDistanceByLevel: {},
    bossChunksDestroyedByLevel: {},
    destroyedTargetIdsByLevel: {},
    cratersByLevel: {},
    clearedLevels: [],
    selectedCraftId: 'mk1-rocket',
    unlockedCraftIds: ['mk1-rocket'],
    unlockedHardware: {
      precisionIgnition: false,
      stageJettison: false,
      hydroDive: false,
    },
    unlockedModules: [],
    equippedModules: [],
    runsCompleted: 0,
    overdriveCharges: 0,
    settings: {
      invertVertical: true,
      invertHorizontal: false,
      sensitivity: 1.0,
      haptics: true,
      muted: false,
    },
  };
}

/**
 * Returns the steep Gem cost to upgrade an unlocked Auxiliary Booster to the next level,
 * or null if locked or already at MAX_BOOSTER_LEVEL.
 */
export function getBoosterUpgradeCost(boosterLevel: number): number | null {
  if (boosterLevel < 1 || boosterLevel >= MAX_BOOSTER_LEVEL) return null;
  return BOOSTER_UPGRADE_GEM_COSTS[boosterLevel] ?? null;
}

/**
 * Separate Gem-commit action for Auxiliary Booster: commits 1 Gem at a time toward the 5-Gem
 * initial unlock threshold. Reaching 5/5 automatically unlocks LV 1 Booster!
 */
export function commitBoosterGem(save: PlayerSave): PlayerSave {
  if (save.boosterLevel >= 1 || save.cores < 1) return save;
  const nextCommitted = Math.min(
    BOOSTER_UNLOCK_GEM_COST,
    save.boosterGemsCommitted + 1,
  );
  const unlockedNow = nextCommitted >= BOOSTER_UNLOCK_GEM_COST;
  return {
    ...save,
    cores: save.cores - 1,
    boosterGemsCommitted: nextCommitted,
    boosterLevel: unlockedNow ? 1 : 0,
  };
}

/**
 * Gem-only upgrade for an already-unlocked Auxiliary Booster (LV 1 -> LV 5).
 */
export function upgradeBooster(save: PlayerSave): PlayerSave {
  const cost = getBoosterUpgradeCost(save.boosterLevel);
  if (cost === null || save.cores < cost) return save;
  return {
    ...save,
    cores: save.cores - cost,
    boosterLevel: Math.min(MAX_BOOSTER_LEVEL, save.boosterLevel + 1),
  };
}

/**
 * Rule 4: levelScale = Math.pow(3.2, levelIndex)
 * (where levelIndex = levelId - 1, 0-indexed).
 */
export function getLevelScale(levelIndex: number): number {
  return Math.pow(3.2, Math.max(0, levelIndex));
}

/**
 * Rule 4 exact micro-economy formula:
 * upgradeCost(tier) = Math.floor(baseCost * levelScale * Math.pow(1.21, tier - 1))
 * baseCost = 8 for Craft/Fuel, 10 for Profit.
 */
export function getUpgradeCost(
  kind: 'shape' | 'fuel' | 'profit',
  tier: number,
  levelIndex = 0,
): number {
  const base = UPGRADE_BASE_COSTS[kind];
  const levelScale = getLevelScale(levelIndex);
  return Math.floor(base * levelScale * Math.pow(1.21, Math.max(0, tier - 1)));
}

export interface UpgradeMilestoneInfo {
  title: string;
  isNewMissile: boolean;
}

/**
 * Returns the 10-tab small part upgrade or 30-level new missile chassis evolution banner
 * when nextTier completes a full 10-slot increment cycle.
 */
export function getUpgradeMilestoneLabel(
  kind: 'shape' | 'fuel' | 'profit',
  nextTier: number,
): UpgradeMilestoneInfo | null {
  if (nextTier < 10 || nextTier % 10 !== 0) return null;
  if (kind === 'shape') {
    if (nextTier === 10) return { title: 'PART UPGRADE · AERO NOSECONE', isNewMissile: false };
    if (nextTier === 20) return { title: 'PART UPGRADE · TAIL STABILIZERS', isNewMissile: false };
    if (nextTier === 30) return { title: 'NEW MISSILE · MK-II CRUISE EVOLVED!', isNewMissile: true };
    if (nextTier === 40) return { title: 'PART UPGRADE · VECTOR CANARDS', isNewMissile: false };
    if (nextTier === 50) return { title: 'PART UPGRADE · RAMJET INTAKES', isNewMissile: false };
    return { title: 'NEW MISSILE · MK-III APEX EVOLVED!', isNewMissile: true };
  }
  if (kind === 'fuel') {
    if (nextTier % 30 === 0) return { title: 'NEW ENGINE · TWIN BOOSTER CORE!', isNewMissile: true };
    return { title: 'FUEL PART · PRESSURIZED PODS', isNewMissile: false };
  }
  return { title: 'PROFIT MILESTONE · BOUNTY BOOST!', isNewMissile: false };
}

/**
 * Rule 5: Multi-Chunk Boss count N = Math.min(2 + levelIndex, 6)
 */
export function getBossChunkCount(levelIndex: number): number {
  return Math.min(2 + Math.max(0, levelIndex), 6);
}

/**
 * Rule 5: Level-Advance Cash Reset Rule.
 * Preserves Gems, Booster progress, and all Tech Lab hardware/modules/crafts;
 * resets craftTier=1, fuelTier=1, profitTier=1;
 * overwrites cash = Math.floor(8 * Math.pow(3.2, nextLevelIndex)).
 */
export function advanceSaveToNextLevel(
  save: PlayerSave,
  nextLevelId: number,
): PlayerSave {
  const clampedId = Math.max(1, Math.min(LEVEL_CATALOG.length, nextLevelId));
  const nextLevelIndex = clampedId - 1;
  return {
    ...save,
    currentLevelId: clampedId,
    highestUnlockedLevelId: Math.max(save.highestUnlockedLevelId, clampedId),
    shapeTier: 1,
    fuelTier: 1,
    profitTier: 1,
    cash: Math.floor(8 * Math.pow(3.2, nextLevelIndex)),
  };
}

export function getHardwareCoreCost(id: ActiveHardwareId): number {
  const spec = ACTIVE_HARDWARE_SPECS.find((h) => h.id === id);
  if (!spec) return 10;
  return Math.floor(spec.baseCoreCost * Math.pow(1.32, spec.tierIndex));
}

export function getCraftById(id: string): CraftSpec {
  return CRAFT_CATALOG.find((c) => c.id === id) ?? CRAFT_CATALOG[0];
}

export function getLevelById(id: number): LevelSpec {
  return LEVEL_CATALOG.find((l) => l.id === id) ?? LEVEL_CATALOG[0];
}

export interface DerivedFlightStats {
  thrust: number;
  fuelSeconds: number;
  mass: number;
  dragCoeff: number;
  liftCoeff: number;
  turnRate: number;
  glideRatio: number;
  glideEfficiency: number; // 0.06 (bare starter tube) -> ~0.88 (upgraded winged glider)
  handlingCrispness: number; // 0.18 (clunky starter) -> ~0.82 (upgraded, still weighted)
  motorWobble: number; // 1.0 (raw sputtering starter) -> ~0.24 (refined thruster)
  stallResilience: number; // 0.18 (easy to stall) -> ~0.76 (better aero tolerance)
  radarLockRateMultiplier: number;
  skimCashMultiplier: number;
  targetCashMultiplier: number;
  canHydroDive: boolean;
  boosterChargeSeconds: number;
  boosterThrust: number;
  boosterWobble: number;
}

/**
 * Controlled, weighty speed progression across tiers 1..60:
 * - At tier = 1: fuelBurnTime = 2.2s, peak speed ~105 km/h, landing 85m-130m.
 * - Mid-game (e.g. Craft L18 / Fuel L9) stays deliberately slower & controllable (~135-175 km/h)
 *   rather than runaway supersonic speed; distance is earned via pressurized fuel pods,
 *   wing gliding, fuel conservation, and hard-earned Gem boosters.
 */
export function computeFlightStats(
  save: Pick<
    PlayerSave,
    | 'selectedCraftId'
    | 'shapeTier'
    | 'fuelTier'
    | 'equippedModules'
    | 'unlockedHardware'
    | 'overdriveCharges'
  > & { boosterLevel?: number },
): DerivedFlightStats {
  const craft = getCraftById(save.selectedCraftId);
  const shape = Math.max(1, Math.min(save.shapeTier, MAX_UPGRADE_TIER));
  const fuel = Math.max(1, Math.min(save.fuelTier, MAX_UPGRADE_TIER));

  const has = (m: PassiveModuleId) => save.equippedModules.includes(m);

  // Physical milestone unlocks at tiers 10, 20, 30+ (nosecone, fins, delta wings / fuel pods)
  const shapeMilestones = Math.floor(shape / 10);
  const fuelMilestones = Math.floor(fuel / 10);

  // Longer fuel capacity through upgrades + 10-tab Pressurized Fuel Pods (distance via endurance & glide, not frantic speed!)
  const fuelBurnFactor = Math.pow(1.033, fuel - 1);
  const fuelPodMult =
    1 +
    Math.min(4, fuelMilestones) * 0.72 +
    (fuelMilestones >= 3 ? 5.5 : 0);
  const overdriveMult = save.overdriveCharges > 0 ? 1.25 : 1.0;
  const fuelSeconds = craft.baseFuel * fuelBurnFactor * fuelPodMult * overdriveMult;

  // Very tiny, gradual per-level thrust & aero improvements so flight stays slower, smoother, and controllable
  let thrust =
    craft.baseThrust *
    Math.pow(1.007, fuel - 1) *
    (1 + Math.min(4, fuelMilestones) * 0.075);

  // Realistic propellant tank mass balanced by shape/wings
  const mass =
    craft.baseMass + (fuel - 1) * 0.015 - (shape - 1) * 0.003;

  let dragCoeff =
    (craft.baseDrag / Math.pow(1.008, shape - 1)) *
    Math.pow(0.885, Math.min(4, shapeMilestones));
  let liftCoeff =
    craft.baseLift *
    Math.pow(1.030, shape - 1) *
    (1 + Math.min(4, shapeMilestones) * 0.78);
  let turnRate = craft.baseTurnRate * 0.86 * Math.pow(1.012, shape - 1);

  // Clunkiness progression: raw & sluggish early on, improves in tiny gradual amounts with upgrades
  const craftTierBonus =
    craft.archetype === 'rocket'
      ? 0
      : craft.archetype === 'ballistic'
        ? 0.06
        : craft.archetype === 'fighter'
          ? 0.13
          : craft.archetype === 'delta'
            ? 0.18
            : 0.22;
  const shapeProgress = Math.min(1, (shape - 1) / 38);
  let handlingCrispness = Math.min(
    0.78,
    0.16 + shapeProgress * 0.42 + Math.min(3, shapeMilestones) * 0.04 + craftTierBonus,
  );
  let motorWobble = Math.max(
    0.18,
    0.92 - shapeProgress * 0.44 - Math.min(3, fuelMilestones) * 0.065 - craftTierBonus * 0.8,
  );
  let stallResilience = Math.min(
    0.82,
    0.22 + shapeProgress * 0.36 + Math.min(3, shapeMilestones) * 0.045 + craftTierBonus * 0.65,
  );
  // Post-fuel gliding efficiency grows steadily with Craft parts (L10/L20) & New Winged Missile (L30+)
  let glideEfficiency = Math.min(
    0.90,
    0.10 + shapeProgress * 0.46 + Math.min(4, shapeMilestones) * 0.09 + craftTierBonus * 0.8,
  );

  if (has('carbonAirframe')) {
    dragCoeff *= 0.88;
    liftCoeff *= 1.12;
    stallResilience = Math.min(0.84, stallResilience + 0.08);
    glideEfficiency = Math.min(0.92, glideEfficiency + 0.1);
  }
  if (has('solidBooster')) {
    thrust *= 1.14;
    motorWobble = Math.min(1.15, motorWobble + 0.08); // extra thrust kicks harder!
  }
  if (has('gyroServos')) {
    turnRate *= 1.22;
    handlingCrispness = Math.min(0.86, handlingCrispness + 0.14);
    motorWobble = Math.max(0.18, motorWobble * 0.82);
  }

  const radarLockRateMultiplier = has('stealthCoating') ? 0.6 : 1.0;
  const skimCashMultiplier = has('skimHarvester') ? 1.45 : 1.0;
  const targetCashMultiplier = has('warheadPayload') ? 1.4 : 1.0;

  const glideRatio = Number(
    (liftCoeff / Math.max(0.0001, dragCoeff)).toFixed(2),
  );
  const boosterSpec = getBoosterSpec(save.boosterLevel ?? 0);

  return {
    thrust,
    fuelSeconds,
    mass: Math.max(0.82, mass),
    dragCoeff,
    liftCoeff,
    turnRate,
    glideRatio,
    glideEfficiency,
    handlingCrispness,
    motorWobble,
    stallResilience,
    radarLockRateMultiplier,
    skimCashMultiplier,
    targetCashMultiplier,
    canHydroDive: Boolean(save.unlockedHardware.hydroDive || craft.canDiveBonus),
    boosterChargeSeconds: boosterSpec.chargeSeconds,
    boosterThrust: boosterSpec.thrust,
    boosterWobble: boosterSpec.wobble,
  };
}

export interface RunTelemetrySummary {
  distanceMeters: number;
  levelDistanceMeters: number;
  peakSpeedKmh: number;
  groundSkimSeconds: number;
  targetsDestroyed: number;
  bullseyes: number;
  bossChunkDestroyed: boolean;
  bossTotalChunks: number;
  bossChunksDestroyedAfterRun: number;
  bossFullyDemolishedThisRun: boolean;
  levelCleared: boolean;
  isFirstClear: boolean;
  radarEvadedCount: number;
  precisionBonusPct: number;
  impactKind: 'target' | 'bullseye' | 'boss' | 'finish' | 'ground' | 'water';
  destroyedTargetIds?: string[];
  newCraters?: SavedCrater[];
}

export interface RunPayout {
  distanceCash: number;
  skimCash: number;
  targetCash: number;
  bossCash: number;
  clearCash: number;
  totalCash: number;
  clearCores: number;
  bossCores: number;
  demolitionJackpotCores: number;
  bullseyeCores: number;
  bountyCores: number;
  milestoneGems: number;
  totalCores: number;
}

export function calculateRunPayout(
  save: PlayerSave,
  level: LevelSpec,
  summary: RunTelemetrySummary,
): RunPayout {
  const levelIndex = Math.max(0, level.id - 1);
  const levelScale = getLevelScale(levelIndex);
  // Rule 4: Profit increases payout by +3.5% per tier
  const profitMult =
    Math.pow(1.035, Math.max(0, save.profitTier - 1)) * EVENT_CONFIG.cashMultiplier;
  const stats = computeFlightStats(save);

  // Scaled distance payout so even short 85m-130m starter runs earn ~10-16$ for Tier 1 upgrades ($8/$10)
  const distanceCash = Math.round(
    summary.distanceMeters * 0.115 * levelScale * profitMult,
  );
  const skimCash = Math.round(
    summary.groundSkimSeconds *
      2.5 *
      levelScale *
      profitMult *
      stats.skimCashMultiplier,
  );
  const targetCash = Math.round(
    (summary.targetsDestroyed * 16 + summary.bullseyes * 24) *
      levelScale *
      profitMult *
      stats.targetCashMultiplier,
  );

  // Rule 5: Boss chunk hit pays Math.floor(25 * levelScale) Cash + 1 + Math.floor(levelIndex / 2) Tech Cores
  const bossCash = summary.bossChunkDestroyed
    ? Math.floor(25 * levelScale)
    : 0;
  const clearCash = summary.levelCleared
    ? Math.floor(60 * levelScale * profitMult)
    : 0;

  const totalCash = Math.max(
    Math.ceil(8 * levelScale * 0.9),
    distanceCash + skimCash + targetCash + bossCash + clearCash,
  );

  // Tech Cores: Level Clear + Boss Chunk + 3x Full-Demolition Jackpot + Bullseyes + Bounties
  const baseBossCores = 1 + Math.floor(levelIndex / 2);
  const bossCores = summary.bossChunkDestroyed ? baseBossCores : 0;
  const demolitionJackpotCores = summary.bossFullyDemolishedThisRun
    ? baseBossCores * 3
    : 0;

  const clearCores = summary.levelCleared
    ? summary.isFirstClear
      ? level.clearCoreReward + EVENT_CONFIG.coreBonusOnClear
      : Math.max(2, Math.floor(level.clearCoreReward * 0.45))
    : 0;
  const bullseyeCores = summary.bullseyes * EVENT_CONFIG.bullseyeCoreReward;
  const bountyCores =
    (summary.groundSkimSeconds >= 6 ? 1 : 0) +
    (summary.radarEvadedCount >= 2 ? 1 : 0) +
    (summary.precisionBonusPct >= 20 ? 1 : 0);

  const nextRuns = save.runsCompleted + 1;
  const milestoneGems =
    nextRuns % EVENT_CONFIG.runsPerFreeGem === 0 ? 1 : 0;

  const totalCores =
    clearCores +
    bossCores +
    demolitionJackpotCores +
    bullseyeCores +
    bountyCores +
    milestoneGems;

  return {
    distanceCash,
    skimCash,
    targetCash,
    bossCash,
    clearCash,
    totalCash,
    clearCores,
    bossCores,
    demolitionJackpotCores,
    bullseyeCores,
    bountyCores,
    milestoneGems,
    totalCores,
  };
}

export interface CrateReward {
  cash: number;
  cores: number; // Always 0 so crates can never self-fund or loop infinitely
  freeUpgrade?: 'shape' | 'fuel' | 'profit';
}

export function rollCrateReward(
  tierId: 'recon' | 'tactical' | 'apex',
  rng: () => number = Math.random,
  levelIndex = 0,
): CrateReward {
  const tier = CRATE_TIERS.find((t) => t.id === tierId) ?? CRATE_TIERS[0];
  const scale = Math.max(1, getLevelScale(levelIndex) * 0.35);
  const cash = Math.round(
    (tier.cashRange[0] + rng() * (tier.cashRange[1] - tier.cashRange[0])) *
      scale,
  );

  let freeUpgrade: 'shape' | 'fuel' | 'profit' | undefined;
  if (rng() < tier.freeUpgradeChance) {
    const kinds: Array<'shape' | 'fuel' | 'profit'> = ['shape', 'fuel', 'profit'];
    freeUpgrade = kinds[Math.floor(rng() * kinds.length) % kinds.length];
  }
  return { cash, cores: 0, freeUpgrade };
}

export function rollSpinWheel(
  rng: () => number = Math.random,
): { index: number; segment: WheelSegment } {
  const index = Math.floor(rng() * WHEEL_SEGMENTS.length) % WHEEL_SEGMENTS.length;
  return { index, segment: WHEEL_SEGMENTS[index] };
}

export function loadPlayerSave(): PlayerSave {
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<PlayerSave>;
    const defaults = createDefaultSave();
    const migratedGems =
      (parsed.cores ?? 0) + Math.max(0, parsed.tickets ?? 0);
    return {
      ...defaults,
      ...parsed,
      cores: migratedGems,
      tickets: 0,
      shapeTier: Math.max(1, Math.min(MAX_UPGRADE_TIER, parsed.shapeTier ?? 1)),
      fuelTier: Math.max(1, Math.min(MAX_UPGRADE_TIER, parsed.fuelTier ?? 1)),
      profitTier: Math.max(1, Math.min(MAX_UPGRADE_TIER, parsed.profitTier ?? 1)),
      boosterGemsCommitted: Math.max(
        0,
        Math.min(BOOSTER_UNLOCK_GEM_COST, parsed.boosterGemsCommitted ?? 0),
      ),
      boosterLevel: Math.max(
        0,
        Math.min(MAX_BOOSTER_LEVEL, parsed.boosterLevel ?? 0),
      ),
      unlockedHardware: {
        ...defaults.unlockedHardware,
        ...(parsed.unlockedHardware ?? {}),
      },
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
      },
      bestDistanceByLevel: {
        ...defaults.bestDistanceByLevel,
        ...(parsed.bestDistanceByLevel ?? {}),
      },
      bossChunksDestroyedByLevel: {
        ...defaults.bossChunksDestroyedByLevel,
        ...(parsed.bossChunksDestroyedByLevel ?? {}),
      },
      destroyedTargetIdsByLevel: {
        ...defaults.destroyedTargetIdsByLevel,
        ...(parsed.destroyedTargetIdsByLevel ?? {}),
      },
      cratersByLevel: {
        ...defaults.cratersByLevel,
        ...(parsed.cratersByLevel ?? {}),
      },
      unlockedCraftIds:
        Array.isArray(parsed.unlockedCraftIds) &&
        parsed.unlockedCraftIds.length > 0
          ? parsed.unlockedCraftIds
          : defaults.unlockedCraftIds,
      unlockedModules: Array.isArray(parsed.unlockedModules)
        ? parsed.unlockedModules.filter((id): id is PassiveModuleId =>
            PASSIVE_MODULES.some((m) => m.id === id),
          )
        : [],
      equippedModules: Array.isArray(parsed.equippedModules)
        ? parsed.equippedModules
            .filter((id): id is PassiveModuleId =>
              PASSIVE_MODULES.some((m) => m.id === id),
            )
            .slice(0, 3)
        : [],
      clearedLevels: Array.isArray(parsed.clearedLevels)
        ? parsed.clearedLevels
        : [],
    };
  } catch {
    return createDefaultSave();
  }
}

export function savePlayerSave(save: PlayerSave): void {
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage errors
  }
}
