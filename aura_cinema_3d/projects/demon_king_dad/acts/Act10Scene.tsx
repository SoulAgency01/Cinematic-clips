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
import {AcademyExamArena} from '../biomes/academy_exam_arena';
import {LucianRig} from '../cast/NobleAndHeroRigs';
import {CrowdPool} from '../cast/CrowdPool';
import {TheCowRig} from '../cast/CowAndChickRigs';
import {LucasBracelets, LucasHairStreak} from '../cast/LucasAccessories';
import {SoupBowlCrater, StoneTarget10Layer} from '../props/ExamAndArenaProps';
import {BlackFlameWisp, VoidAnnihilationSphere} from '../vfx/BlackFlameAndVoid';

const LUCAS_DNA = lucasJson as CharacterDNA;

const TARGET_POS: [number, number, number] = [0, 0, -8.5];
const CRATER_POS: [number, number, number] = [0, 0, -5.6];
const VOID_CENTER: [number, number, number] = [0, 4.6, -12.5];
const COW_POS: [number, number, number] = [0, 0, -14.8];

// Starting world position of Lucas's raised right fingertip when standing at [0, 0, 2.6], rotY = Math.PI
const FINGERTIP_RELEASE_WORLD: [number, number, number] = [-0.11, 2.01, 2.10];
const TARGET_BOOP_WORLD: [number, number, number] = [0, 3.45, -7.85];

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

function makeNervousLucasPose(localFrame: number, tSec: number): ActorPose {
  const p = clonePose(evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 19}));
  const tremble = Math.sin(tSec * 24.0) * 0.012;
  const stepForward = smoothstep01(104, 142, localFrame);
  const stride = Math.sin((localFrame - 104) * 0.24) * Math.sin(stepForward * Math.PI);

  p.hipsPos.y = Math.abs(stride) * 0.025 - 0.025;
  p.chestRot.x = 0.06 + tremble;
  p.headRot = {x: 0.06, y: Math.sin(tSec * 2.1) * 0.06, z: tremble * 1.4};
  // Both wrists brought nervously together in front of torso so LucasBracelets clearly encircles them
  p.leftShoulderRot = {x: -0.52, y: 0, z: 0.48 + tremble};
  p.leftForearmRot = {x: -0.62, y: 0, z: 0.28};
  p.leftHandPose = 'fist_brace';
  p.rightShoulderRot = {x: -0.52, y: 0, z: -0.48 - tremble};
  p.rightForearmRot = {x: -0.62, y: 0, z: -0.28};
  p.rightHandPose = 'fist_brace';
  p.leftHipRot.x = stride * 0.26;
  p.rightHipRot.x = -stride * 0.26;
  return p;
}

function makeFingerPointPose(localFrame: number, tSec: number): ActorPose {
  const p = clonePose(evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 19}));
  const raise = smoothstep01(147, 178, localFrame);
  const blowTilt = Math.sin(clamp01((localFrame - 222) / 28) * Math.PI) * 0.06;

  p.chestRot = {x: 0.02 + blowTilt * 0.5, y: 0, z: 0};
  p.headRot = {x: 0.04 + blowTilt, y: 0.06, z: 0};
  // Right hand lifted cleanly to lip height with single extended index finger (`point_accuse`)
  p.rightShoulderRot = {
    x: lerp(-0.18, -1.72, raise),
    y: 0,
    z: lerp(-0.14, -0.58, raise),
  };
  p.rightForearmRot = {x: 0, y: 0, z: 0};
  p.rightWristRot = {x: 0, y: 0, z: 0};
  p.rightHandPose = 'point_accuse';
  p.leftShoulderRot = {x: 0.06, y: 0, z: 0.14};
  p.leftForearmRot = {x: -0.18, y: 0, z: 0};
  p.leftHandPose = 'relaxed';
  return p;
}

function makeSheepishSorryPose(tSec: number, voiceRms: number): ActorPose {
  const p = clonePose(evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 19}));
  const wobble = Math.sin(tSec * 4.5) * 0.045;
  p.hipsRot = {x: 0, y: -0.06, z: 0.03};
  p.chestRot = {x: 0.05, y: 0.04, z: -0.02};
  p.headRot = {x: -0.04 + voiceRms * 0.05, y: 0.04, z: 0.10};
  // Sheepish raised palm wave ("Sorry, can I try again?")
  p.rightShoulderRot = {x: -0.82, y: -0.12, z: -0.56 + wobble};
  p.rightForearmRot = {x: -0.92, y: 0, z: 0.18};
  p.rightWristRot = {x: 0.12, y: 0.18, z: wobble * 1.4};
  p.rightHandPose = 'open_gesture';
  // Left hand tucked shyly near stomach
  p.leftShoulderRot = {x: -0.12, y: 0, z: 0.24};
  p.leftForearmRot = {x: -0.46, y: 0, z: -0.28};
  p.leftHandPose = 'open_gesture';
  return p;
}

