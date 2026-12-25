import {HandPose} from './types/characterDNA';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Full multi-joint ActorPose supporting 2-bone acting, torso counter-twist,
 * wrist follow-through, and explicit left/right hand poses.
 */
export interface ActorPose {
  hipsPos: Vec3;
  hipsRot: Vec3;
  spineRot: Vec3;
  chestRot: Vec3;
  headRot: Vec3;
  leftShoulderRot: Vec3;
  leftForearmRot: Vec3;
  leftWristRot: Vec3;
  rightShoulderRot: Vec3;
  rightForearmRot: Vec3;
  rightWristRot: Vec3;
  leftHandPose?: HandPose;
  rightHandPose?: HandPose;
  leftHipRot: Vec3;
  leftShinRot: Vec3;
  rightHipRot: Vec3;
  rightShinRot: Vec3;
  scarfSway: Vec3;
}

export type ChoreographyPreset =
  // Dialogue & Story
  | 'idle'
  | 'walk_brisk'
  | 'walk_swagger'
  | 'lean_nudge'
  | 'accuse_point'
  | 'deadpan_shrug'
  | 'banter_gesture'
  | 'smirk_turn'
  | 'awkward_gulp_glance'
  // Combat & Action (Wave 2 ready)
  | 'brace_shockwave'
  | 'punch_cross'
  | 'dodge_lean'
  | 'block_spark'
  | 'sword_slash'
  | 'stagger_back';

const ZERO: Vec3 = {x: 0, y: 0, z: 0};

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutQuint(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 5);
}

/**
 * Classic Disney overshoot easing for punchy anime snaps.
 */
export function easeOutBack(t: number, overshoot = 1.45): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 + (overshoot + 1) * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
}

/**
 * Computes raw single-timestamp 2-bone pose for any ChoreographyPreset.
 */
