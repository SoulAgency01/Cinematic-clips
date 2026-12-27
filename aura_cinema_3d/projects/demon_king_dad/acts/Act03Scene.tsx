import type {} from '@react-three/fiber';
import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { ActorPose } from '../../../engine/ChoreographyLibrary';
import type { BrowMode, EyeMode, MouthCue } from '../../../engine/FaceDecalSystem';
import { evaluateLifeMotionAt } from '../../../v4/motion/LifeMotionLibrary';
import { blendPose } from '../../../v4/motion/PoseBlender';
import { BurningVillageFlashback } from '../biomes/burning_village_flashback';
import { BabyLucasRig } from '../cast/BabyLucasRig';
import { VarrethDemonRig } from '../cast/VarrethDemonRig';
import { clamp01, isDkdBlink, lerp, lerpVec3, smoothstep01 } from '../timeline';
import type { ActRenderOutput, ActSceneProps } from '../types';
import { GauntletDemonFire } from '../vfx/BlackFlameAndVoid';

const SKIP_OUTLINE = { __skipOutline: true, __skipCelOutline: true };

// Baby Lucas stays nestled cleanly under the higher left-center arch of the crooked cart at [0, 0, -1.2]
const BABY_POS: [number, number, number] = [-0.22, 0.0, -0.78];

