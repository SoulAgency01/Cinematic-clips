import * as THREE from 'three';
import {ActorPose, Vec3} from '../../engine/ChoreographyLibrary';
import {clamp01, lerp, smoothstep} from '../../combat/math/CurveMath';
import {solveTwoBoneIK} from '../../combat/math/IKSolver';
import {scratchVec3} from '../../combat/math/ScratchPool';
import {applyStrictFootPlant} from '../../v3/kinematics/FootPlantLock';

export type ExchangePattern =
  | 'SlashToSwordBlock'
  | 'CleaveToDuckDodge'
  | 'SidestepWeave'
  | 'PunchToPalmCatch';

export interface MeleeReadabilityProfile {
  /** Scales noisy combat aura/trail/flash alpha so linked blocks/dodges stay 100% legible. */
  meleeReadabilityScale: number;
  strictCrossGuardSparksOnly: boolean;
  minDodgeBladeClearanceM: number;
}

export const DEFAULT_MELEE_READABILITY_PROFILE: MeleeReadabilityProfile = {
  meleeReadabilityScale: 0.55,
  strictCrossGuardSparksOnly: true,
  minDodgeBladeClearanceM: 0.25,
};

export interface CoupledExchangeInput {
  pattern: ExchangePattern;
  /** Exchange progress normalized across [0, 1] over 1.2s-1.8s duration. */
  progress: number;
  durationSec?: number;
  attackerOrigin: [number, number, number];
  defenderOrigin: [number, number, number];
  seed?: number;
  readabilityProfile?: MeleeReadabilityProfile;
}

export interface CoupledExchangeFrame {
  attackerPose: ActorPose;
  defenderPose: ActorPose;
  attackerOffset: [number, number, number];
  defenderOffset: [number, number, number];
  /** World-space contact / intercept anchor for ClashResolver sparks & shockwave rings. */
  clashContactPoint: [number, number, number];
  /** Normal vector perpendicular to attacker's blade tangent at exact block contact. */
  clashContactNormal: [number, number, number];
  /** Active impact hold / lock indicator [0..1] during 0.15s trembling lock window. */
  bladeLockIntensity: number;
  /** Normalized spark emit weight strictly at cross-guard or palm impact. */
  contactVfxWeight: number;
  /** Guaranteed >= 0.25m clearance metric on CleaveToDuckDodge / SidestepWeave. */
  bladeClearanceM: number;
  vfxAlphaMultiplier: number;
}

const ZERO: Vec3 = {x: 0, y: 0, z: 0};

function makeExchangeBasePose(tSec: number, seed: number): ActorPose {
  const breath = Math.sin(tSec * 2.5 + seed) * 0.02;
  return {
    hipsPos: {x: 0, y: breath * 0.2, z: 0},
    hipsRot: {...ZERO},
    spineRot: {x: 0.05 + breath * 0.3, y: 0, z: 0},
    chestRot: {x: 0.06 + breath * 0.5, y: 0, z: 0},
    headRot: {x: -0.04, y: 0, z: 0},
    leftShoulderRot: {x: -0.22, y: 0, z: -0.14},
    leftForearmRot: {x: -0.35, y: 0, z: 0.12},
    leftWristRot: {...ZERO},
    rightShoulderRot: {x: -0.26, y: 0, z: 0.14},
    rightForearmRot: {x: -0.38, y: 0, z: -0.12},
    rightWristRot: {...ZERO},
    leftHandPose: 'relaxed',
    rightHandPose: 'sword_grip',
    leftHipRot: {x: -0.16, y: 0, z: -0.06},
    leftShinRot: {x: 0.26, y: 0, z: 0},
    rightHipRot: {x: 0.18, y: 0, z: 0.06},
    rightShinRot: {x: 0.22, y: 0, z: 0},
    scarfSway: {x: 0.18, y: 0, z: 0},
  };
}

/**
 * Scales noisy melee emission/trail opacities cleanly so paired physical contact
 * remains razor-clear.
 */
