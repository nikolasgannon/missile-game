import * as THREE from 'three';
import { BiomePalette, CraftSpec, LIVERY_TIERS, LauncherType } from './config';
import { ProceduralTextureSet } from './textures';
import { BossStructureState, WorldTarget } from './physics';

export interface CraftRig {
  root: THREE.Group;
  leftAileron: THREE.Object3D;
  rightAileron: THREE.Object3D;
  rudder: THREE.Object3D;
  boosterGroup: THREE.Group;
  thrusterFlame: THREE.Mesh;
  thrusterFlameMat: THREE.MeshBasicMaterial;
  thrusterLight: THREE.PointLight;
  leftWingTip: THREE.Object3D;
  rightWingTip: THREE.Object3D;
  length: number;
  radius: number;
  baseFlameHex: number;
}

/**
 * Builds a rich multi-part evolving 3D missile / aero plane aligned with +Z forward.
 * Authentic 10-Tab Small Part Upgrade & 30-Upgrade New Missile Evolution within the SAME level:
 *   - Chassis 0 (Mk-I Starter Rocket, L1-L29):
 *       Starts genuinely small & dainty at L1 and grows incrementally with every single upgrade!
 *       L1-L9:  Tiny slender starter rocket tube with blunt cap & mini stub fins
 *       L10:    Small Part #1 -> Pointed Aerodynamic Nose Cone + Strakes
 *       L20:    Small Part #2 -> Tail Stabilizer Fin + Compact Mid-Body Fins
 *   - Chassis 1 (NEW MISSILE EVOLVED at L30, L30-L59):
 *       L30:    New Mk-II Winged Cruise Chassis (sleeker longer fuselage, swept delta wings,
 *               wingtip pods, twin rear nozzles, dorsal keel, new livery!)
 *       L40:    Mk-II Small Part #1 -> Forward Vectoring Canards + Guidance Spine
 *       L50:    Mk-II Small Part #2 -> Side Ramjet Intakes + Seeker Collar
 *   - Chassis 2 (NEW MISSILE EVOLVED at L60):
 *       L60:    New Mk-III Hypersonic Apex Chassis (glazed canopy, wide delta wings, plasma livery!)
 *   - Fuel 10-Tab Parts (L10, L20, L30+):
 *       L10+:   Pressurized external side fuel pods (grow & twin-stack at L20 / L30)
 *   - Auxiliary Gem Booster (boosterLevel >= 1):
 *       Twin cyan-violet solid booster pods mounted along the lower flanks.
 */
