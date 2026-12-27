import type {} from '@react-three/fiber';
import React, {useLayoutEffect, useRef} from 'react';
import type * as THREE from 'three';

import type {ActorPose} from '../../../engine/ChoreographyLibrary';
import type {BrowMode, EyeMode, MouthCue} from '../../../engine/FaceDecalSystem';
import type {CharacterDNA} from '../../../engine/types/characterDNA';
import {CelActorRig} from '../../../v4/actors/CelActorRig';
import {evaluateLifeMotionAt} from '../../../v4/motion/LifeMotionLibrary';

import {LucasBedroomInterior} from '../biomes/lucas_bedroom_interior';
import lucasJson from '../cast/lucas.json';
import {LucasBracelets, LucasHairStreak} from '../cast/LucasAccessories';
import {VarrethFarmerRig} from '../cast/VarrethFarmerRig';
import {FryingPan, WoodenPracticeSword} from '../props/FarmAndHomeProps';
import {isDkdBlink, lerp, lerpVec3, smoothstep01} from '../timeline';
import type {DkdLightingMood, ActRenderOutput, ActSceneProps} from '../types';

const LUCAS_DNA = lucasJson as CharacterDNA;

const BEDROOM_MORNING_LIGHT: DkdLightingMood = {
  bgHex: '#b8d9f0',
  fogHex: '#f5e8cc',
  fogDensity: 0.012,
  keyColor: '#fff0cc',
  keyIntensity: 2.35,
  keyPos: [3.2, 6.2, 4.4],
  hemiSky: '#cfe9ff',
  hemiGround: '#a87d52',
  hemiIntensity: 1.05,
  rimColor: '#ffe6ad',
  rimIntensity: 0.72,
};

/**
 * Mounts a single rune bracelet band cleanly around one wrist by hiding the
 * sibling band inside the paired LucasBracelets component and cancelling its
 * local ±0.145 offset.
 */
const SingleWristBracelet: React.FC<{
  side: 'left' | 'right';
  glowIntensity: number;
}> = ({side, glowIntensity}) => {
  const wrapRef = useRef<THREE.Group>(null);

  useLayoutEffect(() => {
    const grp = wrapRef.current;
    if (!grp) return;
    const hideName = side === 'left' ? 'lucas_bracelet_right' : 'lucas_bracelet_left';
    const keepName = side === 'left' ? 'lucas_bracelet_left' : 'lucas_bracelet_right';
    const hideObj = grp.getObjectByName(hideName);
    const keepObj = grp.getObjectByName(keepName);
    if (hideObj) hideObj.visible = false;
    if (keepObj) keepObj.visible = true;
  }, [side]);

  const cancelOffsetX = side === 'left' ? 0.145 : -0.145;

  return (
    <group position={[0, 0.11, -0.02]} scale={[1.28, 1.0, 1.28]}>
      <group ref={wrapRef} position={[cancelOffsetX, 0, 0]}>
        <LucasBracelets visible glowIntensity={glowIntensity} />
      </group>
    </group>
  );
};

