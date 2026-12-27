import type {} from '@react-three/fiber';
import React from 'react';
import {AbsoluteFill} from 'remotion';
import type {CharacterDNA} from '../../../engine/types/characterDNA';
import type {ActorPose} from '../../../engine/ChoreographyLibrary';
import type {BrowMode, EyeMode} from '../../../engine/FaceDecalSystem';
import {CelActorRig} from '../../../v4/actors/CelActorRig';
import {evaluateLifeMotionAt} from '../../../v4/motion/LifeMotionLibrary';
import type {ActRenderOutput, ActSceneProps, DkdCameraPose, DkdLightingMood} from '../types';
import {isDkdBlink, lerp, lerpVec3, smoothstep01} from '../timeline';
import lucasJson from '../cast/lucas.json';
import {VarrethFarmerRig} from '../cast/VarrethFarmerRig';
import {LucasBracelets, LucasHairStreak} from '../cast/LucasAccessories';
import {MountainCottageExterior} from '../biomes/mountain_cottage_exterior';
import {SpaceMoonBarn} from '../biomes/space_moon_barn';
import {SneezeShockwave} from '../vfx/SpatialRiftAndRiverWave';

const LUCAS_DNA = lucasJson as CharacterDNA;

// Exact young Lucas wrist pose alignment so LucasBracelets (side * 0.145) hug both wrists cleanly
const YOUNG_LUCAS_POS: [number, number, number] = [-0.48, 0, 0.72];
const YOUNG_LUCAS_ROT_Y = 0.62;
const YOUNG_LUCAS_SCALE = 0.72;

const SNEEZE_LIGHTING: DkdLightingMood = {
  bgHex: '#92c8f5',
  fogHex: '#d4ecff',
  fogDensity: 0.0085,
  keyColor: '#fff5de',
  keyIntensity: 2.15,
  keyPos: [9, 13, 8],
  hemiSky: '#a8d8ff',
  hemiGround: '#5d8a47',
  hemiIntensity: 1.05,
  rimColor: '#ffe7b8',
  rimIntensity: 0.8,
};

const SPACE_LIGHTING: DkdLightingMood = {
  bgHex: '#04060d',
  fogHex: '#04060d',
  fogDensity: 0.004,
  keyColor: '#fff8eb',
  keyIntensity: 2.45,
  keyPos: [14, 10, 8],
  hemiSky: '#5ca8ff',
  hemiGround: '#1a2033',
  hemiIntensity: 0.55,
  rimColor: '#6cc4ff',
  rimIntensity: 1.25,
};

const SUNSET_LIGHTING: DkdLightingMood = {
  bgHex: '#ee8852',
  fogHex: '#e6986a',
  fogDensity: 0.015,
  keyColor: '#ffbe74',
  keyIntensity: 2.35,
  keyPos: [7.5, 4.2, -5.5],
  hemiSky: '#ffd39c',
  hemiGround: '#6e3f32',
  hemiIntensity: 1.02,
  rimColor: '#ffdf9e',
  rimIntensity: 1.48,
};

