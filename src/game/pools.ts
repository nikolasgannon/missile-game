import * as THREE from 'three';

const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();
const _dummyEuler = new THREE.Euler();
const _dummyMat = new THREE.Matrix4();
const _dummyColor = new THREE.Color();

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  kind:
    | 'smoke'
    | 'fire'
    | 'bubble'
    | 'water'
    | 'flak'
    | 'contrail'
    | 'chemtrail'
    | 'gold'
    | 'spark'
    | 'dirt';
}

interface DebrisSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  age: number;
  life: number;
  scale: number;
}

interface ShockwaveSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  maxScale: number;
}

/**
 * Zero-allocation pre-allocated 3D VFX pool for smoke trails, wingtip contrails,
 * underwater bubbles, fiery explosions, shockwaves, flying 3D debris chunks, and splashes.
 */
export class ZeroAllocVfxPools {
  public readonly group = new THREE.Group();

  private readonly puffMax = 260;
  private readonly puffMesh: THREE.InstancedMesh;
  private readonly puffs: ParticleSlot[] = [];
  private puffCursor = 0;

  private readonly debrisMax = 72;
  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly debris: DebrisSlot[] = [];
  private debrisCursor = 0;

  private readonly shockwaves: ShockwaveSlot[] = [];
  private readonly flashLight: THREE.PointLight;
  private flashIntensity = 0;

