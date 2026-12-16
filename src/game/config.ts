// Skinnable top-level configuration architecture for Missile & Aero Evolve

export type BiomeId =
  | 'tropical'
  | 'desert'
  | 'mountain'
  | 'naval'
  | 'arctic'
  | 'sky';

export type LauncherType =
  | 'humvee'
  | 'tel'
  | 'silo'
  | 'warship'
  | 'submarine'
  | 'skycarrier';

export type CraftArchetype =
  | 'rocket'
  | 'ballistic'
  | 'fighter'
  | 'delta'
  | 'scramjet';

export interface BiomePalette {
  id: BiomeId;
  label: string;
  pillBg: string;
  pillBorder: string;
  skyZenith: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  hemiSky: string;
  hemiGround: string;
  waterShallow: string;
  waterDeep: string;
  terrainLow: string;
  terrainMid: string;
  terrainHigh: string;
  terrainPeak: string;
  cloudTint: string;
  hasWater: boolean;
  isSkyLevel?: boolean;
  isUnderwaterStart?: boolean;
}

export const THEME_CONFIG: {
  brandTitle: string;
  accentCash: string;
  accentCore: string;
  accentDanger: string;
  biomes: Record<BiomeId, BiomePalette>;
} = {
  brandTitle: 'MISSILE & AERO EVOLVE',
  accentCash: '#22c55e',
  accentCore: '#22d3ee',
  accentDanger: '#ef4444',
  biomes: {
    tropical: {
      id: 'tropical',
      label: 'TROPICAL',
      pillBg: '#0ea5e9',
      pillBorder: '#0369a1',
      skyZenith: '#1458a6',
      skyHorizon: '#f8b96d',
      fogColor: '#efc48c',
      fogDensity: 0.00028,
      sunColor: '#ffe0a8',
      hemiSky: '#7dd3fc',
      hemiGround: '#4d7c3f',
      waterShallow: '#14b8a6',
      waterDeep: '#0c3b6e',
      terrainLow: '#e8cfa0',
      terrainMid: '#3a9d4a',
      terrainHigh: '#276b37',
      terrainPeak: '#7b7467',
      cloudTint: '#fff5e4',
      hasWater: true,
    },
    desert: {
      id: 'desert',
      label: 'CANYON',
      pillBg: '#f97316',
      pillBorder: '#c2410c',
      skyZenith: '#1e4b8f',
      skyHorizon: '#f5a155',
      fogColor: '#e8a66a',
      fogDensity: 0.00031,
      sunColor: '#ffd494',
      hemiSky: '#93c5fd',
      hemiGround: '#a1572d',
      waterShallow: '#2d8a8a',
      waterDeep: '#1b4965',
      terrainLow: '#e2b578',
      terrainMid: '#c8733c',
      terrainHigh: '#984725',
      terrainPeak: '#6b3421',
      cloudTint: '#ffe8c9',
      hasWater: false,
    },
    mountain: {
      id: 'mountain',
      label: 'SILO PEAK',
      pillBg: '#6366f1',
      pillBorder: '#4338ca',
      skyZenith: '#13326b',
      skyHorizon: '#e8b382',
      fogColor: '#cfa992',
      fogDensity: 0.00027,
      sunColor: '#ffdfb0',
      hemiSky: '#93c5fd',
      hemiGround: '#4a5568',
      waterShallow: '#1f6f8b',
      waterDeep: '#102e4a',
      terrainLow: '#4f7a44',
      terrainMid: '#68737d',
      terrainHigh: '#525b66',
      terrainPeak: '#eef4fa',
      cloudTint: '#f8fafc',
      hasWater: false,
    },
    naval: {
      id: 'naval',
      label: 'BLOCKADE',
      pillBg: '#0284c7',
      pillBorder: '#075985',
      skyZenith: '#103b78',
      skyHorizon: '#f2b179',
      fogColor: '#dfba98',
      fogDensity: 0.00025,
      sunColor: '#ffe2ad',
      hemiSky: '#60a5fa',
      hemiGround: '#1e3a5f',
      waterShallow: '#0e7490',
      waterDeep: '#092447',
      terrainLow: '#c2b280',
      terrainMid: '#586958',
      terrainHigh: '#475569',
      terrainPeak: '#64748b',
      cloudTint: '#fff0db',
      hasWater: true,
    },
    arctic: {
      id: 'arctic',
      label: 'ARCTIC SUB',
      pillBg: '#06b6d4',
      pillBorder: '#0e7490',
      skyZenith: '#0f2d5e',
      skyHorizon: '#9be7f5',
      fogColor: '#a6dce8',
      fogDensity: 0.00029,
      sunColor: '#e0f7ff',
      hemiSky: '#bae6fd',
      hemiGround: '#2a5670',
      waterShallow: '#0891b2',
      waterDeep: '#062845',
      terrainLow: '#b8e1f0',
      terrainMid: '#d8f1fa',
      terrainHigh: '#8cb6cc',
      terrainPeak: '#ffffff',
      cloudTint: '#f0f9ff',
      hasWater: true,
      isUnderwaterStart: true,
    },
    sky: {
      id: 'sky',
      label: 'STRATOSPHERE',
      pillBg: '#8b5cf6',
      pillBorder: '#6d28d9',
      skyZenith: '#091a4a',
      skyHorizon: '#fb923c',
      fogColor: '#d98f64',
      fogDensity: 0.00021,
      sunColor: '#ffcf87',
      hemiSky: '#93c5fd',
      hemiGround: '#f59e0b',
      waterShallow: '#f8fafc',
      waterDeep: '#cbd5e1',
      terrainLow: '#f1f5f9',
      terrainMid: '#e2e8f0',
      terrainHigh: '#94a3b8',
      terrainPeak: '#ffffff',
      cloudTint: '#fff7ed',
      hasWater: false,
      isSkyLevel: true,
    },
  },
};

