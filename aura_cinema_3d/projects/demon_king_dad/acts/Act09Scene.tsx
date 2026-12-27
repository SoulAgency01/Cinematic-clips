import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';

import type {ActorPose} from '../../../engine/ChoreographyLibrary';
import type {CharacterDNA} from '../../../engine/types/characterDNA';
import type {BrowMode, EyeMode, MouthCue} from '../../../engine/FaceDecalSystem';
import {CelActorRig} from '../../../v4/actors/CelActorRig';
import {evaluateLifeMotionAt} from '../../../v4/motion/LifeMotionLibrary';

import type {ActRenderOutput, ActSceneProps, DkdCameraPose, DkdLightingMood} from '../types';
import {clamp01, isDkdBlink, lerp, lerpVec3, smoothstep01} from '../timeline';
import lucasJson from '../cast/lucas.json';
import {AcademyPlazaStatue} from '../biomes/academy_plaza_statue';
import {AcademyExamArena} from '../biomes/academy_exam_arena';
import {LucianRig} from '../cast/NobleAndHeroRigs';
import {CrowdPool, ExamKidRig} from '../cast/CrowdPool';
import {LucasHairStreak} from '../cast/LucasAccessories';
import {WoodenPracticeSword} from '../props/FarmAndHomeProps';
import {SoupBowlCrater, StoneTarget10Layer, ThrowingRock} from '../props/ExamAndArenaProps';
import {ComicBoomOverlay, LucianFireballVfx} from '../vfx/SpatialRiftAndRiverWave';

const LUCAS_DNA = lucasJson as CharacterDNA;

// Shared academy plaza / arena crowd positions (kept clear of center firing lane & stands)
const PLAZA_CROWD_POSITIONS: Array<[number, number, number]> = [
  [-4.8, 0, 1.1],
  [-3.4, 0, 0.2],
  [-5.6, 0, 2.8],
  [-3.9, 0, 2.6],
  [-2.6, 0, -0.7],
  [2.7, 0, -0.6],
  [3.6, 0, 0.4],
  [4.9, 0, 1.2],
  [3.8, 0, 2.7],
  [5.7, 0, 2.9],
  [-6.4, 0, -0.3],
  [6.3, 0, -0.2],
];

const ARENA_CROWD_POSITIONS: Array<[number, number, number]> = [
  [-7.2, 0, 0.2],
  [-8.6, 0, 1.5],
  [-7.6, 0, 2.9],
  [-9.1, 0, 3.8],
  [-7.4, 0, 4.9],
  [-8.9, 0, 6.0],
  [-7.1, 0, 6.8],
  [-8.4, 0, -1.0],
  [7.2, 0, 0.3],
  [8.6, 0, 1.6],
  [7.5, 0, 2.8],
  [9.2, 0, 3.9],
  [7.3, 0, 5.0],
  [8.8, 0, 6.1],
  [7.0, 0, 6.9],
  [8.5, 0, -0.9],
];

const TARGET_POS: [number, number, number] = [0, 0, -8.5];
const CRATER_POS: [number, number, number] = [0, 0, -5.6];

function clonePose(base: ActorPose): ActorPose {
  return {
    hipsPos: {...base.hipsPos},
    hipsRot: {...base.hipsRot},
    spineRot: {...base.spineRot},
    chestRot: {...base.chestRot},
    headRot: {...base.headRot},
    leftShoulderRot: {...base.leftShoulderRot},
    leftForearmRot: {...base.leftForearmRot},
    leftWristRot: {...base.leftWristRot},
    rightShoulderRot: {...base.rightShoulderRot},
    rightForearmRot: {...base.rightForearmRot},
    rightWristRot: {...base.rightWristRot},
    leftHandPose: base.leftHandPose,
    rightHandPose: base.rightHandPose,
    leftHipRot: {...base.leftHipRot},
    leftShinRot: {...base.leftShinRot},
    rightHipRot: {...base.rightHipRot},
    rightShinRot: {...base.rightShinRot},
    scarfSway: {...base.scarfSway},
  };
}

