import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BiomePalette, LevelSpec, THEME_CONFIG } from './config';
import {
  computeFlightStats,
  DerivedFlightStats,
  getCraftById,
  getLevelById,
  PlayerSave,
  RunTelemetrySummary,
} from './economy';
import {
  CRATER_MAX_DEPTH_METERS,
  CRATER_RADIUS_METERS,
  createInitialFlightState,
  FlightState,
  generateLevelLayout,
  getTerrainBiomeBlend,
  LevelWorldLayout,
  sampleTerrainHeight,
  stepFlightPhysics,
  TerrainCrater,
  triggerStageJettison,
  WorldTarget,
} from './physics';
import {
  BossRig,
  buildBossModel,
  buildCraftModel,
  buildLauncherModel,
  buildRadarModel,
  buildSkyDome,
  buildTargetModel,
  CraftRig,
  LauncherRig,
} from './models';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { ZeroAllocVfxPools } from './pools';
import { soundEngine } from './audio';

/**
 * Rule 2: Strict 4-state launch machine + POST_RUN.
 * MENU_IDLE -> READY_TO_AIM -> SPOOLING_AIM -> IN_FLIGHT -> POST_RUN
 */
export type LaunchState =
  | 'MENU_IDLE'
  | 'READY_TO_AIM'
  | 'SPOOLING_AIM'
  | 'IN_FLIGHT'
  | 'POST_RUN';

export interface ProjectedTargetBracket {
  id: string;
  xPct: number;
  yPct: number;
  distanceMeters: number;
  isFinish: boolean;
  label?: string;
  kind: WorldTarget['kind'] | 'boss';
}

export interface HudSnapshot {
  launchState: LaunchState;
  paused: boolean;
  aimPitchDeg: number; // 15..85 deg in READY_TO_AIM / SPOOLING_AIM
  spoolProgress: number; // 0..1 over 1.55s in SPOOLING_AIM
  speedKmh: number;
  fuelPct: number;
  fuelBurnRate: number; // Dynamic physics fuel burn rate (0.58x eco -> 1.55x strain)
  engineEnabled: boolean;
  throttleHeld: boolean;
  boosterLevel: number;
  boosterPct: number;
  boosting: boolean;
  lowLevelFlow: number; // 0..1 low-altitude smooth trim charge
  momentumLevel: number; // 0..1 earned gradual speed reward past distance gate
  speedSurgeActive: boolean;
  distanceMeters: number;
  levelDistanceMeters: number;
  altitudeMeters: number;
  depthMeters: number;
  underwater: boolean;
  cameraUnderwater: boolean;
  waterTransitionPulse: 'enter' | 'exit' | null;
  waterFizzling: boolean;
  skidding: boolean;
  fuelCutoff: boolean;
  stalling: boolean;
  windKmh: number;
  windDir: -1 | 0 | 1;
  radarLockProgress: number;
  stageJettisonAvailable: boolean;
  groundSkimSeconds: number;
  targetsDestroyed: number;
  bossRemainingChunks: number;
  bossTotalChunks: number;
  craterCount: number;
  projectedTargets: ProjectedTargetBracket[];
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onRunComplete: (summary: RunTelemetrySummary) => void;
  onStateChange: (state: LaunchState, paused: boolean) => void;
}

const SPOOL_DURATION_SEC = 1.55;
const SHOWCASE_SPIN_DURATION_SEC = 0.9;
const MIN_AIM_PITCH_DEG = 15;
const MAX_AIM_PITCH_DEG = 85;
const IDLE_REST_PITCH_DEG = 22;

// Pre-allocated scratch math objects outside render loop (Zero GC!)
const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _dummyMat = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();
const _dummyEuler = new THREE.Euler();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _charColor = new THREE.Color(0x1b130e);
const _uwFogColor = new THREE.Color(0x064e73);
const _uwZenithColor = new THREE.Color(0x03223a);
const _uwHorizonColor = new THREE.Color(0x0c7490);

