import type {} from '@react-three/fiber';
import React from 'react';
import type {CharacterDNA} from '../../../engine/types/characterDNA';
import type {ActorPose} from '../../../engine/ChoreographyLibrary';
import type {BrowMode, EyeMode} from '../../../engine/FaceDecalSystem';
import {CelActorRig} from '../../../v4/actors/CelActorRig';
import {evaluateLifeMotionAt} from '../../../v4/motion/LifeMotionLibrary';
import type {ActRenderOutput, ActSceneProps, DkdCameraPose, DkdLightingMood} from '../types';
import {clamp01, isDkdBlink, lerp, lerpVec3, smoothstep01} from '../timeline';
import lucasJson from '../cast/lucas.json';
import {VarrethFarmerRig} from '../cast/VarrethFarmerRig';
import {BiscuitRig} from '../cast/BiscuitRig';
import {LucasHairStreak} from '../cast/LucasAccessories';
import {MountainCottageExterior} from '../biomes/mountain_cottage_exterior';
import {CottageSeasonsAddon} from '../biomes/cottage_seasons_addon';
import {SilverSoupSpoon} from '../props/FarmAndHomeProps';
import {SkyTsunamiRiverWave} from '../vfx/SpatialRiftAndRiverWave';

const LUCAS_DNA = lucasJson as CharacterDNA;

// Exact Varreth right-arm Euler angles so the SilverSoupSpoon sits upright
// at shoulder/chin height beside his deadpan face (-1.12 - 0.82 = -1.94 rad pitch).
const SPOON_ARM_SHOULDER_X = -1.12;
const SPOON_ARM_FOREARM_X = -0.82;

const DAY_LIGHTING: DkdLightingMood = {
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
  rimIntensity: 0.82,
};

const SPRING_LIGHTING: DkdLightingMood = {
  bgHex: '#b8d7f5',
  fogHex: '#f5d9e6',
  fogDensity: 0.009,
  keyColor: '#fff0ea',
  keyIntensity: 2.08,
  keyPos: [8, 12, 9],
  hemiSky: '#ffdce8',
  hemiGround: '#6f9c54',
  hemiIntensity: 1.08,
  rimColor: '#ffc8dd',
  rimIntensity: 0.85,
};

const WINTER_LIGHTING: DkdLightingMood = {
  bgHex: '#aec6e3',
  fogHex: '#dce8f6',
  fogDensity: 0.011,
  keyColor: '#eef5ff',
  keyIntensity: 1.95,
  keyPos: [8, 11, 7],
  hemiSky: '#cfe2ff',
  hemiGround: '#b8c8dc',
  hemiIntensity: 1.15,
  rimColor: '#d4ecff',
  rimIntensity: 0.9,
};

function makeSpoonHoldPose(tSec: number, voiceRms: number): ActorPose {
  const base = evaluateLifeMotionAt({
    preset: 'relaxed_idle',
    tSec,
    seed: 51,
    voiceRms,
  });
  const sway = Math.sin(tSec * 2.1) * 0.025;
  const talkNod = voiceRms * Math.sin(tSec * 12.0) * 0.04;
  return {
    ...base,
    chestRot: {
      x: 0.02,
      y: -0.06 + sway * 0.6,
      z: 0,
    },
    headRot: {
      x: -0.02 + talkNod,
      y: 0.04,
      z: Math.sin(tSec * 1.4) * 0.02,
    },
    leftShoulderRot: {x: 0.14, y: 0, z: -0.14},
    leftForearmRot: {x: -0.34, y: 0, z: 0.24},
    leftHandPose: 'relaxed',
    rightShoulderRot: {
      x: SPOON_ARM_SHOULDER_X + sway,
      y: -0.14,
      z: -0.1,
    },
    rightForearmRot: {
      x: SPOON_ARM_FOREARM_X - sway * 0.6,
      y: 0.06,
      z: -0.12,
    },
    rightWristRot: {x: 0, y: 0, z: 0.08},
    rightHandPose: 'fist_brace',
  };
}

