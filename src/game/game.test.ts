import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOSTER_UNLOCK_GEM_COST,
  BOOSTER_UPGRADE_GEM_COSTS,
  CRATE_TIERS,
  LEVEL_CATALOG,
  MAX_BOOSTER_LEVEL,
  MAX_UPGRADE_TIER,
  UPGRADE_BASE_COSTS,
  WHEEL_SEGMENTS,
  WHEEL_SPIN_GEM_COST,
} from './config';
import {
  advanceSaveToNextLevel,
  calculateRunPayout,
  commitBoosterGem,
  computeFlightStats,
  createDefaultSave,
  getBoosterUpgradeCost,
  getBossChunkCount,
  getLevelById,
  getLevelScale,
  getUpgradeCost,
  getUpgradeMilestoneLabel,
  rollCrateReward,
  rollSpinWheel,
  upgradeBooster,
} from './economy';
import {
  CRATER_MAX_DEPTH_METERS,
  CRATER_RADIUS_METERS,
  createInitialFlightState,
  generateLevelLayout,
  getTerrainBiomeBlend,
  sampleTerrainHeight,
  SKID_DURATION_SECONDS,
  stepFlightPhysics,
  triggerStageJettison,
} from './physics';

test('Rule 4: Exact 25-35 tier micro-economy cost formula Math.floor(baseCost * 3.2^levelIndex * 1.21^(tier-1))', () => {
  assert.equal(UPGRADE_BASE_COSTS.shape, 8);
  assert.equal(UPGRADE_BASE_COSTS.fuel, 8);
  assert.equal(UPGRADE_BASE_COSTS.profit, 10);
  assert.equal(MAX_UPGRADE_TIER, 60);

  for (let lvlIdx = 0; lvlIdx < 4; lvlIdx++) {
    const scale = Math.pow(3.2, lvlIdx);
    assert.equal(getLevelScale(lvlIdx), scale);
    for (const kind of ['shape', 'fuel', 'profit'] as const) {
      const base = UPGRADE_BASE_COSTS[kind];
      for (const tier of [1, 5, 10, 20, 30, 35]) {
        assert.equal(
          getUpgradeCost(kind, tier, lvlIdx),
          Math.floor(base * scale * Math.pow(1.21, tier - 1)),
        );
      }
    }
  }
});

test('Rule 4: Starter Nerf Rule at tier=1 yields fuelBurnTime=2.2s, peak ~105 km/h, and 85m-130m landing', () => {
  const save = createDefaultSave();
  assert.equal(save.shapeTier, 1);
  assert.equal(save.fuelTier, 1);
  assert.equal(save.profitTier, 1);

  const level = getLevelById(1);
  const stats = computeFlightStats(save);
  assert.equal(Number(stats.fuelSeconds.toFixed(2)), 2.2);

  const layout = generateLevelLayout(level, 0);
  const state = createInitialFlightState(level, stats, 0, 36);

  let cutoffObserved = false;
  let steps = 0;
  while (!state.crashed && !state.finished && steps < 2500) {
    const res = stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
      1 / 60,
    );
    if (res.fuelCutoffJustHappened) {
      cutoffObserved = true;
      // Rule 3: Fuel hitting 0 must NEVER explode or end the run mid-air!
      assert.equal(state.crashed, false);
      assert.equal(state.finished, false);
    }
    steps++;
  }

  const peakKmh = Math.round(state.peakSpeed * 3.6);
  assert.ok(cutoffObserved, 'Fuel cutoff must happen cleanly before ground impact');
  assert.ok(state.crashed, 'Run must end on physical ground/water contact');
  assert.ok(
    peakKmh >= 92 && peakKmh <= 120,
    `Expected starter peak speed ~105 km/h, got ${peakKmh} km/h`,
  );
  assert.ok(
    state.z >= 85 && state.z <= 130,
    `Expected starter landing 85m-130m, got ${Math.round(state.z)}m`,
  );

  // Slow launch & physics mastery check: initial liftoff is slow (<15 km/h) and a stalled 76° arc flies shorter than optimal 36°
  const initCheck = createInitialFlightState(level, stats, 0, 36);
  assert.ok(initCheck.speed * 3.6 < 15, `Expected slow rail liftoff (<15 km/h), got ${initCheck.speed * 3.6}`);

  const badState = createInitialFlightState(level, stats, 0, 76);
  const badLayout = generateLevelLayout(level, 0);
  let badSteps = 0;
  while (!badState.crashed && !badState.finished && badSteps < 2500) {
    stepFlightPhysics(
      badState,
      level,
      stats,
      badLayout,
      { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
      1 / 60,
    );
    badSteps++;
  }
  assert.ok(
    state.z > badState.z + 18,
    `Optimal arc (${Math.round(state.z)}m) should substantially beat stalled steep launch (${Math.round(badState.z)}m)`,
  );
});