export function evaluateAct07(props: ActSceneProps): ActRenderOutput {
  const {localFrame} = props;

  // Beat 7A (0..108): Establishing pan from ORION metal lunchbox & toy blocks -> giant ORION poster over bed
  if (localFrame <= 108) {
    const panT = smoothstep01(18, 90, localFrame);
    const pushT = smoothstep01(90, 108, localFrame);
    const startPos: [number, number, number] = [0.76, 1.38, -0.25];
    const endPos: [number, number, number] = [-1.96, 2.48, 0.18];
    const startLook: [number, number, number] = [0.68, 1.06, -2.78];
    const endLook: [number, number, number] = [-2.0, 2.42, -3.53];
    const pos = lerpVec3(startPos, endPos, panT);
    const look = lerpVec3(startLook, endLook, panT);
    pos[2] = lerp(pos[2], -0.12, pushT);

    return {
      camera: {
        pos,
        look,
        fov: lerp(46, 44, panT),
      },
      lighting: BEDROOM_MORNING_LIGHT,
    };
  }

  // Beat 7B (109..248): Heroic low 3/4 view of Lucas under hanging paper stars, sword up, chin out
  if (localFrame <= 248) {
    const driftT = smoothstep01(109, 248, localFrame);
    const pos = lerpVec3([1.18, 1.56, 3.05], [0.72, 1.42, 2.68], driftT);
    const look = lerpVec3([-0.10, 1.94, -0.95], [-0.04, 2.04, -0.85], driftT);
    return {
      camera: {
        pos,
        look,
        fov: lerp(48, 46, driftT),
      },
      lighting: BEDROOM_MORNING_LIGHT,
    };
  }

  // Beat 7C (249..347): Cut to Varreth at doorway glaring deadpan, then turning and exiting
  const walkCamT = smoothstep01(306, 347, localFrame);
  return {
    camera: {
      pos: lerpVec3([1.32, 2.22, 1.25], [1.48, 2.26, 1.02], walkCamT),
      look: lerpVec3([2.52, 2.26, -2.42], [2.88, 2.24, -2.98], walkCamT),
      fov: lerp(50, 48, walkCamT),
    },
    lighting: {
      ...BEDROOM_MORNING_LIGHT,
      keyIntensity: 2.15,
      rimIntensity: 0.68,
    },
  };
}

