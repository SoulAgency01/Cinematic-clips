import {ActorPose} from '../../../engine/ChoreographyLibrary';
import {resolveFaceExpressionV4} from '../../../engine/FaceDecalSystem';
import {evaluateLifeMotionAt} from '../../../v4/motion/LifeMotionLibrary';
import {blendPose} from '../../../v4/motion/PoseBlender';
import {evaluateCoupledExchange} from '../../../v4/combat/ExchangeChoreographer';
import {CastId, FRICTION_ZERO_EP01, PropState} from '../types/frictionZeroTypes';
import type {ActorFrameState} from './Ep01DayTrialActs';

export type {ActorFrameState};

export interface NightDuelVfxFlags {
  rainActive: boolean;
  thrusterPlumeActive: boolean;
  plasmaBladeSparks: boolean;
  sleeveTearBurst: boolean;
  dragBoundaryWall: boolean;
  thermalMeltSparks: boolean;
  meltedBladeSteam: boolean;
  goldPuddleRipples: boolean;
  veyrGravityAura: boolean;
  silenceDropActive: boolean;
}

export interface NightDuelFrameState {
  actors: Record<CastId, ActorFrameState>;
  propState: PropState;
  activeVfxFlags: NightDuelVfxFlags;
  duelSpacingM: number;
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

/**
 * Enforces FRICTION ZERO's strict minimum spacing floor (`>= 2.45m`) during aerial
 * sword duels so blades cross cleanly at cross-guards without torso clipping.
 */
export function enforceSpacingGuard(
  posA: [number, number, number],
  posB: [number, number, number],
  minSpacingM: number = FRICTION_ZERO_EP01.minSwordDuelSpacingM,
): {
  a: [number, number, number];
  b: [number, number, number];
  distanceM: number;
} {
  const dx = posB[0] - posA[0];
  const dz = posB[2] - posA[2];
  const horizDist = Math.hypot(dx, dz);
  if (horizDist >= minSpacingM) {
    return {a: posA, b: posB, distanceM: horizDist};
  }
  const safeDist = Math.max(0.001, horizDist);
  const nx = dx / safeDist;
  const nz = dz / safeDist;
  const push = (minSpacingM - horizDist) * 0.5 + 0.015;
  const a: [number, number, number] = [posA[0] - nx * push, posA[1], posA[2] - nz * push];
  const b: [number, number, number] = [posB[0] + nx * push, posB[1], posB[2] + nz * push];
  return {
    a,
    b,
    distanceM: Math.hypot(b[0] - a[0], b[2] - a[2]),
  };
}

function makeSwordPickUpPose(progress: number, tSec: number): ActorPose {
  const crouch = Math.sin(clamp01(progress) * Math.PI);
  const base = evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 2.3});
  return {
    ...base,
    hipsPos: {x: 0, y: -0.34 * crouch, z: 0},
    spineRot: {x: 0.36 * crouch, y: 0, z: 0},
    chestRot: {x: 0.28 * crouch, y: -0.18 * crouch, z: 0},
    headRot: {x: 0.16 * crouch, y: 0.08, z: 0},
    rightShoulderRot: {x: -1.05 * crouch - 0.18, y: 0.1, z: -0.14},
    rightForearmRot: {x: -0.24 - 0.2 * (1 - crouch), y: 0, z: 0},
    rightHandPose: progress > 0.55 ? 'sword_grip' : 'open_gesture',
    leftHipRot: {x: -0.58 * crouch, y: 0, z: -0.06},
    leftShinRot: {x: 0.92 * crouch, y: 0, z: 0},
    rightHipRot: {x: -0.44 * crouch, y: 0, z: 0.06},
    rightShinRot: {x: 0.8 * crouch, y: 0, z: 0},
  };
}

