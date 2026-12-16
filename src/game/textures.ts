import * as THREE from 'three';
import { BiomeId } from './config';

export interface ProceduralTextureSet {
  terrainDetail: Record<BiomeId, THREE.CanvasTexture>;
  terrainNormal: Record<BiomeId, THREE.CanvasTexture>;
  terrainRoughness: Record<BiomeId, THREE.CanvasTexture>;
  craterPit: THREE.CanvasTexture;
  oceanNormal: THREE.CanvasTexture;
  oceanFoam: THREE.CanvasTexture;
  militaryCamo: THREE.CanvasTexture;
  brushedSteel: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  concreteBunker: THREE.CanvasTexture;
  blobShadow: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAniso: number,
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, maxAniso);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tileable deterministic 2D value noise for seamless organic terrain textures.
 */
function tileHash(x: number, y: number, period: number, seed: number): number {
  const xi = ((x % period) + period) % period;
  const yi = ((y % period) + period) % period;
  let h = (xi * 374761393 + yi * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function tileValueNoise(
  u: number,
  v: number,
  period: number,
  seed: number,
): number {
  const fx = u * period;
  const fy = v * period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const n00 = tileHash(x0, y0, period, seed);
  const n10 = tileHash(x0 + 1, y0, period, seed);
  const n01 = tileHash(x0, y0 + 1, period, seed);
  const n11 = tileHash(x0 + 1, y0 + 1, period, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function tileSmoothFbm(u: number, v: number, seed: number): number {
  return (
    tileValueNoise(u, v, 4, seed) * 0.56 +
    tileValueNoise(u, v, 8, seed + 17) * 0.30 +
    tileValueNoise(u, v, 16, seed + 43) * 0.14
  );
}

/**
 * Generates a clean, smooth, stylized 512x512 PBR texture trio (sRGB painterly albedo detail,
 * soft low-frequency tangent-space normal map, and linear roughness map) with zero pixel grit
 * or harsh stripes so sunlit terrain looks crisp, warm, and high-craft up close and at range.
 */
function makeBiomeTerrainPbr(biome: BiomeId): {
  albedo: HTMLCanvasElement;
  normal: HTMLCanvasElement;
  roughness: HTMLCanvasElement;
} {
  const size = 512;
  const rawHeight = new Float32Array(size * size);

  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const aCtx = albedo.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const seed =
    biome === 'tropical'
      ? 11
      : biome === 'desert'
        ? 23
        : biome === 'mountain'
          ? 37
          : biome === 'naval'
            ? 53
            : biome === 'arctic'
              ? 71
              : 89;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;

      // Soft domain-warped organic noise (low & mid frequencies only — zero gritty pixel static!)
      const warpU = (tileValueNoise(u, v, 4, seed + 5) - 0.5) * 0.14;
      const warpV = (tileValueNoise(u, v, 4, seed + 13) - 0.5) * 0.14;
      const fbm = tileSmoothFbm(u + warpU, v + warpV, seed);
      const broad = tileValueNoise(u, v, 4, seed + 29);
      const softDetail = tileValueNoise(u + warpU * 0.5, v + warpV * 0.5, 24, seed + 61);

      let hVal = fbm;
      let r = 244;
      let g = 244;
      let b = 242;
      let roughVal = 224;

      if (biome === 'desert') {
        // Silky broad wind-sculpted desert dunes (soft undulating sweeps, no harsh zebra lines)
        const duneWave =
          0.5 + 0.5 * Math.sin((v * 3 + warpU * 4.5 + Math.sin(u * Math.PI * 2) * 0.25) * Math.PI * 2);
        hVal = duneWave * 0.54 + fbm * 0.34 + softDetail * 0.12;

        // Luminous warm sandstone shading (clean high-key albedo so vertex ochre/terracotta pops)
        const shade = 0.91 + duneWave * 0.065 + (fbm - 0.5) * 0.055;
        r = Math.min(255, Math.round(252 * shade));
        g = Math.min(255, Math.round(244 * shade));
        b = Math.min(255, Math.round(230 * shade));
        roughVal = Math.round(216 + (1 - duneWave) * 24);
      } else if (biome === 'mountain') {
        // Smooth painterly alpine meadow & broad clean sculpted stone facets (ZERO static or dark worm-lines!)
        const facetA = tileValueNoise(u + warpU * 0.8, v + warpV * 0.8, 6, seed + 31);
        const facetB = tileValueNoise(u - warpV * 0.6, v + warpU * 0.6, 12, seed + 47);
        hVal = facetA * 0.52 + facetB * 0.34 + softDetail * 0.14;

        const shade = 0.90 + facetA * 0.07 + (facetB - 0.5) * 0.06 + (softDetail - 0.5) * 0.03;
        r = Math.min(255, Math.round(246 * shade));
        g = Math.min(255, Math.round(248 * shade));
        b = Math.min(255, Math.round(250 * shade));
        roughVal = Math.round(206 + (1 - facetA) * 34);
      } else if (biome === 'arctic') {
        // Silky wind-sculpted snowdrifts with soft powdery sheen
        const drift =
          0.5 + 0.5 * Math.sin((u * 2 + v * 2 + fbm * 1.15) * Math.PI * 2);
        hVal = drift * 0.50 + fbm * 0.38 + softDetail * 0.12;

        const shade = 0.93 + drift * 0.055 + (broad - 0.5) * 0.04;
        r = Math.min(255, Math.round(246 * shade));
        g = Math.min(255, Math.round(251 * shade));
        b = Math.min(255, Math.round(255 * shade));
        roughVal = Math.round(135 + (1 - drift) * 75);
      } else if (biome === 'naval') {
        // Smooth coastal sand & clean sun-dappled ocean floor contours
        const swell =
          0.5 + 0.5 * Math.sin((u * 3 + fbm * 1.2) * Math.PI * 2);
        hVal = swell * 0.48 + fbm * 0.40 + softDetail * 0.12;

        const shade = 0.91 + swell * 0.06 + (fbm - 0.5) * 0.05;
        r = Math.min(255, Math.round(244 * shade));
        g = Math.min(255, Math.round(247 * shade));
        b = Math.min(255, Math.round(248 * shade));
        roughVal = Math.round(188 + (1 - swell) * 40);
      } else {
        // Tropical: clean, warm sunlit golden beach sand & smooth painterly coastal swells
        const sandDrift =
          0.5 + 0.5 * Math.sin((v * 3 + warpU * 3.8 + u * 1.0) * Math.PI * 2);
        hVal = sandDrift * 0.46 + fbm * 0.40 + softDetail * 0.14;

        // Warm sunlit ivory-cream albedo (never muddy or blotchy green-grey!)
        const shade = 0.92 + sandDrift * 0.055 + (broad - 0.5) * 0.045 + (softDetail - 0.5) * 0.025;
        r = Math.min(255, Math.round(253 * shade));
        g = Math.min(255, Math.round(249 * shade));
        b = Math.min(255, Math.round(238 * shade));
        roughVal = Math.round(208 + (1 - sandDrift) * 30);
      }

      rawHeight[idx] = hVal;
      aImg.data[p] = r;
      aImg.data[p + 1] = g;
      aImg.data[p + 2] = b;
      aImg.data[p + 3] = 255;

      const rv = Math.max(85, Math.min(248, roughVal));
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Smooth the heightfield with a wrapped 3x3 Gaussian-like pass before Sobel so normals are silky, never gritty!
  const height = new Float32Array(size * size);
  const sampleRaw = (sx: number, sy: number) => {
    const wx = ((sx % size) + size) % size;
    const wy = ((sy % size) + size) % size;
    return rawHeight[wy * size + wx];
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      height[y * size + x] =
        (sampleRaw(x - 1, y - 1) +
          2 * sampleRaw(x, y - 1) +
          sampleRaw(x + 1, y - 1) +
          2 * sampleRaw(x - 1, y) +
          4 * sampleRaw(x, y) +
          2 * sampleRaw(x + 1, y) +
          sampleRaw(x - 1, y + 1) +
          2 * sampleRaw(x, y + 1) +
          sampleRaw(x + 1, y + 1)) /
        16;
    }
  }

  // Derive soft, painterly tangent-space Normal Map (gentle sculptural relief, zero harsh static!)
  const normal = document.createElement('canvas');
  normal.width = size;
  normal.height = size;
  const nCtx = normal.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const strength =
    biome === 'mountain' ? 0.92 : biome === 'desert' ? 0.85 : biome === 'arctic' ? 0.72 : 0.78;

  const sampleH = (sx: number, sy: number) => {
    const wx = ((sx % size) + size) % size;
    const wy = ((sy % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 2, y - 2);
      const t = sampleH(x, y - 2);
      const tr = sampleH(x + 2, y - 2);
      const l = sampleH(x - 2, y);
      const r = sampleH(x + 2, y);
      const bl = sampleH(x - 2, y + 2);
      const b = sampleH(x, y + 2);
      const br = sampleH(x + 2, y + 2);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const p = (y * size + x) * 4;
      nImg.data[p] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  return { albedo, normal, roughness: rough };
}

/**
 * Radial blast crater scorch & torn-earth pit texture for unmistakable chunk excavation visuals.
 */
function makeCraterPitCanvas(): HTMLCanvasElement {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Outer radial scorch blast streaks
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + ((i * 19) % 10) * 0.025;
    const len = 82 + ((i * 37) % 40);
    const w = 4 + (i % 5) * 2;
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(a);
    const grad = ctx.createLinearGradient(0, 0, len, 0);
    grad.addColorStop(0, 'rgba(18, 12, 8, 0.92)');
    grad.addColorStop(0.55, 'rgba(42, 28, 18, 0.55)');
    grad.addColorStop(1, 'rgba(42, 28, 18, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(16, -w * 0.6);
    ctx.lineTo(len, 0);
    ctx.lineTo(16, w * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Deep gouged subsoil pit + upturned earthy rim
  const bowl = ctx.createRadialGradient(half, half, 6, half, half, half * 0.88);
  bowl.addColorStop(0, 'rgba(10, 7, 5, 0.98)');
  bowl.addColorStop(0.38, 'rgba(28, 19, 13, 0.95)');
  bowl.addColorStop(0.64, 'rgba(72, 50, 34, 0.86)');
  bowl.addColorStop(0.82, 'rgba(54, 38, 25, 0.45)');
  bowl.addColorStop(1, 'rgba(34, 24, 16, 0)');
  ctx.fillStyle = bowl;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.9, 0, Math.PI * 2);
  ctx.fill();

  // Fractured dark bedrock cracks radiating from blast center
  ctx.strokeStyle = 'rgba(6, 4, 3, 0.78)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.17;
    ctx.beginPath();
    ctx.moveTo(half + Math.cos(a) * 10, half + Math.sin(a) * 10);
    const midA = a + (i % 2 === 0 ? 0.16 : -0.14);
    ctx.lineTo(half + Math.cos(midA) * 44, half + Math.sin(midA) * 44);
    ctx.lineTo(half + Math.cos(a) * 78, half + Math.sin(a) * 78);
    ctx.stroke();
  }

  // Gravel & charred clods scattered across the inner bowl
  for (let i = 0; i < 160; i++) {
    const r = 10 + ((i * 59) % 86);
    const a = (i * 2.39996) % (Math.PI * 2);
    const px = half + Math.cos(a) * r;
    const py = half + Math.sin(a) * r;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(120, 88, 60, 0.55)' : 'rgba(16, 11, 8, 0.65)';
    ctx.beginPath();
    ctx.arc(px, py, 1.5 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  return c;
}

function makeOceanRippleCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 140; i++) {
    const x = (i * 47) % 256;
    const y = (i * 89) % 256;
    const rx = 16 + (i % 24);
    const ry = 5 + (i % 8);
    const grad = ctx.createRadialGradient(x, y, 1, x, y, rx);
    grad.addColorStop(0, i % 2 === 0 ? 'rgba(240,240,240,0.45)' : 'rgba(40,40,40,0.35)');
    grad.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function makeOceanFoamCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0f5e8c');
  grad.addColorStop(0.5, '#1382a6');
  grad.addColorStop(1, '#0f5e8c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Specular glint streaks & wave crests
  for (let y = 0; y < 256; y += 16) {
    ctx.strokeStyle = 'rgba(215, 248, 255, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const yy = y + Math.sin((x / 256) * Math.PI * 4 + y * 0.2) * 4;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  return c;
}

function makeMilitaryCamoCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#536247';
  ctx.fillRect(0, 0, 256, 256);

  const patches = [
    { color: '#3b4833', n: 18 },
    { color: '#6b7754', n: 16 },
    { color: '#363b30', n: 12 },
  ];
  patches.forEach((p, pi) => {
    ctx.fillStyle = p.color;
    for (let i = 0; i < p.n; i++) {
      const x = ((i * 83 + pi * 51) % 256);
      const y = ((i * 127 + pi * 37) % 256);
      ctx.beginPath();
      ctx.ellipse(x, y, 22 + (i % 18), 14 + (i % 12), (i % 6) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Panel seam lines & rivets
  ctx.strokeStyle = 'rgba(20, 24, 18, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.strokeRect(4, 130, 248, 122);
  ctx.fillStyle = 'rgba(210, 220, 195, 0.4)';
  for (let x = 14; x < 250; x += 28) {
    ctx.fillRect(x, 10, 3, 3);
    ctx.fillRect(x, 114, 3, 3);
    ctx.fillRect(x, 138, 3, 3);
    ctx.fillRect(x, 242, 3, 3);
  }
  return c;
}

function makeBrushedSteelCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c8d1dc';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const alpha = 0.04 + ((y * 19) % 10) * 0.012;
    ctx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(45,55,70,${alpha})`;
    ctx.fillRect(0, y, 256, 1.5);
  }
  // Panel grooves + subtle rivets
  ctx.strokeStyle = 'rgba(40, 52, 68, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.lineTo(256, 64);
  ctx.moveTo(0, 192);
  ctx.lineTo(256, 192);
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();

  ctx.fillStyle = 'rgba(55, 65, 80, 0.45)';
  for (let x = 16; x < 256; x += 32) {
    ctx.beginPath();
    ctx.arc(x, 56, 2, 0, Math.PI * 2);
    ctx.arc(x, 72, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function makeHazardStripeCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#1e2024';
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i + 16 + 128, 128);
    ctx.lineTo(i + 128, 128);
    ctx.closePath();
    ctx.fill();
  }
  return c;
}

function makeConcreteCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9aa3ad';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 900; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(60,68,78,0.18)' : 'rgba(235,240,246,0.18)';
    ctx.fillRect(x, y, 4, 4);
  }
  ctx.strokeStyle = 'rgba(40,46,54,0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 252, 124);
  ctx.strokeRect(2, 130, 252, 124);
  return c;
}

function makeRadialGradientCanvas(
  innerColor: string,
  midColor: string,
  outerColor: string,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.5, midColor);
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return c;
}

export function createProceduralTextures(
  renderer: THREE.WebGLRenderer,
): ProceduralTextureSet {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const all: THREE.CanvasTexture[] = [];
  const reg = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
    rx = 1,
    ry = 1,
  ) => {
    const t = configureTexture(
      new THREE.CanvasTexture(canvas),
      isColor,
      rx,
      ry,
      maxAniso,
    );
    all.push(t);
    return t;
  };

  const biomes: BiomeId[] = ['tropical', 'desert', 'mountain', 'naval', 'arctic', 'sky'];
  const terrainDetail = {} as Record<BiomeId, THREE.CanvasTexture>;
  const terrainNormal = {} as Record<BiomeId, THREE.CanvasTexture>;
  const terrainRoughness = {} as Record<BiomeId, THREE.CanvasTexture>;
  for (const b of biomes) {
    // Metric world-space UVs are computed directly on the terrain geometry, so repeat = (1, 1)
    const pbr = makeBiomeTerrainPbr(b);
    terrainDetail[b] = reg(pbr.albedo, true, 1, 1);
    terrainNormal[b] = reg(pbr.normal, false, 1, 1);
    terrainRoughness[b] = reg(pbr.roughness, false, 1, 1);
  }

  const craterPit = new THREE.CanvasTexture(makeCraterPitCanvas());
  craterPit.colorSpace = THREE.SRGBColorSpace;
  craterPit.anisotropy = Math.min(8, maxAniso);
  craterPit.needsUpdate = true;
  all.push(craterPit);

  const oceanNormal = reg(makeOceanRippleCanvas(), false, 18, 90);
  const oceanFoam = reg(makeOceanFoamCanvas(), true, 14, 70);
  const militaryCamo = reg(makeMilitaryCamoCanvas(), true, 1, 1);
  const brushedSteel = reg(makeBrushedSteelCanvas(), true, 1, 1);
  const hazardStripe = reg(makeHazardStripeCanvas(), true, 2, 1);
  const concreteBunker = reg(makeConcreteCanvas(), true, 2, 2);

  const blobShadow = new THREE.CanvasTexture(
    makeRadialGradientCanvas(
      'rgba(6, 12, 22, 0.65)',
      'rgba(6, 12, 22, 0.28)',
      'rgba(6, 12, 22, 0)',
    ),
  );
  blobShadow.colorSpace = THREE.SRGBColorSpace;
  all.push(blobShadow);

  const smokePuff = new THREE.CanvasTexture(
    makeRadialGradientCanvas(
      'rgba(255, 255, 255, 0.95)',
      'rgba(240, 244, 248, 0.45)',
      'rgba(240, 244, 248, 0)',
    ),
  );
  smokePuff.colorSpace = THREE.SRGBColorSpace;
  all.push(smokePuff);

  return {
    terrainDetail,
    terrainNormal,
    terrainRoughness,
    craterPit,
    oceanNormal,
    oceanFoam,
    militaryCamo,
    brushedSteel,
    hazardStripe,
    concreteBunker,
    blobShadow,
    smokePuff,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
