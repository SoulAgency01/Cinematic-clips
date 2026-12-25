import {ActorPose, Vec3} from './ChoreographyLibrary';

/**
 * Standard Mixamo bone naming contract so external .glb/.fbx mocap clips
 * plug directly into ActorRig's parametric bone hierarchy via scene_script.json.
 */
export type MixamoBoneName =
  | 'mixamorigHips'
  | 'mixamorigSpine'
  | 'mixamorigSpine2'
  | 'mixamorigHead'
  | 'mixamorigLeftArm'
  | 'mixamorigLeftForeArm'
  | 'mixamorigLeftHand'
  | 'mixamorigRightArm'
  | 'mixamorigRightForeArm'
  | 'mixamorigRightHand'
  | 'mixamorigLeftUpLeg'
  | 'mixamorigLeftLeg'
  | 'mixamorigRightUpLeg'
  | 'mixamorigRightLeg';

export interface MocapFrameSample {
  hipsPos?: Vec3;
  bones: Partial<Record<MixamoBoneName, Vec3>>;
}

export interface MocapClipData {
  clipId: string;
  fps: number;
  durationSec: number;
  source: 'mixamo_glb' | 'fbx_baked' | 'procedural';
  frames: MocapFrameSample[];
}

const ZERO: Vec3 = {x: 0, y: 0, z: 0};

function lerpV3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

function getBone(sample: MocapFrameSample, name: MixamoBoneName, fallback: Vec3 = ZERO): Vec3 {
  return sample.bones[name] ?? fallback;
}

/**
 * Samples and blends a Mixamo-formatted mocap clip directly onto ActorPose.
 * When blendWeight < 1, mixes smoothly on top of procedural acting (hybrid control).
 */
export function applyMocapClip(
  basePose: ActorPose,
  clip: MocapClipData,
  localTimeSec: number,
  blendWeight = 1.0,
): ActorPose {
  if (!clip.frames.length || blendWeight <= 0) return basePose;
  const w = Math.max(0, Math.min(1, blendWeight));
  const fFloat = Math.max(0, localTimeSec * clip.fps) % Math.max(1, clip.frames.length);
  const f0 = Math.floor(fFloat);
  const f1 = (f0 + 1) % clip.frames.length;
  const t = fFloat - f0;
  const s0 = clip.frames[f0];
  const s1 = clip.frames[f1];

  const mix = (name: MixamoBoneName, base: Vec3): Vec3 => {
    const target = lerpV3(getBone(s0, name, base), getBone(s1, name, base), t);
    return lerpV3(base, target, w);
  };

  return {
    ...basePose,
    hipsPos: lerpV3(basePose.hipsPos, lerpV3(s0.hipsPos ?? basePose.hipsPos, s1.hipsPos ?? basePose.hipsPos, t), w),
    hipsRot: mix('mixamorigHips', basePose.hipsRot),
    spineRot: mix('mixamorigSpine', basePose.spineRot),
    chestRot: mix('mixamorigSpine2', basePose.chestRot),
    headRot: mix('mixamorigHead', basePose.headRot),
    leftShoulderRot: mix('mixamorigLeftArm', basePose.leftShoulderRot),
    leftForearmRot: mix('mixamorigLeftForeArm', basePose.leftForearmRot),
    leftWristRot: mix('mixamorigLeftHand', basePose.leftWristRot),
    rightShoulderRot: mix('mixamorigRightArm', basePose.rightShoulderRot),
    rightForearmRot: mix('mixamorigRightForeArm', basePose.rightForearmRot),
    rightWristRot: mix('mixamorigRightHand', basePose.rightWristRot),
    leftHipRot: mix('mixamorigLeftUpLeg', basePose.leftHipRot),
    leftShinRot: mix('mixamorigLeftLeg', basePose.leftShinRot),
    rightHipRot: mix('mixamorigRightUpLeg', basePose.rightHipRot),
    rightShinRot: mix('mixamorigRightLeg', basePose.rightShinRot),
  };
}
