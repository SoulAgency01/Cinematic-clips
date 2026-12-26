import {ActorPose} from '../../engine/ChoreographyLibrary';
import {scratchVec3} from '../../combat/math/ScratchPool';

export type Vec3Tuple = [number, number, number];

export interface LookAtInput {
  actorId: string;
  actorPos: Vec3Tuple;
  actorRotY: number;
  actorScale: number;
  /** Target evaluator sampled at current and lagged frame offsets (frame, frame-2, frame-4). */
  getTargetAtFrame: (frame: number) => Vec3Tuple | null;
  rawFrame: number;
  weight?: number;
  /** Optional eye/head/chest lag frames (defaults: [0, 2, 4]). */
  lagFrames?: [number, number, number];
}

export interface ChainedLookAtResult {
  gazeOffset: [number, number];
  headYaw: number;
  headPitch: number;
  chestYaw: number;
  chestPitch: number;
  spineYaw: number;
}

const MAX_HEAD_YAW_RAD = (48 * Math.PI) / 180;
const MAX_HEAD_PITCH_RAD = (26 * Math.PI) / 180;
const MAX_CHEST_YAW_RAD = (16 * Math.PI) / 180;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Computes anatomical local yaw/pitch from an actor's torso orientation toward a world point.
 * Zero heap allocations via ScratchPool.
 */
function computeRelativeYawPitch(
  actorPos: Vec3Tuple,
  actorRotY: number,
  actorScale: number,
  target: Vec3Tuple,
  slotIdx: number,
): {yaw: number; pitch: number; active: boolean} {
  const eyeWorldY = actorPos[1] + 2.08 * Math.max(0.4, actorScale);
  const diff = scratchVec3(20 + slotIdx).set(
    target[0] - actorPos[0],
    target[1] - eyeWorldY,
    target[2] - actorPos[2],
  );
  const horiz = Math.hypot(diff.x, diff.z);
  if (horiz < 0.05 && Math.abs(diff.y) < 0.05) {
    return {yaw: 0, pitch: 0, active: false};
  }
  // Character forward (+Z) maps in world space to (sin(rotY), cos(rotY))
  const worldYawToTarget = Math.atan2(diff.x, diff.z);
  const relYaw = normalizeAngleRad(worldYawToTarget - actorRotY);
  // Three.js +X head pitch rotates +Z downward toward -Y -> negative X looks UP
  const relPitch = -Math.atan2(diff.y, Math.max(0.2, horiz));
  return {yaw: relYaw, pitch: relPitch, active: true};
}

/**
 * Deterministic hierarchical Gaze IK:
 * - Eyes: 0-frame lag (instant pupil dart + subtle deterministic 2-frame micro-saccade)
 * - Head: 2-frame lag (anatomically clamped +-48 deg yaw, +-26 deg pitch)
 * - Chest + Spine: 4-frame lag (25% follow-through twist for living organic turns)
 */
export function solveChainedLookAt(input: LookAtInput): ChainedLookAtResult {
  const weight = clamp(input.weight ?? 1, 0, 1);
  if (weight <= 0.001) {
    return {
      gazeOffset: [0, 0],
      headYaw: 0,
      headPitch: 0,
      chestYaw: 0,
      chestPitch: 0,
      spineYaw: 0,
    };
  }

  const [eyeLag, headLag, chestLag] = input.lagFrames ?? [0, 2, 4];
  const fEye = Math.max(0, input.rawFrame - eyeLag);
  const fHead = Math.max(0, input.rawFrame - headLag);
  const fChest = Math.max(0, input.rawFrame - chestLag);

  const tgtEye = input.getTargetAtFrame(fEye);
  const tgtHead = input.getTargetAtFrame(fHead) ?? tgtEye;
  const tgtChest = input.getTargetAtFrame(fChest) ?? tgtHead;

  const rEye = tgtEye
    ? computeRelativeYawPitch(input.actorPos, input.actorRotY, input.actorScale, tgtEye, 0)
    : {yaw: 0, pitch: 0, active: false};
  const rHead = tgtHead
    ? computeRelativeYawPitch(input.actorPos, input.actorRotY, input.actorScale, tgtHead, 1)
    : {yaw: 0, pitch: 0, active: false};
  const rChest = tgtChest
    ? computeRelativeYawPitch(input.actorPos, input.actorRotY, input.actorScale, tgtChest, 2)
    : {yaw: 0, pitch: 0, active: false};

  // Quantized 2-frame deterministic micro-saccade so pupils feel alive without jitter
  const saccadeBucket = Math.floor(input.rawFrame * 0.5);
  const microX = Math.sin(saccadeBucket * 0.37 + input.actorId.length * 1.9) * 0.055;
  const microY = Math.cos(saccadeBucket * 0.29 + input.actorId.length) * 0.04;

  // Compute eye lead relative to current head twist so eyes never double-add against head rotation
  const chestYaw = rChest.active
    ? clamp(rChest.yaw * 0.25 * weight, -MAX_CHEST_YAW_RAD, MAX_CHEST_YAW_RAD)
    : 0;
  const spineYaw = chestYaw * 0.45;
  const chestPitch = rChest.active ? clamp(rChest.pitch * 0.18 * weight, -0.14, 0.14) : 0;

  const headTotalYawTarget = rHead.active
    ? clamp(rHead.yaw * 0.78 * weight, -MAX_HEAD_YAW_RAD, MAX_HEAD_YAW_RAD)
    : 0;
  const headYaw = clamp(headTotalYawTarget - chestYaw * 0.65, -MAX_HEAD_YAW_RAD, MAX_HEAD_YAW_RAD);
  const headPitch = rHead.active
    ? clamp(rHead.pitch * 0.85 * weight - chestPitch * 0.5, -MAX_HEAD_PITCH_RAD, MAX_HEAD_PITCH_RAD)
    : 0;

  const residualEyeYaw = rEye.active ? clamp(rEye.yaw * weight - (headYaw + chestYaw), -0.9, 0.9) : 0;
  const residualEyePitch = rEye.active
    ? clamp(-(rEye.pitch * weight - (headPitch + chestPitch)), -0.6, 0.6)
    : 0;

  const gazeX = clamp(residualEyeYaw * 1.15 + microX, -0.82, 0.82);
  const gazeY = clamp(-residualEyePitch * 1.05 + microY, -0.58, 0.58);

  return {
    gazeOffset: [gazeX, gazeY],
    headYaw,
    headPitch,
    chestYaw,
    chestPitch,
    spineYaw,
  };
}

/**
 * Composes hierarchical Eye -> Head -> Chest gaze offsets smoothly onto any ActorPose.
 */
export function applyChainedLookAtToPose(
  pose: ActorPose,
  look: ChainedLookAtResult,
  blendWeight = 1,
): ActorPose {
  const w = clamp(blendWeight, 0, 1);
  if (w <= 0.001) return pose;

  return {
    ...pose,
    spineRot: {
      ...pose.spineRot,
      y: pose.spineRot.y + look.spineYaw * w,
    },
    chestRot: {
      x: pose.chestRot.x + look.chestPitch * w,
      y: pose.chestRot.y + look.chestYaw * w,
      z: pose.chestRot.z,
    },
    headRot: {
      x: clamp(pose.headRot.x + look.headPitch * w, -0.52, 0.52),
      y: clamp(pose.headRot.y + look.headYaw * w, -0.90, 0.90),
      z: pose.headRot.z,
    },
  };
}