export function buildCraftModel(
  craft: CraftSpec,
  shapeTier: number,
  fuelTier: number,
  evolutionStage: number,
  textures: ProceduralTextureSet,
  boosterLevel = 0,
): CraftRig {
  const root = new THREE.Group();

  const chassisTier = Math.floor(shapeTier / 30); // 0 = Mk-I, 1 = New Mk-II at L30, 2 = Mk-III at L60
  const partStage = Math.floor((shapeTier % 30) / 10); // 0, 1 (10 tabs), 2 (20 tabs)
  const fuelStage = Math.floor(fuelTier / 10);
  const effectiveEvo = Math.max(
    chassisTier * 3 + partStage,
    Math.min(2, evolutionStage),
  );
  const liveryIdx =
    chassisTier > 0
      ? Math.min(LIVERY_TIERS.length - 1, chassisTier + (partStage > 0 ? 1 : 0))
      : partStage >= 2
        ? 1
        : 0;
  const livery = LIVERY_TIERS[liveryIdx];

  const isStarterMk1 = craft.id === 'mk1-rocket' && chassisTier === 0;
  // Incremental L1 -> L29 progression (0.0 at L1 -> 1.0 at L29) so starter rocket starts real small & dainty!
  const starterProgress = Math.min(1, Math.max(0, (shapeTier - 1) / 28));
  const fuelLenBonus = Math.min(fuelStage, 4) * (isStarterMk1 ? 0.18 : 0.3);

  const bodyLen = isStarterMk1
    ? 1.85 + starterProgress * 2.25 + fuelLenBonus
    : 4.55 +
      chassisTier * 1.15 +
      partStage * 0.24 +
      fuelLenBonus;

  const radius = isStarterMk1
    ? 0.165 + starterProgress * 0.215
    : craft.archetype === 'fighter' || craft.archetype === 'scramjet'
      ? 0.56
      : chassisTier >= 1
        ? 0.52
        : 0.46;

  // Apply livery shift once evolved into a new missile chassis (L30+) or upgraded part tier
  const bodyColorHex =
    (chassisTier > 0 || partStage >= 2) && craft.id === 'mk1-rocket'
      ? livery.body
      : craft.bodyColor;
  const accentColorHex =
    chassisTier > 0 || partStage >= 1 ? livery.accent : craft.accentColor;
  const noseColorHex =
    chassisTier > 0 || partStage >= 1 ? livery.stripe : craft.noseColor;

  const hullMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bodyColorHex),
    map: textures.brushedSteel,
    roughness: 0.34,
    metalness: 0.62,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentColorHex),
    roughness: 0.28,
    metalness: 0.42,
  });

  const noseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(noseColorHex),
    roughness: 0.22,
    metalness: 0.52,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262e38,
    roughness: 0.42,
    metalness: 0.8,
  });

  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.hazardStripe,
    roughness: 0.5,
    metalness: 0.15,
  });

  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x075985,
    emissiveIntensity: 0.35,
    roughness: 0.12,
    metalness: 0.88,
  });

  // 1. Primary fuselage cylinder (aligned along Z axis, rotated from Y)
  const fuselageGeo = new THREE.CylinderGeometry(
    radius * (chassisTier >= 1 ? 0.86 : 0.92),
    radius,
    bodyLen,
    16,
  );
  fuselageGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
  root.add(fuselage);

  // Livery / hazard collar band (proportionally sized for dainty starter rocket!)
  const bandHeight = Math.max(0.24, Math.min(0.58, bodyLen * 0.14));
  const bandGeo = new THREE.CylinderGeometry(
    radius * 1.02,
    radius * 1.02,
    bandHeight,
    16,
  );
  bandGeo.rotateX(Math.PI / 2);
  const band = new THREE.Mesh(bandGeo, chassisTier > 0 ? accentMat : hazardMat);
  band.position.z = bodyLen * 0.18;
  root.add(band);

  if (chassisTier >= 1) {
    const rearBand = new THREE.Mesh(bandGeo, noseMat);
    rearBand.scale.set(1, 1, 0.55);
    rearBand.position.z = -bodyLen * 0.22;
    root.add(rearBand);
  }

  // 2. Small Part #1 (L10+) or New Chassis: Aerodynamic Nose Cap + Nose Strakes
  const hasAeroNose =
    shapeTier >= 10 || chassisTier >= 1 || craft.archetype !== 'rocket';
  const noseLen = hasAeroNose
    ? isStarterMk1
      ? Math.max(0.75, radius * 4.4)
      : 2.15 + chassisTier * 0.45
    : Math.max(0.32, radius * 2.1);
  const noseGeo = hasAeroNose
    ? new THREE.ConeGeometry(radius * (chassisTier >= 1 ? 0.86 : 0.92), noseLen, 16)
    : new THREE.SphereGeometry(radius * 0.92, 14, 10);
  if (hasAeroNose) {
    noseGeo.rotateX(Math.PI / 2);
  } else {
    noseGeo.scale(1, 1, 1.35);
  }
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.z = bodyLen * 0.5 + (hasAeroNose ? noseLen * 0.5 : radius * 0.35);
  root.add(nose);

  // Small Part #1 detail: Collar Strakes (L10+)
  if (hasAeroNose) {
    const strakeGeo = new THREE.BoxGeometry(
      radius * 2.35,
      Math.max(0.05, radius * 0.18),
      Math.max(0.32, radius * 1.35),
    );
    const strake = new THREE.Mesh(strakeGeo, darkMetalMat);
    strake.position.set(0, 0, bodyLen * 0.42);
    root.add(strake);
  }

  // 3. Mk-II Small Part #1 (L40+): Dorsal Guidance Spine
  if (shapeTier >= 40 || chassisTier >= 2) {
    const spineGeo = new THREE.BoxGeometry(0.22, 0.24, bodyLen * 0.62);
    const spine = new THREE.Mesh(spineGeo, accentMat);
    spine.position.set(0, radius * 0.92, 0.05);
    root.add(spine);
  }

  // 4. Mk-II Small Part #2 (L50+) & Mk-III Apex (L60) or Jet Archetype: Side Ramjet Intakes & Canopy
  const hasSideIntakes =
    shapeTier >= 50 ||
    craft.archetype === 'fighter' ||
    craft.archetype === 'delta' ||
    craft.archetype === 'scramjet';
  if (hasSideIntakes) {
    const intakeGeo = new THREE.BoxGeometry(0.42, 0.44, bodyLen * 0.46);
    const leftIn = new THREE.Mesh(intakeGeo, darkMetalMat);
    leftIn.position.set(-radius * 1.05, -0.06, -0.1);
    const rightIn = new THREE.Mesh(intakeGeo, darkMetalMat);
    rightIn.position.set(radius * 1.05, -0.06, -0.1);
    root.add(leftIn, rightIn);
  }

  if (
    craft.archetype === 'fighter' ||
    craft.archetype === 'delta' ||
    craft.archetype === 'scramjet' ||
    chassisTier >= 2
  ) {
    const canopyGeo = new THREE.CapsuleGeometry(radius * 0.55, 1.35, 8, 12);
    canopyGeo.rotateX(Math.PI / 2);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0, radius * 0.65, bodyLen * 0.22);
    canopy.scale.set(0.85, 0.72, 1.0);
    root.add(canopy);
  }

  // 5. Exhaust nozzle bell(s) (proportional to dainty L1 radius; twin thruster cluster on Mk-II/III!) + flame cone
  const nozzleLen = Math.max(0.28, Math.min(0.85, radius * 1.75));
  const nozzleGeo = new THREE.CylinderGeometry(
    radius * 0.76,
    radius * 0.96,
    nozzleLen,
    14,
  );
  nozzleGeo.rotateX(Math.PI / 2);
  if (chassisTier >= 1) {
    [-0.3, 0.3].forEach((offsetX) => {
      const twinNoz = new THREE.Mesh(nozzleGeo, darkMetalMat);
      twinNoz.scale.set(0.62, 0.62, 1.08);
      twinNoz.position.set(offsetX, 0, -bodyLen * 0.5 - nozzleLen * 0.45);
      root.add(twinNoz);
    });
  } else {
    const nozzle = new THREE.Mesh(nozzleGeo, darkMetalMat);
    nozzle.position.z = -bodyLen * 0.5 - nozzleLen * 0.45;
    root.add(nozzle);
  }

  const flameLen = Math.max(1.15, Math.min(3.3, radius * 6.4));
  const baseFlameHex = chassisTier >= 2 ? 0x38bdf8 : 0xffb703;
  const flameGeo = new THREE.ConeGeometry(radius * 0.74, flameLen, 12);
  flameGeo.rotateX(-Math.PI / 2);
  const thrusterFlameMat = new THREE.MeshBasicMaterial({
    color: baseFlameHex,
    transparent: true,
    opacity: 0.92,
  });
  const thrusterFlame = new THREE.Mesh(flameGeo, thrusterFlameMat);
  thrusterFlame.position.z = -bodyLen * 0.5 - nozzleLen * 0.85 - flameLen * 0.46;
  root.add(thrusterFlame);

  const thrusterLight = new THREE.PointLight(
    chassisTier >= 2 ? 0x38bdf8 : 0xff8c1a,
    5,
    36,
    1.6,
  );
  thrusterLight.position.set(0, 0, -bodyLen * 0.5 - nozzleLen - 0.9);
  root.add(thrusterLight);

  // 6. Small Part #2 (L20+): Tail Stabilizer Fin & Articulated Rudder
  const rudder = new THREE.Group();
  rudder.position.set(0, radius * 0.85, -bodyLen * 0.36);
  const hasTailFins =
    shapeTier >= 20 || chassisTier >= 1 || craft.archetype !== 'rocket';
  if (hasTailFins) {
    const finScale = isStarterMk1 ? Math.max(0.42, radius / 0.48) : 1.0;
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo((1.35 + chassisTier * 0.2) * finScale, 0);
    finShape.lineTo(0.25 * finScale, (1.15 + chassisTier * 0.28) * finScale);
    finShape.lineTo(-0.25 * finScale, (1.15 + chassisTier * 0.28) * finScale);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: Math.max(0.05, 0.1 * finScale),
      bevelEnabled: true,
      bevelSize: 0.015,
      bevelThickness: 0.015,
    });
    finGeo.rotateY(-Math.PI / 2);
    finGeo.translate(0.04 * finScale, 0, 0.36 * finScale);
    const vFin = new THREE.Mesh(finGeo, accentMat);
    rudder.add(vFin);
  }
  root.add(rudder);

  // Small Part #2 (L20+) & Mk-II Vector Canards (L40+)
  if (
    shapeTier >= 20 ||
    craft.archetype === 'ballistic' ||
    craft.archetype === 'scramjet'
  ) {
    const canardSpan = isStarterMk1
      ? radius * 4.4
      : shapeTier >= 40
        ? 3.1
        : 2.15;
    const canardGeo = new THREE.BoxGeometry(
      canardSpan,
      Math.max(0.05, radius * 0.19),
      Math.max(0.28, radius * 1.25),
    );
    const canards = new THREE.Mesh(canardGeo, noseMat);
    canards.position.set(0, radius * 0.08, bodyLen * 0.26);
    root.add(canards);
  }

  // 7. NEW MISSILE CHASSIS (L30+) or Aero Archetype: Swept Delta Main Wings & Wingtip Pods
  const leftAileron = new THREE.Group();
  const rightAileron = new THREE.Group();
  const leftWingTip = new THREE.Object3D();
  const rightWingTip = new THREE.Object3D();

  const hasMainWings = chassisTier >= 1 || craft.archetype !== 'rocket';
  const wingSpan =
    craft.archetype === 'delta'
      ? 4.4 + Math.min(effectiveEvo, 5) * 0.22
      : craft.archetype === 'fighter'
        ? 4.0 + Math.min(effectiveEvo, 5) * 0.2
        : craft.archetype === 'scramjet'
          ? 3.7 + Math.min(effectiveEvo, 5) * 0.2
          : hasMainWings
            ? 2.8 + chassisTier * 0.65 + partStage * 0.18
            : Math.max(0.28, radius * 1.85 + starterProgress * 0.28);

  const wingChord =
    craft.archetype === 'delta' || chassisTier >= 2 ? 2.8 : 1.95;
  const wingZ = -bodyLen * 0.06;

  if (hasMainWings) {
    const wShape = new THREE.Shape();
    wShape.moveTo(0, wingChord * 0.55);
    wShape.lineTo(wingSpan, -wingChord * 0.35);
    wShape.lineTo(wingSpan, -wingChord * 0.65);
    wShape.lineTo(0, -wingChord * 0.55);
    wShape.closePath();

    const wGeo = new THREE.ExtrudeGeometry(wShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelSize: 0.02,
      bevelThickness: 0.02,
    });
    wGeo.rotateX(Math.PI / 2);

    const rightWing = new THREE.Mesh(wGeo, hullMat);
    rightWing.position.set(radius * 0.6, 0.05, wingZ);
    root.add(rightWing);

    const leftWing = rightWing.clone();
    leftWing.scale.x = -1;
    leftWing.position.x = -radius * 0.6;
    root.add(leftWing);

    const tipGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.45, 8);
    tipGeo.rotateX(Math.PI / 2);
    const lTip = new THREE.Mesh(tipGeo, accentMat);
    lTip.position.set(-radius * 0.6 - wingSpan, 0, wingZ - wingChord * 0.45);
    const rTip = new THREE.Mesh(tipGeo, accentMat);
    rTip.position.set(radius * 0.6 + wingSpan, 0, wingZ - wingChord * 0.45);
    root.add(lTip, rTip);
  }

  // Articulated Ailerons / Control Fins (dainty tiny stub fins on L1, scaling up incrementally!)
  const ailWidth = hasMainWings
    ? Math.max(0.85, wingSpan * 0.52)
    : Math.max(0.24, radius * 1.55 + starterProgress * 0.28);
  const ailThick = Math.max(0.04, Math.min(0.1, radius * 0.22));
  const ailChord = Math.max(0.22, Math.min(0.54, bodyLen * 0.14));
  const ailGeo = new THREE.BoxGeometry(ailWidth, ailThick, ailChord);

  const lAilMesh = new THREE.Mesh(ailGeo, accentMat);
  lAilMesh.position.x = -ailWidth * 0.5;
  leftAileron.add(lAilMesh);
  leftAileron.position.set(-radius * 0.85, 0, -bodyLen * 0.34);

  const rAilMesh = new THREE.Mesh(ailGeo, accentMat);
  rAilMesh.position.x = ailWidth * 0.5;
  rightAileron.add(rAilMesh);
  rightAileron.position.set(radius * 0.85, 0, -bodyLen * 0.34);

  root.add(leftAileron, rightAileron);

  leftWingTip.position.set(-radius * 0.6 - wingSpan, 0, wingZ - 0.5);
  rightWingTip.position.set(radius * 0.6 + wingSpan, 0, wingZ - 0.5);
  root.add(leftWingTip, rightWingTip);

  // 8. Visible External Fuel / Drop-Boosters (attach at Fuel 10-Tab Milestones: L10, L20, L30+)
  const boosterGroup = new THREE.Group();
  if (fuelTier >= 10 || chassisTier >= 1) {
    const podRadius = Math.max(0.095, Math.min(0.25, radius * 0.5));
    const bLen = Math.min(bodyLen * 0.72, 1.45 + Math.min(fuelStage, 5) * 0.34);
    const bGeo = new THREE.CylinderGeometry(podRadius * 0.9, podRadius, bLen, 10);
    bGeo.rotateX(Math.PI / 2);
    const bConeGeo = new THREE.ConeGeometry(podRadius * 0.9, podRadius * 2.4, 10);
    bConeGeo.rotateX(Math.PI / 2);

    [-1, 1].forEach((side) => {
      const pod = new THREE.Group();
      const cyl = new THREE.Mesh(bGeo, accentMat);
      const cap = new THREE.Mesh(bConeGeo, darkMetalMat);
      cap.position.z = bLen * 0.5 + podRadius * 1.2;
      pod.add(cyl, cap);
      pod.position.set(side * (radius + podRadius * 1.05), -radius * 0.32, -bodyLen * 0.16);
      boosterGroup.add(pod);
    });
  }
  root.add(boosterGroup);

  // 9. Gem-Unlocked Auxiliary Solid Booster Pods (cyan-violet reactors mounted underneath!)
  if (boosterLevel >= 1) {
    const auxScale = 0.85 + Math.min(4, boosterLevel - 1) * 0.1;
    const auxRad = Math.max(0.08, Math.min(0.2, radius * 0.44)) * auxScale;
    const auxLen = Math.max(0.75, Math.min(2.1, bodyLen * 0.42)) * auxScale;
    const auxHullMat = new THREE.MeshStandardMaterial({
      color: 0x3b0764,
      roughness: 0.25,
      metalness: 0.75,
    });
    const auxGlowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const auxGeo = new THREE.CylinderGeometry(auxRad * 0.85, auxRad, auxLen, 10);
    auxGeo.rotateX(Math.PI / 2);
    const ringGeo = new THREE.CylinderGeometry(auxRad * 1.08, auxRad * 1.08, auxLen * 0.22, 10);
    ringGeo.rotateX(Math.PI / 2);

    [-1, 1].forEach((side) => {
      const pod = new THREE.Group();
      const cyl = new THREE.Mesh(auxGeo, auxHullMat);
      const ring = new THREE.Mesh(ringGeo, auxGlowMat);
      ring.position.z = auxLen * 0.18;
      pod.add(cyl, ring);
      pod.position.set(
        side * (radius * 0.72 + auxRad * 0.8),
        -radius * 0.75,
        -bodyLen * 0.24,
      );
      root.add(pod);
    });
  }

  return {
    root,
    leftAileron,
    rightAileron,
    rudder,
    boosterGroup,
    thrusterFlame,
    thrusterFlameMat,
    thrusterLight,
    leftWingTip,
    rightWingTip,
    length: bodyLen + noseLen,
    radius,
    baseFlameHex,
  };
}

