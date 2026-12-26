import {ActorPose} from '../../engine/ChoreographyLibrary';
import {clamp01, lerp} from '../../combat/math/CurveMath';
import {solveFootPlant} from '../../combat/math/IKSolver';

const THIGH_LEN = 0.44;
const SHIN_TO_SOLE = 0.455;
const HIP_OFFSET_BELOW_ROOT = 0.06;
const REST_HIP_ANCHOR = 0.955; // 0.06 + 0.44 + 0.455
const REST_HIP_JOINT_Y = 0.94 - HIP_OFFSET_BELOW_ROOT; // 0.88m actual hip joint height at rest

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function legDrop(hipX: number, shinX: number): number {
  return HIP_OFFSET_BELOW_ROOT + THIGH_LEN * Math.cos(hipX) + SHIN_TO_SOLE * Math.cos(hipX + shinX);
}

/**
 * Enforces strict foot-plant contact at y = 0 for grounded legs (eliminating
 * floating/ice-skating drift) and tucks airborne legs with clean anatomical
 * knee bend so swinging feet never pierce the ground plane.
 */
export function applyStrictFootPlant(
  pose: ActorPose,
  groundedLeft: boolean,
  groundedRight: boolean,
  strideSwing: number,
): ActorPose {
  const swing = clamp(strideSwing, -1, 1);

  const leftHipRot = {...pose.leftHipRot};
  const leftShinRot = {...pose.leftShinRot};
  const rightHipRot = {...pose.rightHipRot};
  const rightShinRot = {...pose.rightShinRot};
  const hipsPos = {...pose.hipsPos};

  // Clamp anatomical knee flexion (knees bend backward only: shinRot.x >= 0.04)
  leftShinRot.x = clamp(leftShinRot.x, 0.04, 1.95);
  rightShinRot.x = clamp(rightShinRot.x, 0.04, 1.95);

  if (!groundedLeft && !groundedRight) {
    // Fully airborne pose: ensure clean readable knee tuck modulated by strideSwing
    const liftMag = Math.abs(swing);
    leftHipRot.x = clamp(leftHipRot.x - swing * 0.22 - 0.14 * liftMag, -1.35, 0.85);
    rightHipRot.x = clamp(rightHipRot.x + swing * 0.22 - 0.14 * liftMag, -1.35, 0.85);
    leftShinRot.x = clamp(Math.max(leftShinRot.x, 0.56 + liftMag * 0.34), 0.45, 1.85);
    rightShinRot.x = clamp(Math.max(rightShinRot.x, 0.56 + liftMag * 0.34), 0.45, 1.85);
    hipsPos.y = clamp(hipsPos.y, -0.35, 0.02);

    return {
      ...pose,
      hipsPos,
      leftHipRot,
      leftShinRot,
      rightHipRot,
      rightShinRot,
    };
  }

  // Lift airborne leg when only one foot is planted
  if (!groundedLeft) {
    const tuck = clamp01(0.45 + Math.max(0, -swing) * 0.45 + Math.abs(swing) * 0.2);
    leftHipRot.x = clamp(Math.min(leftHipRot.x, lerp(-0.38, -0.86, tuck)), -1.35, 0.75);
    leftShinRot.x = clamp(Math.max(leftShinRot.x, lerp(0.76, 1.32, tuck)), 0.65, 1.85);
  }

  if (!groundedRight) {
    const tuck = clamp01(0.45 + Math.max(0, swing) * 0.45 + Math.abs(swing) * 0.2);
    rightHipRot.x = clamp(Math.min(rightHipRot.x, lerp(-0.38, -0.86, tuck)), -1.35, 0.75);
    rightShinRot.x = clamp(Math.max(rightShinRot.x, lerp(0.76, 1.32, tuck)), 0.65, 1.85);
  }

  const dropL = legDrop(leftHipRot.x, leftShinRot.x);
  const dropR = legDrop(rightHipRot.x, rightShinRot.x);

  const groundedDrop =
    groundedLeft && groundedRight
      ? Math.max(dropL, dropR)
      : groundedLeft
        ? dropL
        : dropR;

  // Guarantee airborne leg clears ground plane cleanly by at least 6cm
  if (!groundedLeft && dropL > groundedDrop - 0.06) {
    leftHipRot.x = clamp(leftHipRot.x - 0.28, -1.35, 0.55);
    leftShinRot.x = clamp(Math.max(leftShinRot.x, 1.18), 0.75, 1.88);
  }
  if (!groundedRight && dropR > groundedDrop - 0.06) {
    rightHipRot.x = clamp(rightHipRot.x - 0.28, -1.35, 0.55);
    rightShinRot.x = clamp(Math.max(rightShinRot.x, 1.18), 0.75, 1.88);
  }

  // Pin lowest grounded boot sole squarely at y = 0
  let resolvedHipOffsetY = groundedDrop - REST_HIP_ANCHOR;

  // Cross-check maximum leg span via solveFootPlant so hips never float above grounded reach
  const worldHipJointY = REST_HIP_JOINT_Y + resolvedHipOffsetY;
  const plant = solveFootPlant(worldHipJointY, 0, THIGH_LEN, SHIN_TO_SOLE, true);
  if (plant.clamped && plant.hipAdjustmentY < 0) {
    resolvedHipOffsetY += plant.hipAdjustmentY;
  }

  hipsPos.y = clamp(resolvedHipOffsetY, -0.58, 0.0);

  return {
    ...pose,
    hipsPos,
    leftHipRot,
    leftShinRot,
    rightHipRot,
    rightShinRot,
  };
}
