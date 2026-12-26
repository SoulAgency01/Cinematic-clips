import {useMemo} from 'react';
import {
  BiomeDNA,
  MoodPreset,
  QualityProfile,
  WorldFrameState,
  createWorldFrameState,
} from '../../world/types';
import {CombatAudioEnvelope, DynamicVfxLightState} from '../../combat/types';
import {Epic45sScript} from '../types';

export const HYGIENE_CONSTANTS = {
  MAX_VFX_POINT_LIGHTS: 6,
  CHUNK_CACHE_BYTES: 268435456,
  SAFE_FAR_PLANE: 120,
  MIN_CLEAR_RADIUS_MARGIN: 2.85,
} as const;

export interface SampledAudioEnvelope {
  subBass: number;
  midEnergy: number;
  voiceRms: number;
  impactSpike: number;
}

export type AudioEnvelopeWithVoice = CombatAudioEnvelope & {
  voiceRms?: number[];
};

export interface HygieneValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function sampleChannel(arr: number[] | undefined, rawFrame: number): number {
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  const maxIdx = arr.length - 1;
  const f = Number.isFinite(rawFrame) ? Math.max(0, Math.min(maxIdx, rawFrame)) : 0;
  const i0 = Math.floor(f);
  const i1 = Math.min(maxIdx, i0 + 1);
  const frac = f - i0;
  const v0 = clamp01(arr[i0] ?? 0);
  const v1 = clamp01(arr[i1] ?? v0);
  return clamp01(v0 + (v1 - v0) * frac);
}

/**
 * Pure deterministic per-frame audio envelope sampler returning clamped `[0..1]`
 * energy channels (`subBass`, `midEnergy`, `voiceRms`, `impactSpike`).
 */
export function sampleEnvelopeAtFrame(
  envelope: CombatAudioEnvelope | undefined,
  rawFrame: number,
): SampledAudioEnvelope {
  if (!envelope) {
    return {subBass: 0, midEnergy: 0, voiceRms: 0, impactSpike: 0};
  }
  const ext = envelope as AudioEnvelopeWithVoice;
  return {
    subBass: sampleChannel(ext.subBass, rawFrame),
    midEnergy: sampleChannel(ext.midEnergy, rawFrame),
    voiceRms: sampleChannel(ext.voiceRms, rawFrame),
    impactSpike: sampleChannel(ext.impactSpike, rawFrame),
  };
}

/**
 * Memoized deterministic `WorldFrameState` builder keyed strictly on primitive
 * frame values so `MemoBiomeStage` never churns unnecessarily across re-renders.
 */
export function useStableWorldFrameState(
  rawFrame: number,
  fps: number,
  overrides: Partial<Omit<WorldFrameState, 'frame' | 'fps' | 'time'>> = {},
): WorldFrameState {
  const safeFrame = Number.isFinite(rawFrame) ? rawFrame : 0;
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
  const subBass = clamp01(overrides.subBass ?? 0);
  const moodOverride: MoodPreset | undefined = overrides.moodOverride;
  const fogSilhouetteIntensity = clamp01(overrides.fogSilhouetteIntensity ?? 0);
  const lightningFlash = clamp01(overrides.lightningFlash ?? 0);
  const quality: QualityProfile = overrides.quality ?? 'studio_laptop';
  const camX = overrides.cameraPos && Number.isFinite(overrides.cameraPos[0]) ? overrides.cameraPos[0] : undefined;
  const camY = overrides.cameraPos && Number.isFinite(overrides.cameraPos[1]) ? overrides.cameraPos[1] : undefined;
  const camZ = overrides.cameraPos && Number.isFinite(overrides.cameraPos[2]) ? overrides.cameraPos[2] : undefined;

  return useMemo(() => {
    const cameraPos: [number, number, number] | undefined =
      camX !== undefined && camY !== undefined && camZ !== undefined
        ? [camX, camY, camZ]
        : undefined;
    return createWorldFrameState(safeFrame, safeFps, {
      subBass,
      moodOverride,
      fogSilhouetteIntensity,
      lightningFlash,
      quality,
      cameraPos,
    });
  }, [
    safeFrame,
    safeFps,
    subBass,
    moodOverride,
    fogSilhouetteIntensity,
    lightningFlash,
    quality,
    camX,
    camY,
    camZ,
  ]);
}

/**
 * Returns a pure BiomeDNA copy with near-lens `ForegroundFraming` disabled so
 * foreground chains/pillars never obstruct 360-degree combat orbits.
 */
export function sanitizeBiomeForCombat(biome: BiomeDNA): BiomeDNA {
  if (!biome.foregroundFraming?.enabled) {
    return biome;
  }
  return {
    ...biome,
    foregroundFraming: {
      ...biome.foregroundFraming,
      enabled: false,
    },
  };
}

