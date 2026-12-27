import type {} from '@react-three/fiber';
import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { ActorPose } from '../../../engine/ChoreographyLibrary';
import type { BrowMode, EyeMode, MouthCue } from '../../../engine/FaceDecalSystem';
import type { CharacterDNA } from '../../../engine/types/characterDNA';
import { CelActorRig } from '../../../v4/actors/CelActorRig';
import { evaluateLifeMotionAt } from '../../../v4/motion/LifeMotionLibrary';
import { blendPose } from '../../../v4/motion/PoseBlender';
import { MountainCottageExterior } from '../biomes/mountain_cottage_exterior';
import lucasJson from '../cast/lucas.json';
import { LucasHairStreak } from '../cast/LucasAccessories';
import { VarrethFarmerRig } from '../cast/VarrethFarmerRig';
import { ChoreScroll, FirewoodLogAndStack, WoodenBucket } from '../props/FarmAndHomeProps';
import { clamp01, isDkdBlink, lerp, lerpVec3, smoothstep01 } from '../timeline';
import type { ActRenderOutput, ActSceneProps } from '../types';
import { BlackFlameWisp } from '../vfx/BlackFlameAndVoid';
import { SkyTsunamiRiverWave, SpatialRiftTear } from '../vfx/SpatialRiftAndRiverWave';

const LUCAS_DNA = lucasJson as CharacterDNA;

// 3 white wax candles arranged cleanly across a sturdy wooden tabletop (Beat 3)
const CANDLE_TABLE_POS: [number, number, number] = [0.85, 0, -0.25];
const CANDLE_SPECS: Array<{ x: number; h: number; baseScale: number }> = [
  { x: -0.34, h: 0.27, baseScale: 0.76 },
  { x: 0.0, h: 0.34, baseScale: 0.88 },
  { x: 0.34, h: 0.25, baseScale: 0.72 },
];
const TABLE_TOP_Y = 0.78;