export function evaluateChoreographyAt(
  preset: ChoreographyPreset,
  tSec: number,
  seed: number,
  speechAmp: number,
  voiceRms = 0,
): ActorPose {
  const breath = Math.sin(tSec * 2.25 + seed) * 0.024;
  const amp = Math.max(speechAmp, voiceRms);
  const nod = amp * Math.sin(tSec * 13.5 + seed) * 0.055;

  const p: ActorPose = {
    hipsPos: {x: 0, y: breath * 0.3, z: 0},
    hipsRot: {...ZERO},
    spineRot: {x: breath * 0.5, y: 0, z: 0},
    chestRot: {x: breath * 0.65, y: 0, z: 0},
    headRot: {x: -breath * 0.45 + nod, y: 0, z: 0},
    leftShoulderRot: {x: 0.05, y: 0, z: 0.14},
    leftForearmRot: {x: -0.18, y: 0, z: 0},
    leftWristRot: {...ZERO},
    rightShoulderRot: {x: 0.05, y: 0, z: -0.14},
    rightForearmRot: {x: -0.18, y: 0, z: 0},
    rightWristRot: {...ZERO},
    leftHipRot: {...ZERO},
    leftShinRot: {...ZERO},
    rightHipRot: {...ZERO},
    rightShinRot: {...ZERO},
    scarfSway: {
      x: 0.07 + Math.sin(tSec * 2.7 + seed) * 0.04,
      y: 0,
      z: Math.cos(tSec * 2.1 + seed) * 0.035,
    },
  };

  switch (preset) {
    case 'walk_brisk': {
      const phase = tSec * 7.6;
      const stride = Math.sin(phase);
      const lift = Math.abs(Math.cos(phase));
      p.hipsPos.y = lift * 0.052;
      p.hipsRot.y = stride * 0.09;
      p.spineRot.y = -stride * 0.05;
      p.chestRot.x = 0.06;
      p.chestRot.y = -stride * 0.08;
      p.leftHipRot.x = stride * 0.46;
      p.leftShinRot.x = Math.max(0, -stride * 0.44);
      p.rightHipRot.x = -stride * 0.46;
      p.rightShinRot.x = Math.max(0, stride * 0.44);
      p.leftShoulderRot.x = -stride * 0.34;
      p.leftForearmRot.x = -0.38;
      p.rightShoulderRot.x = stride * 0.34;
      p.rightForearmRot.x = -0.38;
      p.scarfSway.x = 0.24 + Math.sin(phase * 1.1) * 0.12;
      break;
    }
    case 'walk_swagger': {
      const phase = tSec * 5.2;
      const stride = Math.sin(phase);
      p.hipsPos.y = Math.abs(Math.cos(phase)) * 0.045;
      p.hipsRot.z = stride * 0.055;
      p.hipsRot.y = stride * 0.11;
      p.chestRot.x = -0.04;
      p.chestRot.y = -stride * 0.12;
      p.chestRot.z = -stride * 0.04;
      p.leftHipRot.x = stride * 0.38;
      p.leftShinRot.x = Math.max(0, -stride * 0.35);
      p.rightHipRot.x = -stride * 0.38;
      p.rightShinRot.x = Math.max(0, stride * 0.35);
      p.leftShoulderRot.x = -stride * 0.22;
      p.leftShoulderRot.z = 0.22;
      p.rightShoulderRot.x = stride * 0.22;
      p.rightShoulderRot.z = -0.22;
      p.scarfSway.x = 0.18 + Math.cos(phase) * 0.09;
      break;
    }
    case 'lean_nudge': {
      const inAmt = easeOutBack(Math.min(1, tSec / 0.42), 1.2);
      const step = Math.sin(Math.min(Math.PI * 2, tSec * 7.8));
      p.hipsPos.y = Math.abs(step) * 0.028;
      p.spineRot.z = -0.08 * inAmt;
      p.chestRot.x = 0.11 * inAmt;
      p.chestRot.z = -0.10 * inAmt;
      p.chestRot.y = -0.14 * inAmt;
      p.headRot.y = -0.24 * inAmt;
      p.headRot.x = nod * 1.15 - 0.05 * inAmt;
      p.rightShoulderRot.x = -0.84 * inAmt;
      p.rightShoulderRot.z = 0.44 * inAmt;
      p.rightForearmRot.x = -0.68 * inAmt + Math.sin(tSec * 10.5) * 0.08 * inAmt;
      p.rightWristRot.z = 0.15 * inAmt;
      p.rightHandPose = 'open_gesture';
      p.leftShoulderRot.x = 0.12;
      p.leftShoulderRot.z = 0.22;
      p.leftHipRot.x = step * 0.26 * (1 - Math.min(1, tSec / 1.15));
      p.rightHipRot.x = -step * 0.26 * (1 - Math.min(1, tSec / 1.15));
      p.scarfSway.z = 0.16 * inAmt;
      break;
    }
    case 'accuse_point': {
      // 3-frame anticipation pullback (0..0.10s), then crisp snap overshoot into accusing point!
      const antic = Math.sin(Math.min(1, tSec / 0.12) * Math.PI);
      const snap = easeOutBack(Math.min(1, Math.max(0, (tSec - 0.10) / 0.30)), 1.55);
      const emphasisPulse = Math.sin(tSec * 10.0) * 0.045 * Math.min(1, snap);
      // 16° chest counter-twist
      p.hipsRot.y = -0.06 * snap;
      p.spineRot.y = 0.08 * antic - 0.08 * snap;
      p.chestRot.y = 0.14 * antic - 0.28 * snap; // ~16 deg dramatic counter-twist
      p.chestRot.x = -0.06 * antic + 0.11 * snap;
      p.headRot.y = 0.20 * snap;
      p.headRot.x = 0.08 * snap + nod * 0.7;
      // Right arm elevates & snaps straight forward pointing index finger FORWARD & slightly DOWNWARD
      p.rightShoulderRot.x = 0.28 * antic - 1.28 * snap + emphasisPulse;
      p.rightShoulderRot.z = -0.10 * snap;
      p.rightShoulderRot.y = 0.20 * snap;
      p.rightForearmRot.x = -0.55 * antic - 0.05 * snap;
      p.rightWristRot.x = 1.52 * snap + emphasisPulse * 1.1;
      p.rightHandPose = 'point_accuse';
      // Left arm fist braced back for silhouette power
      p.leftShoulderRot.x = 0.24 * snap;
      p.leftShoulderRot.z = 0.30 * snap;
      p.leftForearmRot.x = -0.58 * snap;
      p.leftHandPose = 'fist_brace';
      break;
    }
    case 'deadpan_shrug': {
      const lift = easeOutBack(Math.min(1, tSec / 0.32), 1.15);
      const settle = 1 - easeInOutCubic(Math.max(0, (tSec - 1.05) / 0.42));
      const amt = lift * settle;
      p.chestRot.x = -0.02 + 0.05 * amt;
      p.headRot.z = 0.085 * amt;
      p.headRot.x = nod * 0.85 - 0.04 * amt;
      // Asymmetric subtle shrug (left slightly higher = deadpan natural)
      p.leftShoulderRot.x = -0.44 * amt;
      p.leftShoulderRot.z = 0.56 * amt;
      p.leftForearmRot.x = -0.96 * amt;
      p.leftWristRot.z = 0.34 * amt;
      p.leftHandPose = 'shrug_palm';
      p.rightShoulderRot.x = -0.40 * amt;
      p.rightShoulderRot.z = -0.52 * amt;
      p.rightForearmRot.x = -0.90 * amt;
      p.rightWristRot.z = -0.32 * amt;
      p.rightHandPose = 'shrug_palm';
      p.scarfSway.x = 0.08 + 0.06 * amt;
      break;
    }
    case 'banter_gesture': {
      // Asymmetric 2-bone conversational acting driven by speech emphasis
      const waveA = Math.sin(tSec * 5.8 + 0.3);
      const waveB = Math.cos(tSec * 3.9);
      const weight = Math.sin(tSec * 2.1);
      p.hipsPos.y = Math.abs(waveB) * 0.022;
      p.hipsRot.z = weight * 0.045;
      p.spineRot.y = -0.08 + weight * 0.05;
      p.chestRot.y = -0.14 + waveB * 0.08;
      p.chestRot.x = 0.04 + amp * 0.06;
      p.headRot.y = 0.12 + waveA * 0.07;
      p.headRot.z = -0.06 + waveB * 0.055;
      p.headRot.x = nod * 1.15;
      // Dominant right hand punctuates syllables higher; left supports lower
      p.rightShoulderRot.x = -0.64 - Math.max(0, waveA) * 0.34 * (0.45 + amp * 0.55);
      p.rightShoulderRot.z = -0.24 - amp * 0.08;
      p.rightForearmRot.x = -0.92 + waveA * 0.28;
      p.rightWristRot.x = waveA * 0.22;
      p.rightHandPose = 'open_gesture';

      p.leftShoulderRot.x = -0.38 - Math.max(0, -waveB) * 0.22 * (0.35 + amp * 0.55);
      p.leftShoulderRot.z = 0.28;
      p.leftForearmRot.x = -0.74 - waveB * 0.18;
      p.leftWristRot.z = 0.18;
      p.leftHandPose = 'open_gesture';
      break;
    }
    case 'awkward_gulp_glance': {
      // Zero dead-air post-dialogue reaction beat! Drop shoulders, gulp, nervous sideways glance.
      const drop = easeOutQuint(Math.min(1, tSec / 0.35));
      const glance = easeInOutCubic(Math.min(1, Math.max(0, (tSec - 0.18) / 0.45)));
      const fidget = Math.sin(tSec * 4.5) * 0.04;
      const gulpBob = Math.sin(Math.min(Math.PI, Math.max(0, (tSec - 0.55) / 0.32) * Math.PI)) * 0.07;
      p.hipsPos.y = -0.03 * drop;
      p.spineRot.x = 0.07 * drop;
      p.chestRot.x = 0.08 * drop - gulpBob * 0.4;
      p.chestRot.y = -0.10 * glance;
      p.chestRot.z = 0.04 * drop;
      // Look nervously left toward Renn
      p.headRot.y = -0.28 * glance;
      p.headRot.x = 0.06 * drop + gulpBob;
      p.headRot.z = -0.06 * glance;
      // Hands drop nervously inward with slight fidget
      p.leftShoulderRot.x = -0.18 + fidget;
      p.leftShoulderRot.z = 0.18;
      p.leftForearmRot.x = -0.58 + fidget;
      p.leftHandPose = 'relaxed';
      p.rightShoulderRot.x = -0.32 - fidget;
      p.rightShoulderRot.z = -0.18;
      p.rightForearmRot.x = -0.85 + Math.sin(tSec * 6.0) * 0.06;
      p.rightHandPose = 'open_gesture';
      break;
    }
    case 'smirk_turn': {
      const turn = easeOutQuint(Math.min(1, tSec / 0.52));
      const headSettle = easeInOutCubic(Math.min(1, Math.max(0, (tSec - 0.12) / 0.48)));
      const tilt = easeOutBack(Math.min(1, Math.max(0, (tSec - 0.85) / 0.4)), 1.25);
      p.spineRot.y = 0.08 * (1 - turn);
      p.chestRot.y = 0.16 * (1 - turn);
      p.headRot.y = 0.24 * (1 - headSettle);
      p.headRot.x = -0.05 * headSettle + nod * 0.75 - 0.04 * tilt;
      p.headRot.z = -0.075 * tilt;
      p.scarfSway.x = 0.12 + Math.sin(tSec * 3.2) * 0.06;
      p.scarfSway.z = -0.08 * headSettle + Math.cos(tSec * 2.4) * 0.05;
      break;
    }
    case 'brace_shockwave': {
      // Dynamic defensive lean against gale shockwave blast
      const hit = easeOutQuint(Math.min(1, tSec / 0.22));
      const tremor = Math.sin(tSec * 28.0) * 0.03 * Math.exp(-tSec * 2.2);
      p.hipsPos.y = -0.09 * hit;
      p.hipsPos.z = -0.12 * hit;
      p.spineRot.x = -0.18 * hit + tremor;
      p.chestRot.x = 0.28 * hit;
      p.headRot.x = -0.16 * hit;
      p.leftHipRot.x = -0.32 * hit;
      p.leftShinRot.x = 0.42 * hit;
      p.rightHipRot.x = 0.28 * hit;
      p.rightShinRot.x = 0.24 * hit;
      // Arms raised shielding face
      p.leftShoulderRot.x = -1.25 * hit;
      p.leftShoulderRot.z = 0.42 * hit;
      p.leftForearmRot.x = -1.15 * hit;
      p.leftHandPose = 'fist_brace';
      p.rightShoulderRot.x = -1.18 * hit;
      p.rightShoulderRot.z = -0.36 * hit;
      p.rightForearmRot.x = -1.12 * hit;
      p.rightHandPose = 'fist_brace';
      p.scarfSway.x = 0.85 * hit + Math.sin(tSec * 22.0) * 0.18;
      break;
    }
    case 'punch_cross': {
      const antic = Math.sin(Math.min(1, tSec / 0.14) * Math.PI);
      const strike = easeOutBack(Math.min(1, Math.max(0, (tSec - 0.12) / 0.16)), 1.6);
      p.hipsRot.y = 0.22 * antic - 0.34 * strike;
      p.chestRot.y = 0.28 * antic - 0.48 * strike;
      p.chestRot.x = 0.18 * strike;
      p.rightShoulderRot.x = 0.45 * antic - 1.55 * strike;
      p.rightForearmRot.x = -1.2 * antic - 0.05 * strike;
      p.rightHandPose = 'fist_brace';
      p.leftShoulderRot.x = -0.65 * strike;
      p.leftForearmRot.x = -1.3 * strike;
      p.leftHandPose = 'fist_brace';
      break;
    }
    case 'dodge_lean': {
      const amt = easeOutBack(Math.min(1, tSec / 0.25), 1.1);
      p.hipsPos.y = -0.06 * amt;
      p.hipsPos.x = -0.18 * amt;
      p.spineRot.z = 0.24 * amt;
      p.chestRot.z = 0.22 * amt;
      p.chestRot.y = -0.32 * amt;
      p.headRot.z = -0.25 * amt;
      p.leftHandPose = 'fist_brace';
      p.rightHandPose = 'fist_brace';
      break;
    }
    case 'block_spark': {
      const hit = easeOutQuint(Math.min(1, tSec / 0.18));
      p.hipsPos.y = -0.07 * hit;
      p.chestRot.x = 0.16 * hit;
      p.leftShoulderRot.x = -1.28 * hit;
      p.leftShoulderRot.z = -0.35 * hit;
      p.leftForearmRot.x = -1.25 * hit;
      p.rightShoulderRot.x = -1.28 * hit;
      p.rightShoulderRot.z = 0.35 * hit;
      p.rightForearmRot.x = -1.25 * hit;
      p.leftHandPose = 'fist_brace';
      p.rightHandPose = 'fist_brace';
      break;
    }
    case 'sword_slash': {
      const windup = Math.sin(Math.min(1, tSec / 0.18) * Math.PI);
      const cut = easeOutBack(Math.min(1, Math.max(0, (tSec - 0.16) / 0.20)), 1.5);
      p.hipsRot.y = -0.28 * windup + 0.34 * cut;
      p.chestRot.y = -0.45 * windup + 0.52 * cut;
      p.rightShoulderRot.x = -2.2 * windup - 0.65 * cut;
      p.rightShoulderRot.z = -0.85 * windup + 0.72 * cut;
      p.rightForearmRot.x = -0.45 * windup - 0.12 * cut;
      p.rightHandPose = 'sword_grip';
      p.leftHandPose = 'fist_brace';
      break;
    }
    case 'stagger_back': {
      const recoil = easeOutQuint(Math.min(1, tSec / 0.25));
      p.hipsPos.z = -0.28 * recoil;
      p.hipsPos.y = -0.08 * recoil;
      p.spineRot.x = -0.24 * recoil;
      p.chestRot.x = -0.26 * recoil;
      p.headRot.x = -0.22 * recoil;
      p.leftHipRot.x = -0.38 * recoil;
      p.rightHipRot.x = 0.42 * recoil;
      p.leftShoulderRot.x = -0.85 * recoil;
      p.rightShoulderRot.x = -0.78 * recoil;
      p.leftHandPose = 'open_gesture';
      p.rightHandPose = 'open_gesture';
      break;
    }
    case 'idle':
    default:
      break;
  }

  return p;
}