export const EVENT_CONFIG = {
  activeEventName: 'GOLDEN HOUR BOUNTY',
  cashMultiplier: 1.0,
  coreBonusOnClear: 0,
  runsPerFreeGem: 5,
  groundSkimAltitudeThreshold: 22,
  groundSkimCashPerSecond: 18,
  bullseyeRadiusMeters: 24,
  bullseyeCoreReward: 1,
};

export interface CraftSpec {
  id: string;
  name: string;
  archetype: CraftArchetype;
  role: string;
  costCurrency: 'cash' | 'cores';
  cost: number;
  baseThrust: number;
  baseFuel: number;
  baseMass: number;
  baseDrag: number;
  baseLift: number;
  baseTurnRate: number;
  bodyColor: string;
  accentColor: string;
  noseColor: string;
  canDiveBonus?: boolean;
}

export const LIVERY_TIERS = [
  { name: 'STANDARD', body: '#d7ddd3', accent: '#ef4444', stripe: '#f59e0b' },
  { name: 'COBALT STRIKE', body: '#cbd5e1', accent: '#0284c7', stripe: '#38bdf8' },
  { name: 'APEX GOLD', body: '#334155', accent: '#f59e0b', stripe: '#fde047' },
  { name: 'HYPER PLASMA', body: '#1e1b4b', accent: '#a855f7', stripe: '#22d3ee' },
] as const;

export const CRAFT_CATALOG: CraftSpec[] = [
  {
    id: 'mk1-rocket',
    name: 'MK-1 STINGER',
    archetype: 'rocket',
    role: 'Starter tactical rocket',
    costCurrency: 'cash',
    cost: 0,
    baseThrust: 30.6,
    baseFuel: 2.2,
    baseMass: 1.04,
    baseDrag: 0.0078,
    baseLift: 0.0021,
    baseTurnRate: 1.18,
    bodyColor: '#d7ddd3',
    accentColor: '#d93829',
    noseColor: '#ef4444',
  },
  {
    id: 'ballistic-viper',
    name: 'VIPER CRUISE',
    archetype: 'ballistic',
    role: 'Heavy thrust · Long burn',
    costCurrency: 'cash',
    cost: 1200,
    baseThrust: 38,
    baseFuel: 2.45,
    baseMass: 1.04,
    baseDrag: 0.0032,
    baseLift: 0.0018,
    baseTurnRate: 1.65,
    bodyColor: '#566454',
    accentColor: '#f59e0b',
    noseColor: '#f97316',
  },
  {
    id: 'aero-falcon',
    name: 'AERO FALCON',
    archetype: 'fighter',
    role: 'Swept-wing jet · High lift',
    costCurrency: 'cores',
    cost: 12,
    baseThrust: 44,
    baseFuel: 2.7,
    baseMass: 1.02,
    baseDrag: 0.0026,
    baseLift: 0.0024,
    baseTurnRate: 2.05,
    bodyColor: '#3b82f6',
    accentColor: '#facc15',
    noseColor: '#e2e8f0',
  },
  {
    id: 'delta-wraith',
    name: 'DELTA WRAITH',
    archetype: 'delta',
    role: 'Stealth glider · Ultra L/D',
    costCurrency: 'cores',
    cost: 28,
    baseThrust: 50,
    baseFuel: 2.95,
    baseMass: 0.98,
    baseDrag: 0.0021,
    baseLift: 0.0031,
    baseTurnRate: 2.35,
    bodyColor: '#334155',
    accentColor: '#22d3ee',
    noseColor: '#0ea5e9',
    canDiveBonus: true,
  },
  {
    id: 'scram-valkyrie',
    name: 'VALKYRIE MACH-6',
    archetype: 'scramjet',
    role: 'Hypersonic scramjet apex',
    costCurrency: 'cores',
    cost: 55,
    baseThrust: 58,
    baseFuel: 3.25,
    baseMass: 1.02,
    baseDrag: 0.00165,
    baseLift: 0.0038,
    baseTurnRate: 2.55,
    bodyColor: '#f8fafc',
    accentColor: '#a855f7',
    noseColor: '#ec4899',
    canDiveBonus: true,
  },
];