  constructor() {
    // 1. Pooled InstancedMesh for smoke, fireballs, bubbles, water splashes, flak
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const puffMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, this.puffMax);
    this.puffMesh.frustumCulled = false;
    this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < this.puffMax; i++) {
      this.puffs.push({
        active: false,
        x: 0,
        y: -9999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        startScale: 1,
        endScale: 2,
        kind: 'smoke',
      });
      _dummyMat.makeScale(0, 0, 0);
      this.puffMesh.setMatrixAt(i, _dummyMat);
      this.puffMesh.setColorAt(i, _dummyColor.setHex(0xffffff));
    }
    this.puffMesh.instanceMatrix.needsUpdate = true;
    if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true;
    this.group.add(this.puffMesh);

    // 2. Pooled InstancedMesh for flying 3D debris chunks
    const debrisGeo = new THREE.DodecahedronGeometry(0.9, 0);
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.45,
    });
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, this.debrisMax);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < this.debrisMax; i++) {
      this.debris.push({
        active: false,
        x: 0,
        y: -9999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        age: 0,
        life: 1,
        scale: 1,
      });
      _dummyMat.makeScale(0, 0, 0);
      this.debrisMesh.setMatrixAt(i, _dummyMat);
      this.debrisMesh.setColorAt(i, _dummyColor.setHex(0x475569));
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.group.add(this.debrisMesh);

    // 3. Pooled Shockwave Rings
    const ringGeo = new THREE.TorusGeometry(1, 0.16, 10, 28);
    ringGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.shockwaves.push({
        active: false,
        mesh,
        mat,
        age: 0,
        life: 0.8,
        maxScale: 28,
      });
    }

    // 4. Pooled Explosion PointLight
    this.flashLight = new THREE.PointLight(0xff8c00, 0, 140, 1.5);
    this.group.add(this.flashLight);
  }

  public clear(): void {
    for (let i = 0; i < this.puffMax; i++) {
      this.puffs[i].active = false;
      _dummyMat.makeScale(0, 0, 0);
      this.puffMesh.setMatrixAt(i, _dummyMat);
    }
    this.puffMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.debrisMax; i++) {
      this.debris[i].active = false;
      _dummyMat.makeScale(0, 0, 0);
      this.debrisMesh.setMatrixAt(i, _dummyMat);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.shockwaves.length; i++) {
      this.shockwaves[i].active = false;
      this.shockwaves[i].mesh.visible = false;
    }
    this.flashIntensity = 0;
    this.flashLight.intensity = 0;
  }

  public spawnPuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    startScale: number,
    endScale: number,
    kind: ParticleSlot['kind'],
  ): void {
    const slot = this.puffs[this.puffCursor];
    this.puffCursor = (this.puffCursor + 1) % this.puffMax;

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.life = life;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.kind = kind;
  }

  public spawnDebris(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    colorHex: number,
  ): void {
    const idx = this.debrisCursor;
    const slot = this.debris[idx];
    this.debrisCursor = (this.debrisCursor + 1) % this.debrisMax;

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.rx = Math.random() * 6;
    slot.ry = Math.random() * 6;
    slot.rz = Math.random() * 6;
    slot.vrx = (Math.random() - 0.5) * 14;
    slot.vry = (Math.random() - 0.5) * 14;
    slot.age = 0;
    slot.life = 1.1 + Math.random() * 0.9;
    slot.scale = scale;

    this.debrisMesh.setColorAt(idx, _dummyColor.setHex(colorHex));
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  public spawnShockwave(
    x: number,
    y: number,
    z: number,
    maxScale: number,
    colorHex: number,
    life = 0.72,
  ): void {
    for (let i = 0; i < this.shockwaves.length; i++) {
      const s = this.shockwaves[i];
      if (!s.active) {
        s.active = true;
        s.age = 0;
        s.life = life;
        s.maxScale = maxScale;
        s.mat.color.setHex(colorHex);
        s.mat.opacity = 0.95;
        s.mesh.position.set(x, y + 0.8, z);
        s.mesh.scale.set(1, 1, 1);
        s.mesh.visible = true;
        return;
      }
    }
  }

  /**
   * Compact, snappy launch rail exhaust plume that never blinds the chase camera.
   */
  public triggerLaunchPlume(x: number, y: number, z: number, isWater = false): void {
    this.flashLight.position.set(x, y + 2, z);
    this.flashLight.color.setHex(isWater ? 0x93c5fd : 0xff9e00);
    this.flashIntensity = 18;
    this.spawnShockwave(x, y, z, 13, isWater ? 0xbae6fd : 0xffd166, 0.42);
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 9;
      this.spawnPuff(
        x + (Math.random() - 0.5) * 2,
        y + Math.random() * 1.5,
        z - 1.5,
        Math.cos(a) * spd,
        2 + Math.random() * 6,
        -6 - Math.random() * 10,
        0.42 + Math.random() * 0.25,
        0.75,
        2.4,
        isWater ? 'water' : i % 2 === 0 ? 'fire' : 'smoke',
      );
    }
  }

  /**
   * Guaranteed dramatic pooled 3D explosion on EVERY impact (ground, water, target, bunker, sky fortress, flak).
   */
  public triggerExplosion(
    x: number,
    y: number,
    z: number,
    isWater = false,
    heavy = false,
  ): void {
    const mult = heavy ? 1.55 : 1.0;

    // Bright flash light
    this.flashLight.position.set(x, y + 6, z);
    this.flashLight.color.setHex(isWater ? 0x93c5fd : 0xff7b00);
    this.flashIntensity = heavy ? 42 : 28;

    // Expanding shockwave rings
    this.spawnShockwave(
      x,
      y,
      z,
      (isWater ? 34 : 38) * mult,
      isWater ? 0xe0f2fe : 0xffb703,
      0.75,
    );
    if (heavy) {
      this.spawnShockwave(x, y + 2, z, 56, 0xff4500, 0.95);
    }

    // Core fiery fireball + billowing smoke OR towering water plume
    const coreCount = heavy ? 26 : 18;
    for (let i = 0; i < coreCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (8 + Math.random() * 24) * mult;
      const up = (isWater ? 18 : 10) + Math.random() * 28 * mult;
      this.spawnPuff(
        x + (Math.random() - 0.5) * 4,
        y + Math.random() * 3,
        z + (Math.random() - 0.5) * 4,
        Math.cos(a) * spd,
        up,
        Math.sin(a) * spd,
        (0.55 + Math.random() * 0.65) * (heavy ? 1.25 : 1),
        (2.4 + Math.random() * 2.2) * mult,
        (7.5 + Math.random() * 5.5) * mult,
        isWater ? 'water' : i % 3 === 0 ? 'smoke' : 'fire',
      );
    }

    // Flying 3D spinning debris chunks
    const debrisCount = heavy ? 28 : 18;
    const palette = isWater
      ? [0xe0f2fe, 0x38bdf8, 0x0ea5e9]
      : [0x1f2937, 0xd97706, 0xef4444, 0x64748b];
    for (let i = 0; i < debrisCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (18 + Math.random() * 38) * mult;
      const vy = (16 + Math.random() * 36) * mult;
      const col = palette[i % palette.length];
      this.spawnDebris(
        x,
        y + 1.5,
        z,
        Math.cos(a) * spd,
        vy,
        Math.sin(a) * spd,
        (0.75 + Math.random() * 1.15) * (heavy ? 1.25 : 1),
        col,
      );
    }
  }

  /**
   * Ejects chunky 3D biome-tinted earth, sandstone, or rock clods upward on ground crater excavation.
   */
  public spawnGroundChunks(
    x: number,
    y: number,
    z: number,
    soilHex: number,
    rockHex: number,
    count = 16,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = 9 + Math.random() * 22;
      const vy = 15 + Math.random() * 26;
      const col = i % 3 === 0 ? 0x1c140e : i % 2 === 0 ? soilHex : rockHex;
      this.spawnDebris(
        x + Math.cos(a) * (1.2 + Math.random() * 2.4),
        y + 0.6,
        z + Math.sin(a) * (1.2 + Math.random() * 2.4),
        Math.cos(a) * spd,
        vy,
        Math.sin(a) * spd,
        0.95 + Math.random() * 1.35,
        col,
      );
    }
  }

  public spawnFlakBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < 6; i++) {
      this.spawnPuff(
        x + (Math.random() - 0.5) * 9,
        y + (Math.random() - 0.5) * 6,
        z + (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 8,
        0.55,
        2.2,
        6.5,
        'flak',
      );
    }
  }

  /**
   * Rule 3: Emit exactly 6 pooled gray smoke puffs on fuel cutoff (no explosion).
   */
  public spawnCutoffSmoke(x: number, y: number, z: number): void {
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      this.spawnPuff(
        x + Math.cos(angle) * 0.7,
        y + (Math.random() - 0.5) * 0.6,
        z - 1.2 + Math.sin(angle) * 0.7,
        Math.cos(angle) * 3.8,
        2.0 + Math.random() * 2.5,
        -4.5 + Math.sin(angle) * 2.5,
        0.95 + Math.random() * 0.35,
        0.7,
        2.3,
        'smoke',
      );
    }
  }

  /**
   * Wispy chemtrail / cloud-out plume emitted when the player releases throttle to save fuel,
   * transitioning the fading thruster flame into expanding translucent vapor clouds.
   */
  public spawnFlameCloudOut(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
  ): void {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const spread = 1.6 + Math.random() * 2.8;
      this.spawnPuff(
        x + Math.cos(a) * 0.45,
        y + Math.sin(a) * 0.45,
        z - i * 0.35,
        vx * 0.12 + Math.cos(a) * spread,
        vy * 0.12 + 0.8 + Math.random() * 1.8,
        vz * 0.12 - 3.2 - Math.random() * 3.5,
        0.95 + Math.random() * 0.45,
        0.52 + Math.random() * 0.25,
        2.6 + Math.random() * 0.9,
        'chemtrail',
      );
    }
  }

  /**
   * Dramatic water plunge / breach spray & frothy ripple ring when skimming in and out of the ocean.
   */
  public triggerWaterEntrySplash(
    x: number,
    y: number,
    z: number,
    isBreach = false,
  ): void {
    this.spawnShockwave(x, y, z, isBreach ? 22 : 18, 0xe0f2fe, 0.58);
    const count = isBreach ? 16 : 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 5 + Math.random() * (isBreach ? 14 : 11);
      const up = (isBreach ? 15 : 11) + Math.random() * 14;
      this.spawnPuff(
        x + Math.cos(a) * 1.4,
        y + 0.4,
        z + Math.sin(a) * 1.4,
        Math.cos(a) * spd,
        up,
        Math.sin(a) * spd,
        0.48 + Math.random() * 0.32,
        1.1,
        3.2,
        i % 3 === 0 ? 'bubble' : 'water',
      );
    }
  }

  /**
   * Steam cloud + rising bubbles + soft foam ripple when a fuel-spent missile fizzles out in water (NO fireball!).
   */
  public triggerWaterFizzle(x: number, y: number, z: number): void {
    const surfaceY = Math.max(0, y);
    this.spawnShockwave(x, surfaceY, z, 15, 0xbae6fd, 0.85);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 4.2;
      this.spawnPuff(
        x + (Math.random() - 0.5) * 2.4,
        y + (Math.random() - 0.3) * 1.2,
        z + (Math.random() - 0.5) * 2.4,
        Math.cos(a) * spd,
        3.5 + Math.random() * 6.5,
        Math.sin(a) * spd,
        0.85 + Math.random() * 0.55,
        0.9,
        3.1,
        i % 2 === 0 ? 'contrail' : 'bubble',
      );
    }
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawnPuff(
        x + Math.cos(a) * 1.2,
        surfaceY + 0.3,
        z + Math.sin(a) * 1.2,
        Math.cos(a) * (4 + Math.random() * 6),
        6 + Math.random() * 8,
        Math.sin(a) * (4 + Math.random() * 6),
        0.45 + Math.random() * 0.25,
        0.7,
        1.9,
        'water',
      );
    }
  }

  /**
   * Rule 4: Gold sparkle burst around missile during 10-tier showcase spin.
   */
  public spawnGoldSparkles(x: number, y: number, z: number): void {
    this.flashLight.position.set(x, y + 2, z);
    this.flashLight.color.setHex(0xfde047);
    this.flashIntensity = 16;
    this.spawnShockwave(x, y, z, 9.5, 0xfde047, 0.65);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 3.5 + Math.random() * 7.5;
      this.spawnPuff(
        x + (Math.random() - 0.5) * 2.2,
        y + (Math.random() - 0.5) * 2.0,
        z + (Math.random() - 0.5) * 3.0,
        Math.cos(a) * spd,
        2.5 + Math.random() * 6.5,
        Math.sin(a) * spd,
        0.62 + Math.random() * 0.35,
        0.28,
        0.72,
        'gold',
      );
    }
  }

  /**
   * Rule 3: Dirt clods & bright sparks sprayed during shallow-angle 0.35s ground skid.
   */
  public spawnSkidSparks(
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
  ): void {
    for (let i = 0; i < 3; i++) {
      const side = (Math.random() - 0.5) * 9;
      this.spawnPuff(
        x + (Math.random() - 0.5) * 1.4,
        y + 0.3,
        z + (Math.random() - 0.5) * 1.4,
        -vx * 0.18 + side,
        5 + Math.random() * 8,
        -vz * 0.18 + (Math.random() - 0.5) * 4,
        0.35 + Math.random() * 0.22,
        0.32,
        0.95,
        i === 0 ? 'spark' : 'dirt',
      );
    }
  }

  /**
   * Rule 2: Nozzle sparks emitted while spooling ignition ring over 1.2s.
   */
  public spawnNozzleSparks(
    x: number,
    y: number,
    z: number,
    intensity: number,
  ): void {
    const count = intensity > 0.65 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      this.spawnPuff(
        x + (Math.random() - 0.5) * 0.6,
        y + (Math.random() - 0.5) * 0.6,
        z + (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 5.5,
        -1.5 + Math.random() * 3.5,
        -5.5 - Math.random() * 7.5 * (0.5 + intensity),
        0.26 + Math.random() * 0.18,
        0.22,
        0.58,
        i === 0 ? 'spark' : 'fire',
      );
    }
  }

  public update(dt: number): void {
    // 1. Update puffs
    let puffDirty = false;
    for (let i = 0; i < this.puffMax; i++) {
      const p = this.puffs[i];
      if (!p.active) continue;
      puffDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _dummyMat.makeScale(0, 0, 0);
        this.puffMesh.setMatrixAt(i, _dummyMat);
        continue;
      }

      const t = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.kind === 'water' || p.kind === 'dirt') {
        p.vy -= 30 * dt;
      } else if (p.kind === 'spark') {
        p.vy -= 14 * dt;
      } else if (p.kind === 'gold') {
        p.vx *= 1 - 1.2 * dt;
        p.vz *= 1 - 1.2 * dt;
        p.vy += 1.5 * dt;
      } else if (p.kind === 'fire' || p.kind === 'smoke') {
        p.vx *= 1 - 1.6 * dt;
        p.vz *= 1 - 1.6 * dt;
        p.vy += 4.5 * dt;
      } else if (p.kind === 'chemtrail') {
        p.vx *= 1 - 2.2 * dt;
        p.vz *= 1 - 2.2 * dt;
        p.vy += 1.4 * dt;
      } else if (p.kind === 'bubble') {
        p.vy += 8 * dt;
      }

      const sc =
        p.kind === 'chemtrail'
          ? (p.startScale + (p.endScale - p.startScale) * Math.pow(t, 0.72)) *
            (1 - t * 0.68)
          : (p.startScale + (p.endScale - p.startScale) * t) * (1 - t * 0.45);
      _dummyPos.set(p.x, p.y, p.z);
      _dummyQuat.identity();
      _dummyScale.set(sc, sc, sc);
      _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
      this.puffMesh.setMatrixAt(i, _dummyMat);

      if (p.kind === 'fire') {
        if (t < 0.28) _dummyColor.setHex(0xfff3b0);
        else if (t < 0.62) _dummyColor.setHex(0xff6b00);
        else _dummyColor.setHex(0x2d2a2e);
      } else if (p.kind === 'water') {
        _dummyColor.setHex(t < 0.4 ? 0xf0f9ff : 0x7dd3fc);
      } else if (p.kind === 'bubble') {
        _dummyColor.setHex(0xbae6fd);
      } else if (p.kind === 'contrail') {
        _dummyColor.setHex(0xf8fafc);
      } else if (p.kind === 'chemtrail') {
        if (t < 0.16) _dummyColor.setHex(0xfef3c7);
        else if (t < 0.42) _dummyColor.setHex(0xf8fafc);
        else _dummyColor.setHex(0xe2e8f0);
      } else if (p.kind === 'flak') {
        _dummyColor.setHex(t < 0.3 ? 0xff4500 : 0x1e293b);
      } else if (p.kind === 'gold') {
        _dummyColor.setHex(t < 0.5 ? 0xfef08a : 0xf59e0b);
      } else if (p.kind === 'spark') {
        _dummyColor.setHex(t < 0.4 ? 0xfffbeb : 0xf97316);
      } else if (p.kind === 'dirt') {
        _dummyColor.setHex(t < 0.4 ? 0x785233 : 0x453020);
      } else {
        _dummyColor.setHex(t < 0.35 ? 0xcbd5e1 : 0x64748b);
      }
      this.puffMesh.setColorAt(i, _dummyColor);
    }
    if (puffDirty) {
      this.puffMesh.instanceMatrix.needsUpdate = true;
      if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true;
    }

    // 2. Update flying debris chunks
    let debrisDirty = false;
    for (let i = 0; i < this.debrisMax; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      debrisDirty = true;
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        _dummyMat.makeScale(0, 0, 0);
        this.debrisMesh.setMatrixAt(i, _dummyMat);
        continue;
      }

      d.vy -= 42 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;

      const fade = 1 - d.age / d.life;
      const sc = d.scale * Math.min(1, fade * 1.4);
      _dummyPos.set(d.x, d.y, d.z);
      _dummyEuler.set(d.rx, d.ry, d.rz);
      _dummyQuat.setFromEuler(_dummyEuler);
      _dummyScale.set(sc, sc * 0.65, sc * 1.25);
      _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
      this.debrisMesh.setMatrixAt(i, _dummyMat);
    }
    if (debrisDirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Update expanding shockwaves
    for (let i = 0; i < this.shockwaves.length; i++) {
      const s = this.shockwaves[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const t = s.age / s.life;
      const sc = 1 + (s.maxScale - 1) * (1 - Math.pow(1 - t, 3));
      s.mesh.scale.set(sc, sc, sc);
      s.mat.opacity = (1 - t) * 0.9;
    }

    // 4. Decay explosion flash light
    if (this.flashIntensity > 0.05) {
      this.flashIntensity *= Math.exp(-7 * dt);
      this.flashLight.intensity = this.flashIntensity;
    } else if (this.flashLight.intensity !== 0) {
      this.flashLight.intensity = 0;
    }
  }

  public dispose(): void {
    this.puffMesh.geometry.dispose();
    (this.puffMesh.material as THREE.Material).dispose();
    this.debrisMesh.geometry.dispose();
    (this.debrisMesh.material as THREE.Material).dispose();
    if (this.shockwaves[0]) {
      this.shockwaves[0].mesh.geometry.dispose();
    }
    this.shockwaves.forEach((s) => s.mat.dispose());
  }
}
