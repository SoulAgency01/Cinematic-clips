import React, {useMemo} from 'react';
import type {} from '@react-three/fiber';
import type {CharacterDNA} from '../../../engine/types/characterDNA';
import type {ActorPose} from '../../../engine/ChoreographyLibrary';
import {CelActorRig} from '../../../v4/actors/CelActorRig';
import {evaluateLifeMotionAt} from '../../../v4/motion/LifeMotionLibrary';
import type {ActRenderOutput, ActSceneProps, DkdLightingMood} from '../types';
import {isDkdBlink, lerp, smoothstep01} from '../timeline';
import lucasJson from '../cast/lucas.json';
import {VarrethDemonRig} from '../cast/VarrethDemonRig';
import {VarrethFarmerRig} from '../cast/VarrethFarmerRig';
import {LucasBracelets, LucasHairStreak} from '../cast/LucasAccessories';
import {CrowdPool} from '../cast/CrowdPool';
import {ShoulderChickRig} from '../cast/CowAndChickRigs';
import {TownSquareNight} from '../biomes/town_square_night';
import {MountainCottageExterior} from '../biomes/mountain_cottage_exterior';
import {WantedPosterWall} from '../biomes/wanted_poster_wall';
import {GiantCarrot} from '../props/FarmAndHomeProps';

const LUCAS_DNA = lucasJson as CharacterDNA;

const TOWN_NIGHT_LIGHTING: DkdLightingMood = {
  bgHex: '#0b0e1f',
  fogHex: '#18132d',
  fogDensity: 0.022,
  keyColor: '#a6baff',
  keyIntensity: 0.95,
  keyPos: [6, 10, 5],
  hemiSky: '#31407c',
  hemiGround: '#4a2118',
  hemiIntensity: 0.68,
  rimColor: '#ff2b40',
  rimIntensity: 2.15,
};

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

const WANTED_WALL_LIGHTING: DkdLightingMood = {
  bgHex: '#7cc4ff',
  fogHex: '#d8efff',
  fogDensity: 0.006,
  keyColor: '#fff3d6',
  keyIntensity: 2.15,
  keyPos: [5, 11, 9],
  hemiSky: '#b5e2ff',
  hemiGround: '#b89f7c',
  hemiIntensity: 0.98,
  rimColor: '#ffe4a6',
  rimIntensity: 0.56,
};

const VILLAGER_POSITIONS: Array<[number, number, number]> = [
  // Left flanking corridor cluster (clear center sightline to colossal Demon King)
  [-0.85, 0, -2.8],
  [-1.55, 0, -2.35],
  [-2.25, 0, -1.9],
  [-1.1, 0, -1.25],
  [-1.95, 0, -0.8],
  [-0.9, 0, 0.0],
  [-1.7, 0, 0.3],
  [-2.35, 0, 0.85],
  // Right flanking corridor cluster
  [0.85, 0, -2.8],
  [1.55, 0, -2.35],
  [2.25, 0, -1.9],
  [1.1, 0, -1.25],
  [1.95, 0, -0.8],
  [0.9, 0, 0.0],
  [1.7, 0, 0.3],
  [2.35, 0, 0.85],
];

const GIANT_LOOK_TARGET: [number, number, number] = [0, 4.2, -5.2];

export function evaluateAct01(props: ActSceneProps): ActRenderOutput {
  const {localFrame} = props;

  // Beat 1: local 0..107 — Low-angle looming Demon King shadow giant over terrified crowd
  if (localFrame < 108) {
    const u = smoothstep01(0, 107, localFrame);
    return {
      camera: {
        pos: [lerp(0.28, -0.18, u), lerp(1.18, 1.05, u), lerp(7.45, 6.35, u)],
        look: [0, lerp(4.85, 5.45, u), -5.0],
        fov: lerp(62, 58, u),
        dutchDeg: lerp(-3.0, -1.2, u),
      },
      lighting: TOWN_NIGHT_LIGHTING,
      overlay: (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background:
              'radial-gradient(ellipse at 50% 34%, rgba(255,20,40,0) 42%, rgba(28,4,14,0.42) 100%)',
          }}
        />
      ),
    };
  }

  // Beat 2: local 108..185 — Hard cut to sunlit farm Varreth calmly holding giant carrot + chick
  if (localFrame < 186) {
    const u = smoothstep01(108, 185, localFrame);
    return {
      camera: {
        pos: [lerp(-0.42, -0.26, u), lerp(2.22, 2.34, u), lerp(6.85, 5.95, u)],
        look: [0.06, lerp(2.25, 2.38, u), -0.1],
        fov: lerp(46, 44, u),
        dutchDeg: 0,
      },
      lighting: SUNNY_FARM_LIGHTING,
    };
  }

  // Beat 3: local 186..287 — Wanted poster wall with Lucas squinting & gesturing toward posters
  const u = smoothstep01(186, 287, localFrame);
  return {
    camera: {
      pos: [lerp(-0.95, -0.75, u), lerp(1.55, 1.52, u), lerp(6.85, 6.25, u)],
      look: [lerp(0.08, 0.16, u), lerp(2.02, 2.05, u), -2.12],
      fov: lerp(55, 52, u),
      dutchDeg: 0,
    },
    lighting: WANTED_WALL_LIGHTING,
  };
}

