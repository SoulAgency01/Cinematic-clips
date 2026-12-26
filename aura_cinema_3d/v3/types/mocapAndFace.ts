export const ARKIT_52_KEYS = [
  'browDownLeft',
  'browDownRight',
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
  'cheekPuff',
  'cheekSquintLeft',
  'cheekSquintRight',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyeLookDownLeft',
  'eyeLookDownRight',
  'eyeLookInLeft',
  'eyeLookInRight',
  'eyeLookOutLeft',
  'eyeLookOutRight',
  'eyeLookUpLeft',
  'eyeLookUpRight',
  'eyeSquintLeft',
  'eyeSquintRight',
  'eyeWideLeft',
  'eyeWideRight',
  'jawForward',
  'jawLeft',
  'jawOpen',
  'jawRight',
  'mouthClose',
  'mouthDimpleLeft',
  'mouthDimpleRight',
  'mouthFrownLeft',
  'mouthFrownRight',
  'mouthFunnel',
  'mouthLeft',
  'mouthLowerDownLeft',
  'mouthLowerDownRight',
  'mouthPressLeft',
  'mouthPressRight',
  'mouthPucker',
  'mouthRight',
  'mouthRollLower',
  'mouthRollUpper',
  'mouthShrugLower',
  'mouthShrugUpper',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthStretchLeft',
  'mouthStretchRight',
  'mouthUpperUpLeft',
  'mouthUpperUpRight',
  'noseSneerLeft',
  'noseSneerRight',
  'tongueOut',
] as const;

export type ARKit52Key = (typeof ARKIT_52_KEYS)[number];

export type ARKit52Weights = Partial<Record<ARKit52Key, number>>;

export interface Audio2EmotionWeights {
  anger: number;
  disgust: number;
  fear: number;
  joy: number;
  neutral: number;
  sadness: number;
  surprise: number;
}

export interface Audio2FaceFrame {
  timeSec: number;
  blendshapes: ARKit52Weights;
  emotion: Audio2EmotionWeights;
}

export interface Audio2FaceClip {
  clipId: string;
  fps: number;
  durationSec: number;
  sourceWav?: string;
  frames: Audio2FaceFrame[];
}

export interface MocapJointEuler {
  x: number;
  y: number;
  z: number;
}

export interface MocapPoseFrame {
  timeSec: number;
  rootPos: [number, number, number];
  joints: Record<string, MocapJointEuler>;
  footContactLeft?: boolean;
  footContactRight?: boolean;
}

export interface MocapClipManifest {
  id: string;
  sourceVideo?: string;
  glbPath?: string;
  fps: number;
  durationSec: number;
  floorClampedCm: number;
  frames: MocapPoseFrame[];
}
