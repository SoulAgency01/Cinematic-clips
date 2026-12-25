import {MoodPreset} from './biomeDNA';
import {QualityProfile} from './qualityProfile';

/**
 * Deterministic per-frame world state passed across every CinemaRenderer v2 module.
 * Zero useFrame delta clocks — 100% reproducible under Remotion's useCurrentFrame().
 */
export interface WorldFrameState {
  frame: number;
  fps: number;
  time: number;
  /** Audio-reactive normalized sub-bass energy [0..1]. */
  subBass: number;
  /** Optional runtime mood swap overriding BiomeDNA.mood (instant 1-line transformation). */
  moodOverride?: MoodPreset;
  /** 0..1 intensity for the @bromadeitworse fog_silhouette mist reveal mode. */
  fogSilhouetteIntensity: number;
  /** 0..1 deterministic distant storm sheet-lightning flash pulse. */
  lightningFlash: number;
  quality: QualityProfile;
  /** Optional camera world position hint for foreground framing / fading. */
  cameraPos?: [number, number, number];
}

export function createWorldFrameState(
  frame: number,
  fps: number,
  overrides: Partial<Omit<WorldFrameState, 'frame' | 'fps' | 'time'>> = {},
): WorldFrameState {
  return {
    frame,
    fps,
    time: frame / Math.max(1, fps),
    subBass: overrides.subBass ?? 0,
    moodOverride: overrides.moodOverride,
    fogSilhouetteIntensity: overrides.fogSilhouetteIntensity ?? 0,
    lightningFlash: overrides.lightningFlash ?? 0,
    quality: overrides.quality ?? 'studio_laptop',
    cameraPos: overrides.cameraPos,
  };
}

/** Deterministic PRNG (mulberry32) shared across world builders. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic storm lightning flash pulse [0..1] for dramatic sheet lightning. */
export function computeDeterministicLightning(frame: number, enabled: boolean, seed = 7): number {
  if (!enabled) return 0;
  const period = 74;
  const local = (frame + seed * 11) % period;
  if (local === 12 || local === 15) return 0.95;
  if (local === 13 || local === 16) return 0.55;
  if (local === 14 || local === 17) return 0.25;
  return 0;
}