function makeHorrifiedLucianPose(tSec: number): ActorPose {
  const p = clonePose(evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 73}));
  const tremor = Math.sin(tSec * 28.0) * 0.016;
  p.hipsPos.y = -0.05;
  p.spineRot = {x: -0.12, y: 0, z: tremor};
  p.chestRot = {x: -0.14, y: 0, z: -tremor};
  p.headRot = {x: -0.16, y: 0, z: tremor * 1.6};
  p.leftShoulderRot = {x: -1.32, y: 0, z: 0.56};
  p.leftForearmRot = {x: -0.68, y: 0, z: 0};
  p.leftHandPose = 'open_gesture';
  p.rightShoulderRot = {x: -1.32, y: 0, z: -0.56};
  p.rightForearmRot = {x: -0.68, y: 0, z: 0};
  p.rightHandPose = 'open_gesture';
  p.scarfSway = {x: 0.12, y: 0, z: tremor * 2.5};
  return p;
}

function getDriftingWispPos(localFrame: number): [number, number, number] {
  const u = clamp01((localFrame - 242) / (432 - 242));
  const arcX = Math.sin(u * Math.PI * 1.5) * 0.14;
  const bobY = Math.sin(u * Math.PI * 4.0) * 0.16;
  return [
    lerp(FINGERTIP_RELEASE_WORLD[0], TARGET_BOOP_WORLD[0], u) + arcX,
    lerp(FINGERTIP_RELEASE_WORLD[1], TARGET_BOOP_WORLD[1], u) + bobY,
    lerp(FINGERTIP_RELEASE_WORLD[2], TARGET_BOOP_WORLD[2], u),
  ];
}

export function evaluateAct10(props: ActSceneProps): ActRenderOutput {
  const {localFrame} = props;

  // Base sunny daylight matching Act 9's exam arena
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

  if (localFrame < 147) {
    // 10A: Pale sweating Lucas nervously stepping forward with glowing bracelets & candle visualization
    const u = smoothstep01(0, 146, localFrame);
    const zTrack = lerp(4.1, 2.6, smoothstep01(104, 142, localFrame));
    camera = {
      pos: lerpVec3([1.48, 2.02, zTrack + 2.55], [1.22, 1.98, zTrack + 2.25], u),
      look: [0.06, 1.96, zTrack],
      fov: 45,
    };
  } else if (localFrame < 297) {
    // 10B: Tight close-up on silent calm Lucas extending one finger with tiny black flame & puffing lips
    const u = smoothstep01(147, 296, localFrame);
    camera = {
      pos: lerpVec3([-1.58, 2.18, 1.25], [-1.35, 2.14, 1.48], u),
      look: [0.04, 2.08, 2.42],
      fov: lerp(40, 36, u),
    };
  } else if (localFrame < 432) {
    // 10C: Smooth tracking side-shot following the tiny black flame lazily drifting across the arena
    const wisp = getDriftingWispPos(localFrame);
    const u = smoothstep01(297, 431, localFrame);
    camera = {
      pos: [lerp(4.6, 5.2, u), wisp[1] + lerp(0.18, 0.55, u), wisp[2] + lerp(1.55, 2.6, u)],
      look: [wisp[0], wisp[1] - 0.08, wisp[2] - lerp(0.35, 1.1, u)],
      fov: lerp(45, 48, u),
    };
  } else if (localFrame < 612) {
    // 10D: SILENT VOID ANNIHILATION — wide pullback as pitch-black rimmed orb erases target, wall & mountain!
    const u = smoothstep01(432, 611, localFrame);
    const voidMood = smoothstep01(442, 478, localFrame) * (1 - smoothstep01(578, 610, localFrame));
    lighting.bgHex = voidMood > 0.35 ? '#352f4c' : '#84c5f2';
    lighting.fogHex = voidMood > 0.35 ? '#463f62' : '#cde6fa';
    lighting.fogDensity = lerp(0.0085, 0.012, voidMood);
    lighting.keyIntensity = lerp(2.35, 1.35, voidMood);
    lighting.rimColor = voidMood > 0.35 ? '#d498ff' : '#ffe79e';
    lighting.rimIntensity = lerp(0.72, 1.25, voidMood);

    camera = {
      pos: lerpVec3([7.8, 3.8, 12.2], [6.8, 4.4, 15.2], u),
      look: [0, 4.7, -12.0],
      fov: lerp(52, 56, u),
    };
  } else if (localFrame < 714) {
    // 10E: Void clears -> adorable blocky black-and-white Cow calmly standing on terraced orange dirt!
    const u = smoothstep01(612, 713, localFrame);
    camera = {
      pos: lerpVec3([0.82, 2.38, -3.6], [0.42, 2.15, -7.2], u),
      look: [0, 2.28, -14.8],
      fov: lerp(48, 42, u),
    };
  } else {
    // 10F: Sheepish Lucas ("Sorry, can I try again?") backed by horrified Lucian, frozen crowd & empty cow gap!
    const u = smoothstep01(714, 786, localFrame);
    camera = {
      pos: lerpVec3([0.95, 2.02, 5.45], [0.78, 2.04, 5.1], u),
      look: [-0.35, 1.95, 1.0],
      fov: 44,
    };
  }

  return {camera, lighting};
}