export interface LevelSpec {
  id: number;
  name: string;
  biome: BiomeId;
  secondaryBiome?: BiomeId; // Optional mixed-terrain transition downrange!
  launcher: LauncherType;
  distanceMeters: number;
  launchPitchDeg: number; // e.g. 34° Humvee, 90° Silo straight-up
  launchAltitude: number; // negative for submarine, high for sky carrier
  windResistance: number; // aerodynamic difficulty multiplier
  radarCount: number;
  targetCount: number;
  cashPerMeterBase: number;
  clearCoreReward: number;
  clearCashBonus: number;
  seed: number;
}

export const LEVEL_CATALOG: LevelSpec[] = [
  {
    id: 1,
    name: 'CORAL ATOLL',
    biome: 'tropical',
    secondaryBiome: 'desert',
    launcher: 'humvee',
    distanceMeters: 5000,
    launchPitchDeg: 34,
    launchAltitude: 8,
    windResistance: 1.0,
    radarCount: 2,
    targetCount: 7,
    cashPerMeterBase: 0.24,
    clearCoreReward: 6,
    clearCashBonus: 650,
    seed: 101,
  },
  {
    id: 2,
    name: 'RED ROCK GORGE',
    biome: 'desert',
    secondaryBiome: 'mountain',
    launcher: 'tel',
    distanceMeters: 5800,
    launchPitchDeg: 40,
    launchAltitude: 12,
    windResistance: 1.08,
    radarCount: 3,
    targetCount: 8,
    cashPerMeterBase: 0.30,
    clearCoreReward: 8,
    clearCashBonus: 900,
    seed: 202,
  },
  {
    id: 3,
    name: 'IRON PEAK SILO',
    biome: 'mountain',
    secondaryBiome: 'arctic',
    launcher: 'silo',
    distanceMeters: 6400,
    launchPitchDeg: 86,
    launchAltitude: 14,
    windResistance: 1.16,
    radarCount: 3,
    targetCount: 8,
    cashPerMeterBase: 0.38,
    clearCoreReward: 10,
    clearCashBonus: 1250,
    seed: 303,
  },
  {
    id: 4,
    name: 'IRONCLAD STRAIT',
    biome: 'naval',
    secondaryBiome: 'tropical',
    launcher: 'warship',
    distanceMeters: 7200,
    launchPitchDeg: 74,
    launchAltitude: 12,
    windResistance: 1.24,
    radarCount: 4,
    targetCount: 9,
    cashPerMeterBase: 0.46,
    clearCoreReward: 12,
    clearCashBonus: 1650,
    seed: 404,
  },
  {
    id: 5,
    name: 'BOREAL TRENCH',
    biome: 'arctic',
    secondaryBiome: 'mountain',
    launcher: 'submarine',
    distanceMeters: 7600,
    launchPitchDeg: 76,
    launchAltitude: -14,
    windResistance: 1.28,
    radarCount: 4,
    targetCount: 9,
    cashPerMeterBase: 0.56,
    clearCoreReward: 15,
    clearCashBonus: 2100,
    seed: 505,
  },
  {
    id: 6,
    name: 'CLOUDSPIRE FLEET',
    biome: 'sky',
    launcher: 'skycarrier',
    distanceMeters: 8400,
    launchPitchDeg: 24,
    launchAltitude: 210,
    windResistance: 1.36,
    radarCount: 5,
    targetCount: 10,
    cashPerMeterBase: 0.68,
    clearCoreReward: 18,
    clearCashBonus: 2700,
    seed: 606,
  },
  {
    id: 7,
    name: 'VOLCANIC LAGOON',
    biome: 'tropical',
    secondaryBiome: 'mountain',
    launcher: 'humvee',
    distanceMeters: 9000,
    launchPitchDeg: 38,
    launchAltitude: 9,
    windResistance: 1.42,
    radarCount: 5,
    targetCount: 11,
    cashPerMeterBase: 0.82,
    clearCoreReward: 22,
    clearCashBonus: 3400,
    seed: 707,
  },
  {
    id: 8,
    name: 'DUNE BLOCKADE',
    biome: 'desert',
    secondaryBiome: 'naval',
    launcher: 'tel',
    distanceMeters: 9600,
    launchPitchDeg: 46,
    launchAltitude: 12,
    windResistance: 1.50,
    radarCount: 6,
    targetCount: 12,
    cashPerMeterBase: 0.98,
    clearCoreReward: 26,
    clearCashBonus: 4200,
    seed: 808,
  },
  {
    id: 9,
    name: 'GRANITE RIDGE',
    biome: 'mountain',
    secondaryBiome: 'desert',
    launcher: 'silo',
    distanceMeters: 10200,
    launchPitchDeg: 89,
    launchAltitude: 16,
    windResistance: 1.56,
    radarCount: 6,
    targetCount: 11,
    cashPerMeterBase: 1.15,
    clearCoreReward: 30,
    clearCashBonus: 5200,
    seed: 909,
  },
  {
    id: 10,
    name: 'FLEET BLOCKADE',
    biome: 'naval',
    secondaryBiome: 'arctic',
    launcher: 'warship',
    distanceMeters: 10800,
    launchPitchDeg: 80,
    launchAltitude: 12,
    windResistance: 1.64,
    radarCount: 7,
    targetCount: 12,
    cashPerMeterBase: 1.35,
    clearCoreReward: 36,
    clearCashBonus: 6500,
    seed: 1010,
  },
  {
    id: 11,
    name: 'GLACIER VAULT',
    biome: 'arctic',
    secondaryBiome: 'naval',
    launcher: 'submarine',
    distanceMeters: 11400,
    launchPitchDeg: 78,
    launchAltitude: -16,
    windResistance: 1.72,
    radarCount: 7,
    targetCount: 12,
    cashPerMeterBase: 1.60,
    clearCoreReward: 44,
    clearCashBonus: 8000,
    seed: 1111,
  },
  {
    id: 12,
    name: 'AETHER FORTRESS',
    biome: 'sky',
    launcher: 'skycarrier',
    distanceMeters: 12000,
    launchPitchDeg: 22,
    launchAltitude: 225,
    windResistance: 1.82,
    radarCount: 8,
    targetCount: 14,
    cashPerMeterBase: 1.95,
    clearCoreReward: 58,
    clearCashBonus: 10500,
    seed: 1212,
  },
];

