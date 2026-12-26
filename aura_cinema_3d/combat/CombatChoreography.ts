import {ActorPose, Vec3} from '../engine/ChoreographyLibrary';
import {CharacterDNA} from '../engine/types/characterDNA';
import {CombatActorFrameState, Vec3Tuple, WeaponId} from './types';
import {clamp01, cubicBezier, dashBurstCurve, lerp, windupFastSnapHold} from './math/CurveMath';
import {DEFAULT_SPACING_RULE} from '../v3/types';
import {applyStrictFootPlant} from '../v3/kinematics/FootPlantLock';
import {computeReachClampedShoulderTarget} from '../v3/kinematics/ReachClampIK';
import {
  anticipationSnapHold,
  slowRiseSurge,
  splitCutBlitzCurve,
} from '../v3/kinematics/PacingRhythm';

export interface CombatPoseResult {
  pose: ActorPose;
  slashArcPhase?: number;
  slashAngleDeg?: number;
  groundedLeft: boolean;
  groundedRight: boolean;
  bodyOffset: Vec3Tuple;
  bodyRotYOffset: number;
}

export function getWeaponDrawState(state: CombatActorFrameState): {
  drawProgress: number;
  isInHand: boolean;
  isInHolster: boolean;
} {
  if (state.weapon === 'unarmed') {
    return {drawProgress: 0, isInHand: false, isInHolster: false};
  }
  const drawProgress = clamp01(state.weaponDrawProgress);
  const isInHand =
    state.weaponState === 'wielded' ||
    ((state.weaponState === 'drawing' || state.weaponState === 'sheathing') && drawProgress >= 0.32);
  const isInHolster = !isInHand;
  return {drawProgress, isInHand, isInHolster};
}

function v(x: number, y: number, z: number): Vec3 {
  return {x, y, z};
}

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
  };
}

function computeGroundedHipY(leftHipX: number, leftShinX: number, rightHipX: number, rightShinX: number): number {
  const legDrop = (hx: number, sx: number) => 0.06 + 0.44 * Math.cos(hx) + 0.455 * Math.cos(hx + sx);
  return Math.max(legDrop(leftHipX, leftShinX), legDrop(rightHipX, rightShinX)) - 0.955;
}

function makeBaseCombatPose(t: number, isArmed: boolean, isTwoHanded: boolean, seed: number): ActorPose {
  const breathe = Math.sin(t * 2.8 + seed) * 0.025;
  const pose: ActorPose = {
    hipsPos: v(0, 0, 0),
    hipsRot: v(0, 0.22, 0),
    spineRot: v(0.08 + breathe * 0.5, -0.08, 0),
    chestRot: v(0.06 + breathe * 0.6, -0.14, 0),
    headRot: v(-0.08 - breathe * 0.35, 0.02, 0),
    leftShoulderRot: v(-0.55, 0.14, -0.24),
    leftForearmRot: v(-1.12, 0, 0),
    leftWristRot: v(0.25, 0, 0),
    rightShoulderRot: v(-0.48, -0.12, 0.26),
    rightForearmRot: v(-0.98, 0, 0),
    rightWristRot: v(0.95, -0.12, 0),
    leftHandPose: isTwoHanded && isArmed ? 'sword_grip' : 'fist_brace',
    rightHandPose: isArmed ? 'sword_grip' : 'fist_brace',
    leftHipRot: v(-0.32, 0, -0.12),
    leftShinRot: v(0.46, 0, 0),
    rightHipRot: v(0.24, 0, 0.12),
    rightShinRot: v(0.32, 0, 0),
    scarfSway: v(0.16 + Math.sin(t * 3.4 + seed) * 0.06, 0, Math.cos(t * 2.2 + seed) * 0.05),
  };
  pose.hipsPos.y = computeGroundedHipY(
    pose.leftHipRot.x,
    pose.leftShinRot.x,
    pose.rightHipRot.x,
    pose.rightShinRot.x,
  );
  return pose;
}

function deterministicSeedFromId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 997;
  }
  return hash * 0.017;
}

function estimateWeaponReachLen(weapon: WeaponId): number {
  switch (weapon) {
    case 'royal_greatsword':
    case 'abyssal_cleaver':
      return 1.95;
    case 'iron_spear':
      return 1.85;
    case 'katana_azure':
    case 'celestial_jian':
      return 1.55;
    case 'energy_gauntlets':
      return 0.26;
    case 'unarmed':
    default:
      return 0.14;
  }
}