function makeHeroSwordUpPose(tSec: number, seed: number): ActorPose {
  const p = clonePose(evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed}));
  const puff = Math.sin(tSec * 2.4 + seed) * 0.025;
  p.hipsRot = {x: 0, y: -0.14, z: 0.04};
  p.spineRot = {x: -0.05, y: 0.08, z: -0.02};
  p.chestRot = {x: -0.10 + puff, y: 0.14, z: -0.02};
  // Chin proudly out toward the heavens
  p.headRot = {x: -0.24, y: 0.08, z: -0.04};
  // Right arm lifted proudly straight up holding the wooden practice sword
  p.rightShoulderRot = {x: -2.05, y: 0, z: 0.16 + puff * 0.5};
  p.rightForearmRot = {x: 0, y: 0, z: 0};
  p.rightWristRot = {x: 0, y: 0, z: 0};
  p.rightHandPose = 'sword_grip';
  // Left hand heroically propped on hip
  p.leftShoulderRot = {x: 0.18, y: 0, z: 0.62};
  p.leftForearmRot = {x: -0.58, y: 0, z: -0.78};
  p.leftWristRot = {x: 0.12, y: 0, z: 0};
  p.leftHandPose = 'fist_brace';
  // Wide heroic stance
  p.leftHipRot = {x: -0.12, y: 0.14, z: -0.10};
  p.leftShinRot = {x: 0.10, y: 0, z: 0};
  p.rightHipRot = {x: 0.12, y: -0.12, z: 0.10};
  p.rightShinRot = {x: 0.08, y: 0, z: 0};
  return p;
}

function makeRockThrowPose(localFrame: number, tSec: number): ActorPose {
  const p = clonePose(evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 31}));
  // 328..352 windup -> 352..362 snap throw -> 362..437 follow-through / stunned recoil
  const wind = smoothstep01(328, 350, localFrame);
  const throwSnap = smoothstep01(350, 360, localFrame);
  const bounceShock = smoothstep01(378, 388, localFrame);
  const slump = smoothstep01(396, 424, localFrame);

  p.hipsRot.y = lerp(lerp(0, 0.42, wind), -0.34, throwSnap) * (1 - slump * 0.65);
  p.chestRot.y = lerp(lerp(0, 0.56, wind), -0.45, throwSnap) * (1 - slump * 0.65);
  p.chestRot.x = lerp(lerp(0, -0.14, wind), 0.24, throwSnap) - bounceShock * 0.16;
  p.headRot.x = -0.04 - bounceShock * 0.14 + slump * 0.16;

  // Throwing right arm: cocked far back -> whipped straight forward -> drops sheepishly
  p.rightShoulderRot = {
    x: lerp(lerp(0.05, 0.85, wind), -1.48, throwSnap) * (1 - slump * 0.75) + slump * 0.06,
    y: 0,
    z: lerp(-0.18, -0.32, wind * (1 - throwSnap)),
  };
  p.rightForearmRot = {
    x: lerp(lerp(-0.2, -0.95, wind), -0.12, throwSnap),
    y: 0,
    z: 0,
  };
  p.rightHandPose = throwSnap > 0.4 ? 'open_gesture' : 'fist_brace';

  // Left arm balances forward then braces back
  p.leftShoulderRot = {
    x: lerp(lerp(-0.1, -0.82, wind), 0.28, throwSnap) * (1 - slump * 0.7),
    y: 0,
    z: 0.22,
  };
  p.leftForearmRot = {x: -0.35, y: 0, z: 0};

  // Braced throwing stride
  p.leftHipRot.x = -0.22 * throwSnap * (1 - slump * 0.6);
  p.rightHipRot.x = 0.20 * throwSnap * (1 - slump * 0.6);
  p.hipsPos.y = -0.04 * throwSnap * (1 - slump * 0.7);
  return p;
}