function makeYoungSneezePose(localFrame: number, tSec: number): ActorPose {
  const base = evaluateLifeMotionAt({
    preset: 'relaxed_idle',
    tSec,
    seed: 61,
  });

  if (localFrame < 14) {
    // Wind-up inhale ("Ah... Ah...")
    const wind = smoothstep01(0, 13, localFrame);
    return {
      ...base,
      hipsPos: {x: 0, y: wind * 0.045, z: -wind * 0.04},
      spineRot: {x: -wind * 0.14, y: 0, z: 0},
      chestRot: {x: -wind * 0.24, y: 0, z: 0},
      headRot: {x: -wind * 0.36, y: 0, z: Math.sin(localFrame * 0.9) * 0.04 * wind},
      leftShoulderRot: {x: -0.22 - wind * 0.45, y: 0, z: -0.28 - wind * 0.32},
      leftForearmRot: {x: -0.45 - wind * 0.35, y: 0, z: 0.1},
      rightShoulderRot: {x: -0.22 - wind * 0.45, y: 0, z: 0.28 + wind * 0.32},
      rightForearmRot: {x: -0.45 - wind * 0.35, y: 0, z: -0.1},
      leftHandPose: 'open_gesture',
      rightHandPose: 'open_gesture',
    };
  }

  if (localFrame < 27) {
    // Explosive sneeze snap forward!
    const snap = smoothstep01(14, 17, localFrame) * (1 - 0.28 * smoothstep01(21, 27, localFrame));
    return {
      ...base,
      hipsPos: {x: 0, y: -snap * 0.08, z: snap * 0.08},
      spineRot: {x: snap * 0.28, y: 0, z: 0},
      chestRot: {x: snap * 0.38, y: 0, z: 0},
      headRot: {x: snap * 0.46, y: 0, z: 0},
      leftShoulderRot: {x: -0.78 * snap, y: 0, z: -0.42},
      leftForearmRot: {x: -0.25, y: 0, z: 0.08},
      rightShoulderRot: {x: -0.78 * snap, y: 0, z: 0.42},
      rightForearmRot: {x: -0.25, y: 0, z: -0.08},
      leftHandPose: 'fist_brace',
      rightHandPose: 'fist_brace',
    };
  }

  // Stunned tiny rebound staring at empty dirt pad
  const recover = smoothstep01(27, 40, localFrame);
  return {
    ...base,
    hipsPos: {x: 0, y: lerp(-0.05, 0, recover), z: lerp(0.05, 0, recover)},
    chestRot: {x: lerp(0.24, -0.02, recover), y: 0, z: 0},
    headRot: {x: lerp(0.22, -0.08, recover), y: 0, z: 0.05 * recover},
    leftShoulderRot: {x: 0.08, y: 0, z: -0.18 - 0.08 * recover},
    rightShoulderRot: {x: 0.08, y: 0, z: 0.18 + 0.08 * recover},
    leftForearmRot: {x: -0.35, y: 0, z: 0.08},
    rightForearmRot: {x: -0.35, y: 0, z: -0.08},
    leftHandPose: 'open_gesture',
    rightHandPose: 'open_gesture',
  };
}

function makeYoungBraceletPose(tSec: number): ActorPose {
  const base = evaluateLifeMotionAt({
    preset: 'relaxed_idle',
    tSec,
    seed: 67,
  });
  const breath = Math.sin(tSec * 2.1) * 0.014;
  return {
    ...base,
    chestRot: {x: 0.02 + breath, y: 0, z: 0},
    headRot: {x: -0.22, y: 0.14, z: -0.03},
    // Arms lifted cleanly forward bringing both wrists to (+/-0.145, 1.04, 0.252) world space
    leftShoulderRot: {x: -0.68 + breath, y: 0, z: 0.34},
    leftForearmRot: {x: -0.58, y: 0, z: 0.68},
    leftWristRot: {x: 0.1, y: 0, z: -0.12},
    rightShoulderRot: {x: -0.68 + breath, y: 0, z: -0.34},
    rightForearmRot: {x: -0.58, y: 0, z: -0.68},
    rightWristRot: {x: 0.1, y: 0, z: 0.12},
    leftHandPose: 'open_gesture',
    rightHandPose: 'open_gesture',
  };
}

function makeVarrethClaspPose(localFrame: number, tSec: number, voiceRms: number): ActorPose {
  const base = evaluateLifeMotionAt({
    preset: 'relaxed_idle',
    tSec,
    seed: 69,
    voiceRms,
  });
  // Gently clasp bracelets around local 140..162 (matching s_clink at local 151)
  const reachIn = smoothstep01(118, 152, localFrame);
  const settle = smoothstep01(162, 200, localFrame);
  const nod = voiceRms * Math.sin(tSec * 10.2) * 0.032;
  return {
    ...base,
    hipsPos: {x: 0, y: -0.18, z: 0.04},
    leftHipRot: {x: -0.36, y: 0.08, z: -0.04},
    leftShinRot: {x: 0.44, y: 0, z: 0},
    rightHipRot: {x: 0.14, y: -0.08, z: 0.04},
    rightShinRot: {x: 0.36, y: 0, z: 0},
    spineRot: {x: 0.32 - settle * 0.05, y: 0, z: 0},
    chestRot: {x: 0.22 - settle * 0.04, y: -0.06, z: 0},
    headRot: {x: -0.24 + nod, y: -0.04, z: 0.03},
    leftShoulderRot: {x: lerp(-0.82, -1.0, reachIn) + settle * 0.05, y: 0.14, z: 0.12},
    leftForearmRot: {x: lerp(-0.16, -0.22, reachIn), y: 0, z: 0.22},
    rightShoulderRot: {x: lerp(-0.82, -1.0, reachIn) + settle * 0.05, y: -0.14, z: -0.12},
    rightForearmRot: {x: lerp(-0.16, -0.22, reachIn), y: 0, z: -0.22},
    leftHandPose: 'open_gesture',
    rightHandPose: 'open_gesture',
  };
}

