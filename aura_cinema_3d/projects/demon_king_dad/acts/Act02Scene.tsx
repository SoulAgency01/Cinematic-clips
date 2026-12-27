import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import type {CharacterDNA} from '../../../engine/types/characterDNA';
import type {ActorPose} from '../../../engine/ChoreographyLibrary';
import {CelActorRig} from '../../../v4/actors/CelActorRig';
import {evaluateLifeMotionAt} from '../../../v4/motion/LifeMotionLibrary';
import type {ActRenderOutput, ActSceneProps, DkdLightingMood} from '../types';
import {dkdMulberry32, isDkdBlink, lerp, smoothstep01} from '../timeline';
import lucasJson from '../cast/lucas.json';
import {VarrethFarmerRig} from '../cast/VarrethFarmerRig';
import {LucasBracelets, LucasHairStreak} from '../cast/LucasAccessories';
import {FarmOxRig} from '../cast/CowAndChickRigs';
import {MountainCottageExterior} from '../biomes/mountain_cottage_exterior';
import {PatOfButter} from '../props/FarmAndHomeProps';

const LUCAS_DNA = lucasJson as CharacterDNA;

const SUNNY_FARM_LIGHTING: DkdLightingMood = {
  bgHex: '#84c9ff',
  fogHex: '#cdeaff',
  fogDensity: 0.008,
  keyColor: '#fff5dc',
  keyIntensity: 2.35,
  keyPos: [9, 13, 8],
  hemiSky: '#a8deff',
  hemiGround: '#6ea84f',
  hemiIntensity: 1.05,
  rimColor: '#ffe7a8',
  rimIntensity: 0.72,
};

interface TwigSpec {
  baseX: number;
  baseY: number;
  baseZ: number;
  speed: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  length: number;
  radius: number;
  phase: number;
  swayY: number;
}