// Soft warm golden glint hovering above Baby Lucas under the broken cart overhang
const BabyGoldenGlint: React.FC<{ tSec: number; strength: number; visible: boolean }> = ({
  tSec,
  strength,
  visible,
}) => {
  const assets = useMemo(() => {
    const coreGeo = new THREE.OctahedronGeometry(0.055, 0);
    const rayGeo = new THREE.PlaneGeometry(0.32, 0.028);
    const haloGeo = new THREE.PlaneGeometry(0.46, 0.46);

    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, 'rgba(255, 248, 210, 0.95)');
    g.addColorStop(0.35, 'rgba(255, 206, 98, 0.48)');
    g.addColorStop(1.0, 'rgba(255, 165, 52, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const haloTex = new THREE.CanvasTexture(canvas);
    haloTex.colorSpace = THREE.SRGBColorSpace;
    haloTex.needsUpdate = true;

    return { coreGeo, rayGeo, haloGeo, haloTex };
  }, []);

  useEffect(() => {
    return () => {
      assets.coreGeo.dispose();
      assets.rayGeo.dispose();
      assets.haloGeo.dispose();
      assets.haloTex.dispose();
    };
  }, [assets]);

  const pulse = 0.85 + 0.18 * Math.sin(tSec * 4.2);
  const alpha = clamp01(strength) * pulse;
  const bobY = 0.56 + Math.sin(tSec * 2.6) * 0.025;

  return (
    <group
      name="act03_baby_golden_glint"
      position={[BABY_POS[0], bobY, BABY_POS[2] + 0.05]}
      visible={visible && alpha > 0.02}
      userData={SKIP_OUTLINE}
    >
      <mesh geometry={assets.haloGeo} scale={[pulse, pulse, 1]}>
        <meshBasicMaterial
          map={assets.haloTex}
          transparent
          opacity={alpha * 0.72}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh geometry={assets.rayGeo} rotation={[0, 0, tSec * 0.35]}>
        <meshBasicMaterial
          color="#ffe79e"
          transparent
          opacity={alpha * 0.65}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh geometry={assets.rayGeo} rotation={[0, 0, tSec * 0.35 + Math.PI * 0.5]}>
        <meshBasicMaterial
          color="#ffe79e"
          transparent
          opacity={alpha * 0.65}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh geometry={assets.coreGeo} rotation={[0, tSec * 1.4, Math.PI * 0.25]} scale={[0.72, 1.15, 0.72]}>
        <meshBasicMaterial
          color="#fff4cc"
          transparent
          opacity={alpha * 0.88}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
};

// Warm golden contact spark where Baby Lucas grabs Varreth's lowered dark finger
const GrabContactSpark: React.FC<{ tSec: number; strength: number; visible: boolean }> = ({
  tSec,
  strength,
  visible,
}) => {
  const assets = useMemo(() => {
    const ringGeo = new THREE.TorusGeometry(0.11, 0.012, 8, 24);
    const orbGeo = new THREE.SphereGeometry(0.055, 12, 10);
    return { ringGeo, orbGeo };
  }, []);

  useEffect(() => {
    return () => {
      assets.ringGeo.dispose();
      assets.orbGeo.dispose();
    };
  }, [assets]);

  const alpha = clamp01(strength);
  const s = 0.85 + 0.3 * Math.sin(tSec * 6.5);

  return (
    <group
      name="act03_finger_grab_glow"
      position={[-0.08, 0.41, -0.70]}
      visible={visible && alpha > 0.02}
      scale={[s, s, s]}
      userData={SKIP_OUTLINE}
    >
      <mesh geometry={assets.orbGeo}>
        <meshBasicMaterial
          color="#ffe2a4"
          transparent
          opacity={alpha * 0.68}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh geometry={assets.ringGeo} rotation={[0.4, tSec * 1.2, 0.2]}>
        <meshBasicMaterial
          color="#ffd176"
          transparent
          opacity={alpha * 0.52}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
};

function buildRaiseGauntletPose(tSec: number, raiseW: number): ActorPose {
  const base = evaluateLifeMotionAt({
    preset: 'relaxed_idle',
    tSec,
    seed: 19,
  });
  const rumble = Math.sin(tSec * 12.0) * 0.025 * raiseW;
  const raised: ActorPose = {
    ...base,
    hipsPos: { x: 0, y: -0.02, z: 0 },
    hipsRot: { x: 0.04, y: -0.10, z: 0.02 },
    spineRot: { x: 0.08, y: -0.06, z: 0 },
    chestRot: { x: 0.06, y: -0.08, z: -0.03 },
    headRot: { x: 0.14, y: 0.06, z: 0.03 },
    // Right armored arm thrust dramatically forward & slightly up toward the cart / camera
    rightShoulderRot: { x: -1.16 + rumble, y: 0.12, z: 0.24 },
    rightForearmRot: { x: -0.44, y: 0.0, z: -0.08 },
    rightWristRot: { x: 0.16, y: 0.08, z: 0.0 },
    rightHandPose: 'open_gesture',
    // Left arm swept back darkly for commanding Demon King silhouette
    leftShoulderRot: { x: 0.24, y: -0.10, z: -0.26 },
    leftForearmRot: { x: -0.26, y: 0.0, z: 0.08 },
    leftWristRot: { x: 0, y: 0, z: 0 },
    leftHandPose: 'fist_brace',
    leftHipRot: { x: -0.08, y: 0.06, z: -0.05 },
    leftShinRot: { x: 0.14, y: 0, z: 0 },
    rightHipRot: { x: 0.10, y: -0.06, z: 0.05 },
    rightShinRot: { x: 0.10, y: 0, z: 0 },
  };
  return blendPose(base, raised, raiseW);
}

function buildKneelLowerFingerPose(tSec: number, kneelW: number, shockW: number): ActorPose {
  const raised = buildRaiseGauntletPose(tSec, 1.0);
  const breath = Math.sin(tSec * 2.1) * 0.018;
  const kneel: ActorPose = {
    ...raised,
    // Deep kneel lowering right dark hand cleanly down to Baby Lucas's grabbing tiny arm
    hipsPos: { x: 0, y: -0.42 + breath * 0.4, z: 0.08 },
    hipsRot: { x: 0.16, y: -0.04, z: 0.0 },
    spineRot: { x: 0.30, y: -0.04, z: 0.0 },
    chestRot: { x: 0.28 + breath, y: -0.06, z: 0.0 },
    // Head lifts slightly back in stunned realization once baby grabs finger
    headRot: { x: lerp(0.18, -0.08, shockW), y: lerp(0.04, 0.12, shockW), z: lerp(0.0, -0.04, shockW) },
    rightShoulderRot: { x: -0.84, y: 0.06, z: -0.18 },
    rightForearmRot: { x: -0.16, y: 0.0, z: 0.04 },
    rightWristRot: { x: 0.22, y: 0.0, z: 0.0 },
    rightHandPose: 'point_accuse',
    leftShoulderRot: { x: 0.18, y: -0.08, z: -0.22 },
    leftForearmRot: { x: -0.32, y: 0.0, z: 0.06 },
    leftWristRot: { x: 0, y: 0, z: 0 },
    leftHandPose: 'relaxed',
    leftHipRot: { x: -0.92, y: 0.08, z: -0.08 },
    leftShinRot: { x: 1.38, y: 0.0, z: 0.0 },
    rightHipRot: { x: -0.64, y: -0.06, z: 0.08 },
    rightShinRot: { x: 1.16, y: 0.0, z: 0.0 },
  };
  return blendPose(raised, kneel, kneelW);
}

export function evaluateAct03(props: ActSceneProps): ActRenderOutput {
  const { localFrame, tSec } = props;

  // Dynamic fire flicker synced deterministically with BurningVillageFlashback
  const flicker = 0.88 + 0.12 * Math.sin(tSec * 9.5) + 0.06 * Math.cos(tSec * 16.2);
  const softWarmT = smoothstep01(348, 396, localFrame);

  const keyColor = softWarmT > 0.5 ? '#ffbc72' : '#ff9148';
  const lighting = {
    bgHex: softWarmT > 0.5 ? '#1c1222' : '#140c1b',
    fogHex: softWarmT > 0.5 ? '#2c1728' : '#261220',
    fogDensity: lerp(0.036, 0.026, softWarmT),
    keyColor,
    keyIntensity: lerp(1.95 * flicker, 2.05, softWarmT),
    keyPos: [-4.5, 6.2, 6.5] as [number, number, number],
    hemiSky: softWarmT > 0.5 ? '#5c3c5a' : '#422848',
    hemiGround: '#4a1c12',
    hemiIntensity: lerp(0.68, 0.82, softWarmT),
    rimColor: softWarmT > 0.5 ? '#ffd08e' : '#ff5a22',
    rimIntensity: lerp(1.35 * flicker, 1.05, softWarmT),
  };

  // Beat 1 (local 0..185): Varreth stalks coldly forward through burning village ruins
  if (localFrame <= 185) {
    const pushWide = smoothstep01(0, 110, localFrame);
    const pushLow = smoothstep01(110, 185, localFrame);
    if (localFrame < 110) {
      return {
        lighting,
        camera: {
          pos: lerpVec3([-1.45, 2.05, 4.9], [-0.95, 1.65, 3.85], pushWide),
          look: lerpVec3([0.85, 2.05, -2.5], [1.15, 2.15, -1.8], pushWide),
          fov: lerp(50, 46, pushWide),
          dutchDeg: lerp(2.0, 1.0, pushWide),
        },
      };
    }
    return {
      lighting,
      camera: {
        pos: lerpVec3([-0.75, 1.38, 3.45], [-0.28, 1.56, 2.65], pushLow),
        look: lerpVec3([1.38, 2.45, -1.35], [1.46, 2.68, -0.78], pushLow),
        fov: lerp(46, 42, pushLow),
        dutchDeg: -2.2,
      },
    };
  }

  // Beat 2 (local 186..263): Low push-in into broken wooden cart revealing crying Baby Lucas
  if (localFrame <= 263) {
    const u = smoothstep01(186, 263, localFrame);
    return {
      lighting,
      camera: {
        pos: lerpVec3([-0.34, 0.56, 1.18], [-0.20, 0.36, 0.24], u),
        look: lerpVec3([-0.22, 0.28, -0.78], [-0.22, 0.24, -0.78], u),
        fov: lerp(44, 38, u),
        dutchDeg: 0,
      },
    };
  }

  // Beat 3 (local 264..347): Dramatic close-up on Varreth raising glowing right gauntlet + ground ring
  if (localFrame <= 347) {
    const u = smoothstep01(264, 347, localFrame);
    return {
      lighting: {
        ...lighting,
        rimColor: '#ff2b3c',
        rimIntensity: 1.55 * flicker,
      },
      camera: {
        pos: lerpVec3([-0.42, 1.48, 3.22], [0.08, 2.02, 2.64], u),
        look: lerpVec3([0.52, 2.08, -0.82], [0.72, 2.52, -0.92], u),
        fov: lerp(48, 44, u),
        dutchDeg: lerp(-3.5, -2.0, u),
      },
    };
  }

  // Beat 4 (local 348..407): Baby grabs lowered dark finger -> fire dies -> Varreth shocked softened eyes
  if (localFrame <= 378) {
    const u = smoothstep01(348, 378, localFrame);
    return {
      lighting,
      camera: {
        pos: lerpVec3([-0.24, 0.54, 0.72], [-0.06, 0.58, 0.44], u),
        look: lerpVec3([-0.04, 0.38, -0.72], [-0.06, 0.42, -0.72], u),
        fov: lerp(40, 36, u),
        dutchDeg: 0,
      },
    };
  }

  // Reaction close-up (local 379..407) on Varreth's widened softened red eyes
  const reactU = smoothstep01(379, 407, localFrame);
  return {
    lighting,
    camera: {
      pos: lerpVec3([-0.12, 1.88, 1.42], [0.04, 1.96, 1.18], reactU),
      look: lerpVec3([0.66, 2.04, -0.76], [0.68, 2.10, -0.74], reactU),
      fov: lerp(40, 36, reactU),
      dutchDeg: 0,
    },
  };
}

export const Act03Scene: React.FC<ActSceneProps> = ({
  rawFrame,
  localFrame,
  tSec,
  visible,
}) => {
  const isBeat1 = localFrame <= 185;
  const isBeat2 = localFrame >= 186 && localFrame <= 263;
  const isBeat3 = localFrame >= 264 && localFrame <= 347;
  const isBeat4 = localFrame >= 348;

  // Deterministic Varreth placement, pose, expression & gauntlet fire intensity
  let varrethPos: [number, number, number] = [0.95, 0, -1.0];
  let varrethRotY = -1.16;
  let varrethPose: ActorPose;
  let varrethEye: EyeMode = 'angry_glow';
  let varrethBrow: BrowMode = 'furrowed';
  let varrethMouth: MouthCue = 'A';
  let gauntletFire = 0;

  if (isBeat1) {
    const walkU = clamp01(localFrame / 185);
    varrethPos = [lerp(1.92, 1.48, walkU), 0, lerp(-3.6, -0.6, walkU)];
    varrethRotY = lerp(-0.08, -0.18, walkU);
    varrethPose = evaluateLifeMotionAt({
      preset: localFrame < 110 ? 'casual_walk_stroll' : 'walk_hands_behind_back',
      tSec,
      seed: 11,
      walkSpeedScale: 0.72,
    });
    // Slight menacing downward chin tilt as he stalks through the ruins
    varrethPose = {
      ...varrethPose,
      headRot: { x: 0.12, y: 0.04 * Math.sin(tSec * 1.1), z: 0 },
    };
    varrethEye = 'angry_glow';
    varrethBrow = 'furrowed';
    varrethMouth = 'A';
    gauntletFire = 0;
  } else if (isBeat2) {
    const turnU = smoothstep01(214, 260, localFrame);
    varrethPos = [lerp(1.48, 1.18, turnU), 0, lerp(-0.6, -0.92, turnU)];
    varrethRotY = lerp(-0.22, -1.12, turnU);
    const idlePose = evaluateLifeMotionAt({
      preset: 'relaxed_idle',
      tSec,
      seed: 15,
    });
    varrethPose = {
      ...idlePose,
      headRot: { x: lerp(0.08, 0.24, turnU), y: lerp(0.0, -0.12, turnU), z: 0 },
    };
    varrethEye = 'angry_glow';
    varrethBrow = 'furrowed';
    varrethMouth = 'A';
    gauntletFire = 0;
  } else if (isBeat3) {
    const raiseW = smoothstep01(264, 294, localFrame);
    varrethPos = [0.95, 0, -1.0];
    varrethRotY = -1.10;
    varrethPose = buildRaiseGauntletPose(tSec, raiseW);
    varrethEye = 'angry_glow';
    varrethBrow = 'intense_snarl';
    varrethMouth = localFrame >= 280 ? 'grit_teeth' : 'A';
    gauntletFire = smoothstep01(266, 326, localFrame);
  } else {
    // Beat 4: kneels down lowering dark armored finger -> baby grabs -> fire dies -> softened shocked red eyes
    const kneelW = smoothstep01(348, 360, localFrame);
    const shockW = smoothstep01(356, 370, localFrame);
    varrethPos = [lerp(0.95, 0.72, kneelW), 0, lerp(-1.0, -0.76, kneelW)];
    varrethRotY = lerp(-1.10, -1.24, kneelW);
    varrethPose = buildKneelLowerFingerPose(tSec, kneelW, shockW);
    // Cleanly fade demonic crimson fire 1.0 -> 0.0 as tiny baby hand won't let go
    gauntletFire = 1.0 - smoothstep01(350, 392, localFrame);
    if (localFrame >= 358) {
      varrethEye = isDkdBlink(rawFrame, 37, 130) ? 'blink' : 'wide_nervous';
      varrethBrow = 'raised';
      varrethMouth = localFrame < 386 ? 'A' : 'X';
    } else {
      varrethEye = 'angry_glow';
      varrethBrow = 'intense_snarl';
      varrethMouth = 'grit_teeth';
    }
  }

  // Baby Lucas states across Act 3
  const babyCrying = isBeat2 || isBeat3;
  const babyGrabbing = isBeat4;
  const goldenGlintStrength = isBeat2
    ? smoothstep01(190, 222, localFrame) * 0.92
    : isBeat4
      ? smoothstep01(348, 376, localFrame) * 0.65
      : 0;

  // GauntletDemonFire orb & giant crimson ground ring around Baby Lucas
  const fireVfxVisible = (isBeat3 || isBeat4) && gauntletFire > 0.01;
  const orbPos: [number, number, number] = isBeat3
    ? [0.38, 2.08, -0.34]
    : [lerp(0.38, 0.02, smoothstep01(348, 364, localFrame)), lerp(2.08, 0.72, smoothstep01(348, 364, localFrame)), lerp(-0.34, -0.68, smoothstep01(348, 364, localFrame))];

  return (
    <group name="act03_scene" visible={visible}>
      {/* Burning indigo ruins + flickering orange flames + centerpiece broken cart at [0, 0, -1.2] */}
      <BurningVillageFlashback visible={visible} tSec={tSec} />

      {/* Warm golden shimmer light gently cradling Baby Lucas under the cart */}
      <pointLight
        position={[BABY_POS[0], 0.56, BABY_POS[2] + 0.25]}
        color="#ffd27d"
        intensity={visible ? (isBeat2 ? 1.55 : isBeat4 ? 1.2 : 0.4) : 0}
        distance={3.6}
        decay={2}
      />

      {/* Crimson fiery glow lighting Varreth & cart while GauntletDemonFire blazes */}
      <pointLight
        position={[0.32, 1.55, -0.15]}
        color="#ff2836"
        intensity={visible ? gauntletFire * 3.8 : 0}
        distance={7.5}
        decay={2}
      />

      {/* Armored Demon King Varreth (full armor, shadowGiantMode = false, scale = 1.08) */}
      <VarrethDemonRig
        position={varrethPos}
        rotationY={varrethRotY}
        pose={varrethPose}
        eye={varrethEye}
        brow={varrethBrow}
        mouth={varrethMouth}
        shadowGiantMode={false}
        gauntletFire={gauntletFire}
        tSec={tSec}
        scale={1.08}
        visible={visible}
      />

      {/* Swaddled infant Lucas peeking from sheltered arch beneath the broken cart */}
      <BabyLucasRig
        position={BABY_POS}
        rotationY={isBeat4 ? 0.42 : 0.26}
        crying={babyCrying}
        grabbing={babyGrabbing}
        tSec={tSec}
        visible={visible}
      />

      {/* Faint golden glint hovering above Baby Lucas */}
      <BabyGoldenGlint
        tSec={tSec}
        strength={goldenGlintStrength}
        visible={visible}
      />

      {/* Gentle warm pulse where Baby Lucas holds Varreth's lowered dark finger */}
      <GrabContactSpark
        tSec={tSec}
        strength={isBeat4 ? smoothstep01(354, 370, localFrame) * (1.0 - smoothstep01(392, 407, localFrame)) : 0}
        visible={visible}
      />

      {/* Swirling crimson-black demonic fire orb + giant crimson energy ring on ground (radius 2.8) */}
      <GauntletDemonFire
        position={orbPos}
        intensity={gauntletFire}
        ringRadius={2.8}
        tSec={tSec}
        visible={visible && fireVfxVisible}
      />
    </group>
  );
};