function makeLucasTossPose(localFrame: number, tSec: number): ActorPose {
  const throwAmt = smoothstep01(0, 18, localFrame) * (1 - smoothstep01(18, 36, localFrame));
  if (localFrame < 38) {
    const base = evaluateLifeMotionAt({
      preset: 'relaxed_idle',
      tSec,
      seed: 17,
    });
    const arc = Math.sin(clamp01(localFrame / 26) * Math.PI);
    return {
      ...base,
      hipsPos: {x: base.hipsPos.x, y: base.hipsPos.y + arc * 0.04, z: 0},
      chestRot: {x: -0.08 + throwAmt * 0.22, y: -0.18 + throwAmt * 0.36, z: 0},
      headRot: {x: -0.06, y: 0.12, z: 0.04},
      rightShoulderRot: {x: -0.45 - arc * 1.45, y: 0.12, z: 0.26},
      rightForearmRot: {x: -0.55 + throwAmt * 0.35, y: 0, z: -0.1},
      rightHandPose: 'open_gesture',
      leftShoulderRot: {x: 0.2 + arc * 0.28, y: 0, z: -0.28},
      leftForearmRot: {x: -0.35, y: 0, z: 0.08},
    };
  }
  return evaluateLifeMotionAt({
    preset: 'cheerful_wave_salute',
    tSec,
    seed: 17,
  });
}

function makeVarrethSighPose(localFrame: number, tSec: number, voiceRms: number): ActorPose {
  const base = evaluateLifeMotionAt({
    preset: 'hands_clasped_behind_back',
    tSec,
    seed: 55,
    voiceRms,
  });
  // Sigh shoulder-slump timed right to s_sigh (local 360) and "Sloppy." (local 364..406)
  const sighDrop = smoothstep01(354, 366, localFrame) * (1 - 0.35 * smoothstep01(376, 405, localFrame));
  const talkNod = voiceRms * Math.sin(tSec * 10.5) * 0.035;
  return {
    ...base,
    spineRot: {x: base.spineRot.x + sighDrop * 0.09, y: 0, z: base.spineRot.z},
    chestRot: {x: base.chestRot.x + sighDrop * 0.08, y: 0.08, z: base.chestRot.z},
    headRot: {
      x: 0.05 + sighDrop * 0.11 + talkNod,
      y: lerp(0.28, -0.06, smoothstep01(360, 384, localFrame)),
      z: -0.04 * sighDrop,
    },
  };
}

export function evaluateAct05(props: ActSceneProps): ActRenderOutput {
  const {localFrame} = props;

  if (localFrame <= 125) {
    // Shot 5A: Biscuit bounding happily across sunlit cottage lawn carrying 3 sticks
    const u = smoothstep01(0, 125, localFrame);
    const barkPulse = Math.sin(smoothstep01(20, 36, localFrame) * Math.PI) * 0.12;
    const camera: DkdCameraPose = {
      pos: lerpVec3([-0.25, 2.38, 10.0], [0.22, 2.25 + barkPulse * 0.4, 9.2], u),
      look: lerpVec3([0.12, 1.85, -1.7], [0.35, 1.92, -2.0], u),
      fov: 52,
      dutchDeg: lerp(-0.8, 0.6, u),
    };
    return {camera, lighting: DAY_LIGHTING};
  }

  if (localFrame <= 290) {
    // Shot 5B: Varreth deadpan holds SilverSoupSpoon while SkyTsunamiRiverWave looms behind
    let pos: [number, number, number];
    let look: [number, number, number];
    let fov = 54;
    if (localFrame <= 190) {
      const u = smoothstep01(126, 190, localFrame);
      pos = lerpVec3([0.08, 2.6, 8.25], [0.02, 2.66, 7.65], u);
      look = lerpVec3([0.0, 3.25, -2.2], [0.0, 3.45, -2.6], u);
    } else if (localFrame <= 219) {
      // Pull slightly wider on "my dad told me." to highlight the colossal floating river
      const u = smoothstep01(191, 219, localFrame);
      pos = lerpVec3([0.02, 2.66, 7.65], [0.0, 2.75, 9.45], u);
      look = lerpVec3([0.0, 3.45, -2.6], [0.05, 4.1, -3.2], u);
      fov = lerp(54, 56, u);
    } else {
      // Crisp deadpan push-in on "drinking a river with a spoon. Just take the river."
      const u = smoothstep01(220, 290, localFrame);
      pos = lerpVec3([0.0, 2.75, 9.45], [-0.06, 2.72, 6.9], u);
      look = lerpVec3([0.05, 4.1, -3.2], [0.0, 3.22, -1.6], u);
      fov = lerp(56, 53, u);
    }
    return {
      camera: {pos, look, fov, dutchDeg: 0.4},
      lighting: DAY_LIGHTING,
    };
  }

  if (localFrame <= 350) {
    // Shot 5C: Spring cherry blossom season swirling around the cottage & barn
    const u = smoothstep01(291, 350, localFrame);
    return {
      camera: {
        pos: lerpVec3([-0.75, 2.45, 9.7], [0.35, 2.3, 8.9], u),
        look: lerpVec3([0.3, 2.15, -3.5], [0.55, 2.2, -3.7], u),
        fov: 54,
        dutchDeg: -0.5,
      },
      lighting: SPRING_LIGHTING,
    };
  }

  // Shot 5D: Winter snow + giant horned Demon-Snowman + Varreth deadpan sigh "Sloppy."
  const u = smoothstep01(351, 410, localFrame);
  return {
    camera: {
      pos: lerpVec3([1.35, 2.38, 7.65], [1.18, 2.3, 6.85], u),
      look: lerpVec3([1.55, 2.08, -0.95], [1.45, 2.12, -0.82], u),
      fov: 54,
      dutchDeg: 0.6,
    },
    lighting: WINTER_LIGHTING,
  };
}

