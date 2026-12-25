/**
 * Deterministic 1D smooth value-noise camera shake driven strictly by
 * Remotion's rawFrame and decaying trauma^2 (zero unseeded Math.random()).
 */
export interface CameraShakeOffset {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rollRad: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function hash1D(n: number, seed: number): number {
  let x = (n | 0) ^ Math.imul(seed | 0, 0x27d4eb2d);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  // Normalize uint32 to [-1, 1]
  return ((x >>> 0) / 4294967295) * 2 - 1;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise1D(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = smoothstep(f);
  const a = hash1D(i, seed);
  const b = hash1D(i + 1, seed);
  return a + (b - a) * u;
}

function layeredNoise(x: number, seed: number): number {
  const low = valueNoise1D(x, seed) * 0.65;
  const mid = valueNoise1D(x * 2.13 + 17.3, seed + 101) * 0.35;
  return low + mid;
}

/**
 * Computes reproducible translational & rotational shake offsets from trauma [0..1].
 * Intensity scales quadratically (trauma^2) so subtle tremors remain velvety while
 * heavy clash/finisher impacts deliver punchy anime snap.
 */
export function evaluateCameraShake(
  rawFrame: number,
  trauma: number,
  seed = 42,
): CameraShakeOffset {
  const t = clamp01(trauma);
  const mag = t * t;
  if (mag <= 1e-6) {
    return {
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      rollRad: 0,
    };
  }

  // Tuned sampling frequency (~0.55–0.85 cycles per frame feels crisp at 30fps without TV-static jitter)
  const f = rawFrame;
  const nx = layeredNoise(f * 0.62 + 3.1, seed + 11);
  const ny = layeredNoise(f * 0.68 + 11.7, seed + 29);
  const nz = layeredNoise(f * 0.44 + 23.4, seed + 53);
  const nr = layeredNoise(f * 0.56 + 37.9, seed + 89);

  return {
    offsetX: nx * mag * 0.26,
    offsetY: ny * mag * 0.22,
    offsetZ: nz * mag * 0.16,
    rollRad: nr * mag * 0.055,
  };
}