test('Rule 4 & Challenge: Tier 30 still requires active crosswind & glide piloting to reach 5,000m finish', () => {
  const save = { ...createDefaultSave(), shapeTier: 30, fuelTier: 30, profitTier: 25 };
  const starterStats = computeFlightStats(createDefaultSave());
  const stats = computeFlightStats(save);
  assert.ok(
    stats.handlingCrispness > starterStats.handlingCrispness + 0.35,
    'Upgrades should substantially tighten clunky starter handling',
  );
  assert.ok(
    stats.motorWobble < starterStats.motorWobble * 0.5,
    'Upgrades should reduce crude rocket motor wobble',
  );

  const level = getLevelById(1);

  // Hands-off Tier 30 should NOT trivially auto-clear 5,000m due to wind shear & glide discipline
  const idleLayout = generateLevelLayout(level, 0);
  const idleState = createInitialFlightState(level, stats, 0, 32);
  let idleSteps = 0;
  while (!idleState.crashed && !idleState.finished && idleSteps < 6000) {
    stepFlightPhysics(
      idleState,
      level,
      stats,
      idleLayout,
      { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
      1 / 60,
    );
    idleSteps++;
  }
  assert.equal(
    idleState.finished,
    false,
    `Hands-off Tier 30 should remain challenging and not auto-finish (reached ${Math.round(idleState.z)}m)`,
  );

  // Actively piloted Tier 30 fighting crosswind and trimming glide reaches 5,000m finish
  const skilledLayout = generateLevelLayout(level, 0);
  const skilledState = createInitialFlightState(level, stats, 0, 32);
  let steps = 0;
  while (!skilledState.crashed && !skilledState.finished && steps < 6500) {
    const steerX = Math.max(-0.5, Math.min(0.5, -skilledState.x * 0.015 - skilledState.yaw * 1.4));
    const steerY =
      skilledState.fuel <= 0
        ? skilledState.pitch < -0.14
          ? -0.35
          : skilledState.pitch > 0.05
            ? 0.3
            : 0
        : 0;
    stepFlightPhysics(
      skilledState,
      level,
      stats,
      skilledLayout,
      { steerX, steerY, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
      1 / 60,
    );
    steps++;
  }

  assert.ok(
    skilledState.z >= 4500 || skilledState.finished,
    `Expected actively piloted tier 30 craft to reach finish zone, reached ${Math.round(skilledState.z)}m`,
  );
});

test('Clunky Inertia, Servo Lag & Aerodynamic Stall punish sloppy flying', () => {
  const save = createDefaultSave();
  const level = getLevelById(1);
  const stats = computeFlightStats(save);
  const layout = generateLevelLayout(level, 0);
  const state = createInitialFlightState(level, stats, 0, 36);

  // Build some airspeed first, then apply pitch input and release to verify rotational inertia carryover
  for (let i = 0; i < 60; i++) {
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
      1 / 60,
    );
  }
  for (let i = 0; i < 15; i++) {
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: -1, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
      1 / 60,
    );
  }
  assert.ok(
    state.smoothedSteerY < -0.2 && state.smoothedSteerY > -0.95,
    `Starter servo should lag behind raw input, got ${state.smoothedSteerY}`,
  );
  const pitchAtRelease = state.pitch;
  stepFlightPhysics(
    state,
    level,
    stats,
    layout,
    { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
    1 / 60,
  );
  assert.ok(
    state.pitch > pitchAtRelease,
    'Clunky angular inertia should carry nose slightly past stick release',
  );

  // Hard sustained pull-up triggers aerodynamic stall & shudder
  let observedStall = false;
  for (let i = 0; i < 120 && !state.crashed; i++) {
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: -1, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
      1 / 60,
    );
    if (state.stalling) observedStall = true;
  }
  assert.equal(observedStall, true, 'Aggressive pull-up on starter rocket must trigger aerodynamic stall');
});

test('Rule 3: Shallow-angle ground contact skids for 0.35s before detonating & craters depress terrain by -1.4m', () => {
  const save = createDefaultSave();
  const level = getLevelById(3); // Desert ground
  const stats = computeFlightStats(save);
  const layout = generateLevelLayout(level, 0);
  const state = createInitialFlightState(level, stats, 0, 15);

  const groundY = sampleTerrainHeight(0, 120, level.biome, level.seed, undefined, level.secondaryBiome);
  state.elapsed = 1.5;
  state.fuel = 0; // Fuel exhausted -> unpowered ground contact skids then detonates
  state.x = 0;
  state.z = 120;
  state.y = groundY + 0.5;
  state.pitch = (-10 * Math.PI) / 180; // shallow (> -22 deg)
  state.vx = 0;
  state.vy = -5;
  state.vz = 28; // speed > 15 m/s
  state.speed = 28;

  const firstRes = stepFlightPhysics(
    state,
    level,
    stats,
    layout,
    { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
    0.05,
  );
  assert.equal(firstRes.skidStarted, true);
  assert.equal(state.skidding, true);
  assert.equal(state.crashed, false, 'Must skid 0.35s before detonating');

  let skidElapsed = 0;
  while (state.skidding && skidElapsed < 1.0) {
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
      0.05,
    );
    skidElapsed += 0.05;
  }
  assert.equal(state.crashed, true);
  assert.ok(
    skidElapsed >= SKID_DURATION_SECONDS - 0.001,
    `Expected >= 0.35s skid, got ${skidElapsed}`,
  );

  // Crater depression check (-1.4m at center, 0 outside 6m radius)
  const beforeH = sampleTerrainHeight(20, 200, level.biome, level.seed);
  const craters = [{ x: 20, z: 200, radius: CRATER_RADIUS_METERS, depth: CRATER_MAX_DEPTH_METERS }];
  const centerH = sampleTerrainHeight(20, 200, level.biome, level.seed, craters);
  const outsideH = sampleTerrainHeight(27, 200, level.biome, level.seed, craters);
  assert.ok(Math.abs(beforeH - centerH - 1.4) < 0.001);
  assert.equal(outsideH, sampleTerrainHeight(27, 200, level.biome, level.seed));
});