function makeAirborneHoverPose(tSec: number, seed: number): ActorPose {
  const hoverBob = Math.sin(tSec * 2.8 + seed) * 0.04;
  return {
    hipsPos: {x: 0, y: hoverBob, z: 0},
    hipsRot: {x: 0.14, y: -0.12, z: 0},
    spineRot: {x: 0.08, y: 0.08, z: 0},
    chestRot: {x: 0.08, y: 0.12, z: 0},
    headRot: {x: 0.28, y: -0.08, z: 0},
    leftShoulderRot: {x: -0.28, y: 0, z: -0.36},
    leftForearmRot: {x: -0.42, y: 0, z: 0},
    leftWristRot: {x: 0, y: 0, z: 0},
    rightShoulderRot: {x: -0.78, y: -0.22, z: 0.52},
    rightForearmRot: {x: -0.38, y: 0, z: 0},
    rightWristRot: {x: -0.14, y: 0, z: 0.12},
    leftHandPose: 'fist_brace',
    rightHandPose: 'sword_grip',
    leftHipRot: {x: -0.22, y: 0, z: -0.12},
    leftShinRot: {x: 0.48, y: 0, z: 0},
    rightHipRot: {x: 0.18, y: 0, z: 0.1},
    rightShinRot: {x: 0.16, y: 0, z: 0},
    scarfSway: {x: 0.45 + Math.sin(tSec * 6.5) * 0.16, y: 0, z: 0.14},
  };
}

function makeDragCrawlLockPose(tSec: number, lockProgress: number): ActorPose {
  const tremor = Math.sin(tSec * 44.0) * 0.032;
  return {
    hipsPos: {x: 0, y: -0.16 - 0.12 * lockProgress, z: 0},
    hipsRot: {x: 0.52 + tremor, y: 0.08, z: 0},
    spineRot: {x: 0.34, y: 0, z: tremor * 0.8},
    chestRot: {x: 0.38, y: -0.14, z: -tremor},
    headRot: {x: -0.48, y: 0.06, z: 0},
    leftShoulderRot: {x: -1.18 + tremor, y: 0.12, z: -0.28},
    leftForearmRot: {x: -0.58, y: 0, z: 0},
    leftWristRot: {x: 0, y: 0, z: 0},
    rightShoulderRot: {x: -1.32 - tremor, y: -0.18, z: 0.24},
    rightForearmRot: {x: -0.42, y: 0, z: 0},
    rightWristRot: {x: 0.15, y: 0, z: 0},
    leftHandPose: 'fist_brace',
    rightHandPose: 'sword_grip',
    leftHipRot: {x: -0.78, y: 0, z: -0.12},
    leftShinRot: {x: 0.62, y: 0, z: 0},
    rightHipRot: {x: 0.46, y: 0, z: 0.14},
    rightShinRot: {x: 0.32, y: 0, z: 0},
    scarfSway: {x: 1.05 + tremor * 3, y: 0, z: 0.22},
  };
}

function makeBruisedKneelPose(tSec: number, seed: number): ActorPose {
  const pant = Math.sin(tSec * 5.2 + seed) * 0.036;
  return {
    hipsPos: {x: 0, y: -0.44, z: 0},
    hipsRot: {x: 0.22, y: -0.12, z: 0.06},
    spineRot: {x: 0.24 + pant, y: 0, z: -0.05},
    chestRot: {x: 0.2 + pant * 1.2, y: 0.06, z: 0.04},
    headRot: {x: -0.14 + pant, y: 0.14, z: -0.08},
    leftShoulderRot: {x: -0.35, y: 0, z: -0.14},
    leftForearmRot: {x: -0.82, y: 0, z: 0},
    leftWristRot: {x: 0, y: 0, z: 0},
    rightShoulderRot: {x: -0.58, y: 0.18, z: 0.1},
    rightForearmRot: {x: -0.64, y: 0, z: 0},
    rightWristRot: {x: 0, y: 0, z: 0},
    leftHandPose: 'open_gesture',
    rightHandPose: 'open_gesture',
    leftHipRot: {x: -1.12, y: 0, z: -0.08},
    leftShinRot: {x: 1.38, y: 0, z: 0},
    rightHipRot: {x: -0.18, y: 0, z: 0.12},
    rightShinRot: {x: 1.48, y: 0, z: 0},
    scarfSway: {x: 0.12, y: 0, z: 0.08},
  };
}

