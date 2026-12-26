import {ActorPose, Vec3} from '../../engine/ChoreographyLibrary';
import {applyStrictFootPlant} from '../../v3/kinematics/FootPlantLock';
import {layerUpperBodyPose} from './PoseBlender';

export type LifeMotionPreset =
  | 'relaxed_idle'
  | 'hands_clasped_behind_back'
  | 'wall_lean_cocky'
  | 'casual_walk_stroll'
  | 'walk_hands_behind_back'
  | 'hip_weight_shift_listen'
  | 'talking_emphasis_gestures'
  | 'head_tilt_question'
  | 'cheerful_wave_salute'
  | 'two_hand_offer_prop'
  | 'two_hand_receive_or_lift'
  | 'casual_turn_to_camera';

export interface LifeMotionParams {
  preset: LifeMotionPreset;
  tSec: number;
  seed: number;
  voiceRms?: number;
  walkSpeedScale?: number;
  tiltDir?: 1 | -1;
  propHeight?: number;
}

const ZERO: Vec3 = {x: 0, y: 0, z: 0};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function makeBaseRelaxedPose(tSec: number, seed: number): ActorPose {
  const breath = Math.sin(tSec * 2.1 + seed) * 0.022;
  const microShift = Math.sin(tSec * 0.72 + seed * 1.3) * 0.025;
  return {
    hipsPos: {x: microShift * 0.18, y: breath * 0.25, z: 0},
    hipsRot: {x: 0, y: 0, z: microShift},
    spineRot: {x: breath * 0.4, y: 0, z: -microShift * 0.45},
    chestRot: {x: breath * 0.6, y: 0, z: -microShift * 0.35},
    headRot: {x: -breath * 0.35, y: 0, z: 0},
    // Relaxed natural arms hanging cleanly down beside thighs (zero stiff T-Rex bent elbows!)
    leftShoulderRot: {x: 0.02, y: 0, z: -0.09},
    leftForearmRot: {x: -0.13, y: 0, z: 0.04},
    leftWristRot: {...ZERO},
    rightShoulderRot: {x: 0.02, y: 0, z: 0.09},
    rightForearmRot: {x: -0.13, y: 0, z: -0.04},
    rightWristRot: {...ZERO},
    leftHandPose: 'relaxed',
    rightHandPose: 'relaxed',
    leftHipRot: {x: -0.02, y: 0, z: -0.03},
    leftShinRot: {x: 0.05, y: 0, z: 0},
    rightHipRot: {x: 0.02, y: 0, z: 0.03},
    rightShinRot: {x: 0.05, y: 0, z: 0},
    scarfSway: {
      x: 0.06 + Math.sin(tSec * 2.4 + seed) * 0.035,
      y: Math.cos(tSec * 1.7 + seed) * 0.025,
      z: Math.cos(tSec * 1.9 + seed) * 0.03,
    },
  };
}

/**
 * Evaluates all 12 everyday human acting & world-building poses with natural
 * breathing, hip weight shifts, relaxed shoulders, and FootPlantLock grounding.
 */