/**
 * Stable memoized BiomeDNA hook disabling near-lens `ForegroundFraming` for combat.
 */
export function useSanitizedCombatBiome(biome: BiomeDNA): BiomeDNA {
  return useMemo(() => sanitizeBiomeForCombat(biome), [biome]);
}

/**
 * Filters and caps dynamic VFX point lights strictly to `HYGIENE_CONSTANTS.MAX_VFX_POINT_LIGHTS`
 * in deterministic brightness order so ANGLE / WebGL2 uniform pools never overflow.
 */
export function sanitizeDynamicLights(
  lights: DynamicVfxLightState[],
  maxLights: number = HYGIENE_CONSTANTS.MAX_VFX_POINT_LIGHTS,
): DynamicVfxLightState[] {
  const cap = Math.max(1, Math.min(HYGIENE_CONSTANTS.MAX_VFX_POINT_LIGHTS, Math.floor(maxLights)));
  if (!Array.isArray(lights) || lights.length === 0) {
    return [];
  }
  return lights
    .filter(
      (l) =>
        Boolean(l) &&
        Number.isFinite(l.intensity) &&
        l.intensity > 0.001 &&
        Array.isArray(l.position) &&
        l.position.length === 3 &&
        Number.isFinite(l.position[0]) &&
        Number.isFinite(l.position[1]) &&
        Number.isFinite(l.position[2]),
    )
    .sort((a, b) => b.intensity - a.intensity || a.id.localeCompare(b.id))
    .slice(0, cap);
}

/**
 * Validates pure deterministic frame inputs, cel anti-washout ceilings, spacing rules,
 * and v3 story windows across an `Epic45sScript` prior to render.
 */
