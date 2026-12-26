import {clamp01, lerp} from '../../combat/math/CurveMath';

/**
 * Dramatic anticipation -> lightning snap -> crisp hold curve.
 * - [0, windFrac]: slow telegraphed pullback dipping into negative anticipation (-0.16)
 * - [windFrac, windFrac + snapFrac]: violent strike snap overshooting to 1.08
 * - [windFrac + snapFrac, 1]: rapid damped settle locking cleanly at 1.0
 */
export function anticipationSnapHold(
  t: number,
  windFrac = 0.42,
  snapFrac = 0.14,
): number {
  const x = clamp01(t);
  const w = Math.max(0.05, Math.min(0.82, windFrac));
  const s = Math.max(0.03, Math.min(0.92 - w, snapFrac));
  const snapEnd = w + s;

  const windPreload = 0.06;
  if (x <= w) {
    const u = clamp01(x / w);
    const pullback = -0.16 * Math.sin(u * Math.PI * 0.96);
    const load = windPreload * Math.pow(u, 2.3);
    return pullback + load;
  }

  if (x <= snapEnd) {
    const u = clamp01((x - w) / s);
    const snap = 1 - Math.pow(Math.max(0, 1 - u), 3.6);
    return lerp(windPreload, 1.08, snap);
  }

  const holdSpan = Math.max(1e-4, 1 - snapEnd);
  const u = clamp01((x - snapEnd) / holdSpan);
  const settle = 0.08 * Math.exp(-u * 7.2) * Math.cos(u * 2.2) * (1 - u);
  return 1.0 + settle;
}

/**
 * Theatrical slow coiled awakening/power-rise -> sudden explosive surge -> poised hold.
 */
export function slowRiseSurge(t: number): number {
  const x = clamp01(t);
  if (x <= 0.48) {
    const u = clamp01(x / 0.48);
    return 0.22 * Math.pow(u, 2.2);
  }
  if (x <= 0.72) {
    const u = clamp01((x - 0.48) / 0.24);
    const surge = 1 - Math.pow(Math.max(0, 1 - u), 3.4);
    return lerp(0.22, 1.06, surge);
  }
  const u = clamp01((x - 0.72) / 0.28);
  const settle = 0.06 * Math.exp(-u * 6.5) * (1 - u);
  return 1.0 + settle;
}

/**
 * Razor-still iaido crouch -> split-second blitz flash -> ice-cold aftermath hold.
 */
export function splitCutBlitzCurve(t: number): number {
  const x = clamp01(t);
  if (x <= 0.24) {
    const u = clamp01(x / 0.24);
    return -0.05 * Math.sin(u * Math.PI) + 0.04 * Math.pow(u, 2.5);
  }
  if (x <= 0.50) {
    const u = clamp01((x - 0.24) / 0.26);
    const blitz = 1 - Math.pow(Math.max(0, 1 - u), 4.2);
    return lerp(0.04, 1.02, blitz);
  }
  if (x <= 0.60) {
    const u = clamp01((x - 0.50) / 0.10);
    return lerp(1.02, 1.0, u * u * (3 - 2 * u));
  }
  return 1.0;
}