const CandleTableAndTapers: React.FC<{ visible: boolean }> = ({ visible }) => {
  const assets = useMemo(() => {
    const woodMat = new THREE.MeshStandardMaterial({ color: '#7a4d2c', roughness: 0.82 });
    const legMat = new THREE.MeshStandardMaterial({ color: '#5c381f', roughness: 0.86 });
    const waxMat = new THREE.MeshStandardMaterial({ color: '#f7f4ec', roughness: 0.56 });
    const waxMeltMat = new THREE.MeshStandardMaterial({ color: '#ece7da', roughness: 0.48 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#dfb14b', roughness: 0.28, metalness: 0.82 });
    const wickMat = new THREE.MeshStandardMaterial({ color: '#1b1818', roughness: 0.9 });

    const topGeo = new THREE.BoxGeometry(1.42, 0.08, 0.68);
    const legGeo = new THREE.BoxGeometry(0.09, 0.74, 0.09);
    const railGeo = new THREE.BoxGeometry(1.18, 0.07, 0.06);
    const saucerGeo = new THREE.CylinderGeometry(0.095, 0.068, 0.025, 18);
    const dropGeo = new THREE.SphereGeometry(0.026, 8, 8);
    const wickGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.042, 6);

    return { woodMat, legMat, waxMat, waxMeltMat, brassMat, wickMat, topGeo, legGeo, railGeo, saucerGeo, dropGeo, wickGeo };
  }, []);

  useEffect(() => {
    return () => {
      assets.woodMat.dispose();
      assets.legMat.dispose();
      assets.waxMat.dispose();
      assets.waxMeltMat.dispose();
      assets.brassMat.dispose();
      assets.wickMat.dispose();
      assets.topGeo.dispose();
      assets.legGeo.dispose();
      assets.railGeo.dispose();
      assets.saucerGeo.dispose();
      assets.dropGeo.dispose();
      assets.wickGeo.dispose();
    };
  }, [assets]);

  return (
    <group name="act04_candle_table" position={CANDLE_TABLE_POS} visible={visible}>
      {/* Tabletop surface exactly at y = 0.78 */}
      <mesh position={[0, 0.74, 0]} geometry={assets.topGeo} material={assets.woodMat} castShadow receiveShadow />
      {/* Sturdy wooden apron rail */}
      <mesh position={[0, 0.66, 0.24]} geometry={assets.railGeo} material={assets.legMat} castShadow />
      <mesh position={[0, 0.66, -0.24]} geometry={assets.railGeo} material={assets.legMat} castShadow />
      {/* 4 grounded legs touching y = 0 */}
      {([-0.58, 0.58] as const).map((lx) =>
        ([-0.24, 0.24] as const).map((lz) => (
          <mesh key={`${lx}_${lz}`} position={[lx, 0.37, lz]} geometry={assets.legGeo} material={assets.legMat} castShadow receiveShadow />
        )),
      )}

      {/* 3 crisp white wax candles in brass saucers */}
      {CANDLE_SPECS.map((cs, idx) => (
        <group key={idx} position={[cs.x, TABLE_TOP_Y, 0]}>
          <mesh position={[0, 0.012, 0]} geometry={assets.saucerGeo} material={assets.brassMat} castShadow receiveShadow />
          <mesh position={[0, 0.02 + cs.h * 0.5, 0]} material={assets.waxMat} castShadow receiveShadow>
            <cylinderGeometry args={[0.044, 0.050, cs.h, 16]} />
          </mesh>
          {/* Melted wax drip beads on candle rim */}
          <mesh position={[0.040, cs.h * 0.88, 0.018]} scale={[0.7, 1.35, 0.7]} geometry={assets.dropGeo} material={assets.waxMeltMat} />
          <mesh position={[-0.036, cs.h * 0.78, 0.022]} scale={[0.6, 1.65, 0.6]} geometry={assets.dropGeo} material={assets.waxMeltMat} />
          {/* Blackened wick */}
          <mesh position={[0, 0.02 + cs.h + 0.018, 0]} geometry={assets.wickGeo} material={assets.wickMat} />
        </group>
      ))}
    </group>
  );
};

function buildHoldScrollPose(tSec: number): ActorPose {
  const base = evaluateLifeMotionAt({
    preset: 'hip_weight_shift_listen',
    tSec,
    seed: 22,
    tiltDir: 1,
  });
  return {
    ...base,
    spineRot: { x: 0.0, y: 0.0, z: 0.0 },
    chestRot: { x: 0.02, y: 0.04, z: 0.0 },
    headRot: { x: 0.02, y: 0.14, z: -0.02 },
    // Right arm lifted steadily displaying tall ChoreScroll cleanly upright
    rightShoulderRot: { x: -0.68, y: 0.0, z: 0.10 },
    rightForearmRot: { x: -0.52, y: 0.0, z: -0.10 },
    rightWristRot: { x: 0.0, y: 0.0, z: 0.0 },
    rightHandPose: 'open_gesture',
    leftShoulderRot: { x: 0.14, y: 0.0, z: -0.14 },
    leftForearmRot: { x: -0.28, y: 0.0, z: 0.06 },
    leftHandPose: 'relaxed',
  };
}

function buildSwipeRiftPose(tSec: number, localFrame: number): ActorPose {
  const base = evaluateLifeMotionAt({
    preset: 'relaxed_idle',
    tSec,
    seed: 31,
  });
  const windUp = smoothstep01(86, 98, localFrame);
  const slash = smoothstep01(98, 114, localFrame);
  const recover = smoothstep01(128, 152, localFrame);

  const swipeArmPose: ActorPose = {
    ...base,
    chestRot: { x: 0.04, y: lerp(0.18, -0.22, slash), z: 0.0 },
    headRot: { x: 0.04, y: -0.18, z: 0.03 },
    // Effortless sweeping hand gesture slicing space across toward the log
    rightShoulderRot: {
      x: lerp(-0.88, -1.12, slash),
      y: lerp(0.46, -0.34, slash),
      z: lerp(0.42, -0.28, slash),
    },
    rightForearmRot: { x: lerp(-0.35, -0.18, slash), y: 0, z: lerp(-0.22, 0.14, slash) },
    rightWristRot: { x: 0.0, y: 0.0, z: lerp(-0.2, 0.25, slash) },
    rightHandPose: 'open_gesture',
    leftShoulderRot: { x: 0.08, y: 0.0, z: -0.14 },
    leftForearmRot: { x: -0.20, y: 0.0, z: 0.04 },
  };
  const blendedIn = blendPose(base, swipeArmPose, windUp);
  return blendPose(blendedIn, base, recover);
}

function buildCandleSnapPose(tSec: number, localFrame: number): ActorPose {
  const base = evaluateLifeMotionAt({
    preset: 'relaxed_idle',
    tSec,
    seed: 44,
  });
  const reachW = smoothstep01(176, 192, localFrame);
  const snapPop = smoothstep01(192, 200, localFrame);
  const settleW = smoothstep01(212, 236, localFrame);

  const snapPose: ActorPose = {
    ...base,
    spineRot: { x: 0.08, y: 0.06, z: 0 },
    chestRot: { x: 0.08, y: 0.10, z: 0 },
    headRot: { x: 0.16, y: 0.08, z: -0.04 },
    // Casual forward tap/snap directly over the 3 white candles
    rightShoulderRot: { x: -0.96 - snapPop * 0.12, y: 0.08, z: 0.14 },
    rightForearmRot: { x: -0.32 + snapPop * 0.18, y: 0.0, z: -0.06 },
    rightWristRot: { x: 0.15 - snapPop * 0.28, y: 0.0, z: snapPop * 0.22 },
    rightHandPose: snapPop > 0.35 ? 'point_accuse' : 'open_gesture',
    leftShoulderRot: { x: 0.10, y: 0, z: -0.12 },
    leftForearmRot: { x: -0.24, y: 0, z: 0.04 },
  };
  const reaching = blendPose(base, snapPose, reachW);
  return blendPose(reaching, base, settleW);
}

function buildCarryBucketWalkPose(tSec: number): ActorPose {
  const walk = evaluateLifeMotionAt({
    preset: 'casual_walk_stroll',
    tSec,
    seed: 57,
    walkSpeedScale: 1.05,
  });
  return {
    ...walk,
    // Steady right arm holding the small wooden bucket handle naturally at his side
    rightShoulderRot: { x: 0.08, y: 0.0, z: 0.22 },
    rightForearmRot: { x: -0.26, y: 0.0, z: -0.05 },
    rightWristRot: { x: 0.0, y: 0.0, z: 0.0 },
    rightHandPose: 'fist_brace',
    headRot: { x: -0.04, y: 0.12, z: -0.02 },
  };
}

export function evaluateAct04(props: ActSceneProps): ActRenderOutput {
  const { localFrame } = props;

  // Bright cheerful sunlit mountain hilltop atmosphere throughout Act 4
  const lighting = {
    bgHex: '#84c5f2',
    fogHex: '#cde9fb',
    fogDensity: 0.0085,
    keyColor: '#fff3d6',
    keyIntensity: 2.35,
    keyPos: [8.0, 13.0, 10.0] as [number, number, number],
    hemiSky: '#a8dcff',
    hemiGround: '#5c9142',
    hemiIntensity: 1.05,
    rimColor: '#fff6d9',
    rimIntensity: 0.58,
  };

  // Beat 1 (local 0..80): Establishing sunlit hilltop cottage, Varreth w/ ChoreScroll & teen Lucas
  if (localFrame <= 80) {
    const u = smoothstep01(0, 80, localFrame);
    return {
      lighting,
      camera: {
        pos: lerpVec3([0.55, 2.35, 7.65], [0.18, 1.72, 4.95], u),
        look: lerpVec3([0.0, 1.85, -2.55], [0.05, 1.38, -0.85], u),
        fov: lerp(48, 44, u),
        dutchDeg: 0,
      },
    };
  }

  // Beat 2 (local 81..170): SpatialRiftTear slices over FirewoodLogAndStack
  if (localFrame <= 170) {
    const u = smoothstep01(81, 170, localFrame);
    return {
      lighting,
      camera: {
        pos: lerpVec3([-0.92, 1.48, 3.68], [-1.06, 1.42, 3.12], u),
        look: lerpVec3([-1.00, 1.08, -0.45], [-1.14, 0.96, -0.52], u),
        fov: lerp(46, 44, u),
        dutchDeg: localFrame >= 104 && localFrame <= 136 ? 1.8 : 0,
      },
    };
  }

  // Beat 3 (local 171..245): Close-up on wooden table with 3 white candles -> black flame ignition
  if (localFrame <= 245) {
    const u = smoothstep01(171, 245, localFrame);
    return {
      lighting: {
        ...lighting,
        keyIntensity: localFrame >= 198 ? 1.85 : 2.15,
        bgHex: localFrame >= 198 ? '#72b0de' : '#84c5f2',
      },
      camera: {
        pos: lerpVec3([0.92, 1.24, 1.56], [0.85, 1.20, 1.18], u),
        look: lerpVec3([0.74, 1.08, -0.34], [0.82, 1.10, -0.26], u),
        fov: lerp(42, 38, u),
        dutchDeg: 0,
      },
    };
  }

  // Beat 4 (local 246..329): Wide sunny pull-back revealing COLOSSAL SkyTsunamiRiverWave behind cottage!
  const u = smoothstep01(246, 329, localFrame);
  return {
    lighting,
    camera: {
      pos: lerpVec3([-0.15, 1.98, 8.2], [-0.45, 2.28, 10.9], u),
      look: lerpVec3([0.05, 4.15, -5.8], [0.0, 5.10, -6.8], u),
      fov: lerp(52, 56, u),
      dutchDeg: 0,
    },
  };
}

export const Act04Scene: React.FC<ActSceneProps> = ({
  rawFrame,
  localFrame,
  tSec,
  visible,
}) => {
  const isBeat1 = localFrame <= 80;
  const isBeat2 = localFrame >= 81 && localFrame <= 170;
  const isBeat3 = localFrame >= 171 && localFrame <= 245;
  const isBeat4 = localFrame >= 246;

  // Spatial rift slash progress cleanly opens -> splits log at frame 122 -> closes shut
  const riftProgress = isBeat2 ? clamp01((localFrame - 96) / 56) : 0;
  const riftFlashIntensity =
    visible && isBeat2
      ? Math.sin(clamp01((localFrame - 98) / 48) * Math.PI) * 3.6
      : 0;
  const candlesLit = localFrame >= 198;
  const candleIgniteScale = candlesLit ? smoothstep01(198, 206, localFrame) : 0;

  // Deterministic Varreth Farmer state across Act 4
  let varrethPos: [number, number, number] = [-0.82, 0, -0.35];
  let varrethRotY = 0.28;
  let varrethPose: ActorPose = evaluateLifeMotionAt({ preset: 'hands_clasped_behind_back', tSec, seed: 25 });
  let varrethEye: EyeMode = isDkdBlink(rawFrame, 19, 102) ? 'blink' : 'neutral';
  let varrethBrow: BrowMode = 'neutral';
  let varrethMouth: MouthCue = 'A';
  let showScroll = false;

  if (isBeat1) {
    varrethPos = [-0.82, 0, -0.35];
    varrethRotY = 0.26;
    varrethPose = buildHoldScrollPose(tSec);
    varrethBrow = 'skeptical';
    varrethMouth = 'X';
    showScroll = true;
  } else if (isBeat2) {
    varrethPos = [1.28, 0, -1.08];
    varrethRotY = -0.62;
    varrethPose = evaluateLifeMotionAt({ preset: 'hands_clasped_behind_back', tSec, seed: 27 });
    varrethEye = isDkdBlink(rawFrame, 19, 104) ? 'blink' : 'half_lidded';
    varrethBrow = 'skeptical';
    varrethMouth = 'X';
  } else if (isBeat3) {
    // Tucked gently out of close-up background clutter
    varrethPos = [-1.85, 0, -1.65];
    varrethRotY = 0.55;
    varrethPose = evaluateLifeMotionAt({ preset: 'relaxed_idle', tSec, seed: 29 });
  } else {
    varrethPos = [-1.72, 0, -1.62];
    varrethRotY = 0.34;
    varrethPose = evaluateLifeMotionAt({ preset: 'hands_clasped_behind_back', tSec, seed: 31 });
    varrethEye = isDkdBlink(rawFrame, 19, 108) ? 'blink' : 'half_lidded';
    varrethBrow = 'neutral';
    varrethMouth = 'X';
  }

  // Deterministic teen Lucas state across Act 4
  let lucasPos: [number, number, number] = [0.88, 0, -0.18];
  let lucasRotY = -0.36;
  let lucasPose: ActorPose = evaluateLifeMotionAt({ preset: 'hip_weight_shift_listen', tSec, seed: 41, tiltDir: -1 });
  let lucasEye: EyeMode = isDkdBlink(rawFrame, 43, 92) ? 'blink' : 'neutral';
  let lucasBrow: BrowMode = 'neutral';
  let lucasMouth: MouthCue = 'smug_smile';
  let carryBucket = false;

  if (isBeat1) {
    lucasPos = [0.88, 0, -0.18];
    lucasRotY = -0.34;
    lucasPose = evaluateLifeMotionAt({ preset: 'hip_weight_shift_listen', tSec, seed: 41, tiltDir: -1 });
    lucasEye = isDkdBlink(rawFrame, 43, 92) ? 'blink' : 'neutral';
    lucasMouth = 'smirk_half';
  } else if (isBeat2) {
    lucasPos = [-0.36, 0, -0.22];
    lucasRotY = -0.78;
    lucasPose = buildSwipeRiftPose(tSec, localFrame);
    lucasEye = isDkdBlink(rawFrame, 43, 92) ? 'blink' : 'half_lidded';
    lucasBrow = 'neutral';
    lucasMouth = localFrame >= 120 ? 'smirk_half' : 'X';
  } else if (isBeat3) {
    lucasPos = [0.22, 0, -0.82];
    lucasRotY = 0.42;
    lucasPose = buildCandleSnapPose(tSec, localFrame);
    lucasEye = isDkdBlink(rawFrame, 43, 96) ? 'blink' : 'half_lidded';
    lucasBrow = 'neutral';
    lucasMouth = candlesLit ? 'smirk_half' : 'X';
  } else {
    const strollU = clamp01((localFrame - 246) / 83);
    lucasPos = [lerp(-0.48, 0.72, strollU), 0, lerp(0.95, 2.38, strollU)];
    lucasRotY = 0.46;
    lucasPose = buildCarryBucketWalkPose(tSec);
    lucasEye = isDkdBlink(rawFrame, 43, 90) ? 'blink' : 'neutral';
    lucasBrow = 'neutral';
    lucasMouth = 'smug_smile';
    carryBucket = true;
  }

  return (
    <group name="act04_scene" visible={visible}>
      {/* Sunlit hilltop cottage exterior with red barn */}
      <MountainCottageExterior visible={visible} tSec={tSec} showRedBarn={true} />

      {/* Varreth in farmer outfit (silver hair, red eyes, black horns + sock/straw continuity) */}
      <VarrethFarmerRig
        position={varrethPos}
        rotationY={varrethRotY}
        pose={varrethPose}
        eye={varrethEye}
        brow={varrethBrow}
        mouth={varrethMouth}
        showHorns={true}
        showSockAndStraw={true}
        visible={visible}
        rightHandChild={
          showScroll ? (
            <ChoreScroll
              visible={true}
              position={[0.02, -0.34, 0.14]}
              rotation={[1.18, -0.06, 0.0]}
              scale={1.18}
            />
          ) : undefined
        }
      />

      {/* Teen Lucas with signature white hair streak */}
      <CelActorRig
        dna={LUCAS_DNA}
        position={lucasPos}
        rotationY={lucasRotY}
        pose={lucasPose}
        eye={lucasEye}
        brow={lucasBrow}
        mouth={lucasMouth}
        warmRimHex="#ffe8b8"
        visible={visible}
        headSocketChild={<LucasHairStreak visible={true} />}
        rightHandSocketChild={
          carryBucket ? (
            <WoodenBucket
              visible={true}
              position={[0.0, -0.44, 0.04]}
              rotation={[0.18, 0.0, -0.18]}
              scale={0.62}
              waterLevel={0.85}
            />
          ) : undefined
        }
      />

      {/* Beat 2: Firewood log snapped neatly into firewood stack at localFrame >= 122 */}
      <FirewoodLogAndStack
        visible={visible && (isBeat1 || isBeat2)}
        position={[-1.58, 0, -0.58]}
        rotation={[0, 0.22, 0]}
        scale={1.15}
        split={localFrame >= 122}
      />

      {/* Beat 2: Jagged glowing purple-white dimensional slash tear slicing the log */}
      <SpatialRiftTear
        position={[-1.58, 0.96, -0.50]}
        progress={riftProgress}
        tSec={tSec}
        visible={visible && isBeat2 && riftProgress > 0.01 && riftProgress < 0.99}
      />
      <pointLight
        position={[-1.58, 1.15, -0.12]}
        color="#c878ff"
        intensity={riftFlashIntensity}
        distance={6.5}
        decay={2}
      />

      {/* Beat 3: Wooden table with 3 white candles + 3 eerie pitch-black flames */}
      <CandleTableAndTapers visible={visible && isBeat3} />
      {CANDLE_SPECS.map((cs, idx) => (
        <BlackFlameWisp
          key={idx}
          position={[
            CANDLE_TABLE_POS[0] + cs.x,
            TABLE_TOP_Y + 0.02 + cs.h + 0.02,
            CANDLE_TABLE_POS[2],
          ]}
          scale={cs.baseScale * Math.max(0.05, candleIgniteScale)}
          tSec={tSec + idx * 0.45}
          visible={visible && isBeat3 && candlesLit}
        />
      ))}
      <pointLight
        position={[CANDLE_TABLE_POS[0], 1.48, CANDLE_TABLE_POS[2] + 0.4]}
        color="#b89aff"
        intensity={visible && isBeat3 && candlesLit ? 1.15 * candleIgniteScale : 0}
        distance={4.2}
        decay={2}
      />

      {/* Beat 4: COLOSSAL SkyTsunamiRiverWave hovering in the sunny sky right behind the cottage! */}
      <SkyTsunamiRiverWave
        position={[0.2, 5.2, -13.2]}
        scale={1.35}
        tSec={tSec}
        visible={visible && isBeat4}
      />
    </group>
  );
};