function makeChantKidPose(localFrame: number, tSec: number): ActorPose {
  const p = clonePose(evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 47}));
  const chantOn = smoothstep01(438, 456, localFrame) * (1 - smoothstep01(512, 526, localFrame));
  const deflate = smoothstep01(518, 540, localFrame);
  const waveA = Math.sin(tSec * 12.5) * 0.16 * chantOn;
  const waveB = Math.cos(tSec * 10.2) * 0.14 * chantOn;

  p.chestRot.x = 0.10 * chantOn + 0.14 * deflate;
  p.headRot.x = -0.10 * chantOn + 0.22 * deflate;
  p.headRot.z = Math.sin(tSec * 6.5) * 0.06 * chantOn;

  // Dramatic waving spellcasting hands -> limp deflated hang
  p.leftShoulderRot = {
    x: lerp(-0.1, -1.28 + waveA, chantOn) + deflate * 0.12,
    y: 0,
    z: lerp(0.14, 0.34, chantOn) - deflate * 0.06,
  };
  p.leftForearmRot = {x: lerp(-0.2, -0.82 + waveB, chantOn), y: 0, z: 0.24 * chantOn};
  p.leftHandPose = chantOn > 0.2 ? 'open_gesture' : 'relaxed';

  p.rightShoulderRot = {
    x: lerp(-0.1, -1.28 - waveA, chantOn) + deflate * 0.12,
    y: 0,
    z: lerp(-0.14, -0.34, chantOn) + deflate * 0.06,
  };
  p.rightForearmRot = {x: lerp(-0.2, -0.82 - waveB, chantOn), y: 0, z: -0.24 * chantOn};
  p.rightHandPose = chantOn > 0.2 ? 'open_gesture' : 'relaxed';

  p.hipsPos.y = Math.abs(Math.sin(tSec * 5.2)) * 0.03 * chantOn - 0.05 * deflate;
  return p;
}

function makeLucianPose(localFrame: number, tSec: number): ActorPose {
  // 553..602 walk -> 602..637 smug hair flip -> 638..725 charge fireball -> 725..765 hurl -> 765..965 bask smugly
  if (localFrame < 602) {
    const walk = clonePose(
      evaluateLifeMotionAt({preset: 'casual_walk_stroll', tSec, seed: 73, walkSpeedScale: 1.05}),
    );
    walk.chestRot.x = -0.05;
    walk.headRot.x = -0.08;
    walk.leftShoulderRot = {x: 0.12, y: 0, z: 0.26};
    walk.rightShoulderRot = {x: 0.12, y: 0, z: -0.26};
    walk.scarfSway = {x: 0.30, y: 0, z: Math.sin(tSec * 5.2) * 0.14};
    return walk;
  }

  if (localFrame < 638) {
    const p = clonePose(evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 73}));
    const flip = Math.sin(clamp01((localFrame - 604) / 24) * Math.PI);
    p.hipsRot = {x: 0, y: -0.18, z: 0.05};
    p.chestRot = {x: -0.08, y: 0.22, z: -0.04};
    // Dramatic anime hair-flip toss
    p.headRot = {x: -0.14 - flip * 0.18, y: 0.18 - flip * 0.42, z: -0.08 + flip * 0.26};
    p.rightShoulderRot = {x: -1.42 * flip + 0.08, y: 0, z: -0.35 - flip * 0.28};
    p.rightForearmRot = {x: -1.15 * flip - 0.18, y: 0, z: -0.30 * flip};
    p.rightHandPose = 'open_gesture';
    p.leftShoulderRot = {x: 0.20, y: 0, z: 0.32};
    p.leftForearmRot = {x: -0.45, y: 0, z: 0};
    p.scarfSway = {x: 0.28 + flip * 0.26, y: 0, z: 0.16 * flip};
    return p;
  }

  if (localFrame < 758) {
    const p = clonePose(evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 73}));
    const chg = smoothstep01(638, 706, localFrame);
    const wind = smoothstep01(706, 725, localFrame);
    const hurl = smoothstep01(725, 738, localFrame);
    p.hipsRot.y = lerp(lerp(0, 0.28, chg), -0.42, hurl);
    p.chestRot.y = lerp(lerp(0, 0.38, chg), -0.52, hurl);
    p.chestRot.x = lerp(-0.08 - 0.12 * wind, 0.24, hurl);
    p.headRot.x = -0.10 + hurl * 0.14;
    // Right arm lifts high to summon blazing orb, then whips forward to hurl!
    p.rightShoulderRot = {
      x: lerp(lerp(-0.2, -2.18, chg) + wind * 0.42, -1.42, hurl),
      y: 0,
      z: lerp(-0.22, -0.14, hurl),
    };
    p.rightForearmRot = {x: lerp(-0.35, -0.10, hurl), y: 0, z: 0};
    p.rightHandPose = 'open_gesture';
    p.leftShoulderRot = {x: lerp(0.1, -0.55, chg) + hurl * 0.72, y: 0, z: 0.32};
    p.leftForearmRot = {x: -0.45, y: 0, z: 0};
    p.scarfSway = {x: 0.38 + hurl * 0.35, y: 0, z: Math.sin(tSec * 9.0) * 0.14};
    return p;
  }

  // Smug victory basking pose while crowd cheers
  const p = clonePose(evaluateLifeMotionAt({preset: 'casual_turn_to_camera', tSec, seed: 73, tiltDir: 1}));
  const wave = Math.sin(tSec * 4.8) * 0.18;
  p.chestRot.x = -0.08;
  p.headRot = {x: -0.10, y: 0.10, z: 0.05};
  p.rightShoulderRot = {x: -0.55, y: 0, z: -1.18 + wave};
  p.rightForearmRot = {x: -0.45, y: 0, z: -0.25};
  p.rightHandPose = 'open_gesture';
  p.leftShoulderRot = {x: 0.22, y: 0, z: 0.44};
  p.leftForearmRot = {x: -0.62, y: 0, z: -0.42};
  p.scarfSway = {x: 0.22 + Math.sin(tSec * 3.1) * 0.08, y: 0, z: 0.08};
  return p;
}