function buildSneezeFlashOverlay(localFrame: number): React.ReactNode {
  if (localFrame < 16 || localFrame > 24) return undefined;
  // Bright 2D white radial burst peaking at frames 18..20, smooth fade-out by 24
  const alpha =
    localFrame <= 19
      ? smoothstep01(16, 18.5, localFrame)
      : 1 - smoothstep01(19.5, 24, localFrame);
  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        background: `radial-gradient(circle at 58% 54%, rgba(255,255,255,${alpha.toFixed(3)}) 0%, rgba(255,250,232,${(alpha * 0.92).toFixed(3)}) 38%, rgba(255,244,210,${(alpha * 0.56).toFixed(3)}) 74%, rgba(255,255,255,${(alpha * 0.22).toFixed(3)}) 100%)`,
      }}
    />
  );
}

export function evaluateAct06(props: ActSceneProps): ActRenderOutput {
  const {localFrame} = props;

  if (localFrame < 60) {
    // Shot 6A: Small 7-year-old Lucas sneezes violently near the bright red barn
    const u = smoothstep01(0, 59, localFrame);
    const shakeDecay =
      localFrame >= 15 && localFrame <= 29
        ? 1 - smoothstep01(15, 29, localFrame)
        : 0;
    const shakeX = Math.sin(localFrame * 2.9) * 0.16 * shakeDecay;
    const shakeY = Math.cos(localFrame * 3.4) * 0.12 * shakeDecay;
    const basePos = lerpVec3([1.62, 1.72, 6.25], [1.45, 1.78, 6.55], u);
    const camera: DkdCameraPose = {
      pos: [basePos[0] + shakeX, basePos[1] + shakeY, basePos[2]],
      look: [3.65 + shakeX * 0.4, 2.02 + shakeY * 0.4, -2.55],
      fov: 54,
      dutchDeg: shakeDecay * Math.sin(localFrame * 2.3) * 2.2,
    };
    return {
      camera,
      lighting: SNEEZE_LIGHTING,
      overlay: buildSneezeFlashOverlay(localFrame),
    };
  }

  if (localFrame < 110) {
    // Shot 6B: Hard cut to serene outer space Moon barn with huge blue-green Earth behind
    const u = smoothstep01(60, 109, localFrame);
    return {
      camera: {
        pos: lerpVec3([2.15, 2.28, 9.4], [1.75, 2.12, 8.5], u),
        look: lerpVec3([-0.45, 2.82, -5.8], [-0.35, 2.72, -5.4], u),
        fov: 54,
        dutchDeg: lerp(-1.2, -0.4, u),
      },
      lighting: SPACE_LIGHTING,
    };
  }

  // Shot 6C: Warm golden sunset close-up as Varreth clasps glowing silver bracelets onto Lucas
  const u = smoothstep01(110, 260, localFrame);
  return {
    camera: {
      pos: lerpVec3([-0.05, 1.62, 4.45], [-0.02, 1.54, 3.85], u),
      look: lerpVec3([-0.02, 1.52, 0.65], [-0.02, 1.48, 0.65], u),
      fov: 48,
      dutchDeg: 0,
    },
    lighting: SUNSET_LIGHTING,
  };
}