export const Act10Scene: React.FC<ActSceneProps> = ({
  rawFrame,
  localFrame,
  tSec,
  voiceRms,
  mouths,
  visible,
}) => {
  // Void & erasure exact timelines
  const targetErased = smoothstep01(436, 488, localFrame);
  const wallAndMountainErased = smoothstep01(465, 580, localFrame);
  const voidExpand = lerp(0.1, 14.5, smoothstep01(432, 540, localFrame));
  const voidShrink = smoothstep01(560, 610, localFrame);
  const voidRadius = localFrame < 432 || localFrame > 611 ? 0 : lerp(voidExpand, 0.01, voidShrink);
  const voidRimOpacity = 1 - smoothstep01(598, 612, localFrame);

  // Disposable tiny prop geometries (sweat drops, thought-bubble candle, gentle breath puff)
  const tinyAssets = useMemo(() => {
    const sweatGeo = new THREE.SphereGeometry(0.036, 10, 8);
    const cloudGeo = new THREE.SphereGeometry(0.32, 14, 12);
    const candleGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.34, 12);
    const wickGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.05, 6);
    const puffGeo = new THREE.TorusGeometry(0.08, 0.018, 8, 18);

    const sweatMat = new THREE.MeshBasicMaterial({color: '#9ee6ff', transparent: true, opacity: 0.92});
    const cloudMat = new THREE.MeshBasicMaterial({color: '#f8fafc', transparent: true, opacity: 0.86});
    const candleMat = new THREE.MeshStandardMaterial({color: '#f8f5ec', roughness: 0.48});
    const wickMat = new THREE.MeshBasicMaterial({color: '#222026'});
    const puffMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    return {
      sweatGeo,
      cloudGeo,
      candleGeo,
      wickGeo,
      puffGeo,
      sweatMat,
      cloudMat,
      candleMat,
      wickMat,
      puffMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      tinyAssets.sweatGeo.dispose();
      tinyAssets.cloudGeo.dispose();
      tinyAssets.candleGeo.dispose();
      tinyAssets.wickGeo.dispose();
      tinyAssets.puffGeo.dispose();
      tinyAssets.sweatMat.dispose();
      tinyAssets.cloudMat.dispose();
      tinyAssets.candleMat.dispose();
      tinyAssets.wickMat.dispose();
      tinyAssets.puffMat.dispose();
    };
  }, [tinyAssets]);

  // --- Lucas state across phases ---
  const showLucas = localFrame < 297 || localFrame >= 714;
  const lucasZ =
    localFrame < 147 ? lerp(4.1, 2.6, smoothstep01(104, 142, localFrame)) : 2.6;
  const lucasRotY =
    localFrame < 147
      ? 0.24
      : localFrame < 297
        ? Math.PI
        : 0.14;

  const lucasPose =
    localFrame < 147
      ? makeNervousLucasPose(localFrame, tSec)
      : localFrame < 297
        ? makeFingerPointPose(localFrame, tSec)
        : makeSheepishSorryPose(tSec, voiceRms);

  const isBlowing = localFrame >= 224 && localFrame < 258;
  const lucasEye: EyeMode = isDkdBlink(rawFrame, 19)
    ? 'blink'
    : localFrame < 147
      ? 'wide_nervous'
      : localFrame < 297
        ? 'neutral'
        : 'shy_softened_eyes';
  const lucasBrow: BrowMode =
    localFrame < 147 ? 'worried' : localFrame < 297 ? 'neutral' : 'worried';
  const lucasMouth: MouthCue =
    localFrame < 147
      ? 'E'
      : localFrame < 297
        ? isBlowing
          ? 'F'
          : 'X'
        : mouths.lucas;

  // Thought bubble candle visualization upper-right corner during 10A ("It's the one I use for candles.")
  const showCandleThought = localFrame >= 76 && localFrame < 147;
  const thoughtPop = smoothstep01(76, 92, localFrame) * (1 - smoothstep01(136, 146, localFrame));

  // Gentle breath puff expanding from Lucas's lips toward his fingertip flame at local 232 (raw 4000)
  const showBreathPuff = localFrame >= 228 && localFrame < 262;
  const puffProg = clamp01((localFrame - 228) / 34);
  tinyAssets.puffMat.opacity = showBreathPuff ? Math.sin(puffProg * Math.PI) * 0.62 : 0;

  // Black flame sits locked to fingertip socket (172..241) then drifts lazily across field (242..431)
  const flameOnFinger = localFrame >= 172 && localFrame < 242;
  const flameDrifting = localFrame >= 242 && localFrame < 432;
  const driftingWispPos = getDriftingWispPos(localFrame);
  const driftingWispScale = lerp(0.52, 0.86, smoothstep01(242, 315, localFrame));

  // Background crowd & Lucian continuity
  const showShockEnding = localFrame >= 714;
  const crowdMode = showShockEnding ? 'shock' : 'stare';
  const crowdLook: [number, number, number] =
    localFrame < 432
      ? localFrame >= 297
        ? driftingWispPos
        : [0, 1.8, 2.6]
      : [0, 2.6, -12.0];

  const showLucian = localFrame >= 297 && localFrame < 432 || showShockEnding;
  const lucianPos: [number, number, number] = showShockEnding ? [-2.25, 0, 0.25] : [-4.5, 0, 2.1];
  const lucianRotY = showShockEnding ? 0.14 : Math.PI * 0.72;
  const lucianPose = showShockEnding
    ? makeHorrifiedLucianPose(tSec)
    : evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 73});
  const lucianEye: EyeMode = showShockEnding ? 'stunned_jaw_drop' : 'suspicious_squint';
  const lucianBrow: BrowMode = showShockEnding ? 'raised' : 'skeptical';
  const lucianMouth: MouthCue = showShockEnding ? 'stunned_jaw_drop' : 'X';

  // Crater from Act 9 lingers until void swallows the lawn
  const showResidualCrater = wallAndMountainErased < 0.3;
  // Cow appears calmly once the void begins clearing / fully revealed
  const showCow = localFrame >= 596;
  // Hide ground crowd only during the wide cow punchline closeup so camera stays clean
  const showCrowd = localFrame < 612 || localFrame >= 714;

  const braceletGlow = 0.75 + Math.sin(tSec * 4.2) * 0.25;
  const sweatSlide = ((localFrame % 36) / 36) * 0.16;

  return (
    <group visible={visible} name="act10_black_flame_void_and_cow">
      <AcademyExamArena
        visible={visible}
        tSec={tSec}
        grassCharred={0.85}
        wallAndMountainErased={wallAndMountainErased}
      />

      <StoneTarget10Layer
        visible={targetErased < 0.995}
        tSec={tSec}
        position={TARGET_POS}
        erased={targetErased}
      />

      <SoupBowlCrater
        visible={showResidualCrater}
        tSec={tSec}
        position={CRATER_POS}
        scale={1.08}
      />

      {/* Adorable blocky black-and-white Mountain Cow standing calmly where the mountain used to be */}
      <TheCowRig
        visible={showCow}
        position={COW_POS}
        rotationY={0.18}
        tSec={tSec}
        scale={1.85}
      />

      {/* Arena onlookers */}
      <CrowdPool
        visible={showCrowd}
        positions={ARENA_CROWD_POSITIONS}
        lookAt={crowdLook}
        mode={crowdMode}
        tSec={tSec}
        seed={1010}
        palette="academy"
      />

      {/* Rival noble Lucian watching confusedly then frozen in jaw-drop horror */}
      <LucianRig
        visible={showLucian}
        position={lucianPos}
        rotationY={lucianRotY}
        pose={lucianPose}
        eye={lucianEye}
        brow={lucianBrow}
        mouth={lucianMouth}
      />

      {/* Lucas */}
      <group visible={showLucas}>
        <CelActorRig
          dna={LUCAS_DNA}
          position={[0, 0, lucasZ]}
          rotationY={lucasRotY}
          pose={lucasPose}
          eye={lucasEye}
          brow={lucasBrow}
          mouth={lucasMouth}
          warmRimHex={localFrame < 147 ? '#bceeff' : '#ffe2a6'}
          headSocketChild={
            <group>
              <LucasHairStreak visible />
              {/* Comic anime blue sweat drops sliding down Lucas's temple during 10A */}
              {localFrame < 147 && (
                <group position={[0.31, 0.14 - sweatSlide, 0.18]} scale={[0.85, 1.45, 0.85]}>
                  <mesh geometry={tinyAssets.sweatGeo} material={tinyAssets.sweatMat} />
                </group>
              )}
              {localFrame < 147 && (
                <group position={[-0.29, 0.20 - sweatSlide * 0.6, 0.16]} scale={[0.62, 1.15, 0.62]}>
                  <mesh geometry={tinyAssets.sweatGeo} material={tinyAssets.sweatMat} />
                </group>
              )}
            </group>
          }
          rightHandSocketChild={
            <group position={[-0.046, -0.015, 0.215]} rotation={[1.72, 0, 0]}>
              <BlackFlameWisp
                position={[0, 0, 0]}
                scale={0.48}
                tSec={tSec}
                visible={flameOnFinger}
              />
            </group>
          }
        />

        {/* Silver limiter rune bracelets aligned precisely around Lucas's clasped nervous wrists in 10A */}
        <group
          visible={localFrame < 147}
          position={[0, 0, lucasZ]}
          rotation={[0, lucasRotY, 0]}
        >
          <group
            position={[0, 1.38 + lucasPose.hipsPos.y * 0.96, 0.37]}
            rotation={[-Math.PI / 2 + 0.32, 0, 0]}
            scale={[1.08, 1.0, 1.0]}
          >
            <LucasBracelets visible={localFrame < 147} glowIntensity={braceletGlow} />
          </group>
        </group>

        {/* Thought-bubble visualization of a tiny white candle with BlackFlameWisp in upper frame corner */}
        <group
          visible={showCandleThought}
          position={[0.66, 2.58, lucasZ + 0.18]}
          rotation={[0, 0.28, 0]}
          scale={[
            Math.max(0.001, thoughtPop),
            Math.max(0.001, thoughtPop),
            Math.max(0.001, thoughtPop),
          ]}
        >
          {/* Soft thought cloud puffs */}
          <mesh position={[0, 0, -0.14]} scale={[1.38, 1.28, 0.45]} geometry={tinyAssets.cloudGeo} material={tinyAssets.cloudMat} />
          <mesh position={[-0.24, -0.12, -0.12]} scale={[0.72, 0.68, 0.4]} geometry={tinyAssets.cloudGeo} material={tinyAssets.cloudMat} />
          <mesh position={[0.24, -0.10, -0.12]} scale={[0.76, 0.66, 0.4]} geometry={tinyAssets.cloudGeo} material={tinyAssets.cloudMat} />
          {/* Trailing mini thought dot leading from Lucas's forehead */}
          <mesh position={[-0.32, -0.34, -0.05]} scale={[0.22, 0.22, 0.22]} geometry={tinyAssets.cloudGeo} material={tinyAssets.cloudMat} />
          {/* Tiny white wax candle */}
          <mesh position={[0, -0.12, 0.04]} geometry={tinyAssets.candleGeo} material={tinyAssets.candleMat} />
          <mesh position={[0, 0.07, 0.04]} geometry={tinyAssets.wickGeo} material={tinyAssets.wickMat} />
          <BlackFlameWisp position={[0, 0.08, 0.04]} scale={0.44} tSec={tSec} visible={showCandleThought} />
        </group>

        {/* Gentle translucent breath puff drifting from lips toward the fingertip black flame at local 232 */}
        <mesh
          visible={showBreathPuff}
          position={[
            lerp(0.0, -0.11, puffProg),
            lerp(2.05, 2.01, puffProg),
            lerp(2.26, 1.96, puffProg),
          ]}
          rotation={[0, 0, 0]}
          geometry={tinyAssets.puffGeo}
          material={tinyAssets.puffMat}
          scale={[0.55 + puffProg * 1.45, 0.55 + puffProg * 1.45, 0.55 + puffProg * 1.45]}
        />
      </group>

      {/* Drifting black flame gliding across the sunny exam arena toward StoneTarget10Layer */}
      <BlackFlameWisp
        visible={flameDrifting}
        position={driftingWispPos}
        scale={driftingWispScale}
        tSec={tSec}
      />

      {/* Silent pitch-black glowing-rimmed Void Annihilation Sphere erasing target, wall & mountain */}
      <VoidAnnihilationSphere
        visible={voidRadius > 0.01}
        position={VOID_CENTER}
        radius={voidRadius}
        rimOpacity={voidRimOpacity}
        tSec={tSec}
      />
    </group>
  );
};