export interface LauncherRig {
  root: THREE.Group;
  railPivot: THREE.Group;
  doorLeft?: THREE.Mesh;
  doorRight?: THREE.Mesh;
  recoilGroup: THREE.Group;
  radarDish?: THREE.Object3D;
}

/**
 * Builds detailed multi-part launchers for all 6 biomes.
 */
export function buildLauncherModel(
  type: LauncherType,
  launchPitchDeg: number,
  textures: ProceduralTextureSet,
): LauncherRig {
  const root = new THREE.Group();
  const recoilGroup = new THREE.Group();
  root.add(recoilGroup);
  const railPivot = new THREE.Group();

  const camoMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.militaryCamo,
    roughness: 0.72,
    metalness: 0.18,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xbac4cf,
    map: textures.brushedSteel,
    roughness: 0.38,
    metalness: 0.74,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x1d2126,
    roughness: 0.9,
    metalness: 0.05,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    roughness: 0.12,
    metalness: 0.85,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.hazardStripe,
    roughness: 0.5,
    metalness: 0.15,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteBunker,
    roughness: 0.88,
    metalness: 0.06,
  });

  // Ground contact shadow blob
  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(10, 24),
    new THREE.MeshBasicMaterial({
      map: textures.blobShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.7,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.08;
  if (type !== 'skycarrier' && type !== 'submarine') {
    root.add(shadowPlane);
  }

  let doorLeft: THREE.Mesh | undefined;
  let doorRight: THREE.Mesh | undefined;
  let radarDish: THREE.Object3D | undefined;

  if (type === 'humvee' || type === 'tel') {
    const isTel = type === 'tel';
    const len = isTel ? 15.5 : 9.4;
    const width = isTel ? 4.4 : 3.8;

    // Armored chassis body
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(width, 1.5, len),
      camoMat,
    );
    chassis.position.set(0, 1.9, 0);
    recoilGroup.add(chassis);

    // Front armored cab + tinted windshield + headlights
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.92, 1.7, isTel ? 4.2 : 3.4),
      camoMat,
    );
    cab.position.set(0, 3.25, len * 0.24);
    recoilGroup.add(cab);

    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.82, 0.95, 0.25),
      glassMat,
    );
    windshield.position.set(0, 3.45, len * 0.24 + (isTel ? 2.08 : 1.66));
    windshield.rotation.x = -0.18;
    recoilGroup.add(windshield);

    // Side cab windows
    const sideGlass = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.95, 0.85, isTel ? 2.2 : 1.8),
      glassMat,
    );
    sideGlass.position.set(0, 3.45, len * 0.24);
    recoilGroup.add(sideGlass);

    // Glowing front headlights & red taillights
    const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    [-1, 1].forEach((side) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.2), headLightMat);
      hl.position.set(side * (width * 0.34), 2.15, len * 0.505);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.32, 0.2), tailLightMat);
      tl.position.set(side * (width * 0.36), 2.1, -len * 0.505);
      recoilGroup.add(hl, tl);
    });

    // Bumper with hazard stripes
    const bumper = new THREE.Mesh(
      new THREE.BoxGeometry(width * 1.06, 0.55, 0.6),
      hazardMat,
    );
    bumper.position.set(0, 1.4, len * 0.51);
    recoilGroup.add(bumper);

    // Tires & Wheel Arches (4 for Humvee, 8 for TEL)
    const wheelGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.82, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.86, 10);
    hubGeo.rotateZ(Math.PI / 2);
    const archGeo = new THREE.BoxGeometry(0.85, 0.26, 2.45);

    const zOffsets = isTel ? [-5.4, -1.8, 1.8, 5.4] : [-2.8, 2.8];
    for (const wz of zOffsets) {
      for (const side of [-1, 1]) {
        const tire = new THREE.Mesh(wheelGeo, rubberMat);
        tire.position.set(side * (width * 0.52), 1.15, wz);
        const hub = new THREE.Mesh(hubGeo, steelMat);
        hub.position.copy(tire.position);
        const arch = new THREE.Mesh(archGeo, rubberMat);
        arch.position.set(side * (width * 0.53), 2.38, wz);
        recoilGroup.add(tire, hub, arch);
      }
    }

    // Hydraulic Launch Rail Pivot
    railPivot.position.set(0, 3.3, -len * 0.16);
    const railBeam = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.45, isTel ? 10.5 : 7.5),
      steelMat,
    );
    railBeam.position.set(0, -0.5, 1.2);
    railPivot.add(railBeam);

    // Scorch plate + side rails
    const guideGeo = new THREE.BoxGeometry(0.18, 0.5, isTel ? 10.2 : 7.2);
    const gL = new THREE.Mesh(guideGeo, hazardMat);
    gL.position.set(-0.62, -0.25, 1.2);
    const gR = new THREE.Mesh(guideGeo, hazardMat);
    gR.position.set(0.62, -0.25, 1.2);
    railPivot.add(gL, gR);

    railPivot.rotation.x = -(launchPitchDeg * Math.PI) / 180;
    recoilGroup.add(railPivot);
  } else if (type === 'silo') {
    // Concrete underground bunker pad + blast ring + sliding doors
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(11, 12.5, 2.4, 16),
      concreteMat,
    );
    pad.position.y = 1.2;
    recoilGroup.add(pad);

    const hazardRing = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.6, 0.5, 16, 1, true),
      hazardMat,
    );
    hazardRing.position.y = 2.55;
    recoilGroup.add(hazardRing);

    // Deep dark launch shaft glow
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.4, 2.6, 16),
      new THREE.MeshBasicMaterial({ color: 0x111827 }),
    );
    shaft.position.y = 1.35;
    recoilGroup.add(shaft);

    const doorGeo = new THREE.BoxGeometry(4.8, 0.75, 9.2);
    doorLeft = new THREE.Mesh(doorGeo, steelMat);
    doorLeft.position.set(-4.6, 2.75, 0);
    doorRight = new THREE.Mesh(doorGeo, steelMat);
    doorRight.position.set(4.6, 2.75, 0);
    recoilGroup.add(doorLeft, doorRight);

    railPivot.position.set(0, 4.5, 0);
    railPivot.rotation.x = -(launchPitchDeg * Math.PI) / 180;
    recoilGroup.add(railPivot);
  } else if (type === 'warship') {
    // Naval Destroyer VLS Deck
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 4.2, 42),
      steelMat,
    );
    hull.position.set(0, 1.4, -4);
    recoilGroup.add(hull);

    // Tapered bow
    const bow = new THREE.Mesh(
      new THREE.ConeGeometry(6.8, 12, 4),
      steelMat,
    );
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.scale.set(1.0, 0.48, 1.0);
    bow.position.set(0, 1.6, 22);
    recoilGroup.add(bow);

    // Bridge superstructure
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 7.5, 11),
      steelMat,
    );
    bridge.position.set(0, 6.5, -13);
    recoilGroup.add(bridge);

    const bridgeGlass = new THREE.Mesh(
      new THREE.BoxGeometry(6.6, 1.4, 0.4),
      glassMat,
    );
    bridgeGlass.position.set(0, 8.8, -7.4);
    recoilGroup.add(bridgeGlass);

    // VLS cell hatch surround
    const vlsDeck = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.6, 7.2),
      hazardMat,
    );
    vlsDeck.position.set(0, 3.65, 2);
    recoilGroup.add(vlsDeck);

    // Rotating radar mast
    const mast = new THREE.Group();
    mast.position.set(0, 11.4, -13);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.45, 0.45), hazardMat);
    mast.add(bar);
    radarDish = mast;
    recoilGroup.add(mast);

    railPivot.position.set(0, 5.2, 2);
    railPivot.rotation.x = -(launchPitchDeg * Math.PI) / 180;
    recoilGroup.add(railPivot);
  } else if (type === 'submarine') {
    // Submerged Arctic Ballistic Submarine
    const subMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      map: textures.brushedSteel,
      roughness: 0.45,
      metalness: 0.68,
    });
    const hull = new THREE.Mesh(
      new THREE.CapsuleGeometry(3.8, 28, 10, 16),
      subMat,
    );
    hull.rotation.x = Math.PI / 2;
    hull.position.set(0, 0, -3);
    recoilGroup.add(hull);

    const sail = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 5.5, 7.2),
      subMat,
    );
    sail.position.set(0, 4.8, 6.5);
    recoilGroup.add(sail);

    const hatchRing = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.3, 0.65, 14),
      hazardMat,
    );
    hatchRing.position.set(0, 3.9, -1);
    recoilGroup.add(hatchRing);

    railPivot.position.set(0, 4.5, -1);
    railPivot.rotation.x = -(launchPitchDeg * Math.PI) / 180;
    recoilGroup.add(railPivot);
  } else {
    // Stratospheric Sky-Carrier Deck!
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(16, 3.2, 44),
      steelMat,
    );
    deck.position.set(0, -1.6, -4);
    recoilGroup.add(deck);

    // Runway stripe
    const runway = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 0.18, 38),
      hazardMat,
    );
    runway.position.set(0, 0.1, -2);
    recoilGroup.add(runway);

    // Control island on right edge
    const island = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 8.2, 12),
      steelMat,
    );
    island.position.set(7.5, 4.0, -10);
    recoilGroup.add(island);

    // 4 Glowing hover-turbine nacelles
    const rotorMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const ringGeo = new THREE.TorusGeometry(3.8, 0.65, 10, 20);
    ringGeo.rotateX(Math.PI / 2);
    [
      [-10.5, -14],
      [10.5, -14],
      [-10.5, 10],
      [10.5, 10],
    ].forEach(([rx, rz]) => {
      const ring = new THREE.Mesh(ringGeo, steelMat);
      ring.position.set(rx, -1.4, rz);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(3.2, 16), rotorMat);
      glow.rotation.x = Math.PI / 2;
      glow.position.set(rx, -1.6, rz);
      recoilGroup.add(ring, glow);
    });

    railPivot.position.set(0, 2.2, 3);
    railPivot.rotation.x = -(launchPitchDeg * Math.PI) / 180;
    recoilGroup.add(railPivot);
  }

  return {
    root,
    railPivot,
    doorLeft,
    doorRight,
    recoilGroup,
    radarDish,
  };
}