export const Act06Scene: React.FC<ActSceneProps> = ({
  rawFrame,
  localFrame,
  tSec,
  voiceRms,
  mouths,
  visible,
}) => {
  const isSneeze = localFrame < 60;
  const isSpace = localFrame >= 60 && localFrame < 110;
  const isSunset = localFrame >= 110;

  // Barn vanishes cleanly at local 26 right after the blinding white sneeze flash
  const showRedBarn = isSneeze && localFrame < 26;

  // SneezeShockwave explodes between Lucas and the barn doors from local 14..58
  const sneezeProgress = smoothstep01(14, 58, localFrame);

  // Silver bracelet rune glow ramps solemnly from 0.4 -> 1.8 across sunset beat
  const clinkPulse = Math.sin(smoothstep01(146, 160, localFrame) * Math.PI) * 0.55;
  const braceletGlow = lerp(0.4, 1.8, smoothstep01(110, 235, localFrame)) + clinkPulse;

  const youngLucasBlink = isDkdBlink(rawFrame, 13, 88);
  const youngLucasEye: EyeMode = isSneeze
    ? localFrame >= 14 && localFrame < 26
      ? 'blink'
      : 'wide_nervous'
    : youngLucasBlink
      ? 'blink'
      : localFrame < 156
        ? 'wide_nervous'
        : 'shy_softened_eyes';
  const youngLucasBrow: BrowMode = isSneeze
    ? localFrame >= 14 && localFrame < 26
      ? 'furrowed'
      : localFrame >= 26
        ? 'worried'
        : 'raised'
    : 'worried';
  const youngLucasMouth = isSneeze
    ? localFrame >= 14 && localFrame < 26
      ? 'D'
      : localFrame >= 26
        ? 'stunned_jaw_drop'
        : 'C'
    : 'X';

  const varrethBlink = isDkdBlink(rawFrame, 19, 102);
  const varrethEye: EyeMode = varrethBlink ? 'blink' : 'half_lidded';

  return (
    <group name="act_06_scene" visible={visible}>
      {/* Earth Mountain Cottage (shown in both Sneeze beat and Sunset bracelet beat) */}
      <group visible={isSneeze || isSunset}>
        <MountainCottageExterior
          visible={visible && (isSneeze || isSunset)}
          tSec={tSec}
          showRedBarn={showRedBarn}
        />
      </group>

      {/* Explosive comic sneeze shockwave blasting the barn away */}
      <SneezeShockwave
        position={[3.15, 0.95, -1.65]}
        progress={sneezeProgress}
        visible={visible && isSneeze && localFrame >= 14}
      />

      {/* Serene outer space Moon barn cut (local 60..109) */}
      <SpaceMoonBarn
        visible={visible && isSpace}
        tSec={tSec}
      />

      {/* Warm sunset backlight + cyan bracelet fill during golden bracelet promise */}
      <pointLight
        position={[1.8, 2.2, -1.8]}
        color="#ffaa5c"
        intensity={visible && isSunset ? 3.2 : 0}
        distance={14}
        decay={1.4}
      />
      <pointLight
        position={[-0.32, 1.12, 0.96]}
        color="#8ef4ff"
        intensity={visible && isSunset ? 0.55 + braceletGlow * 0.72 : 0}
        distance={3.6}
        decay={1.8}
      />

      {/* Young 7-year-old Lucas (scale 0.72) */}
      <group
        name="young_lucas_anchor"
        position={isSneeze ? [2.25, 0, -0.45] : YOUNG_LUCAS_POS}
        rotation={[0, isSneeze ? 1.05 : YOUNG_LUCAS_ROT_Y, 0]}
        visible={visible && (isSneeze || isSunset)}
      >
        <group scale={[YOUNG_LUCAS_SCALE, YOUNG_LUCAS_SCALE, YOUNG_LUCAS_SCALE]}>
          <CelActorRig
            dna={LUCAS_DNA}
            position={[0, 0, 0]}
            rotationY={0}
            pose={isSneeze ? makeYoungSneezePose(localFrame, tSec) : makeYoungBraceletPose(tSec)}
            eye={youngLucasEye}
            brow={youngLucasBrow}
            mouth={youngLucasMouth}
            gaze={isSunset ? [0.22, 0.34] : [0, 0]}
            visible={true}
            warmRimHex={isSunset ? '#ffce8a' : '#ffe6b5'}
            headSocketChild={<LucasHairStreak visible={true} />}
          />
        </group>

        {/* Ornate white-silver limiter bracelets seated right around young Lucas's wrists */}
        <group
          visible={isSunset}
          position={[0, 1.04, 0.255]}
          rotation={[Math.PI * 0.44, 0, 0]}
          scale={[0.92, 0.92, 0.92]}
        >
          <LucasBracelets visible={true} glowIntensity={braceletGlow} />
        </group>
      </group>

      {/* Varreth leaning down solemnly to clasp the glowing bracelets onto Lucas's wrists */}
      <VarrethFarmerRig
        position={[0.42, 0, 0.62]}
        rotationY={-0.98}
        pose={makeVarrethClaspPose(localFrame, tSec, voiceRms)}
        eye={varrethEye}
        brow="worried"
        mouth={mouths.varreth}
        gaze={[-0.18, -0.2]}
        showHorns={true}
        showSockAndStraw={false}
        visible={visible && isSunset}
      />
    </group>
  );
};
