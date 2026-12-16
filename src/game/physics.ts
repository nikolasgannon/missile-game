import { BiomeId, EVENT_CONFIG, LevelSpec } from './config';
import { DerivedFlightStats, getBossChunkCount } from './economy';

export const WATER_LEVEL = 0;
export const SHALLOW_SKID_ANGLE_RAD = (-22 * Math.PI) / 180;
export const SKID_DURATION_SECONDS = 0.35;
export const CRATER_RADIUS_METERS = 6;
export const CRATER_MAX_DEPTH_METERS = 1.4;

export interface TerrainCrater {
  x: number;
  z: number;
  radius: number;
  depth: number;
}

/**
 * Computes smooth cosine crater depression at (x, z) for a list of craters.
 */
export function sampleCraterOffset(
  x: number,
  z: number,
  craters?: TerrainCrater[],
): number {
  if (!craters || craters.length === 0) return 0;
  let offset = 0;
  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    const dist = Math.hypot(x - c.x, z - c.z);
    if (dist < c.radius) {
      const falloff = 0.5 * (1 + Math.cos((Math.PI * dist) / c.radius));
      offset -= c.depth * falloff;
    }
  }
  return offset;
}

/**
 * Smoothstep blend factor [0..1] for downrange mixed-biome transitions (1100m -> 3200m).
 */
export function getTerrainBiomeBlend(
  z: number,
  secondaryBiome?: BiomeId,
  primaryBiome?: BiomeId,
): number {
  if (
    !secondaryBiome ||
    secondaryBiome === primaryBiome ||
    primaryBiome === 'sky' ||
    secondaryBiome === 'sky'
  ) {
    return 0;
  }
  const t = Math.max(0, Math.min(1, (z - 1100) / 2100));
  return t * t * (3 - 2 * t);
}

function sampleSingleBiomeHeight(
  x: number,
  z: number,
  biome: BiomeId,
  seed: number,
): number {
  const s = seed * 0.137;
  const launchFlatness = Math.min(1, Math.max(0, (z - 55) / 140));
  const absX = Math.abs(x);

  if (biome === 'sky') {
    return -120;
  }

  if (biome === 'tropical') {
    const wave1 = Math.sin(z * 0.0042 + s) * Math.cos(x * 0.0085 + s * 0.7);
    const wave2 = Math.sin(z * 0.011 - x * 0.006 + s * 1.4) * 0.5;
    // Carve deeper open-water channels between tropical islands so players can truly dive underwater!
    const islandChain = Math.cos(z * 0.0024 + s * 0.4) * 0.72 - 0.18;
    const corridorDrop = Math.exp(-(x * x) / (250 * 250));
    const flankPeaks = Math.max(0, (absX - 140) * 0.24);
    const raw =
      (wave1 * 24 + wave2 * 13 + islandChain * 22) * launchFlatness + flankPeaks;
    const padIsland =
      Math.exp(
        -((z - 10) * (z - 10)) / (112 * 112) - (x * x) / (98 * 98),
      ) * 18;
    const basin = raw * (0.55 + 0.45 * corridorDrop) - 10;
    const deepened = basin < 0 ? basin * 1.42 : basin;
    return Math.max(-34, deepened + padIsland);
  }

  if (biome === 'desert') {
    const canyonWall = Math.pow(Math.max(0, absX - 95) / 120, 1.45) * 95;
    const dunes =
      (Math.sin(z * 0.0055 + s) * 14 +
        Math.cos(x * 0.012 + z * 0.003) * 8 +
        Math.sin(z * 0.016 + x * 0.014) * 4) *
      launchFlatness;
    return 4 + dunes + canyonWall;
  }

  if (biome === 'mountain') {
    const valleyWall = Math.pow(Math.max(0, absX - 85) / 110, 1.55) * 135;
    const ridge =
      (Math.sin(z * 0.0048 + s) * 24 +
        Math.cos(z * 0.0115 + x * 0.009) * 16) *
      launchFlatness;
    return 6 + Math.max(0, ridge) + valleyWall;
  }

  if (biome === 'naval') {
    const edgeIslands =
      Math.max(0, absX - 180) * 0.28 * (0.6 + 0.4 * Math.sin(z * 0.006 + s));
    const scatterRock =
      Math.max(
        0,
        Math.sin(z * 0.0038 + s) * Math.sin(x * 0.008 + s * 0.5) - 0.55,
      ) *
      46 *
      launchFlatness;
    return -34 + edgeIslands + scatterRock;
  }

  const glacierWall =
    Math.max(0, absX - 150) * 0.34 * (0.65 + 0.35 * Math.cos(z * 0.005 + s));
  const iceShelf =
    Math.max(
      0,
      Math.cos(z * 0.0045 + s) * Math.sin(x * 0.007 + s) - 0.52,
    ) *
    52 *
    launchFlatness;
  return -38 + glacierWall + iceShelf;
}

/**
 * Deterministic heightfield function shared between 3D terrain geometry,
 * prop placement, and physics collision checks so nothing floats or tunnels.
 * Supports smooth mixed-biome blending when secondaryBiome is provided.
 */
export function sampleTerrainHeight(
  x: number,
  z: number,
  biome: BiomeId,
  seed: number,
  craters?: TerrainCrater[],
  secondaryBiome?: BiomeId,
): number {
  const craterDy = sampleCraterOffset(x, z, craters);
  const baseH = sampleSingleBiomeHeight(x, z, biome, seed);
  const mix = getTerrainBiomeBlend(z, secondaryBiome, biome);
  if (mix <= 0 || !secondaryBiome) {
    return baseH + craterDy;
  }
  const secondH = sampleSingleBiomeHeight(x, z, secondaryBiome, seed + 31);
  return baseH * (1 - mix) + secondH * mix + craterDy;
}

export interface WorldTarget {
  id: string;
  kind: 'tank' | 'bunker' | 'ship' | 'submarine' | 'balloon' | 'fortress';
  x: number;
  y: number;
  z: number;
  radius: number;
  destroyed: boolean;
  isFinishTarget: boolean;
  patrolAmp: number;
  patrolSpeed: number;
  baseX: number;
}

export interface BossStructureState {
  id: string;
  archetype: 'supertanker' | 'citadel' | 'dreadnought';
  x: number;
  y: number;
  z: number;
  radius: number;
  totalChunks: number;
  destroyedChunks: number;
}

export interface RadarZone {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  range: number;
  minSafeAltitude: number;
  sweepAngle: number;
  sweepSpeed: number;
  evaded: boolean;
  triggered: boolean;
  destroyed: boolean;
}