/**
 * Builds composite 3D world targets (Tanks, Bunkers, Destroyers, Submarines,
 * Floating Radar Balloons, Airborne Sky Fortresses).
 */
export function buildTargetModel(
  target: WorldTarget,
  textures: ProceduralTextureSet,
): THREE.Group {
  const g = new THREE.Group();
  const scale = target.isFinishTarget ? 1.55 : 1.0;

  const camoMat = new THREE.MeshStandardMaterial({
    color: target.isFinishTarget ? 0xd97706 : 0xffffff,
    map: textures.militaryCamo,
    roughness: 0.72,
    metalness: 0.22,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: target.isFinishTarget ? 0x64748b : 0x7a8899,
    map: textures.brushedSteel,
    roughness: 0.42,
    metalness: 0.68,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteBunker,
    roughness: 0.88,
    metalness: 0.05,
  });
  const beaconMat = new THREE.MeshBasicMaterial({
    color: target.isFinishTarget ? 0xff2a2a : 0xf97316,
  });

  if (target.kind === 'tank') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.6, 11.2), camoMat);
    hull.position.y = 2.0;
    const trackGeo = new THREE.BoxGeometry(1.4, 2.2, 11.8);
    const trackMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.92 });
    const tL = new THREE.Mesh(trackGeo, trackMat);
    tL.position.set(-3.6, 1.1, 0);
    const tR = new THREE.Mesh(trackGeo, trackMat);
    tR.position.set(3.6, 1.1, 0);
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 2.0, 8), camoMat);
    turret.position.set(0, 4.1, -0.5);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 7.5, 8), steelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 4.2, -4.6);
    g.add(hull, tL, tR, turret, barrel);
  } else if (target.kind === 'bunker') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(10, 12.5, 6.8, 8), concreteMat);
    base.position.y = 3.4;
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 10.2, 2.2, 8), steelMat);
    roof.position.y = 7.8;
    const slit = new THREE.Mesh(
      new THREE.BoxGeometry(11, 1.5, 3.2),
      new THREE.MeshBasicMaterial({ color: 0x111827 }),
    );
    slit.position.set(0, 4.8, -8.5);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 10), beaconMat);
    beacon.position.y = 10.2;
    g.add(base, roof, slit, beacon);
  } else if (target.kind === 'ship') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.6, 34), steelMat);
    hull.position.y = 1.6;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(6.4, 7.2, 10), steelMat);
    bridge.position.set(0, 6.8, -2);
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 5.2, 10), camoMat);
    funnel.position.set(0, 8.5, 6);
    // White V-wake on water surface
    const wakeMat = new THREE.MeshBasicMaterial({
      color: 0xe0f7ff,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const wake = new THREE.Mesh(new THREE.ConeGeometry(8.5, 22, 3), wakeMat);
    wake.rotation.x = -Math.PI / 2;
    wake.scale.set(1.2, 1.0, 0.05);
    wake.position.set(0, 0.2, 22);
    g.add(hull, bridge, funnel, wake);
  } else if (target.kind === 'submarine') {
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(3.4, 22, 8, 12), steelMat);
    hull.rotation.x = Math.PI / 2;
    hull.position.y = 0.6;
    const sail = new THREE.Mesh(new THREE.BoxGeometry(2.4, 5.0, 6.5), steelMat);
    sail.position.set(0, 4.0, 2);
    g.add(hull, sail);
  } else if (target.kind === 'balloon') {
    const envMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      map: textures.hazardStripe,
      roughness: 0.45,
      metalness: 0.1,
    });
    const env = new THREE.Mesh(new THREE.SphereGeometry(11, 16, 12), envMat);
    env.scale.set(1, 0.8, 1.45);
    const gondola = new THREE.Mesh(new THREE.BoxGeometry(4.5, 3.2, 7.2), steelMat);
    gondola.position.y = -11;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.8, 10, 10), beaconMat);
    beacon.position.y = 9.5;
    g.add(env, gondola, beacon);
  } else {
    // Airborne Sky Fortress
    const mainHull = new THREE.Mesh(new THREE.BoxGeometry(26, 7.5, 36), steelMat);
    const command = new THREE.Mesh(new THREE.BoxGeometry(11, 7.0, 14), concreteMat);
    command.position.set(0, 7.0, 2);
    const core = new THREE.Mesh(new THREE.SphereGeometry(4.2, 14, 12), beaconMat);
    core.position.set(0, 12.2, 2);
    const ringGeo = new THREE.TorusGeometry(4.5, 0.9, 8, 16);
    ringGeo.rotateX(Math.PI / 2);
    [
      [-15, -12],
      [15, -12],
      [-15, 12],
      [15, 12],
    ].forEach(([x, z]) => {
      const r = new THREE.Mesh(ringGeo, steelMat);
      r.position.set(x, -1, z);
      g.add(r);
    });
    g.add(mainHull, command, core);
  }

  g.scale.setScalar(scale);
  return g;
}