export class MissileGameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly clock = new THREE.Clock();
  private readonly textures: ProceduralTextureSet;
  private readonly vfx: ZeroAllocVfxPools;
  private readonly isSoftwareGl: boolean;
  private readonly resizeObserver: ResizeObserver;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly skyDome: ReturnType<typeof buildSkyDome>;

  private worldGroup = new THREE.Group();
  private terrainMesh: THREE.Mesh | null = null;
  private terrainGeo: THREE.BufferGeometry | null = null;
  private waterMesh: THREE.Mesh | null = null;
  private foamMesh: THREE.Mesh | null = null;
  private launcherRig: LauncherRig | null = null;
  private craftRig: CraftRig | null = null;
  private bossRig: BossRig | null = null;
  private targetMeshes = new Map<string, THREE.Group>();
  private radarMeshes = new Map<string, THREE.Group>();
  private radarSpinners: Array<{ spinner: THREE.Group; speed: number }> = [];
  private cloudClusters: THREE.Group[] = [];
  private craterGroup = new THREE.Group();

  // Rule 3: Level-persistent physical terrain craters & 3D gouged chunks for the active level
  private craters: TerrainCrater[] = [];
  private cratersCreatedThisRun: TerrainCrater[] = [];
  private craterLevelId = 1;

  private save: PlayerSave;
  private level: LevelSpec;
  private stats: DerivedFlightStats;
  private layout: LevelWorldLayout;
  private flight: FlightState | null = null;

  // Rule 2: Strict 4-state launch machine + POST_RUN
  private launchState: LaunchState = 'MENU_IDLE';
  private paused = false;
  private impactAnimating = false;

  // Rule 2: Hold-to-Aim rail pitch & 1.55s ignition spooling + smooth hydraulic rail elevation
  private aimPitchDeg = 36;
  private railVisualPitchDeg = IDLE_REST_PITCH_DEG;
  private spoolProgress = 0;
  private spoolSparkAccum = 0;
  private spoolTickAccum = 0;

  // Rule 4: 10-tier 0.9s showcase spin animation
  private showcaseSpinTimer = 0;

  private frameId = 0;
  private disposed = false;
  private hudAccum = 0;
  private smokeAccum = 0;
  private flakAudioAccum = 0;
  private impactTimer = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private railRecoil = 0;

  // Underwater 3D atmosphere transition & water fizzle state
  private airFogColor = new THREE.Color(0xefc48c);
  private airFogDensity = 0.00028;
  private airSkyZenith = new THREE.Color(0x1458a6);
  private airSkyHorizon = new THREE.Color(0xf8b96d);
  private underwaterBlend = 0;
  private waterTransitionPulse: 'enter' | 'exit' | null = null;
  private waterTransitionTimer = 0;
  private fizzleSteamAccum = 0;

  // Input state (hold-to-aim + hold-to-burn / release-to-save in-flight + keyboard + booster)
  private pointerActive = false;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private dragSteerX = 0;
  private dragSteerY = 0;
  private keys = new Set<string>();
  private spaceSpooling = false;
  private boostButtonHeld = false;
  private launchGraceTimer = 0; // Brief liftoff burn after releasing launch spool; zeroes on first in-flight touch
  private wasMainBurning = false;
  private flameIntensity = 0;
  private cloudOutTimer = 0;
  private chemtrailAccum = 0;

  constructor(
    container: HTMLElement,
    initialSave: PlayerSave,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.save = initialSave;
    this.level = getLevelById(initialSave.currentLevelId);
    this.craterLevelId = this.level.id;
    this.craters = (initialSave.cratersByLevel[this.level.id] ?? []).map((c) => ({
      ...c,
    }));
    this.aimPitchDeg = THREE.MathUtils.clamp(
      this.level.launchPitchDeg,
      MIN_AIM_PITCH_DEG,
      MAX_AIM_PITCH_DEG,
    );
    this.stats = computeFlightStats(initialSave);
    this.layout = generateLevelLayout(
      this.level,
      initialSave.bossChunksDestroyedByLevel[this.level.id] ?? 0,
      initialSave.destroyedTargetIdsByLevel[this.level.id] ?? [],
    );

    // Detect software WebGL via GPU renderer string (never userAgent)
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5),
    );
    this.renderer.shadowMap.enabled = false;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Procedural Studio Environment Map for authentic metallic PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.4, 3400);

    const palette = THEME_CONFIG.biomes[this.level.biome];
    this.scene.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity);

    this.sunLight = new THREE.DirectionalLight(palette.sunColor, 2.2);
    this.sunLight.position.set(140, 210, 260);
    this.scene.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight(
      palette.hemiSky,
      palette.hemiGround,
      1.15,
    );
    this.scene.add(this.hemiLight);

    this.skyDome = buildSkyDome(palette);
    this.scene.add(this.skyDome.mesh);

    this.textures = createProceduralTextures(this.renderer);
    this.vfx = new ZeroAllocVfxPools();
    this.scene.add(this.vfx.group);
    this.scene.add(this.worldGroup);

    this.rebuildWorld();
    this.rebuildCraft();
    this.positionCameraForLaunchpad(0);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.bindInputs();
    this.emitHud();
    this.clock.start();
    this.tick();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.72 ? 66 : 58;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.render(this.scene, this.camera);
  }

  private bindInputs(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown, { passive: true });
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerup', this.onPointerUp, { passive: true });
    window.addEventListener('pointercancel', this.onPointerUp, { passive: true });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  private onPointerDown = (e: PointerEvent): void => {
    soundEngine.unlock();
    if (this.paused || this.showcaseSpinTimer > 0) return;

    // Rule 2: In READY_TO_AIM, pointerdown enters SPOOLING_AIM
    if (this.launchState === 'READY_TO_AIM') {
      this.pointerActive = true;
      this.activePointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.beginSpoolingAim();
      return;
    }

    if (this.launchState === 'IN_FLIGHT' && !this.impactAnimating) {
      this.pointerActive = true;
      this.activePointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.launchGraceTimer = 0; // Pilot took manual control: holding burns fuel, releasing saves fuel!
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.pointerActive || this.paused) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) {
      return;
    }

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    // Rule 2: In SPOOLING_AIM, vertical dragging adjusts launch rail pitch (15° to 85°)
    // respecting invertVertical (true by default: dragging down raises pitch, dragging up lowers pitch)
    if (this.launchState === 'SPOOLING_AIM') {
      const sign = this.save.settings.invertVertical ? 1 : -1;
      const degPerPx = 0.24 * this.save.settings.sensitivity;
      this.aimPitchDeg = THREE.MathUtils.clamp(
        this.aimPitchDeg + dy * sign * degPerPx,
        MIN_AIM_PITCH_DEG,
        MAX_AIM_PITCH_DEG,
      );
      this.applyRailPitch();
      return;
    }

    if (this.launchState === 'IN_FLIGHT' && !this.impactAnimating) {
      const scale =
        1 / Math.max(140, Math.min(window.innerWidth, window.innerHeight) * 0.32);
      this.dragSteerX = THREE.MathUtils.clamp(
        this.dragSteerX + dx * scale * 2.4,
        -1,
        1,
      );
      this.dragSteerY = THREE.MathUtils.clamp(
        this.dragSteerY + dy * scale * 2.4,
        -1,
        1,
      );
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) {
      return;
    }
    this.pointerActive = false;
    this.activePointerId = null;

    // Rule 2: Only on pointerup transition from SPOOLING_AIM -> IN_FLIGHT
    if (this.launchState === 'SPOOLING_AIM') {
      this.releaseSpoolAndLaunch();
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      if (
        this.launchState === 'READY_TO_AIM' ||
        this.launchState === 'SPOOLING_AIM' ||
        this.launchState === 'IN_FLIGHT'
      ) {
        e.preventDefault();
      }
    }
    this.keys.add(e.code);

    if (e.code === 'Space' && !e.repeat && this.launchState === 'READY_TO_AIM') {
      soundEngine.unlock();
      this.spaceSpooling = true;
      this.beginSpoolingAim();
    }

    if (e.code === 'KeyJ' && this.launchState === 'IN_FLIGHT' && !this.impactAnimating) {
      this.activateStageJettison();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (
      e.code === 'Space' &&
      this.spaceSpooling &&
      this.launchState === 'SPOOLING_AIM'
    ) {
      this.spaceSpooling = false;
      this.releaseSpoolAndLaunch();
    }
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.pointerActive = false;
    this.activePointerId = null;
    this.spaceSpooling = false;
    this.boostButtonHeld = false;
    this.dragSteerX = 0;
    this.dragSteerY = 0;
  };

  /**
   * Hold-to-burn / release-to-save throttle check:
   * Holding a finger on screen (or holding flight keys on desktop) burns fuel; releasing saves fuel & glides.
   */
  private isThrottleHeld(): boolean {
    return (
      this.pointerActive ||
      this.keys.has('KeyW') ||
      this.keys.has('KeyS') ||
      this.keys.has('KeyA') ||
      this.keys.has('KeyD') ||
      this.keys.has('ArrowUp') ||
      this.keys.has('ArrowDown') ||
      this.keys.has('ArrowLeft') ||
      this.keys.has('ArrowRight') ||
      this.keys.has('KeyF') ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight')
    );
  }

  public setBoostActive(active: boolean): void {
    this.boostButtonHeld = active;
    if (active) {
      soundEngine.unlock();
    }
  }

  public syncSave(newSave: PlayerSave): void {
    const levelChanged = newSave.currentLevelId !== this.save.currentLevelId;
    const craftVisualChanged =
      newSave.selectedCraftId !== this.save.selectedCraftId ||
      newSave.shapeTier !== this.save.shapeTier ||
      newSave.fuelTier !== this.save.fuelTier ||
      newSave.boosterLevel !== this.save.boosterLevel ||
      newSave.evolutionStage !== this.save.evolutionStage;

    this.save = newSave;
    this.stats = computeFlightStats(newSave);
    soundEngine.setMuted(newSave.settings.muted);
    soundEngine.setHaptics(newSave.settings.haptics);

    const onPad =
      this.launchState === 'MENU_IDLE' ||
      this.launchState === 'READY_TO_AIM' ||
      this.launchState === 'POST_RUN';

    if (levelChanged && onPad) {
      this.level = getLevelById(newSave.currentLevelId);
      if (this.craterLevelId !== this.level.id) {
        this.craters = (newSave.cratersByLevel[this.level.id] ?? []).map((c) => ({
          ...c,
        }));
        this.craterLevelId = this.level.id;
      }
      this.aimPitchDeg = THREE.MathUtils.clamp(
        this.level.launchPitchDeg,
        MIN_AIM_PITCH_DEG,
        MAX_AIM_PITCH_DEG,
      );
      this.rebuildWorld();
      this.rebuildCraft();
      this.emitHud();
    } else if (craftVisualChanged && onPad) {
      this.rebuildCraft();
      this.emitHud();
    }
  }

  /**
   * Rule 4: 10-Tier Showcase Spin (0.9s Y-axis 360° rotation, gold sparkle burst, chime,
   * newly bolted 3D sub-part & shifted procedural livery).
   */
  public triggerShowcaseSpin(updatedSave: PlayerSave): void {
    this.save = updatedSave;
    this.stats = computeFlightStats(updatedSave);
    this.rebuildCraft();
    this.showcaseSpinTimer = SHOWCASE_SPIN_DURATION_SEC;

    if (this.craftRig) {
      this.craftRig.root.getWorldPosition(_worldPos);
      this.vfx.spawnGoldSparkles(_worldPos.x, _worldPos.y, _worldPos.z);
    }
    soundEngine.playShowcaseChime();
    this.emitHud();
  }

  /**
   * Rule 2 Transition Rule:
   * Tapping TAP TO LAUNCH (from MENU_IDLE) or LAUNCH AGAIN / RESET (from POST_RUN)
   * MUST transition exclusively to READY_TO_AIM — never directly to IN_FLIGHT.
   */
  public enterReadyToAim(): void {
    const cameFromMenuIdle = this.launchState === 'MENU_IDLE';
    soundEngine.unlock();
    soundEngine.stopFlightLoop();
    this.paused = false;
    this.impactAnimating = false;
    this.flight = null;
    this.impactTimer = 0;
    this.cameraTrauma = 0;
    this.spoolProgress = 0;
    this.pointerActive = false;
    this.activePointerId = null;
    this.spaceSpooling = false;
    this.dragSteerX = 0;
    this.dragSteerY = 0;

    const targetLevel = getLevelById(this.save.currentLevelId);
    const levelChanged = targetLevel.id !== this.level.id;
    this.level = targetLevel;
    if (levelChanged || this.craterLevelId !== this.level.id) {
      this.craters = (this.save.cratersByLevel[this.level.id] ?? []).map((c) => ({
        ...c,
      }));
      this.craterLevelId = this.level.id;
      this.rebuildWorld();
    } else {
      const destroyedBossChunks =
        this.save.bossChunksDestroyedByLevel[this.level.id] ?? 0;
      const destroyedTargetIds =
        this.save.destroyedTargetIdsByLevel[this.level.id] ?? [];
      this.layout = generateLevelLayout(
        this.level,
        destroyedBossChunks,
        destroyedTargetIds,
      );
      this.resetWorldTargetsVisibility();
      this.bossRig?.setDestroyedCount(destroyedBossChunks);
    }

    this.vfx.clear();
    this.aimPitchDeg = THREE.MathUtils.clamp(
      this.level.launchPitchDeg,
      MIN_AIM_PITCH_DEG,
      MAX_AIM_PITCH_DEG,
    );
    this.launchState = 'READY_TO_AIM';
    this.rebuildCraft();

    if (cameFromMenuIdle) {
      // Slower, weighty cinematic transition: smoothly glide camera & elevate hydraulic rail!
      soundEngine.playHydraulicElevate();
    } else {
      // Coming from POST_RUN: start from the wider rear-elevated camera and glide smoothly in
      this.railVisualPitchDeg = IDLE_REST_PITCH_DEG;
      this.applyRailPitch(this.railVisualPitchDeg);
      const baseY = this.launcherRig ? this.launcherRig.root.position.y : 0;
      const isNarrow = this.camera.aspect < 0.72;
      this.camera.position.set(0, baseY + 6.0, isNarrow ? -13.4 : -12.2);
      this.camera.lookAt(0, baseY + 2.8, 4.5);
      soundEngine.playHydraulicElevate();
    }

    this.callbacks.onStateChange(this.launchState, this.paused);
    this.emitHud();
  }

  /**
   * Returns cleanly to MENU_IDLE (upgrade pad) while keeping session craters intact on the same level.
   */
  public returnToMenuIdle(): void {
    soundEngine.stopFlightLoop();
    this.paused = false;
    this.impactAnimating = false;
    this.flight = null;
    this.impactTimer = 0;
    this.cameraTrauma = 0;
    this.spoolProgress = 0;
    this.pointerActive = false;
    this.activePointerId = null;
    this.spaceSpooling = false;

    const targetLevel = getLevelById(this.save.currentLevelId);
    const levelChanged = targetLevel.id !== this.level.id;
    this.level = targetLevel;
    if (levelChanged || this.craterLevelId !== this.level.id) {
      this.craters = (this.save.cratersByLevel[this.level.id] ?? []).map((c) => ({
        ...c,
      }));
      this.craterLevelId = this.level.id;
      this.rebuildWorld();
    } else {
      const destroyedBossChunks =
        this.save.bossChunksDestroyedByLevel[this.level.id] ?? 0;
      const destroyedTargetIds =
        this.save.destroyedTargetIdsByLevel[this.level.id] ?? [];
      this.layout = generateLevelLayout(
        this.level,
        destroyedBossChunks,
        destroyedTargetIds,
      );
      this.resetWorldTargetsVisibility();
      this.bossRig?.setDestroyedCount(destroyedBossChunks);
    }

    this.vfx.clear();
    this.aimPitchDeg = THREE.MathUtils.clamp(
      this.level.launchPitchDeg,
      MIN_AIM_PITCH_DEG,
      MAX_AIM_PITCH_DEG,
    );
    this.launchState = 'MENU_IDLE';
    this.railVisualPitchDeg = IDLE_REST_PITCH_DEG;
    this.rebuildCraft();
    this.applyRailPitch(IDLE_REST_PITCH_DEG);
    this.positionCameraForLaunchpad(0);

    this.callbacks.onStateChange(this.launchState, this.paused);
    this.emitHud();
  }

  private beginSpoolingAim(): void {
    this.launchState = 'SPOOLING_AIM';
    this.spoolProgress = 0;
    this.spoolSparkAccum = 0;
    this.spoolTickAccum = 0;
    this.applyRailPitch();
    soundEngine.playSpoolTick(0.1);
    this.callbacks.onStateChange(this.launchState, this.paused);
    this.emitHud();
  }

  private releaseSpoolAndLaunch(): void {
    if (this.launchState !== 'SPOOLING_AIM') return;
    // If Precision Ignition hardware is unlocked, spool sweet-spot (78%..100%) grants surge bonus
    let precisionBonusPct = 0;
    if (this.save.unlockedHardware.precisionIgnition) {
      if (this.spoolProgress >= 0.78) precisionBonusPct = 25;
      else if (this.spoolProgress >= 0.5) precisionBonusPct = 15;
      else precisionBonusPct = 5;
    }
    this.igniteAndLaunch(precisionBonusPct, this.aimPitchDeg);
  }

  private applyRailPitch(pitchDeg = this.aimPitchDeg): void {
    if (this.launcherRig) {
      this.launcherRig.railPivot.rotation.x = -(pitchDeg * Math.PI) / 180;
    }
  }

  private igniteAndLaunch(precisionBonusPct: number, pitchDeg: number): void {
    this.stats = computeFlightStats(this.save);
    const destroyedBossChunks =
      this.save.bossChunksDestroyedByLevel[this.level.id] ?? 0;
    const destroyedTargetIds =
      this.save.destroyedTargetIdsByLevel[this.level.id] ?? [];
    this.layout = generateLevelLayout(
      this.level,
      destroyedBossChunks,
      destroyedTargetIds,
    );
    this.resetWorldTargetsVisibility();
    this.bossRig?.setDestroyedCount(destroyedBossChunks);
    this.vfx.clear();

    this.flight = createInitialFlightState(
      this.level,
      this.stats,
      precisionBonusPct,
      pitchDeg,
    );
    this.launchState = 'IN_FLIGHT';
    this.cratersCreatedThisRun = [];
    this.boostButtonHeld = false;
    this.launchGraceTimer = 0.65; // Clears the launch rail cleanly; holding finger burns, releasing saves fuel
    this.wasMainBurning = true;
    this.flameIntensity = 1;
    this.cloudOutTimer = 0;
    this.chemtrailAccum = 0;
    this.impactAnimating = false;
    this.impactTimer = 0;
    this.hitstopTimer = 0;
    this.cameraTrauma = 0.25;
    this.railRecoil = 1.0;
    this.dragSteerX = 0;
    this.dragSteerY = 0;
    this.keys.clear();

    if (this.craftRig) {
      this.craftRig.root.rotation.y = 0;
      this.scene.add(this.craftRig.root);
      this.craftRig.root.visible = true;
      this.craftRig.boosterGroup.visible = true;
      this.craftRig.thrusterFlame.visible = true;
      this.craftRig.thrusterFlameMat.color.setHex(this.craftRig.baseFlameHex);
      this.craftRig.thrusterLight.intensity = 7;
    }

    this.vfx.triggerLaunchPlume(
      0,
      Math.max(2, this.level.launchAltitude),
      -3,
      this.level.launchAltitude < 0,
    );
    soundEngine.playLaunchIgnition();
    soundEngine.startFlightLoop();

    this.callbacks.onStateChange(this.launchState, this.paused);
    this.emitHud();
  }

  public activateStageJettison(): void {
    if (this.launchState !== 'IN_FLIGHT' || this.impactAnimating || !this.flight) {
      return;
    }
    if (!this.save.unlockedHardware.stageJettison) return;
    if (triggerStageJettison(this.flight)) {
      if (this.craftRig) {
        this.craftRig.boosterGroup.visible = false;
      }
      this.vfx.spawnShockwave(
        this.flight.x,
        this.flight.y,
        this.flight.z - 2,
        14,
        0x38bdf8,
        0.45,
      );
      this.vfx.spawnDebris(
        this.flight.x - 1.5,
        this.flight.y,
        this.flight.z - 1,
        -12,
        -4,
        -18,
        1.0,
        0xef4444,
      );
      this.vfx.spawnDebris(
        this.flight.x + 1.5,
        this.flight.y,
        this.flight.z - 1,
        12,
        -4,
        -18,
        1.0,
        0xef4444,
      );
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
      soundEngine.playJettison();
      this.emitHud();
    }
  }

  public setPaused(nextPaused: boolean): void {
    if (this.launchState !== 'IN_FLIGHT' || this.impactAnimating) return;
    if (nextPaused && !this.paused) {
      this.paused = true;
      soundEngine.stopFlightLoop();
      this.keys.clear();
      this.pointerActive = false;
      this.activePointerId = null;
      this.callbacks.onStateChange(this.launchState, this.paused);
      this.emitHud();
    } else if (!nextPaused && this.paused) {
      this.paused = false;
      soundEngine.startFlightLoop();
      this.clock.getDelta();
      this.callbacks.onStateChange(this.launchState, this.paused);
      this.emitHud();
    }
  }

  /**
   * Builds a sculpted 3D gouged blast crater & upturned jagged earth/rock rim chunk mesh
   * so every ground impact visibly rips a physical chunk out of the terrain at ANY distance.
   */
  private spawnCraterChunkMesh(crater: TerrainCrater): void {
    const palette = THEME_CONFIG.biomes[this.level.biome];
    if (palette.isSkyLevel) return;

    const baseGroundY = sampleTerrainHeight(
      crater.x,
      crater.z,
      this.level.biome,
      this.level.seed,
      undefined,
      this.level.secondaryBiome,
    );
    const group = new THREE.Group();
    group.position.set(crater.x, baseGroundY, crater.z);

    // 1. Sunken scorched radial blast pit bowl following the local terrain slope & excavated depression
    const pitRadius = crater.radius * 1.48;
    const pitGeo = new THREE.CircleGeometry(pitRadius, 24);
    pitGeo.rotateX(-Math.PI / 2);
    const pPos = pitGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pPos.count; i++) {
      const px = pPos.getX(i);
      const pz = pPos.getZ(i);
      const dist = Math.hypot(px, pz);
      const frac = Math.min(1, dist / pitRadius);
      const localSlopeDy =
        sampleTerrainHeight(
          crater.x + px,
          crater.z + pz,
          this.level.biome,
          this.level.seed,
          undefined,
          this.level.secondaryBiome,
        ) - baseGroundY;
      // Center sinks deeply, outer rim rises slightly then feathers smoothly into surrounding sloped earth
      const bowlY =
        frac < 0.62
          ? -crater.depth * 1.25 * (1 - (frac / 0.62) * (frac / 0.62))
          : Math.sin(((frac - 0.62) / 0.38) * Math.PI) * (crater.depth * 0.28);
      pPos.setY(i, localSlopeDy + bowlY + 0.14);
    }
    pitGeo.computeVertexNormals();
    const pitMat = new THREE.MeshStandardMaterial({
      map: this.textures.craterPit,
      transparent: true,
      roughness: 0.96,
      metalness: 0.04,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const pitMesh = new THREE.Mesh(pitGeo, pitMat);
    group.add(pitMesh);

    // 2. Low, sculpted torn-earth & charred subsoil rim chunks encircling the gouged cavity
    const soilColor = new THREE.Color(palette.terrainLow).multiplyScalar(0.76);
    const subSoilColor = new THREE.Color(palette.terrainMid).multiplyScalar(0.62);
    const charEarthColor = new THREE.Color(0x2c2017);
    const rimMatSoil = new THREE.MeshStandardMaterial({
      color: soilColor,
      roughness: 0.95,
      metalness: 0.02,
    });
    const rimMatSub = new THREE.MeshStandardMaterial({
      color: subSoilColor,
      roughness: 0.94,
      metalness: 0.03,
    });
    const rimMatChar = new THREE.MeshStandardMaterial({
      color: charEarthColor,
      roughness: 0.96,
      metalness: 0.03,
    });

    const seed = Math.abs(Math.round(crater.x * 31 + crater.z * 17)) + 1;
    const clodGeo = new THREE.DodecahedronGeometry(1, 0);
    const rimCount = crater.radius >= 5.5 ? 11 : 7;
    for (let i = 0; i < rimCount; i++) {
      const hash = ((seed + i * 73) % 97) / 97;
      const a = (i / rimCount) * Math.PI * 2 + (hash - 0.5) * 0.34;
      const rDist = crater.radius * (0.82 + hash * 0.28);
      const rx = Math.cos(a) * rDist;
      const rz = Math.sin(a) * rDist;
      const clodSlopeDy =
        sampleTerrainHeight(
          crater.x + rx,
          crater.z + rz,
          this.level.biome,
          this.level.seed,
          undefined,
          this.level.secondaryBiome,
        ) - baseGroundY;
      const sx = (1.15 + hash * 1.1) * (crater.radius / 6);
      const sy = (0.28 + ((i * 19 + seed) % 11) * 0.038) * (crater.depth / 1.4);
      const sz = (1.05 + ((i * 29 + seed) % 13) * 0.07) * (crater.radius / 6);
      const mat = i % 3 === 0 ? rimMatChar : i % 2 === 0 ? rimMatSoil : rimMatSub;
      const chunk = new THREE.Mesh(clodGeo, mat);
      chunk.position.set(rx, clodSlopeDy + sy * 0.16 - 0.14, rz);
      chunk.scale.set(sx, sy, sz);
      chunk.rotation.set(hash * 0.45, a + hash * 2.1, (hash - 0.5) * 0.35);
      group.add(chunk);
    }

    this.craterGroup.add(group);
  }

  /**
   * Rule 3: Permanent physical terrain crater excavation on ground impacts, ground target hits & hard bounces.
   * Punches terrain mesh vertices sharply downward (adaptively reaching nearest vertices even far downrange),
   * darkens charred subsoil vertex colors, spawns a sculpted 3D crater pit + torn rim, and blasts earth chunks!
   */
  private deformTerrainCrater(
    impactX: number,
    impactZ: number,
    radius = CRATER_RADIUS_METERS,
    depth = CRATER_MAX_DEPTH_METERS,
    ejectChunks = true,
  ): void {
    const crater: TerrainCrater = {
      x: impactX,
      z: impactZ,
      radius,
      depth,
    };
    this.craters.push(crater);
    this.cratersCreatedThisRun.push(crater);
    if (this.craters.length > 40) {
      this.craters.shift();
    }

    // Place composite 3D gouged crater pit & upturned earth rim chunks right at the impact site
    this.spawnCraterChunkMesh(crater);

    if (ejectChunks) {
      const palette = THEME_CONFIG.biomes[this.level.biome];
      const baseY = sampleTerrainHeight(
        impactX,
        impactZ,
        this.level.biome,
        this.level.seed,
        undefined,
        this.level.secondaryBiome,
      );
      this.vfx.spawnGroundChunks(
        impactX,
        baseY + 0.5,
        impactZ,
        new THREE.Color(palette.terrainMid).getHex(),
        new THREE.Color(palette.terrainHigh).getHex(),
        radius >= 5.5 ? 18 : 10,
      );
    }

    if (!this.terrainGeo) return;
    const pos = this.terrainGeo.attributes.position as THREE.BufferAttribute;
    const col = this.terrainGeo.attributes.color as THREE.BufferAttribute;
    if (!pos || !col) return;

    // Adaptive mesh excavation radius: guarantees real terrain vertices carve out a visible chunk
    // both near the launchpad and far downrange where Z rows are spaced wider!
    const localZSpan = impactZ <= 860 ? 5.2 : 34;
    const visualR = Math.max(radius * 1.55, localZSpan * 0.72);
    const visualDepth = depth * 1.85;
    const outerRimR = visualR * 1.32;
    const outerSq = outerRimR * outerRimR;

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const dx = vx - impactX;
      const dz = vz - impactZ;
      const distSq = dx * dx + dz * dz;
      if (distSq <= outerSq) {
        const dist = Math.sqrt(distSq);
        if (dist <= visualR) {
          const falloff = 0.5 * (1 + Math.cos((Math.PI * dist) / visualR));
          pos.setY(i, pos.getY(i) - visualDepth * falloff);
          // Darken vertex color deeply toward charred black/brown exposed subsoil
          _colorA.setRGB(col.getX(i), col.getY(i), col.getZ(i));
          _colorA.lerp(_charColor, Math.min(0.94, falloff * 1.25));
          col.setXYZ(i, _colorA.r, _colorA.g, _colorA.b);
        } else {
          // Subtle upturned earth rim lip right outside the carved pit
          const rimT = (dist - visualR) / (outerRimR - visualR);
          const rimLift = Math.sin(rimT * Math.PI) * (depth * 0.32);
          pos.setY(i, pos.getY(i) + rimLift);
          _colorA.setRGB(col.getX(i), col.getY(i), col.getZ(i));
          _colorA.lerp(_charColor, Math.sin(rimT * Math.PI) * 0.35);
          col.setXYZ(i, _colorA.r, _colorA.g, _colorA.b);
        }
      }
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.terrainGeo.computeVertexNormals();
  }

  private resetWorldTargetsVisibility(): void {
    for (const [id, mesh] of this.targetMeshes.entries()) {
      const t = this.layout.targets.find((item) => item.id === id);
      if (t && !t.destroyed) {
        mesh.visible = true;
        mesh.position.set(t.x, t.y, t.z);
      } else {
        // Permanently blown-up buildings/targets stay gone from this level!
        mesh.visible = false;
      }
    }
    for (const [id, mesh] of this.radarMeshes.entries()) {
      const r = this.layout.radars.find((item) => item.id === id);
      mesh.visible = Boolean(r && !r.destroyed);
    }
  }

  private clearWorldGroup(): void {
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      this.worldGroup.remove(child);
    }
    this.craterGroup.clear();
    this.targetMeshes.clear();
    this.radarMeshes.clear();
    this.radarSpinners = [];
    this.cloudClusters = [];
    this.terrainMesh = null;
    this.terrainGeo = null;
    this.waterMesh = null;
    this.foamMesh = null;
    this.bossRig = null;
  }

  private rebuildWorld(): void {
    this.clearWorldGroup();
    const palette: BiomePalette = THEME_CONFIG.biomes[this.level.biome];

    this.airSkyZenith.set(palette.skyZenith);
    this.airSkyHorizon.set(palette.skyHorizon);
    this.airFogColor.set(palette.fogColor);
    this.airFogDensity = palette.fogDensity;
    this.underwaterBlend = palette.isUnderwaterStart ? 1 : 0;

    this.skyDome.uniforms.uZenith.value.copy(this.airSkyZenith);
    this.skyDome.uniforms.uHorizon.value.copy(this.airSkyHorizon);
    this.scene.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity);
    this.sunLight.color.set(palette.sunColor);
    this.hemiLight.color.set(palette.hemiSky);
    this.hemiLight.groundColor.set(palette.hemiGround);

    const destroyedBossChunks =
      this.save.bossChunksDestroyedByLevel[this.level.id] ?? 0;
    const destroyedTargetIds =
      this.save.destroyedTargetIdsByLevel[this.level.id] ?? [];
    this.layout = generateLevelLayout(
      this.level,
      destroyedBossChunks,
      destroyedTargetIds,
    );

    // 1. High-Detail PBR Terrain Mesh with True World-Space Metric UVs, Slope Cliff Strata & Normal/Roughness Maps
    if (!palette.isSkyLevel) {
      const segX = 128;
      const segZ = 300;
      const widthX = 520;
      const geo = new THREE.PlaneGeometry(widthX, 1, segX, segZ);
      geo.rotateX(-Math.PI / 2);

      const pos = geo.attributes.position as THREE.BufferAttribute;
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      const totalEndZ = this.level.distanceMeters + 700;
      const nearRows = 180; // Dense 5m Z-spacing across -40m..+860m for crisp physical crater chunks

      // First pass: position vertices & assign stretch-free world-space metric UVs
      for (let i = 0; i < pos.count; i++) {
        const row = Math.floor(i / (segX + 1));
        let vz: number;
        if (row <= nearRows) {
          vz = -40 + (row / nearRows) * 900; // 5.0m per row across launch & mid-range
        } else {
          const farFrac = (row - nearRows) / (segZ - nearRows);
          vz = 860 + farFrac * (totalEndZ - 860);
        }
        const vx = pos.getX(i);
        pos.setZ(i, vz);

        let h = sampleTerrainHeight(
          vx,
          vz,
          this.level.biome,
          this.level.seed,
          undefined,
          this.level.secondaryBiome,
        );

        // Apply visual crater chunk excavations for all persisted craters in this level
        for (let c = 0; c < this.craters.length; c++) {
          const cr = this.craters[c];
          const localZSpan = cr.z <= 860 ? 5.2 : 34;
          const visualR = Math.max(cr.radius * 1.55, localZSpan * 0.72);
          const outerRimR = visualR * 1.32;
          const d = Math.hypot(vx - cr.x, vz - cr.z);
          if (d <= visualR) {
            const f = 0.5 * (1 + Math.cos((Math.PI * d) / visualR));
            h -= cr.depth * 1.85 * f;
          } else if (d <= outerRimR) {
            const rimT = (d - visualR) / (outerRimR - visualR);
            h += Math.sin(rimT * Math.PI) * (cr.depth * 0.32);
          }
        }
        pos.setY(i, h);

        // Slope-compensated smooth world-space UVs (56m tile) -> silky, zero-stretch look on flat beaches AND steep canyon walls!
        const uMetric = (vx + Math.sign(vx) * Math.max(0, h) * 0.42) / 56;
        uv.setXY(i, uMetric, vz / 56);
      }

      // Compute normals BEFORE vertex coloring so steep cliffs smoothly expose clean stone tones!
      geo.computeVertexNormals();
      const norm = geo.attributes.normal as THREE.BufferAttribute;

      const colors = new Float32Array(pos.count * 3);
      const cLow = new THREE.Color(palette.terrainLow);
      const cMid = new THREE.Color(palette.terrainMid);
      const cHigh = new THREE.Color(palette.terrainHigh);
      const cPeak = new THREE.Color(palette.terrainPeak);
      const cWetShore = cLow.clone().multiplyScalar(0.8);
      const cSeabedDeep = new THREE.Color(0x0f4763);
      const cCliffRock = cHigh.clone().multiplyScalar(0.92);

      const secondPalette = this.level.secondaryBiome
        ? THEME_CONFIG.biomes[this.level.secondaryBiome]
        : null;
      const sLow = secondPalette ? new THREE.Color(secondPalette.terrainLow) : cLow;
      const sMid = secondPalette ? new THREE.Color(secondPalette.terrainMid) : cMid;
      const sHigh = secondPalette ? new THREE.Color(secondPalette.terrainHigh) : cHigh;
      const sPeak = secondPalette ? new THREE.Color(secondPalette.terrainPeak) : cPeak;
      const tmpSecond = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const h = pos.getY(i);
        const vz = pos.getZ(i);
        const slopeY = norm.getY(i); // 1 = flat, < 0.84 = steep cliff

        if (palette.hasWater && h < -1.5) {
          const depthT = Math.min(1, (-h - 1.5) / 26);
          _colorA.copy(cWetShore).lerp(cSeabedDeep, depthT);
        } else if (palette.hasWater && h < 1.8) {
          const shoreT = Math.max(0, (h + 1.5) / 3.3);
          _colorA.copy(cWetShore).lerp(cLow, shoreT);
        } else if (h < 5.0) {
          _colorA.copy(cLow);
        } else if (h < 30) {
          const t = (h - 5.0) / 25.0;
          _colorA.copy(cLow).lerp(cMid, t);
        } else if (h < 74) {
          const t = (h - 30) / 44;
          _colorA.copy(cMid).lerp(cHigh, t);
        } else {
          const t = Math.min(1, (h - 74) / 54);
          _colorA.copy(cHigh).lerp(cPeak, t);
        }

        const mix = getTerrainBiomeBlend(
          vz,
          this.level.secondaryBiome,
          this.level.biome,
        );
        if (mix > 0 && secondPalette && h >= -1.5) {
          if (h < 5.0) {
            tmpSecond.copy(sLow);
          } else if (h < 30) {
            const t = (h - 5.0) / 25.0;
            tmpSecond.copy(sLow).lerp(sMid, t);
          } else if (h < 74) {
            const t = (h - 30) / 44;
            tmpSecond.copy(sMid).lerp(sHigh, t);
          } else {
            const t = Math.min(1, (h - 74) / 54);
            tmpSecond.copy(sHigh).lerp(sPeak, t);
          }
          _colorA.lerp(tmpSecond, mix);
        }

        // Clean sculpted cliff tone blend on steep slopes
        if (slopeY < 0.86 && h > 3.0) {
          const cliffT = Math.min(1, (0.86 - slopeY) / 0.36);
          _colorA.lerp(cCliffRock, cliffT * 0.48);
        }

        // Gentle sunlit macro warmth variation (keeps terrain clean & bright, never muddy)
        const macroNoise =
          0.95 +
          0.05 * Math.sin(vx * 0.014 + vz * 0.011) +
          0.03 * Math.cos(vx * 0.032 - vz * 0.025);
        _colorA.multiplyScalar(macroNoise);

        // Preserve charred vertex coloring for all persisted craters
        for (let c = 0; c < this.craters.length; c++) {
          const cr = this.craters[c];
          const localZSpan = cr.z <= 860 ? 5.2 : 34;
          const visualR = Math.max(cr.radius * 1.55, localZSpan * 0.72);
          const d = Math.hypot(vx - cr.x, vz - cr.z);
          if (d < visualR) {
            const f = 0.5 * (1 + Math.cos((Math.PI * d) / visualR));
            _colorA.lerp(_charColor, Math.min(0.92, f * 1.2));
          }
        }

        colors[i * 3] = _colorA.r;
        colors[i * 3 + 1] = _colorA.g;
        colors[i * 3 + 2] = _colorA.b;
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeBoundingSphere();

      const terrainMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: this.textures.terrainDetail[this.level.biome],
        normalMap: this.textures.terrainNormal[this.level.biome],
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughnessMap: this.textures.terrainRoughness[this.level.biome],
        roughness: 0.90,
        metalness: 0.02,
      });
      this.terrainGeo = geo;
      this.terrainMesh = new THREE.Mesh(geo, terrainMat);
      this.worldGroup.add(this.terrainMesh);

      // Re-mount 3D sculpted crater pits & upturned rim chunks for all persisted craters in this level
      this.worldGroup.add(this.craterGroup);
      for (let c = 0; c < this.craters.length; c++) {
        this.spawnCraterChunkMesh(this.craters[c]);
      }
    }

    // 2. Animated Ocean Water + Shoreline Foam Wave
    if (palette.hasWater) {
      const waterLen = this.level.distanceMeters + 1800;
      const waterGeo = new THREE.PlaneGeometry(2400, waterLen, 1, 1);
      waterGeo.rotateX(-Math.PI / 2);
      waterGeo.translate(0, 0, waterLen * 0.5 - 500);

      const waterMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(palette.waterShallow),
        map: this.textures.oceanFoam,
        bumpMap: this.textures.oceanNormal,
        bumpScale: 1.4,
        roughness: 0.16,
        metalness: 0.35,
        transparent: true,
        opacity: palette.isUnderwaterStart ? 0.72 : 0.84,
        side: THREE.DoubleSide,
      });
      this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
      this.waterMesh.position.y = 0;
      this.worldGroup.add(this.waterMesh);

      const foamGeo = new THREE.PlaneGeometry(1800, waterLen, 1, 1);
      foamGeo.rotateX(-Math.PI / 2);
      foamGeo.translate(0, 0.25, waterLen * 0.5 - 500);
      const foamMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: this.textures.oceanFoam,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.foamMesh = new THREE.Mesh(foamGeo, foamMat);
      this.worldGroup.add(this.foamMesh);
    }

    // 3. Instanced Articulated Trees & Coastal Boulders
    this.populateBiomeProps(palette);

    // 4. Layered 3D Cloud Clusters
    this.populateClouds(palette);

    // 5. Biome Launcher Rig at origin
    const launcherGroundY = palette.isSkyLevel
      ? this.level.launchAltitude - 2.2
      : palette.isUnderwaterStart
        ? this.level.launchAltitude - 4.5
        : this.level.launcher === 'warship'
          ? 0
          : Math.max(0.2, sampleTerrainHeight(0, 0, this.level.biome, this.level.seed));

    const initialRailPitch =
      this.launchState === 'MENU_IDLE' ? IDLE_REST_PITCH_DEG : this.aimPitchDeg;
    this.launcherRig = buildLauncherModel(
      this.level.launcher,
      initialRailPitch,
      this.textures,
    );
    this.launcherRig.root.position.set(0, launcherGroundY, 0);
    this.worldGroup.add(this.launcherRig.root);

    // 6. Optional Mid-Map Targets
    for (const target of this.layout.targets) {
      const model = buildTargetModel(target, this.textures);
      model.position.set(target.x, target.y, target.z);
      this.worldGroup.add(model);
      this.targetMeshes.set(target.id, model);
    }

    // 7. Rule 5: Multi-Chunk Boss at levelFinishDistance
    this.bossRig = buildBossModel(this.layout.boss, this.textures);
    this.bossRig.root.position.set(
      this.layout.boss.x,
      this.layout.boss.y,
      this.layout.boss.z,
    );
    this.worldGroup.add(this.bossRig.root);

    // 8. Rotating Radar Stations with Scanning Red Radar Cones (destructible on direct hit!)
    for (const radar of this.layout.radars) {
      const { root, spinner } = buildRadarModel(this.textures);
      root.position.set(radar.x, radar.y, radar.z);
      spinner.rotation.y = radar.sweepAngle;
      root.visible = !radar.destroyed;
      this.worldGroup.add(root);
      this.radarMeshes.set(radar.id, root);
      this.radarSpinners.push({ spinner, speed: radar.sweepSpeed });
    }
  }

  private populateBiomeProps(palette: BiomePalette): void {
    if (palette.isSkyLevel) return;

    const treeCount =
      this.level.biome === 'tropical' || this.level.biome === 'mountain' ? 95 : 0;
    if (treeCount > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.42, 0.85, 11.5, 7);
      trunkGeo.translate(0, 5.75, 0);
      const trunkMat = new THREE.MeshStandardMaterial({
        color: this.level.biome === 'tropical' ? 0x855834 : 0x5c4028,
        roughness: 0.9,
      });

      const crownGeo =
        this.level.biome === 'tropical'
          ? new THREE.DodecahedronGeometry(4.4, 0)
          : new THREE.ConeGeometry(4.2, 14.0, 7);
      if (this.level.biome === 'tropical') {
        crownGeo.scale(1.35, 0.52, 1.35);
        crownGeo.translate(0, 11.6, 0);
      } else {
        crownGeo.translate(0, 12.2, 0);
      }
      const crownMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.76,
      });

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);

      let placed = 0;
      for (let i = 0; i < treeCount * 3 && placed < treeCount; i++) {
        const z =
          25 +
          ((i * 197 + this.level.seed * 31) %
            Math.max(400, this.level.distanceMeters));
        const side = i % 2 === 0 ? 1 : -1;
        const x = side * (28 + ((i * 83) % 190));
        const y = sampleTerrainHeight(x, z, this.level.biome, this.level.seed);
        if (y < 2.2) continue;

        const sc = 0.85 + ((i * 29) % 35) * 0.01;
        _dummyPos.set(x, y - 0.3, z);
        _dummyEuler.set(
          this.level.biome === 'tropical' ? 0.14 : 0,
          (i * 1.7) % 6.28,
          0,
        );
        _dummyQuat.setFromEuler(_dummyEuler);
        _dummyScale.set(sc, sc, sc);
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        trunks.setMatrixAt(placed, _dummyMat);
        crowns.setMatrixAt(placed, _dummyMat);

        _colorB.setHex(
          this.level.biome === 'tropical'
            ? placed % 2 === 0
              ? 0x22c55e
              : 0x16a34a
            : placed % 2 === 0
              ? 0x1e603f
              : 0x2b7a4b,
        );
        crowns.setColorAt(placed, _colorB);
        placed++;
      }
      trunks.count = placed;
      crowns.count = placed;
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      this.worldGroup.add(trunks, crowns);
    }

    const rockCount = 75;
    const rockGeo = new THREE.DodecahedronGeometry(4.5, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: this.level.biome === 'arctic' ? 0.3 : 0.86,
      metalness: this.level.biome === 'arctic' ? 0.15 : 0.05,
    });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    let rPlaced = 0;
    for (let i = 0; i < rockCount * 2 && rPlaced < rockCount; i++) {
      const z =
        45 +
        ((i * 251 + this.level.seed * 41) %
          Math.max(500, this.level.distanceMeters));
      const side = i % 2 === 0 ? 1 : -1;
      const x = side * (36 + ((i * 113) % 210));
      const y = sampleTerrainHeight(x, z, this.level.biome, this.level.seed);
      if (this.level.biome !== 'arctic' && y < -2) continue;

      const sx = 0.8 + ((i * 17) % 18) * 0.12;
      const sy = 0.65 + ((i * 23) % 15) * 0.12;
      _dummyPos.set(x, Math.max(-1, y), z);
      _dummyEuler.set((i % 5) * 0.3, (i % 7) * 0.6, 0);
      _dummyQuat.setFromEuler(_dummyEuler);
      _dummyScale.set(sx, sy, sx);
      _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
      rocks.setMatrixAt(rPlaced, _dummyMat);

      const rockHex =
        this.level.biome === 'desert'
          ? 0xb4532a
          : this.level.biome === 'arctic'
            ? 0xdff5ff
            : 0x6b7280;
      rocks.setColorAt(rPlaced, _colorB.setHex(rockHex));
      rPlaced++;
    }
    rocks.count = rPlaced;
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.worldGroup.add(rocks);
  }

  private populateClouds(palette: BiomePalette): void {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.cloudTint),
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      opacity: 0.92,
    });
    const puffGeo = new THREE.IcosahedronGeometry(14, 1);

    const count = palette.isSkyLevel ? 48 : 26;
    for (let i = 0; i < count; i++) {
      const cluster = new THREE.Group();
      for (let p = 0; p < 4; p++) {
        const m = new THREE.Mesh(puffGeo, cloudMat);
        m.position.set(
          (p - 1.5) * 14,
          p % 2 === 0 ? 4 : -1,
          ((p % 3) - 1) * 9,
        );
        const s = p === 1 || p === 2 ? 1.25 : 0.85;
        m.scale.set(s * 1.4, s * 0.65, s);
        cluster.add(m);
      }

      const z = -120 + (i / count) * (this.level.distanceMeters + 800);
      const x = ((i * 173 + this.level.seed * 19) % 880) - 440;
      const y = palette.isSkyLevel
        ? i % 3 === 0
          ? 75 + (i % 5) * 12
          : 290 + (i % 4) * 28
        : 160 + (i % 6) * 42;
      cluster.position.set(x, y, z);
      this.worldGroup.add(cluster);
      this.cloudClusters.push(cluster);
    }
  }

  private rebuildCraft(): void {
    if (this.craftRig) {
      this.craftRig.root.parent?.remove(this.craftRig.root);
    }
    const craftSpec = getCraftById(this.save.selectedCraftId);
    this.craftRig = buildCraftModel(
      craftSpec,
      this.save.shapeTier,
      this.save.fuelTier,
      this.save.evolutionStage,
      this.textures,
      this.save.boosterLevel,
    );

    const onPad =
      this.launchState === 'MENU_IDLE' ||
      this.launchState === 'READY_TO_AIM' ||
      this.launchState === 'SPOOLING_AIM';

    if (this.launcherRig && onPad) {
      // Seat dainty L1 starter rocket AND full-size evolved missiles flush in the launch rail cradle
      this.craftRig.root.position.set(0, 0.2 + this.craftRig.radius, 1.35);
      this.craftRig.root.rotation.set(0, 0, 0);
      this.craftRig.thrusterFlame.visible = false;
      this.craftRig.thrusterLight.intensity = 0;
      this.launcherRig.railPivot.add(this.craftRig.root);
    } else {
      this.scene.add(this.craftRig.root);
    }
  }

  /**
   * Centered directly behind and slightly above the launcher (offsetX = 0, never side-on!).
   * Smoothly glides over ~0.8s from the slightly higher MENU_IDLE vantage into the focused
   * over-the-tail READY_TO_AIM / SPOOLING_AIM launch camera.
   */
  private positionCameraForLaunchpad(dt: number): void {
    const baseY = this.launcherRig ? this.launcherRig.root.position.y : 0;
    const isNarrow = this.camera.aspect < 0.72;
    const isIdle = this.launchState === 'MENU_IDLE';

    // Directly behind launcher centerline (X = 0) and slightly above it
    const targetX = 0;
    const targetY = baseY + (isIdle ? 6.4 : 5.1);
    const targetZ = isIdle
      ? isNarrow
        ? -14.8
        : -13.4
      : isNarrow
        ? -12.6
        : -11.4;

    if (dt === 0) {
      this.camera.position.set(targetX, targetY, targetZ);
    } else {
      // Deliberate, weighty cinematic glide between pressing start and aiming
      const alpha = 1 - Math.exp(-3.1 * dt);
      this.camera.position.x += (targetX - this.camera.position.x) * alpha;
      this.camera.position.y += (targetY - this.camera.position.y) * alpha;
      this.camera.position.z += (targetZ - this.camera.position.z) * alpha;
    }

    const lookY = baseY + (isIdle ? (isNarrow ? 1.8 : 2.3) : 3.4);
    const lookZ = isIdle ? 4.8 : 8.5;
    _camLook.set(0, lookY, lookZ);
    if (this.launchState === 'SPOOLING_AIM' && this.spoolProgress > 0.05) {
      const vib = this.spoolProgress * 0.09;
      _camLook.x += (Math.random() - 0.5) * vib;
      _camLook.y += (Math.random() - 0.5) * vib;
    }
    this.camera.lookAt(_camLook);
  }

  private getCurrentSteerInput(): { steerX: number; steerY: number } {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;

    const steerX = THREE.MathUtils.clamp(this.dragSteerX + kx, -1, 1);
    const steerY = THREE.MathUtils.clamp(this.dragSteerY + ky, -1, 1);
    return { steerX, steerY };
  }

  private updateWorldAnimations(dt: number): void {
    if (this.waterMesh) {
      this.textures.oceanNormal.offset.y -= dt * 0.14;
      this.textures.oceanNormal.offset.x += dt * 0.04;
      this.textures.oceanFoam.offset.y -= dt * 0.08;
    }
    if (this.foamMesh) {
      this.foamMesh.position.y =
        0.25 + Math.sin(this.clock.elapsedTime * 2.2) * 0.12;
    }

    for (let i = 0; i < this.radarSpinners.length; i++) {
      this.radarSpinners[i].spinner.rotation.y +=
        this.radarSpinners[i].speed * dt;
    }
    if (this.launcherRig?.radarDish) {
      this.launcherRig.radarDish.rotation.y += dt * 1.4;
    }

    if (this.launcherRig) {
      if (this.launcherRig.doorLeft && this.launcherRig.doorRight) {
        const targetOpen = this.launchState === 'MENU_IDLE' ? 4.4 : 7.6;
        const alpha = 1 - Math.exp(-5 * dt);
        this.launcherRig.doorLeft.position.x +=
          (-targetOpen - this.launcherRig.doorLeft.position.x) * alpha;
        this.launcherRig.doorRight.position.x +=
          (targetOpen - this.launcherRig.doorRight.position.x) * alpha;
      }
      if (this.railRecoil > 0.001) {
        this.railRecoil *= Math.exp(-7 * dt);
        this.launcherRig.recoilGroup.position.y = -this.railRecoil * 0.75;
      } else {
        this.launcherRig.recoilGroup.position.y = 0;
      }
    }

    for (let i = 0; i < this.cloudClusters.length; i++) {
      this.cloudClusters[i].position.x += dt * 2.2;
      if (this.cloudClusters[i].position.x > 460) {
        this.cloudClusters[i].position.x = -460;
      }
    }

    this.skyDome.mesh.position.copy(this.camera.position);

    // Smooth 3D underwater atmosphere crossfade (fog, sky dome, water underside opacity, lighting)
    const hasWater = THEME_CONFIG.biomes[this.level.biome].hasWater;
    const cameraSubmerged = hasWater && this.camera.position.y < 0.05;
    const targetUW = cameraSubmerged ? 1 : 0;
    const uwAlpha = 1 - Math.exp(-11 * dt);
    this.underwaterBlend += (targetUW - this.underwaterBlend) * uwAlpha;
    if (this.underwaterBlend < 0.002 && targetUW === 0) this.underwaterBlend = 0;

    const fog = this.scene.fog;
    if (fog instanceof THREE.FogExp2) {
      fog.color.copy(this.airFogColor).lerp(_uwFogColor, this.underwaterBlend);
      fog.density =
        this.airFogDensity + (0.0105 - this.airFogDensity) * this.underwaterBlend;
    }
    this.skyDome.uniforms.uZenith.value
      .copy(this.airSkyZenith)
      .lerp(_uwZenithColor, this.underwaterBlend);
    this.skyDome.uniforms.uHorizon.value
      .copy(this.airSkyHorizon)
      .lerp(_uwHorizonColor, this.underwaterBlend);
    this.sunLight.intensity = 2.2 - this.underwaterBlend * 0.72;
    this.renderer.toneMappingExposure = 1.15 - this.underwaterBlend * 0.16;

    if (this.waterMesh) {
      const mat = this.waterMesh.material as THREE.MeshStandardMaterial;
      const baseOpacity = THEME_CONFIG.biomes[this.level.biome].isUnderwaterStart
        ? 0.72
        : 0.84;
      mat.opacity = baseOpacity - this.underwaterBlend * 0.28;
    }

    if (this.waterTransitionTimer > 0) {
      this.waterTransitionTimer = Math.max(0, this.waterTransitionTimer - dt);
      if (this.waterTransitionTimer <= 0) {
        this.waterTransitionPulse = null;
      }
    }
  }

  private emitHud(): void {
    const projectedTargets: ProjectedTargetBracket[] = [];

    if (this.launchState === 'IN_FLIGHT' && !this.impactAnimating && this.flight) {
      const f = this.flight;
      const candidates: Array<{
        id: string;
        x: number;
        y: number;
        z: number;
        dist: number;
        isFinish: boolean;
        label?: string;
        kind: WorldTarget['kind'] | 'boss';
      }> = [];

      for (let i = 0; i < this.layout.targets.length; i++) {
        const t = this.layout.targets[i];
        if (t.destroyed || t.z < f.z - 15) continue;
        const dist = Math.hypot(t.x - f.x, t.y - f.y, t.z - f.z);
        if (dist < 1350) {
          candidates.push({
            id: t.id,
            x: t.x,
            y: t.y + (t.kind === 'fortress' ? 6 : 4),
            z: t.z,
            dist,
            isFinish: false,
            kind: t.kind,
          });
        }
      }

      // Always include Multi-Chunk Boss at finish distance
      const boss = this.layout.boss;
      if (boss.z >= f.z - 25) {
        const bDist = Math.hypot(boss.x - f.x, boss.y - f.y, boss.z - f.z);
        const rem = Math.max(0, boss.totalChunks - boss.destroyedChunks);
        candidates.push({
          id: 'level_boss',
          x: boss.x,
          y: boss.y + 18,
          z: boss.z,
          dist: bDist,
          isFinish: true,
          label: `BOSS ${rem}/${boss.totalChunks} · ${Math.round(bDist)}m`,
          kind: 'boss',
        });
      }

      candidates.sort((a, b) => a.dist - b.dist);

      for (let i = 0; i < candidates.length && projectedTargets.length < 4; i++) {
        const c = candidates[i];
        _proj.set(c.x, c.y, c.z);
        _proj.project(this.camera);
        if (_proj.z >= -1 && _proj.z <= 1) {
          const xPct = (_proj.x * 0.5 + 0.5) * 100;
          const yPct = (-_proj.y * 0.5 + 0.5) * 100;
          if (xPct >= 6 && xPct <= 94 && yPct >= 10 && yPct <= 86) {
            const overlaps = projectedTargets.some(
              (other) =>
                Math.abs(other.xPct - xPct) < 8 &&
                Math.abs(other.yPct - yPct) < 8,
            );
            if (!overlaps) {
              projectedTargets.push({
                id: c.id,
                xPct,
                yPct,
                distanceMeters: Math.round(c.dist),
                isFinish: c.isFinish,
                label: c.label,
                kind: c.kind,
              });
            }
          }
        }
      }
    }

    const f = this.flight;
    const boss = this.layout.boss;
    const boosterPct =
      f && f.maxBoosterCharge > 0
        ? Math.round((f.boosterCharge / f.maxBoosterCharge) * 100)
        : this.save.boosterLevel > 0
          ? 100
          : 0;
    this.callbacks.onHudUpdate({
      launchState: this.launchState,
      paused: this.paused,
      aimPitchDeg: Math.round(this.aimPitchDeg),
      spoolProgress: this.spoolProgress,
      speedKmh: f ? Math.round(f.speed * 3.6) : 0,
      fuelPct: f && f.maxFuel > 0 ? Math.round((f.fuel / f.maxFuel) * 100) : 100,
      fuelBurnRate: f ? Number(f.fuelBurnRate.toFixed(2)) : 1.0,
      engineEnabled: f ? f.engineEnabled : true,
      throttleHeld: this.isThrottleHeld(),
      boosterLevel: this.save.boosterLevel,
      boosterPct,
      boosting: Boolean(f?.boosting),
      lowLevelFlow: f ? f.lowLevelFlow : 0,
      momentumLevel: f ? f.momentumLevel : 0,
      speedSurgeActive: Boolean(f && f.speedSurgeTimer > 0.05),
      distanceMeters: f ? Math.max(0, Math.round(f.z)) : 0,
      levelDistanceMeters: this.level.distanceMeters,
      altitudeMeters: f ? Math.round(f.y) : Math.round(this.level.launchAltitude),
      depthMeters: f && f.underwater ? Math.max(1, Math.round(-f.y)) : 0,
      underwater: Boolean(f?.underwater),
      cameraUnderwater:
        THEME_CONFIG.biomes[this.level.biome].hasWater &&
        this.camera.position.y < 0.05,
      waterTransitionPulse: this.waterTransitionPulse,
      waterFizzling: Boolean(
        this.impactAnimating && f && f.impactKind === 'water',
      ),
      skidding: Boolean(f?.skidding),
      fuelCutoff: Boolean(f?.fuelCutoffTriggered),
      stalling: Boolean(f?.stalling),
      windKmh: f ? Math.round(Math.abs(f.windX) * 3.6) : 0,
      windDir: f && Math.abs(f.windX) > 1.2 ? (f.windX > 0 ? 1 : -1) : 0,
      radarLockProgress: f ? f.radarLockProgress : 0,
      stageJettisonAvailable: Boolean(
        this.launchState === 'IN_FLIGHT' &&
          !this.impactAnimating &&
          this.save.unlockedHardware.stageJettison &&
          f &&
          !f.stageJettisoned,
      ),
      groundSkimSeconds: f ? Math.round(f.groundSkimSeconds) : 0,
      targetsDestroyed: f ? f.targetsDestroyed : 0,
      bossRemainingChunks: Math.max(0, boss.totalChunks - boss.destroyedChunks),
      bossTotalChunks: boss.totalChunks,
      craterCount: this.craters.length,
      projectedTargets,
    });
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);

    this.updateWorldAnimations(dt);

    // Rule 4: 0.9s 360-degree Y-axis showcase spin on launcher rail
    if (this.showcaseSpinTimer > 0 && this.craftRig) {
      this.showcaseSpinTimer = Math.max(0, this.showcaseSpinTimer - dt);
      const t = 1 - this.showcaseSpinTimer / SHOWCASE_SPIN_DURATION_SEC;
      // Smooth cubic ease-in-out full 360° turn
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.craftRig.root.rotation.y = eased * Math.PI * 2;
      if (this.showcaseSpinTimer <= 0) {
        this.craftRig.root.rotation.y = 0;
      }
    }

    if (
      this.launchState === 'MENU_IDLE' ||
      this.launchState === 'READY_TO_AIM'
    ) {
      // Smooth hydraulic rail elevation between MENU_IDLE (22°) and READY_TO_AIM (aimPitchDeg)
      const desiredRailPitch =
        this.launchState === 'MENU_IDLE' ? IDLE_REST_PITCH_DEG : this.aimPitchDeg;
      this.railVisualPitchDeg +=
        (desiredRailPitch - this.railVisualPitchDeg) * (1 - Math.exp(-3.4 * dt));
      this.applyRailPitch(this.railVisualPitchDeg);
      this.positionCameraForLaunchpad(dt);
    } else if (this.launchState === 'SPOOLING_AIM') {
      // Keyboard pitch adjust while holding Space
      const vSign = this.save.settings.invertVertical ? 1 : -1;
      let pitchRate = 0;
      if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) pitchRate -= vSign * 42;
      if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) pitchRate += vSign * 42;
      if (pitchRate !== 0) {
        this.aimPitchDeg = THREE.MathUtils.clamp(
          this.aimPitchDeg + pitchRate * dt,
          MIN_AIM_PITCH_DEG,
          MAX_AIM_PITCH_DEG,
        );
      }
      this.railVisualPitchDeg +=
        (this.aimPitchDeg - this.railVisualPitchDeg) * (1 - Math.exp(-10 * dt));
      this.applyRailPitch(this.railVisualPitchDeg);

      // Fill ignition ring smoothly over 1.2s with nozzle glow & sparks
      this.spoolProgress = Math.min(
        1,
        this.spoolProgress + dt / SPOOL_DURATION_SEC,
      );
      if (this.craftRig) {
        this.craftRig.thrusterFlame.visible = true;
        const glowScale = 0.25 + this.spoolProgress * 0.65;
        this.craftRig.thrusterFlame.scale.set(
          0.65,
          0.65,
          glowScale * (0.85 + Math.random() * 0.3),
        );
        this.craftRig.thrusterLight.intensity = 1.8 + this.spoolProgress * 5.2;

        this.spoolSparkAccum += dt;
        if (this.spoolSparkAccum >= 0.055) {
          this.spoolSparkAccum = 0;
          this.craftRig.thrusterFlame.getWorldPosition(_worldPos);
          this.vfx.spawnNozzleSparks(
            _worldPos.x,
            _worldPos.y,
            _worldPos.z,
            this.spoolProgress,
          );
        }
      }

      this.spoolTickAccum += dt;
      if (this.spoolTickAccum >= 0.18 && this.spoolProgress < 1) {
        this.spoolTickAccum = 0;
        soundEngine.playSpoolTick(this.spoolProgress);
      }

      this.positionCameraForLaunchpad(dt);
      this.hudAccum += dt;
      if (this.hudAccum >= 0.033) {
        this.hudAccum = 0;
        this.emitHud();
      }
    } else if (
      this.launchState === 'IN_FLIGHT' &&
      !this.paused &&
      !this.impactAnimating &&
      this.flight &&
      this.craftRig
    ) {
      const dragDecay = Math.exp(-(this.pointerActive ? 5.5 : 9.0) * dt);
      this.dragSteerX *= dragDecay;
      this.dragSteerY *= dragDecay;

      const { steerX, steerY } = this.getCurrentSteerInput();
      if (this.launchGraceTimer > 0) {
        this.launchGraceTimer = Math.max(0, this.launchGraceTimer - dt);
      }
      const throttleHeld = this.isThrottleHeld();
      const engineActive = this.launchGraceTimer > 0 || throttleHeld;
      const boostActive =
        this.boostButtonHeld ||
        this.keys.has('Space') ||
        this.keys.has('KeyB');

      const stepRes = stepFlightPhysics(
        this.flight,
        this.level,
        this.stats,
        this.layout,
        {
          steerX,
          steerY,
          invertVertical: this.save.settings.invertVertical,
          invertHorizontal: this.save.settings.invertHorizontal,
          sensitivity: this.save.settings.sensitivity,
          engineEnabled: engineActive,
          boostActive,
        },
        dt,
        this.craters,
      );

      // Sync patrolling target meshes
      for (let i = 0; i < this.layout.targets.length; i++) {
        const t = this.layout.targets[i];
        const mesh = this.targetMeshes.get(t.id);
        if (mesh) {
          mesh.visible = !t.destroyed;
          mesh.position.x = t.x;
        }
      }

      const f = this.flight;
      this.craftRig.root.position.set(f.x, f.y, f.z);
      this.craftRig.root.rotation.order = 'YXZ';
      const sh = f.shudderIntensity;
      const tNow = f.elapsed;
      const rattlePitch =
        sh > 0.08 ? Math.sin(tNow * 46) * sh * (f.stalling || f.boosting ? 0.085 : 0.042) : 0;
      const rattleRoll =
        sh > 0.08 ? Math.cos(tNow * 39 + 0.7) * sh * (f.stalling || f.boosting ? 0.14 : 0.075) : 0;
      this.craftRig.root.rotation.set(
        -f.pitch + rattlePitch,
        f.yaw,
        f.roll + rattleRoll,
      );

      if (f.stalling || f.boosting) {
        this.cameraTrauma = Math.max(this.cameraTrauma, f.boosting ? 0.26 : 0.22);
      } else if (sh > 0.42) {
        this.cameraTrauma = Math.max(this.cameraTrauma, (sh - 0.35) * 0.28);
      }

      const vSign = this.save.settings.invertVertical ? -1 : 1;
      const hSign = this.save.settings.invertHorizontal ? -1 : 1;
      const elev = f.smoothedSteerY * vSign * 0.56;
      const rollDefl = f.smoothedSteerX * hSign * 0.52;
      this.craftRig.leftAileron.rotation.x = elev - rollDefl;
      this.craftRig.rightAileron.rotation.x = elev + rollDefl;
      this.craftRig.rudder.rotation.y = -rollDefl * 0.85;

      const mainBurning = f.fuel > 0 && f.engineEnabled;
      const burning = mainBurning || f.boosting;

      // Detect release-to-save throttle cutoff -> fire transitions into a wispy chemtrail cloud-out!
      if (this.wasMainBurning && !mainBurning && !f.underwater && f.fuel > 0) {
        _forward.set(0, 0, -1).applyEuler(this.craftRig.root.rotation);
        this.vfx.spawnFlameCloudOut(
          f.x + _forward.x * 3.1,
          f.y + _forward.y * 3.1,
          f.z + _forward.z * 3.1,
          f.vx,
          f.vy,
          f.vz,
        );
        this.cloudOutTimer = 0.48;
        soundEngine.playTick(0.76);
      }
      this.wasMainBurning = mainBurning;

      if (this.cloudOutTimer > 0) {
        this.cloudOutTimer = Math.max(0, this.cloudOutTimer - dt);
      }

      // Smooth flame fade-out on release so fire smoothly dissipates into cloud-out vapor instead of snapping off
      const targetFlame = burning ? 1 : 0;
      const flameRate = burning ? 16 : 7.5;
      this.flameIntensity +=
        (targetFlame - this.flameIntensity) * Math.min(1, flameRate * dt);
      if (this.flameIntensity < 0.03 && !burning) {
        this.flameIntensity = 0;
      }

      this.craftRig.thrusterFlame.visible = this.flameIntensity > 0.03;
      if (this.flameIntensity > 0.03) {
        const flicker = 0.85 + Math.random() * 0.35;
        const fi = this.flameIntensity;
        if (f.boosting) {
          this.craftRig.thrusterFlameMat.color.setHex(0x22d3ee);
          this.craftRig.thrusterLight.color.setHex(0x38bdf8);
          this.craftRig.thrusterFlame.scale.set(
            1.35 * fi,
            1.35 * fi,
            flicker * (f.underwater ? 0.95 : 1.75) * fi,
          );
          this.craftRig.thrusterLight.intensity = 9.5 * flicker * fi;
        } else {
          // As flame dies down on release, shift toward pale warm cloud-amber as it chemtrails out
          _colorA.setHex(this.craftRig.baseFlameHex);
          _colorB.setHex(0xfef3c7);
          this.craftRig.thrusterFlameMat.color.copy(_colorA).lerp(_colorB, 1 - fi);
          this.craftRig.thrusterLight.color.setHex(
            this.craftRig.baseFlameHex === 0x38bdf8 ? 0x38bdf8 : 0xff8c1a,
          );
          this.craftRig.thrusterFlame.scale.set(
            0.55 + 0.45 * fi,
            0.55 + 0.45 * fi,
            flicker * (f.underwater ? 0.6 : 1.15) * fi,
          );
          this.craftRig.thrusterLight.intensity =
            (f.underwater ? 3 : 6.5) * flicker * fi;
        }
      } else {
        this.craftRig.thrusterLight.intensity = 0;
      }

      // Subtle audio reward when timed gentle pull-up triggers momentum speed pick-up
      if (stepRes.momentumSurgeTriggered) {
        soundEngine.playTick(1.38);
      }

      // Rule 3: Fuel Cutoff (NO explosion! Extinguish flame into chemtrail cloud-out + 6 gray smoke puffs)
      if (stepRes.fuelCutoffJustHappened) {
        _forward.set(0, 0, -1).applyEuler(this.craftRig.root.rotation);
        this.vfx.spawnCutoffSmoke(
          f.x + _forward.x * 3.0,
          f.y + _forward.y * 3.0,
          f.z + _forward.z * 3.0,
        );
        this.vfx.spawnFlameCloudOut(
          f.x + _forward.x * 3.1,
          f.y + _forward.y * 3.1,
          f.z + _forward.z * 3.1,
          f.vx,
          f.vy,
          f.vz,
        );
        this.cloudOutTimer = 0.55;
        soundEngine.playFuelCutoff();
      }

      // Powered Ground-Skim Bounce (while fuel remains!) -> gouges a smaller crater chunk, sprays dirt & jolts camera!
      if (stepRes.groundBounce) {
        soundEngine.playSkidGrind();
        this.vfx.spawnSkidSparks(f.x, f.y - 0.5, f.z, f.vx, f.vz);
        this.vfx.spawnSkidSparks(f.x + 0.6, f.y - 0.5, f.z, f.vx * 1.1, f.vz);
        if (!f.underwater && this.level.biome !== 'sky') {
          this.deformTerrainCrater(f.x, f.z, 4.6, 0.9, true);
        }
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.42);
      }

      if (stepRes.waterSkip) {
        soundEngine.playSplashDive();
        this.vfx.triggerExplosion(f.x, 0, f.z, true, false);
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.34);
      }

      // Rule 3: Shallow-angle 0.35s ground skid sparks & grind SFX
      if (stepRes.skidStarted) {
        soundEngine.playSkidGrind();
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
      }
      if (stepRes.skiddingTick) {
        this.vfx.spawnSkidSparks(f.x, f.y, f.z, f.vx, f.vz);
        this.cameraTrauma = Math.max(this.cameraTrauma, 0.25);
      }

      soundEngine.updateFlightLoop(
        f.speed,
        burning,
        f.underwater,
        f.shudderIntensity,
        f.stalling,
      );

      if (stepRes.enteredWater) {
        soundEngine.playSplashDive();
        this.vfx.triggerWaterEntrySplash(f.x, 0, f.z, false);
        this.waterTransitionPulse = 'enter';
        this.waterTransitionTimer = 0.45;
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.28);
        this.emitHud();
      } else if (stepRes.exitedWater) {
        soundEngine.playWaterBreach();
        this.vfx.triggerWaterEntrySplash(f.x, 0, f.z, true);
        this.waterTransitionPulse = 'exit';
        this.waterTransitionTimer = 0.45;
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.24);
        this.emitHud();
      }

      if (stepRes.flakBuffet) {
        this.vfx.spawnFlakBurst(f.x, f.y, f.z + 8);
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.42);
      }

      // Radar Lock warning audio & AA Flak puffs
      if (f.radarLockProgress > 0.15) {
        this.flakAudioAccum += dt;
        const interval = Math.max(0.14, 0.55 - f.radarLockProgress * 0.38);
        if (this.flakAudioAccum >= interval) {
          this.flakAudioAccum = 0;
          soundEngine.playRadarBeep();
          if (f.radarLockProgress > 0.52) {
            this.vfx.spawnFlakBurst(
              f.x + (Math.random() - 0.5) * 16,
              f.y + (Math.random() - 0.5) * 10,
              f.z + 25,
            );
          }
        }
      }

      // Pooled Smoke Trail / Wingtip Contrails / Bubbles
      this.smokeAccum += dt;
      if (this.smokeAccum >= 0.04) {
        this.smokeAccum = 0;
        _forward.set(0, 0, -1).applyEuler(this.craftRig.root.rotation);
        const tailX = f.x + _forward.x * 3.4;
        const tailY = f.y + _forward.y * 3.4;
        const tailZ = f.z + _forward.z * 3.4;

        if (f.underwater) {
          this.vfx.spawnPuff(
            tailX,
            tailY,
            tailZ,
            (Math.random() - 0.5) * 2,
            3.5,
            -4,
            0.65,
            0.4,
            1.1,
            'bubble',
          );
        } else if (burning) {
          this.vfx.spawnPuff(
            tailX,
            tailY,
            tailZ,
            (Math.random() - 0.5) * 2.5,
            (Math.random() - 0.5) * 2.5,
            -6,
            0.48,
            0.45,
            1.45,
            'smoke',
          );
        } else if (this.cloudOutTimer > 0) {
          // Billowing wispy chemtrail cloud-out right after releasing fuel throttle
          this.vfx.spawnPuff(
            tailX,
            tailY,
            tailZ,
            (Math.random() - 0.5) * 3.4,
            0.9 + Math.random() * 1.4,
            -4.5,
            0.95,
            0.55,
            2.4,
            'chemtrail',
          );
        }

        // Thin airy chemtrail ribbon while gliding unpowered (saving fuel or coasting)
        if (!f.underwater && !burning && this.cloudOutTimer <= 0 && f.speed > 16) {
          this.chemtrailAccum += 0.04;
          if (this.chemtrailAccum >= 0.08) {
            this.chemtrailAccum = 0;
            this.vfx.spawnPuff(
              tailX,
              tailY,
              tailZ,
              (Math.random() - 0.5) * 1.1,
              0.35,
              -2.2,
              0.82,
              0.24,
              1.15,
              'chemtrail',
            );
          }
        }

        if (!f.underwater && f.speed > 75 && this.save.shapeTier >= 10) {
          this.craftRig.leftWingTip.getWorldPosition(_worldPos);
          this.vfx.spawnPuff(
            _worldPos.x,
            _worldPos.y,
            _worldPos.z,
            0,
            0,
            0,
            0.32,
            0.22,
            0.6,
            'contrail',
          );
          this.craftRig.rightWingTip.getWorldPosition(_worldPos);
          this.vfx.spawnPuff(
            _worldPos.x,
            _worldPos.y,
            _worldPos.z,
            0,
            0,
            0,
            0.32,
            0.22,
            0.6,
            'contrail',
          );
        }
      }

      // Smooth Chase Camera with Slow Rail-Liftoff Blend (lingers behind launcher during first 1.05s of slow crawl!)
      const cosY = Math.cos(f.yaw);
      const sinY = Math.sin(f.yaw);
      const followDist = this.camera.aspect < 0.72 ? 20 : 17.5;
      const baseY = this.launcherRig ? this.launcherRig.root.position.y : 0;
      const liftoffT = Math.min(1, f.elapsed / 1.05);
      const liftoffBlend = liftoffT * liftoffT * (3 - 2 * liftoffT);

      const padCamX = 0;
      const padCamY = baseY + 4.6;
      const padCamZ = this.camera.aspect < 0.72 ? -11.4 : -10.3;

      const chaseX = f.x - sinY * followDist;
      const chaseY = f.underwater
        ? Math.min(-1.15, f.y + 1.45 - Math.sin(f.pitch) * 2.0)
        : f.y + 5.6 - Math.sin(f.pitch) * 4.2;
      const chaseZ = f.z - cosY * followDist;

      _camDesired.set(
        padCamX + (chaseX - padCamX) * liftoffBlend,
        padCamY + (chaseY - padCamY) * liftoffBlend,
        padCamZ + (chaseZ - padCamZ) * liftoffBlend,
      );
      if (this.level.biome !== 'sky') {
        const terrainAtCam = sampleTerrainHeight(
          _camDesired.x,
          _camDesired.z,
          this.level.biome,
          this.level.seed,
          this.craters,
          this.level.secondaryBiome,
        );
        if (f.underwater) {
          // Follow the missile right underwater while staying cleanly above the deep ocean floor!
          const seabedFloor = terrainAtCam + 1.6;
          if (_camDesired.y < seabedFloor) _camDesired.y = seabedFloor;
        } else {
          const camFloor = Math.max(2.5, terrainAtCam + 3.2);
          if (_camDesired.y < camFloor) _camDesired.y = camFloor;
        }
      }

      const camAlpha = 1 - Math.exp(-(4.2 + 4.3 * liftoffBlend) * dt);
      this.camera.position.lerp(_camDesired, camAlpha);

      const targetFov =
        (this.camera.aspect < 0.72 ? 66 : 58) +
        Math.min(16, Math.max(0, (f.speed - 25) * 0.08)) +
        f.momentumLevel * 4.5 +
        (f.speedSurgeTimer > 0 ? 1.8 : 0);
      if (Math.abs(this.camera.fov - targetFov) > 0.15) {
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5 * dt));
        this.camera.updateProjectionMatrix();
      }

      _camLook.set(
        f.x + sinY * (14 + 14 * liftoffBlend),
        f.y + Math.sin(f.pitch) * (8 + 10 * liftoffBlend) + 1.2,
        f.z + cosY * (14 + 14 * liftoffBlend),
      );

      // Subtle rhythmic aerodynamic micro-shake when player earns a sustained high-momentum run
      if (f.momentumLevel > 0.25 && !f.underwater) {
        const mRatio = (f.momentumLevel - 0.25) / 0.75;
        const microAmp = 0.045 + mRatio * 0.115;
        _camLook.x += Math.sin(f.elapsed * 42) * microAmp;
        _camLook.y += Math.cos(f.elapsed * 37) * microAmp * 0.85;
      }

      if (this.cameraTrauma > 0.005) {
        const shake = this.cameraTrauma * this.cameraTrauma * 2.4;
        _camLook.x += (Math.random() - 0.5) * shake;
        _camLook.y += (Math.random() - 0.5) * shake;
        this.cameraTrauma = Math.max(0, this.cameraTrauma - 1.8 * dt);
      }
      this.camera.lookAt(_camLook);

      // Physical Impact, Water Fizzle-Out, or Rule 3 Permanent Terrain Crater
      if (stepRes.impacted) {
        this.impactAnimating = true;
        this.impactTimer = 0;
        this.fizzleSteamAccum = 0;

        const imp = f.lastImpactPos ?? { x: f.x, y: f.y, z: f.z };
        const isWater = f.impactKind === 'water';
        const heavy =
          f.impactKind === 'boss' ||
          f.impactKind === 'finish' ||
          f.impactKind === 'bullseye' ||
          f.impactKind === 'target';

        if (isWater) {
          // Landing in water FIZZLES OUT cleanly: keep missile visible sinking with steam & bubbles (NO explosion!)
          this.hitstopTimer = 0;
          this.cameraTrauma = 0.24;
          this.craftRig.thrusterFlame.visible = false;
          this.craftRig.thrusterLight.intensity = 0;
          this.craftRig.root.visible = true;
          this.vfx.triggerWaterFizzle(imp.x, imp.y, imp.z);
          soundEngine.playWaterFizzle();
        } else {
          this.hitstopTimer = 0.045;
          this.cameraTrauma = 1.0;

          // Hide directly hit radar station immediately so its dish & red sweep cone vanish on detonation!
          if (stepRes.radarHit) {
            const radarMesh = this.radarMeshes.get(stepRes.radarHit.id);
            if (radarMesh) radarMesh.visible = false;
          }

          // Rule 3: Permanently carve out a physical chunk & 3D blast crater on ground, ground-target, OR radar station impact!
          const hitLandTarget =
            (f.impactKind === 'target' || f.impactKind === 'bullseye') &&
            this.level.biome !== 'sky' &&
            ((stepRes.targetHit &&
              (stepRes.targetHit.kind === 'tank' || stepRes.targetHit.kind === 'bunker')) ||
              Boolean(stepRes.radarHit));
          if (f.impactKind === 'ground' || hitLandTarget) {
            this.deformTerrainCrater(
              imp.x,
              imp.z,
              hitLandTarget ? CRATER_RADIUS_METERS * 1.25 : CRATER_RADIUS_METERS,
              hitLandTarget ? CRATER_MAX_DEPTH_METERS * 1.2 : CRATER_MAX_DEPTH_METERS,
              true,
            );
          }

          // Rule 5: Update Multi-Chunk Boss destroyed mesh visually
          if (stepRes.bossHit && this.bossRig) {
            this.bossRig.setDestroyedCount(this.layout.boss.destroyedChunks);
          }

          this.craftRig.root.visible = false;
          this.vfx.triggerExplosion(imp.x, imp.y, imp.z, false, heavy);
          soundEngine.playExplosion(false, heavy);
        }
        this.emitHud();
      } else {
        this.hudAccum += dt;
        if (this.hudAccum >= 0.065) {
          this.hudAccum = 0;
          this.emitHud();
        }
      }
    } else if (
      this.launchState === 'IN_FLIGHT' &&
      this.impactAnimating &&
      this.flight
    ) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.impactTimer += dt;
        const imp = this.flight.lastImpactPos ?? {
          x: this.flight.x,
          y: this.flight.y,
          z: this.flight.z,
        };

        // Water fizzle-out beat: quenched missile slowly sinks with trailing bubbles & white steam!
        if (this.flight.impactKind === 'water' && this.craftRig) {
          this.craftRig.root.position.y -= 2.4 * dt;
          this.craftRig.root.position.z += this.flight.vz * 0.14 * dt;
          this.craftRig.root.rotation.x += 0.55 * dt;
          this.fizzleSteamAccum += dt;
          if (this.fizzleSteamAccum >= 0.08) {
            this.fizzleSteamAccum = 0;
            this.vfx.spawnPuff(
              this.craftRig.root.position.x + (Math.random() - 0.5) * 1.4,
              Math.max(0.15, this.craftRig.root.position.y + 0.6),
              this.craftRig.root.position.z + (Math.random() - 0.5) * 1.4,
              (Math.random() - 0.5) * 2.2,
              4.2 + Math.random() * 3.5,
              (Math.random() - 0.5) * 2.2,
              0.75,
              0.65,
              2.2,
              Math.random() < 0.5 ? 'contrail' : 'bubble',
            );
          }
        }

        if (this.cameraTrauma > 0.005) {
          const shake = this.cameraTrauma * this.cameraTrauma * 3.4;
          _camLook.set(
            imp.x + (Math.random() - 0.5) * shake,
            imp.y + 3 + (Math.random() - 0.5) * shake,
            imp.z,
          );
          this.cameraTrauma = Math.max(0, this.cameraTrauma - 1.25 * dt);
        } else {
          _camLook.set(imp.x, imp.y + 3, imp.z);
        }
        this.camera.lookAt(_camLook);

        if (this.impactTimer >= 1.0) {
          const f = this.flight;
          const boss = this.layout.boss;
          const prevDestroyed =
            this.save.bossChunksDestroyedByLevel[this.level.id] ?? 0;
          const levelCleared = Boolean(f.finished);
          const isFirstClear =
            levelCleared && !this.save.clearedLevels.includes(this.level.id);

          const summary: RunTelemetrySummary = {
            distanceMeters: Math.min(
              this.level.distanceMeters,
              Math.max(0, Math.round(f.z)),
            ),
            levelDistanceMeters: this.level.distanceMeters,
            peakSpeedKmh: Math.round(f.peakSpeed * 3.6),
            groundSkimSeconds: f.groundSkimSeconds,
            targetsDestroyed: f.targetsDestroyed,
            bullseyes: f.bullseyes,
            bossChunkDestroyed: f.bossChunkDestroyed,
            bossTotalChunks: boss.totalChunks,
            bossChunksDestroyedAfterRun: boss.destroyedChunks,
            bossFullyDemolishedThisRun:
              f.bossChunkDestroyed &&
              prevDestroyed < boss.totalChunks &&
              boss.destroyedChunks >= boss.totalChunks,
            levelCleared,
            isFirstClear,
            radarEvadedCount: f.radarEvadedCount,
            precisionBonusPct: f.precisionBonusPct,
            impactKind: f.impactKind ?? 'ground',
            destroyedTargetIds: f.destroyedTargetIdsThisRun,
            newCraters: this.cratersCreatedThisRun,
          };

          this.flight = null;
          this.impactAnimating = false;
          this.launchState = 'POST_RUN';
          this.callbacks.onStateChange(this.launchState, false);
          this.emitHud();
          this.callbacks.onRunComplete(summary);
        }
      }
    }

    if (!this.paused && this.hitstopTimer <= 0) {
      this.vfx.update(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    soundEngine.stopFlightLoop();
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.vfx.dispose();
    this.textures.dispose();
    this.renderer.dispose();
  }
}