test('Rule 5: Multi-Chunk Bosses (2-6 chunks), 3x Demolition Jackpot, Distance Clear & Level Cash Reset', () => {
  assert.equal(getBossChunkCount(0), 2);
  assert.equal(getBossChunkCount(1), 3);
  assert.equal(getBossChunkCount(2), 4);
  assert.equal(getBossChunkCount(3), 5);
  assert.equal(getBossChunkCount(4), 6);
  assert.equal(getBossChunkCount(10), 6);

  // Distance >= levelFinishDistance always triggers LEVEL_COMPLETE even with intact targets/boss
  const save = createDefaultSave();
  const level = getLevelById(1);
  const stats = computeFlightStats(save);
  const layout = generateLevelLayout(level, 0);
  const state = createInitialFlightState(level, stats, 0, 20);
  state.elapsed = 10;
  state.x = 120; // fly past boss laterally
  state.y = 60;
  state.z = level.distanceMeters - 1;
  state.vz = 50;
  stepFlightPhysics(
    state,
    level,
    stats,
    layout,
    { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
    0.05,
  );
  assert.equal(state.finished, true);
  assert.equal(state.impactKind, 'finish');

  // Boss payout + 3x Demolition Jackpot math
  const lvl3 = getLevelById(3); // levelIndex = 2
  const payout = calculateRunPayout(save, lvl3, {
    distanceMeters: lvl3.distanceMeters,
    levelDistanceMeters: lvl3.distanceMeters,
    peakSpeedKmh: 280,
    groundSkimSeconds: 0,
    targetsDestroyed: 1,
    bullseyes: 0,
    bossChunkDestroyed: true,
    bossTotalChunks: 4,
    bossChunksDestroyedAfterRun: 4,
    bossFullyDemolishedThisRun: true,
    levelCleared: true,
    isFirstClear: false,
    radarEvadedCount: 0,
    precisionBonusPct: 0,
    impactKind: 'boss',
  });
  const expectedScale = Math.pow(3.2, 2);
  assert.equal(payout.bossCash, Math.floor(25 * expectedScale));
  assert.equal(payout.bossCores, 1 + Math.floor(2 / 2)); // 2
  assert.equal(payout.demolitionJackpotCores, 6); // 3x jackpot!

  // Level-Advance Cash Reset Rule preserves Tech Cores & Hardware, resets tiers=1, overwrites cash
  const richSave = {
    ...createDefaultSave(),
    cash: 999999,
    cores: 42,
    shapeTier: 28,
    fuelTier: 31,
    profitTier: 22,
    unlockedHardware: { precisionIgnition: true, stageJettison: true, hydroDive: false },
  };
  const nextSave = advanceSaveToNextLevel(richSave, 2); // levelIndex = 1
  assert.equal(nextSave.currentLevelId, 2);
  assert.equal(nextSave.cores, 42);
  assert.equal(nextSave.unlockedHardware.precisionIgnition, true);
  assert.equal(nextSave.shapeTier, 1);
  assert.equal(nextSave.fuelTier, 1);
  assert.equal(nextSave.profitTier, 1);
  assert.equal(nextSave.cash, Math.floor(8 * Math.pow(3.2, 1)));
});

test('Stage Jettison & Crate/Wheel sanity checks', () => {
  const save = createDefaultSave();
  const level = getLevelById(1);
  const stats = computeFlightStats(save);
  const state = createInitialFlightState(level, stats, 0, 35);
  assert.equal(triggerStageJettison(state), true);
  assert.equal(triggerStageJettison(state), false);
  assert.ok(rollCrateReward('recon', () => 0.5).cash > 0);
  assert.ok(rollSpinWheel(() => 0.25).segment.label.length > 0);
  assert.ok(LEVEL_CATALOG.length === 12);
});

test('Powered ground-skim bounce while fuel remains (no instant explosion)', () => {
  const save = createDefaultSave();
  const level = getLevelById(2); // Desert -> Mountain solid ground
  const stats = computeFlightStats(save);
  const layout = generateLevelLayout(level, 0);
  const state = createInitialFlightState(level, stats, 0, 15);

  const groundY = sampleTerrainHeight(0, 160, level.biome, level.seed, undefined, level.secondaryBiome);
  state.elapsed = 0.9;
  state.fuel = 1.4; // Fuel still burning!
  state.x = 0;
  state.z = 160;
  state.y = groundY + 0.3;
  state.pitch = (-14 * Math.PI) / 180;
  state.vx = 0;
  state.vy = -6;
  state.vz = 32;
  state.speed = 32.5;

  const res = stepFlightPhysics(
    state,
    level,
    stats,
    layout,
    { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
    0.05,
  );
  assert.equal(res.groundBounce, true, 'Powered ground contact should bounce/skim instead of exploding');
  assert.equal(state.crashed, false, 'Must NOT blow up on ground touch while fuel remains');
  assert.equal(state.skidding, false);
  assert.equal(state.bounceCount, 1);
  assert.ok(state.vy > 0, `Expected upward rebound velocity after skim bounce, got vy=${state.vy}`);
});

test('Upgrade-driven post-fuel gliding scales strongly with CRAFT upgrades', () => {
  const level = getLevelById(2); // Solid desert terrain
  const baseSave = createDefaultSave();
  const upgradedSave = { ...baseSave, shapeTier: 24 };
  const baseStats = computeFlightStats(baseSave);
  const upgradedStats = computeFlightStats(upgradedSave);

  assert.ok(
    upgradedStats.glideEfficiency > baseStats.glideEfficiency + 0.35,
    `Expected upgraded craft to have much higher glideEfficiency (${upgradedStats.glideEfficiency} vs ${baseStats.glideEfficiency})`,
  );

  const runGlide = (stats: ReturnType<typeof computeFlightStats>) => {
    const layout = generateLevelLayout(level, 0);
    const s = createInitialFlightState(level, stats, 0, 10);
    s.elapsed = 2.0;
    s.fuel = 0;
    s.fuelCutoffTriggered = true;
    s.x = 0;
    s.z = 100;
    s.y = 85;
    s.pitch = -0.04;
    s.vx = 0;
    s.vy = -1.5;
    s.vz = 58;
    s.speed = 58;
    let steps = 0;
    while (!s.crashed && !s.finished && steps < 4000) {
      const steerY = s.pitch < -0.1 ? -0.3 : s.pitch > 0.04 ? 0.25 : 0;
      stepFlightPhysics(
        s,
        level,
        stats,
        layout,
        { steerX: 0, steerY, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
        1 / 60,
      );
      steps++;
    }
    return s.z - 100;
  };

  const starterGlide = runGlide(baseStats);
  const upgradedGlide = runGlide(upgradedStats);
  assert.ok(
    upgradedGlide > starterGlide * 1.45,
    `Expected upgraded craft to glide much farther after fuel cutoff (${Math.round(upgradedGlide)}m vs ${Math.round(starterGlide)}m)`,
  );
});

test('10-tab part upgrades, 30-level new missile evolution, and distinct mixed-terrain levels', () => {
  assert.equal(getUpgradeMilestoneLabel('shape', 9), null);
  const part10 = getUpgradeMilestoneLabel('shape', 10);
  assert.ok(part10 && !part10.isNewMissile);
  const part20 = getUpgradeMilestoneLabel('shape', 20);
  assert.ok(part20 && !part20.isNewMissile);
  const missile30 = getUpgradeMilestoneLabel('shape', 30);
  assert.ok(missile30 && missile30.isNewMissile);
  const missile60 = getUpgradeMilestoneLabel('shape', 60);
  assert.ok(missile60 && missile60.isNewMissile);

  // Consecutive levels always change primary terrain biome
  for (let i = 1; i < LEVEL_CATALOG.length; i++) {
    assert.notEqual(
      LEVEL_CATALOG[i].biome,
      LEVEL_CATALOG[i - 1].biome,
      `Level ${LEVEL_CATALOG[i].id} should differ in primary biome from Level ${LEVEL_CATALOG[i - 1].id}`,
    );
  }

  // Mixed-biome smoothstep blend rises downrange from 0 to 1
  const lvl1 = getLevelById(1);
  assert.ok(lvl1.secondaryBiome, 'Level 1 should support mixed downrange terrain');
  assert.equal(getTerrainBiomeBlend(500, lvl1.secondaryBiome, lvl1.biome), 0);
  const midBlend = getTerrainBiomeBlend(2150, lvl1.secondaryBiome, lvl1.biome);
  assert.ok(midBlend > 0.3 && midBlend < 0.7, `Expected smooth mid-range blend, got ${midBlend}`);
  assert.equal(getTerrainBiomeBlend(3500, lvl1.secondaryBiome, lvl1.biome), 1);
});

test('Underwater diving, skimming in/out, and unpowered water fizzle-out', () => {
  const save = { ...createDefaultSave(), shapeTier: 8, fuelTier: 8 };
  const level = getLevelById(4); // Naval open ocean
  const stats = computeFlightStats(save);
  const layout = generateLevelLayout(level, 0);

  // 1. Powered plunge into ocean enters underwater without crashing, then pulling up breaches back out!
  const diveState = createInitialFlightState(level, stats, 0, 15);
  diveState.elapsed = 0.8;
  diveState.fuel = 2.0;
  diveState.x = 0;
  diveState.z = 260;
  diveState.y = 0.25;
  diveState.pitch = -0.18;
  diveState.vx = 0;
  diveState.vy = -8;
  diveState.vz = 42;
  diveState.speed = 42.7;

  const enterRes = stepFlightPhysics(
    diveState,
    level,
    stats,
    layout,
    { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
    0.05,
  );
  assert.equal(enterRes.enteredWater, true, 'Powered water contact should enter underwater cleanly');
  assert.equal(diveState.underwater, true);
  assert.equal(diveState.crashed, false);

  // Pull nose upward while burning underwater -> breaches back out into air!
  diveState.pitch = 0.32;
  diveState.vy = 14;
  diveState.y = -0.1;
  let breached = false;
  for (let i = 0; i < 20 && !breached; i++) {
    const r = stepFlightPhysics(
      diveState,
      level,
      stats,
      layout,
      { steerX: 0, steerY: -0.8, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
      0.05,
    );
    if (r.exitedWater) breached = true;
  }
  assert.equal(breached, true, 'Pulling up underwater should breach cleanly back out into open air');
  assert.equal(diveState.underwater, false);
  assert.equal(diveState.crashed, false);

  // 2. Unpowered water landing fizzles out cleanly (impactKind === 'water', waterFizzle === true)
  const fizzleState = createInitialFlightState(level, stats, 0, 15);
  fizzleState.elapsed = 3.0;
  fizzleState.fuel = 0;
  fizzleState.fuelCutoffTriggered = true;
  fizzleState.x = 0;
  fizzleState.z = 300;
  fizzleState.y = 0.2;
  fizzleState.pitch = -0.35;
  fizzleState.vx = 0;
  fizzleState.vy = -8;
  fizzleState.vz = 18;
  fizzleState.speed = 19.7;

  const fizzleRes = stepFlightPhysics(
    fizzleState,
    level,
    stats,
    layout,
    { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
    0.05,
  );
  assert.equal(fizzleRes.impacted, true);
  assert.equal(fizzleRes.waterFizzle, true, 'Fuel-spent water landing must fizzle out');
  assert.equal(fizzleState.impactKind, 'water');
  assert.equal(fizzleState.crashed, true);
});

test('Tickets unified into Gems and Supply Crates / Spin Wheel cannot loop infinitely', () => {
  const fresh = createDefaultSave();
  assert.equal(fresh.tickets, 0, 'No separate starting tickets; Gems only');
  assert.equal(fresh.cores, 0, 'Fresh save starts at 0 Gems to preserve slow-burn slog');

  // Every crate tier returns 0 gems (impossible to self-fund/loop) and modest cash
  for (const tier of CRATE_TIERS) {
    assert.ok(tier.gemCost >= 3, `${tier.id} crate should require earned Gems`);
    const reward = rollCrateReward(tier.id, () => 0.99, 0);
    assert.equal(reward.cores, 0, `${tier.id} crate must never refund Gems`);
    assert.ok(reward.cash <= tier.cashRange[1], `${tier.id} Level 1 cash reward must stay modest`);
  }

  // No wheel segment can refund >= spin cost in Gems
  for (const seg of WHEEL_SEGMENTS) {
    if (seg.rewardType === 'gems') {
      assert.ok(
        seg.amount < WHEEL_SPIN_GEM_COST,
        `Wheel gem prize (${seg.amount}) must stay strictly below spin cost (${WHEEL_SPIN_GEM_COST})`,
      );
    }
  }
});

test('Gentle straight-on release dip: letting go near level dips slowly instead of nose-diving fast', () => {
  const save = { ...createDefaultSave(), shapeTier: 12, fuelTier: 8 };
  const level = getLevelById(2);
  const stats = computeFlightStats(save);
  const layout = generateLevelLayout(level, 0);

  const state = createInitialFlightState(level, stats, 0, 15);
  state.elapsed = 3.0;
  state.fuel = 0;
  state.fuelCutoffTriggered = true;
  state.x = 0;
  state.z = 220;
  state.y = 95;
  state.pitch = 0.0; // Flying straight on
  state.vx = 0;
  state.vy = 0;
  state.vz = 36;
  state.speed = 36;

  // Step 0.5 seconds (30 ticks) with stick completely released
  for (let i = 0; i < 30; i++) {
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
      1 / 60,
    );
  }

  const pitchDeg = (state.pitch * 180) / Math.PI;
  assert.ok(
    pitchDeg < -0.5 && pitchDeg > -14,
    `Expected gentle gradual dip (-0.5° to -14°) after 0.5s hands-off straight flight, got ${pitchDeg.toFixed(1)}°`,
  );
  assert.ok(
    state.y > 90,
    `Expected minimal altitude drop over 0.5s gentle glide (started 95m, got ${state.y.toFixed(1)}m)`,
  );
});

test('Restrained mid-game speed curve: Craft L18 / Fuel L9 stays controllable and not overly fast', () => {
  const starterSave = createDefaultSave();
  const midSave = { ...starterSave, shapeTier: 18, fuelTier: 9, profitTier: 10 };
  const level = getLevelById(1);
  const starterStats = computeFlightStats(starterSave);
  const midStats = computeFlightStats(midSave);

  const runFlight = (stats: ReturnType<typeof computeFlightStats>) => {
    const layout = generateLevelLayout(level, 0);
    const s = createInitialFlightState(level, stats, 0, 34);
    let steps = 0;
    while (!s.crashed && !s.finished && steps < 4000) {
      stepFlightPhysics(
        s,
        level,
        stats,
        layout,
        { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1 },
        1 / 60,
      );
      steps++;
    }
    return { peakKmh: Math.round(s.peakSpeed * 3.6), dist: Math.round(s.z) };
  };

  const starterRun = runFlight(starterStats);
  const midRun = runFlight(midStats);

  assert.ok(
    midRun.peakKmh <= 185,
    `Craft L18 / Fuel L9 should stay noticeably slower & controllable (<= 185 km/h), got ${midRun.peakKmh} km/h`,
  );
  assert.ok(
    midRun.dist > starterRun.dist * 2.2,
    `Craft L18 / Fuel L9 (${midRun.dist}m) should still fly significantly farther than starter (${starterRun.dist}m)`,
  );
});

test('Saveable mid-flight fuel: engineEnabled=false freezes fuel drain and re-engaging resumes burn', () => {
  const save = { ...createDefaultSave(), shapeTier: 10, fuelTier: 10 };
  const level = getLevelById(2);
  const stats = computeFlightStats(save);
  const layout = generateLevelLayout(level, 0);
  const state = createInitialFlightState(level, stats, 0, 32);

  // Burn for 0.5s
  for (let i = 0; i < 30; i++) {
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
      1 / 60,
    );
  }
  const savedFuelBefore = state.fuel;
  assert.ok(savedFuelBefore > 0.5 && savedFuelBefore < stats.fuelSeconds);

  // Cut engine to save fuel for 1.0s while gliding
  for (let i = 0; i < 60; i++) {
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: false },
      1 / 60,
    );
  }
  assert.equal(state.fuel, savedFuelBefore, 'Fuel must remain 100% frozen while engine is turned off to save fuel');
  assert.equal(state.engineEnabled, false);

  // Re-engage engine -> fuel resumes burning and speed rises
  const speedBeforeReignite = state.speed;
  for (let i = 0; i < 30; i++) {
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
      1 / 60,
    );
  }
  assert.ok(state.fuel < savedFuelBefore - 0.3, 'Fuel must resume burning once engine is toggled back on');
  assert.ok(state.speed > speedBeforeReignite, 'Re-engaging saved fuel must restore acceleration');
});

test('Gem-only Auxiliary Booster: 5-Gem commit unlock, steep upgrades, level persistence, and fuel-free demanding boost', () => {
  assert.equal(BOOSTER_UNLOCK_GEM_COST, 5);
  assert.equal(MAX_BOOSTER_LEVEL, 5);
  assert.deepEqual(BOOSTER_UPGRADE_GEM_COSTS, [0, 8, 14, 22, 35]);

  let save = { ...createDefaultSave(), cores: 90 };
  assert.equal(save.boosterGemsCommitted, 0);
  assert.equal(save.boosterLevel, 0);

  // Commit first 4 Gems -> still locked until 5/5
  for (let i = 1; i <= 4; i++) {
    save = commitBoosterGem(save);
    assert.equal(save.boosterGemsCommitted, i);
    assert.equal(save.boosterLevel, 0);
  }

  // 5th Gem unlocks LV 1
  save = commitBoosterGem(save);
  assert.equal(save.boosterGemsCommitted, 5);
  assert.equal(save.boosterLevel, 1);
  assert.equal(save.cores, 85);

  // Steep Gem upgrades LV 1 -> LV 5 (8 + 14 + 22 + 35 = 79 Gems)
  for (const expectedCost of [8, 14, 22, 35]) {
    assert.equal(getBoosterUpgradeCost(save.boosterLevel), expectedCost);
    const prevLevel: number = save.boosterLevel;
    const prevGems: number = save.cores;
    save = upgradeBooster(save);
    assert.equal(save.boosterLevel, prevLevel + 1);
    assert.equal(save.cores, prevGems - expectedCost);
  }
  assert.equal(save.boosterLevel, 5);
  assert.equal(save.cores, 6); // 85 - 79 = 6

  // Preserved when advancing to next level
  const advanced = advanceSaveToNextLevel(save, 2);
  assert.equal(advanced.boosterLevel, 5);
  assert.equal(advanced.boosterGemsCommitted, 5);

  // Booster works WITHOUT fuel (fuel = 0) and induces demanding high-torque wobble
  const lv1BoosterSave = { ...createDefaultSave(), shapeTier: 8, fuelTier: 6, boosterGemsCommitted: 5, boosterLevel: 1 };
  const stats = computeFlightStats(lv1BoosterSave);
  assert.ok(stats.boosterChargeSeconds >= 0.9 && stats.boosterThrust >= 40);

  const level = getLevelById(2);
  const layout = generateLevelLayout(level, 0);
  const state = createInitialFlightState(level, stats, 0, 20);
  state.elapsed = 3.0;
  state.fuel = 0; // Zero fuel!
  state.fuelCutoffTriggered = true;
  state.x = 0;
  state.z = 260;
  state.y = 70;
  state.pitch = 0.05;
  state.vx = 0;
  state.vy = 1;
  state.vz = 24;
  state.speed = 24;

  const startCharge = state.boosterCharge;
  const startSpeed = state.speed;
  let maxShudder = 0;
  let maxYawVel = 0;
  for (let i = 0; i < 30; i++) {
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: false, boostActive: true },
      1 / 60,
    );
    maxShudder = Math.max(maxShudder, state.shudderIntensity);
    maxYawVel = Math.max(maxYawVel, Math.abs(state.yawVel));
  }
  assert.equal(state.fuel, 0, 'Booster must run completely independent of main fuel');
  assert.ok(state.boosterCharge < startCharge - 0.35, 'Booster charge must drain while boosting');
  assert.ok(state.speed > startSpeed + 10, `Booster must accelerate craft with zero fuel (${startSpeed} -> ${state.speed})`);
  assert.ok(maxShudder >= 0.55 && maxYawVel > 0.02, 'Booster must introduce demanding high-torque shudder & wobble');
});