export interface BossRig {
  root: THREE.Group;
  setDestroyedCount: (destroyed: number) => void;
}

/**
 * Rule 5: Builds a Multi-Chunk Boss at levelFinishDistance (Super-Tanker, Command Citadel,
 * or Sky Dreadnought) composed of N = Math.min(2 + levelIndex, 6) distinct destructible 3D mesh chunks.
 * Destroying a chunk swaps its visual to scorched, collapsed charred geometry.
 */
export function buildBossModel(
  boss: BossStructureState,
  textures: ProceduralTextureSet,
): BossRig {
  const root = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: boss.archetype === 'supertanker' ? 0x64748b : 0x475569,
    map: textures.brushedSteel,
    roughness: 0.42,
    metalness: 0.68,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteBunker,
    roughness: 0.85,
    metalness: 0.08,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.hazardStripe,
    roughness: 0.5,
    metalness: 0.15,
  });
  const scorchedMat = new THREE.MeshStandardMaterial({
    color: 0x1b1512,
    roughness: 0.95,
    metalness: 0.12,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });

  // Base platform / hull foundation
  if (boss.archetype === 'supertanker') {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(28, 8, 92), hullMat);
    deck.position.y = 4;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(29, 2.2, 86), hazardMat);
    stripe.position.y = 7.2;
    root.add(deck, stripe);
  } else if (boss.archetype === 'dreadnought') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(52, 9, 76), hullMat);
    const ringGeo = new THREE.TorusGeometry(8, 1.5, 10, 18);
    ringGeo.rotateX(Math.PI / 2);
    const turbineGlow = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    [
      [-30, -24],
      [30, -24],
      [-30, 24],
      [30, 24],
    ].forEach(([tx, tz]) => {
      const ring = new THREE.Mesh(ringGeo, hullMat);
      ring.position.set(tx, -2, tz);
      const g = new THREE.Mesh(new THREE.CircleGeometry(6.5, 14), turbineGlow);
      g.rotation.x = Math.PI / 2;
      g.position.set(tx, -2.5, tz);
      root.add(ring, g);
    });
    root.add(frame);
  } else {
    // Command Citadel fortress wall foundation
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(64, 8, 46), concreteMat);
    plinth.position.y = 4;
    const collar = new THREE.Mesh(new THREE.BoxGeometry(66, 2.2, 48), hazardMat);
    collar.position.y = 8.4;
    root.add(plinth, collar);
  }

  // Distinct destructible chunk pairs (intact tower/module vs scorched rubble)
  const intactGroups: THREE.Group[] = [];
  const scorchedGroups: THREE.Group[] = [];

  for (let i = 0; i < boss.totalChunks; i++) {
    const frac = boss.totalChunks > 1 ? i / (boss.totalChunks - 1) - 0.5 : 0;
    let cx = 0;
    let cy = 8;
    let cz = 0;

    if (boss.archetype === 'supertanker') {
      cx = (i % 2 === 0 ? -1 : 1) * 4.5;
      cy = 8.2;
      cz = frac * 62;
    } else if (boss.archetype === 'dreadnought') {
      cx = frac * 38;
      cy = 4.6;
      cz = (i % 2 === 0 ? -1 : 1) * 14;
    } else {
      cx = frac * 46;
      cy = 8.8;
      cz = (i % 2 === 0 ? -1 : 1) * 8;
    }

    const intact = new THREE.Group();
    intact.position.set(cx, cy, cz);

    const moduleH = 12 + (i % 2) * 5;
    const body = new THREE.Mesh(
      boss.archetype === 'supertanker'
        ? new THREE.CylinderGeometry(5.2, 5.6, moduleH, 12)
        : new THREE.BoxGeometry(10.5, moduleH, 11.5),
      boss.archetype === 'citadel' ? concreteMat : hullMat,
    );
    body.position.y = moduleH * 0.5;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(9.2, 2.0, 9.2), hazardMat);
    cap.position.y = moduleH + 0.8;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 10), beaconMat);
    beacon.position.y = moduleH + 3.4;
    intact.add(body, cap, beacon);

    const scorched = new THREE.Group();
    scorched.position.set(cx, cy, cz);
    const ruin = new THREE.Mesh(
      new THREE.DodecahedronGeometry(4.8, 0),
      scorchedMat,
    );
    ruin.scale.set(1.25, 0.52, 1.25);
    ruin.position.y = 2.2;
    const stump = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 4.8, 3.2, 8),
      scorchedMat,
    );
    stump.position.y = 1.6;
    scorched.add(ruin, stump);

    root.add(intact, scorched);
    intactGroups.push(intact);
    scorchedGroups.push(scorched);
  }

  const setDestroyedCount = (destroyed: number) => {
    for (let i = 0; i < intactGroups.length; i++) {
      const isDestroyed = i < destroyed;
      intactGroups[i].visible = !isDestroyed;
      scorchedGroups[i].visible = isDestroyed;
    }
  };
  setDestroyedCount(boss.destroyedChunks);

  return { root, setDestroyedCount };
}