export function validateHygieneRules(script: Epic45sScript): HygieneValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!script || typeof script !== 'object') {
    return {ok: false, errors: ['Epic45sScript must be a non-null object.'], warnings};
  }

  if (!Number.isFinite(script.fps) || script.fps <= 0) {
    errors.push(`Invalid fps (${String(script.fps)}); expected finite positive number.`);
  }
  if (!Number.isInteger(script.durationFrames) || script.durationFrames < 1) {
    errors.push(`Invalid durationFrames (${String(script.durationFrames)}); expected integer >= 1.`);
  }

  const dur = Number.isFinite(script.durationFrames) ? script.durationFrames : 0;
  const fighterIds = new Set((script.fighters ?? []).map((f) => f.id));

  if (!script.celProfile) {
    errors.push('Missing script.celProfile.');
  } else {
    if (!script.celProfile.enabled) {
      warnings.push('script.celProfile.enabled is false; Wave 3 cel shading will be bypassed.');
    }
    if (
      !Number.isFinite(script.celProfile.maxVfxTintBlend) ||
      script.celProfile.maxVfxTintBlend > 0.28
    ) {
      errors.push(
        `celProfile.maxVfxTintBlend (${String(script.celProfile.maxVfxTintBlend)}) exceeds anti-washout ceiling 0.28.`,
      );
    }
  }

  if (!script.spacingRule) {
    errors.push('Missing script.spacingRule.');
  } else {
    if (
      !Number.isFinite(script.spacingRule.minUnarmedDist) ||
      script.spacingRule.minUnarmedDist < 1.2 ||
      !Number.isFinite(script.spacingRule.minSwordDist) ||
      script.spacingRule.minSwordDist < 1.8 ||
      !Number.isFinite(script.spacingRule.minGreatswordDist) ||
      script.spacingRule.minGreatswordDist < 2.2
    ) {
      errors.push('spacingRule minimum distances violate torso/weapon non-clipping floors.');
    }
  }

  for (const beat of script.beats ?? []) {
    if (
      !Number.isFinite(beat.startFrame) ||
      !Number.isFinite(beat.endFrame) ||
      beat.startFrame < 0 ||
      beat.endFrame <= beat.startFrame ||
      beat.endFrame > dur
    ) {
      errors.push(`Beat "${beat.id}" has out-of-range frames [${beat.startFrame}, ${beat.endFrame}].`);
    }
    if (!Number.isFinite(beat.hitstopFrames) || beat.hitstopFrames < 0) {
      errors.push(`Beat "${beat.id}" has invalid hitstopFrames (${String(beat.hitstopFrames)}).`);
    }
  }

  if (!Number.isFinite(script.awakeningPulseFrame) || script.awakeningPulseFrame < 0 || script.awakeningPulseFrame > dur) {
    errors.push(`awakeningPulseFrame (${String(script.awakeningPulseFrame)}) out of bounds [0, ${dur}].`);
  }

  if (!script.swordArrayWindow) {
    errors.push('Missing script.swordArrayWindow.');
  } else {
    const sw = script.swordArrayWindow;
    if (sw.startFrame < 0 || sw.endFrame <= sw.startFrame || sw.endFrame > dur) {
      errors.push(`swordArrayWindow [${sw.startFrame}, ${sw.endFrame}] out of bounds [0, ${dur}].`);
    }
    if (sw.count < 1 || sw.count > 12) {
      errors.push(`swordArrayWindow.count (${sw.count}) must be within [1, 12].`);
    }
    if (!fighterIds.has(sw.casterId)) {
      errors.push(`swordArrayWindow.casterId "${sw.casterId}" is not a declared fighter.`);
    }
  }

  if (!script.beamSplitEvent) {
    errors.push('Missing script.beamSplitEvent.');
  } else {
    const bs = script.beamSplitEvent;
    if (
      bs.beamStartFrame < 0 ||
      bs.splitFrame < bs.beamStartFrame ||
      bs.beamEndFrame <= bs.splitFrame ||
      bs.beamEndFrame > dur
    ) {
      errors.push(
        `beamSplitEvent frames [${bs.beamStartFrame}, split=${bs.splitFrame}, ${bs.beamEndFrame}] invalid for duration ${dur}.`,
      );
    }
    if (!fighterIds.has(bs.casterId) || !fighterIds.has(bs.slicerId)) {
      errors.push('beamSplitEvent casterId/slicerId must reference declared fighters.');
    }
  }

  if (!script.delayedMultiSlashEvent) {
    errors.push('Missing script.delayedMultiSlashEvent.');
  } else {
    const dm = script.delayedMultiSlashEvent;
    if (
      dm.sheatheFrame < 0 ||
      dm.clinkFrame < dm.sheatheFrame ||
      dm.burstStartFrame <= dm.clinkFrame ||
      dm.burstEndFrame <= dm.burstStartFrame ||
      dm.burstEndFrame > dur
    ) {
      errors.push(
        `delayedMultiSlashEvent frames [${dm.sheatheFrame}, clink=${dm.clinkFrame}, burst=${dm.burstStartFrame}..${dm.burstEndFrame}] invalid.`,
      );
    }
    if (dm.slashCount < 1 || dm.slashCount > 14) {
      errors.push(`delayedMultiSlashEvent.slashCount (${dm.slashCount}) must be within [1, 14].`);
    }
    if (!fighterIds.has(dm.attackerId) || !fighterIds.has(dm.targetId)) {
      errors.push('delayedMultiSlashEvent attackerId/targetId must reference declared fighters.');
    }
  }

  if (!script.breathMistWindow) {
    errors.push('Missing script.breathMistWindow.');
  } else {
    const bm = script.breathMistWindow;
    if (bm.startFrame < 0 || bm.endFrame <= bm.startFrame || bm.endFrame > dur) {
      errors.push(`breathMistWindow [${bm.startFrame}, ${bm.endFrame}] out of bounds [0, ${dur}].`);
    }
    if (!fighterIds.has(bm.speakerId)) {
      errors.push(`breathMistWindow.speakerId "${bm.speakerId}" is not a declared fighter.`);
    }
  }

  if (!Array.isArray(script.moodKeyframes) || script.moodKeyframes.length === 0) {
    errors.push('script.moodKeyframes must contain at least 1 keyframe.');
  } else {
    for (const kf of script.moodKeyframes) {
      if (!Number.isFinite(kf.frame) || kf.frame < 0 || kf.frame > dur) {
        errors.push(`MoodKeyframe at frame ${String(kf.frame)} out of bounds [0, ${dur}].`);
      }
      if (kf.fogSilhouetteIntensity < 0 || kf.fogSilhouetteIntensity > 1) {
        errors.push(`MoodKeyframe fogSilhouetteIntensity (${kf.fogSilhouetteIntensity}) must be in [0, 1].`);
      }
      if (kf.letterboxAmount < 0 || kf.letterboxAmount > 1) {
        errors.push(`MoodKeyframe letterboxAmount (${kf.letterboxAmount}) must be in [0, 1].`);
      }
    }
  }

  for (const cue of script.dialogueCues ?? []) {
    if (cue.startFrame < 0 || cue.endFrame <= cue.startFrame || cue.endFrame > dur) {
      errors.push(`DialogueCue "${cue.id}" frames [${cue.startFrame}, ${cue.endFrame}] out of bounds [0, ${dur}].`);
    }
    if (!fighterIds.has(cue.speakerId)) {
      errors.push(`DialogueCue "${cue.id}" speakerId "${cue.speakerId}" is not a declared fighter.`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
  };
}