function makeBladeReadyPose(tSec: number, seed: number, raised = false): ActorPose {
  const base = evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed});
  return {
    ...base,
    spineRot: {x: raised ? 0.08 : 0.04, y: -0.12, z: 0},
    chestRot: {x: raised ? 0.1 : 0.05, y: -0.18, z: 0},
    rightShoulderRot: {x: raised ? -1.12 : -0.68, y: raised ? 0.24 : -0.16, z: raised ? -0.12 : 0.12},
    rightForearmRot: {x: raised ? -0.58 : -0.45, y: 0, z: raised ? -0.24 : 0},
    rightWristRot: {x: raised ? 0.18 : 0.04, y: 0, z: raised ? 0.68 : 0},
    rightHandPose: 'sword_grip',
    leftShoulderRot: {x: -0.22, y: 0, z: -0.18},
    leftForearmRot: {x: -0.42, y: 0, z: 0},
    leftHandPose: 'fist_brace',
    scarfSway: {x: 0.28 + Math.sin(tSec * 4.2 + seed) * 0.1, y: 0, z: 0.08},
  };
}

function makeHiddenActor(): ActorFrameState {
  return {
    position: [0, -10, -25],
    rotationY: 0,
    pose: evaluateLifeMotionAt({preset: 'relaxed_idle', tSec: 0, seed: 1}),
    eye: 'neutral',
    brow: 'neutral',
    mouth: 'X',
    gaze: [0, 0],
    visible: false,
  };
}

/**
 * Pure deterministic choreographer for Night Duel Acts (beats 08..11, frames 1920..3359).
 * Guarantees SpacingGuard >= 2.45m throughout beat_09 (`SlashToSwordBlock`).
 */
