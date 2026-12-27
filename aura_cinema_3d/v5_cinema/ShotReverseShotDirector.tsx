import {ExchangePattern} from '../v4/combat/ExchangeChoreographer';
import {MotionBlurMode} from './MotionBlurPass';

export type CinemaBeatKind =
  | 'establishing_wide'
  | 'attacker_windup_tight'
  | 'defender_eyeflare_reaction'
  | 'dash_blur_low'
  | 'contact_block_or_dodge'
  | 'student_reaction_cut'
  | 'black_star_glint_cut'
  | 'ink_impact_frame'
  | 'counterattack_knockback_arc'
  | 'victory_landing_hold';

export interface CinemaBeatCameraSpec {
  id: string;
  kind: CinemaBeatKind;
  startFrame: number;
  endFrame: number;
  fromPos: [number, number, number];
  toPos: [number, number, number];
  fromLook: [number, number, number];
  toLook: [number, number, number];
  fov: number;
  dutchDeg?: number;
  shakeAmp?: number;
  motionBlurMode?: MotionBlurMode;
  motionBlurIntensity?: number;
  bokehStrength?: number;
  exchangePattern?: ExchangePattern;
  glintCenter?: [number, number];
}

export interface DirectedCameraState {
  beat: CinemaBeatCameraSpec;
  localProgress: number;
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
  dutchDeg: number;
  motionBlurMode: MotionBlurMode;
  motionBlurIntensity: number;
  bokehStrength: number;
  starGlintMode: 'none' | 'star_glint' | 'ink_impact';
  starGlintProgress: number;
  glintCenter: [number, number];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/** Deterministic high-frequency trauma shake without unseeded randomness. */
function detShake(frame: number, seed: number, amp: number): [number, number] {
  if (amp <= 0.0001) return [0, 0];
  const sx = Math.sin(frame * 2.91 + seed * 1.7) * 0.65 + Math.sin(frame * 6.43 + seed * 3.1) * 0.35;
  const sy = Math.cos(frame * 3.17 + seed * 2.3) * 0.65 + Math.sin(frame * 5.87 + seed * 4.7) * 0.35;
  return [sx * amp, sy * amp];
}

/**
 * Evaluates a shot-reverse-shot cinema fight beat timeline (0.4s-1.2s rhythmic cuts)
 * with smooth dolly interpolation, FOV compression, Dutch tilts, trauma shake,
 * radial/directional motion blur weights, bokeh strength, and black-star / ink impact cuts.
 */
export function evaluateShotReverseShot(
  frame: number,
  beats: CinemaBeatCameraSpec[],
  seed = 101,
): DirectedCameraState {
  const fallback = beats[beats.length - 1];
  const beat =
    beats.find((b) => frame >= b.startFrame && frame < b.endFrame) ?? fallback;

  const span = Math.max(1, beat.endFrame - beat.startFrame);
  const rawP = Math.max(0, Math.min(1, (frame - beat.startFrame) / span));
  const eased =
    beat.kind === 'dash_blur_low' || beat.kind === 'counterattack_knockback_arc'
      ? Math.pow(rawP, 0.82)
      : smoothstep01(rawP);

  const shakeDecay = beat.kind === 'counterattack_knockback_arc' ? 1 - rawP * 0.55 : 1.0;
  const [sx, sy] = detShake(frame, seed, (beat.shakeAmp ?? 0) * shakeDecay);

  const pos: [number, number, number] = [
    lerp(beat.fromPos[0], beat.toPos[0], eased) + sx,
    lerp(beat.fromPos[1], beat.toPos[1], eased) + sy,
    lerp(beat.fromPos[2], beat.toPos[2], eased),
  ];

  const look: [number, number, number] = [
    lerp(beat.fromLook[0], beat.toLook[0], eased) + sx * 0.4,
    lerp(beat.fromLook[1], beat.toLook[1], eased) + sy * 0.4,
    lerp(beat.fromLook[2], beat.toLook[2], eased),
  ];

  let starGlintMode: 'none' | 'star_glint' | 'ink_impact' = 'none';
  let starGlintProgress = 0;
  if (beat.kind === 'black_star_glint_cut') {
    starGlintMode = 'star_glint';
    starGlintProgress = rawP;
  } else if (beat.kind === 'ink_impact_frame') {
    starGlintMode = 'ink_impact';
    starGlintProgress = rawP;
  }

  // Pulse motion blur cleanly at apex of dash/knockback cuts
  const blurEnvelope =
    beat.kind === 'dash_blur_low'
      ? 0.65 + Math.sin(rawP * Math.PI) * 0.35
      : beat.kind === 'counterattack_knockback_arc'
        ? 0.95 - rawP * 0.45
        : 1.0;

  return {
    beat,
    localProgress: rawP,
    pos,
    look,
    fov: beat.fov,
    dutchDeg: beat.dutchDeg ?? 0,
    motionBlurMode: beat.motionBlurMode ?? 'none',
    motionBlurIntensity: (beat.motionBlurIntensity ?? 0) * blurEnvelope,
    bokehStrength: beat.bokehStrength ?? 0,
    starGlintMode,
    starGlintProgress,
    glintCenter: beat.glintCenter ?? [0.5, 0.44],
  };
}
