import {Vec3Tuple} from '../../combat/types';
import {scratchVec3} from '../../combat/math/ScratchPool';
import {clamp01, smoothstep} from '../../combat/math/CurveMath';
import {SpacingRule} from '../types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes reach-clamped shoulder pitch and forward torso lean so weapon-tip
 * strikes cleanly bridge 2.45m–2.95m duel spacing without arm hyper-extension
 * or chest-in-chest clipping.
 */
export function computeReachClampedShoulderTarget(
  attPos: Vec3Tuple,
  defPos: Vec3Tuple,
  weaponLen: number,
  armSpan: number,
  rule: SpacingRule,
): {
  shoulderPitch: number;
  torsoLeanForward: number;
  reachRatio: number;
} {
  const delta = scratchVec3(10).set(
    defPos[0] - attPos[0],
    defPos[1] - attPos[1],
    defPos[2] - attPos[2],
  );
  const horizDist = Math.hypot(delta.x, delta.z);

  const safeArm = Math.max(0.25, armSpan);
  const safeWeapon = Math.max(0.0, weaponLen);
  const lungeBuffer = Math.max(0.0, rule.lungeReachBuffer);
  const maxReachWithLunge = Math.max(0.35, safeArm + safeWeapon + lungeBuffer);

  // Clamped normalized demand ratio in [0, 1] across effective lunge envelope
  const reachRatio = clamp01(horizDist / maxReachWithLunge);

  // Progressive forward torso lean engages cleanly between 42% and 98% reach demand
  const leanDrive = smoothstep(0.42, 0.98, reachRatio);
  const torsoLeanForward = clamp(0.06 + leanDrive * 0.36, 0.04, 0.44);

  // Vertical aim compensation (positive elev aims higher => more negative ActorRig shoulder.x)
  const elevAngle = Math.atan2(delta.y, Math.max(0.35, horizDist));

  // In ActorRig, shoulderRot.x = -PI/2 points the arm straight along +Z;
  // compensate partially for forward chest lean so blade tip lands at opponent torso height
  const basePitch = -1.26 - reachRatio * 0.32;
  const shoulderPitch = clamp(
    basePitch - torsoLeanForward * 0.52 - elevAngle * 0.65,
    -2.20,
    -0.55,
  );

  return {
    shoulderPitch,
    torsoLeanForward,
    reachRatio,
  };
}
