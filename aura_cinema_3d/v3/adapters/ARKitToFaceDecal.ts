import {BrowMode, EyeMode, MouthCue} from '../../engine/FaceDecalSystem';
import {ARKit52Key, ARKit52Weights, Audio2EmotionWeights} from '../types/mocapAndFace';

export interface FaceDecalMappingResult {
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  gaze: [number, number];
  expressionIntensity: number;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function readWeight(weights: ARKit52Weights, key: ARKit52Key): number {
  const val = weights[key];
  return typeof val === 'number' && Number.isFinite(val) ? clamp01(val) : 0;
}

function resolveEmotion(emotion?: Audio2EmotionWeights): Audio2EmotionWeights {
  if (!emotion) {
    return {
      anger: 0,
      disgust: 0,
      fear: 0,
      joy: 0,
      neutral: 1,
      sadness: 0,
      surprise: 0,
    };
  }
  return {
    anger: clamp01(emotion.anger),
    disgust: clamp01(emotion.disgust),
    fear: clamp01(emotion.fear),
    joy: clamp01(emotion.joy),
    neutral: clamp01(emotion.neutral),
    sadness: clamp01(emotion.sadness),
    surprise: clamp01(emotion.surprise),
  };
}

/**
 * Maps 52 ARKit blendshape weights and optional 7-channel `Audio2EmotionWeights`
 * deterministically onto `FaceDecalSystem` v2/combat modes (`EyeMode`, `BrowMode`,
 * `MouthCue`, normalized `[gx, gy]` eye gaze, and `expressionIntensity`).
 */
export function mapARKitToFaceDecal(
  weights: ARKit52Weights,
  emotion?: Audio2EmotionWeights,
): FaceDecalMappingResult {
  const emo = resolveEmotion(emotion);

  // --- Eye Look Gaze [gx, gy] matching FaceDecalSystem canvas coordinates ---
  // Positive gx shifts iris right (+X on canvas: eyeLookOutLeft + eyeLookInRight);
  // Positive gy shifts iris down (+Y on canvas: eyeLookDownLeft + eyeLookDownRight).
  const lookOutL = readWeight(weights, 'eyeLookOutLeft');
  const lookInL = readWeight(weights, 'eyeLookInLeft');
  const lookOutR = readWeight(weights, 'eyeLookOutRight');
  const lookInR = readWeight(weights, 'eyeLookInRight');
  const lookDownL = readWeight(weights, 'eyeLookDownLeft');
  const lookDownR = readWeight(weights, 'eyeLookDownRight');
  const lookUpL = readWeight(weights, 'eyeLookUpLeft');
  const lookUpR = readWeight(weights, 'eyeLookUpRight');

  const lookViewerRight = 0.5 * (lookOutL + lookInR);
  const lookViewerLeft = 0.5 * (lookInL + lookOutR);
  const lookDown = 0.5 * (lookDownL + lookDownR);
  const lookUp = 0.5 * (lookUpL + lookUpR);

  const gaze: [number, number] = [
    clamp((lookViewerRight - lookViewerLeft) * 0.85, -0.75, 0.75),
    clamp((lookDown - lookUp) * 0.75, -0.55, 0.55),
  ];

  // --- Eye & Brow Signals ---
  const blinkL = readWeight(weights, 'eyeBlinkLeft');
  const blinkR = readWeight(weights, 'eyeBlinkRight');
  const blinkAvg = 0.5 * (blinkL + blinkR);
  const wideL = readWeight(weights, 'eyeWideLeft');
  const wideR = readWeight(weights, 'eyeWideRight');
  const wideAvg = 0.5 * (wideL + wideR);
  const squintAvg = 0.5 * (readWeight(weights, 'eyeSquintLeft') + readWeight(weights, 'eyeSquintRight'));

  const browDownL = readWeight(weights, 'browDownLeft');
  const browDownR = readWeight(weights, 'browDownRight');
  const browDownAvg = 0.5 * (browDownL + browDownR);
  const browInnerUp = readWeight(weights, 'browInnerUp');
  const browOuterUpL = readWeight(weights, 'browOuterUpLeft');
  const browOuterUpR = readWeight(weights, 'browOuterUpRight');
  const browOuterUpAvg = 0.5 * (browOuterUpL + browOuterUpR);
  const browAsym = Math.abs(browDownL - browDownR) + Math.abs(browOuterUpL - browOuterUpR) * 0.6;

  // --- Mouth & Lip Signals ---
  const jawOpen = readWeight(weights, 'jawOpen');
  const mouthFunnel = readWeight(weights, 'mouthFunnel');
  const mouthPucker = readWeight(weights, 'mouthPucker');
  const mouthClose = readWeight(weights, 'mouthClose');
  const smileL = readWeight(weights, 'mouthSmileLeft');
  const smileR = readWeight(weights, 'mouthSmileRight');
  const smileAvg = 0.5 * (smileL + smileR);
  const smileAsym = Math.abs(smileL - smileR);
  const upperLipOpen = 0.5 * (readWeight(weights, 'mouthUpperUpLeft') + readWeight(weights, 'mouthUpperUpRight'));
  const lowerLipOpen = 0.5 * (readWeight(weights, 'mouthLowerDownLeft') + readWeight(weights, 'mouthLowerDownRight'));
  const stretchAvg = 0.5 * (readWeight(weights, 'mouthStretchLeft') + readWeight(weights, 'mouthStretchRight'));
  const pressAvg = 0.5 * (readWeight(weights, 'mouthPressLeft') + readWeight(weights, 'mouthPressRight'));
  const sneerAvg = 0.5 * (readWeight(weights, 'noseSneerLeft') + readWeight(weights, 'noseSneerRight'));

  // Effective oral aperture accounting for ARKit `mouthClose` bilabial seal
  const effectiveOpen = clamp01(jawOpen * (1 - mouthClose * 0.85));

  // --- Resolve EyeMode ---
  let eye: EyeMode = 'neutral';
  if (blinkAvg >= 0.55 || (blinkL >= 0.68 && blinkR >= 0.68)) {
    eye = 'blink';
  } else if (
    (wideAvg >= 0.55 && (emo.surprise >= 0.45 || emo.fear >= 0.45 || jawOpen >= 0.55)) ||
    (emo.surprise >= 0.72 && wideAvg >= 0.35)
  ) {
    eye = 'hit_shock';
  } else if (emo.anger >= 0.68 && (browDownAvg >= 0.40 || squintAvg >= 0.35)) {
    eye = 'angry_glow';
  } else if (emo.anger >= 0.38 || emo.disgust >= 0.45 || (browDownAvg >= 0.45 && squintAvg >= 0.30)) {
    eye = 'focused_glare';
  } else if (wideAvg >= 0.38 || emo.fear >= 0.42 || emo.surprise >= 0.45) {
    eye = 'wide_nervous';
  } else if (blinkAvg >= 0.22 || squintAvg >= 0.32 || (emo.sadness >= 0.45 && wideAvg < 0.20)) {
    eye = 'half_lidded';
  }

  // --- Resolve BrowMode ---
  let brow: BrowMode = 'neutral';
  if (
    (browDownAvg >= 0.55 && (emo.anger >= 0.45 || emo.disgust >= 0.45 || sneerAvg >= 0.25)) ||
    emo.anger >= 0.72
  ) {
    brow = 'intense_snarl';
  } else if (browDownAvg >= 0.32 || emo.anger >= 0.38 || emo.disgust >= 0.42) {
    brow = 'furrowed';
  } else if (
    browInnerUp >= 0.34 &&
    emo.surprise < 0.45 &&
    (emo.fear >= 0.28 ||
      emo.sadness >= 0.28 ||
      (browOuterUpAvg > 0.05 && browOuterUpAvg < browInnerUp * 0.65))
  ) {
    brow = 'worried';
  } else if (browAsym >= 0.28 || (smileAsym >= 0.28 && browDownAvg >= 0.12)) {
    brow = 'skeptical';
  } else if (browInnerUp >= 0.30 || browOuterUpAvg >= 0.32 || emo.surprise >= 0.42) {
    brow = 'raised';
  }

  // --- Resolve MouthCue (Rhubarb A-H, X + Combat Cues) ---
  let mouth: MouthCue = 'X';
  if (
    (emo.anger >= 0.55 || emo.disgust >= 0.55) &&
    (upperLipOpen >= 0.25 || sneerAvg >= 0.28) &&
    effectiveOpen >= 0.14 &&
    effectiveOpen < 0.62
  ) {
    mouth = 'battle_snarl';
  } else if (
    (emo.anger >= 0.48 || emo.fear >= 0.55) &&
    stretchAvg >= 0.28 &&
    effectiveOpen < 0.24 &&
    (upperLipOpen >= 0.18 || mouthClose >= 0.25)
  ) {
    mouth = 'grit_teeth';
  } else if (
    (emo.surprise >= 0.62 || emo.fear >= 0.68) &&
    effectiveOpen >= 0.58 &&
    (mouthFunnel >= 0.15 || wideAvg >= 0.45)
  ) {
    mouth = 'hit_shock';
  } else if (
    effectiveOpen < 0.16 &&
    ((smileAsym >= 0.22 && Math.max(smileL, smileR) >= 0.28) ||
      (smileAvg >= 0.35 && emo.joy >= 0.30 && effectiveOpen < 0.10))
  ) {
    mouth = 'smirk_half';
  } else if (effectiveOpen < 0.08 && mouthFunnel < 0.18 && mouthPucker < 0.24) {
    mouth = mouthClose >= 0.22 || pressAvg >= 0.22 ? 'A' : 'X';
  } else if (
    (mouthPucker >= 0.42 && effectiveOpen < 0.40) ||
    (mouthPucker >= 0.32 && mouthPucker > effectiveOpen + 0.15)
  ) {
    mouth = 'F';
  } else if (mouthFunnel >= 0.35 && effectiveOpen >= 0.22 && effectiveOpen < 0.62) {
    mouth = 'E';
  } else if (effectiveOpen >= 0.56) {
    mouth = 'D';
  } else if (effectiveOpen >= 0.38) {
    mouth = upperLipOpen >= 0.26 || smileAvg >= 0.25 ? 'H' : 'C';
  } else if (effectiveOpen >= 0.20) {
    mouth = lowerLipOpen >= 0.22 && upperLipOpen < 0.14 && mouthPucker < 0.15 ? 'G' : 'B';
  } else if (mouthPucker >= 0.24) {
    mouth = 'F';
  } else if (mouthFunnel >= 0.18) {
    mouth = 'E';
  } else {
    mouth = lowerLipOpen > 0.18 ? 'G' : 'B';
  }

  // --- Composite Expression Intensity [0, 1] ---
  const peakFacialActivation = Math.max(
    jawOpen,
    mouthFunnel,
    mouthPucker,
    smileAvg,
    browDownAvg,
    browInnerUp,
    blinkAvg,
    wideAvg,
    sneerAvg,
    upperLipOpen,
  );
  const nonNeutralEmotion = emotion
    ? Math.max(
        emo.anger,
        emo.disgust,
        emo.fear,
        emo.joy,
        emo.sadness,
        emo.surprise,
        1 - emo.neutral,
      )
    : 0;
  const expressionIntensity = clamp01(
    Math.max(peakFacialActivation * 0.85 + nonNeutralEmotion * 0.35, nonNeutralEmotion),
  );

  return {
    eye,
    brow,
    mouth,
    gaze,
    expressionIntensity,
  };
}