function evalMoveInternal(
  state: CombatActorFrameState,
  dna: CharacterDNA,
  pRaw: number,
  t: number,
): CombatPoseResult {
  const p = clamp01(pRaw);
  const seed = deterministicSeedFromId(state.id);
  const isArmed = state.weapon !== 'unarmed' && state.weapon !== 'energy_gauntlets';
  const isTwoHanded =
    state.weapon === 'royal_greatsword' ||
    state.weapon === 'abyssal_cleaver' ||
    state.weapon === 'iron_spear';
  const scale = dna.scale;
  const pose = makeBaseCombatPose(t, isArmed, isTwoHanded, seed);

  let slashArcPhase: number | undefined;
  let slashAngleDeg: number | undefined;
  let groundedLeft = true;
  let groundedRight = true;
  let strideSwing = 0;
  const bodyOffset: Vec3Tuple = [0, 0, 0];
  let bodyRotYOffset = 0;

  switch (state.move) {
    case 'idle_combat_stance': {
      const sway = Math.sin(t * 2.6 + seed) * 0.04;
      pose.chestRot.y = -0.18 + sway;
      pose.hipsRot.y = 0.24;
      pose.headRot.y = -0.06 - sway * 0.5;
      if (isArmed) {
        // Right blade poised diagonally forward-side ready to snap
        pose.rightShoulderRot = v(-0.78 + sway * 0.4, 0.26, 0.34);
        pose.rightForearmRot = v(-0.56, 0, 0);
        pose.rightWristRot = v(1.16, -0.34, 0.22);
        pose.leftShoulderRot = v(-0.62, -0.18, isTwoHanded ? 0.34 : -0.28);
        pose.leftForearmRot = v(-1.05, 0, 0);
      } else {
        // Boxing guard high near cheekbones
        pose.leftShoulderRot = v(-1.08, 0.16, -0.14);
        pose.leftForearmRot = v(-1.38, 0, 0);
        pose.rightShoulderRot = v(-0.98, -0.18, 0.18);
        pose.rightForearmRot = v(-1.44, 0, 0);
      }
      pose.scarfSway = v(0.22 + Math.sin(t * 3.8 + seed) * 0.09, 0.05, Math.cos(t * 2.9 + seed) * 0.06);
      break;
    }

    case 'punch_3hit_combo': {
      if (p < 0.32) {
        // Hit 1: Crisp Left Jab
        const k = windupFastSnapHold(p / 0.32);
        pose.hipsRot.y = lerp(0.18, -0.26, k);
        pose.chestRot.y = lerp(0.22, -0.38, k);
        pose.chestRot.x = lerp(0.04, 0.22, k);
        pose.leftShoulderRot = lerpVec(v(-0.72, 0.15, -0.22), v(-1.54, 0.08, 0.06), k);
        pose.leftForearmRot.x = lerp(-1.32, -0.05, k);
        pose.rightShoulderRot = lerpVec(v(-0.82, -0.2, 0.25), v(-0.62, -0.2, 0.22), k);
        pose.rightForearmRot.x = -1.42;
        pose.leftHipRot.x = lerp(-0.32, -0.48, k);
        pose.leftShinRot.x = lerp(0.42, 0.56, k);
        pose.rightHipRot.x = lerp(0.26, 0.42, k);
        pose.rightShinRot.x = lerp(0.28, 0.18, k);
        bodyOffset[2] = k * 0.16 * scale;
        slashArcPhase = k;
        slashAngleDeg = 8;
      } else if (p < 0.65) {
        // Hit 2: Explosive Right Cross with full torso whip
        const k = windupFastSnapHold((p - 0.32) / 0.33);
        pose.hipsRot.y = lerp(-0.28, 0.36, k);
        pose.spineRot.y = lerp(-0.18, 0.24, k);
        pose.chestRot.y = lerp(-0.42, 0.48, k);
        pose.chestRot.x = lerp(0.08, 0.28, k);
        pose.rightShoulderRot = lerpVec(v(-0.25, -0.35, 0.52), v(-1.56, -0.08, -0.04), k);
        pose.rightForearmRot.x = lerp(-1.18, -0.04, k);
        pose.leftShoulderRot = lerpVec(v(-1.42, 0.1, 0), v(-0.45, 0.22, -0.36), k);
        pose.leftForearmRot.x = lerp(-0.18, -1.25, k);
        pose.leftHipRot.x = lerp(-0.46, -0.58, k);
        pose.leftShinRot.x = 0.62;
        pose.rightHipRot.x = 0.46;
        pose.rightShinRot.x = 0.14;
        bodyOffset[2] = (0.16 + k * 0.24) * scale;
        slashArcPhase = k;
        slashAngleDeg = -6;
      } else {
        // Hit 3: Surging Right Hook Haymaker Finisher
        const k = windupFastSnapHold((p - 0.65) / 0.35);
        pose.hipsRot.y = lerp(0.46, -0.44, k);
        pose.spineRot.y = lerp(0.32, -0.30, k);
        pose.chestRot.y = lerp(0.55, -0.52, k);
        pose.chestRot.x = lerp(0.05, 0.32, k);
        pose.headRot.y = lerp(-0.24, 0.32, k);
        pose.rightShoulderRot = lerpVec(v(-1.12, -0.95, 0.85), v(-1.48, 0.82, 0.42), k);
        pose.rightForearmRot.x = lerp(-0.85, -0.68, k);
        pose.leftShoulderRot = v(0.28, 0.18, -0.42);
        pose.leftForearmRot.x = -1.08;
        pose.leftHipRot.x = -0.62;
        pose.leftShinRot.x = 0.66;
        pose.rightHipRot.x = 0.52;
        pose.rightShinRot.x = 0.12;
        bodyOffset[2] = (0.40 + k * 0.18) * scale;
        slashArcPhase = k;
        slashAngleDeg = 18;
      }
      pose.scarfSway = v(0.65, 0.15 * Math.sin(p * Math.PI * 6), -0.22);
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'uppercut_launch': {
      if (p < 0.42) {
        const c = cubicBezier(p / 0.42, 0.4, 0.0, 0.25, 1.0);
        pose.hipsRot.y = lerp(0.15, 0.48, c);
        pose.chestRot.y = lerp(0.0, 0.42, c);
        pose.chestRot.x = lerp(0.08, 0.44, c);
        pose.leftHipRot.x = lerp(-0.34, -0.92, c);
        pose.leftShinRot.x = lerp(0.46, 1.48, c);
        pose.rightHipRot.x = lerp(0.26, -0.45, c);
        pose.rightShinRot.x = lerp(0.32, 1.18, c);
        pose.rightShoulderRot = lerpVec(v(-0.4, 0, 0.3), v(0.55, 0.22, 0.44), c);
        pose.rightForearmRot.x = lerp(-0.8, -1.25, c);
        pose.leftShoulderRot = v(-0.72, 0.15, -0.32);
        pose.hipsPos.y = computeGroundedHipY(
          pose.leftHipRot.x,
          pose.leftShinRot.x,
          pose.rightHipRot.x,
          pose.rightShinRot.x,
        );
      } else {
        const k = windupFastSnapHold((p - 0.42) / 0.58);
        const hop = Math.sin(clamp01((p - 0.42) / 0.42) * Math.PI) * 0.52 * scale;
        groundedLeft = hop < 0.08;
        groundedRight = hop < 0.04;
        bodyOffset[1] = hop;
        pose.hipsRot.y = lerp(0.48, -0.38, k);
        pose.chestRot.y = lerp(0.42, -0.44, k);
        pose.chestRot.x = lerp(0.44, -0.26, k);
        pose.headRot.x = lerp(0.15, -0.30, k);
        pose.rightShoulderRot = lerpVec(v(0.55, 0.22, 0.44), v(-2.68, -0.14, 0.14), k);
        pose.rightForearmRot.x = lerp(-1.25, -0.42, k);
        pose.leftShoulderRot = lerpVec(v(-0.72, 0.15, -0.32), v(0.42, 0.12, -0.38), k);
        pose.leftForearmRot.x = -0.68;
        pose.leftHipRot.x = lerp(-0.92, -0.12, k);
        pose.leftShinRot.x = lerp(1.48, 0.24, k);
        pose.rightHipRot.x = lerp(-0.45, -0.68, k);
        pose.rightShinRot.x = lerp(1.18, 0.85, k);
        pose.hipsPos.y = hop > 0.08 ? 0 : computeGroundedHipY(
          pose.leftHipRot.x,
          pose.leftShinRot.x,
          pose.rightHipRot.x,
          pose.rightShinRot.x,
        );
        slashArcPhase = k;
        slashAngleDeg = 92;
      }
      pose.scarfSway = v(0.45, 0.18, 0.28);
      break;
    }

    case 'sword_m1_4hit': {
      // 4 distinct alternating blade arcs: Diag Down -> Low Rise -> Horizontal Cross -> Overhead Cleave!
      const seg = p < 0.24 ? 0 : p < 0.48 ? 1 : p < 0.73 ? 2 : 3;
      const segP =
        seg === 0
          ? p / 0.24
          : seg === 1
            ? (p - 0.24) / 0.24
            : seg === 2
              ? (p - 0.48) / 0.25
              : (p - 0.73) / 0.27;
      const k = windupFastSnapHold(segP);

      if (seg === 0) {
        // Arc 1: High-Right -> Low-Left diagonal slash
        pose.hipsRot.y = lerp(0.38, -0.34, k);
        pose.chestRot.y = lerp(0.46, -0.44, k);
        pose.chestRot.x = lerp(-0.10, 0.26, k);
        pose.rightShoulderRot = lerpVec(v(-2.22, -0.38, 0.72), v(-0.72, 0.66, -0.38), k);
        pose.rightForearmRot.x = lerp(-0.56, -0.14, k);
        pose.rightWristRot = lerpVec(v(0.85, -0.25, 0.48), v(1.42, 0.28, -0.58), k);
        pose.leftShoulderRot = lerpVec(v(-0.85, 0.12, -0.25), v(0.24, 0.12, -0.38), k);
        pose.leftForearmRot.x = -0.82;
        pose.leftHipRot.x = -0.44;
        pose.leftShinRot.x = 0.56;
        pose.rightHipRot.x = 0.34;
        pose.rightShinRot.x = 0.26;
        bodyOffset[2] = k * 0.22 * scale;
        slashAngleDeg = -38;
      } else if (seg === 1) {
        // Arc 2: Low-Left -> High-Right rising reverse slash
        pose.hipsRot.y = lerp(-0.36, 0.38, k);
        pose.chestRot.y = lerp(-0.46, 0.46, k);
        pose.chestRot.x = lerp(0.24, -0.12, k);
        pose.rightShoulderRot = lerpVec(v(-0.58, 0.72, -0.42), v(-2.12, -0.45, 0.78), k);
        pose.rightForearmRot.x = lerp(-0.32, -0.16, k);
        pose.rightWristRot = lerpVec(v(1.38, 0.35, -0.62), v(0.92, -0.32, 0.75), k);
        pose.leftShoulderRot = lerpVec(v(-0.62, -0.18, -0.32), v(-1.12, 0.22, -0.48), k);
        pose.leftHipRot.x = -0.52;
        pose.leftShinRot.x = 0.62;
        pose.rightHipRot.x = 0.42;
        pose.rightShinRot.x = 0.20;
        bodyOffset[2] = (0.22 + k * 0.16) * scale;
        slashAngleDeg = 144;
      } else if (seg === 2) {
        // Arc 3: Wide horizontal cross-body right-to-left cleave
        pose.hipsRot.y = lerp(0.52, -0.52, k);
        pose.spineRot.y = lerp(0.28, -0.26, k);
        pose.chestRot.y = lerp(0.56, -0.56, k);
        pose.chestRot.x = 0.18;
        pose.rightShoulderRot = lerpVec(v(-1.46, -0.88, 0.88), v(-1.48, 0.92, 0.24), k);
        pose.rightForearmRot.x = lerp(-0.34, -0.06, k);
        pose.rightWristRot = lerpVec(v(1.52, -0.45, 1.48), v(1.56, 0.42, -1.48), k);
        pose.leftShoulderRot = lerpVec(v(-0.88, 0.22, -0.42), v(0.32, 0.10, -0.52), k);
        pose.leftHipRot.x = -0.62;
        pose.leftShinRot.x = 0.68;
        pose.rightHipRot.x = 0.50;
        pose.rightShinRot.x = 0.18;
        bodyOffset[2] = (0.38 + k * 0.24) * scale;
        slashAngleDeg = 0;
      } else {
        // Arc 4: Devastating vertical overhead finisher cleave
        pose.hipsRot.y = lerp(0.08, -0.18, k);
        pose.chestRot.y = lerp(0.08, -0.22, k);
        pose.chestRot.x = lerp(-0.28, 0.36, k);
        pose.headRot.x = lerp(-0.18, -0.08, k);
        pose.rightShoulderRot = lerpVec(v(-2.88, 0.0, 0.16), v(-0.78, 0.18, -0.12), k);
        pose.rightForearmRot.x = lerp(-0.48, -0.08, k);
        pose.rightWristRot = lerpVec(v(0.55, 0.0, 0.0), v(1.62, 0.0, 0.0), k);
        if (isTwoHanded) {
          pose.leftShoulderRot = lerpVec(v(-2.72, 0.0, -0.14), v(-0.88, -0.18, 0.14), k);
          pose.leftForearmRot.x = lerp(-0.56, -0.14, k);
        } else {
          pose.leftShoulderRot = lerpVec(v(-1.45, 0.18, -0.22), v(0.45, 0.0, -0.42), k);
          pose.leftForearmRot.x = -0.65;
        }
        pose.leftHipRot.x = -0.68;
        pose.leftShinRot.x = 0.78;
        pose.rightHipRot.x = 0.54;
        pose.rightShinRot.x = 0.18;
        bodyOffset[2] = (0.62 + k * 0.16) * scale;
        slashAngleDeg = -88;
      }
      slashArcPhase = k;
      pose.scarfSway = v(0.72, 0.25 * (seg % 2 === 0 ? 1 : -1), 0.18);
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'sword_draw_slash': {
      if (p < 0.46) {
        // Low coiled iaido draw stance gripping left-hip hilt
        const c = cubicBezier(p / 0.46, 0.35, 0.0, 0.2, 1.0);
        pose.hipsRot.y = lerp(0.18, -0.58, c);
        pose.spineRot.y = lerp(0.0, -0.22, c);
        pose.chestRot.y = lerp(0.0, -0.34, c);
        pose.chestRot.x = lerp(0.08, 0.38, c);
        pose.headRot.y = lerp(0.0, 0.62, c);
        pose.headRot.x = lerp(0.0, -0.22, c);
        pose.rightShoulderRot = lerpVec(v(-0.48, 0, 0.26), v(-0.92, 0.72, -0.46), c);
        pose.rightForearmRot.x = lerp(-0.85, -1.05, c);
        pose.rightWristRot = v(0.85, 0.45, -1.32);
        pose.leftShoulderRot = lerpVec(v(-0.45, 0, -0.2), v(-0.62, 0.25, -0.36), c);
        pose.leftForearmRot.x = -0.92;
        pose.leftHipRot.x = lerp(-0.34, -0.84, c);
        pose.leftShinRot.x = lerp(0.46, 1.24, c);
        pose.rightHipRot.x = lerp(0.24, 0.48, c);
        pose.rightShinRot.x = lerp(0.32, 0.56, c);
        slashAngleDeg = -8;
      } else {
        // Explosive horizontal flash draw-cut
        const k = dashBurstCurve((p - 0.46) / 0.54);
        pose.hipsRot.y = lerp(-0.58, 0.46, k);
        pose.chestRot.y = lerp(-0.34, 0.56, k);
        pose.chestRot.x = lerp(0.38, 0.16, k);
        pose.headRot.y = lerp(0.62, -0.38, k);
        pose.rightShoulderRot = lerpVec(v(-0.92, 0.72, -0.46), v(-1.44, -0.88, 0.86), k);
        pose.rightForearmRot.x = lerp(-1.05, -0.04, k);
        pose.rightWristRot = lerpVec(v(1.22, 0.45, -1.42), v(1.52, -0.38, 1.44), k);
        pose.leftShoulderRot = v(0.18, -0.15, -0.42);
        pose.leftForearmRot.x = -0.52;
        pose.leftHipRot.x = lerp(-0.84, -0.62, k);
        pose.leftShinRot.x = lerp(1.24, 0.68, k);
        pose.rightHipRot.x = 0.54;
        pose.rightShinRot.x = 0.22;
        bodyOffset[2] = k * 0.45 * scale;
        slashArcPhase = k;
        slashAngleDeg = -8;
      }
      pose.scarfSway = v(0.76, -0.18, 0.24);
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'judgment_cut': {
      // Phase A: Low crouched iaido quick-draw (0..0.34)
      // Phase B: Blitz flash cut (0.34..0.52)
      // Phase C: Calm motionless aftermath silhouette (0.52..0.78)
      // Phase D: Stoic upright sheathe (0.78..1.0)
      if (p < 0.34) {
        const c = cubicBezier(p / 0.34, 0.25, 0.0, 0.2, 1.0);
        pose.hipsRot.y = lerp(0.0, -0.64, c);
        pose.spineRot.y = lerp(0.0, -0.26, c);
        pose.chestRot.y = lerp(0.0, -0.38, c);
        pose.chestRot.x = lerp(0.08, 0.46, c);
        pose.headRot.y = lerp(0.0, 0.72, c);
        pose.headRot.x = lerp(0.0, -0.28, c);
        pose.rightShoulderRot = lerpVec(v(-0.48, 0, 0.24), v(-0.96, 0.78, -0.44), c);
        pose.rightForearmRot.x = lerp(-0.85, -1.16, c);
        pose.rightWristRot = v(1.12, 0.42, -1.35);
        pose.leftShoulderRot = lerpVec(v(-0.55, 0, -0.25), v(-0.68, 0.30, -0.34), c);
        pose.leftForearmRot.x = -0.96;
        pose.leftHipRot.x = lerp(-0.32, -0.98, c);
        pose.leftShinRot.x = lerp(0.46, 1.56, c);
        pose.rightHipRot.x = lerp(0.24, 0.42, c);
        pose.rightShinRot.x = lerp(0.32, 0.88, c);
        pose.scarfSway = v(0.28, 0.08, 0.14);
      } else if (p < 0.52) {
        const k = dashBurstCurve((p - 0.34) / 0.18);
        pose.hipsRot.y = lerp(-0.64, 0.52, k);
        pose.chestRot.y = lerp(-0.38, 0.62, k);
        pose.chestRot.x = lerp(0.46, 0.18, k);
        pose.headRot.y = lerp(0.72, -0.42, k);
        pose.rightShoulderRot = lerpVec(v(-0.96, 0.78, -0.44), v(-1.50, -0.94, 0.90), k);
        pose.rightForearmRot.x = lerp(-1.16, -0.02, k);
        pose.rightWristRot = lerpVec(v(1.22, 0.45, -1.42), v(1.56, -0.34, 1.48), k);
        pose.leftShoulderRot = v(0.22, -0.20, -0.46);
        pose.leftForearmRot.x = -0.45;
        pose.leftHipRot.x = lerp(-0.98, -0.58, k);
        pose.leftShinRot.x = lerp(1.56, 0.64, k);
        pose.rightHipRot.x = 0.58;
        pose.rightShinRot.x = 0.16;
        bodyOffset[2] = k * 0.55 * scale;
        slashArcPhase = k;
        slashAngleDeg = 12;
        pose.scarfSway = v(1.05, -0.28, 0.36);
      } else if (p < 0.78) {
        // Motionless cold silhouette while space slices shatter behind opponent
        pose.hipsRot.y = 0.42;
        pose.chestRot.y = 0.48;
        pose.chestRot.x = 0.10;
        pose.headRot.y = -0.48;
        pose.headRot.x = 0.08;
        pose.rightShoulderRot = v(-0.42, -0.78, 0.88);
        pose.rightForearmRot.x = -0.18;
        pose.rightWristRot = v(1.22, -0.35, 0.92);
        pose.leftShoulderRot = v(0.18, 0.0, -0.28);
        pose.leftForearmRot.x = -0.42;
        pose.leftHipRot.x = -0.44;
        pose.leftShinRot.x = 0.48;
        pose.rightHipRot.x = 0.38;
        pose.rightShinRot.x = 0.18;
        bodyOffset[2] = 0.55 * scale;
        pose.scarfSway = v(0.42 + Math.sin(t * 2.5) * 0.06, -0.12, 0.18);
      } else {
        // Stoic slow return to standing sheathe ("It is done.")
        const s = cubicBezier((p - 0.78) / 0.22, 0.35, 0.0, 0.25, 1.0);
        pose.hipsRot.y = lerp(0.42, -0.16, s);
        pose.chestRot.y = lerp(0.48, -0.18, s);
        pose.chestRot.x = lerp(0.10, 0.04, s);
        pose.headRot.y = lerp(-0.48, 0.22, s);
        pose.headRot.x = lerp(0.08, 0.10, s);
        pose.rightShoulderRot = lerpVec(v(-0.42, -0.78, 0.88), v(-0.88, 0.68, -0.38), s);
        pose.rightForearmRot.x = lerp(-0.18, -1.02, s);
        pose.rightWristRot = lerpVec(v(1.22, -0.35, 0.92), v(0.95, 0.38, -1.2), s);
        pose.leftShoulderRot = lerpVec(v(0.18, 0, -0.28), v(-0.56, 0.22, -0.28), s);
        pose.leftForearmRot.x = lerp(-0.42, -0.88, s);
        pose.leftHipRot.x = lerp(-0.44, -0.06, s);
        pose.leftShinRot.x = lerp(0.48, 0.08, s);
        pose.rightHipRot.x = lerp(0.38, 0.04, s);
        pose.rightShinRot.x = lerp(0.18, 0.06, s);
        bodyOffset[2] = 0.55 * scale;
        bodyRotYOffset = lerp(0, 0.38, s);
        pose.scarfSway = v(0.18, 0.06, 0.08);
      }
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'vortex_slash_360': {
      const spinPhase = clamp01((p - 0.14) / 0.68);
      const spinCurve = dashBurstCurve(spinPhase);
      bodyRotYOffset = spinCurve * Math.PI * 2 * 1.15;
      const wind = p < 0.14 ? p / 0.14 : 1.0;
      pose.chestRot.x = lerp(0.08, 0.24, wind);
      pose.rightShoulderRot = v(-1.50, -0.18, 0.96);
      pose.rightForearmRot.x = -0.04;
      pose.rightWristRot = v(1.56, 0.0, 1.52);
      pose.leftShoulderRot = v(-0.92, -0.35, -0.58);
      pose.leftForearmRot.x = -0.62;
      pose.leftHipRot.x = -0.58;
      pose.leftShinRot.x = 0.72;
      pose.rightHipRot.x = 0.42;
      pose.rightShinRot.x = 0.46;
      const hop = Math.sin(spinPhase * Math.PI) * 0.28 * scale;
      bodyOffset[1] = hop;
      groundedLeft = hop < 0.06;
      groundedRight = hop < 0.06;
      slashArcPhase = spinPhase;
      slashAngleDeg = 0;
      pose.scarfSway = v(1.15, 0.45, 0.55);
      pose.hipsPos.y = hop > 0.05 ? 0 : computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'dash_blitz': {
      const stride = Math.sin(t * 22.0 + seed);
      pose.hipsRot.y = stride * 0.18;
      pose.spineRot.x = 0.36;
      pose.chestRot.x = 0.32;
      pose.headRot.x = -0.44;
      if (isArmed) {
        pose.rightShoulderRot = v(0.86, 0.24, 0.42);
        pose.rightForearmRot.x = -0.18;
        pose.rightWristRot = v(-0.35, 0.12, 0.28);
      } else {
        pose.rightShoulderRot = v(0.75, 0, 0.38);
        pose.rightForearmRot.x = -0.25;
      }
      pose.leftShoulderRot = v(0.68, 0, -0.42);
      pose.leftForearmRot.x = -0.32;
      pose.leftHipRot.x = stride * 0.62 - 0.18;
      pose.leftShinRot.x = Math.max(0.18, -stride * 0.58 + 0.38);
      pose.rightHipRot.x = -stride * 0.62 - 0.18;
      pose.rightShinRot.x = Math.max(0.18, stride * 0.58 + 0.38);
      bodyOffset[1] = -0.06 * scale;
      groundedLeft = pose.leftHipRot.x > 0.05;
      groundedRight = pose.rightHipRot.x > 0.05;
      strideSwing = stride;
      pose.scarfSway = v(1.18, Math.sin(t * 26.0) * 0.18, Math.cos(t * 19.0) * 0.16);
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'guard_block': {
      const impact = Math.sin(clamp01(p * 3.0) * Math.PI) * 0.08;
      pose.hipsRot.y = 0.28;
      pose.chestRot.y = -0.22;
      pose.chestRot.x = -0.08 - impact;
      pose.headRot.x = 0.06;
      if (isArmed) {
        // Weapon raised diagonally straight across face/chest guarding incoming blow
        pose.rightShoulderRot = v(-1.26, 0.36, -0.18);
        pose.rightForearmRot.x = -0.82;
        pose.rightWristRot = v(0.45, -0.78, 0.72);
        pose.leftShoulderRot = v(-1.18, -0.24, 0.28);
        pose.leftForearmRot.x = -0.98;
      } else {
        // Tight X-block gauntlets in front of face
        pose.leftShoulderRot = v(-1.32, 0.22, -0.12);
        pose.leftForearmRot.x = -1.28;
        pose.rightShoulderRot = v(-1.32, -0.22, 0.12);
        pose.rightForearmRot.x = -1.28;
      }
      pose.leftHipRot.x = -0.54;
      pose.leftShinRot.x = 0.72;
      pose.rightHipRot.x = 0.44;
      pose.rightShinRot.x = 0.34;
      pose.scarfSway = v(0.55 + impact * 2.5, 0.08, -0.12);
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'parry_counter': {
      // Locked extended guard-clash diagonal -> explosive counter thrust snap!
      const lockKick = p < 0.68 ? Math.sin(clamp01(p / 0.25) * Math.PI) * 0.12 : 0;
      const counter = p >= 0.68 ? windupFastSnapHold((p - 0.68) / 0.32) : 0;
      pose.hipsRot.y = lerp(0.32, -0.34, counter);
      pose.chestRot.y = lerp(-0.24, 0.42, counter);
      pose.chestRot.x = lerp(-0.08 - lockKick, 0.24, counter);
      pose.headRot.y = lerp(0.18, -0.22, counter);
      // Extended forward diagonal steel clash position
      pose.rightShoulderRot = lerpVec(v(-1.42, 0.28, 0.12), v(-1.48, -0.22, 0.38), counter);
      pose.rightForearmRot.x = lerp(-0.32, -0.06, counter);
      pose.rightWristRot = lerpVec(v(0.76, -0.68, 0.85), v(1.52, 0.05, 0.28), counter);
      pose.leftShoulderRot = lerpVec(v(-1.12, -0.18, 0.24), v(0.28, 0.16, -0.44), counter);
      pose.leftForearmRot.x = lerp(-0.92, -0.62, counter);
      pose.leftHipRot.x = -0.58;
      pose.leftShinRot.x = 0.72;
      pose.rightHipRot.x = 0.50;
      pose.rightShinRot.x = 0.22;
      bodyOffset[2] = counter * 0.28 * scale;
      slashArcPhase = counter > 0 ? counter : clamp01(p * 1.6);
      slashAngleDeg = 42;
      pose.scarfSway = v(0.84 + lockKick * 2.0, 0.22, -0.24);
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'dodge_backstep': {
      const arc = Math.sin(p * Math.PI);
      bodyOffset[1] = arc * 0.42 * scale;
      groundedLeft = p < 0.18 || p > 0.84;
      groundedRight = p < 0.12 || p > 0.88;
      pose.chestRot.x = -0.24 * arc;
      pose.spineRot.x = -0.16 * arc;
      pose.headRot.x = 0.16 * arc;
      pose.leftShoulderRot = v(-0.78, 0.15, -0.48);
      pose.leftForearmRot.x = -0.64;
      pose.rightShoulderRot = v(-0.68, -0.18, 0.48);
      pose.rightForearmRot.x = -0.56;
      pose.leftHipRot.x = lerp(-0.28, -0.78, arc);
      pose.leftShinRot.x = lerp(0.36, 1.18, arc);
      pose.rightHipRot.x = lerp(0.24, 0.34, arc);
      pose.rightShinRot.x = lerp(0.32, 0.92, arc);
      pose.scarfSway = v(-0.62 * arc + 0.18, 0.08, 0.14);
      pose.hipsPos.y = groundedLeft ? computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      ) : 0;
      break;
    }

    case 'hit_stagger': {
      const whip = p < 0.22 ? dashBurstCurve(p / 0.22) : 1.0 - cubicBezier((p - 0.22) / 0.78, 0.3, 0.0, 0.4, 1.0) * 0.55;
      pose.spineRot.x = -0.34 * whip;
      pose.chestRot.x = -0.32 * whip;
      pose.chestRot.y = 0.28 * whip;
      pose.headRot.x = -0.38 * whip;
      pose.headRot.z = -0.18 * whip;
      pose.rightShoulderRot = v(-0.62 * whip, -0.38 * whip, 0.68 * whip);
      pose.rightForearmRot.x = -0.42;
      pose.leftShoulderRot = v(-0.84 * whip, 0.25 * whip, -0.62 * whip);
      pose.leftForearmRot.x = -0.55;
      pose.leftHipRot.x = -0.48;
      pose.leftShinRot.x = 0.44;
      pose.rightHipRot.x = 0.46;
      pose.rightShinRot.x = 0.34;
      pose.leftHandPose = 'open_gesture';
      pose.scarfSway = v(-0.88 * whip, 0.22, -0.18);
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'knockback_slide': {
      const tremor = Math.sin(t * 32.0 + seed) * 0.03;
      pose.spineRot.x = -0.22 + tremor;
      pose.chestRot.x = 0.16;
      pose.headRot.x = -0.14;
      // Low bracing boot-skid leaning away from opponent
      pose.leftHipRot.x = -0.82;
      pose.leftShinRot.x = 0.22;
      pose.rightHipRot.x = 0.48;
      pose.rightShinRot.x = 0.96;
      pose.rightShoulderRot = v(-0.96, -0.25, 0.56);
      pose.rightForearmRot.x = -0.46;
      pose.rightWristRot = v(0.95, 0, 0);
      pose.leftShoulderRot = v(-1.12, 0.16, -0.32);
      pose.leftForearmRot.x = -0.86;
      pose.scarfSway = v(1.24, Math.sin(t * 28.0) * 0.2, 0.22);
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'ground_slam': {
      if (p < 0.42) {
        // Heroic high leap raising weapon skyward overhead
        const lp = p / 0.42;
        const arc = Math.sin(lp * Math.PI * 0.5);
        bodyOffset[1] = Math.sin(lp * Math.PI * 0.5) * 1.65 * scale;
        groundedLeft = false;
        groundedRight = false;
        pose.chestRot.x = lerp(0.12, -0.34, arc);
        pose.headRot.x = lerp(0, 0.28, arc);
        pose.rightShoulderRot = lerpVec(v(-0.5, 0, 0.3), v(-2.96, 0, 0.14), arc);
        pose.rightForearmRot.x = lerp(-0.8, -0.42, arc);
        pose.rightWristRot = v(0.32, 0, 0);
        pose.leftShoulderRot = lerpVec(v(-0.5, 0, -0.3), v(-2.88, 0, -0.14), arc);
        pose.leftForearmRot.x = -0.45;
        pose.leftHipRot.x = lerp(-0.3, -0.68, arc);
        pose.leftShinRot.x = lerp(0.4, 1.24, arc);
        pose.rightHipRot.x = lerp(0.2, -0.38, arc);
        pose.rightShinRot.x = lerp(0.3, 1.04, arc);
        pose.hipsPos.y = 0;
        pose.scarfSway = v(-0.45, 0.12, 0.22);
      } else if (p < 0.64) {
        // Violent downward slam accelerating into ground impact!
        const slam = cubicBezier((p - 0.42) / 0.22, 0.72, 0.0, 0.96, 1.0);
        bodyOffset[1] = (1.0 - slam) * 1.65 * scale;
        groundedLeft = slam > 0.92;
        groundedRight = slam > 0.92;
        pose.chestRot.x = lerp(-0.34, 0.56, slam);
        pose.headRot.x = lerp(0.28, -0.26, slam);
        pose.rightShoulderRot = lerpVec(v(-2.96, 0, 0.14), v(-0.72, 0.08, -0.04), slam);
        pose.rightForearmRot.x = lerp(-0.42, -0.08, slam);
        pose.rightWristRot = lerpVec(v(0.32, 0, 0), v(1.92, 0, 0), slam);
        pose.leftShoulderRot = lerpVec(v(-2.88, 0, -0.14), v(-0.78, -0.12, 0.08), slam);
        pose.leftForearmRot.x = -0.12;
        pose.leftHipRot.x = lerp(-0.68, -1.04, slam);
        pose.leftShinRot.x = lerp(1.24, 1.56, slam);
        pose.rightHipRot.x = lerp(-0.38, 0.46, slam);
        pose.rightShinRot.x = lerp(1.04, 1.18, slam);
        slashArcPhase = slam;
        slashAngleDeg = -90;
        pose.hipsPos.y = slam > 0.9 ? computeGroundedHipY(
          pose.leftHipRot.x,
          pose.leftShinRot.x,
          pose.rightHipRot.x,
          pose.rightShinRot.x,
        ) : 0;
        pose.scarfSway = v(1.28, 0, 0.24);
      } else {
        // Crater kneeling impact lock + rising glare
        const rec = clamp01((p - 0.64) / 0.36);
        pose.chestRot.x = lerp(0.56, 0.36, rec);
        pose.headRot.x = lerp(-0.22, -0.34, rec);
        pose.rightShoulderRot = v(-0.72, 0.08, -0.04);
        pose.rightForearmRot.x = -0.08;
        pose.rightWristRot = v(1.92, 0, 0);
        pose.leftShoulderRot = v(-0.68, 0.14, -0.26);
        pose.leftForearmRot.x = -0.18;
        pose.leftHandPose = 'open_gesture';
        pose.leftHipRot.x = -1.04;
        pose.leftShinRot.x = 1.56;
        pose.rightHipRot.x = 0.46;
        pose.rightShinRot.x = 1.18;
        pose.hipsPos.y = computeGroundedHipY(
          pose.leftHipRot.x,
          pose.leftShinRot.x,
          pose.rightHipRot.x,
          pose.rightShinRot.x,
        );
        pose.scarfSway = v(0.88 - rec * 0.4, 0.12, 0.18);
      }
      break;
    }

    case 'power_up_charge': {
      const vibe = Math.sin(t * 42.0 + seed) * 0.025;
      if (p < 0.38) {
        const c = p / 0.38;
        pose.hipsRot.y = 0;
        pose.chestRot.x = lerp(0.08, 0.28, c) + vibe;
        pose.headRot.x = lerp(0, 0.12, c);
        pose.leftShoulderRot = v(-0.32, 0.18, -0.34);
        pose.leftForearmRot.x = -1.36;
        pose.rightShoulderRot = v(-0.32, -0.18, 0.34);
        pose.rightForearmRot.x = -1.36;
      } else {
        const burst = windupFastSnapHold((p - 0.38) / 0.62);
        pose.hipsRot.y = 0;
        pose.chestRot.x = lerp(0.28, -0.26, burst) + vibe;
        pose.headRot.x = lerp(0.12, -0.32, burst) + vibe;
        pose.leftShoulderRot = lerpVec(v(-0.32, 0.18, -0.34), v(0.24, 0.12, -0.78), burst);
        pose.leftForearmRot.x = lerp(-1.36, -0.45, burst);
        pose.rightShoulderRot = lerpVec(v(-0.32, -0.18, 0.34), v(0.24, -0.12, 0.78), burst);
        pose.rightForearmRot.x = lerp(-1.36, -0.45, burst);
      }
      pose.leftHipRot = v(-0.56, 0, -0.24);
      pose.leftShinRot.x = 0.86;
      pose.rightHipRot = v(-0.56, 0, 0.24);
      pose.rightShinRot.x = 0.86;
      pose.scarfSway = v(1.12 + Math.sin(t * 32.0) * 0.26, Math.cos(t * 24.0) * 0.18, 0.22);
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'beam_cast': {
      const vibe = Math.sin(t * 36.0 + seed) * 0.02;
      if (p < 0.38) {
        // Coiled charge cupped beside right hip
        const c = cubicBezier(p / 0.38, 0.3, 0, 0.2, 1);
        pose.hipsRot.y = lerp(0.22, 0.52, c);
        pose.chestRot.y = lerp(0, 0.58, c);
        pose.chestRot.x = 0.22;
        pose.headRot.y = lerp(0, -0.58, c);
        pose.rightShoulderRot = lerpVec(v(-0.4, 0, 0.25), v(0.18, -0.42, 0.42), c);
        pose.rightForearmRot.x = -1.25;
        pose.leftShoulderRot = lerpVec(v(-0.4, 0, -0.25), v(-0.48, 0.58, 0.28), c);
        pose.leftForearmRot.x = -1.18;
      } else {
        // Explosive twin-palm forward blast thrust!
        const k = dashBurstCurve((p - 0.38) / 0.22);
        pose.hipsRot.y = lerp(0.52, 0.0, k);
        pose.chestRot.y = lerp(0.58, 0.0, k);
        pose.chestRot.x = lerp(0.22, 0.28 + vibe, k);
        pose.headRot.y = lerp(-0.58, 0.0, k);
        pose.leftShoulderRot = lerpVec(v(-0.48, 0.58, 0.28), v(-1.52 + vibe, 0.14, 0.14), k);
        pose.leftForearmRot.x = lerp(-1.18, -0.06, k);
        pose.leftWristRot = v(1.48, 0, 0);
        pose.rightShoulderRot = lerpVec(v(0.18, -0.42, 0.42), v(-1.52 + vibe, -0.14, -0.14), k);
        pose.rightForearmRot.x = lerp(-1.25, -0.06, k);
        pose.rightWristRot = v(1.48, 0, 0);
      }
      pose.leftHandPose = 'open_gesture';
      pose.rightHandPose = isArmed ? 'sword_grip' : 'open_gesture';
      pose.leftHipRot = v(-0.62, 0, -0.18);
      pose.leftShinRot.x = 0.72;
      pose.rightHipRot = v(0.46, 0, 0.18);
      pose.rightShinRot.x = 0.26;
      pose.scarfSway = v(1.06 + Math.sin(t * 28.0) * 0.22, 0, 0.18);
      pose.hipsPos.y = computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'aura_unleash': {
      const rise = Math.sin(p * Math.PI);
      bodyOffset[1] = Math.max(0, rise - 0.18) * 0.44 * scale;
      groundedLeft = bodyOffset[1] < 0.05;
      groundedRight = bodyOffset[1] < 0.05;
      const open = windupFastSnapHold(clamp01(p * 1.45));
      pose.hipsRot.y = 0;
      pose.chestRot.x = lerp(0.18, -0.28, open);
      pose.headRot.x = lerp(0.16, p > 0.65 ? 0.12 : -0.34, open);
      pose.leftShoulderRot = lerpVec(v(-0.4, 0, -0.2), v(-2.12, -0.25, -0.82), open);
      pose.leftForearmRot.x = lerp(-1.1, -0.24, open);
      pose.rightShoulderRot = lerpVec(v(-0.4, 0, 0.2), v(-2.12, 0.25, 0.82), open);
      pose.rightForearmRot.x = lerp(-1.1, -0.24, open);
      pose.leftHandPose = 'open_gesture';
      pose.rightHandPose = isArmed ? 'sword_grip' : 'open_gesture';
      pose.leftHipRot = v(-0.22, 0, -0.14);
      pose.leftShinRot.x = 0.36;
      pose.rightHipRot = v(0.16, 0, 0.14);
      pose.rightShinRot.x = 0.28;
      pose.scarfSway = v(1.18 + Math.sin(t * 26.0) * 0.22, Math.cos(t * 18.0) * 0.16, 0.28);
      pose.hipsPos.y = bodyOffset[1] > 0.04 ? 0 : computeGroundedHipY(
        pose.leftHipRot.x,
        pose.leftShinRot.x,
        pose.rightHipRot.x,
        pose.rightShinRot.x,
      );
      break;
    }

    case 'grandmaster_awakening_rise': {
      // Fallen prone kneel/crouch (p < 0.25) -> sharp head snap up as azure light erupts (0.25..0.48)
      // -> controlled martial rise drawing blade cleanly into guard (0.48..1.0)
      if (p < 0.25) {
        const tremble = Math.sin(t * 18.0 + seed) * 0.015;
        pose.hipsRot.y = -0.18;
        pose.spineRot = v(0.44 + tremble, -0.06, 0);
        pose.chestRot = v(0.48 + tremble, -0.18, 0);
        pose.headRot = v(0.42, 0.08, 0);
        pose.leftShoulderRot = v(-0.82, 0.24, -0.32);
        pose.leftForearmRot.x = -0.42;
        pose.leftWristRot = v(0.22, 0, 0);
        pose.leftHandPose = 'open_gesture';
        pose.rightShoulderRot = v(-0.34, 0.38, 0.22);
        pose.rightForearmRot.x = -0.68;
        pose.rightWristRot = v(0.48, 0.15, -0.25);
        pose.leftHipRot = v(-1.18, 0, -0.14);
        pose.leftShinRot.x = 1.62;
        pose.rightHipRot = v(0.58, 0, 0.14);
        pose.rightShinRot.x = 1.32;
        pose.scarfSway = v(0.14, 0, 0.04);
      } else if (p < 0.48) {
        const snap = anticipationSnapHold((p - 0.25) / 0.23, 0.18, 0.32);
        pose.hipsRot.y = -0.18;
        pose.spineRot = v(lerp(0.44, 0.24, snap), -0.06, 0);
        pose.chestRot = v(lerp(0.48, 0.16, snap), -0.18, 0);
        pose.headRot = v(lerp(0.42, -0.18, snap), lerp(0.08, -0.04, snap), 0);
        pose.leftShoulderRot = lerpVec(v(-0.82, 0.24, -0.32), v(-0.58, 0.22, -0.28), snap);
        pose.leftForearmRot.x = lerp(-0.42, -0.96, snap);
        pose.leftHandPose = 'fist_brace';
        pose.rightShoulderRot = lerpVec(v(-0.34, 0.38, 0.22), v(-0.78, 0.54, -0.36), snap);
        pose.rightForearmRot.x = lerp(-0.68, -1.04, snap);
        pose.rightWristRot = lerpVec(v(0.48, 0.15, -0.25), v(0.86, 0.36, -0.96), snap);
        pose.leftHipRot = v(-1.18, 0, -0.14);
        pose.leftShinRot.x = 1.62;
        pose.rightHipRot = v(0.58, 0, 0.14);
        pose.rightShinRot.x = 1.32;
        pose.scarfSway = v(lerp(0.14, 1.18, snap), Math.sin(t * 28.0) * 0.16, 0.22);
      } else {
        const rise = slowRiseSurge((p - 0.48) / 0.52);
        pose.hipsRot.y = lerp(-0.18, 0.26, rise);
        pose.spineRot = v(lerp(0.24, 0.06, rise), lerp(-0.06, -0.08, rise), 0);
        pose.chestRot = v(lerp(0.16, 0.05, rise), lerp(-0.18, -0.20, rise), 0);
        pose.headRot = v(lerp(-0.18, -0.06, rise), lerp(-0.04, -0.04, rise), 0);
        pose.leftShoulderRot = lerpVec(
          v(-0.58, 0.22, -0.28),
          v(-0.76, -0.18, isTwoHanded ? 0.30 : -0.30),
          rise,
        );
        pose.leftForearmRot.x = lerp(-0.96, -1.08, rise);
        pose.leftHandPose = isTwoHanded ? 'sword_grip' : 'fist_brace';
        pose.rightShoulderRot = lerpVec(v(-0.78, 0.54, -0.36), v(-1.02, 0.24, 0.32), rise);
        pose.rightForearmRot.x = lerp(-1.04, -0.46, rise);
        pose.rightWristRot = lerpVec(v(0.86, 0.36, -0.96), v(1.32, -0.28, 0.24), rise);
        pose.leftHipRot = v(lerp(-1.18, -0.44, rise), 0, -0.14);
        pose.leftShinRot.x = lerp(1.62, 0.58, rise);
        pose.rightHipRot = v(lerp(0.58, 0.32, rise), 0, 0.14);
        pose.rightShinRot.x = lerp(1.32, 0.36, rise);
        if (p < 0.72) {
          slashArcPhase = clamp01((p - 0.48) / 0.24);
          slashAngleDeg = 18;
        }
        pose.scarfSway = v(lerp(1.18, 0.42, rise) + Math.sin(t * 14.0) * 0.08, 0.06, 0.14);
      }
      break;
    }

    case 'shadow_severing_step': {
      // Low explosive blitz sidestep -> sweeping 3-arc readable counter strike at full arm reach!
      const reach = computeReachClampedShoulderTarget(
        state.position,
        state.opponentPosition,
        estimateWeaponReachLen(state.weapon),
        0.78 * scale,
        DEFAULT_SPACING_RULE,
      );
      const rightX = Math.cos(state.rotationY);
      const rightZ = -Math.sin(state.rotationY);

      if (p < 0.24) {
        const step = splitCutBlitzCurve(p / 0.24);
        const lat = -Math.sin(step * Math.PI * 0.5) * 0.52 * scale;
        bodyOffset[0] = rightX * lat;
        bodyOffset[2] = rightZ * lat;
        pose.hipsRot.y = lerp(0.22, -0.58, step);
        pose.spineRot = v(lerp(0.08, 0.28, step), lerp(0, -0.22, step), 0);
        pose.chestRot = v(lerp(0.08, 0.34, step), lerp(-0.14, -0.56, step), 0);
        pose.headRot = v(-0.22, lerp(0, 0.52, step), 0);
        pose.rightShoulderRot = lerpVec(v(-0.56, 0.18, 0.26), v(-0.72, 0.85, -0.46), step);
        pose.rightForearmRot.x = lerp(-0.92, -0.96, step);
        pose.rightWristRot = v(1.12, 0.35, -0.98);
        pose.leftShoulderRot = lerpVec(v(-0.55, 0.14, -0.24), v(-0.78, 0.22, -0.48), step);
        pose.leftForearmRot.x = -0.84;
        pose.leftHipRot.x = lerp(-0.34, -0.82, step);
        pose.leftShinRot.x = lerp(0.46, 1.18, step);
        pose.rightHipRot.x = lerp(0.24, 0.52, step);
        pose.rightShinRot.x = lerp(0.32, 0.62, step);
        groundedRight = step < 0.30 || step > 0.88;
        strideSwing = step;
        pose.scarfSway = v(1.08, -0.24, 0.28);
      } else {
        const strikeP = (p - 0.24) / 0.76;
        const arcIdx = strikeP < 0.33 ? 0 : strikeP < 0.66 ? 1 : 2;
        const arcLocal =
          arcIdx === 0
            ? strikeP / 0.33
            : arcIdx === 1
              ? (strikeP - 0.33) / 0.33
              : (strikeP - 0.66) / 0.34;
        const k = anticipationSnapHold(arcLocal, 0.36, 0.16);
        const lat = lerp(-0.52, 0.14, strikeP) * scale;
        bodyOffset[0] = rightX * lat;
        bodyOffset[2] = rightZ * lat;

        const targetLean = Math.max(0.24, reach.torsoLeanForward);
        const extPitch = reach.shoulderPitch;

        if (arcIdx === 0) {
          // Arc 1: Explosive low-left to high-right rising sever
          pose.hipsRot.y = lerp(-0.58, 0.42, k);
          pose.chestRot.y = lerp(-0.56, 0.48, k);
          pose.chestRot.x = lerp(0.34, targetLean * 0.78, k);
          pose.rightShoulderRot = lerpVec(
            v(-0.72, 0.85, -0.46),
            v(extPitch - 0.22, -0.48, 0.74),
            k,
          );
          pose.rightForearmRot.x = lerp(-0.96, -0.04, k);
          pose.rightWristRot = lerpVec(v(1.12, 0.35, -0.98), v(1.42, -0.34, 0.76), k);
          slashAngleDeg = 148;
        } else if (arcIdx === 1) {
          // Arc 2: Whipping horizontal cross-slash at full arm reach
          pose.hipsRot.y = lerp(0.42, -0.52, k);
          pose.chestRot.y = lerp(0.48, -0.56, k);
          pose.chestRot.x = targetLean * 0.85;
          pose.rightShoulderRot = lerpVec(
            v(extPitch, -0.88, 0.84),
            v(extPitch, 0.88, 0.22),
            k,
          );
          pose.rightForearmRot.x = lerp(-0.32, -0.04, k);
          pose.rightWristRot = lerpVec(v(1.52, -0.42, 1.44), v(1.54, 0.40, -1.42), k);
          slashAngleDeg = 6;
        } else {
          // Arc 3: Full-reach diagonal finisher sever
          pose.hipsRot.y = lerp(-0.48, 0.44, k);
          pose.chestRot.y = lerp(-0.52, 0.52, k);
          pose.chestRot.x = lerp(0.08, targetLean, k);
          pose.rightShoulderRot = lerpVec(
            v(-2.22, 0.44, -0.62),
            v(extPitch + 0.24, -0.56, 0.42),
            k,
          );
          pose.rightForearmRot.x = lerp(-0.48, -0.04, k);
          pose.rightWristRot = lerpVec(v(0.88, 0.24, -0.42), v(1.56, -0.28, 0.54), k);
          slashAngleDeg = -34;
        }

        pose.leftShoulderRot = lerpVec(v(-0.82, 0.16, -0.34), v(0.28, -0.14, -0.46), k);
        pose.leftForearmRot.x = -0.56;
        pose.leftHipRot.x = -0.62;
        pose.leftShinRot.x = 0.72;
        pose.rightHipRot.x = 0.50;
        pose.rightShinRot.x = 0.22;
        slashArcPhase = clamp01(k);
        pose.scarfSway = v(0.95, (arcIdx % 2 === 0 ? 1 : -1) * 0.28, 0.24);
      }
      break;
    }

    case 'demon_sovereign_cataclysm': {
      // Towering two-handed overhead demon cleaver raise (bodyOffset[1] leap) -> devastating downward overhead cleave!
      const reach = computeReachClampedShoulderTarget(
        state.position,
        state.opponentPosition,
        estimateWeaponReachLen(state.weapon),
        0.82 * scale,
        DEFAULT_SPACING_RULE,
      );

      if (p < 0.22) {
        const coil = cubicBezier(p / 0.22, 0.35, 0, 0.25, 1);
        pose.hipsRot.y = lerp(0.16, 0.26, coil);
        pose.spineRot.x = lerp(0.08, 0.24, coil);
        pose.chestRot.x = lerp(0.06, 0.32, coil);
        pose.headRot.x = lerp(-0.06, -0.18, coil);
        pose.rightShoulderRot = lerpVec(v(-0.52, -0.12, 0.26), v(-1.12, -0.42, 0.50), coil);
        pose.rightForearmRot.x = lerp(-0.98, -0.82, coil);
        pose.leftShoulderRot = lerpVec(v(-0.55, 0.14, -0.24), v(-1.06, 0.34, -0.24), coil);
        pose.leftForearmRot.x = lerp(-1.12, -0.88, coil);
        pose.leftHipRot.x = lerp(-0.32, -0.68, coil);
        pose.leftShinRot.x = lerp(0.46, 1.02, coil);
        pose.rightHipRot.x = lerp(0.24, 0.48, coil);
        pose.rightShinRot.x = lerp(0.32, 0.78, coil);
        pose.scarfSway = v(0.45, 0.08, 0.14);
      } else if (p < 0.52) {
        const lp = (p - 0.22) / 0.30;
        const ascend = Math.sin(lp * Math.PI * 0.5);
        bodyOffset[1] = ascend * 1.85 * scale;
        groundedLeft = false;
        groundedRight = false;
        strideSwing = 0.45;
        pose.hipsRot.y = 0.14;
        pose.spineRot.x = lerp(0.24, -0.16, ascend);
        pose.chestRot.x = lerp(0.32, -0.42, ascend);
        pose.headRot.x = lerp(-0.18, 0.26, ascend);
        pose.rightShoulderRot = lerpVec(v(-1.12, -0.42, 0.50), v(-3.02, -0.06, 0.14), ascend);
        pose.rightForearmRot.x = lerp(-0.82, -0.32, ascend);
        pose.rightWristRot = lerpVec(v(0.85, 0, 0), v(0.28, 0, 0), ascend);
        pose.leftShoulderRot = lerpVec(v(-1.06, 0.34, -0.24), v(-2.96, 0.06, -0.14), ascend);
        pose.leftForearmRot.x = lerp(-0.88, -0.36, ascend);
        pose.leftHandPose = 'sword_grip';
        pose.leftHipRot.x = lerp(-0.68, -0.72, ascend);
        pose.leftShinRot.x = lerp(1.02, 1.28, ascend);
        pose.rightHipRot.x = lerp(0.48, -0.34, ascend);
        pose.rightShinRot.x = lerp(0.78, 1.06, ascend);
        pose.scarfSway = v(-0.55, 0.12, 0.24);
      } else if (p < 0.72) {
        const slam = cubicBezier((p - 0.52) / 0.20, 0.70, 0.0, 0.96, 1.0);
        bodyOffset[1] = (1.0 - slam) * 1.85 * scale;
        groundedLeft = slam > 0.92;
        groundedRight = slam > 0.92;
        strideSwing = slam > 0.92 ? 0 : 0.25;
        const endLean = Math.max(0.36, reach.torsoLeanForward);
        pose.spineRot.x = lerp(-0.16, 0.32, slam);
        pose.chestRot.x = lerp(-0.42, endLean + 0.14, slam);
        pose.headRot.x = lerp(0.26, -0.28, slam);
        pose.rightShoulderRot = lerpVec(v(-3.02, -0.06, 0.14), v(-0.82, 0.08, -0.06), slam);
        pose.rightForearmRot.x = lerp(-0.32, -0.05, slam);
        pose.rightWristRot = lerpVec(v(0.28, 0, 0), v(1.78, 0, 0), slam);
        pose.leftShoulderRot = lerpVec(v(-2.96, 0.06, -0.14), v(-0.86, -0.10, 0.08), slam);
        pose.leftForearmRot.x = lerp(-0.36, -0.08, slam);
        pose.leftHandPose = 'sword_grip';
        pose.leftHipRot.x = lerp(-0.72, -0.88, slam);
        pose.leftShinRot.x = lerp(1.28, 1.24, slam);
        pose.rightHipRot.x = lerp(-0.34, 0.54, slam);
        pose.rightShinRot.x = lerp(1.06, 0.88, slam);
        slashArcPhase = slam;
        slashAngleDeg = -90;
        pose.scarfSway = v(1.32, 0, 0.25);
      } else {
        const rec = clamp01((p - 0.72) / 0.28);
        pose.spineRot.x = lerp(0.32, 0.18, rec);
        pose.chestRot.x = lerp(Math.max(0.36, reach.torsoLeanForward) + 0.14, 0.26, rec);
        pose.headRot.x = lerp(-0.28, -0.22, rec);
        pose.rightShoulderRot = v(-0.82, 0.08, -0.06);
        pose.rightForearmRot.x = -0.08;
        pose.rightWristRot = v(1.78, 0, 0);
        pose.leftShoulderRot = v(-0.86, -0.10, 0.08);
        pose.leftForearmRot.x = -0.12;
        pose.leftHandPose = 'sword_grip';
        pose.leftHipRot.x = -0.88;
        pose.leftShinRot.x = 1.24;
        pose.rightHipRot.x = 0.54;
        pose.rightShinRot.x = 0.88;
        pose.scarfSway = v(lerp(1.32, 0.55, rec), Math.sin(t * 16.0) * 0.12, 0.18);
      }
      break;
    }

    case 'azure_sword_saint_unleash': {
      // Rooted solemn martial stance, blade held vertically/diagonally skyward
      // with free hand forming sword-seal fingers near chest while robes/scarf billow violently!
      const u = slowRiseSurge(p);
      pose.hipsRot.y = lerp(0.16, 0.28, u);
      pose.spineRot = v(lerp(0.10, -0.08, u), -0.06, 0);
      pose.chestRot = v(lerp(0.08, -0.14, u), lerp(-0.12, -0.26, u), 0);
      pose.headRot = v(lerp(0.06, -0.14, u), lerp(0.04, 0.18, u), 0);
      pose.rightShoulderRot = lerpVec(v(-0.85, 0.22, 0.28), v(-1.72, -0.28, 0.48), u);
      pose.rightForearmRot.x = lerp(-0.78, -0.44, u);
      pose.rightWristRot = lerpVec(v(0.45, 0, 0), v(0.08, -0.18, -0.22), u);
      pose.rightHandPose = isArmed ? 'sword_grip' : 'point_accuse';
      pose.leftShoulderRot = lerpVec(v(-0.62, 0.15, -0.22), v(-1.18, 0.62, 0.24), u);
      pose.leftForearmRot.x = lerp(-1.05, -1.42, u);
      pose.leftWristRot = lerpVec(v(0.20, 0, 0), v(-0.28, 0.15, 0.18), u);
      pose.leftHandPose = 'point_accuse';
      pose.leftHipRot = v(-0.46, 0, -0.18);
      pose.leftShinRot.x = 0.62;
      pose.rightHipRot = v(0.34, 0, 0.18);
      pose.rightShinRot.x = 0.42;
      pose.scarfSway = v(
        0.95 + clamp01(u) * 0.42 + Math.sin(t * 28.0 + seed) * 0.26,
        Math.cos(t * 21.0 + seed) * 0.22,
        0.34 + Math.sin(t * 17.0) * 0.14,
      );
      break;
    }

    case 'heaven_splitting_crescent': {
      // Deep compressed breath crouch -> explosive upward diagonal rising cleave (slashAngleDeg = 62)
      // cleanly intersecting an incoming beam!
      const reach = computeReachClampedShoulderTarget(
        state.position,
        state.opponentPosition,
        estimateWeaponReachLen(state.weapon),
        0.78 * scale,
        DEFAULT_SPACING_RULE,
      );

      if (p < 0.38) {
        const c = cubicBezier(p / 0.38, 0.36, 0.0, 0.22, 1.0);
        pose.hipsRot.y = lerp(0.22, -0.52, c);
        pose.spineRot.y = lerp(-0.08, -0.26, c);
        pose.chestRot.y = lerp(-0.14, -0.44, c);
        pose.chestRot.x = lerp(0.08, 0.44, c);
        pose.headRot = v(lerp(-0.08, -0.28, c), lerp(0.02, 0.48, c), 0);
        pose.rightShoulderRot = lerpVec(v(-0.48, -0.12, 0.26), v(-0.42, 0.82, -0.54), c);
        pose.rightForearmRot.x = lerp(-0.98, -0.52, c);
        pose.rightWristRot = lerpVec(v(0.95, 0, 0), v(1.38, 0.35, -0.78), c);
        pose.leftShoulderRot = lerpVec(v(-0.55, 0.14, -0.24), v(-0.52, 0.24, -0.44), c);
        pose.leftForearmRot.x = -0.86;
        pose.leftHipRot.x = lerp(-0.34, -0.96, c);
        pose.leftShinRot.x = lerp(0.46, 1.48, c);
        pose.rightHipRot.x = lerp(0.24, 0.48, c);
        pose.rightShinRot.x = lerp(0.32, 0.86, c);
        pose.scarfSway = v(0.48, 0.10, 0.16);
      } else {
        const k = anticipationSnapHold((p - 0.38) / 0.62, 0.14, 0.28);
        pose.hipsRot.y = lerp(-0.52, 0.48, k);
        pose.spineRot.y = lerp(-0.26, 0.28, k);
        pose.chestRot.y = lerp(-0.44, 0.52, k);
        pose.chestRot.x = lerp(0.44, Math.min(0.05, reach.torsoLeanForward * 0.25 - 0.14), k);
        pose.headRot = v(lerp(-0.28, -0.16, k), lerp(0.48, -0.34, k), 0);
        pose.rightShoulderRot = lerpVec(
          v(-0.42, 0.82, -0.54),
          v(Math.min(-1.92, reach.shoulderPitch - 0.42), -0.52, 0.78),
          k,
        );
        pose.rightForearmRot.x = lerp(-0.52, -0.05, k);
        pose.rightWristRot = lerpVec(v(1.38, 0.35, -0.78), v(1.18, -0.36, 0.68), k);
        pose.leftShoulderRot = lerpVec(v(-0.52, 0.24, -0.44), v(0.32, -0.18, -0.62), k);
        pose.leftForearmRot.x = lerp(-0.86, -0.35, k);
        pose.leftHandPose = 'open_gesture';
        pose.leftHipRot.x = lerp(-0.96, -0.48, k);
        pose.leftShinRot.x = lerp(1.48, 0.56, k);
        pose.rightHipRot.x = lerp(0.48, 0.44, k);
        pose.rightShinRot.x = lerp(0.86, 0.22, k);
        slashArcPhase = clamp01(k);
        slashAngleDeg = 62;
        pose.scarfSway = v(1.12, -0.24, 0.28);
      }
      break;
    }

    case 'nine_heavens_void_severance': {
      // Compressed iaido crouch (p < 0.24) -> lightning flash cut across target (0.24..0.52)
      // -> calm upright standing back-turned pose slowly bringing celestial_jian back toward left hip saya (0.52..1.0)!
      if (p < 0.24) {
        const c = cubicBezier(p / 0.24, 0.28, 0.0, 0.20, 1.0);
        pose.hipsRot.y = lerp(0.0, -0.62, c);
        pose.spineRot.y = lerp(0, -0.24, c);
        pose.chestRot.y = lerp(0, -0.36, c);
        pose.chestRot.x = lerp(0.08, 0.48, c);
        pose.headRot = v(lerp(0, -0.30, c), lerp(0, 0.68, c), 0);
        pose.rightShoulderRot = lerpVec(v(-0.48, 0, 0.24), v(-0.94, 0.76, -0.46), c);
        pose.rightForearmRot.x = lerp(-0.85, -1.18, c);
        pose.rightWristRot = v(1.14, 0.42, -1.36);
        pose.leftShoulderRot = lerpVec(v(-0.55, 0, -0.25), v(-0.68, 0.30, -0.34), c);
        pose.leftForearmRot.x = -0.96;
        pose.leftHipRot.x = lerp(-0.32, -0.96, c);
        pose.leftShinRot.x = lerp(0.46, 1.54, c);
        pose.rightHipRot.x = lerp(0.24, 0.44, c);
        pose.rightShinRot.x = lerp(0.32, 0.86, c);
        pose.scarfSway = v(0.28, 0.08, 0.14);
      } else if (p < 0.52) {
        const k = dashBurstCurve((p - 0.24) / 0.28);
        pose.hipsRot.y = lerp(-0.62, 0.54, k);
        pose.chestRot.y = lerp(-0.36, 0.64, k);
        pose.chestRot.x = lerp(0.48, 0.16, k);
        pose.headRot = v(lerp(-0.30, 0.04, k), lerp(0.68, -0.42, k), 0);
        pose.rightShoulderRot = lerpVec(v(-0.94, 0.76, -0.46), v(-1.50, -0.96, 0.92), k);
        pose.rightForearmRot.x = lerp(-1.18, -0.02, k);
        pose.rightWristRot = lerpVec(v(1.14, 0.42, -1.36), v(1.56, -0.34, 1.48), k);
        pose.leftShoulderRot = v(0.22, -0.20, -0.46);
        pose.leftForearmRot.x = -0.45;
        pose.leftHandPose = 'open_gesture';
        pose.leftHipRot.x = lerp(-0.96, -0.58, k);
        pose.leftShinRot.x = lerp(1.54, 0.62, k);
        pose.rightHipRot.x = 0.58;
        pose.rightShinRot.x = 0.16;
        slashArcPhase = k;
        slashAngleDeg = 10;
        pose.scarfSway = v(1.16, -0.28, 0.36);
      } else if (p < 0.64) {
        const u = cubicBezier((p - 0.52) / 0.12, 0.32, 0, 0.28, 1);
        pose.hipsRot.y = lerp(0.54, 0.42, u);
        pose.chestRot.y = lerp(0.64, 0.48, u);
        pose.chestRot.x = lerp(0.16, 0.12, u);
        pose.headRot = v(0.06, -0.48, 0);
        pose.rightShoulderRot = lerpVec(v(-1.50, -0.96, 0.92), v(-0.52, -0.82, 0.86), u);
        pose.rightForearmRot.x = lerp(-0.02, -0.14, u);
        pose.rightWristRot = lerpVec(v(1.56, -0.34, 1.48), v(1.22, -0.35, 0.92), u);
        pose.leftShoulderRot = v(0.18, 0, -0.28);
        pose.leftForearmRot.x = -0.42;
        pose.leftHipRot.x = lerp(-0.58, -0.14, u);
        pose.leftShinRot.x = lerp(0.62, 0.16, u);
        pose.rightHipRot.x = lerp(0.58, 0.12, u);
        pose.rightShinRot.x = lerp(0.16, 0.12, u);
        bodyRotYOffset = lerp(0, 0.35, u);
        pose.scarfSway = v(0.42 + Math.sin(t * 2.5) * 0.06, -0.12, 0.18);
      } else {
        const sheatheT = cubicBezier((p - 0.64) / 0.36, 0.32, 0.0, 0.25, 1.0);
        bodyRotYOffset = lerp(0.35, Math.PI * 0.94, clamp01(sheatheT * 1.35));
        pose.hipsRot.y = lerp(0.42, -0.14, sheatheT);
        pose.chestRot.y = lerp(0.48, -0.16, sheatheT);
        pose.chestRot.x = lerp(0.12, 0.03, sheatheT);
        pose.headRot = v(lerp(0.06, 0.08, sheatheT), lerp(-0.48, 0.24, sheatheT), 0);
        pose.rightShoulderRot = lerpVec(v(-0.52, -0.82, 0.86), v(-0.88, 0.70, -0.40), sheatheT);
        pose.rightForearmRot.x = lerp(-0.14, -1.04, sheatheT);
        pose.rightWristRot = lerpVec(v(1.22, -0.35, 0.92), v(0.98, 0.38, -1.24), sheatheT);
        pose.leftShoulderRot = lerpVec(v(0.18, 0, -0.28), v(-0.58, 0.24, -0.30), sheatheT);
        pose.leftForearmRot.x = lerp(-0.42, -0.92, sheatheT);
        pose.leftHipRot.x = lerp(-0.14, -0.06, sheatheT);
        pose.leftShinRot.x = lerp(0.16, 0.08, sheatheT);
        pose.rightHipRot.x = lerp(0.12, 0.05, sheatheT);
        pose.rightShinRot.x = lerp(0.12, 0.06, sheatheT);
        pose.scarfSway = v(lerp(0.42, 0.16, sheatheT) + Math.sin(t * 2.4) * 0.05, 0.04, 0.08);
      }
      break;
    }

    default:
      break;
  }

  const plantedPose = applyStrictFootPlant(pose, groundedLeft, groundedRight, strideSwing);

  return {
    pose: plantedPose,
    slashArcPhase,
    slashAngleDeg,
    groundedLeft,
    groundedRight,
    bodyOffset,
    bodyRotYOffset,
  };
}

/**
 * Deterministic combat pose solver with subtle Disney/Anime overlap
 * (head & scarf trail slightly behind core hips/chest).
 * Driven purely by state.moveProgress & state.localFrame so hitstop freezes cleanly!
 */
export function evaluateCombatMovePose(
  state: CombatActorFrameState,
  dna: CharacterDNA,
  rawFrame: number,
  fps: number,
): CombatPoseResult {
  void rawFrame;
  const safeFps = Math.max(1, fps);
  const dur = Math.max(1, state.beatDurationFrames);
  const lead = evalMoveInternal(state, dna, state.moveProgress, state.localFrame / safeFps);

  // Subtle deterministic 2-frame overlap lag on head/scarf while preserving exact lead hips/arms
  const lagP = clamp01(state.moveProgress - 2.0 / dur);
  const lag = evalMoveInternal(state, dna, lagP, Math.max(0, state.localFrame - 2) / safeFps);

  return {
    ...lead,
    pose: {
      ...lead.pose,
      headRot: lag.pose.headRot,
      scarfSway: lag.pose.scarfSway,
    },
  };
}