test('Deep ocean channels allow diving well below -10m and breaching back into open air', () => {
  // Check ocean depth across water biomes
  for (const levelId of [1, 4, 5]) {
    const level = getLevelById(levelId);
    let deepest = 0;
    for (let z = 180; z <= 1400; z += 40) {
      const h = sampleTerrainHeight(0, z, level.biome, level.seed, undefined, level.secondaryBiome);
      if (h < deepest) deepest = h;
    }
    assert.ok(
      deepest <= -20,
      `Level ${levelId} (${level.biome}) ocean should be genuinely deep (<= -20m), got deepest=${deepest.toFixed(1)}m`,
    );
  }

  // Simulate diving deep underwater in Naval Ocean (Level 4) past -10m, then climbing back out
  const save = { ...createDefaultSave(), shapeTier: 12, fuelTier: 12 };
  const level = getLevelById(4);
  const stats = computeFlightStats(save);
  const layout = generateLevelLayout(level, 0);
  const state = createInitialFlightState(level, stats, 0, 15);
  state.elapsed = 1.0;
  state.fuel = 4.0;
  state.x = 0;
  state.z = 360;
  state.y = 0.2;
  state.pitch = -0.55;
  state.vx = 0;
  state.vy = -14;
  state.vz = 32;
  state.speed = 35;

  let deepestY = 0;
  for (let i = 0; i < 65 && !state.crashed; i++) {
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: 0.35, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
      1 / 60,
    );
    if (state.y < deepestY) deepestY = state.y;
  }
  assert.equal(state.crashed, false, 'Rocket should dive deeply underwater without colliding with shallow seafloor');
  assert.equal(state.underwater, true);
  assert.ok(deepestY <= -9.5, `Expected deep underwater dive <= -9.5m, got ${deepestY.toFixed(1)}m`);

  // Pull hard upward to climb from deep water and breach back into open air
  let breached = false;
  for (let i = 0; i < 160 && !state.crashed && !breached; i++) {
    const r = stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY: -1.0, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
      1 / 60,
    );
    if (r.exitedWater) breached = true;
  }
  assert.equal(breached, true, 'Rocket should be able to pull up from deep underwater and breach back out into open air');
  assert.equal(state.underwater, false);
});

