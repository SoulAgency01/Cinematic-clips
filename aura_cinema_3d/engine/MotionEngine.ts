export type MotionClip =
  | 'idle'
  | 'walk_brisk'
  | 'lean_nudge'
  | 'accuse_point'
  | 'deadpan_shrug'
  | 'banter_gesture'
  | 'smirk_turn';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ActorPose {
  hipsPos: Vec3;
  hipsRot: Vec3;
  torsoRot: Vec3;
  headRot: Vec3;
  leftShoulderRot: Vec3;
  leftForearmRot: Vec3;
  rightShoulderRot: Vec3;
  rightForearmRot: Vec3;
  leftHipRot: Vec3;
  leftShinRot: Vec3;
  rightHipRot: Vec3;
  rightShinRot: Vec3;
  scarfSway: Vec3;
}

const ZERO: Vec3 = {x: 0, y: 0, z: 0};

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutQuint(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 5);
}

function solveClipAt(clip: MotionClip, tSec: number, seed: number, speechAmp: number): ActorPose {
  const breath = Math.sin(tSec * 2.3 + seed) * 0.025;
  const nod = speechAmp * Math.sin(tSec * 14.0 + seed) * 0.065;

  const p: ActorPose = {
    hipsPos: {x: 0, y: breath * 0.35, z: 0},
    hipsRot: {...ZERO},
    torsoRot: {x: breath * 0.8, y: 0, z: 0},
    headRot: {x: -breath * 0.4 + nod, y: 0, z: 0},
    leftShoulderRot: {x: 0.04, y: 0, z: 0.14},
    leftForearmRot: {x: -0.14, y: 0, z: 0},
    rightShoulderRot: {x: 0.04, y: 0, z: -0.14},
    rightForearmRot: {x: -0.14, y: 0, z: 0},
    leftHipRot: {...ZERO},
    leftShinRot: {...ZERO},
    rightHipRot: {...ZERO},
    rightShinRot: {...ZERO},
    scarfSway: {x: 0.06 + Math.sin(tSec * 2.8 + seed) * 0.04, y: 0, z: Math.cos(tSec * 2.1 + seed) * 0.04},
  };

  if (clip === 'walk_brisk') {
    const phase = tSec * 7.8;
    const stride = Math.sin(phase);
    const lift = Math.abs(Math.cos(phase));
    p.hipsPos.y = lift * 0.055;
    p.hipsRot.y = stride * 0.08;
    p.torsoRot.x = 0.07;
    p.torsoRot.y = -stride * 0.09;
    p.leftHipRot.x = stride * 0.48;
    p.leftShinRot.x = Math.max(0, -stride * 0.42);
    p.rightHipRot.x = -stride * 0.48;
    p.rightShinRot.x = Math.max(0, stride * 0.42);
    p.leftShoulderRot.x = -stride * 0.34;
    p.leftForearmRot.x = -0.35;
    p.rightShoulderRot.x = stride * 0.34;
    p.rightForearmRot.x = -0.35;
    p.scarfSway.x = 0.24 + Math.sin(phase * 1.1) * 0.12;
  } else if (clip === 'lean_nudge') {
    const inAmt = easeOutQuint(Math.min(1, tSec / 0.45));
    const step = Math.sin(Math.min(Math.PI * 2, tSec * 8.0));
    p.hipsPos.y = Math.abs(step) * 0.03;
    p.torsoRot.x = 0.12 * inAmt;
    p.torsoRot.z = -0.14 * inAmt;
    p.headRot.y = -0.22 * inAmt;
    p.headRot.x = nod * 1.2 - 0.05 * inAmt;
    // Right arm lifts to nudge Renn toward viewer-left
    p.rightShoulderRot.x = -0.82 * inAmt;
    p.rightShoulderRot.z = 0.42 * inAmt;
    p.rightForearmRot.x = -0.68 * inAmt + Math.sin(tSec * 10.0) * 0.08 * inAmt;
    p.leftShoulderRot.x = 0.12;
    p.leftShoulderRot.z = 0.2;
    p.leftHipRot.x = step * 0.28 * (1 - Math.min(1, tSec / 1.1));
    p.rightHipRot.x = -step * 0.28 * (1 - Math.min(1, tSec / 1.1));
    p.scarfSway.z = 0.14 * inAmt;
  } else if (clip === 'accuse_point') {
    const rise = easeOutQuint(Math.min(1, tSec / 0.38));
    const pulse = Math.sin(tSec * 9.0) * 0.05 * rise;
    p.torsoRot.x = 0.08 * rise;
    p.torsoRot.y = -0.18 * rise;
    p.headRot.x = 0.08 * rise + nod * 0.8;
    p.headRot.y = 0.14 * rise;
    // Dramatic right arm point forward & downward
    p.rightShoulderRot.x = -1.18 * rise + pulse;
    p.rightShoulderRot.z = -0.12 * rise;
    p.rightForearmRot.x = -0.12 * rise;
    // Left arm braced
    p.leftShoulderRot.x = 0.18 * rise;
    p.leftShoulderRot.z = 0.28 * rise;
    p.leftForearmRot.x = -0.5 * rise;
  } else if (clip === 'deadpan_shrug') {
    const lift = easeInOutCubic(Math.min(1, tSec / 0.35));
    const hold = 1 - easeInOutCubic(Math.max(0, (tSec - 1.05) / 0.45));
    const amt = lift * hold;
    p.torsoRot.x = -0.02 + 0.04 * amt;
    p.headRot.z = 0.07 * amt;
    p.headRot.x = nod * 0.9 - 0.04 * amt;
    // Hands-out shrug
    p.leftShoulderRot.x = -0.45 * amt;
    p.leftShoulderRot.z = 0.56 * amt;
    p.leftForearmRot.x = -0.92 * amt;
    p.rightShoulderRot.x = -0.45 * amt;
    p.rightShoulderRot.z = -0.56 * amt;
    p.rightForearmRot.x = -0.92 * amt;
    p.scarfSway.x = 0.08 + 0.05 * amt;
  } else if (clip === 'banter_gesture') {
    const talkWave = Math.sin(tSec * 6.2);
    const talkWave2 = Math.cos(tSec * 4.4);
    p.hipsPos.y = Math.abs(talkWave2) * 0.02;
    p.hipsRot.z = talkWave2 * 0.03;
    p.torsoRot.y = -0.16 + talkWave2 * 0.06;
    p.torsoRot.x = 0.04 + speechAmp * 0.05;
    p.headRot.y = 0.1 + talkWave * 0.06;
    p.headRot.z = -0.05 + talkWave2 * 0.05;
    p.headRot.x = nod * 1.1;
    // Lively alternating speaking hands
    p.rightShoulderRot.x = -0.68 - Math.max(0, talkWave) * 0.32 * (0.4 + speechAmp * 0.6);
    p.rightShoulderRot.z = -0.22;
    p.rightForearmRot.x = -0.85 + talkWave * 0.25;
    p.leftShoulderRot.x = -0.48 - Math.max(0, -talkWave) * 0.28 * (0.4 + speechAmp * 0.6);
    p.leftShoulderRot.z = 0.26;
    p.leftForearmRot.x = -0.78 - talkWave * 0.2;
  } else if (clip === 'smirk_turn') {
    const turn = easeOutQuint(Math.min(1, tSec / 0.55));
    const headSettle = easeInOutCubic(Math.min(1, Math.max(0, (tSec - 0.15) / 0.5)));
    p.torsoRot.y = 0.14 * (1 - turn);
    p.headRot.y = 0.22 * (1 - headSettle);
    p.headRot.x = -0.04 * headSettle + nod * 0.8;
    p.headRot.z = -0.05 * headSettle;
    p.scarfSway.x = 0.1 + Math.sin(tSec * 3.1) * 0.05;
    p.scarfSway.z = -0.06 * headSettle + Math.cos(tSec * 2.4) * 0.04;
  }

  return p;
}