export function evaluateAct09(props: ActSceneProps): ActRenderOutput {
  const {rawFrame, localFrame} = props;

  // Bright heroic sunny Royal Academy daylight
  const lighting: DkdLightingMood = {
    bgHex: '#84c5f2',
    fogHex: '#cde6fa',
    fogDensity: 0.0085,
    keyColor: '#fff3d6',
    keyIntensity: 2.35,
    keyPos: [10, 14, 10],
    hemiSky: '#a8d8ff',
    hemiGround: '#6c8c62',
    hemiIntensity: 0.92,
    rimColor: '#ffe79e',
    rimIntensity: 0.72,
  };

  let camera: DkdCameraPose;
  const overlay: React.ReactNode =
    rawFrame >= 3552 && rawFrame <= 3598 ? (
      <ComicBoomOverlay rawFrame={rawFrame} startFrame={3552} endFrame={3598} label="BOOM!" />
    ) : undefined;

  if (localFrame < 108) {
    // 9A: Majestic low-angle tilt up the tower-tall solid gold Orion statue + onion domes + waterfall
    const u = smoothstep01(0, 104, localFrame);
    camera = {
      pos: lerpVec3([3.3, 1.32, 2.3], [2.5, 2.35, 3.8], u),
      look: lerpVec3([0, 3.6, -5.5], [0, 11.2, -7.8], u),
      fov: lerp(50, 52, u),
      dutchDeg: -2.0 * (1 - u * 0.5),
    };
  } else if (localFrame < 192) {
    // 9B: Cut to Lucas doing "sword up, chin out" hero pose while academy crowd stares deadpan
    const u = smoothstep01(108, 191, localFrame);
    camera = {
      pos: lerpVec3([-1.75, 1.72, 7.2], [-1.38, 1.85, 6.4], u),
      look: [0.15, 2.02, 1.4],
      fov: 46,
    };
  } else if (localFrame < 328) {
    // 9C: Epic wide reveal of house-sized stone target & 10 spinning runic rings + snow-capped mountain
    const u = smoothstep01(192, 327, localFrame);
    camera = {
      pos: lerpVec3([8.4, 4.9, 8.6], [4.8, 3.35, 4.2], u),
      look: lerpVec3([0, 3.7, -9.4], [0, 3.5, -8.5], u),
      fov: lerp(50, 45, u),
    };
  } else if (localFrame < 438) {
    // 9D: Kid 1 throws rock -> boings comically back off barrier
    const u = smoothstep01(328, 437, localFrame);
    const bounceKick = Math.sin(clamp01((localFrame - 378) / 14) * Math.PI) * 0.16;
    camera = {
      pos: lerpVec3([5.2, 2.35, 4.3], [4.6, 2.15, 3.5], u),
      look: lerpVec3([-0.1, 2.35, -3.2], [-0.1, 2.25 + bounceKick, -2.1], smoothstep01(354, 396, localFrame)),
      fov: 47,
    };
  } else if (localFrame < 553) {
    // 9E: Kid 2 chants intensely with tiny orange glow that fizzles to nothing
    const u = smoothstep01(438, 552, localFrame);
    camera = {
      pos: lerpVec3([2.45, 2.05, -1.55], [2.05, 1.98, -1.05], u),
      look: [0, 1.88, 2.1],
      fov: 44,
    };
  } else if (localFrame < 638) {
    // 9F: Smug purple-haired noble Lucian walks in & flips hair dramatically
    const u = smoothstep01(553, 637, localFrame);
    const zTrack = lerp(5.2, 2.4, smoothstep01(553, 602, localFrame));
    camera = {
      pos: lerpVec3([2.35, 1.52, zTrack + 3.2], [1.85, 1.72, zTrack + 2.55], u),
      look: [0, 1.92, zTrack],
      fov: lerp(46, 42, u),
      dutchDeg: 2.5 * smoothstep01(604, 620, localFrame),
    };
  } else if (localFrame < 758) {
    // 9G: Lucian charges blazing fireball & hurls it across the scorching field
    const u = smoothstep01(638, 757, localFrame);
    const hurl = smoothstep01(725, 757, localFrame);
    camera = {
      pos: lerpVec3([4.1, 2.45, 4.9], [5.8, 3.1, 1.2], u),
      look: lerpVec3([0, 2.35, 0.8], [0, 1.85, -5.8], hurl),
      fov: lerp(47, 50, hurl),
    };
    lighting.keyIntensity = 2.35 + smoothstep01(638, 725, localFrame) * 0.55;
    lighting.keyColor = '#ffebd0';
  } else if (localFrame < 798) {
    // 9H: BOOM! Comic starburst overlay + punchy camera kick
    const shake = Math.sin((localFrame - 758) * 1.4) * Math.exp(-(localFrame - 758) * 0.14) * 0.22;
    camera = {
      pos: [5.2 + shake, 3.15 + Math.abs(shake) * 0.6, 1.4],
      look: [0, 1.35, -5.8],
      fov: 52 - smoothstep01(758, 772, localFrame) * 4,
      dutchDeg: -3.2 * (1 - smoothstep01(758, 796, localFrame)),
    };
    lighting.keyIntensity = 2.9 - smoothstep01(758, 780, localFrame) * 0.55;
  } else if (localFrame < 862) {
    // 9I: Deadpan zoom right into the hilariously tiny steaming soup-bowl crater
    const u = smoothstep01(798, 861, localFrame);
    camera = {
      pos: lerpVec3([1.45, 1.18, -3.35], [0.95, 0.78, -4.05], u),
      look: [0, 0.22, -5.6],
      fov: lerp(43, 38, u),
    };
  } else {
    // 9J: Crowd erupts cheering wildly for Lucian's tiny soup-bowl crater!
    const u = smoothstep01(862, 965, localFrame);
    camera = {
      pos: lerpVec3([4.6, 2.55, 8.2], [5.8, 3.15, 9.6], u),
      look: [0, 1.9, 1.8],
      fov: lerp(48, 52, u),
    };
  }

  return {camera, lighting, overlay};
}