export function evaluateNightDuelFrame(frame: number, fps = 30): NightDuelFrameState {
  const f = Math.max(1920, Math.min(3359, frame));
  const tSec = f / fps;

  // ── Defaults ──
  let sorenPos: [number, number, number] = [-1.25, 0, 1.35];
  let dariusPos: [number, number, number] = [1.2, 4.0, -1.6];
  let sorenPose = makeBladeReadyPose(tSec, 1.7, false);
  let dariusPose = makeAirborneHoverPose(tSec, 5.2);
  let sorenEye: ActorFrameState['eye'] = 'focused_glare';
  let sorenBrow: ActorFrameState['brow'] = 'furrowed';
  let sorenMouth: ActorFrameState['mouth'] = 'X';
  let dariusEye: ActorFrameState['eye'] = 'focused_glare';
  let dariusBrow: ActorFrameState['brow'] = 'intense_snarl';
  let dariusMouth: ActorFrameState['mouth'] = 'smug_smile';
  let dariusMouthOpen = 0;
  let sorenEyeFlare = false;
  let sorenEyeFlareIntensity = 0;
  let sorenEmissiveEyes: ActorFrameState['emissiveEyes'];

  const sorenHasSword = f >= 1960;
  const sorenSleeveTorn = f >= 2580; // 01:26 sleeve tear beat
  const dariusThrustersActive = f >= 2030 && f < 3060;
  const dariusBladeIgnited = f >= 2050 && f < 3205;
  const dariusBladeMeltProgress = f >= 3049 ? smoothstep(3049, 3172, f) : 0;
  const dariusBladeDroppedOnGround = f >= 3205;

  let duelSpacingM = Math.hypot(dariusPos[0] - sorenPos[0], dariusPos[2] - sorenPos[2]);
  let muRingMode: PropState['muRingMode'] = 'off';
  let muRingIntensity = 0;
  let rainSpeedScale = 1.0;
  let rainFrozen = false;
  let veyrVisible = false;
  let veyrPos: [number, number, number] = [0, 0.15, -7.8];
  let veyrHaloIntensity = 0;

  // ── Beat 08 (1920..2400): Plain steel pickup & Darius airborne 4m thrusters ──
  if (f < 2400) {
    if (f < 1978) {
      sorenPos = [-1.25, 0, 1.35];
      const pickP = clamp01((f - 1920) / 58);
      sorenPose = makeSwordPickUpPose(pickP, tSec);
      sorenEye = 'half_lidded';
    } else {
      sorenPos = [-1.25, 0, 1.35];
      sorenPose = makeBladeReadyPose(tSec, 1.7, f >= 2150);
      sorenEye = 'focused_glare';
    }

    const launchP = smoothstep(2030, 2110, f);
    dariusPos = [1.2, lerp(0, 4.0, launchP) + Math.sin(tSec * 2.5) * 0.12 * launchP, -1.6];
    dariusPose = blendPose(
      makeBladeReadyPose(tSec, 5.2, true),
      makeAirborneHoverPose(tSec, 5.2),
      launchP,
    );
    if (f >= 2280) {
      // Dive anticipation telegraph
      const divePrep = smoothstep(2280, 2395, f);
      dariusPos = [lerp(1.2, 1.45, divePrep), lerp(4.0, 2.75, divePrep), lerp(-1.6, -0.6, divePrep)];
      const rage = resolveFaceExpressionV4('screaming_rage');
      dariusEye = rage.eye;
      dariusBrow = rage.brow;
      dariusMouth = rage.mouth;
      dariusMouthOpen = 0.72;
    }
    duelSpacingM = Math.hypot(dariusPos[0] - sorenPos[0], dariusPos[2] - sorenPos[2]);
  }
  // ── Beat 09 (2400..2790): Aerial SlashToSwordBlock w/ STRICT SpacingGuard >= 2.45m ──
  else if (f < 2790) {
    const beatP = clamp01((f - 2400) / 390);
    // Cyclic coupled exchange so f2610 hits razor-crisp mid-block lock!
    const cycleP = f < 2565
      ? clamp01((f - 2400) / 165)
      : f < 2690
        ? lerp(0.15, 0.78, (f - 2565) / 125)
        : lerp(0.65, 1.0, (f - 2690) / 100);

    const rawAttacker: [number, number, number] = [1.32, 2.15, -0.35];
    const rawDefender: [number, number, number] = [-1.26, 1.65, 0.42];
    const ex = evaluateCoupledExchange({
      pattern: 'SlashToSwordBlock',
      progress: cycleP,
      durationSec: 1.48,
      attackerOrigin: rawAttacker,
      defenderOrigin: rawDefender,
      seed: 71,
    });

    // Lift curves gracefully airborne then settle near landing at beat end
    const airArc = Math.sin(beatP * Math.PI);
    const sorenRaw: [number, number, number] = [
      rawDefender[0] + ex.defenderOffset[0],
      lerp(0.15, 1.65, airArc),
      rawDefender[2] + ex.defenderOffset[2],
    ];
    const dariusRaw: [number, number, number] = [
      rawAttacker[0] + ex.attackerOffset[0],
      lerp(0.45, 2.22, airArc),
      rawAttacker[2] + ex.attackerOffset[2],
    ];

    const guarded = enforceSpacingGuard(
      sorenRaw,
      dariusRaw,
      FRICTION_ZERO_EP01.minSwordDuelSpacingM,
    );
    sorenPos = guarded.a;
    dariusPos = guarded.b;
    duelSpacingM = guarded.distanceM;

    sorenPose = ex.defenderPose;
    dariusPose = ex.attackerPose;
    const grit = resolveFaceExpressionV4('gritting_strain');
    dariusEye = grit.eye;
    dariusBrow = grit.brow;
    dariusMouth = grit.mouth;
    dariusMouthOpen = 0.65;

    if (f >= 2576 && f < 2630) {
      // Focused awakening glare as crimson plasma tears Soren's left sleeve
      const flare = resolveFaceExpressionV4('eye_flare_awakening');
      sorenEye = flare.eye;
      sorenBrow = flare.brow;
      sorenEyeFlare = true;
      sorenEyeFlareIntensity = 0.72;
      sorenEmissiveEyes = {enabled: true, colorHex: '#00F0FF', intensity: 0.78};
    }
  }
  // ── Beat 10 (2790..3180): Drag Crawl Lock -> 70mm Eye Flare -> 3,000°C Blade Melt ──
  else if (f < 3180) {
    if (f < 2886) {
      const blitz = clamp01((f - 2790) / 96);
      sorenPos = [-0.52, 0, 0.48];
      dariusPos = [lerp(2.45, 1.05, blitz), lerp(1.15, 0.55, blitz), lerp(-1.25, -0.1, blitz)];
      sorenPose = makeBladeReadyPose(tSec, 1.7, true);
      dariusPose = makeDragCrawlLockPose(tSec, blitz * 0.45);
      const rage = resolveFaceExpressionV4('screaming_rage');
      dariusEye = rage.eye;
      dariusBrow = rage.brow;
      dariusMouth = rage.mouth;
      dariusMouthOpen = 0.92;
      rainSpeedScale = 1.15;
    } else if (f < 2893) {
      // Dead silence drop right before AIR DRAG = ∞ snap (rain stalls!)
      sorenPos = [-0.52, 0, 0.48];
      dariusPos = [1.05, 0.52, -0.1];
      sorenPose = makeBladeReadyPose(tSec, 1.7, true);
      dariusPose = makeDragCrawlLockPose(2886 / fps, 0.65);
      rainSpeedScale = 0.02;
      rainFrozen = true;
      sorenEyeFlare = true;
      sorenEyeFlareIntensity = 0.85;
      sorenEmissiveEyes = {enabled: true, colorHex: '#00F0FF', intensity: 0.9};
    } else if (f < 3045) {
      // Drag-crawl lock! Invisible wall stops Darius cold at boundary
      const lockP = smoothstep(2893, 2955, f);
      sorenPos = [-0.45, 0, 0.46];
      dariusPos = [lerp(1.05, 0.88, lockP), lerp(0.52, 0.05, lockP), lerp(-0.1, -0.05, lockP)];
      sorenPose = makeBladeReadyPose(tSec, 1.7, true);
      dariusPose = makeDragCrawlLockPose(tSec, lockP);
      const shock = resolveFaceExpressionV4('shocked_counter');
      dariusEye = shock.eye;
      dariusBrow = shock.brow;
      dariusMouth = 'hit_shock';
      dariusMouthOpen = 0.78;
      rainSpeedScale = f < 2945 ? 0.06 : lerp(0.06, 0.65, smoothstep(2945, 3045, f));
      rainFrozen = f < 2940;
      muRingMode = 'cyan_inf';
      muRingIntensity = 0.95;
      sorenEyeFlare = true;
      sorenEyeFlareIntensity = 0.9;
      sorenEmissiveEyes = {enabled: true, colorHex: '#00F0FF', intensity: 0.95};
    } else {
      // f3045..3179: Tight 70mm Soren close-up, steel blade vs molten-orange blade, 3,000°C melt!
      sorenPos = [-0.38, 0, 0.45];
      dariusPos = [1.08, 0, -0.14];
      sorenPose = makeBladeReadyPose(tSec, 1.7, true);
      dariusPose = blendPose(
        makeDragCrawlLockPose(tSec, 0.8),
        makeBruisedKneelPose(tSec, 5.2),
        smoothstep(3115, 3175, f),
      );
      const wake = resolveFaceExpressionV4('eye_flare_awakening');
      sorenEye = wake.eye;
      sorenBrow = wake.brow;
      sorenMouth = 'A';
      sorenEyeFlare = true;
      sorenEyeFlareIntensity = f < 3125 ? 1.0 : lerp(1.0, 0.45, smoothstep(3125, 3175, f));
      sorenEmissiveEyes = {enabled: true, colorHex: '#00F0FF', intensity: 1.0};
      const shock = resolveFaceExpressionV4('shocked_counter');
      dariusEye = shock.eye;
      dariusBrow = shock.brow;
      dariusMouth = 'grit_teeth';
      dariusMouthOpen = 0.55;
      muRingMode = 'gold_gravity';
      muRingIntensity = 0.65;
      rainSpeedScale = 0.82;
    }
    duelSpacingM = Math.hypot(dariusPos[0] - sorenPos[0], dariusPos[2] - sorenPos[2]);
  }
  // ── Beat 11 (3180..3359): Wide rain cliffhanger + steaming blade + Veyr under arch ──
  else {
    sorenPos = [-1.55, 0, 1.25];
    dariusPos = [-0.82, 0, 0.9];
    sorenPose = makeBladeReadyPose(tSec, 1.7, false);
    dariusPose = makeBruisedKneelPose(tSec, 5.2);
    sorenEye = 'half_lidded';
    sorenBrow = 'furrowed';
    dariusEye = 'wide_nervous';
    dariusBrow = 'worried';
    dariusMouth = 'grit_teeth';
    dariusMouthOpen = 0.28;

    // Towering Headmaster Veyr emerges ominously under the arched bridge
    veyrVisible = true;
    const emerge = smoothstep(3185, 3310, f);
    veyrPos = [0.0, 0.15, lerp(-8.4, -5.2, emerge)];
    veyrHaloIntensity = lerp(0.25, 0.95, emerge);
    muRingMode = 'gold_gravity';
    muRingIntensity = lerp(0.35, 0.88, emerge);
    rainSpeedScale = lerp(0.95, 0.35, emerge);
    duelSpacingM = Math.hypot(dariusPos[0] - sorenPos[0], dariusPos[2] - sorenPos[2]);
  }

  const sorenYaw =
    f >= 3210 ? makeYawToTarget(sorenPos, veyrPos) : makeYawToTarget(sorenPos, dariusPos);
  const dariusYaw =
    f >= 3215 ? makeYawToTarget(dariusPos, veyrPos) : makeYawToTarget(dariusPos, sorenPos);

  const veyrPose = evaluateLifeMotionAt({
    preset: 'walk_hands_behind_back',
    tSec: tSec * 0.65,
    seed: 55.0,
    walkSpeedScale: 0.72,
  });

  const actors: Record<CastId, ActorFrameState> = {
    soren: {
      position: sorenPos,
      rotationY: sorenYaw,
      pose: sorenPose,
      eye: sorenEye,
      brow: sorenBrow,
      mouth: sorenMouth,
      gaze: f >= 3210 ? [0.0, 0.18] : [0.14, 0.04],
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
      gaze: [-0.14, 0.04],
      visible: true,
      mouthOpen: dariusMouthOpen,
    },
    veyr: veyrVisible
      ? {
          position: veyrPos,
          rotationY: 0,
          pose: veyrPose,
          eye: 'half_lidded',
          brow: 'neutral',
          mouth: f >= 3270 ? 'A' : 'X',
          gaze: [0, -0.18],
          visible: true,
          emissiveEyes: {enabled: true, colorHex: '#FFB84D', intensity: veyrHaloIntensity * 0.85},
        }
      : makeHiddenActor(),
    mina: makeHiddenActor(),
    analytical_student: makeHiddenActor(),
    noble_crony: makeHiddenActor(),
    bruiser: makeHiddenActor(),
    twin_braid_mage: makeHiddenActor(),
    proctor: makeHiddenActor(),
    witness_extra: makeHiddenActor(),
  };

  const propState: PropState = {
    badgeOnGround: false,
    badgePos: [-0.22, -2, 0.78],
    benchShattered: false,
    benchBreakProgress: 0,
    sorenHasSword,
    sorenSleeveTorn,
    dariusThrustersActive,
    dariusBladeIgnited,
    dariusBladeMeltProgress,
    dariusBladeDroppedOnGround,
    dariusMedicalSling: false, // Pre-wired false in Ep 01; true in Ep 02!
    muRingMode,
    muRingIntensity,
    veyrHaloIntensity,
    rainSpeedScale,
    rainFrozen,
    crowdExcitement: 0,
  };

  return {
    actors,
    propState,
    duelSpacingM,
    activeVfxFlags: {
      rainActive: true,
      thrusterPlumeActive: dariusThrustersActive,
      plasmaBladeSparks: f >= 2420 && f < 2765,
      sleeveTearBurst: f >= 2578 && f < 2612,
      dragBoundaryWall: f >= 2893 && f < 3055,
      thermalMeltSparks: f >= 3049 && f < 3190,
      meltedBladeSteam: f >= 3175,
      goldPuddleRipples: f >= 3180,
      veyrGravityAura: f >= 3185,
      silenceDropActive: f >= 2886 && f < 2893,
    },
  };
}