export interface LevelWorldLayout {
  targets: WorldTarget[];
  boss: BossStructureState;
  radars: RadarZone[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateLevelLayout(
  level: LevelSpec,
  alreadyDestroyedBossChunks = 0,
  alreadyDestroyedTargetIds: string[] = [],
): LevelWorldLayout {
  const rng = mulberry32(level.seed * 7919);
  const targets: WorldTarget[] = [];
  const radars: RadarZone[] = [];
  const destroyedSet = new Set(alreadyDestroyedTargetIds);

  // Optional mid-map targets (start around 105m so even early upgraded runs encounter them)
  for (let i = 0; i < level.targetCount; i++) {
    const frac = 0.08 + (i / Math.max(1, level.targetCount)) * 0.84;
    const z = Math.round(level.distanceMeters * frac);
    const xSpread = level.biome === 'sky' ? 115 : 95;
    const x = Math.round((rng() * 2 - 1) * xSpread);

    let kind: WorldTarget['kind'] = 'tank';
    let y = 0;
    let radius = 16;
    let patrolAmp = 0;
    let patrolSpeed = 0;

    if (level.biome === 'sky') {
      kind = i % 3 === 0 ? 'fortress' : 'balloon';
      y = 140 + rng() * 115;
      radius = kind === 'fortress' ? 28 : 20;
      patrolAmp = 14 + rng() * 22;
      patrolSpeed = 0.35 + rng() * 0.35;
    } else if (level.biome === 'naval' || level.biome === 'arctic') {
      const groundH = sampleTerrainHeight(
        x,
        z,
        level.biome,
        level.seed,
        undefined,
        level.secondaryBiome,
      );
      if (groundH < -2) {
        kind =
          level.biome === 'arctic' && i % 2 === 1 ? 'submarine' : 'ship';
        y = 0;
        radius = 22;
        patrolAmp = 24 + rng() * 30;
        patrolSpeed = 0.28 + rng() * 0.3;
      } else {
        kind = 'bunker';
        y = groundH;
        radius = 18;
      }
    } else if (level.biome === 'tropical') {
      const groundH = sampleTerrainHeight(
        x,
        z,
        level.biome,
        level.seed,
        undefined,
        level.secondaryBiome,
      );
      if (groundH < 0.5) {
        kind = 'ship';
        y = 0;
        radius = 20;
        patrolAmp = 18 + rng() * 24;
        patrolSpeed = 0.3;
      } else {
        kind = i % 2 === 0 ? 'tank' : 'bunker';
        y = groundH;
        radius = 16;
      }
    } else {
      const groundH = sampleTerrainHeight(
        x,
        z,
        level.biome,
        level.seed,
        undefined,
        level.secondaryBiome,
      );
      kind = i % 2 === 0 ? 'tank' : 'bunker';
      y = groundH;
      radius = 17;
    }

    const targetId = `t_${level.id}_${i}`;
    if (!destroyedSet.has(targetId)) {
      targets.push({
        id: targetId,
        kind,
        x,
        y,
        z,
        radius,
        destroyed: false,
        isFinishTarget: false,
        patrolAmp,
        patrolSpeed,
        baseX: x,
      });
    }
  }

  // Rule 5: Multi-Chunk Boss at levelFinishDistance (N = Math.min(2 + levelIndex, 6))
  const levelIndex = Math.max(0, level.id - 1);
  const totalChunks = getBossChunkCount(levelIndex);
  const endZ = level.distanceMeters;
  const endGround = sampleTerrainHeight(
    0,
    endZ,
    level.biome,
    level.seed,
    undefined,
    level.secondaryBiome,
  );
  const archetype: BossStructureState['archetype'] =
    level.biome === 'sky'
      ? 'dreadnought'
      : level.biome === 'naval' || level.biome === 'arctic' || level.biome === 'tropical'
        ? 'supertanker'
        : 'citadel';
  const bossY =
    level.biome === 'sky'
      ? 180
      : archetype === 'supertanker'
        ? Math.max(0, endGround)
        : Math.max(2, endGround);

  const boss: BossStructureState = {
    id: `boss_${level.id}`,
    archetype,
    x: 0,
    y: bossY,
    z: endZ,
    radius: 44,
    totalChunks,
    destroyedChunks: Math.min(totalChunks, Math.max(0, alreadyDestroyedBossChunks)),
  };

  // Radar / AA Flak Zones
  for (let i = 0; i < level.radarCount; i++) {
    const frac = 0.16 + (i / Math.max(1, level.radarCount)) * 0.72;
    const z = Math.round(level.distanceMeters * frac);
    const side = i % 2 === 0 ? 1 : -1;
    const x = side * (45 + rng() * 55);
    const groundH = sampleTerrainHeight(
      x,
      z,
      level.biome,
      level.seed,
      undefined,
      level.secondaryBiome,
    );
    const y = level.biome === 'sky' ? 165 + rng() * 65 : Math.max(0, groundH);

    const radarId = `r_${level.id}_${i}`;
    if (!destroyedSet.has(radarId)) {
      radars.push({
        id: radarId,
        x,
        y,
        z,
        radius: 15,
        range: 195 + rng() * 55,
        minSafeAltitude: level.biome === 'sky' ? 125 : 22,
        sweepAngle: rng() * Math.PI * 2,
        sweepSpeed: 0.75 + rng() * 0.5,
        evaded: false,
        triggered: false,
        destroyed: false,
      });
    }
  }

  return { targets, boss, radars };
}

export interface FlightInput {
  steerX: number;
  steerY: number;
  invertVertical: boolean;
  invertHorizontal: boolean;
  sensitivity: number;
  engineEnabled?: boolean; // Optional toggle so players can cut engine mid-flight & save fuel (defaults true)
  boostActive?: boolean; // Optional Gem-unlocked Auxiliary Booster hold (works even at 0 fuel!)
}

export interface FlightState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  pitch: number;
  yaw: number;
  roll: number;
  // Heavy angular inertia & sluggish servo lag (clunky early, tighter with upgrades)
  pitchVel: number;
  yawVel: number;
  smoothedSteerX: number;
  smoothedSteerY: number;
  aoaRad: number;
  stalling: boolean;
  shudderIntensity: number;
  windX: number;
  windY: number;
  speed: number;
  peakSpeed: number;
  fuel: number;
  maxFuel: number;
  fuelBurnRate: number; // Physics-based dynamic fuel burn multiplier (0.58x eco -> 1.55x strain)
  engineEnabled: boolean;
  boosterCharge: number;
  maxBoosterCharge: number;
  boosting: boolean;
  fuelCutoffTriggered: boolean;
  // Skillful low-level stabilization, timed climb pick-up & gradual earned momentum buildup
  lowLevelFlow: number; // 0..1 charges when leveled out low & gently rising with smooth finger control
  momentumLevel: number; // 0..1 gradual visual & speed reward past distance threshold (>= 140m)
  speedSurgeTimer: number; // >0 active aerodynamic pick-up after timed gentle upward slide
  prevPitch: number;
  smoothControlScore: number; // 0..1 rewards smooth finger up/down micro-trimming over harsh jerks
  elapsed: number;
  underwater: boolean;
  submergedUnpoweredTimer: number;
  stageJettisoned: boolean;
  // Rule 3 shallow-angle terrain skid state & powered ground-skim bounce
  skidding: boolean;
  skidTimer: number;
  bounceCooldown: number;
  bounceCount: number;
  radarLockProgress: number;
  groundSkimSeconds: number;
  targetsDestroyed: number;
  destroyedTargetIdsThisRun: string[];
  bullseyes: number;
  bossChunkDestroyed: boolean;
  radarEvadedCount: number;
  precisionBonusPct: number;
  finished: boolean;
  crashed: boolean;
  impactKind: 'target' | 'bullseye' | 'boss' | 'finish' | 'ground' | 'water' | null;
  lastImpactPos: { x: number; y: number; z: number } | null;
}

export function createInitialFlightState(
  level: LevelSpec,
  stats: DerivedFlightStats,
  precisionBonusPct = 0,
  overridePitchDeg?: number,
): FlightState {
  const pitchDeg = overridePitchDeg ?? level.launchPitchDeg;
  const pitchRad = (pitchDeg * Math.PI) / 180;
  const surgeMult = 1 + precisionBonusPct / 100;

  // Slow, weighty rail-slide liftoff (~2.6 m/s ≈ 9 km/h) so missiles visibly build up speed off the launcher!
  const launchSpeed = 2.6 * surgeMult;

  const vy = Math.sin(pitchRad) * launchSpeed;
  const vz = Math.cos(pitchRad) * launchSpeed;

  const startY =
    level.biome === 'sky' || level.launchAltitude < 0
      ? level.launchAltitude
      : Math.max(
          level.launchAltitude,
          sampleTerrainHeight(0, 0, level.biome, level.seed) + 3.6,
        );

  return {
    x: 0,
    y: startY,
    z: 0,
    vx: 0,
    vy,
    vz,
    pitch: pitchRad,
    yaw: 0,
    roll: 0,
    pitchVel: 0,
    yawVel: 0,
    smoothedSteerX: 0,
    smoothedSteerY: 0,
    aoaRad: 0,
    stalling: false,
    shudderIntensity: 0,
    windX: 0,
    windY: 0,
    speed: launchSpeed,
    peakSpeed: launchSpeed,
    fuel: stats.fuelSeconds,
    maxFuel: stats.fuelSeconds,
    fuelBurnRate: 1.0,
    engineEnabled: true,
    boosterCharge: stats.boosterChargeSeconds,
    maxBoosterCharge: stats.boosterChargeSeconds,
    boosting: false,
    fuelCutoffTriggered: false,
    lowLevelFlow: 0,
    momentumLevel: 0,
    speedSurgeTimer: 0,
    prevPitch: pitchRad,
    smoothControlScore: 0.5,
    elapsed: 0,
    underwater: level.launchAltitude < 0,
    submergedUnpoweredTimer: 0,
    stageJettisoned: false,
    skidding: false,
    skidTimer: 0,
    bounceCooldown: 0,
    bounceCount: 0,
    radarLockProgress: 0,
    groundSkimSeconds: 0,
    targetsDestroyed: 0,
    destroyedTargetIdsThisRun: [],
    bullseyes: 0,
    bossChunkDestroyed: false,
    radarEvadedCount: 0,
    precisionBonusPct,
    finished: false,
    crashed: false,
    impactKind: null,
    lastImpactPos: null,
  };
}

export function triggerStageJettison(state: FlightState): boolean {
  if (state.stageJettisoned || state.crashed || state.finished || state.skidding) {
    return false;
  }
  state.stageJettisoned = true;
  const cosP = Math.cos(state.pitch);
  const sinP = Math.sin(state.pitch);
  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);
  const boost = 52;
  state.vx += sinY * cosP * boost;
  state.vy += sinP * boost;
  state.vz += cosY * cosP * boost;
  return true;
}