export const Act05Scene: React.FC<ActSceneProps> = ({
  rawFrame,
  localFrame,
  tSec,
  voiceRms,
  mouths,
  visible,
}) => {
  const isFetch = localFrame <= 125;
  const isSpoon = localFrame >= 126 && localFrame <= 290;
  const isSpring = localFrame >= 291 && localFrame <= 350;
  const isWinter = localFrame >= 351;

  const activeSeason: 'spring_blossom' | 'winter_snow' | 'none' = isSpring
    ? 'spring_blossom'
    : isWinter
      ? 'winter_snow'
      : 'none';

  // Shot 5A Biscuit fetch trajectory: joyful figure-arc across sunlit lawn
  const fetchU = smoothstep01(0, 125, localFrame);
  const biscuitRunX = lerp(2.05, -0.25, smoothstep01(0, 62, localFrame))
    + (localFrame > 62 ? lerp(0, 1.55, smoothstep01(62, 125, localFrame)) : 0);
  const biscuitRunZ = -0.35 + Math.sin(fetchU * Math.PI) * 1.1;
  const biscuitYaw = lerp(-1.18, 1.05, smoothstep01(54, 70, localFrame));
  const barkHopY = Math.sin(smoothstep01(20, 36, localFrame) * Math.PI) * 0.24;

  const biscuitPos: [number, number, number] = isFetch
    ? [biscuitRunX, barkHopY, biscuitRunZ]
    : isSpring
      ? [1.15, 0, 0.35]
      : [1.1, 0, -1.42];
  const biscuitRotY = isFetch ? biscuitYaw : isSpring ? -0.45 : 0.72;
  const biscuitMode = isFetch ? 'fetch_run' : isSpring ? 'idle' : 'watch';
  const biscuitVisible = visible && (isFetch || isSpring || isWinter);

  // Lucas placement & acting across all 4 beats
  const lucasPos: [number, number, number] = isFetch
    ? [-1.2, 0, 1.45]
    : isSpoon
      ? [1.15, 0, 0.35]
      : isSpring
        ? [-0.95, 0, -0.25]
        : [-0.2, 0, -0.65];
  const lucasRotY = isFetch
    ? lerp(0.95, 0.55, fetchU)
    : isSpoon
      ? -0.78
      : isSpring
        ? 0.38
        : 1.05;
  const lucasBlink = isDkdBlink(rawFrame, 7, 92);
  const lucasEye: EyeMode = lucasBlink
    ? 'blink'
    : isSpoon
      ? 'wide_nervous'
      : 'neutral';
  const lucasBrow: BrowMode = isSpoon ? 'raised' : isFetch ? 'raised' : 'neutral';
  const lucasPose: ActorPose = isFetch
    ? makeLucasTossPose(localFrame, tSec)
    : isSpoon
      ? evaluateLifeMotionAt({preset: 'hip_weight_shift_listen', tSec, seed: 21, tiltDir: -1})
      : isSpring
        ? evaluateLifeMotionAt({preset: 'talking_emphasis_gestures', tSec, seed: 31, voiceRms: 0.28})
        : evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 41});

  // Varreth placement & lip-sync across Spoon, Spring, and Winter beats
  const varrethVisible = visible && (isSpoon || isSpring || isWinter);
  const varrethPos: [number, number, number] = isSpoon
    ? [-0.18, 0, 1.55]
    : isSpring
      ? [0.42, 0, -1.25]
      : [0.9, 0, 0.65];
  const varrethRotY = isSpoon ? 0.16 : isSpring ? -0.18 : -0.12;
  const varrethBlink = isDkdBlink(rawFrame, 11, 98);
  const varrethEye: EyeMode = varrethBlink ? 'blink' : 'half_lidded';
  const varrethBrow: BrowMode = isSpoon ? 'skeptical' : isWinter ? 'skeptical' : 'neutral';
  const varrethPose: ActorPose = isSpoon
    ? makeSpoonHoldPose(tSec, voiceRms)
    : isWinter
      ? makeVarrethSighPose(localFrame, tSec, voiceRms)
      : evaluateLifeMotionAt({preset: 'hands_clasped_behind_back', tSec, seed: 53});

  return (
    <group name="act_05_scene" visible={visible}>
      <MountainCottageExterior visible={visible} tSec={tSec} showRedBarn={true} />

      <CottageSeasonsAddon
        visible={visible && (isSpring || isWinter)}
        tSec={tSec}
        season={activeSeason}
      />

      {/* Monumental floating river hovering behind the cottage during spoon speech */}
      <SkyTsunamiRiverWave
        position={[0.0, 5.2, -9.8]}
        tSec={tSec}
        scale={0.92}
        visible={visible && isSpoon}
      />

      {/* Fluffy 3-headed Biscuit carrying 3 fetch sticks in fetch_run */}
      <BiscuitRig
        position={biscuitPos}
        rotationY={biscuitRotY}
        mode={biscuitMode}
        tSec={tSec}
        scale={isFetch ? 1.44 : 1.24}
        visible={biscuitVisible}
      />

      {/* Lucas with his iconic front-left white hair streak */}
      <CelActorRig
        dna={LUCAS_DNA}
        position={lucasPos}
        rotationY={lucasRotY}
        pose={lucasPose}
        eye={lucasEye}
        brow={lucasBrow}
        mouth={isFetch ? 'smug_smile' : isSpoon ? 'X' : 'A'}
        gaze={isSpoon ? [-0.25, 0.2] : [0, 0]}
        visible={visible}
        warmRimHex={isWinter ? '#d8ebff' : '#ffe6b5'}
        headSocketChild={<LucasHairStreak visible={true} />}
      />

      {/* VarrethFarmerRig with horns; raises gleaming SilverSoupSpoon during local 126..290 */}
      <VarrethFarmerRig
        position={varrethPos}
        rotationY={varrethRotY}
        pose={varrethPose}
        eye={varrethEye}
        brow={varrethBrow}
        mouth={mouths.varreth}
        gaze={isWinter && localFrame < 364 ? [0.25, 0.05] : [0, 0]}
        showHorns={true}
        showSockAndStraw={false}
        visible={varrethVisible}
        rightHandChild={
          <group
            visible={isSpoon}
            position={[0.02, 0.16, 0.05]}
            rotation={[-(SPOON_ARM_SHOULDER_X + SPOON_ARM_FOREARM_X) - Math.PI * 0.5, 0.18, Math.PI]}
            scale={1.48}
          >
            <SilverSoupSpoon visible={true} />
          </group>
        }
      />
    </group>
  );
};