export const UPGRADE_BASE_COSTS = {
  shape: 8,
  fuel: 8,
  profit: 10,
} as const;

export const MAX_UPGRADE_TIER = 60;

export type ActiveHardwareId = 'precisionIgnition' | 'stageJettison' | 'hydroDive';

export interface ActiveHardwareSpec {
  id: ActiveHardwareId;
  name: string;
  desc: string;
  baseCoreCost: number;
  tierIndex: number;
}

export const ACTIVE_HARDWARE_SPECS: ActiveHardwareSpec[] = [
  {
    id: 'precisionIgnition',
    name: 'PRECISION IGNITION',
    desc: 'Timed launch RPM sweet-spot for +15% to +25% speed surge',
    baseCoreCost: 6,
    tierIndex: 0,
  },
  {
    id: 'stageJettison',
    name: 'STAGE JETTISON',
    desc: 'Drop spent boosters mid-flight for lighter glide & velocity kick',
    baseCoreCost: 10,
    tierIndex: 1,
  },
  {
    id: 'hydroDive',
    name: 'HYDRO-DIVE SONAR',
    desc: 'Cut underwater drag by 35% & glide deeper beneath AA radar',
    baseCoreCost: 14,
    tierIndex: 2,
  },
];

export type PassiveModuleId =
  | 'carbonAirframe'
  | 'solidBooster'
  | 'skimHarvester'
  | 'stealthCoating'
  | 'gyroServos'
  | 'warheadPayload';

export interface PassiveModuleSpec {
  id: PassiveModuleId;
  name: string;
  statLabel: string;
  coreCost: number;
  accent: string;
}

