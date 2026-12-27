import {ActorPose} from '../../../engine/ChoreographyLibrary';
import {
  BrowMode,
  EyeMode,
  MouthCue,
  resolveFaceExpressionV4,
} from '../../../engine/FaceDecalSystem';
import {evaluateLifeMotionAt} from '../../../v4/motion/LifeMotionLibrary';
import {blendPose, layerUpperBodyPose} from '../../../v4/motion/PoseBlender';
import {evaluateCoupledExchange} from '../../../v4/combat/ExchangeChoreographer';
import {CastId, PropState} from '../types/frictionZeroTypes';

export interface ActorFrameState {
  position: [number, number, number];
  rotationY: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  gaze: [number, number];
  visible: boolean;
  emissiveEyes?: {enabled: boolean; colorHex: string; intensity: number};
  eyeFlare?: boolean;
  eyeFlareIntensity?: number;
  mouthOpen?: number;
}

export interface DayTrialVfxFlags {
  muZeroRingPulse: boolean;
  muInfAnchorBurst: boolean;
  benchWoodSplinters: boolean;
  dustTrailDarius: boolean;
  veyrHaloActive: boolean;
  silenceDropActive: boolean;
  torqueFlipShockwave: boolean;
}

export interface DayTrialFrameState {
  actors: Record<CastId, ActorFrameState>;
  propState: PropState;
  activeVfxFlags: DayTrialVfxFlags;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function makeYawToTarget(from: [number, number, number], to: [number, number, number]): number {
  return Math.atan2(to[0] - from[0], to[2] - from[2]);
}

function makeSlipPose(tSec: number, progress: number, seed: number): ActorPose {
  const flail = Math.sin(tSec * 14.0 + seed);
  const kickOut = Math.sin(progress * Math.PI);
  return {
    hipsPos: {x: 0, y: -0.06 * progress + 0.08 * kickOut, z: 0},
    hipsRot: {x: -0.68 * progress, y: 0.25 * flail * progress, z: 0.22 * flail * progress},
    spineRot: {x: -0.32 * progress, y: -0.2 * flail * progress, z: 0.14 * flail * progress},
    chestRot: {x: -0.26 * progress, y: 0.18 * flail * progress, z: -0.1 * flail * progress},
    headRot: {x: 0.34 * progress, y: 0.22 * flail * progress, z: 0},
    leftShoulderRot: {x: -1.35 * progress + flail * 0.25, y: 0, z: -0.65 * progress},
    leftForearmRot: {x: -0.55, y: 0, z: 0},
    leftWristRot: {x: 0, y: 0, z: 0},
    rightShoulderRot: {x: -1.15 * progress - flail * 0.25, y: 0, z: 0.72 * progress},
    rightForearmRot: {x: -0.45, y: 0, z: 0},
    rightWristRot: {x: 0, y: 0, z: 0},
    leftHandPose: 'open_gesture',
    rightHandPose: 'open_gesture',
    leftHipRot: {x: -1.18 * progress, y: 0, z: -0.18},
    leftShinRot: {x: 0.22, y: 0, z: 0},
    rightHipRot: {x: 0.38 * progress, y: 0, z: 0.22},
    rightShinRot: {x: 0.72 * progress, y: 0, z: 0},
    scarfSway: {x: 0.72 * progress, y: 0, z: 0.28 * flail * progress},
  };
}

function makeBenchSprawlPose(tSec: number, seed: number): ActorPose {
  const groan = Math.sin(tSec * 4.5 + seed) * 0.04;
  return {
    hipsPos: {x: 0, y: -0.52, z: 0},
    hipsRot: {x: -1.32, y: 0.16, z: 0.2},
    spineRot: {x: 0.14 + groan, y: 0, z: -0.08},
    chestRot: {x: 0.12 + groan, y: -0.1, z: 0.08},
    headRot: {x: 0.35 + groan * 1.4, y: -0.35, z: 0.18},
    leftShoulderRot: {x: -0.55, y: 0, z: -0.78},
    leftForearmRot: {x: -0.65, y: 0, z: 0},
    leftWristRot: {x: 0, y: 0, z: 0},
    rightShoulderRot: {x: -0.42, y: 0, z: 0.85},
    rightForearmRot: {x: -0.82, y: 0, z: 0},
    rightWristRot: {x: 0, y: 0, z: 0},
    leftHandPose: 'open_gesture',
    rightHandPose: 'fist_brace',
    leftHipRot: {x: -0.32, y: 0, z: -0.25},
    leftShinRot: {x: 0.92, y: 0, z: 0},
    rightHipRot: {x: -0.18, y: 0, z: 0.28},
    rightShinRot: {x: 0.54, y: 0, z: 0},
    scarfSway: {x: 0.05, y: 0, z: 0.14},
  };
}

function makeTorqueFlipPose(progress: number, tSec: number): ActorPose {
  const p = clamp01(progress);
  const spin = p * Math.PI * 1.65;
  const sprawl = smoothstep(0.68, 1.0, p);
  const base: ActorPose = {
    hipsPos: {x: 0, y: Math.sin(p * Math.PI) * 1.05 - sprawl * 0.56, z: 0},
    hipsRot: {x: -spin, y: 0.35 * p, z: 0.25 * Math.sin(p * Math.PI)},
    spineRot: {x: -0.35 * Math.sin(p * Math.PI), y: 0, z: 0},
    chestRot: {x: -0.25 * Math.sin(p * Math.PI), y: 0.2, z: -0.15},
    headRot: {x: 0.38, y: 0, z: 0.2},
    leftShoulderRot: {x: -1.4, y: 0, z: -0.8},
    leftForearmRot: {x: -0.4, y: 0, z: 0},
    leftWristRot: {x: 0, y: 0, z: 0},
    rightShoulderRot: {x: -1.6, y: 0, z: 0.7},
    rightForearmRot: {x: -0.35, y: 0, z: 0},
    rightWristRot: {x: 0, y: 0, z: 0},
    leftHandPose: 'open_gesture',
    rightHandPose: 'open_gesture',
    leftHipRot: {x: -0.6, y: 0, z: -0.2},
    leftShinRot: {x: 0.85, y: 0, z: 0},
    rightHipRot: {x: 0.45, y: 0, z: 0.22},
    rightShinRot: {x: 0.3, y: 0, z: 0},
    scarfSway: {x: 0.9, y: 0, z: 0.35},
  };
  return blendPose(base, makeBenchSprawlPose(tSec, 42), sprawl);
}

/**
 * Pure deterministic choreographer for Day Trial Acts (beats 01..07, frames 0..1919).
 * Keeps Soren strictly `hands_clasped_behind_back` across the entire Day Trial (beat_01..beat_06).
 */
export function evaluateDayTrialFrame(frame: number, fps = 30): DayTrialFrameState {
  const f = Math.max(0, Math.min(1919, frame));
  const tSec = f / fps;

  // Fixed balustrade & courtyard anchor positions designed for 9:16 sweep at f210
  const sorenHome: [number, number, number] = [-0.65, 0, 0.4];
  const dariusHome: [number, number, number] = [0.85, 0, -0.3];
  const minaPos: [number, number, number] = [-1.95, 0, -2.5];
  const analyticalPos: [number, number, number] = [-0.85, 0, -2.7];
  const twinBraidPos: [number, number, number] = [-2.85, 0, -2.9];
  const noblePos: [number, number, number] = [2.05, 0, -2.45];
  const bruiserPos: [number, number, number] = [2.85, 0, -2.55];
  const proctorPos: [number, number, number] = [1.45, 0, -1.5];
  const witnessPos: [number, number, number] = [0.25, 0, -3.1];
  const veyrHome: [number, number, number] = [0.0, 3.6, -7.2];

  // Canonical clasped-behind-back pose for Soren throughout Day Trial (beat_01..beat_06)
  const sorenClaspBase = evaluateLifeMotionAt({
    preset: 'hands_clasped_behind_back',
    tSec,
    seed: 1.7,
  });

  // ── 1) Soren Day Trial Acting (strictly hands_clasped_behind_back!) ──
  let sorenPos: [number, number, number] = [...sorenHome];
  let sorenYaw = makeYawToTarget(sorenHome, dariusHome);
  let sorenPose: ActorPose = sorenClaspBase;
  let sorenEye: EyeMode = 'half_lidded';
  let sorenBrow: BrowMode = 'neutral';
  let sorenMouth: MouthCue = 'X';
  let sorenGaze: [number, number] = [0.18, 0.02];
  let sorenEyeFlare = false;
  let sorenEyeFlareIntensity = 0;
  let sorenEmissiveEyes: ActorFrameState['emissiveEyes'];

  if (f >= 360 && f < 600) {
    // Glance slightly toward Mina banter
    sorenGaze = [-0.25, 0.05];
    sorenYaw = lerp(makeYawToTarget(sorenHome, dariusHome), -0.35, smoothstep(505, 535, f));
    sorenBrow = 'skeptical';
  } else if (f >= 600 && f < 990) {
    // Humiliation beat — utter deadpan unbothered composure
    sorenEye = 'half_lidded';
    sorenBrow = 'neutral';
    sorenMouth = f > 720 && f < 775 ? 'A' : 'X';
  } else if (f >= 990 && f < 1380) {
    // μ = 0.00 snap activation right after silence drop f1086..1093
    if (f >= 1093 && f < 1185) {
      const flare = resolveFaceExpressionV4('eye_flare_awakening');
      sorenEye = flare.eye;
      sorenBrow = flare.brow;
      sorenEyeFlare = true;
      sorenEyeFlareIntensity = smoothstep(1093, 1106, f) * (1 - smoothstep(1155, 1185, f)) * 0.9;
      sorenEmissiveEyes = {enabled: true, colorHex: '#00F0FF', intensity: sorenEyeFlareIntensity};
    } else if (f >= 1185) {
      sorenEye = 'half_lidded';
      sorenMouth = 'smirk_half';
    }
  } else if (f >= 1380 && f < 1740) {
    // Beat 06: CleaveToDuckDodge WITH hands strictly clasped behind back!
    if (f >= 1455 && f < 1548) {
      const exProgress = clamp01((f - 1455) / 93);
      const ex = evaluateCoupledExchange({
        pattern: 'CleaveToDuckDodge',
        progress: exProgress,
        durationSec: 1.55,
        attackerOrigin: [0.35, 0, 0.25],
        defenderOrigin: sorenHome,
        seed: 33,
      });
      // Preserve duck clearance/hips/spine while forcing hands strictly behind back!
      sorenPose = layerUpperBodyPose(ex.defenderPose, sorenClaspBase, 1.0);
      const duckEye = resolveFaceExpressionV4('eye_flare_awakening');
      sorenEye = duckEye.eye;
      sorenBrow = duckEye.brow;
      sorenEyeFlare = f >= 1472;
      sorenEyeFlareIntensity = 0.85;
      sorenEmissiveEyes = {enabled: true, colorHex: '#00F0FF', intensity: 0.9};
    } else if (f >= 1548 && f < 1630) {
      const wake = resolveFaceExpressionV4('eye_flare_awakening');
      sorenEye = wake.eye;
      sorenBrow = wake.brow;
      sorenEyeFlare = true;
      sorenEyeFlareIntensity = 1.0 * (1 - smoothstep(1595, 1630, f));
      sorenEmissiveEyes = {enabled: true, colorHex: '#00F0FF', intensity: sorenEyeFlareIntensity};
    } else {
      sorenEye = 'half_lidded';
      sorenMouth = 'X';
    }
  } else if (f >= 1740) {
    // Look up toward Headmaster Veyr on balcony
    sorenGaze = [0.0, 0.45];
    sorenPose = blendPose(
      sorenClaspBase,
      {...sorenClaspBase, headRot: {x: -0.26, y: 0.12, z: 0}},
      smoothstep(1740, 1785, f),
    );
  }

  // ── 2) Darius Day Trial Acting (swagger -> sprint -> μ=0 slip -> bench crash -> torque flip) ──
  let dariusPos: [number, number, number] = [...dariusHome];
  let dariusYaw = makeYawToTarget(dariusHome, sorenHome);
  let dariusPose: ActorPose = evaluateLifeMotionAt({
    preset: 'wall_lean_cocky',
    tSec,
    seed: 5.2,
  });
  let dariusEye: EyeMode = 'focused_glare';
  let dariusBrow: BrowMode = 'skeptical';
  let dariusMouth: MouthCue = 'smug_smile';
  let dariusMouthOpen = 0;

  if (f < 135) {
    dariusPose = evaluateLifeMotionAt({preset: 'wall_lean_cocky', tSec, seed: 5.2});
    dariusMouth = 'smug_smile';
  } else if (f < 600) {
    dariusPose = evaluateLifeMotionAt({preset: 'casual_turn_to_camera', tSec, seed: 5.2, tiltDir: -1});
    dariusMouth = 'smirk_half';
  } else if (f < 990) {
    // Humiliation swagger & mocking jab
    const mockAmt = smoothstep(600, 680, f);
    dariusPos = [lerp(0.85, 0.48, mockAmt), 0, lerp(-0.3, 0.05, mockAmt)];
    dariusPose = evaluateLifeMotionAt({
      preset: f < 820 ? 'talking_emphasis_gestures' : 'hip_weight_shift_listen',
      tSec,
      seed: 5.2,
      voiceRms: f < 810 ? 0.65 : 0.1,
    });
    dariusMouth = f < 810 ? 'D' : 'smug_smile';
    dariusMouthOpen = f < 810 ? 0.35 + 0.25 * Math.sin(tSec * 14) : 0;
  } else if (f < 1086) {
    // Sprint wind-up & dash across ring toward Soren
    const sp = clamp01((f - 990) / 96);
    dariusPos = [lerp(1.35, 0.18, sp), 0, lerp(-0.45, 0.18, sp)];
    dariusYaw = makeYawToTarget(dariusPos, sorenHome);
    dariusPose = evaluateLifeMotionAt({
      preset: 'casual_walk_stroll',
      tSec: tSec * 2.2,
      seed: 5.2,
      walkSpeedScale: 2.1,
    });
    const rage = resolveFaceExpressionV4('screaming_rage');
    dariusEye = rage.eye;
    dariusBrow = rage.brow;
    dariusMouth = rage.mouth;
    dariusMouthOpen = 0.72;
  } else if (f < 1093) {
    // Dead silence freeze right on cyan ring edge
    dariusPos = [0.16, 0, 0.19];
    dariusPose = evaluateLifeMotionAt({
      preset: 'casual_walk_stroll',
      tSec: 1086 / fps * 2.2,
      seed: 5.2,
      walkSpeedScale: 2.1,
    });
    const shock = resolveFaceExpressionV4('shocked_counter');
    dariusEye = shock.eye;
    dariusBrow = shock.brow;
    dariusMouth = shock.mouth;
    dariusMouthOpen = 0.45;
  } else if (f < 1195) {
    // μ = 0.00 zero-friction slip sliding uncontrollably toward right bench!
    const slipP = clamp01((f - 1093) / 102);
    dariusPos = [lerp(0.16, 2.22, smoothstep(0, 1, slipP)), 0, lerp(0.19, -1.58, slipP)];
    dariusYaw = -0.65 + slipP * 1.45;
    dariusPose = makeSlipPose(tSec, smoothstep(0, 0.55, slipP), 5.2);
    const shock = resolveFaceExpressionV4('shocked_counter');
    dariusEye = shock.eye;
    dariusBrow = shock.brow;
    dariusMouth = 'hit_shock';
    dariusMouthOpen = 0.85;
  } else if (f < 1380) {
    // Sprawled inside shattered courtyard bench
    dariusPos = [2.25, 0, -1.65];
    dariusYaw = -0.5;
    dariusPose = makeBenchSprawlPose(tSec, 5.2);
    dariusEye = 'hit_shock';
    dariusBrow = 'worried';
    dariusMouth = 'grit_teeth';
    dariusMouthOpen = 0.3;
  } else if (f < 1455) {
    // Vaults furious out of bench debris and charges back
    const chP = clamp01((f - 1380) / 75);
    dariusPos = [lerp(2.25, 0.35, chP), Math.sin(chP * Math.PI) * 0.42, lerp(-1.65, 0.25, chP)];
    dariusYaw = makeYawToTarget(dariusPos, sorenHome);
    dariusPose = evaluateLifeMotionAt({
      preset: 'casual_walk_stroll',
      tSec: tSec * 2.4,
      seed: 5.2,
      walkSpeedScale: 2.3,
    });
    const rage = resolveFaceExpressionV4('screaming_rage');
    dariusEye = rage.eye;
    dariusBrow = rage.brow;
    dariusMouth = rage.mouth;
    dariusMouthOpen = 0.88;
  } else if (f < 1548) {
    // Enraged cleave sweeping right over ducking Soren (guaranteed >= 0.25m clearance!)
    const exProgress = clamp01((f - 1455) / 93);
    const ex = evaluateCoupledExchange({
      pattern: 'CleaveToDuckDodge',
      progress: exProgress,
      durationSec: 1.55,
      attackerOrigin: [0.35, 0, 0.25],
      defenderOrigin: sorenHome,
      seed: 33,
    });
    dariusPos = [0.35 + ex.attackerOffset[0], ex.attackerOffset[1], 0.25 + ex.attackerOffset[2]];
    dariusYaw = makeYawToTarget(dariusPos, sorenHome);
    dariusPose = ex.attackerPose;
    const rage = resolveFaceExpressionV4('screaming_rage');
    dariusEye = rage.eye;
    dariusBrow = rage.brow;
    dariusMouth = rage.mouth;
    dariusMouthOpen = 0.92;
  } else if (f < 1645) {
    // μ = ∞ torque flip! Boot locks dead on courtyard stone -> rotational launch
    const flipP = clamp01((f - 1554) / 91);
    dariusPos = [lerp(0.28, 0.95, flipP), 0, lerp(0.18, -0.45, flipP)];
    dariusYaw = makeYawToTarget(dariusPos, sorenHome) + flipP * 2.2;
    dariusPose = makeTorqueFlipPose(flipP, tSec);
    const shock = resolveFaceExpressionV4('shocked_counter');
    dariusEye = shock.eye;
    dariusBrow = shock.brow;
    dariusMouth = 'hit_shock';
    dariusMouthOpen = 0.9;
  } else {
    // Knocked flat on courtyard stone while Veyr decrees from balcony
    dariusPos = [0.95, 0, -0.45];
    dariusYaw = -0.3;
    dariusPose = makeBenchSprawlPose(tSec, 9.1);
    dariusEye = 'wide_nervous';
    dariusBrow = 'worried';
    dariusMouth = 'grit_teeth';
    dariusMouthOpen = 0.2;
  }

  // ── 3) Side-cast reactions (all visible across Day Trial so zero pop-in) ──
  const jawDropActive = f >= 1190 && f < 1380;
  const shockedTorque = f >= 1565 && f < 1740;

  const minaTalking = f >= 360 && f < 515;
  const minaPose = evaluateLifeMotionAt({
    preset: jawDropActive || shockedTorque
      ? 'head_tilt_question'
      : minaTalking
        ? 'talking_emphasis_gestures'
        : 'hip_weight_shift_listen',
    tSec,
    seed: 11.4,
    voiceRms: minaTalking ? 0.55 : 0.05,
    tiltDir: 1,
  });

  const analyticalPose = evaluateLifeMotionAt({
    preset: f >= 360 && f < 580 ? 'head_tilt_question' : 'relaxed_idle',
    tSec,
    seed: 17.8,
    tiltDir: -1,
  });

  const twinBraidPose = evaluateLifeMotionAt({
    preset: f >= 360 && f < 515 ? 'cheerful_wave_salute' : 'relaxed_idle',
    tSec: f >= 360 && f < 515 ? tSec * 0.65 : tSec,
    seed: 23.1,
  });

  const noblePose = evaluateLifeMotionAt({
    preset: jawDropActive ? 'head_tilt_question' : 'wall_lean_cocky',
    tSec,
    seed: 29.3,
    tiltDir: -1,
  });

  const bruiserPose = evaluateLifeMotionAt({
    preset: jawDropActive ? 'head_tilt_question' : 'relaxed_idle',
    tSec,
    seed: 31.7,
    tiltDir: 1,
  });

  const proctorWaveOff = f >= 780 && f < 930;
  const proctorPose = evaluateLifeMotionAt({
    preset: proctorWaveOff ? 'talking_emphasis_gestures' : 'hip_weight_shift_listen',
    tSec,
    seed: 41.2,
    voiceRms: proctorWaveOff ? 0.6 : 0.05,
  });

  // Headmaster Veyr steps forward majestically on balcony during beat_07
  const veyrStep = smoothstep(1740, 1805, f);
  const veyrPos: [number, number, number] = [0.0, 3.6, lerp(-7.55, -7.0, veyrStep)];
  const veyrHaloIntensity = f >= 1740 ? lerp(0.35, 1.0, smoothstep(1740, 1795, f)) : 0.12;
  const veyrPose = evaluateLifeMotionAt({
    preset: f >= 1740 ? 'hands_clasped_behind_back' : 'relaxed_idle',
    tSec,
    seed: 55.0,
  });

  const actors: Record<CastId, ActorFrameState> = {
    soren: {
      position: sorenPos,
      rotationY: sorenYaw,
      pose: sorenPose,
      eye: sorenEye,
      brow: sorenBrow,
      mouth: sorenMouth,
      gaze: sorenGaze,
      visible: true,
      emissiveEyes: sorenEmissiveEyes,
      eyeFlare: sorenEyeFlare,
      eyeFlareIntensity: sorenEyeFlareIntensity,
    },
    darius: {
      position: dariusPos,
      rotationY: dariusYaw,
      pose: dariusPose,
      eye: dariusEye,
      brow: dariusBrow,
      mouth: dariusMouth,
      gaze: [-0.12, 0.04],
      visible: true,
      mouthOpen: dariusMouthOpen,
    },
    mina: {
      position: minaPos,
      rotationY: makeYawToTarget(minaPos, sorenHome),
      pose: minaPose,
      eye: shockedTorque ? 'wide_nervous' : jawDropActive ? 'stunned_jaw_drop' : 'neutral',
      brow: shockedTorque || jawDropActive ? 'raised' : 'neutral',
      mouth: jawDropActive ? 'stunned_jaw_drop' : minaTalking ? 'B' : 'X',
      gaze: [0.22, -0.04],
      visible: true,
      mouthOpen: jawDropActive ? 0.72 : minaTalking ? 0.25 : 0,
    },
    veyr: {
      position: veyrPos,
      rotationY: 0,
      pose: veyrPose,
      eye: 'half_lidded',
      brow: 'neutral',
      mouth: f >= 1765 && f < 1900 ? 'A' : 'X',
      gaze: [0, -0.25],
      visible: true,
      emissiveEyes:
        f >= 1755
          ? {enabled: true, colorHex: '#FFB84D', intensity: veyrHaloIntensity * 0.75}
          : undefined,
    },
    analytical_student: {
      position: analyticalPos,
      rotationY: makeYawToTarget(analyticalPos, sorenHome),
      pose: analyticalPose,
      eye: shockedTorque ? 'wide_nervous' : 'suspicious_squint',
      brow: shockedTorque ? 'raised' : 'skeptical',
      mouth: shockedTorque ? 'hit_shock' : 'X',
      gaze: [0.18, 0.0],
      visible: true,
    },
    noble_crony: {
      position: noblePos,
      rotationY: makeYawToTarget(noblePos, jawDropActive ? [2.25, 0, -1.65] : sorenHome),
      pose: noblePose,
      eye: jawDropActive || shockedTorque ? 'stunned_jaw_drop' : 'half_lidded',
      brow: jawDropActive || shockedTorque ? 'raised' : 'skeptical',
      mouth: jawDropActive ? 'stunned_jaw_drop' : 'smirk_half',
      gaze: [0, -0.18],
      visible: true,
      mouthOpen: jawDropActive ? 0.92 : 0,
    },
    bruiser: {
      position: bruiserPos,
      rotationY: makeYawToTarget(bruiserPos, jawDropActive ? [2.25, 0, -1.65] : sorenHome),
      pose: bruiserPose,
      eye: jawDropActive || shockedTorque ? 'stunned_jaw_drop' : 'focused_glare',
      brow: jawDropActive || shockedTorque ? 'raised' : 'furrowed',
      mouth: jawDropActive ? 'stunned_jaw_drop' : 'X',
      gaze: [-0.08, -0.16],
      visible: true,
      mouthOpen: jawDropActive ? 0.95 : 0,
    },
    twin_braid_mage: {
      position: twinBraidPos,
      rotationY: makeYawToTarget(twinBraidPos, minaPos),
      pose: twinBraidPose,
      eye: jawDropActive ? 'wide_nervous' : 'neutral',
      brow: jawDropActive ? 'raised' : 'neutral',
      mouth: jawDropActive ? 'hit_shock' : 'smug_smile',
      gaze: [0.28, 0.02],
      visible: true,
    },
    proctor: {
      position: proctorPos,
      rotationY: makeYawToTarget(proctorPos, sorenHome),
      pose: proctorPose,
      eye: shockedTorque ? 'wide_nervous' : 'half_lidded',
      brow: proctorWaveOff ? 'furrowed' : shockedTorque ? 'raised' : 'neutral',
      mouth: proctorWaveOff ? 'B' : jawDropActive ? 'hit_shock' : 'X',
      gaze: [-0.2, 0.0],
      visible: true,
    },
    witness_extra: {
      position: witnessPos,
      rotationY: makeYawToTarget(witnessPos, sorenHome),
      pose: evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 63.4}),
      eye: jawDropActive || shockedTorque ? 'wide_nervous' : 'neutral',
      brow: jawDropActive || shockedTorque ? 'raised' : 'neutral',
      mouth: jawDropActive ? 'hit_shock' : 'X',
      gaze: [0.05, -0.02],
      visible: true,
    },
  };

  // Bench shattering progresses rapidly upon Darius impact (f1195..f1225)
  const benchBreakProgress = smoothstep(1192, 1228, f);
  const benchShattered = f >= 1192;

  let muRingMode: PropState['muRingMode'] = 'emerald_idle';
  let muRingIntensity = 0.25;
  if (f >= 1093 && f < 1380) {
    muRingMode = 'cyan_zero';
    muRingIntensity = f < 1200 ? 1.0 : lerp(1.0, 0.45, smoothstep(1200, 1380, f));
  } else if (f >= 1548 && f < 1740) {
    muRingMode = 'cyan_inf';
    muRingIntensity = f < 1640 ? 1.0 : 0.55;
  } else if (f >= 1740) {
    muRingMode = 'gold_gravity';
    muRingIntensity = veyrHaloIntensity * 0.72;
  } else if (f >= 1005 && f < 1093) {
    muRingMode = 'cyan_zero';
    muRingIntensity = smoothstep(1005, 1085, f) * 0.75;
  }

  const crowdExcitement =
    f >= 1554
      ? 0.92
      : f >= 1192
        ? 0.85
        : f >= 990
          ? 0.55
          : 0.2;

  const propState: PropState = {
    badgeOnGround: true,
    badgePos: [-0.22, 0.02, 0.78],
    benchShattered,
    benchBreakProgress,
    sorenHasSword: false,
    sorenSleeveTorn: false,
    dariusThrustersActive: false,
    dariusBladeIgnited: false,
    dariusBladeMeltProgress: 0,
    dariusBladeDroppedOnGround: false,
    dariusMedicalSling: false,
    muRingMode,
    muRingIntensity,
    veyrHaloIntensity,
    rainSpeedScale: 1.0,
    rainFrozen: false,
    crowdExcitement,
  };

  return {
    actors,
    propState,
    activeVfxFlags: {
      muZeroRingPulse: f >= 1093 && f < 1215,
      muInfAnchorBurst: f >= 1548 && f < 1650,
      benchWoodSplinters: f >= 1192 && f < 1280,
      dustTrailDarius: (f >= 995 && f < 1195) || (f >= 1385 && f < 1465),
      veyrHaloActive: f >= 1740,
      silenceDropActive: f >= 1086 && f < 1093,
      torqueFlipShockwave: f >= 1552 && f < 1645,
    },
  };
}