export const Act07Scene: React.FC<ActSceneProps> = ({
  rawFrame,
  localFrame,
  tSec,
  voiceRms,
  mouths,
  visible,
}) => {
  const showLucas = localFrame >= 109 && localFrame <= 248;
  const showVarreth = localFrame >= 249;

  // --- Lucas Heroic Orion Pose ("sword up, chin out") ---
  const lucasBase = evaluateLifeMotionAt({
    preset: 'relaxed_idle',
    tSec,
    seed: 71,
    voiceRms,
  });
  const raiseT = smoothstep01(109, 134, localFrame);
  const proudPulse = Math.sin(tSec * 2.8) * 0.025 * raiseT;

  const lucasPose: ActorPose = {
    ...lucasBase,
    hipsPos: {
      x: 0,
      y: lucasBase.hipsPos.y + 0.015 * raiseT,
      z: 0,
    },
    spineRot: {
      x: -0.05 * raiseT,
      y: -0.06 * raiseT,
      z: 0,
    },
    chestRot: {
      x: -0.10 * raiseT + proudPulse * 0.35,
      y: -0.10 * raiseT,
      z: -0.03 * raiseT,
    },
    headRot: {
      x: -0.22 * raiseT + proudPulse * 0.4,
      y: 0.14 * raiseT,
      z: -0.04 * raiseT,
    },
    // Right arm straight up raising WoodenPracticeSword toward paper stars
    rightShoulderRot: {
      x: lerp(0.02, -2.72 + proudPulse, raiseT),
      y: 0,
      z: lerp(0.09, 0.22, raiseT),
    },
    rightForearmRot: {
      x: lerp(-0.13, -0.14, raiseT),
      y: 0,
      z: 0,
    },
    rightWristRot: {x: 0, y: 0, z: 0},
    rightHandPose: 'sword_grip',
    // Left fist planted proudly on hip
    leftShoulderRot: {
      x: lerp(0.02, 0.16, raiseT),
      y: 0,
      z: lerp(-0.09, -0.34, raiseT),
    },
    leftForearmRot: {
      x: lerp(-0.13, -0.68, raiseT),
      y: 0,
      z: lerp(0.04, 0.28, raiseT),
    },
    leftHandPose: 'fist_brace',
    leftHipRot: {x: -0.06 * raiseT, y: 0, z: -0.06 * raiseT},
    rightHipRot: {x: 0.06 * raiseT, y: 0, z: 0.06 * raiseT},
    scarfSway: {
      x: 0.12 + Math.sin(tSec * 2.5) * 0.04,
      y: 0,
      z: 0.06 + Math.cos(tSec * 2.1) * 0.03,
    },
  };

  const lucasBlink = isDkdBlink(rawFrame, 17, 92);
  const lucasEye: EyeMode = lucasBlink ? 'blink' : 'neutral';
  const lucasBrow: BrowMode = 'raised';
  const lucasMouth: MouthCue = mouths.lucas !== 'X' ? mouths.lucas : 'smug_smile';
  const braceletGlow = 0.42 + 0.16 * Math.sin(tSec * 3.1);

  // --- Varreth Doorway Deadpan Glare -> Abrupt Turn & Exit ---
  const turnT = smoothstep01(300, 320, localFrame);
  const walkT = smoothstep01(312, 347, localFrame);
  const isWalking = localFrame >= 312;

  const varrethIdle = evaluateLifeMotionAt({
    preset: 'relaxed_idle',
    tSec,
    seed: 19,
    voiceRms: 0,
  });
  const varrethWalk = evaluateLifeMotionAt({
    preset: 'casual_walk_stroll',
    tSec,
    seed: 19,
    walkSpeedScale: 1.15,
  });

  const varrethBase = isWalking ? varrethWalk : varrethIdle;
  // Glare leftward toward the ORION poster before snapping straight away into the doorway
  const headGlareY = lerp(-0.68, 0, turnT);
  const varrethPose: ActorPose = {
    ...varrethBase,
    chestRot: {
      ...varrethBase.chestRot,
      x: varrethBase.chestRot.x + smoothstep01(322, 347, localFrame) * 0.16,
    },
    headRot: {
      x: lerp(0.02, 0.08, smoothstep01(322, 347, localFrame)),
      y: headGlareY,
      z: lerp(-0.04, 0, turnT),
    },
    // Right hand steadily holding heavy cast-iron FryingPan
    rightShoulderRot: {x: -0.28, y: 0, z: 0.16},
    rightForearmRot: {x: -0.92, y: 0, z: 0},
    rightWristRot: {x: 0.05, y: 0, z: 0},
    rightHandPose: 'fist_brace',
  };

  const varrethPos: [number, number, number] = [
    lerp(2.48, 3.08, walkT),
    0,
    lerp(-2.35, -3.02, walkT),
  ];
  const varrethRotY = lerp(0.4, Math.PI, turnT);
  const varrethBlink = isDkdBlink(rawFrame, 41, 108);
  const varrethEye: EyeMode =
    localFrame >= 295 && localFrame <= 299
      ? 'blink'
      : varrethBlink
        ? 'blink'
        : 'suspicious_squint';
  const varrethBrow: BrowMode = 'furrowed';
  const varrethGaze: [number, number] = turnT < 0.35 ? [-0.72, 0.06] : [0, 0];

  return (
    <group visible={visible} name="act07_orion_poster_and_pose">
      <LucasBedroomInterior visible={visible} tSec={tSec} />

      <CelActorRig
        dna={LUCAS_DNA}
        position={[0.08, 0, -0.78]}
        rotationY={0.14}
        pose={lucasPose}
        eye={lucasEye}
        brow={lucasBrow}
        mouth={lucasMouth}
        gaze={[0.12, -0.18]}
        visible={showLucas}
        warmRimHex="#ffe6aa"
        headSocketChild={<LucasHairStreak visible />}
        leftHandSocketChild={<SingleWristBracelet side="left" glowIntensity={braceletGlow} />}
        rightHandSocketChild={
          <group>
            <SingleWristBracelet side="right" glowIntensity={braceletGlow} />
            <WoodenPracticeSword
              visible
              position={[0, -0.02, 0.04]}
              rotation={[Math.PI - 0.25, 0, 0]}
              scale={0.94}
            />
          </group>
        }
      />

      <VarrethFarmerRig
        position={varrethPos}
        rotationY={varrethRotY}
        pose={varrethPose}
        eye={varrethEye}
        brow={varrethBrow}
        mouth={mouths.varreth}
        gaze={varrethGaze}
        showHorns
        showSockAndStraw={false}
        visible={showVarreth}
        rightHandChild={
          <FryingPan
            visible
            position={[0, -0.02, 0.46]}
            rotation={[0.18, 0, 0]}
            scale={0.95}
          />
        }
      />
    </group>
  );
};
