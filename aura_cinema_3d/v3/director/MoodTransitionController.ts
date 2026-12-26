import * as THREE from 'three';
import {MoodPreset} from '../../world/types';
import {MoodKeyframe} from '../types';

export interface ResolvedMoodTransition {
  mood: MoodPreset;
  fogSilhouetteIntensity: number;
  letterboxAmount: number;
  eclipseTintHex: string;
  azureOverlayAlpha: number;
}

const DEFAULT_ECLIPSE_HEX = '#ff3b28';
const DEFAULT_FOG_HEX = '#1b2a4d';

const _colA = new THREE.Color();
const _colB = new THREE.Color();
const _rgbScratch = {r: 0, g: 0, b: 0};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function parseColorSafe(hex: string | undefined, fallbackHex: string, target: THREE.Color): THREE.Color {
  try {
    if (hex && hex.trim().length > 0) {
      return target.set(hex);
    }
  } catch {
    // Fall back safely on malformed hex strings
  }
  return target.set(fallbackHex);
}

function lerpHexSafe(hexA: string | undefined, hexB: string | undefined, t: number, fallbackHex: string): string {
  parseColorSafe(hexA, fallbackHex, _colA);
  parseColorSafe(hexB, fallbackHex, _colB);
  _colA.lerp(_colB, clamp01(t));
  return `#${_colA.getHexString()}`;
}

/**
 * Estimates how strongly a keyframe represents the azure-tinted calm finale
 * (either via cool-blue mood presets or a blue-dominant eclipse tint), while
 * suppressing the overlay during misty `fog_silhouette` openings.
 */
function computeKeyframeAzureAlpha(kf: MoodKeyframe): number {
  const fogSil = clamp01(kf.fogSilhouetteIntensity);
  if (kf.mood === 'fog_silhouette') {
    return 0;
  }

  parseColorSafe(kf.eclipseTintHex, DEFAULT_ECLIPSE_HEX, _colA);
  _colA.getRGB(_rgbScratch, THREE.SRGBColorSpace);
  const blueOverRed = clamp01((_rgbScratch.b - _rgbScratch.r - 0.06) / 0.34);

  if (kf.mood === 'twilight_rain' || kf.mood === 'moonlit_mist') {
    return clamp01(Math.max(0.68, blueOverRed) * (1 - fogSil));
  }

  return clamp01(blueOverRed * (1 - fogSil));
}

function resolveMoodPresetAcrossSegment(
  kfA: MoodKeyframe,
  kfB: MoodKeyframe,
  t: number,
): MoodPreset {
  if (kfA.mood === kfB.mood) {
    return kfA.mood;
  }
  // `resolveMoodConfig` in MoodRig blends `moodOverride` toward `fog_silhouette`
  // continuously via `fogSilhouetteIntensity`, so selecting the non-fog mood
  // once leaving the opening keyframe prevents a discrete 50%-midpoint jump.
  if (kfA.mood === 'fog_silhouette' && kfB.mood !== 'fog_silhouette') {
    return t <= 0.001 ? kfA.mood : kfB.mood;
  }
  if (kfA.mood !== 'fog_silhouette' && kfB.mood === 'fog_silhouette') {
    return t >= 0.999 ? kfB.mood : kfA.mood;
  }
  return t < 0.5 ? kfA.mood : kfB.mood;
}

/**
 * Pure deterministic per-frame mood transition evaluator smoothly interpolating
 * `fogSilhouetteIntensity`, `letterboxAmount`, `eclipseTintHex`, and `azureOverlayAlpha`
 * across declarative `MoodKeyframe[]` (`fog_silhouette` -> `crimson_eclipse` -> azure finale).
 */
export function evaluateMoodTransition(
  keyframes: MoodKeyframe[],
  rawFrame: number,
  fallbackMood: MoodPreset = 'crimson_eclipse',
): ResolvedMoodTransition {
  const safeFrame = Number.isFinite(rawFrame) ? rawFrame : 0;

  if (!Array.isArray(keyframes) || keyframes.length === 0) {
    const defaultHex = fallbackMood === 'fog_silhouette' ? DEFAULT_FOG_HEX : DEFAULT_ECLIPSE_HEX;
    return {
      mood: fallbackMood,
      fogSilhouetteIntensity: fallbackMood === 'fog_silhouette' ? 1 : 0,
      letterboxAmount: 0,
      eclipseTintHex: defaultHex,
      azureOverlayAlpha:
        fallbackMood === 'twilight_rain' || fallbackMood === 'moonlit_mist' ? 0.68 : 0,
    };
  }

  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  if (safeFrame <= first.frame) {
    return {
      mood: first.mood,
      fogSilhouetteIntensity: clamp01(first.fogSilhouetteIntensity),
      letterboxAmount: clamp01(first.letterboxAmount),
      eclipseTintHex: `#${parseColorSafe(first.eclipseTintHex, DEFAULT_ECLIPSE_HEX, _colA).getHexString()}`,
      azureOverlayAlpha: computeKeyframeAzureAlpha(first),
    };
  }

  if (safeFrame >= last.frame) {
    return {
      mood: last.mood,
      fogSilhouetteIntensity: clamp01(last.fogSilhouetteIntensity),
      letterboxAmount: clamp01(last.letterboxAmount),
      eclipseTintHex: `#${parseColorSafe(last.eclipseTintHex, DEFAULT_ECLIPSE_HEX, _colA).getHexString()}`,
      azureOverlayAlpha: computeKeyframeAzureAlpha(last),
    };
  }

  let kfA = first;
  let kfB = last;
  for (let i = 0; i < sorted.length - 1; i++) {
    const cur = sorted[i];
    const next = sorted[i + 1];
    if (safeFrame >= cur.frame && safeFrame <= next.frame) {
      kfA = cur;
      kfB = next;
      if (safeFrame === next.frame && i + 1 < sorted.length - 1 && sorted[i + 2].frame === next.frame) {
        continue;
      }
      break;
    }
  }

  const span = kfB.frame - kfA.frame;
  const u = span > 1e-6 ? clamp01((safeFrame - kfA.frame) / span) : 1;
  const t = smoothstep01(u);

  const fogSilhouetteIntensity = clamp01(
    lerp(clamp01(kfA.fogSilhouetteIntensity), clamp01(kfB.fogSilhouetteIntensity), t),
  );
  const letterboxAmount = clamp01(
    lerp(clamp01(kfA.letterboxAmount), clamp01(kfB.letterboxAmount), t),
  );
  const eclipseTintHex = lerpHexSafe(kfA.eclipseTintHex, kfB.eclipseTintHex, t, DEFAULT_ECLIPSE_HEX);
  const azureOverlayAlpha = clamp01(
    lerp(computeKeyframeAzureAlpha(kfA), computeKeyframeAzureAlpha(kfB), t),
  );
  const mood = resolveMoodPresetAcrossSegment(kfA, kfB, t);

  return {
    mood,
    fogSilhouetteIntensity,
    letterboxAmount,
    eclipseTintHex,
    azureOverlayAlpha,
  };
}