export interface StepResult {
  impacted: boolean;
  fuelCutoffJustHappened?: boolean;
  skidStarted?: boolean;
  skiddingTick?: boolean;
  groundBounce?: boolean;
  waterSkip?: boolean;
  targetHit?: WorldTarget;
  radarHit?: RadarZone;
  bossHit?: boolean;
  bullseye?: boolean;
  flakBuffet?: boolean;
  enteredWater?: boolean;
  exitedWater?: boolean;
  waterFizzle?: boolean;
  momentumSurgeTriggered?: boolean;
}

/**
 * Pure, deterministic flight physics step enforcing:
 * - Rule 3: Zero mid-air explosion on fuel cutoff (ballistic glide),
 *   shallow-angle terrain skid for 0.35s before detonating,
 *   impact ONLY on terrain, water, target, or boss contact.
 * - Rule 4: Starter peak ~105 km/h & 85m-130m reach, scaling to 5,000m+ over 25-35 tiers.
 * - Rule 5: Reaching >= levelFinishDistance always triggers LEVEL_COMPLETE;
 *   hitting Multi-Chunk Boss destroys 1 intact chunk.
 */
export function stepFlightPhysics(
  state: FlightState,
  level: LevelSpec,
  stats: DerivedFlightStats,
  layout: LevelWorldLayout,
  input: FlightInput,
  rawDt: number,
  craters?: TerrainCrater[],
): StepResult {
  const result: StepResult = { impacted: false };
  if (state.crashed || state.finished) return result;

  const dt = Math.min(Math.max(rawDt, 0.0001), 0.05);
  state.elapsed += dt;
  if (state.bounceCooldown > 0) {
    state.bounceCooldown = Math.max(0, state.bounceCooldown - dt);
  }

  // Rule 3: Shallow-Angle Ground Skid phase (0.35s contour slide emitting sparks before detonating)
  if (state.skidding) {
    state.skidTimer += dt;
    const friction = Math.exp(-3.4 * dt);
    state.vx *= friction;
    state.vz *= friction;
    state.x += state.vx * dt;
    state.z += state.vz * dt;
    const gY = sampleTerrainHeight(
      state.x,
      state.z,
      level.biome,
      level.seed,
      craters,
      level.secondaryBiome,
    );
    state.y = gY + 0.65;
    state.vy = 0;
    state.pitch *= Math.exp(-8 * dt);
    state.speed = Math.hypot(state.vx, state.vz);
    result.skiddingTick = true;

    if (state.skidTimer >= SKID_DURATION_SECONDS) {
      state.skidding = false;
      state.crashed = true;
      state.impactKind = 'ground';
      state.lastImpactPos = { x: state.x, y: gY + 0.5, z: state.z };
      result.impacted = true;
      return result;
    }
    return result;
  }

  // 1. Clunky Weighted Steering with Hydraulic Lag, Rotational Inertia & Overshoot
  const vSign = input.invertVertical ? -1 : 1;
  const hSign = input.invertHorizontal ? -1 : 1;
  const sens = Math.max(0.4, Math.min(2.2, input.sensitivity));
  const crisp = stats.handlingCrispness; // ~0.18 at starter T1 -> ~0.82 late game

  // Control servo lag: sluggish heavy cables at low tiers, tighter hydraulics when upgraded
  const servoRate = 2.4 + crisp * 6.4;
  const servoAlpha = 1 - Math.exp(-servoRate * dt);
  state.smoothedSteerX += (input.steerX - state.smoothedSteerX) * servoAlpha;
  state.smoothedSteerY += (input.steerY - state.smoothedSteerY) * servoAlpha;

  const hasWater =
    level.biome === 'tropical' ||
    level.biome === 'naval' ||
    level.biome === 'arctic';
  const isUnderwater = hasWater && state.y < WATER_LEVEL;

  // Dynamic deterministic Prevailing Crosswind + Shear Gusts (challenges ALL tiers, scales with distance & level windResistance)
  const windStrength =
    (isUnderwater ? 0.08 : 1.0) *
    level.windResistance *
    (0.6 + Math.min(1.25, state.z / 2000) + Math.min(0.55, Math.max(0, state.y) / 300));
  const prevailingDir = level.seed % 2 === 0 ? -1 : 1;
  const windPhase = state.elapsed * 0.48 + state.z * 0.0031 + level.seed * 0.37;
  const gustWaveX =
    prevailingDir * 0.42 +
    Math.sin(windPhase) * 0.58 +
    Math.sin(windPhase * 2.31 + 1.1) * 0.38;
  const gustWaveY =
    Math.cos(windPhase * 1.45 + 0.6) * 0.55 +
    Math.sin(windPhase * 3.05 + 2.2) * 0.45 -
    0.12; // subtle downdraft bias at high altitude
  state.windX = gustWaveX * 11.0 * windStrength;
  state.windY = gustWaveY * 4.8 * windStrength;

  // Resolve saveable main engine toggle & independent Gem Auxiliary Booster state early
  // so steering authority and aerodynamics seamlessly differentiate powered burn vs unpowered glide
  const engineOn = input.engineEnabled ?? state.engineEnabled;
  state.engineEnabled = engineOn;
  const isMainBurning = state.fuel > 0 && engineOn;
  const isBoosting = Boolean(input.boostActive) && state.boosterCharge > 0;
  state.boosting = isBoosting;
  const isPowered = isMainBurning || isBoosting;
  const isUnpoweredGlide = !isPowered && !isUnderwater;
  const glideEff = stats.glideEfficiency; // scales directly with CRAFT upgrades & wings!

  // Fin/control-surface authority:
  // - Slower, weightier overall feel across tiers
  // - When fuel is out (unpowered glide), left/right steering authority drops significantly
  //   so the craft mostly continues gliding along its committed path with gentle pitch/trim control
  const speedAuthority = Math.min(1.02, Math.max(0.24, state.speed / 56));
  const stallAuthority = state.stalling ? 0.42 : 1.0;
  const unpoweredPitchAuth = isUnpoweredGlide ? 0.52 + glideEff * 0.30 : 1.0;
  const unpoweredYawAuth = isUnpoweredGlide ? 0.28 + glideEff * 0.22 : 1.0;
  const baseTorque = stats.turnRate * sens * speedAuthority * stallAuthority;

  // Angular torque + aerodynamic damping (low damping at T1 = heavy, deliberate swing; smooths out gradually)
  const angularStiffness = 2.6 + crisp * 4.4;
  const angularDamp = 2.0 + crisp * 4.0;
  const targetPitchVel = state.smoothedSteerY * vSign * baseTorque * 0.78 * unpoweredPitchAuth;
  const targetYawVel = state.smoothedSteerX * hSign * baseTorque * 0.68 * unpoweredYawAuth;

  state.pitchVel += (targetPitchVel - state.pitchVel) * Math.min(1, angularStiffness * dt);
  state.yawVel += (targetYawVel - state.yawVel) * Math.min(1, angularStiffness * dt);

  // Crude solid-fuel motor wobble during burn + demanding torque kick when firing Auxiliary Booster!
  let motorShake = 0;
  if (isMainBurning && state.elapsed > 0.35) {
    const t = state.elapsed;
    const wPitch =
      (Math.sin(t * 7.3 + level.seed) * 0.6 + Math.sin(t * 15.1 + 1.4) * 0.4) *
      stats.motorWobble *
      0.24;
    const wYaw =
      (Math.cos(t * 6.4 + level.seed * 0.5) * 0.65 + Math.sin(t * 13.7) * 0.35) *
      stats.motorWobble *
      0.38;
    state.pitchVel += wPitch * dt;
    state.yawVel += wYaw * dt;
    motorShake = stats.motorWobble * 0.44;
  }

  // Demanding Auxiliary Booster physics: violent asymmetric torque, pitch kick & shudder requiring active trim!
  if (isBoosting) {
    const t = state.elapsed;
    const bw = Math.max(0.65, stats.boosterWobble);
    const boostPitchKick =
      (Math.sin(t * 11.8 + level.seed) * 0.85 + 0.32) * bw;
    const boostYawTorque =
      (Math.cos(t * 9.4 + level.seed * 0.7) * 0.92 + Math.sin(t * 17.3) * 0.38) *
      bw;
    state.pitchVel += boostPitchKick * dt;
    state.yawVel += boostYawTorque * dt;
    motorShake = Math.max(motorShake, 0.68);
  }

  // Heavy nose-drop gravity torque when airspeed is very low or stalling
  // When flying straight & level with hands off, dip is gentle & gradual (never snaps down faster!)
  const handsOffY = Math.abs(input.steerY) < 0.05;
  const nearLevelFlight = Math.abs(state.pitch) < 0.38;
  const lowSpeedFactor = Math.max(0, 1 - state.speed / 24);
  const straightReleaseCalm =
    handsOffY && nearLevelFlight && !state.stalling && state.speed > 14
      ? 0.30
      : 1.0;
  const noseHeavyPull =
    state.elapsed > 1.25 && !isUnderwater
      ? ((0.10 + (1 - crisp) * 0.22) * lowSpeedFactor * straightReleaseCalm) +
        (state.stalling ? 0.58 : 0)
      : 0;
  state.pitchVel -= noseHeavyPull * dt;

  // Crosswind weathervane torque nudges yaw & pitch so even upgraded craft must actively counter-steer
  if (state.elapsed > 0.85 && !isUnderwater) {
    const gustTorqueScale = 0.0105 * (1.28 - crisp * 0.4) * (isUnpoweredGlide ? 0.65 : 1.0);
    state.yawVel += state.windX * gustTorqueScale * dt;
    state.pitchVel += state.windY * gustTorqueScale * 0.52 * dt;
  }

  // Gentle vertical micro-trim stabilization: sliding finger smoothly up & down
  // damps erratic pitch wobble and rewards smooth gradual pitch arcs!
  const absSteerY = Math.abs(input.steerY);
  const isGentleMicroTrim = absSteerY >= 0.04 && absSteerY <= 0.48 && Math.abs(state.pitch) < 0.52;
  const isHarshYank = absSteerY > 0.78 || Math.abs(input.steerX) > 0.85 || Math.abs(state.pitchVel) > 1.2;
  if (isGentleMicroTrim) {
    state.pitchVel *= Math.exp(-3.4 * dt);
    state.smoothControlScore = Math.min(1, state.smoothControlScore + 0.92 * dt);
  } else if (isHarshYank) {
    state.smoothControlScore = Math.max(0, state.smoothControlScore - 1.25 * dt);
  } else if (handsOffY && nearLevelFlight) {
    state.smoothControlScore = Math.min(1, state.smoothControlScore + 0.38 * dt);
  } else {
    state.smoothControlScore = Math.max(0.28, state.smoothControlScore - 0.12 * dt);
  }

  // Apply rotational damping when pilot releases input
  if (handsOffY) {
    state.pitchVel *= Math.exp(-angularDamp * dt);
  }
  if (Math.abs(input.steerX) < 0.05) {
    state.yawVel *= Math.exp(-angularDamp * dt);
  }

  state.pitch = Math.max(-1.28, Math.min(1.48, state.pitch + state.pitchVel * dt));
  state.yaw = Math.max(-1.05, Math.min(1.05, state.yaw + state.yawVel * dt));

  const targetRoll =
    -state.smoothedSteerX * hSign * (isUnpoweredGlide ? 0.42 : 0.72) -
    state.yawVel * 0.30 +
    state.windX * 0.012 +
    (isBoosting ? Math.sin(state.elapsed * 14) * 0.18 : 0);
  const rollLag = 2.8 + crisp * 4.6;
  state.roll += (targetRoll - state.roll) * (1 - Math.exp(-rollLag * dt));

  const cosP = Math.cos(state.pitch);
  const sinP = Math.sin(state.pitch);
  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);

  const fx = sinY * cosP;
  const fy = sinP;
  const fz = cosY * cosP;

  // 2. Mass
  const fuelRatio =
    state.maxFuel > 0 ? Math.max(0, state.fuel / state.maxFuel) : 0;
  const effectiveMass =
    stats.mass *
    (0.84 + 0.16 * fuelRatio) *
    (state.stageJettisoned ? 0.84 : 1.0);

  // 3. Aerodynamics, Physics-Based Variable Fuel Burn & Skillful Momentum Flow
  const vMag = Math.hypot(state.vx, state.vy, state.vz);
  const effectiveSpeed = Math.max(vMag, 1);

  // Compute true Angle of Attack between nose vector and velocity vector
  let aoaRad = 0;
  if (vMag > 5) {
    const dot = Math.max(
      -1,
      Math.min(1, (fx * state.vx + fy * state.vy + fz * state.vz) / vMag),
    );
    aoaRad = Math.acos(dot);
  }
  state.aoaRad = aoaRad;

  // Aerodynamic stall check:
  // Only true aggressive pull-ups or steep slow climbs stall; normal fuel cutoff into a glide
  // NEVER triggers an artificial stall "brick wall"!
  const aoaStallThreshold =
    (isBoosting ? 0.34 : isMainBurning ? 0.46 : 0.42) + stats.stallResilience * 0.18;
  const steepSlowStall =
    state.elapsed > 1.25 && state.pitch > 0.78 && vMag < 22 - stats.stallResilience * 5;
  state.stalling =
    !isUnderwater &&
    state.elapsed > 1.1 &&
    (aoaRad > aoaStallThreshold || steepSlowStall);

  // Low-level stabilization & smooth graduation -> aerodynamic speed pick-up & lasting glide momentum!
  const groundRefY =
    level.biome === 'sky'
      ? 110
      : Math.max(
          hasWater ? WATER_LEVEL : -500,
          sampleTerrainHeight(
            state.x,
            state.z,
            level.biome,
            level.seed,
            craters,
            level.secondaryBiome,
          ),
        );
  const agl = state.y - groundRefY;
  const inLowBand = !isUnderwater && agl >= 2.0 && agl <= 42.0;
  const isLevelOrGentleRise = state.pitch >= -0.08 && state.pitch <= 0.28;
  const isCleanAttitude = !state.stalling && aoaRad < 0.22;

  if (inLowBand && isLevelOrGentleRise && isCleanAttitude && vMag > 18) {
    const trimBonus = isGentleMicroTrim ? 0.58 : 0.30;
    state.lowLevelFlow = Math.min(1, state.lowLevelFlow + (0.48 + trimBonus) * dt);
  } else if (state.lowLevelFlow > 0) {
    state.lowLevelFlow = Math.max(
      0,
      state.lowLevelFlow - (state.stalling || isHarshYank ? 0.92 : 0.18) * dt,
    );
  }

  // Timed gentle upward slide after leveling out low -> triggers smooth aerodynamic speed pick-up!
  const pitchDeltaRate = (state.pitch - state.prevPitch) / dt;
  const isTimedGentlePullUp =
    !isUnderwater &&
    !state.stalling &&
    state.lowLevelFlow >= 0.42 &&
    vMag > 20 &&
    pitchDeltaRate > 0.032 &&
    pitchDeltaRate < 0.78 &&
    state.pitch >= 0.05 &&
    state.pitch <= 0.44;
  if (isTimedGentlePullUp) {
    const freshSurge = state.speedSurgeTimer <= 0.1;
    state.speedSurgeTimer = Math.min(1.85, Math.max(state.speedSurgeTimer, 1.25));
    if (freshSurge) {
      result.momentumSurgeTriggered = true;
    }
  } else if (state.speedSurgeTimer > 0) {
    state.speedSurgeTimer = Math.max(
      0,
      state.speedSurgeTimer - (state.stalling ? 2.2 : 0.9) * dt,
    );
  }
  state.prevPitch = state.pitch;

  // Earned gradual momentum streak after passing distance threshold (>= 140m) with smooth graduation
  const distMomentumGate = state.z > 140 ? Math.min(1, (state.z - 140) / 340) : 0;
  const isSmoothGraduatedArc =
    isCleanAttitude &&
    state.smoothControlScore > 0.52 &&
    state.pitch >= -0.22 &&
    state.pitch <= 0.42;
  if (
    distMomentumGate > 0 &&
    !isUnderwater &&
    isCleanAttitude &&
    vMag > 22 &&
    (inLowBand || state.speedSurgeTimer > 0 || isSmoothGraduatedArc)
  ) {
    const buildRate =
      (0.09 +
        (inLowBand ? 0.085 : 0) +
        (state.speedSurgeTimer > 0 ? 0.18 : 0) +
        (isGentleMicroTrim ? 0.055 : 0)) *
      distMomentumGate *
      (isUnpoweredGlide ? 0.35 : 1.0);
    state.momentumLevel = Math.min(1, state.momentumLevel + buildRate * dt);
  } else {
    // Preserve earned momentum gracefully during clean unpowered gliding instead of slamming it to 0!
    const decayRate =
      state.stalling || aoaRad > 0.28
        ? 0.42
        : isUnpoweredGlide
          ? 0.045
          : 0.11;
    state.momentumLevel = Math.max(0, state.momentumLevel - decayRate * dt);
  }

  // Physics-based variable fuel burn rate:
  // - Steep climbs, cruise high-AoA, stalling, or harsh yanking burn fuel FASTER (up to 1.55x)
  // - Low-level / level-to-gentle-rise flight with smooth finger stabilization burns fuel SLOWER (down to 0.58x ECO!)
  let burnRate = 1.0;
  if (state.elapsed > 0.55) {
    const climbPenalty = Math.max(0, state.pitch - 0.7) * 0.95; // steeper than ~40° drains faster
    const aoaPenalty = vMag > 33 ? Math.max(0, aoaRad - 0.18) * 1.55 : 0;
    const yankPenalty = isHarshYank ? 0.22 : 0;
    const stallPenalty = state.stalling && vMag > 33 ? 0.28 : 0;
    const lowLevelEco =
      inLowBand && isLevelOrGentleRise && isCleanAttitude
        ? 0.22 + state.lowLevelFlow * 0.12
        : 0;
    const smoothTrimEco = isGentleMicroTrim && isCleanAttitude ? 0.1 : 0;
    const gentleRiseEco =
      !inLowBand && isLevelOrGentleRise && isCleanAttitude && vMag > 22 ? 0.08 : 0;
    burnRate = Math.max(
      0.58,
      Math.min(
        1.55,
        1.0 +
          climbPenalty +
          aoaPenalty +
          yankPenalty +
          stallPenalty -
          lowLevelEco -
          smoothTrimEco -
          gentleRiseEco,
      ),
    );
  }
  state.fuelBurnRate = burnRate;

  // 4. Saveable Main Engine Thrust + Fuel-Independent Auxiliary Gem Booster + Timed Momentum Pick-Up
  let thrustAccel = 0;
  if (isMainBurning) {
    state.fuel = Math.max(0, state.fuel - dt * burnRate);
    const precisionMult = 1 + state.precisionBonusPct / 100;
    // Gradual rail-to-sky ignition buildup: starts heavy at 32% thrust and ramps to 100% over 1.0s
    const rampT = Math.min(1, state.elapsed / 1.0);
    const ignitionRamp = 0.32 + 0.68 * Math.pow(rampT, 1.25);
    thrustAccel += (stats.thrust * precisionMult * ignitionRamp) / effectiveMass;
    if (state.fuel <= 0 && !state.fuelCutoffTriggered) {
      state.fuelCutoffTriggered = true;
      result.fuelCutoffJustHappened = true;
    }
  }
  if (isBoosting) {
    state.boosterCharge = Math.max(0, state.boosterCharge - dt);
    thrustAccel += stats.boosterThrust / effectiveMass;
  }
  // Reward timed gentle climb from low level & earned momentum with smooth laminar speed pick-up!
  if (state.speedSurgeTimer > 0 && !isUnderwater && !state.stalling) {
    thrustAccel += (5.8 + state.lowLevelFlow * 4.0) / effectiveMass;
  }
  if (state.momentumLevel > 0.15 && !isUnderwater && !state.stalling && isPowered) {
    thrustAccel += (state.momentumLevel * 3.8) / effectiveMass;
  }

  // Smooth aerodynamic drag:
  // - Powered flight has controlled top-speed transonic resistance so mid-tier craft stay slow & weighty
  // - Unpowered gliding removes the transonic brick wall & applies laminar momentum slipstream
  //   so built-up momentum carries smoothly along your trajectory after fuel runs out!
  const aoaExcess = Math.max(0, aoaRad - (isUnpoweredGlide ? 0.22 : 0.19));
  const steepClimbExcess = Math.max(0, state.pitch - 0.82); // > ~47 deg
  const turnLoad =
    Math.abs(state.pitchVel) * 0.44 +
    Math.abs(state.yawVel) * 0.42 +
    Math.abs(state.smoothedSteerX) * 0.32 +
    Math.abs(state.smoothedSteerY) * 0.38;
  const transonicDrag = isUnderwater
    ? 1.0
    : isUnpoweredGlide
      ? effectiveSpeed > 48
        ? 1 + Math.pow((effectiveSpeed - 48) / 56, 1.35) * 0.18
        : 1.0
      : effectiveSpeed > 32
        ? 1 +
          Math.pow((effectiveSpeed - 32) / 36, 1.55) *
            (isBoosting ? 0.48 : 0.92)
        : 1.0;
  const highSpeedFlutter =
    vMag > 74 ? Math.min(0.6, ((vMag - 74) / 95) * (turnLoad + 0.1)) : 0;
  const boostAoAPenalty = isBoosting ? Math.pow(aoaExcess, 1.2) * 3.2 : 0;
  const aoaDragMult = isUnpoweredGlide
    ? Math.max(1.4, 2.5 - stats.stallResilience * 0.8)
    : 5.2 - stats.stallResilience * 1.5;
  const inducedDragFactor =
    1 +
    Math.pow(aoaExcess, 1.4) * aoaDragMult +
    boostAoAPenalty +
    steepClimbExcess * (isUnpoweredGlide ? 0.85 : 1.65) +
    turnLoad * (isUnpoweredGlide ? 0.38 : 0.72) +
    highSpeedFlutter +
    (state.stalling ? 0.65 : 0);

  // Combine airframe shudder for 3D visual rattle & subtle camera buffet
  const windGustShake = Math.min(0.32, (Math.abs(state.windX) / 18) * 0.24);
  state.shudderIntensity = Math.min(
    1,
    motorShake +
      (state.stalling ? 0.72 : 0) +
      Math.min(0.42, aoaExcess * 1.5) +
      windGustShake +
      highSpeedFlutter * 0.85,
  );

  // Clean unpowered gliding preserves built-up momentum smoothly (scales with wings + earned momentum!)
  const momentumGlideSlip = !state.stalling ? 1 - state.momentumLevel * 0.34 : 1.0;
  const glideDragReduction =
    isUnpoweredGlide && !state.stalling
      ? Math.max(0.22, (0.76 - glideEff * 0.42) * momentumGlideSlip)
      : 1.0;

  const underwaterDragMult = isPowered
    ? stats.canHydroDive
      ? 1.32
      : 1.75
    : state.fuel > 0 && !engineOn
      ? stats.canHydroDive
        ? 1.85
        : 2.35
      : stats.canHydroDive
        ? 2.35
        : 4.0;
  const dragScale =
    (isUnderwater ? underwaterDragMult : transonicDrag) *
    level.windResistance *
    inducedDragFactor *
    glideDragReduction;
  const dragDecel =
    stats.dragCoeff * dragScale * effectiveSpeed * effectiveSpeed;

  // Deep underwater buoyancy: allows diving deep down to -24m+ and breaching smoothly back into open sky!
  const deepBuoyancyCushion =
    isUnderwater && state.y < -18 && isPowered ? 2.1 : 0;
  const gravity = isUnderwater
    ? (isPowered ? 2.6 : 6.4) - deepBuoyancyCushion
    : 21.4;
  const horizSpeed = Math.hypot(state.vx, state.vz);

  // Wing lift works best at clean shallow glide angles; built-up momentum & upgraded wings sustain long smooth glides!
  const pitchStallDrop = Math.max(0.18, 1 - Math.max(0, state.pitch - 0.86) * 1.65);
  const stallLiftMult = state.stalling ? 0.36 : 1.0;
  const glideLiftBoost =
    isUnpoweredGlide && !state.stalling
      ? 1 + glideEff * 0.64 + state.momentumLevel * 0.36
      : 1.0;
  const maxLiftCap =
    gravity *
    (isUnpoweredGlide
      ? 0.90 + glideEff * 0.14 + state.momentumLevel * 0.06
      : 0.92);
  const liftAccel =
    Math.min(
      maxLiftCap,
      (stats.liftCoeff *
        glideLiftBoost *
        horizSpeed *
        horizSpeed *
        pitchStallDrop *
        stallLiftMult) /
        effectiveMass,
    ) * (isUnderwater ? 0.65 : 1.0);

  // Gradual trajectory-preserving velocity alignment:
  // - Powered thrust smoothly bends the arc instead of forcefully straightening velocity into the nose
  // - Unpowered glide follows its natural ballistic/gliding momentum trajectory!
  const aeroAuthority = Math.min(1, effectiveSpeed / 24);
  const baseAlign = isUnderwater
    ? 4.4
    : isUnpoweredGlide
      ? (0.42 + glideEff * 0.64 + Math.min(0.85, stats.liftCoeff * 42)) *
        (0.45 + 0.55 * aeroAuthority) *
        (state.stalling ? 0.45 : 1.0)
      : (1.02 + crisp * 0.48 + Math.min(1.1, stats.liftCoeff * 48)) *
        (0.45 + 0.55 * aeroAuthority) *
        (state.stalling ? 0.45 : 1.0);
  const alignAlpha = Math.min(1, baseAlign * dt);

  state.vx += (fx * vMag - state.vx) * alignAlpha;
  state.vy += (fy * vMag - state.vy) * alignAlpha;
  state.vz += (fz * vMag - state.vz) * alignAlpha;

  state.vx += fx * thrustAccel * dt;
  state.vy += fy * thrustAccel * dt;
  state.vz += fz * thrustAccel * dt;

  // Apply dynamic crosswind & vertical thermal/downdraft push
  if (state.elapsed > 0.7 && !isUnderwater) {
    const windDriftFactor = 0.26 / Math.max(0.85, effectiveMass);
    state.vx += state.windX * windDriftFactor * dt;
    state.vy += state.windY * windDriftFactor * 0.68 * dt;
  }

  // Rail support during first 0.65s of slow liftoff so heavy starter missile climbs cleanly off the rail without sagging through the truck
  const railSupport = state.elapsed < 0.65 ? (1 - state.elapsed / 0.65) * gravity * 0.78 : 0;
  state.vy += (liftAccel + railSupport - gravity) * dt;

  // Apply aerodynamic drag
  const newMag = Math.hypot(state.vx, state.vy, state.vz);
  if (newMag > 0.1) {
    const damped = Math.max(0, newMag - dragDecel * dt);
    const scale = damped / newMag;
    state.vx *= scale;
    state.vy *= scale;
    state.vz *= scale;
  }

  // Natural trajectory-following glide orientation when unpowered:
  // Both pitch and yaw gently weathervane along the craft's velocity trajectory so it arcs smoothly
  // instead of fighting sideways or nose-diving abruptly!
  if (isUnpoweredGlide) {
    const horizPost = Math.max(8, Math.hypot(state.vx, state.vz));
    const glideAngle = Math.atan2(state.vy, horizPost);
    const velYaw = Math.max(-1.05, Math.min(1.05, Math.atan2(state.vx, Math.max(6, state.vz))));
    const pilotTrimming = Math.abs(input.steerY) > 0.08;
    const isStraightLevelRelease =
      !pilotTrimming && nearLevelFlight && !state.stalling && vMag > 14;
    if (isStraightLevelRelease) {
      // Gentle gradual dip when releasing controls straight-on (never accelerates nose-drop!)
      const gentleDipRate = Math.max(0.16, 0.44 - glideEff * 0.24);
      state.pitch += (glideAngle - state.pitch) * Math.min(1, gentleDipRate * dt);
    } else {
      const baseNoseFollow = Math.max(0.46, 1.45 - glideEff * 0.85);
      const noseFollowRate = baseNoseFollow * (pilotTrimming ? 0.38 : 0.72);
      state.pitch += (glideAngle - state.pitch) * Math.min(1, noseFollowRate * dt);
    }
    // Gently align nose heading with glide path so unpowered craft continues smoothly on its path
    if (Math.abs(input.steerX) < 0.08) {
      state.yaw += (velYaw - state.yaw) * Math.min(1, (0.55 + glideEff * 0.35) * dt);
    }
  }

  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;
  state.speed = Math.hypot(state.vx, state.vy, state.vz);
  if (state.speed > state.peakSpeed) {
    state.peakSpeed = state.speed;
  }

  // Soft corridor bounds
  if (state.x > 260) {
    state.x = 260;
    state.vx = Math.min(0, state.vx);
  } else if (state.x < -260) {
    state.x = -260;
    state.vx = Math.max(0, state.vx);
  }

  // 5. Water surface contact:
  // - Powered (main fuel burning OR auxiliary booster firing) or coasting with saved fuel:
  //   Plunge cleanly into deep water so players can dive deep underwater & breach back out!
  // - Empty fuel & no boost: Brief shallow skim if fast, then fizzle out (NO explosion)!
  const wasUnderwater = state.underwater;
  if (hasWater && state.y <= WATER_LEVEL && !wasUnderwater && state.elapsed > 0.35) {
    if (isPowered || (state.fuel > 0 && state.speed > 18)) {
      state.underwater = true;
      state.submergedUnpoweredTimer = 0;
      state.vx *= 0.92;
      state.vz *= 0.92;
      state.vy *= 0.74;
      state.speed = Math.hypot(state.vx, state.vy, state.vz);
      state.groundSkimSeconds += 0.6;
      result.enteredWater = true;
    } else if (
      (stats.canHydroDive && state.speed > 20) ||
      (state.speed > 32 && state.pitch > -0.58)
    ) {
      // High-speed unpowered shallow skim underwater before quenching/fizzling out
      state.underwater = true;
      state.submergedUnpoweredTimer = 0;
      state.vx *= 0.78;
      state.vz *= 0.78;
      state.vy *= 0.55;
      state.speed = Math.hypot(state.vx, state.vy, state.vz);
      result.enteredWater = true;
    } else {
      // Landing in water without fuel/momentum fizzles out cleanly (no fireball!)
      state.y = WATER_LEVEL - 0.35;
      state.underwater = true;
      state.crashed = true;
      state.impactKind = 'water';
      state.lastImpactPos = { x: state.x, y: WATER_LEVEL, z: state.z };
      result.impacted = true;
      result.waterFizzle = true;
      return result;
    }
  } else if (hasWater && state.y > WATER_LEVEL + 0.35 && wasUnderwater) {
    // Breaching cleanly back out of the ocean into open air!
    state.underwater = false;
    state.submergedUnpoweredTimer = 0;
    state.groundSkimSeconds += 0.8;
    result.exitedWater = true;
  }

  // Track deep underwater cruising vs unpowered water fizzle-out
  if (hasWater && state.underwater) {
    if (isPowered) {
      state.groundSkimSeconds += dt * 0.85;
      state.submergedUnpoweredTimer = 0;
    } else if (state.fuel > 0 && !engineOn && state.speed >= 10) {
      // Stealth fuel-saved coasting underwater stays alive while momentum holds (up to 1.8s)
      state.submergedUnpoweredTimer += dt;
      state.groundSkimSeconds += dt * 0.5;
      if (state.submergedUnpoweredTimer >= 1.8) {
        state.crashed = true;
        state.impactKind = 'water';
        state.lastImpactPos = { x: state.x, y: Math.min(WATER_LEVEL, state.y), z: state.z };
        result.impacted = true;
        result.waterFizzle = true;
        return result;
      }
    } else {
      state.submergedUnpoweredTimer += dt;
      const fizzleLimit = stats.canHydroDive ? 1.15 : 0.45;
      if (state.speed < 15 || state.submergedUnpoweredTimer >= fizzleLimit) {
        state.crashed = true;
        state.impactKind = 'water';
        state.lastImpactPos = { x: state.x, y: Math.min(WATER_LEVEL, state.y), z: state.z };
        result.impacted = true;
        result.waterFizzle = true;
        return result;
      }
    }
  }

  // 6. Ground / Seabed contact:
  // - While powered (burning fuel OR firing booster): perform a kinetic ground/seabed skim bounce!
  // - Once unpowered: Rule 3 shallow-angle 0.35s skid -> crater explosion, or seabed water fizzle!
  const groundY = sampleTerrainHeight(
    state.x,
    state.z,
    level.biome,
    level.seed,
    craters,
    level.secondaryBiome,
  );
  const clearance = state.y - Math.max(hasWater ? WATER_LEVEL : -500, groundY);
  if (
    clearance > 1 &&
    clearance <= EVENT_CONFIG.groundSkimAltitudeThreshold &&
    state.z > 55 &&
    !state.underwater
  ) {
    state.groundSkimSeconds += dt;
  }

  // 5b. Direct Physical Radar Station Collision (checked BEFORE ground bounce so flying into a radar dish blows it up!)
  for (let i = 0; i < layout.radars.length; i++) {
    const r = layout.radars[i];
    if (r.destroyed) continue;
    const rdx = state.x - r.x;
    const rdy = state.y - (r.y + 6.5);
    const rdz = state.z - r.z;
    const distToTower = Math.hypot(rdx, rdy, rdz);
    const hitRadius = (r.radius ?? 15) + 4.5;
    if (distToTower <= hitRadius) {
      r.destroyed = true;
      state.targetsDestroyed += 1;
      state.radarLockProgress = 0;
      if (!state.destroyedTargetIdsThisRun.includes(r.id)) {
        state.destroyedTargetIdsThisRun.push(r.id);
      }
      const isBullseye = distToTower <= 9.5;
      if (isBullseye) state.bullseyes += 1;

      result.impacted = true;
      result.radarHit = r;
      result.bullseye = isBullseye;
      state.crashed = true;
      state.impactKind = isBullseye ? 'bullseye' : 'target';
      state.lastImpactPos = { x: r.x, y: r.y + 5, z: r.z };
      return result;
    }
  }

  if (state.y <= groundY + 0.9 && state.elapsed > 0.35) {
    if (isPowered || (state.fuel > 0 && !state.underwater && state.speed > 6.5)) {
      // Ground-Skim / Seabed Bounce! Never blows up on ground touch while fuel or booster remains!
      state.y = groundY + 1.05;
      if (state.bounceCooldown <= 0) {
        const shallow = state.pitch > -0.42;
        const speedRetain = shallow ? 0.86 : 0.68;
        state.vx *= speedRetain;
        state.vz *= speedRetain;
        const minRebound = isPowered ? 9.0 : 7.0;
        state.vy = Math.max(minRebound, Math.abs(state.vy) * 0.58 + (isPowered ? 6.5 : 4.2));
        state.pitch = Math.max(0.14, Math.min(0.45, Math.abs(state.pitch) * 0.45 + 0.14));
        state.pitchVel = 0.24;
        state.shudderIntensity = 0.88;
        state.groundSkimSeconds += 1.2;
        state.bounceCooldown = 0.2;
        state.bounceCount += 1;
        state.speed = Math.hypot(state.vx, state.vy, state.vz);
        result.groundBounce = true;
      } else {
        state.vy = Math.max(4, state.vy);
      }
      return result;
    }

    if (state.underwater) {
      // Touching seabed while unpowered underwater fizzles out cleanly (no ground explosion)
      state.y = groundY + 0.45;
      state.crashed = true;
      state.impactKind = 'water';
      state.lastImpactPos = { x: state.x, y: groundY + 0.45, z: state.z };
      result.impacted = true;
      result.waterFizzle = true;
      return result;
    }

    if (state.pitch > SHALLOW_SKID_ANGLE_RAD && state.speed > 15) {
      // Trigger 0.35s shallow-angle terrain skid before detonating!
      state.skidding = true;
      state.skidTimer = 0;
      state.y = groundY + 0.65;
      state.vy = 0;
      result.skidStarted = true;
      return result;
    }
    state.y = groundY + 0.4;
    state.crashed = true;
    state.impactKind = 'ground';
    state.lastImpactPos = { x: state.x, y: groundY + 0.4, z: state.z };
    result.impacted = true;
    return result;
  }

  // Sky level floor crash
  if (level.biome === 'sky' && state.y <= -95) {
    state.crashed = true;
    state.impactKind = 'ground';
    state.lastImpactPos = { x: state.x, y: state.y, z: state.z };
    result.impacted = true;
    return result;
  }

  // 7. Optional Mid-Map Targets collision
  for (let i = 0; i < layout.targets.length; i++) {
    const t = layout.targets[i];
    if (t.destroyed) continue;
    if (t.patrolAmp > 0) {
      t.x = t.baseX + Math.sin(state.elapsed * t.patrolSpeed + i) * t.patrolAmp;
    }
    const dx = state.x - t.x;
    const dy = state.y - (t.y + t.radius * 0.4);
    const dz = state.z - t.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist <= t.radius + 7.0) {
      t.destroyed = true;
      state.targetsDestroyed += 1;
      if (!state.destroyedTargetIdsThisRun.includes(t.id)) {
        state.destroyedTargetIdsThisRun.push(t.id);
      }
      const isBullseye =
        dist <= Math.min(EVENT_CONFIG.bullseyeRadiusMeters, t.radius * 0.72);
      if (isBullseye) state.bullseyes += 1;

      result.impacted = true;
      result.targetHit = t;
      result.bullseye = isBullseye;
      state.crashed = true;
      state.impactKind = isBullseye ? 'bullseye' : 'target';
      state.lastImpactPos = { x: t.x, y: t.y + 4, z: t.z };
      return result;
    }
  }

  // 8. Rule 5: Multi-Chunk Boss Bounding Box Collision (destroys 1 intact chunk per hit!)
  const boss = layout.boss;
  const bdx = state.x - boss.x;
  const bdy = state.y - (boss.y + 12);
  const bdz = state.z - boss.z;
  if (
    boss.destroyedChunks < boss.totalChunks &&
    Math.hypot(bdx, bdy, bdz) <= boss.radius
  ) {
    boss.destroyedChunks += 1;
    state.bossChunkDestroyed = true;
    state.targetsDestroyed += 1;
    state.finished = true;
    state.impactKind = 'boss';
    state.lastImpactPos = { x: state.x, y: state.y, z: state.z };
    result.impacted = true;
    result.bossHit = true;
    return result;
  }

  // 9. Rule 5: Level-Clear Rule — Reaching >= levelFinishDistance ALWAYS triggers LEVEL_COMPLETE
  if (state.z >= level.distanceMeters) {
    state.finished = true;
    state.impactKind = 'finish';
    state.lastImpactPos = { x: state.x, y: state.y, z: state.z };
    result.impacted = true;
    return result;
  }

  // 10. Active Radar Cones & AA Flak (buffets trajectory downward; never explodes mid-air!)
  let inActiveRadar = false;
  for (let i = 0; i < layout.radars.length; i++) {
    const r = layout.radars[i];
    if (r.destroyed) continue;
    r.sweepAngle += r.sweepSpeed * dt;
    const distToRadar = Math.hypot(state.x - r.x, state.z - r.z);
    if (distToRadar < r.range) {
      const altitudeAboveRadar = state.y - r.y;
      const safeInWater = state.underwater;
      const safeInValley =
        !safeInWater && altitudeAboveRadar < r.minSafeAltitude;
      if (!safeInWater && !safeInValley) {
        inActiveRadar = true;
        r.triggered = true;
      } else if (!r.evaded && state.z > r.z) {
        r.evaded = true;
        state.radarEvadedCount += 1;
      }
    } else if (state.z > r.z + r.range && !r.evaded && !r.triggered) {
      r.evaded = true;
      state.radarEvadedCount += 1;
    }
  }

  if (inActiveRadar) {
    state.radarLockProgress = Math.min(
      1,
      state.radarLockProgress + 0.54 * stats.radarLockRateMultiplier * dt,
    );
    if (state.radarLockProgress >= 1) {
      // Flak burst violently jolts pitch/yaw & bleeds airspeed (never illegal mid-air run termination)
      state.radarLockProgress = 0.25;
      state.vy -= 16;
      state.vz *= 0.82;
      state.pitchVel -= 0.75;
      state.yawVel += (state.x >= 0 ? -1 : 1) * 0.85;
      state.shudderIntensity = 1;
      result.flakBuffet = true;
    }
  } else {
    state.radarLockProgress = Math.max(0, state.radarLockProgress - 0.48 * dt);
  }

  return result;
}