export const PASSIVE_MODULES: PassiveModuleSpec[] = [
  {
    id: 'carbonAirframe',
    name: 'CARBON AIRFRAME',
    statLabel: '-14% Drag · +12% Glide',
    coreCost: 5,
    accent: '#38bdf8',
  },
  {
    id: 'solidBooster',
    name: 'HIGH-IMPULSE GRAIN',
    statLabel: '+16% Rocket Thrust',
    coreCost: 7,
    accent: '#fb923c',
  },
  {
    id: 'skimHarvester',
    name: 'SKIM HARVESTER',
    statLabel: '+45% Low-Alt Skim $',
    coreCost: 6,
    accent: '#4ade80',
  },
  {
    id: 'stealthCoating',
    name: 'RAM STEALTH COAT',
    statLabel: '-40% Radar Lock Speed',
    coreCost: 9,
    accent: '#a78bfa',
  },
  {
    id: 'gyroServos',
    name: 'DIGITAL GYRO SERVOS',
    statLabel: '+25% Turn Authority',
    coreCost: 8,
    accent: '#facc15',
  },
  {
    id: 'warheadPayload',
    name: 'BUNKER BUSTER',
    statLabel: '+40% Target & Bullseye $',
    coreCost: 11,
    accent: '#f87171',
  },
];

export interface CrateTierSpec {
  id: 'recon' | 'tactical' | 'apex';
  name: string;
  subtitle: string;
  gemCost: number;
  color: string;
  borderColor: string;
  cashRange: [number, number];
  freeUpgradeChance: number;
}

// Gem-only supply crates with modest cash boosts & zero gem refunds (no infinite crate loop!)
export const CRATE_TIERS: CrateTierSpec[] = [
  {
    id: 'recon',
    name: 'RECON CRATE',
    subtitle: 'Modest Cash + Rare Part',
    gemCost: 3,
    color: '#16a34a',
    borderColor: '#14532d',
    cashRange: [35, 75],
    freeUpgradeChance: 0.1,
  },
  {
    id: 'tactical',
    name: 'TACTICAL DROP',
    subtitle: 'Field Cash + Part Chance',
    gemCost: 7,
    color: '#0284c7',
    borderColor: '#0c4a6e',
    cashRange: [90, 175],
    freeUpgradeChance: 0.22,
  },
  {
    id: 'apex',
    name: 'APEX ARMORY',
    subtitle: 'Heavy Cash + Upgrade Chance',
    gemCost: 15,
    color: '#9333ea',
    borderColor: '#581c87',
    cashRange: [210, 390],
    freeUpgradeChance: 0.38,
  },
];

export interface WheelSegment {
  id: string;
  label: string;
  rewardType: 'cash' | 'gems' | 'overdrive';
  amount: number;
  color: string;
}

export const WHEEL_SEGMENTS: WheelSegment[] = [
  { id: 'c1', label: '$25', rewardType: 'cash', amount: 25, color: '#16a34a' },
  { id: 'k1', label: '1 💎', rewardType: 'gems', amount: 1, color: '#0891b2' },
  { id: 'o1', label: '+25% FUEL', rewardType: 'overdrive', amount: 1, color: '#ea580c' },
  { id: 'c2', label: '$45', rewardType: 'cash', amount: 45, color: '#22c55e' },
  { id: 'c3', label: '$70', rewardType: 'cash', amount: 70, color: '#d97706' },
  { id: 'k2', label: '2 💎', rewardType: 'gems', amount: 2, color: '#7c3aed' },
  { id: 'c4', label: '$110', rewardType: 'cash', amount: 110, color: '#15803d' },
  { id: 'c5', label: '$35', rewardType: 'cash', amount: 35, color: '#0284c7' },
];

export const WHEEL_SPIN_GEM_COST = 3;

// Gem-Only Auxiliary Solid Booster (hard-earned: 5 Gems committed initially, then steep Gem upgrades)
export const BOOSTER_UNLOCK_GEM_COST = 5;
export const MAX_BOOSTER_LEVEL = 5;
// Index = current boosterLevel -> cost in Gems to upgrade to next level (LV1->2 = 8, LV2->3 = 14, LV3->4 = 22, LV4->5 = 35)
export const BOOSTER_UPGRADE_GEM_COSTS = [0, 8, 14, 22, 35] as const;

export interface BoosterLevelSpec {
  level: number;
  chargeSeconds: number;
  thrust: number;
  wobble: number;
}

export function getBoosterSpec(level: number): BoosterLevelSpec {
  const lv = Math.max(0, Math.min(MAX_BOOSTER_LEVEL, Math.floor(level)));
  if (lv <= 0) {
    return { level: 0, chargeSeconds: 0, thrust: 0, wobble: 0 };
  }
  return {
    level: lv,
    chargeSeconds: Number((0.95 + (lv - 1) * 0.36).toFixed(2)),
    thrust: 46 + (lv - 1) * 10.5,
    wobble: Number((0.76 + (lv - 1) * 0.065).toFixed(2)),
  };
}