/**
 * Deterministic pose solver with true secondary follow-through:
 * - Hips & torso lead
 * - Head trails by 2 frames (~0.066s)
 * - Scarf / arms trail by 3 frames (~0.100s)
 */
export function solveActorPose(
  clip: MotionClip,
  localFrame: number,
  fps: number,
  seed: number,
  speechAmp: number,
): ActorPose {
  const t0 = Math.max(0, localFrame / fps);
  const tHead = Math.max(0, (localFrame - 2) / fps);
  const tTrail = Math.max(0, (localFrame - 3) / fps);

  const lead = solveClipAt(clip, t0, seed, speechAmp);
  const head = solveClipAt(clip, tHead, seed, speechAmp);
  const trail = solveClipAt(clip, tTrail, seed, speechAmp);

  return {
    hipsPos: lead.hipsPos,
    hipsRot: lead.hipsRot,
    torsoRot: lead.torsoRot,
    headRot: head.headRot,
    leftShoulderRot: trail.leftShoulderRot,
    leftForearmRot: trail.leftForearmRot,
    rightShoulderRot: trail.rightShoulderRot,
    rightForearmRot: trail.rightForearmRot,
    leftHipRot: lead.leftHipRot,
    leftShinRot: lead.leftShinRot,
    rightHipRot: lead.rightHipRot,
    rightShinRot: lead.rightShinRot,
    scarfSway: trail.scarfSway,
  };
}

export function shouldAutoBlink(globalFrame: number, seedOffset: number): boolean {
  const period = 92; // ~3.06s
  const f = (globalFrame + seedOffset) % period;
  return f >= 88 && f <= 91;
}