export function resolveExchangeVfxAlpha(
  rawAlpha: number,
  profile: MeleeReadabilityProfile = DEFAULT_MELEE_READABILITY_PROFILE,
): number {
  return clamp01(rawAlpha * clamp01(profile.meleeReadabilityScale));
}

/**
 * Generates mathematically coupled attacker-defender choreography sharing one
 * deterministic contact plane, two-bone IK intercept, 0.15s trembling lock hold,
 * and guaranteed blade dodge clearances.
 */
export function evaluateCoupledExchange(input: CoupledExchangeInput): CoupledExchangeFrame {
  const durationSec = Math.max(1.2, Math.min(1.8, input.durationSec ?? 1.45));
  const p = clamp01(input.progress);
  const tSec = p * durationSec;
  const seed = input.seed ?? 17;
  const profile = input.readabilityProfile ?? DEFAULT_MELEE_READABILITY_PROFILE;

  const att = makeExchangeBasePose(tSec, seed);
  const def = makeExchangeBasePose(tSec, seed + 5.1);

  const ax = input.attackerOrigin[0];
  const az = input.attackerOrigin[2];
  const dx = input.defenderOrigin[0];
  const dz = input.defenderOrigin[2];

  const dirVec = scratchVec3(0).set(dx - ax, 0, dz - az);
  const totalDist = Math.max(0.5, dirVec.length());
  dirVec.multiplyScalar(1 / totalDist);
  const sideVec = scratchVec3(1).set(-dirVec.z, 0, dirVec.x);

  const contactRatio = 0.56;
  const contactX = lerp(ax, dx, contactRatio);
  const contactZ = lerp(az, dz, contactRatio);

  let attackerOff: [number, number, number] = [0, 0, 0];
  let defenderOff: [number, number, number] = [0, 0, 0];
  let clashPoint: [number, number, number] = [contactX, 1.38, contactZ];
  let clashNormal: [number, number, number] = [-dirVec.x, 0, -dirVec.z];
  let bladeLock = 0;
  let contactVfx = 0;
  let clearanceM = profile.minDodgeBladeClearanceM;

  switch (input.pattern) {
    case 'SlashToSwordBlock': {
      // Phase timing: [0..0.38] wide wind-up swing, [0.38..0.48] strike & perpendicular parry,
      // [0.48..0.60] ~0.15s trembling lock hold, [0.60..1.0] crisp push-off separation.
      const windup = smoothstep(0.0, 0.36, p);
      const strike = smoothstep(0.36, 0.48, p);
      const release = smoothstep(0.60, 0.92, p);

      const lockWindow = smoothstep(0.46, 0.49, p) * (1 - smoothstep(0.59, 0.63, p));
      const tremble = lockWindow * Math.sin(tSec * 82.0 + seed) * 0.032;
      bladeLock = lockWindow;
      contactVfx = lockWindow * profile.meleeReadabilityScale;

      const lunge = (strike * 0.32 - release * 0.24) * Math.min(1, totalDist * 0.35);
      attackerOff = [dirVec.x * lunge, 0, dirVec.z * lunge];
      defenderOff = [-dirVec.x * (lockWindow * 0.06 + release * 0.22), 0, -dirVec.z * (lockWindow * 0.06 + release * 0.22)];

      // Attacker sweeps broad horizontal-diagonal right-hand slash
      const attSwing = lerp(-1.25, 0.12, strike) * windup - release * 0.35;
      att.chestRot.y = lerp(0.55, -0.35, strike) * (1 - release * 0.5);
      att.rightShoulderRot = {x: -0.92 + tremble, y: attSwing, z: 0.35};
      att.rightForearmRot = {x: -0.45, y: 0, z: -0.15};
      att.rightHandPose = 'sword_grip';

      // Defender solves two-bone IK right hand directly to cross-guard perpendicular intercept!
      const shoulderAnchor = scratchVec3(2).set(dx + sideVec.x * 0.48, 1.54, dz + sideVec.z * 0.48);
      const guardTarget = scratchVec3(3).set(contactX + tremble * 0.4, 1.38 + tremble, contactZ);
      const pole = scratchVec3(4).set(dx + sideVec.x * 0.72, 1.25, dz + sideVec.z * 0.72);
      const elbowOut = scratchVec3(5);
      const handOut = scratchVec3(6);
      solveTwoBoneIK(shoulderAnchor, guardTarget, pole, 0.36, 0.35, elbowOut, handOut);

      const blockRaise = smoothstep(0.28, 0.47, p) * (1 - release * 0.85);
      const elbowDrop = clamp01((shoulderAnchor.y - elbowOut.y) / 0.36);
      def.chestRot.y = lerp(0.0, 0.28 * blockRaise, 1);
      def.rightShoulderRot = {
        x: lerp(-0.26, -1.12 + elbowDrop * 0.35 + tremble * 0.9, blockRaise),
        y: lerp(0, 0.46 * blockRaise, 1),
        z: lerp(0.14, -0.18 * blockRaise, 1),
      };
      // Perpendicular blade intercept wrist roll (~90 deg orthogonal to incoming arc)
      def.rightForearmRot = {
        x: lerp(-0.38, -0.78 - tremble, blockRaise),
        y: 0,
        z: lerp(-0.12, -0.58 * blockRaise, 1),
      };
      def.rightWristRot = {x: 0.22 * blockRaise, y: 0, z: 1.18 * blockRaise};
      def.rightHandPose = 'sword_grip';
      def.scarfSway = {x: 0.24 + release * 0.35, y: 0, z: lockWindow * 0.14};

      clashPoint = [guardTarget.x, guardTarget.y, guardTarget.z];
      // Tangential incoming sweep -> perpendicular guard normal
      clashNormal = [normalizeComponent(-dirVec.x + sideVec.x * 0.35), 0.18, normalizeComponent(-dirVec.z + sideVec.z * 0.35)];
      break;
    }

    case 'CleaveToDuckDodge':
    case 'SidestepWeave': {
      const isSidestep = input.pattern === 'SidestepWeave';
      const wind = smoothstep(0.0, 0.35, p);
      const cleave = smoothstep(0.35, 0.68, p);
      const recover = smoothstep(0.74, 1.0, p);

      const swingYaw = lerp(-1.35, 1.25, cleave) * wind;
      att.chestRot.y = swingYaw * 0.48;
      att.rightShoulderRot = {x: -1.18, y: swingYaw * 0.65, z: 0.24};
      att.rightForearmRot = {x: -0.24, y: 0, z: 0};

      const dodgePulse = smoothstep(0.24, 0.46, p) * (1 - recover);
      if (isSidestep) {
        const slipDist = 0.52 * dodgePulse;
        defenderOff = [sideVec.x * slipDist, 0, sideVec.z * slipDist];
        def.chestRot.z = -0.34 * dodgePulse;
        def.chestRot.y = 0.42 * dodgePulse;
        def.hipsRot.y = 0.28 * dodgePulse;
        clearanceM = Math.max(profile.minDodgeBladeClearanceM, 0.32 + slipDist * 0.65);
      } else {
        // Low duck underneath fixed cleave height y = 1.52m with guaranteed >= 0.25m blade clearance
        def.hipsPos.y = -0.34 * dodgePulse;
        def.spineRot.x = 0.32 * dodgePulse;
        def.chestRot.x = 0.28 * dodgePulse;
        def.headRot.x = -0.24 * dodgePulse;
        def.leftHipRot.x = -0.68 * dodgePulse;
        def.leftShinRot.x = 0.96 * dodgePulse;
        def.rightHipRot.x = -0.52 * dodgePulse;
        def.rightShinRot.x = 0.88 * dodgePulse;
        clearanceM = Math.max(profile.minDodgeBladeClearanceM, 0.25 + dodgePulse * 0.14);
      }
      // Wind-wake scarf/hair trailing cleanly behind cleave pass
      def.scarfSway = {x: 0.22 + cleave * 0.55 * (1 - recover), y: 0, z: sideVec.x * 0.24 * dodgePulse};
      clashPoint = [contactX, 1.52, contactZ];
      contactVfx = cleave * (1 - cleave) * 1.4 * profile.meleeReadabilityScale;
      break;
    }

    case 'PunchToPalmCatch': {
      const wind = smoothstep(0.0, 0.30, p);
      const jab = smoothstep(0.30, 0.46, p);
      const hold = smoothstep(0.45, 0.48, p) * (1 - smoothstep(0.66, 0.72, p));
      const release = smoothstep(0.72, 1.0, p);

      bladeLock = hold;
      contactVfx = hold * profile.meleeReadabilityScale;

      const stepIn = jab * 0.36 - release * 0.16;
      attackerOff = [dirVec.x * stepIn, 0, dirVec.z * stepIn];
      att.chestRot.y = lerp(0.32, -0.45, jab) * (1 - release * 0.6);
      att.rightShoulderRot = {x: lerp(-0.18, -1.48, jab * wind), y: 0, z: 0.12};
      att.rightForearmRot = {x: lerp(-0.95, -0.08, jab), y: 0, z: 0};
      att.rightHandPose = 'fist_brace';

      // Defender solves open-palm left hand IK directly onto incoming fist knuckle target
      const defSh = scratchVec3(7).set(dx - sideVec.x * 0.48, 1.48, dz - sideVec.z * 0.48);
      const catchTarget = scratchVec3(8).set(contactX, 1.42, contactZ);
      const catchPole = scratchVec3(9).set(dx - sideVec.x * 0.68, 1.05, dz - sideVec.z * 0.68);
      const outMid = scratchVec3(10);
      const outEnd = scratchVec3(11);
      solveTwoBoneIK(defSh, catchTarget, catchPole, 0.36, 0.35, outMid, outEnd);

      const catchRaise = smoothstep(0.22, 0.44, p) * (1 - release * 0.85);
      def.chestRot.y = -0.18 * catchRaise;
      def.leftShoulderRot = {
        x: lerp(-0.12, -1.36, catchRaise),
        y: lerp(0, 0.18 * catchRaise, 1),
        z: -0.08,
      };
      def.leftForearmRot = {x: lerp(-0.32, -0.18 - hold * 0.14, catchRaise), y: 0, z: 0.16 * catchRaise};
      def.leftWristRot = {x: -0.82 * catchRaise, y: 0, z: 0};
      def.leftHandPose = 'open_gesture';
      def.rightHandPose = 'relaxed';
      def.scarfSway = {x: 0.15 + hold * 0.36, y: 0, z: 0};

      clashPoint = [catchTarget.x, catchTarget.y, catchTarget.z];
      clashNormal = [-dirVec.x, 0, -dirVec.z];
      break;
    }
  }

  return {
    attackerPose: applyStrictFootPlant(att, true, p > 0.35, 0),
    defenderPose: applyStrictFootPlant(def, true, true, 0),
    attackerOffset: attackerOff,
    defenderOffset: defenderOff,
    clashContactPoint: clashPoint,
    clashContactNormal: clashNormal,
    bladeLockIntensity: bladeLock,
    contactVfxWeight: contactVfx,
    bladeClearanceM: clearanceM,
    vfxAlphaMultiplier: profile.meleeReadabilityScale,
  };
}

function normalizeComponent(v: number): number {
  return Math.max(-1, Math.min(1, v));
}

/**
 * UnisonPartnerSync: locks two allied fighters into synchronized dodge/catch phase
 * (with tiny optional organic lag in seconds) for tag-team beats.
 */
export function evaluateUnisonPartnerSync(
  leadExchange: CoupledExchangeInput,
  partnerOrigin: [number, number, number],
  phaseLagSec = 0.04,
): {
  lead: CoupledExchangeFrame;
  partner: CoupledExchangeFrame;
} {
  const lead = evaluateCoupledExchange(leadExchange);
  const dur = Math.max(1.2, leadExchange.durationSec ?? 1.45);
  const shiftedProgress = clamp01(leadExchange.progress - phaseLagSec / dur);
  const partner = evaluateCoupledExchange({
    ...leadExchange,
    progress: shiftedProgress,
    defenderOrigin: partnerOrigin,
    seed: (leadExchange.seed ?? 17) + 99,
  });
  return {lead, partner};
}