/**
 * Builds a rotating radar tower + translucent red scanning radar cone.
 */
export function buildRadarModel(
  textures: ProceduralTextureSet,
): { root: THREE.Group; spinner: THREE.Group } {
  const root = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteBunker,
    roughness: 0.85,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    map: textures.brushedSteel,
    roughness: 0.35,
    metalness: 0.72,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.4, 5.5, 8), concreteMat);
  base.position.y = 2.75;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.2, 8.5, 8), steelMat);
  mast.position.y = 9.2;
  root.add(base, mast);

  const spinner = new THREE.Group();
  spinner.position.y = 14.5;

  const dish = new THREE.Mesh(new THREE.BoxGeometry(8.5, 3.6, 0.9), steelMat);
  spinner.add(dish);

  // Translucent red radar warning sweep cone
  const coneGeo = new THREE.ConeGeometry(34, 95, 16, 1, true);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, 48);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  spinner.add(cone);

  root.add(spinner);
  return { root, spinner };
}

/**
 * Builds a custom gradient atmospheric golden-hour sky dome with solar glow.
 */
export function buildSkyDome(palette: BiomePalette): {
  mesh: THREE.Mesh;
  uniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
  };
} {
  const uniforms = {
    uZenith: { value: new THREE.Color(palette.skyZenith) },
    uHorizon: { value: new THREE.Color(palette.skyHorizon) },
    uSunDir: { value: new THREE.Vector3(0.32, 0.24, 0.91).normalize() },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y * 1.35 + 0.08, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.65));
        float sunAmt = max(dot(d, uSunDir), 0.0);
        col += vec3(1.0, 0.85, 0.55) * pow(sunAmt, 14.0) * 0.45;
        col += vec3(1.0, 0.96, 0.85) * smoothstep(0.994, 0.999, sunAmt) * 0.95;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2600, 24, 16), mat);
  return { mesh, uniforms };
}
