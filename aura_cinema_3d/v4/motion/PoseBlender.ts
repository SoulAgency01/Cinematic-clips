import * as THREE from 'three';
import {ActorPose, Vec3} from '../../engine/ChoreographyLibrary';
import {scratchEuler, scratchQuat} from '../../combat/math/ScratchPool';

function clamp01(t: number): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

/**
 * Smooth C1 cubic-Hermite easing curve for liquid 0.18s-0.35s crossfades.
 */
export function cubicHermite01(t: number): number {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
}

/**
 * Computes normalized crossfade blend weight across a transition window.
 */
export function crossfadeWeight(
  rawFrame: number,
  startFrame: number,
  durationFrames: number,
  useCubicHermite = true,
): number {
  const span = Math.max(1, durationFrames);
  const t = clamp01((rawFrame - startFrame) / span);
  return useCubicHermite ? cubicHermite01(t) : t;
}

/**
 * Shortest-path quaternion slerp between two Euler bone rotations.
 * Explicitly negates qB when qA.dot(qB) < 0 so limbs NEVER spin backward 270 deg.
 * Uses pre-allocated ScratchPool slots (0..2) for zero per-frame heap allocations.
 */
export function blendEulerShortestPath(
  a: Vec3,
  b: Vec3,
  alpha: number,
  slotOffset = 0,
): Vec3 {
  const u = clamp01(alpha);
  if (u <= 0.0001) return {x: a.x, y: a.y, z: a.z};
  if (u >= 0.9999) return {x: b.x, y: b.y, z: b.z};

  const base = (slotOffset * 3) & 48;
  const eA = scratchEuler(base).set(a.x, a.y, a.z, 'XYZ');
  const eB = scratchEuler(base + 1).set(b.x, b.y, b.z, 'XYZ');
  const eOut = scratchEuler(base + 2);

  const qA = scratchQuat(base).setFromEuler(eA);
  const qB = scratchQuat(base + 1).setFromEuler(eB);

  // Mandatory shortest-path hemisphere clamp
  if (qA.dot(qB) < 0) {
    qB.set(-qB.x, -qB.y, -qB.z, -qB.w);
  }

  const qOut = scratchQuat(base + 2).slerpQuaternions(qA, qB, u);
  eOut.setFromQuaternion(qOut, 'XYZ');
  return {x: eOut.x, y: eOut.y, z: eOut.z};
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

/**
 * Smoothly blends any two full ActorPoses using shortest-path quaternion slerp
 * on every skeletal bone channel (zero 270-degree flips, zero heap churn).
 */
export function blendPose(
  poseA: ActorPose,
  poseB: ActorPose,
  rawAlpha: number,
  useCubicHermite = true,
): ActorPose {
  const alpha = useCubicHermite ? cubicHermite01(rawAlpha) : clamp01(rawAlpha);
  if (alpha <= 0.0001) {
    return poseA;
  }
  if (alpha >= 0.9999) {
    return poseB;
  }

  const useBHand = alpha >= 0.45;
  return {
    hipsPos: lerpVec3(poseA.hipsPos, poseB.hipsPos, alpha),
    hipsRot: blendEulerShortestPath(poseA.hipsRot, poseB.hipsRot, alpha, 0),
    spineRot: blendEulerShortestPath(poseA.spineRot, poseB.spineRot, alpha, 1),
    chestRot: blendEulerShortestPath(poseA.chestRot, poseB.chestRot, alpha, 2),
    headRot: blendEulerShortestPath(poseA.headRot, poseB.headRot, alpha, 3),
    leftShoulderRot: blendEulerShortestPath(poseA.leftShoulderRot, poseB.leftShoulderRot, alpha, 4),
    leftForearmRot: blendEulerShortestPath(poseA.leftForearmRot, poseB.leftForearmRot, alpha, 5),
    leftWristRot: blendEulerShortestPath(poseA.leftWristRot, poseB.leftWristRot, alpha, 6),
    rightShoulderRot: blendEulerShortestPath(poseA.rightShoulderRot, poseB.rightShoulderRot, alpha, 7),
    rightForearmRot: blendEulerShortestPath(poseA.rightForearmRot, poseB.rightForearmRot, alpha, 8),
    rightWristRot: blendEulerShortestPath(poseA.rightWristRot, poseB.rightWristRot, alpha, 9),
    leftHandPose: useBHand ? poseB.leftHandPose ?? poseA.leftHandPose : poseA.leftHandPose ?? poseB.leftHandPose,
    rightHandPose: useBHand ? poseB.rightHandPose ?? poseA.rightHandPose : poseA.rightHandPose ?? poseB.rightHandPose,
    leftHipRot: blendEulerShortestPath(poseA.leftHipRot, poseB.leftHipRot, alpha, 10),
    leftShinRot: blendEulerShortestPath(poseA.leftShinRot, poseB.leftShinRot, alpha, 11),
    rightHipRot: blendEulerShortestPath(poseA.rightHipRot, poseB.rightHipRot, alpha, 12),
    rightShinRot: blendEulerShortestPath(poseA.rightShinRot, poseB.rightShinRot, alpha, 13),
    scarfSway: blendEulerShortestPath(poseA.scarfSway, poseB.scarfSway, alpha, 14),
  };
}

/**
 * Layers an expressive upper-body acting pose (hands behind back, talking gestures,
 * wave, two-handed prop hold, head tilt) cleanly over any locomotion lower body
 * without overwriting foot strides or hip weight shifts.
 */
export function layerUpperBodyPose(
  baseLowerBodyPose: ActorPose,
  upperOverlayPose: ActorPose,
  rawWeight = 1,
): ActorPose {
  const w = cubicHermite01(rawWeight);
  if (w <= 0.0001) return baseLowerBodyPose;

  return {
    ...baseLowerBodyPose,
    spineRot: blendEulerShortestPath(baseLowerBodyPose.spineRot, upperOverlayPose.spineRot, w * 0.65, 1),
    chestRot: blendEulerShortestPath(baseLowerBodyPose.chestRot, upperOverlayPose.chestRot, w, 2),
    headRot: blendEulerShortestPath(baseLowerBodyPose.headRot, upperOverlayPose.headRot, w, 3),
    leftShoulderRot: blendEulerShortestPath(
      baseLowerBodyPose.leftShoulderRot,
      upperOverlayPose.leftShoulderRot,
      w,
      4,
    ),
    leftForearmRot: blendEulerShortestPath(
      baseLowerBodyPose.leftForearmRot,
      upperOverlayPose.leftForearmRot,
      w,
      5,
    ),
    leftWristRot: blendEulerShortestPath(baseLowerBodyPose.leftWristRot, upperOverlayPose.leftWristRot, w, 6),
    rightShoulderRot: blendEulerShortestPath(
      baseLowerBodyPose.rightShoulderRot,
      upperOverlayPose.rightShoulderRot,
      w,
      7,
    ),
    rightForearmRot: blendEulerShortestPath(
      baseLowerBodyPose.rightForearmRot,
      upperOverlayPose.rightForearmRot,
      w,
      8,
    ),
    rightWristRot: blendEulerShortestPath(
      baseLowerBodyPose.rightWristRot,
      upperOverlayPose.rightWristRot,
      w,
      9,
    ),
    leftHandPose:
      w >= 0.45
        ? upperOverlayPose.leftHandPose ?? baseLowerBodyPose.leftHandPose
        : baseLowerBodyPose.leftHandPose,
    rightHandPose:
      w >= 0.45
        ? upperOverlayPose.rightHandPose ?? baseLowerBodyPose.rightHandPose
        : baseLowerBodyPose.rightHandPose,
  };
}