export const Act01Scene: React.FC<ActSceneProps> = ({
  rawFrame,
  localFrame,
  tSec,
  voiceRms,
  mouths,
  visible,
}) => {
  const showNight = visible && localFrame < 108;
  const showFarm = visible && localFrame >= 108 && localFrame < 186;
  const showWall = visible && localFrame >= 186;

  const demonPose = useMemo<ActorPose>(
    () =>
      evaluateLifeMotionAt({
        preset: 'relaxed_idle',
        tSec,
        seed: 1,
      }),
    [tSec],
  );

  const farmerPose = useMemo<ActorPose>(() => {
    const base = evaluateLifeMotionAt({
      preset: 'relaxed_idle',
      tSec,
      seed: 3,
    });
    const gentleBob = Math.sin(tSec * 1.9) * 0.03;
    return {
      ...base,
      chestRot: {...base.chestRot, y: -0.06},
      headRot: {x: 0.03 + Math.sin(tSec * 1.4) * 0.02, y: 0.04, z: Math.sin(tSec * 0.9) * 0.025},
      // Right hand casually holds giant carrot upright at chest height
      rightShoulderRot: {x: -0.58 + gentleBob, y: -0.1, z: 0.16},
      rightForearmRot: {x: -0.92, y: 0.0, z: -0.12},
      rightWristRot: {x: 0.12, y: 0.0, z: 0.08},
      rightHandPose: 'open_gesture',
      // Left arm calm at side
      leftShoulderRot: {x: 0.08, y: 0, z: -0.12},
      leftForearmRot: {x: -0.22, y: 0, z: 0.04},
      leftHandPose: 'relaxed',
    };
  }, [tSec]);

  const lucasWallPose = useMemo<ActorPose>(() => {
    const base = evaluateLifeMotionAt({
      preset: 'talking_emphasis_gestures',
      tSec,
      seed: 11,
      voiceRms,
    });
    const pointBeat = Math.sin(tSec * 3.1) * 0.06 + voiceRms * 0.08;
    return {
      ...base,
      hipsRot: {...base.hipsRot, y: -0.12},
      chestRot: {...base.chestRot, y: -0.18},
      headRot: {x: -0.02 - voiceRms * 0.04, y: 0.34, z: -0.05},
      // Left arm gestures cleanly out toward the giant VARRETH poster
      leftShoulderRot: {x: -0.14 - pointBeat * 0.4, y: 0.25, z: -1.12},
      leftForearmRot: {x: -0.22, y: 0.08, z: -0.14},
      leftWristRot: {x: 0.04, y: 0.12, z: 0.12},
      leftHandPose: 'open_gesture',
      // Right arm relaxed with deadpan shrug energy
      rightShoulderRot: {x: -0.06, y: 0, z: 0.14},
      rightForearmRot: {x: -0.28 - voiceRms * 0.12, y: 0, z: -0.06},
      rightHandPose: 'relaxed',
    };
  }, [tSec, voiceRms]);

  const farmerEye = isDkdBlink(rawFrame, 7, 88) ? 'blink' : 'neutral';
  const lucasEye = isDkdBlink(rawFrame, 19, 96) ? 'blink' : 'suspicious_squint';

  return (
    <group name="act_01_scene" visible={visible}>
      {/* Shot 1 (local 0..107): Terrified night town square under colossal Demon King silhouette */}
      <group name="act01_shot1_night" visible={showNight}>
        <TownSquareNight visible={showNight} tSec={tSec} />
        <CrowdPool
          positions={VILLAGER_POSITIONS}
          lookAt={GIANT_LOOK_TARGET}
          mode="terrified"
          tSec={tSec}
          seed={101}
          palette="town"
          visible={showNight}
        />
        <VarrethDemonRig
          position={[0, 0, -6.5]}
          rotationY={0}
          pose={demonPose}
          eye="angry_glow"
          brow="intense_snarl"
          mouth="smug_smile"
          shadowGiantMode={true}
          scale={2.4}
          tSec={tSec}
          visible={showNight}
        />
      </group>

      {/* Shot 2 (local 108..185): Sunlit farmer Varreth holding Giant Carrot + Shoulder Chick */}
      <group name="act01_shot2_farm" visible={showFarm}>
        <MountainCottageExterior visible={showFarm} tSec={tSec} showRedBarn={true} />
        <VarrethFarmerRig
          position={[0, 0, 0]}
          rotationY={0.08}
          pose={farmerPose}
          eye={farmerEye}
          brow="neutral"
          mouth="X"
          gaze={[0, -0.04]}
          showHorns={true}
          showSockAndStraw={false}
          rightHandChild={
            <GiantCarrot
              position={[0, -0.18, 0.14]}
              rotation={[1.32, 0.25, -0.18]}
              scale={0.78}
              visible={showFarm}
            />
          }
          visible={showFarm}
        />
        <ShoulderChickRig position={[0.52, 2.38, -0.1]} tSec={tSec} visible={showFarm} />
      </group>

      {/* Shot 3 (local 186..287): Wanted poster wall with Lucas squinting deadpan */}
      <group name="act01_shot3_wanted" visible={showWall}>
        <WantedPosterWall visible={showWall} tSec={tSec} />
        <CelActorRig
          dna={LUCAS_DNA}
          position={[1.05, 0, 0.4]}
          rotationY={-0.36}
          pose={lucasWallPose}
          eye={lucasEye}
          brow="skeptical"
          mouth={mouths.narrator}
          gaze={[0.14, 0.04]}
          visible={showWall}
          headSocketChild={<LucasHairStreak visible={showWall} />}
          leftHandSocketChild={<LucasBracelets visible={false} />}
        />
      </group>
    </group>
  );
};