export const Act09Scene: React.FC<ActSceneProps> = ({
  rawFrame,
  localFrame,
  tSec,
  visible,
}) => {
  const showPlaza = localFrame < 192;
  const showArena = !showPlaza;
  const showLucasPlaza = localFrame >= 108 && localFrame < 192;
  const showKid1 = localFrame >= 328 && localFrame < 438;
  const showKid2 = localFrame >= 438 && localFrame < 553;
  const showLucian = localFrame >= 553;

  // Disposable small VFX geometries (fizzle orb, smoke puff, fireball impact shock sphere)
  const vfxAssets = useMemo(() => {
    const fizzleGeo = new THREE.SphereGeometry(0.14, 14, 12);
    const puffGeo = new THREE.SphereGeometry(0.12, 10, 8);
    const shockGeo = new THREE.SphereGeometry(1.0, 22, 18);
    const fizzleMat = new THREE.MeshBasicMaterial({
      color: '#ff962e',
      transparent: true,
      opacity: 0.9,
      toneMapped: false,
    });
    const puffMat = new THREE.MeshBasicMaterial({
      color: '#e0e2e8',
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const shockMat = new THREE.MeshBasicMaterial({
      color: '#ff9e2c',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    return {fizzleGeo, puffGeo, shockGeo, fizzleMat, puffMat, shockMat};
  }, []);

  useEffect(() => {
    return () => {
      vfxAssets.fizzleGeo.dispose();
      vfxAssets.puffGeo.dispose();
      vfxAssets.shockGeo.dispose();
      vfxAssets.fizzleMat.dispose();
      vfxAssets.puffMat.dispose();
      vfxAssets.shockMat.dispose();
    };
  }, [vfxAssets]);

  // --- Lucas plaza hero pose ("sword up, chin out") ---
  const lucasPose = makeHeroSwordUpPose(tSec, 11);
  const lucasEye: EyeMode = isDkdBlink(rawFrame, 11) ? 'blink' : 'smug_closed_eyes';

  // --- Kid 1 rock throw & comical bounce physics ---
  const kid1Pose = makeRockThrowPose(localFrame, tSec);
  const kid1Eye: EyeMode =
    localFrame >= 378 && localFrame < 402
      ? 'hit_shock'
      : isDkdBlink(rawFrame, 31)
        ? 'blink'
        : localFrame >= 402
          ? 'wide_nervous'
          : 'focused_glare';
  const kid1Brow: BrowMode = localFrame >= 378 ? 'worried' : 'furrowed';
  const kid1Mouth: MouthCue =
    localFrame >= 378 && localFrame < 404 ? 'hit_shock' : localFrame >= 404 ? 'E' : 'grit_teeth';

  let rockPos: [number, number, number] = [0.22, 1.55, 1.85];
  let rockRot: [number, number, number] = [0, 0, 0];
  let rockVisible = false;
  if (showKid1 && localFrame >= 352) {
    rockVisible = true;
    if (localFrame < 378) {
      // Flight forward toward concentric runic barrier at [0, 3.2, -5.8]
      const u = clamp01((localFrame - 352) / 26);
      rockPos = [
        lerp(0.26, 0.0, u),
        lerp(1.62, 3.18, u) + Math.sin(u * Math.PI) * 0.95,
        lerp(1.78, -5.75, u),
      ];
      rockRot = [u * 9.0, u * 6.0, 0];
    } else if (localFrame < 412) {
      // *BOING!* Comical high rebound arcing back toward kid 1's feet!
      const u = clamp01((localFrame - 378) / 34);
      rockPos = [
        lerp(0.0, 0.62, u),
        lerp(3.18, 0.14, u) + Math.sin(u * Math.PI) * 2.15,
        lerp(-5.75, 1.35, u),
      ];
      rockRot = [u * -18.0, u * 12.0, u * 8.0];
    } else {
      // Double mini-hop settle onto marble tiles
      const u = clamp01((localFrame - 412) / 20);
      const hop = Math.abs(Math.sin(u * Math.PI * 2)) * (1 - u) * 0.42;
      rockPos = [lerp(0.62, 0.78, u), 0.14 + hop, lerp(1.35, 1.72, u)];
      rockRot = [u * -5.0, u * 3.0, 0];
    }
  }

  // --- Kid 2 chanting & fizzling orange glow ---
  const kid2Pose = makeChantKidPose(localFrame, tSec);
  const kid2Chanting = localFrame >= 444 && localFrame < 516;
  const kid2Eye: EyeMode = kid2Chanting
    ? isDkdBlink(rawFrame, 47)
      ? 'blink'
      : 'focused_glare'
    : 'half_lidded';
  const kid2Brow: BrowMode = kid2Chanting ? 'intense_snarl' : 'worried';
  const chantStep = Math.floor(localFrame / 4) % 5;
  const kid2Mouth: MouthCue = kid2Chanting
    ? chantStep === 0
      ? 'A'
      : chantStep === 1
        ? 'D'
        : chantStep === 2
          ? 'C'
          : chantStep === 3
            ? 'E'
            : 'F'
    : 'X';

  const fizzleScale = kid2Chanting
    ? (0.55 + Math.sin(tSec * 22.0) * 0.25) * smoothstep01(448, 466, localFrame) * (1 - smoothstep01(504, 518, localFrame))
    : 0;
  const puffActive = localFrame >= 514 && localFrame < 548;
  const puffProg = clamp01((localFrame - 514) / 34);
  vfxAssets.puffMat.opacity = puffActive ? (1 - puffProg) * 0.55 : 0;

  // --- Lucian noble entrance, hair flip, fireball charge & launch ---
  const lucianZ = localFrame < 602 ? lerp(5.2, 2.4, smoothstep01(553, 602, localFrame)) : 2.4;
  const lucianRotY =
    localFrame < 602
      ? Math.PI * 0.92
      : localFrame < 638
        ? lerp(Math.PI * 0.92, 0.36, smoothstep01(602, 616, localFrame))
        : localFrame < 765
          ? lerp(0.36, Math.PI, smoothstep01(638, 650, localFrame))
          : lerp(Math.PI, 0.28, smoothstep01(795, 818, localFrame));
  const lucianPose = makeLucianPose(localFrame, tSec);
  const lucianEye: EyeMode =
    localFrame >= 604 && localFrame < 636
      ? 'smug_closed_eyes'
      : localFrame >= 862
        ? 'smug_closed_eyes'
        : isDkdBlink(rawFrame, 73)
          ? 'blink'
          : 'half_lidded';
  const lucianBrow: BrowMode =
    localFrame >= 638 && localFrame < 745 ? 'furrowed' : 'skeptical';
  const lucianMouth: MouthCue =
    localFrame >= 644 && localFrame < 745 ? 'smirk_half' : 'smug_smile';

  // Fireball VFX charging above Lucian's raised hand -> hurling straight into grass crater!
  const fbVisible = localFrame >= 638 && localFrame < 763;
  let fbPos: [number, number, number] = [0, 3.0, 2.1];
  let fbScale = 0.01;
  if (localFrame >= 638 && localFrame < 725) {
    const chg = smoothstep01(638, 706, localFrame);
    fbScale = lerp(0.14, 1.48, chg);
    fbPos = [-0.46, lerp(2.55, 3.35, chg) + Math.sin(tSec * 7.0) * 0.06, 2.1];
  } else if (localFrame >= 725 && localFrame < 763) {
    const u = clamp01((localFrame - 725) / 33);
    fbScale = lerp(1.48, 1.18, u);
    fbPos = [
      lerp(-0.46, 0, u),
      lerp(3.15, 0.42, u) + Math.sin(u * Math.PI) * 0.72,
      lerp(1.9, CRATER_POS[2], u),
    ];
  }

  // Impact flash shockwave sphere fading out right as SoupBowlCrater appears
  const impactProg = clamp01((localFrame - 756) / 24);
  const showImpactFlash = localFrame >= 756 && localFrame < 782;
  vfxAssets.shockMat.opacity = showImpactFlash ? (1 - impactProg) * 0.85 : 0;

  // Grass scorches dramatically black as fireball crosses & explodes!
  const grassCharred = lerp(0, 0.85, smoothstep01(718, 774, localFrame));
  const showCrater = localFrame >= 758;

  // Crowd mood flips to roaring cheer at s_cheer (local 858 / raw 3660)!
  const arenaCrowdMode = localFrame >= 858 ? 'cheer' : 'stare';
  const arenaCrowdLook: [number, number, number] =
    localFrame >= 858 ? [0, 1.8, 2.4] : [0, 2.2, -5.0];

  return (
    <group visible={visible} name="act09_academy_exam">
      {/* === SUB-BIOME A: MAJESTIC ACADEMY PLAZA & GOLDEN ORION STATUE (local 0..191) === */}
      <group visible={showPlaza}>
        <AcademyPlazaStatue visible={showPlaza} tSec={tSec} />

        <group visible={showLucasPlaza}>
          <CelActorRig
            dna={LUCAS_DNA}
            position={[0, 0, 2.4]}
            rotationY={0.22}
            pose={lucasPose}
            eye={lucasEye}
            brow="neutral"
            mouth="smug_smile"
            warmRimHex="#ffe59e"
            headSocketChild={<LucasHairStreak visible />}
            rightHandSocketChild={
              <group position={[0, -0.02, 0.04]} rotation={[2.20, 0, 0]}>
                <WoodenPracticeSword visible scale={0.92} />
              </group>
            }
          />
          <CrowdPool
            positions={PLAZA_CROWD_POSITIONS}
            lookAt={[0, 1.8, 2.4]}
            mode="stare"
            tSec={tSec}
            seed={901}
            palette="academy"
            visible={showLucasPlaza}
          />
        </group>
      </group>

      {/* === SUB-BIOME B: ROYAL ACADEMY EXAM ARENA (local 192..965) === */}
      <group visible={showArena}>
        <AcademyExamArena
          visible={showArena}
          tSec={tSec}
          grassCharred={grassCharred}
          wallAndMountainErased={0}
        />

        <StoneTarget10Layer
          visible={showArena}
          tSec={tSec}
          position={TARGET_POS}
          erased={0}
        />

        <CrowdPool
          positions={ARENA_CROWD_POSITIONS}
          lookAt={arenaCrowdLook}
          mode={arenaCrowdMode}
          tSec={tSec}
          seed={909}
          palette="academy"
          visible={showArena}
        />

        {/* Kid 1: Red-haired rock thrower */}
        <ExamKidRig
          variant="kid1_red"
          position={[0, 0, 2.2]}
          rotationY={Math.PI}
          pose={kid1Pose}
          eye={kid1Eye}
          brow={kid1Brow}
          mouth={kid1Mouth}
          visible={showKid1}
        />
        <ThrowingRock
          visible={rockVisible}
          position={rockPos}
          rotation={rockRot}
          scale={1.35}
        />

        {/* Kid 2: Yellow-scarf spellcaster chanting with fizzling glow */}
        <ExamKidRig
          variant="kid2_yellow"
          position={[0, 0, 2.2]}
          rotationY={Math.PI}
          pose={kid2Pose}
          eye={kid2Eye}
          brow={kid2Brow}
          mouth={kid2Mouth}
          visible={showKid2}
        />
        <group position={[0, 1.65, 1.42]} visible={showKid2 && fizzleScale > 0.01}>
          <mesh
            geometry={vfxAssets.fizzleGeo}
            material={vfxAssets.fizzleMat}
            scale={[
              Math.max(0.001, fizzleScale),
              Math.max(0.001, fizzleScale),
              Math.max(0.001, fizzleScale),
            ]}
          />
        </group>
        <group
          position={[0, 1.68 + puffProg * 0.65, 1.42]}
          visible={showKid2 && puffActive}
        >
          <mesh
            geometry={vfxAssets.puffGeo}
            material={vfxAssets.puffMat}
            scale={[0.8 + puffProg * 1.4, 0.8 + puffProg * 1.4, 0.8 + puffProg * 1.4]}
          />
        </group>

        {/* Smug purple-haired noble Lucian */}
        <LucianRig
          position={[0, 0, lucianZ]}
          rotationY={lucianRotY}
          pose={lucianPose}
          eye={lucianEye}
          brow={lucianBrow}
          mouth={lucianMouth}
          visible={showLucian}
        />

        {/* Blazing cel-shaded fireball */}
        <LucianFireballVfx
          visible={fbVisible}
          position={fbPos}
          scale={fbScale}
          tSec={tSec}
        />

        {/* Expanding orange flash right at BOOM moment */}
        <mesh
          visible={showImpactFlash}
          position={[CRATER_POS[0], 0.9, CRATER_POS[2]]}
          geometry={vfxAssets.shockGeo}
          material={vfxAssets.shockMat}
          scale={[0.8 + impactProg * 3.8, 0.6 + impactProg * 2.4, 0.8 + impactProg * 3.8]}
        />

        {/* Hilariously tiny steaming soup-bowl crater */}
        <SoupBowlCrater
          visible={showCrater}
          tSec={tSec}
          position={CRATER_POS}
          scale={1.08}
        />
      </group>
    </group>
  );
};