const FarmBroom: React.FC = () => {
  const assets = useMemo(() => {
    const handleGeo = new THREE.CylinderGeometry(0.022, 0.026, 1.55, 8);
    const bindGeo = new THREE.TorusGeometry(0.055, 0.015, 6, 14);
    const bristleGeo = new THREE.ConeGeometry(0.16, 0.38, 10);
    const handleMat = new THREE.MeshStandardMaterial({color: '#8a5d34', roughness: 0.8});
    const bristleMat = new THREE.MeshStandardMaterial({color: '#dfc05f', roughness: 0.88});
    const bindMat = new THREE.MeshStandardMaterial({color: '#5a3a20', roughness: 0.85});
    return {handleGeo, bindGeo, bristleGeo, handleMat, bristleMat, bindMat};
  }, []);

  useEffect(() => {
    return () => {
      assets.handleGeo.dispose();
      assets.bindGeo.dispose();
      assets.bristleGeo.dispose();
      assets.handleMat.dispose();
      assets.bristleMat.dispose();
      assets.bindMat.dispose();
    };
  }, [assets]);

  return (
    <group name="farmer_broom" position={[0, -0.05, 0.08]} rotation={[0.42, 0.0, 0.14]}>
      <mesh position={[0, -0.22, 0]} geometry={assets.handleGeo} material={assets.handleMat} castShadow />
      <mesh
        position={[0, -0.98, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        geometry={assets.bindGeo}
        material={assets.bindMat}
      />
      <mesh position={[0, -1.16, 0]} geometry={assets.bristleGeo} material={assets.bristleMat} castShadow />
    </group>
  );
};

const DriftingTwigs: React.FC<{tSec: number; visible: boolean}> = ({tSec, visible}) => {
  const assets = useMemo(() => {
    const rng = dkdMulberry32(204);
    const twigGeo = new THREE.CylinderGeometry(0.009, 0.014, 1, 6);
    const twigMat = new THREE.MeshStandardMaterial({color: '#6b4a2b', roughness: 0.86});
    const leafGeo = new THREE.SphereGeometry(0.032, 6, 5);
    const leafMat = new THREE.MeshStandardMaterial({color: '#88b84c', roughness: 0.82});

    const specs: TwigSpec[] = Array.from({length: 10}, (_, i) => ({
      baseX: -2.0 + rng() * 4.0,
      baseY: 2.15 + rng() * 1.85,
      baseZ: i < 3 ? 0.9 + rng() * 0.7 : -0.6 + rng() * 1.2,
      speed: 0.42 + rng() * 0.46,
      spinX: (rng() - 0.5) * 2.2,
      spinY: (rng() - 0.5) * 2.6,
      spinZ: (rng() - 0.5) * 3.0,
      length: 0.16 + rng() * 0.18,
      radius: 0.8 + rng() * 0.5,
      phase: rng() * Math.PI * 2,
      swayY: 0.08 + rng() * 0.14,
    }));

    return {twigGeo, twigMat, leafGeo, leafMat, specs};
  }, []);

  useEffect(() => {
    return () => {
      assets.twigGeo.dispose();
      assets.twigMat.dispose();
      assets.leafGeo.dispose();
      assets.leafMat.dispose();
    };
  }, [assets]);

  return (
    <group name="act02_drifting_twigs" visible={visible}>
      {assets.specs.map((tw, idx) => {
        const span = 4.6;
        const x = ((tw.baseX + tSec * tw.speed + span * 0.5) % span) - span * 0.5;
        const y = tw.baseY + Math.sin(tSec * 1.7 + tw.phase) * tw.swayY;
        const z = tw.baseZ + Math.cos(tSec * 0.9 + tw.phase) * 0.08;
        return (
          <group
            key={idx}
            position={[x, y, z]}
            rotation={[tSec * tw.spinX + tw.phase, tSec * tw.spinY, tSec * tw.spinZ]}
          >
            <mesh
              scale={[tw.radius, tw.length, tw.radius]}
              geometry={assets.twigGeo}
              material={assets.twigMat}
            />
            {idx % 2 === 0 && (
              <mesh
                position={[0.025, tw.length * 0.36, 0]}
                rotation={[0.2, 0.3, -0.5]}
                scale={[1.4, 0.45, 0.85]}
                geometry={assets.leafGeo}
                material={assets.leafMat}
              />
            )}
          </group>
        );
      })}
    </group>
  );
};

export function evaluateAct02(props: ActSceneProps): ActRenderOutput {
  const {localFrame} = props;

  // Beat 1: local 0..101 — Close-up on VarrethFarmerRig showing silver hair, red eyes, black horns, striped sock & straw
  if (localFrame < 102) {
    const u = smoothstep01(0, 101, localFrame);
    return {
      camera: {
        pos: [lerp(0.28, 0.16, u), lerp(2.94, 2.98, u), lerp(4.75, 4.15, u)],
        look: [-0.08, lerp(2.88, 2.92, u), 0.0],
        fov: lerp(42, 40, u),
        dutchDeg: 0,
      },
      lighting: SUNNY_FARM_LIGHTING,
    };
  }

  // Beat 2: local 102..167 — Innocent deadpan Lucas holding PatOfButter with FarmOxRig peeking behind him
  const u = smoothstep01(102, 167, localFrame);
  return {
    camera: {
      pos: [lerp(0.18, 0.08, u), lerp(1.88, 1.94, u), lerp(4.75, 4.18, u)],
      look: [-0.05, lerp(1.72, 1.78, u), -0.15],
      fov: lerp(44, 42, u),
      dutchDeg: 0,
    },
    lighting: SUNNY_FARM_LIGHTING,
  };
}

export const Act02Scene: React.FC<ActSceneProps> = ({
  rawFrame,
  localFrame,
  tSec,
  voiceRms,
  mouths,
  visible,
}) => {
  const showVarrethClose = visible && localFrame < 102;
  const showLucasButter = visible && localFrame >= 102;

  const sweepPose = useMemo<ActorPose>(() => {
    const base = evaluateLifeMotionAt({
      preset: 'relaxed_idle',
      tSec,
      seed: 17,
    });
    const sweep = Math.sin(tSec * 2.9);
    return {
      ...base,
      spineRot: {...base.spineRot, x: 0.03, y: sweep * 0.07},
      chestRot: {...base.chestRot, x: 0.04, y: sweep * 0.11},
      headRot: {x: 0.02, y: -sweep * 0.06, z: Math.sin(tSec * 1.3) * 0.03},
      // Calm gentle sweeping arm motion
      rightShoulderRot: {x: -0.44, y: -0.16 + sweep * 0.18, z: 0.12 + sweep * 0.1},
      rightForearmRot: {x: -0.62, y: 0.08, z: -0.24 - sweep * 0.14},
      rightWristRot: {x: 0.1, y: 0.0, z: sweep * 0.12},
      rightHandPose: 'open_gesture',
      leftShoulderRot: {x: -0.36, y: 0.24 + sweep * 0.14, z: -0.06 + sweep * 0.08},
      leftForearmRot: {x: -0.58, y: -0.12, z: 0.34 - sweep * 0.12},
      leftHandPose: 'relaxed',
    };
  }, [tSec]);

  const lucasButterPose = useMemo<ActorPose>(() => {
    const base = evaluateLifeMotionAt({
      preset: 'relaxed_idle',
      tSec,
      seed: 23,
    });
    const liftBob = Math.sin(tSec * 2.4) * 0.025 + voiceRms * 0.035;
    return {
      ...base,
      chestRot: {...base.chestRot, y: -0.06},
      headRot: {
        x: -0.03 - voiceRms * 0.03,
        y: 0.12,
        z: 0.04 + Math.sin(tSec * 1.5) * 0.02,
      },
      // Right hand holds PatOfButter up cleanly in view of camera
      rightShoulderRot: {x: -0.78 - liftBob, y: -0.08, z: 0.18},
      rightForearmRot: {x: -0.96, y: 0.05, z: -0.08},
      rightWristRot: {x: 0.24, y: 0.08, z: 0.04},
      rightHandPose: 'open_gesture',
      // Left arm calmly relaxed at side
      leftShoulderRot: {x: 0.05, y: 0, z: -0.11},
      leftForearmRot: {x: -0.18, y: 0, z: 0.04},
      leftHandPose: 'relaxed',
    };
  }, [tSec, voiceRms]);

  const varrethEye = isDkdBlink(rawFrame, 31, 90) ? 'blink' : 'neutral';
  const lucasEye = isDkdBlink(rawFrame, 43, 86) ? 'blink' : 'neutral';

  return (
    <group name="act_02_scene" visible={visible}>
      <MountainCottageExterior visible={visible} tSec={tSec} showRedBarn={true} />

      {/* Shot 1 (local 0..101): Close-up on farmer Varreth with striped sock & straw on left horn */}
      <group name="act02_shot1_varreth_sock" visible={showVarrethClose}>
        <VarrethFarmerRig
          position={[0, 0, 0]}
          rotationY={0.05}
          pose={sweepPose}
          eye={varrethEye}
          brow="neutral"
          mouth="X"
          gaze={[0, -0.02]}
          showHorns={true}
          showSockAndStraw={true}
          rightHandChild={<FarmBroom />}
          visible={showVarrethClose}
        />
        <DriftingTwigs tSec={tSec} visible={showVarrethClose} />
      </group>

      {/* Shot 2 (local 102..167): Lucas holding up PatOfButter with FarmOxRig peeking behind him */}
      <group name="act02_shot2_lucas_butter" visible={showLucasButter}>
        <CelActorRig
          dna={LUCAS_DNA}
          position={[0.26, 0, 0.38]}
          rotationY={-0.12}
          pose={lucasButterPose}
          eye={lucasEye}
          brow="neutral"
          mouth={mouths.narrator}
          gaze={[0.04, 0.0]}
          visible={showLucasButter}
          headSocketChild={<LucasHairStreak visible={showLucasButter} />}
          leftHandSocketChild={<LucasBracelets visible={false} />}
          rightHandSocketChild={
            <PatOfButter
              position={[0, -0.06, 0.08]}
              rotation={[1.38, 0.12, 0.06]}
              scale={1.18}
              visible={showLucasButter}
            />
          }
        />
        <FarmOxRig
          position={[-0.98, 0, -1.95]}
          rotationY={0.34}
          tSec={tSec}
          visible={showLucasButter}
        />
      </group>
    </group>
  );
};