test('Destroyed buildings/targets stay permanently removed from the level without shifting remaining targets', () => {
  const level = getLevelById(2);
  const fullLayout = generateLevelLayout(level, 0, []);
  assert.ok(fullLayout.targets.length >= 4, 'Expected multiple mid-map targets in level 2');

  const victim = fullLayout.targets[1];
  const neighbor = fullLayout.targets[2];

  // Blow up victim target in-flight and verify it is recorded in destroyedTargetIdsThisRun
  const save = { ...createDefaultSave(), shapeTier: 10, fuelTier: 10 };
  const stats = computeFlightStats(save);
  const state = createInitialFlightState(level, stats, 0, 20);
  state.elapsed = 1.5;
  state.x = victim.x;
  state.y = victim.y + victim.radius * 0.4;
  state.z = victim.z - 2;
  state.vx = 0;
  state.vy = 0;
  state.vz = 40;
  state.speed = 40;

  const hitRes = stepFlightPhysics(
    state,
    level,
    stats,
    fullLayout,
    { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
    1 / 60,
  );
  assert.equal(hitRes.impacted, true);
  assert.equal(hitRes.targetHit?.id, victim.id);
  assert.deepEqual(state.destroyedTargetIdsThisRun, [victim.id]);

  // Regenerating level layout with persisted destroyedTargetIds permanently removes victim while keeping neighbor coordinates identical
  const nextRunLayout = generateLevelLayout(level, 0, state.destroyedTargetIdsThisRun);
  assert.equal(nextRunLayout.targets.length, fullLayout.targets.length - 1);
  assert.equal(nextRunLayout.targets.some((t) => t.id === victim.id), false);
  const sameNeighbor = nextRunLayout.targets.find((t) => t.id === neighbor.id);
  assert.ok(sameNeighbor, 'Remaining targets must stay present');
  assert.equal(sameNeighbor!.x, neighbor.x);
  assert.equal(sameNeighbor!.z, neighbor.z);
});

test('Variable physics fuel burn: low-level smooth flight saves fuel vs steep climbing/jerky strain', () => {
  const save = { ...createDefaultSave(), shapeTier: 14, fuelTier: 14 };
  const level = getLevelById(4); // Open water for clean low-level flight
  const stats = computeFlightStats(save);
  const layout = generateLevelLayout(level, 0);

  // 1. Low-level, gently rising flight with smooth vertical finger micro-trimming
  const ecoState = createInitialFlightState(level, stats, 0, 8);
  ecoState.elapsed = 1.5;
  ecoState.x = 0;
  ecoState.y = 14; // Low altitude band (2m-42m above water)
  ecoState.z = 240;
  ecoState.pitch = 0.08; // Gentle rise (~4.5°)
  ecoState.prevPitch = 0.08;
  ecoState.vx = 0;
  ecoState.vy = 2.6;
  ecoState.vz = 32;
  ecoState.speed = 32.1;
  const ecoStartFuel = ecoState.fuel;

  for (let i = 0; i < 45; i++) {
    // Gentle up-and-down micro-trimming to level out and stabilize fuel burn
    const gentleSteerY = i % 10 < 5 ? -0.14 : 0.14;
    stepFlightPhysics(
      ecoState,
      level,
      stats,
      layout,
      { steerX: 0, steerY: gentleSteerY, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
      1 / 60,
    );
  }
  const ecoFuelUsed = ecoStartFuel - ecoState.fuel;

  // 2. Steep climbing & harsh yanking strains the motor and burns fuel faster
  const strainState = createInitialFlightState(level, stats, 0, 58);
  strainState.elapsed = 1.5;
  strainState.x = 0;
  strainState.y = 90;
  strainState.z = 240;
  strainState.pitch = 0.98; // Steep ~56° climb
  strainState.prevPitch = 0.98;
  strainState.vx = 0;
  strainState.vy = 18;
  strainState.vz = 26;
  strainState.speed = 31.6;
  const strainStartFuel = strainState.fuel;

  for (let i = 0; i < 45; i++) {
    stepFlightPhysics(
      strainState,
      level,
      stats,
      layout,
      { steerX: 0, steerY: -0.95, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
      1 / 60,
    );
  }
  const strainFuelUsed = strainStartFuel - strainState.fuel;

  assert.ok(
    ecoState.fuelBurnRate < 0.85,
    `Expected low-level stabilized flight to achieve eco fuel burn (<0.85x), got ${ecoState.fuelBurnRate.toFixed(2)}x`,
  );
  assert.ok(
    strainState.fuelBurnRate > 1.2,
    `Expected steep/jerky flight to increase fuel burn (>1.20x), got ${strainState.fuelBurnRate.toFixed(2)}x`,
  );
  assert.ok(
    ecoFuelUsed < strainFuelUsed * 0.72,
    `Low-level smooth flight (${ecoFuelUsed.toFixed(2)}s used) should consume much less fuel than steep/jerky strain (${strainFuelUsed.toFixed(2)}s used)`,
  );
});

test('Low-level stabilization + timed gentle climb triggers speed pick-up and builds distance-gated momentum', () => {
  const save = { ...createDefaultSave(), shapeTier: 16, fuelTier: 14 };
  const level = getLevelById(4); // Open water corridor
  const stats = computeFlightStats(save);
  const layout = generateLevelLayout(level, 0);

  const state = createInitialFlightState(level, stats, 0, 5);
  state.elapsed = 2.0;
  state.x = 0;
  state.y = 12; // Low above ocean
  state.z = 260; // Past 140m distance gate
  state.pitch = 0.04;
  state.prevPitch = 0.04;
  state.vx = 0;
  state.vy = 1.2;
  state.vz = 32;
  state.speed = 32;

  // Phase 1: Level out low with smooth micro-adjustments to build lowLevelFlow
  for (let i = 0; i < 60; i++) {
    const steerY = state.pitch < 0.02 ? -0.18 : state.pitch > 0.07 ? 0.16 : 0;
    stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
      1 / 60,
    );
  }
  assert.ok(
    state.lowLevelFlow >= 0.45,
    `Expected low-level smooth flying to charge lowLevelFlow (>= 0.45), got ${state.lowLevelFlow.toFixed(2)}`,
  );

  // Phase 2: Slide slowly upward at the right timing -> triggers speed surge & builds momentum!
  const speedBeforePull = state.speed;
  let surgeSeen = false;
  for (let i = 0; i < 75; i++) {
    // Smooth gentle nose-up pitch (invertVertical=true -> negative steerY pitches up)
    const steerY = state.pitch < 0.24 ? -0.26 : 0.04;
    const r = stepFlightPhysics(
      state,
      level,
      stats,
      layout,
      { steerX: 0, steerY, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
      1 / 60,
    );
    if (r.momentumSurgeTriggered || state.speedSurgeTimer > 0) {
      surgeSeen = true;
    }
  }
  assert.equal(surgeSeen, true, 'Timed gentle upward slide after low-level flow should trigger momentum speed pick-up');
  assert.ok(
    state.speed > speedBeforePull + 3,
    `Expected timed gentle pull-up to pick up speed (${speedBeforePull.toFixed(1)} -> ${state.speed.toFixed(1)} m/s)`,
  );
  assert.ok(
    state.momentumLevel >= 0.25,
    `Expected gradual earned momentum buildup (>= 0.25) after sustained smart flying past 140m, got ${state.momentumLevel.toFixed(2)}`,
  );
});

test('Persistent ground craters depress terrain accurately both near launchpad and far downrange', () => {
  const fresh = createDefaultSave();
  assert.deepEqual(fresh.cratersByLevel, {}, 'Fresh save starts with clean crater map');

  const level = getLevelById(3); // Desert Canyon
  const nearBase = sampleTerrainHeight(10, 90, level.biome, level.seed, undefined, level.secondaryBiome);
  const farBase = sampleTerrainHeight(-15, 1450, level.biome, level.seed, undefined, level.secondaryBiome);

  const craters = [
    { x: 10, z: 90, radius: CRATER_RADIUS_METERS, depth: CRATER_MAX_DEPTH_METERS },
    { x: 10, z: 90, radius: 4.6, depth: 0.9 }, // stacked second crater on same spot
    { x: -15, z: 1450, radius: CRATER_RADIUS_METERS, depth: CRATER_MAX_DEPTH_METERS },
  ];

  const nearAfter = sampleTerrainHeight(10, 90, level.biome, level.seed, craters, level.secondaryBiome);
  const farAfter = sampleTerrainHeight(-15, 1450, level.biome, level.seed, craters, level.secondaryBiome);
  assert.ok(
    Math.abs(nearBase - nearAfter - (CRATER_MAX_DEPTH_METERS + 0.9)) < 0.001,
    `Stacked near craters should depress terrain by 2.3m, got ${(nearBase - nearAfter).toFixed(3)}m`,
  );
  assert.ok(
    Math.abs(farBase - farAfter - CRATER_MAX_DEPTH_METERS) < 0.001,
    `Far downrange crater (>1400m) should depress terrain cleanly, got ${(farBase - farAfter).toFixed(3)}m`,
  );
});

test('Fuel cutoff preserves momentum along trajectory (no brick-wall stall) with reduced lateral glide control', () => {
  const save = { ...createDefaultSave(), shapeTier: 14, fuelTier: 12 };
  const level = getLevelById(3);
  const stats = computeFlightStats(save);

  // 1. Compare unpowered glide run-on with earned momentum vs zero momentum at fuel cutoff
  const simulatePostFuelGlide = (initialMomentum: number) => {
    const layout = generateLevelLayout(level, 0);
    const s = createInitialFlightState(level, stats, 0, 12);
    s.elapsed = 3.5;
    s.fuel = 0.02; // About to run out of fuel right at high momentum!
    s.x = 0;
    s.z = 300;
    s.y = 110;
    s.pitch = 0.12;
    s.prevPitch = 0.12;
    s.vx = 0;
    s.vy = Math.sin(0.12) * 44;
    s.vz = Math.cos(0.12) * 44;
    s.speed = 44;
    s.momentumLevel = initialMomentum;

    let speedAfterHalfSec = 0;
    let stalledOnCutoff = false;
    let ticks = 0;
    while (!s.crashed && !s.finished && ticks < 2400) {
      stepFlightPhysics(
        s,
        level,
        stats,
        layout,
        { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
        1 / 60,
      );
      ticks++;
      if (ticks <= 30 && s.stalling) stalledOnCutoff = true;
      if (ticks === 30) speedAfterHalfSec = s.speed;
    }
    return { dist: s.z - 300, speedAfterHalfSec, stalledOnCutoff };
  };

  const plainGlide = simulatePostFuelGlide(0);
  const momentumGlide = simulatePostFuelGlide(0.9);

  assert.equal(
    momentumGlide.stalledOnCutoff,
    false,
    'Losing fuel with built-up momentum must NOT falsely stall like hitting a brick wall',
  );
  assert.ok(
    momentumGlide.speedAfterHalfSec > 35,
    `Expected smooth speed carry after fuel cutoff (>35 m/s from 44 m/s), got ${momentumGlide.speedAfterHalfSec.toFixed(1)} m/s`,
  );
  assert.ok(
    momentumGlide.dist > plainGlide.dist + 25,
    `Built-up momentum (${Math.round(momentumGlide.dist)}m) should visibly extend post-fuel trajectory glide over plain cutoff (${Math.round(plainGlide.dist)}m)`,
  );

  // 2. Unpowered glide has significantly reduced left/right (yaw) control authority vs powered burn
  const measureYawAfterHalfSec = (powered: boolean) => {
    const layout = generateLevelLayout(level, 0);
    const s = createInitialFlightState(level, stats, 0, 8);
    s.elapsed = 3.0;
    s.fuel = powered ? 4.0 : 0;
    s.fuelCutoffTriggered = !powered;
    s.x = 0;
    s.z = 260;
    s.y = 95;
    s.pitch = 0.04;
    s.vx = 0;
    s.vy = 1.4;
    s.vz = 36;
    s.speed = 36;
    for (let i = 0; i < 30; i++) {
      stepFlightPhysics(
        s,
        level,
        stats,
        layout,
        { steerX: 0.85, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: powered },
        1 / 60,
      );
    }
    return Math.abs(s.yaw);
  };

  const poweredYaw = measureYawAfterHalfSec(true);
  const glideYaw = measureYawAfterHalfSec(false);
  assert.ok(
    glideYaw < poweredYaw * 0.6,
    `Unpowered lateral yaw (${glideYaw.toFixed(3)}) should be much lighter than powered yaw (${poweredYaw.toFixed(3)}) so craft continues on its path`,
  );
});

test('Radar stations are physically destructible on direct hit (never bounced off) and stay permanently removed', () => {
  const level = getLevelById(2);
  const fullLayout = generateLevelLayout(level, 0, []);
  assert.ok(fullLayout.radars.length >= 1, 'Expected at least one radar station in level 2');

  const radar = fullLayout.radars[0];
  const save = { ...createDefaultSave(), shapeTier: 10, fuelTier: 10 };
  const stats = computeFlightStats(save);
  const state = createInitialFlightState(level, stats, 0, 12);
  state.elapsed = 2.0;
  state.fuel = 2.5; // Even while burning fuel, hitting a radar dish must destroy it instead of ground-bouncing!
  state.radarLockProgress = 0.7;
  state.x = radar.x;
  state.y = radar.y + 4;
  state.z = radar.z - 2;
  state.vx = 0;
  state.vy = -1;
  state.vz = 32;
  state.speed = 32;

  const hitRes = stepFlightPhysics(
    state,
    level,
    stats,
    fullLayout,
    { steerX: 0, steerY: 0, invertVertical: true, invertHorizontal: false, sensitivity: 1, engineEnabled: true },
    1 / 60,
  );
  assert.equal(hitRes.groundBounce, undefined, 'Direct hit on radar station must NOT bounce off it');
  assert.equal(hitRes.impacted, true);
  assert.equal(hitRes.radarHit?.id, radar.id);
  assert.equal(radar.destroyed, true);
  assert.equal(state.targetsDestroyed, 1);
  assert.equal(state.radarLockProgress, 0);
  assert.deepEqual(state.destroyedTargetIdsThisRun, [radar.id]);

  const nextRunLayout = generateLevelLayout(level, 0, state.destroyedTargetIdsThisRun);
  assert.equal(nextRunLayout.radars.length, fullLayout.radars.length - 1);
  assert.equal(nextRunLayout.radars.some((r) => r.id === radar.id), false);
});

