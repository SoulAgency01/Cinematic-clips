import {
  BeatId,
  BeatSpec,
  CastId,
  FRICTION_ZERO_EP01,
  HudEquationFlash,
} from '../types/frictionZeroTypes';
import {MotionBlurMode} from '../../../v5_cinema/MotionBlurPass';
import timelineJson from './ep01_timeline.json';

export interface Ep01CameraCut {
  id: string;
  beatId: BeatId;
  startFrame: number;
  endFrame: number;
  fromPos: [number, number, number];
  toPos: [number, number, number];
  fromLook: [number, number, number];
  toLook: [number, number, number];
  fov: number;
  dutchDeg: number;
  shakeAmp: number;
  motionBlurMode: MotionBlurMode;
  motionBlurIntensity: number;
  bokehStrength: number;
  expectedActors: CastId[];
}

export interface Ep01CameraState {
  cutId: string;
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
  dutchDeg: number;
  motionBlurMode: MotionBlurMode;
  motionBlurIntensity: number;
  bokehStrength: number;
  starGlintMode: 'none' | 'star_glint' | 'ink_impact';
  starGlintProgress: number;
  splitEyeActive: boolean;
  activeBeat: BeatSpec;
}

export const EP01_BEATS: ReadonlyArray<BeatSpec> = timelineJson.beats as BeatSpec[];
export const EP01_CAMERA_CUTS: ReadonlyArray<Ep01CameraCut> =
  timelineJson.cameraCuts as Ep01CameraCut[];
export const EP01_EQUATIONS: ReadonlyArray<HudEquationFlash> =
  timelineJson.equations as HudEquationFlash[];

export const SPLIT_EYE_CUT_WINDOW: readonly [number, number] = [1475, 1494];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function easeInOutQuad(t: number): number {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
}

function lerpVec3(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function getActiveBeatAtFrame(frame: number): BeatSpec {
  const f = clamp(Math.floor(frame), 0, FRICTION_ZERO_EP01.totalFrames - 1);
  for (const beat of EP01_BEATS) {
    if (f >= beat.startFrame && f < beat.endFrame) {
      return beat;
    }
  }
  return EP01_BEATS[EP01_BEATS.length - 1];
}

export function getActiveCameraCutAtFrame(frame: number): Ep01CameraCut {
  const f = clamp(Math.floor(frame), 0, FRICTION_ZERO_EP01.totalFrames - 1);
  for (const cut of EP01_CAMERA_CUTS) {
    if (f >= cut.startFrame && f < cut.endFrame) {
      return cut;
    }
  }
  return EP01_CAMERA_CUTS[EP01_CAMERA_CUTS.length - 1];
}

export function resolveStarGlintState(frame: number): {
  mode: 'none' | 'star_glint' | 'ink_impact';
  progress: number;
} {
  for (const [start, end] of FRICTION_ZERO_EP01.starGlintWindows) {
    if (frame >= start && frame < end) {
      return {
        mode: 'star_glint',
        progress: clamp((frame - start) / Math.max(1, end - start - 1), 0, 1),
      };
    }
  }
  for (const [start, end] of FRICTION_ZERO_EP01.inkImpactWindows) {
    if (frame >= start && frame < end) {
      return {
        mode: 'ink_impact',
        progress: clamp((frame - start) / Math.max(1, end - start - 1), 0, 1),
      };
    }
  }
  return {mode: 'none', progress: 0};
}

/**
 * Pure deterministic camera director for FRICTION ZERO Ep 01 (frames 0..3359).
 * Strictly frame-driven and deterministic (no wall-clock, random, or render-loop hooks).
 */
export function evaluateEp01Camera(frame: number): Ep01CameraState {
  const safeFrame = clamp(frame, 0, FRICTION_ZERO_EP01.totalFrames - 1);
  const cut = getActiveCameraCutAtFrame(safeFrame);
  const activeBeat = getActiveBeatAtFrame(safeFrame);

  const span = Math.max(1, cut.endFrame - cut.startFrame);
  const rawT = clamp((safeFrame - cut.startFrame) / span, 0, 1);
  const easedT = easeInOutQuad(rawT);

  const basePos = lerpVec3(cut.fromPos, cut.toPos, easedT);
  const baseLook = lerpVec3(cut.fromLook, cut.toLook, easedT);

  // Deterministic harmonic micro-shake (handheld energy on action cuts, zero random)
  const shakeEnv =
    cut.shakeAmp > 0
      ? cut.shakeAmp * (0.65 + 0.35 * Math.sin(rawT * Math.PI))
      : 0;
  const sx =
    shakeEnv * (Math.sin(safeFrame * 1.73 + 0.4) * 0.65 + Math.cos(safeFrame * 2.91) * 0.35);
  const sy =
    shakeEnv * (Math.cos(safeFrame * 2.13 + 1.1) * 0.65 + Math.sin(safeFrame * 3.47) * 0.35);

  // Dynamic subtle motion-blur breathing across cut duration
  const blurPulse =
    cut.motionBlurMode === 'none'
      ? 0
      : cut.motionBlurIntensity * (0.72 + 0.28 * Math.sin(rawT * Math.PI));

  const glint = resolveStarGlintState(safeFrame);
  const splitEyeActive =
    safeFrame >= SPLIT_EYE_CUT_WINDOW[0] && safeFrame <= SPLIT_EYE_CUT_WINDOW[1];

  return {
    cutId: cut.id,
    pos: [basePos[0] + sx, basePos[1] + sy, basePos[2]],
    look: [baseLook[0] + sx * 0.35, baseLook[1] + sy * 0.35, baseLook[2]],
    fov: cut.fov,
    dutchDeg: cut.dutchDeg,
    motionBlurMode: cut.motionBlurMode,
    motionBlurIntensity: clamp(blurPulse, 0, 1),
    bokehStrength: cut.bokehStrength,
    starGlintMode: glint.mode,
    starGlintProgress: glint.progress,
    splitEyeActive,
    activeBeat,
  };
}