export function evaluateLifeMotionAt(params: LifeMotionParams): ActorPose {
  const {preset, tSec, seed} = params;
  const voiceRms = clamp(params.voiceRms ?? 0, 0, 1);
  const walkSpeed = params.walkSpeedScale ?? 1.0;
  const tiltDir = params.tiltDir ?? 1;
  const p = makeBaseRelaxedPose(tSec, seed);

  let groundLeft = true;
  let groundRight = true;
  let strideSwing = 0;

  switch (preset) {
    case 'relaxed_idle': {
      const sway = Math.sin(tSec * 0.85 + seed);
      p.hipsRot.z = sway * 0.042;
      p.spineRot.z = -sway * 0.028;
      p.leftShoulderRot = {x: 0.03 + Math.sin(tSec * 1.5 + seed) * 0.025, y: 0, z: -0.10};
      p.rightShoulderRot = {x: 0.03 - Math.sin(tSec * 1.5 + seed) * 0.025, y: 0, z: 0.10};
      p.leftForearmRot = {x: -0.14, y: 0, z: 0.03};
      p.rightForearmRot = {x: -0.14, y: 0, z: -0.03};
      break;
    }

    case 'hands_clasped_behind_back': {
      const breathArm = Math.sin(tSec * 2.1 + seed) * 0.014;
      p.chestRot.x -= 0.02;
      // Smoothly angle upper arms downward & slightly back along ribs (zero chicken-wing flare!)
      // Forearms tuck gently inward behind lower back/lumbar at waist height.
      p.leftShoulderRot = {x: 0.30 + breathArm, y: 0.0, z: 0.04};
      p.leftForearmRot = {x: 0.18, y: 0.0, z: 1.08};
      p.leftWristRot = {x: 0.06, y: 0.10, z: 0};
      p.rightShoulderRot = {x: 0.30 + breathArm, y: 0.0, z: -0.04};
      p.rightForearmRot = {x: 0.18, y: 0.0, z: -1.08};
      p.rightWristRot = {x: 0.06, y: -0.10, z: 0};
      p.leftHandPose = 'relaxed';
      p.rightHandPose = 'relaxed';
      p.leftHipRot.z = -0.04;
      p.rightHipRot.z = 0.04;
      break;
    }

    case 'wall_lean_cocky': {
      const sway = Math.sin(tSec * 1.1 + seed) * 0.018;
      p.hipsPos.z = -0.06;
      p.hipsRot = {x: 0.04, y: -0.16, z: 0.075};
      p.spineRot = {x: -0.08, y: 0.06, z: -0.065};
      p.chestRot = {x: -0.10 + sway, y: 0.08, z: -0.055};
      p.headRot = {x: 0.11, y: 0.08, z: -0.04};
      // Right arm draped loosely across lower chest/belly well clear of front surface (+0.32), left arm relaxed back
      p.rightShoulderRot = {x: -0.46, y: -0.22, z: -0.06};
      p.rightForearmRot = {x: -1.05, y: -0.20, z: -0.78};
      p.leftShoulderRot = {x: 0.24, y: 0, z: -0.14};
      p.leftForearmRot = {x: -0.24, y: 0, z: 0.06};
      // Relaxed crossed-weight stance
      p.leftHipRot = {x: -0.14, y: 0.08, z: -0.04};
      p.leftShinRot = {x: 0.18, y: 0, z: 0};
      p.rightHipRot = {x: 0.12, y: -0.18, z: 0.11};
      p.rightShinRot = {x: 0.24, y: 0, z: 0};
      break;
    }

    case 'casual_walk_stroll': {
      const phase = tSec * 4.9 * walkSpeed + seed;
      const stride = Math.sin(phase);
      const cosStride = Math.cos(phase);
      strideSwing = stride;

      p.hipsPos.y = Math.abs(cosStride) * 0.036;
      p.hipsRot.y = stride * 0.085;
      p.hipsRot.z = cosStride * 0.032;
      p.spineRot.y = -stride * 0.045;
      p.chestRot.x = 0.03;
      p.chestRot.y = -stride * 0.075;
      p.headRot.x = -0.02 + Math.abs(stride) * 0.018;

      // Easy heel-to-toe stride with soft knee flexion
      p.leftHipRot.x = stride * 0.36;
      p.leftShinRot.x = 0.08 + Math.max(0, -cosStride * 0.34);
      p.rightHipRot.x = -stride * 0.36;
      p.rightShinRot.x = 0.08 + Math.max(0, cosStride * 0.34);

      groundLeft = stride <= 0.22;
      groundRight = stride >= -0.22;

      // Natural relaxed opposite arm swing (slight elbow bend, never stiff)
      p.leftShoulderRot = {x: -stride * 0.28, y: 0, z: -0.10};
      p.leftForearmRot = {x: -0.18 - Math.max(0, stride) * 0.14, y: 0, z: 0.03};
      p.rightShoulderRot = {x: stride * 0.28, y: 0, z: 0.10};
      p.rightForearmRot = {x: -0.18 - Math.max(0, -stride) * 0.14, y: 0, z: -0.03};
      p.scarfSway = {
        x: 0.16 + Math.sin(phase * 1.0) * 0.08,
        y: stride * 0.04,
        z: cosStride * 0.045,
      };
      break;
    }

    case 'walk_hands_behind_back': {
      const walkPose = evaluateLifeMotionAt({
        ...params,
        preset: 'casual_walk_stroll',
      });
      const claspPose = evaluateLifeMotionAt({
        ...params,
        preset: 'hands_clasped_behind_back',
      });
      return layerUpperBodyPose(walkPose, claspPose, 1.0);
    }

    case 'hip_weight_shift_listen': {
      const shift = Math.sin(tSec * 1.05 + seed);
      const nod = Math.sin(tSec * 2.8 + seed) * 0.045;
      p.hipsRot.z = 0.065 * shift;
      p.spineRot.z = -0.045 * shift;
      p.chestRot.y = 0.06 * tiltDir;
      p.headRot.x = 0.06 + Math.max(0, nod);
      p.headRot.z = 0.05 * tiltDir;
      p.leftHipRot = {x: -0.05, y: 0, z: -0.04};
      p.leftShinRot = {x: 0.11, y: 0, z: 0};
      p.rightHipRot = {x: 0.04, y: 0, z: 0.05};
      p.rightShinRot = {x: 0.06, y: 0, z: 0};
      p.leftShoulderRot = {x: 0.06, y: 0, z: -0.11};
      p.rightShoulderRot = {x: 0.06, y: 0, z: 0.11};
      break;
    }

    case 'talking_emphasis_gestures': {
      const talkGate = 0.25 + voiceRms * 0.85;
      const g1 = Math.sin(tSec * 5.2 + seed) * talkGate;
      const g2 = Math.cos(tSec * 3.8 + seed * 1.4) * talkGate;
      p.chestRot.y = g2 * 0.07;
      p.headRot.x = -voiceRms * 0.09 + g1 * 0.04;
      // Right hand rises conversationally with speech energy, left stays natural & relaxed
      p.rightShoulderRot = {x: -0.32 - voiceRms * 0.34 + g1 * 0.14, y: -0.14, z: 0.14 + voiceRms * 0.08};
      p.rightForearmRot = {x: -0.68 - voiceRms * 0.32 + g2 * 0.18, y: 0, z: -0.18};
      p.rightWristRot = {x: 0.14, y: 0.18, z: g1 * 0.16};
      p.rightHandPose = 'open_gesture';

      p.leftShoulderRot = {x: -0.06 + g2 * 0.06, y: 0, z: -0.10};
      p.leftForearmRot = {x: -0.22 - voiceRms * 0.14, y: 0, z: 0.04};
      p.leftHandPose = 'relaxed';
      break;
    }

    case 'head_tilt_question': {
      const ease = clamp(tSec * 2.8, 0, 1);
      const tiltRad = ((13.0 * Math.PI) / 180) * tiltDir * ease;
      p.chestRot.y = -0.06 * tiltDir;
      p.chestRot.x = 0.03;
      p.headRot = {x: -0.06, y: -0.12 * tiltDir, z: tiltRad};
      p.rightShoulderRot = {x: -0.12, y: 0, z: 0.13};
      p.rightForearmRot = {x: -0.26, y: 0, z: -0.06};
      break;
    }

    case 'cheerful_wave_salute': {
      const wave = Math.sin(tSec * 8.2 + seed);
      const bounce = Math.abs(Math.cos(tSec * 4.1 + seed)) * 0.028;
      p.hipsPos.y = bounce;
      p.chestRot = {x: -0.04, y: 0.08, z: -0.04};
      p.headRot = {x: -0.06, y: -0.05, z: 0.08};
      // Raised friendly wave with wrist wag
      p.rightShoulderRot = {x: -0.35, y: 0.1, z: 2.08};
      p.rightForearmRot = {x: -0.32, y: 0, z: -0.22 + wave * 0.24};
      p.rightWristRot = {x: 0, y: 0, z: wave * 0.28};
      p.rightHandPose = 'open_gesture';
      p.leftShoulderRot = {x: 0.05, y: 0, z: -0.12};
      p.leftForearmRot = {x: -0.22, y: 0, z: 0.04};
      break;
    }

    case 'two_hand_offer_prop': {
      const lift = params.propHeight ?? 0;
      const sway = Math.sin(tSec * 2.2 + seed) * 0.02;
      p.spineRot.x = 0.04;
      p.chestRot.x = 0.05;
      p.headRot.x = 0.05 + sway * 0.5;
      // Cradle warm bakery loaf cleanly forward between both palms (clear of satchel strap)
      p.leftShoulderRot = {x: -0.62 - lift * 0.24, y: 0.14, z: 0.08};
      p.leftForearmRot = {x: -0.78, y: 0.18, z: 0.62};
      p.leftWristRot = {x: 0.08, y: 0.20, z: -0.18};
      p.leftHandPose = 'open_gesture';

      p.rightShoulderRot = {x: -0.62 - lift * 0.24, y: -0.14, z: -0.08};
      p.rightForearmRot = {x: -0.78, y: -0.18, z: -0.62};
      p.rightWristRot = {x: 0.08, y: -0.20, z: 0.18};
      p.rightHandPose = 'open_gesture';
      break;
    }

    case 'two_hand_receive_or_lift': {
      const gentleBob = Math.sin(tSec * 2.5 + seed) * 0.03;
      p.chestRot.x = -0.04;
      p.headRot.x = 0.08;
      // Lift & inspect held prop cleanly in front of upper chest
      p.leftShoulderRot = {x: -0.78 + gentleBob, y: 0.16, z: 0.06};
      p.leftForearmRot = {x: -0.96, y: 0.20, z: 0.60};
      p.leftWristRot = {x: 0.14, y: 0.20, z: -0.18};
      p.leftHandPose = 'open_gesture';

      p.rightShoulderRot = {x: -0.78 + gentleBob, y: -0.16, z: -0.06};
      p.rightForearmRot = {x: -0.96, y: -0.20, z: -0.60};
      p.rightWristRot = {x: 0.14, y: -0.20, z: 0.18};
      p.rightHandPose = 'open_gesture';
      break;
    }

    case 'casual_turn_to_camera': {
      const sway = Math.sin(tSec * 1.4 + seed) * 0.02;
      p.hipsRot = {x: 0, y: 0.12 * tiltDir, z: 0.04 * tiltDir};
      p.spineRot = {x: 0.02, y: 0.14 * tiltDir, z: -0.02 * tiltDir};
      p.chestRot = {x: 0.03 + sway, y: 0.18 * tiltDir, z: -0.02 * tiltDir};
      p.headRot = {x: -0.03, y: 0.18 * tiltDir, z: -0.04 * tiltDir};
      // One hand relaxed behind back / hip, other relaxed at side
      p.leftShoulderRot = {x: 0.32, y: -0.18, z: -0.14};
      p.leftForearmRot = {x: 0.18, y: 0, z: 0.45};
      p.rightShoulderRot = {x: 0.05, y: 0, z: 0.10};
      p.rightForearmRot = {x: -0.16, y: 0, z: -0.04};
      break;
    }
  }

  return applyStrictFootPlant(p, groundLeft, groundRight, strideSwing);
}
