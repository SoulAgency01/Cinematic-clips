import * as THREE from 'three';
import {applyWeatheringPatch, setMaterialWindTime} from './shaders/weatheringPatch';

export type WeatheringKind =
  | 'weatheredStone'
  | 'darkTimber'
  | 'slateRoof'
  | 'veinedMarble'
  | 'castIron'
  | 'royalBanner'
  | 'crackedEarth';

export interface WeatheringOptions {
  colorHex?: string;
  repeat?: [number, number];
  roughness?: number;
  metalness?: number;
  textureSize?: number;
  grimeHeight?: number;
  grimeStrength?: number;
  wind?: boolean;
  windTime?: number;
  windStrength?: number;
  emissiveHex?: string;
  emissiveIntensity?: number;
  side?: THREE.Side;
}

interface TextureTriple {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

interface RepeatTextureTriple {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

// Module-level GPU texture caches shared across mounts so zero GPU memory leaks ever occur.
const BASE_TEXTURE_CACHE = new Map<string, TextureTriple>();
const REPEAT_TEXTURE_CACHE = new Map<string, RepeatTextureTriple>();

interface WeatheringPresetDefaults {
  colorHex: string;
  roughness: number;
  metalness: number;
  normalScale: number;
  grimeHeight: number;
  grimeStrength: number;
  grimeTintHex: string;
  weatheringStrength: number;
  weatheringScale: number;
  streakStrength: number;
  roughnessVar: number;
}

const WEATHERING_DEFAULTS: Record<WeatheringKind, WeatheringPresetDefaults> = {
  weatheredStone: {
    colorHex: '#6c7280',
    roughness: 0.86,
    metalness: 0.04,
    normalScale: 0.95,
    grimeHeight: 1.65,
    grimeStrength: 0.62,
    grimeTintHex: '#18241d',
    weatheringStrength: 0.28,
    weatheringScale: 0.58,
    streakStrength: 0.24,
    roughnessVar: 0.16,
  },
  darkTimber: {
    colorHex: '#4f3a2e',
    roughness: 0.82,
    metalness: 0.05,
    normalScale: 0.9,
    grimeHeight: 1.2,
    grimeStrength: 0.48,
    grimeTintHex: '#141712',
    weatheringStrength: 0.22,
    weatheringScale: 0.72,
    streakStrength: 0.18,
    roughnessVar: 0.14,
  },
  slateRoof: {
    colorHex: '#2f3848',
    roughness: 0.64,
    metalness: 0.12,
    normalScale: 1.15,
    grimeHeight: 0.65,
    grimeStrength: 0.28,
    grimeTintHex: '#172226',
    weatheringStrength: 0.25,
    weatheringScale: 0.52,
    streakStrength: 0.22,
    roughnessVar: 0.18,
  },
  veinedMarble: {
    colorHex: '#cfd4de',
    roughness: 0.28,
    metalness: 0.08,
    normalScale: 0.35,
    grimeHeight: 0.75,
    grimeStrength: 0.24,
    grimeTintHex: '#232830',
    weatheringStrength: 0.12,
    weatheringScale: 0.42,
    streakStrength: 0.06,
    roughnessVar: 0.1,
  },
  castIron: {
    colorHex: '#2b3038',
    roughness: 0.46,
    metalness: 0.88,
    normalScale: 0.8,
    grimeHeight: 0.95,
    grimeStrength: 0.42,
    grimeTintHex: '#2b1e16',
    weatheringStrength: 0.2,
    weatheringScale: 0.85,
    streakStrength: 0.16,
    roughnessVar: 0.18,
  },
  royalBanner: {
    colorHex: '#7d1c2b',
    roughness: 0.88,
    metalness: 0.06,
    normalScale: 0.65,
    grimeHeight: 0.35,
    grimeStrength: 0.16,
    grimeTintHex: '#161114',
    weatheringStrength: 0.14,
    weatheringScale: 1.1,
    streakStrength: 0.1,
    roughnessVar: 0.12,
  },
  crackedEarth: {
    colorHex: '#4a433d',
    roughness: 0.94,
    metalness: 0.02,
    normalScale: 1.25,
    grimeHeight: 1.1,
    grimeStrength: 0.56,
    grimeTintHex: '#1c2017',
    weatheringStrength: 0.3,
    weatheringScale: 0.65,
    streakStrength: 0.08,
    roughnessVar: 0.16,
  },
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Deterministic tile-safe integer hash [0..1). */
function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Seamless tileable value noise over period `freq`. */
function tileNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const x0 = ((ix % freq) + freq) % freq;
  const y0 = ((iy % freq) + freq) % freq;
  const x1 = (x0 + 1) % freq;
  const y1 = (y0 + 1) % freq;

  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function tileFbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let f = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(u, v, f, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / Math.max(0.0001, norm);
}

/** Converts a grayscale heightfield canvas into a crisp tangent-space RGB normal map via Sobel. */
function buildNormalCanvasFromHeight(heightData: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const out = img.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightData[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const tc = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const ml = sample(x - 1, y);
      const mr = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const bc = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + nz * nz);

      const idx = (y * size + x) * 4;
      out[idx] = clampByte((-dx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = clampByte((-dy * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = clampByte((nz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

function createBaseTextures(kind: WeatheringKind, size: number): TextureTriple {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  let normalSobelStrength = 2.6;

  // Precompute Voronoi sites for crackedEarth
  const cellCount = 24;
  const sitesX = new Float32Array(cellCount);
  const sitesY = new Float32Array(cellCount);
  if (kind === 'crackedEarth') {
    for (let i = 0; i < cellCount; i++) {
      sitesX[i] = hash2(i, 3, 91);
      sitesY[i] = hash2(i, 7, 137);
    }
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const p4 = idx * 4;

      let albR = 215;
      let albG = 215;
      let albB = 215;
      let hVal = 0.5;
      let roughVal = 0.78;

      if (kind === 'weatheredStone') {
        normalSobelStrength = 3.2;
        const rows = 6;
        const cols = 3;
        const ry = v * rows;
        const rowI = Math.floor(ry);
        const rx = u * cols + (rowI % 2 === 1 ? 0.5 : 0.0);
        const colI = Math.floor(rx);
        const fx = rx - colI;
        const fy = ry - rowI;
        const mortar = Math.min(fx, 1 - fx) < 0.032 || Math.min(fy, 1 - fy) < 0.068 ? 1 : 0;
        const bevelX = Math.min(1, Math.min(fx, 1 - fx) / 0.11);
        const bevelY = Math.min(1, Math.min(fy, 1 - fy) / 0.16);
        const bevel = Math.min(bevelX, bevelY);
        const blockTone = (hash2(colI % cols, rowI, 11) - 0.5) * 34;
        const grain = tileFbm(u, v, 8, 4, 29);
        const pits = grain < 0.28 ? (0.28 - grain) * 1.4 : 0;
        const lum = mortar ? 118 + grain * 24 : 206 + blockTone + (grain - 0.5) * 46 - pits * 55;
        const mossTint = mortar ? (grain > 0.52 ? 12 : 0) : 0;
        albR = lum - mossTint * 0.4;
        albG = lum + mossTint * 0.7;
        albB = lum - mossTint * 0.3;
        hVal = mortar ? 0.14 + grain * 0.1 : 0.45 + bevel * 0.4 + grain * 0.18 - pits * 0.25;
        roughVal = mortar ? 0.94 : 0.72 + (1 - bevel) * 0.14 + (grain - 0.5) * 0.22;
      } else if (kind === 'darkTimber') {
        normalSobelStrength = 2.8;
        const planks = 5;
        const px = u * planks;
        const plankI = Math.floor(px);
        const fx = px - plankI;
        const seam = Math.min(fx, 1 - fx) < 0.025 ? 1 : 0;
        const warp = tileFbm(u, v, 4, 3, 47) * 0.18;
        const fiber = Math.sin((u * planks * 14 + warp * 12) * Math.PI * 2) * 0.5 + 0.5;
        const fine = tileFbm(u, v * 0.5, 16, 3, 83);
        const plankShade = (hash2(plankI, 2, 19) - 0.5) * 28;
        const lum = seam ? 95 : 196 + plankShade + (fiber - 0.5) * 42 + (fine - 0.5) * 28;
        albR = lum * 1.04;
        albG = lum * 0.97;
        albB = lum * 0.89;
        hVal = seam ? 0.1 : 0.5 + fiber * 0.28 + fine * 0.22;
        roughVal = seam ? 0.95 : 0.68 + (1 - fiber) * 0.2 + (fine - 0.5) * 0.14;
      } else if (kind === 'slateRoof') {
        normalSobelStrength = 3.5;
        const rows = 8;
        const cols = 6;
        const ry = v * rows;
        const rowI = Math.floor(ry);
        const fy = ry - rowI;
        const rx = u * cols + (rowI % 2 === 1 ? 0.5 : 0.0);
        const colI = Math.floor(rx);
        const fx = rx - colI;
        const sideGap = Math.min(fx, 1 - fx) < 0.03 ? 1 : 0;
        const scallop = fy < 0.16 && Math.abs(fx - 0.5) > 0.34 ? 1 : 0;
        const grain = tileFbm(u, v, 10, 4, 59);
        const shardTone = (hash2(colI % cols, rowI, 73) - 0.5) * 38;
        const dripAO = Math.min(1, fy / 0.24);
        const lum = sideGap || scallop ? 105 : 185 + shardTone + (grain - 0.5) * 36 - (1 - dripAO) * 42;
        albR = lum * 0.96;
        albG = lum;
        albB = lum * 1.06;
        hVal = sideGap || scallop ? 0.08 : 0.25 + (1 - fy) * 0.58 + grain * 0.16;
        roughVal = 0.52 + (1 - dripAO) * 0.2 + grain * 0.18;
      } else if (kind === 'veinedMarble') {
        normalSobelStrength = 1.25;
        const turb = tileFbm(u, v, 4, 4, 101) * 2.8 + tileFbm(u, v, 12, 2, 113) * 0.5;
        const primary = Math.abs(Math.sin((u * 2.0 + v * 1.0 + turb) * Math.PI));
        const vein = Math.max(0, 1 - primary / 0.18);
        const sub = Math.max(0, 1 - Math.abs(Math.sin((u - v * 2.0 + turb * 1.3) * Math.PI)) / 0.1) * 0.55;
        const totalVein = Math.min(1, vein * 0.9 + sub);
        const lum = 236 - totalVein * 84;
        albR = lum + totalVein * 8;
        albG = lum;
        albB = lum - totalVein * 4;
        hVal = 0.85 - totalVein * 0.18;
        roughVal = 0.2 + totalVein * 0.26;
      } else if (kind === 'castIron') {
        normalSobelStrength = 2.6;
        const hammer = tileFbm(u, v, 12, 4, 131);
        const pit = tileFbm(u, v, 24, 2, 149);
        const streak = tileFbm(u * 2.0, v * 0.5, 8, 3, 163);
        const rust = streak > 0.68 ? (streak - 0.68) * 2.2 : 0;
        const lum = 188 + (hammer - 0.5) * 44 - (1 - pit) * 22;
        albR = lum + rust * 28;
        albG = lum - rust * 8;
        albB = lum - rust * 24;
        hVal = 0.35 + hammer * 0.45 + pit * 0.2;
        roughVal = 0.38 + (1 - hammer) * 0.28 + rust * 0.32;
      } else if (kind === 'royalBanner') {
        normalSobelStrength = 1.9;
        const weaveX = Math.sin(u * 128 * Math.PI) * 0.5 + 0.5;
        const weaveY = Math.sin(v * 128 * Math.PI) * 0.5 + 0.5;
        const twill = ((Math.floor(u * 96) + Math.floor(v * 96)) % 2 === 0 ? weaveX : weaveY) * 0.6 + 0.4;
        // Subtle woven diamond damask sheen inside cloth
        const du = Math.abs(((u * 6) % 1) - 0.5);
        const dv = Math.abs(((v * 6) % 1) - 0.5);
        const damask = Math.max(0, 1 - Math.abs(du + dv - 0.34) / 0.045);
        const fold = Math.sin(u * Math.PI * 6) * 0.5 + 0.5;
        const lum = 205 + (twill - 0.7) * 32 + damask * 28 + (fold - 0.5) * 18;
        albR = lum;
        albG = lum * (0.98 + damask * 0.04);
        albB = lum * (0.98 - damask * 0.06);
        hVal = 0.38 + twill * 0.32 + damask * 0.22 + fold * 0.08;
        roughVal = 0.86 - damask * 0.22 + (1 - twill) * 0.08;
      } else {
        // crackedEarth (tile-wrapped Voronoi fissure plates)
        normalSobelStrength = 3.8;
        let d1 = 999;
        let d2 = 999;
        let siteId = 0;
        for (let i = 0; i < cellCount; i++) {
          let dx = Math.abs(u - sitesX[i]);
          let dy = Math.abs(v - sitesY[i]);
          if (dx > 0.5) dx = 1 - dx;
          if (dy > 0.5) dy = 1 - dy;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            siteId = i;
          } else if (d < d2) {
            d2 = d;
          }
        }
        const edgeDist = d2 - d1;
        const crack = edgeDist < 0.022 ? 1 - edgeDist / 0.022 : 0;
        const grain = tileFbm(u, v, 10, 4, 179);
        const cellTone = (hash2(siteId, 11, 211) - 0.5) * 28;
        const lum = 202 + cellTone + (grain - 0.5) * 44 - crack * 112;
        albR = lum * 1.03;
        albG = lum * 0.99;
        albB = lum * 0.94;
        hVal = Math.max(0.05, 0.72 + (grain - 0.5) * 0.26 - crack * 0.65);
        roughVal = 0.86 + (1 - grain) * 0.12 - crack * 0.18;
      }

      height[idx] = Math.max(0, Math.min(1, hVal));
      aImg.data[p4] = clampByte(albR);
      aImg.data[p4 + 1] = clampByte(albG);
      aImg.data[p4 + 2] = clampByte(albB);
      aImg.data[p4 + 3] = 255;

      const rByte = clampByte(Math.max(0.08, Math.min(0.99, roughVal)) * 255);
      rImg.data[p4] = rByte;
      rImg.data[p4 + 1] = rByte;
      rImg.data[p4 + 2] = rByte;
      rImg.data[p4 + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = buildNormalCanvasFromHeight(height, size, normalSobelStrength);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  return {map, normalMap, roughnessMap};
}

function getCachedTextures(kind: WeatheringKind, size: number, repeat: [number, number]): RepeatTextureTriple {
  const safeSize = size >= 1024 ? 1024 : 512;
  const baseKey = `${kind}_${safeSize}`;
  let base = BASE_TEXTURE_CACHE.get(baseKey);
  if (!base) {
    base = createBaseTextures(kind, safeSize);
    BASE_TEXTURE_CACHE.set(baseKey, base);
  }

  const rx = Math.round(repeat[0] * 100) / 100;
  const ry = Math.round(repeat[1] * 100) / 100;
  if (rx === 1 && ry === 1) {
    return base;
  }

  const repKey = `${baseKey}_${rx}_${ry}`;
  const existing = REPEAT_TEXTURE_CACHE.get(repKey);
  if (existing) return existing;

  // Clone shares underlying ImageBitmap / Canvas `source`, avoiding duplicate GPU texture uploads.
  const map = base.map.clone();
  map.repeat.set(rx, ry);
  map.needsUpdate = true;

  const normalMap = base.normalMap.clone();
  normalMap.repeat.set(rx, ry);
  normalMap.needsUpdate = true;

  const roughnessMap = base.roughnessMap.clone();
  roughnessMap.repeat.set(rx, ry);
  roughnessMap.needsUpdate = true;

  const triple = {map, normalMap, roughnessMap};
  REPEAT_TEXTURE_CACHE.set(repKey, triple);
  return triple;
}

/**
 * Generates a cinema-grade weathered MeshStandardMaterial backed by cached procedural
 * albedo-variation, tangent-space normal, and roughness maps plus GLSL world-space fbm
 * weathering, capillary ground-contact grime darkening, and optional top-pinned WindShader.
 */
export function getWeatheringMaterial(
  kind: WeatheringKind,
  options: WeatheringOptions = {},
): THREE.MeshStandardMaterial {
  const preset = WEATHERING_DEFAULTS[kind];
  const repeat: [number, number] = options.repeat ?? [1, 1];
  const texSize = options.textureSize ?? 512;
  const tex = getCachedTextures(kind, texSize, repeat);

  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options.colorHex ?? preset.colorHex),
    map: tex.map,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(preset.normalScale, preset.normalScale),
    roughnessMap: tex.roughnessMap,
    roughness: options.roughness ?? preset.roughness,
    metalness: options.metalness ?? preset.metalness,
    side: options.side ?? THREE.FrontSide,
    emissive: options.emissiveHex ? new THREE.Color(options.emissiveHex) : new THREE.Color('#000000'),
    emissiveIntensity: options.emissiveIntensity ?? 0,
  });

  applyWeatheringPatch(mat, {
    cacheKey: kind,
    grimeHeight: options.grimeHeight ?? preset.grimeHeight,
    grimeStrength: options.grimeStrength ?? preset.grimeStrength,
    grimeTintHex: preset.grimeTintHex,
    weatheringStrength: preset.weatheringStrength,
    weatheringScale: preset.weatheringScale,
    streakStrength: preset.streakStrength,
    roughnessVar: preset.roughnessVar,
    wind: options.wind ?? false,
    windTime: options.windTime ?? 0,
    windStrength: options.windStrength ?? 0.14,
  });

  return mat;
}

/**
 * Convenience builder for double-sided hanging royal/guild banners with top-edge pinned
 * deterministic wind ripple displacement.
 */
export function createWindBannerMaterial(
  colorHex: string,
  time: number,
  strength = 0.16,
): THREE.MeshStandardMaterial {
  return getWeatheringMaterial('royalBanner', {
    colorHex,
    repeat: [1, 2],
    roughness: 0.88,
    metalness: 0.08,
    grimeHeight: 0.35,
    grimeStrength: 0.16,
    wind: true,
    windTime: time,
    windStrength: strength,
    side: THREE.DoubleSide,
  });
}

/** Disposes all cached procedural weathering textures (call only during full engine teardown). */
export function clearWeatheringTextureCache(): void {
  REPEAT_TEXTURE_CACHE.forEach((triple) => {
    triple.map.dispose();
    triple.normalMap.dispose();
    triple.roughnessMap.dispose();
  });
  REPEAT_TEXTURE_CACHE.clear();

  BASE_TEXTURE_CACHE.forEach((triple) => {
    triple.map.dispose();
    triple.normalMap.dispose();
    triple.roughnessMap.dispose();
  });
  BASE_TEXTURE_CACHE.clear();
}

export {setMaterialWindTime};
