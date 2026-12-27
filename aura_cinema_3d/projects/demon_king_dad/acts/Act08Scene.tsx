import type {} from '@react-three/fiber';
import React, {useLayoutEffect, useRef} from 'react';
import type * as THREE from 'three';

import type {ActorPose} from '../../../engine/ChoreographyLibrary';
import type {BrowMode, EyeMode, MouthCue} from '../../../engine/FaceDecalSystem';
import type {CharacterDNA} from '../../../engine/types/characterDNA';
import {CelActorRig} from '../../../v4/actors/CelActorRig';
import {evaluateLifeMotionAt} from '../../../v4/motion/LifeMotionLibrary';

import {CottageDiningInterior} from '../biomes/cottage_dining_interior';
import {MountainCottageExterior} from '../biomes/mountain_cottage_exterior';
import {BiscuitRig, type BiscuitMode} from '../cast/BiscuitRig';
import lucasJson from '../cast/lucas.json';
import {LucasBracelets, LucasHairStreak} from '../cast/LucasAccessories';
import {VarrethFarmerRig} from '../cast/VarrethFarmerRig';
import {AcademyFlyer, BirthdayCake17, LeatherBackpack} from '../props/FarmAndHomeProps';
import {isDkdBlink, lerp, lerpVec3, smoothstep01} from '../timeline';
import type {DkdLightingMood, ActRenderOutput, ActSceneProps} from '../types';

const LUCAS_DNA = lucasJson as CharacterDNA;

const DINING_BIRTHDAY_LIGHT: DkdLightingMood = {
  bgHex: '#1a1524',
  fogHex: '#2f211c',
  fogDensity: 0.015,
  keyColor: '#ffcf8a',
  keyIntensity: 1.9,
  keyPos: [2.4, 5.2, 4.2],
  hemiSky: '#ffd99e',
  hemiGround: '#593922',
  hemiIntensity: 0.78,
  rimColor: '#90a8ff',
  rimIntensity: 0.45,
};

const DINING_QUIET_LIGHT: DkdLightingMood = {
  bgHex: '#13101d',
  fogHex: '#291c18',
  fogDensity: 0.018,
  keyColor: '#ffca82',
  keyIntensity: 1.5,
  keyPos: [1.4, 4.8, 3.6],
  hemiSky: '#e8b982',
  hemiGround: '#4a2e1a',
  hemiIntensity: 0.68,
  rimColor: '#8aa0e8',
  rimIntensity: 0.38,
};

const EXTERIOR_MORNING_LIGHT: DkdLightingMood = {
  bgHex: '#92c9f2',
  fogHex: '#dbeeff',
  fogDensity: 0.008,
  keyColor: '#fff5dd',
  keyIntensity: 2.55,
  keyPos: [6.5, 9.2, 6.0],
  hemiSky: '#a8d8ff',
  hemiGround: '#5d9644',
  hemiIntensity: 1.05,
  rimColor: '#fff0c4',
  rimIntensity: 0.75,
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

function buildShockLinesOverlay(opacity: number): React.ReactNode {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        opacity,
        background:
          'repeating-conic-gradient(from 0deg at 50% 44%, rgba(255,244,210,0.42) 0deg 2.2deg, transparent 2.2deg 13deg)',
        WebkitMaskImage:
          'radial-gradient(circle at 50% 44%, transparent 24%, rgba(0,0,0,0.85) 68%)',
        maskImage:
          'radial-gradient(circle at 50% 44%, transparent 24%, rgba(0,0,0,0.85) 68%)',
      }}
    />
  );
}

function buildSplatFlashOverlay(opacity: number): React.ReactNode {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        opacity,
        background:
          'radial-gradient(circle at 50% 62%, rgba(255,248,225,0.68) 0%, rgba(255,214,160,0.22) 34%, transparent 64%)',
      }}
    />
  );
}

export function evaluateAct08(props: ActSceneProps): ActRenderOutput {
  const {localFrame} = props;

  // Beat 8A (0..110): 17th birthday cake & blowing out black-flame candles
  if (localFrame <= 110) {
    const pushT = smoothstep01(0, 110, localFrame);
    return {
      camera: {
        pos: lerpVec3([0.18, 1.88, 2.75], [0.06, 1.72, 2.15], pushT),
        look: lerpVec3([0.04, 1.38, -1.15], [0.0, 1.34, -1.10], pushT),
        fov: lerp(48, 46, pushT),
      },
      lighting: DINING_BIRTHDAY_LIGHT,
    };
  }

  // Beat 8B (111..195): Lucas proudly holds up AcademyFlyer
  if (localFrame <= 195) {
    const driftT = smoothstep01(111, 195, localFrame);
    return {
      camera: {
        pos: lerpVec3([-0.16, 1.90, 1.82], [-0.26, 1.85, 1.48], driftT),
        look: lerpVec3([-0.34, 1.76, -1.22], [-0.42, 1.78, -1.24], driftT),
        fov: lerp(48, 46, driftT),
      },
      lighting: DINING_BIRTHDAY_LIGHT,
    };
  }

  // Beat 8C (196..290): Varreth stunned jaw drop -> cake drops -> Biscuit chomps x3
  if (localFrame <= 290) {
    if (localFrame <= 213) {
      const snapT = smoothstep01(196, 206, localFrame);
      return {
        camera: {
          pos: lerpVec3([0.62, 2.52, 0.96], [0.72, 2.58, 0.62], snapT),
          look: [1.08, 2.66, -1.22],
          fov: lerp(45, 42, snapT),
          dutchDeg: lerp(0, -3.5, snapT),
        },
        lighting: DINING_BIRTHDAY_LIGHT,
        overlay: buildShockLinesOverlay(smoothstep01(196, 201, localFrame) * 0.75),
      };
    }

    const lowT = smoothstep01(214, 290, localFrame);
    const splatFlash =
      localFrame >= 220 && localFrame <= 228
        ? 1 - (localFrame - 220) / 8
        : 0;
    return {
      camera: {
        pos: lerpVec3([0.24, 0.96, 2.74], [0.06, 0.80, 2.28], lowT),
        look: lerpVec3([-0.06, 0.56, 0.08], [-0.14, 0.44, 0.24], lowT),
        fov: lerp(48, 46, lowT),
      },
      lighting: DINING_BIRTHDAY_LIGHT,
      overlay: splatFlash > 0.01 ? buildSplatFlashOverlay(splatFlash * 0.68) : undefined,
    };
  }

  // Beat 8D (291..425): Height-growth notch chart pan -> quiet candlelit packing scene
  if (localFrame <= 425) {
    if (localFrame <= 356) {
      const chartT = smoothstep01(291, 356, localFrame);
      return {
        camera: {
          pos: lerpVec3([2.72, 0.62, -0.82], [2.74, 1.72, -1.04], chartT),
          look: lerpVec3([2.80, 0.66, -3.19], [2.80, 1.72, -3.19], chartT),
          fov: 44,
        },
        lighting: DINING_QUIET_LIGHT,
      };
    }

    const packT = smoothstep01(357, 425, localFrame);
    return {
      camera: {
        pos: lerpVec3([0.68, 1.84, 1.78], [0.32, 1.74, 1.42], packT),
        look: lerpVec3([0.05, 1.48, -1.30], [0.06, 1.44, -1.36], packT),
        fov: lerp(47, 45, packT),
      },
      lighting: DINING_QUIET_LIGHT,
    };
  }

  // Beat 8E (426..587): Sunlit exterior farewell (no red barn) & 1% warning
  if (localFrame <= 494) {
    const extT = smoothstep01(426, 494, localFrame);
    return {
      camera: {
        pos: lerpVec3([0.16, 1.94, 5.45], [0.12, 1.98, 4.78], extT),
        look: lerpVec3([-0.24, 1.86, 0.25], [-0.18, 1.90, 0.35], extT),
        fov: 48,
      },
      lighting: EXTERIOR_MORNING_LIGHT,
    };
  }

  if (localFrame <= 534) {
    const lT = smoothstep01(495, 534, localFrame);
    return {
      camera: {
        pos: lerpVec3([0.44, 2.08, 3.38], [0.36, 2.10, 3.12], lT),
        look: [-0.46, 2.08, 0.76],
        fov: 44,
      },
      lighting: EXTERIOR_MORNING_LIGHT,
    };
  }

  const vT = smoothstep01(535, 587, localFrame);
  return {
    camera: {
      pos: lerpVec3([-0.42, 2.66, 3.45], [-0.36, 2.68, 3.12], vT),
      look: [0.36, 2.68, 0.36],
      fov: 42,
    },
    lighting: EXTERIOR_MORNING_LIGHT,
  };
}

export const Act08Scene: React.FC<ActSceneProps> = ({
  rawFrame,
  localFrame,
  tSec,
  voiceRms,
  mouths,
  visible,
}) => {
  const isInterior = localFrame <= 425;
  const isExterior = localFrame >= 426;

  // Sub-beat visibility flags inside interior
  const isBeat8A = localFrame <= 110;
  const isBeat8B = localFrame >= 111 && localFrame <= 195;
  const isBeat8C = localFrame >= 196 && localFrame <= 290;
  const isBeat8DChart = localFrame >= 291 && localFrame <= 356;
  const isBeat8DPack = localFrame >= 357 && localFrame <= 425;

  // ==================== CAKE STATE ====================
  const cakeVisible = isInterior && localFrame <= 290;
  const candlesLit = localFrame < 66;
  const cakeDropped = localFrame >= 220;
  const dropT = smoothstep01(212, 220, localFrame);
  const cakePos: [number, number, number] = !cakeDropped
    ? [0, lerp(0.80, 0.0, dropT * dropT), lerp(-1.0, 0.28, dropT)]
    : [0.12, 0.0, 0.28];
  const cakeRot: [number, number, number] = !cakeDropped
    ? [dropT * Math.PI * 1.15, 0, dropT * 0.28]
    : [0, 0.18, 0];
  // Three distinct joyful bite shrink steps synced with Biscuit chomping
  const biteShrink =
    localFrame >= 274 ? 0.30 : localFrame >= 258 ? 0.50 : localFrame >= 242 ? 0.70 : 0.86;
  const cakeScale = cakeDropped ? biteShrink : 0.86;

  // ==================== BISCUIT STATE ====================
  let biscuitPos: [number, number, number] = [0.0, 0, -2.35];
  let biscuitRotY = 0;
  let biscuitMode: BiscuitMode = 'watch';
  let biscuitScale = 1.10;
  let biscuitVisible = false;
  let biscuitTSec = tSec;

  if (isExterior) {
    biscuitVisible = true;
    biscuitPos = [-1.52, 0, -1.25];
    biscuitRotY = 0.62;
    biscuitMode = 'idle';
    biscuitScale = 1.0;
  } else if (isBeat8A || isBeat8B || (isBeat8C && localFrame < 220)) {
    biscuitVisible = true;
    biscuitPos = [0.0, 0, -2.52];
    biscuitRotY = 0.0;
    biscuitMode = 'watch';
    biscuitScale = 1.18;
  } else if (isBeat8C && localFrame >= 220) {
    biscuitVisible = true;
    const rushT = smoothstep01(220, 238, localFrame);
    biscuitPos = [lerp(-1.62, -0.56, rushT), 0, lerp(0.58, 0.32, rushT)];
    biscuitRotY = 1.48;
    biscuitScale = 1.04;
    if (localFrame < 238) {
      biscuitMode = 'fetch_run';
    } else {
      biscuitMode = 'cake_chomp';
      // Drive 3 distinct crisp chomp cycles over localFrame 238..290
      biscuitTSec = ((localFrame - 238) / 52) * ((Math.PI * 3) / 15.5) * 2.0 + 0.2;
    }
  } else if (isBeat8DPack) {
    biscuitVisible = true;
    biscuitPos = [-1.95, 0, -2.55];
    biscuitRotY = 0.62;
    biscuitMode = 'watch';
    biscuitScale = 0.98;
  }

  // ==================== LUCAS POSE & PROPS ====================
  const showLucas = isBeat8A || isBeat8B || isBeat8C || isExterior;
  let lucasPos: [number, number, number] = [-0.86, 0, -1.28];
  let lucasRotY = 0.92;
  let lucasEye: EyeMode = isDkdBlink(rawFrame, 21, 96) ? 'blink' : 'neutral';
  let lucasBrow: BrowMode = 'neutral';
  let lucasMouth: MouthCue = mouths.lucas;
  let lucasGaze: [number, number] = [0.18, -0.10];
  let lucasShowFlyer = false;
  let lucasWearBackpack = false;
  let braceletGlow = 0.28 + 0.14 * Math.sin(tSec * 2.6);

  const lucasBase = evaluateLifeMotionAt({
    preset: isBeat8B ? 'talking_emphasis_gestures' : 'relaxed_idle',
    tSec,
    seed: 82,
    voiceRms: isBeat8B || (isExterior && localFrame >= 495 && localFrame <= 534) ? voiceRms : 0,
  });
  let lucasPose: ActorPose = {...lucasBase};

  if (isBeat8A) {
    // Lean in to blow out the 17th-birthday black-flame candles
    const blowIn = smoothstep01(42, 62, localFrame) * (1 - smoothstep01(72, 92, localFrame));
    lucasPos = [-0.86, 0, -1.28];
    lucasRotY = 0.92;
    lucasPose = {
      ...lucasBase,
      spineRot: {...lucasBase.spineRot, x: lucasBase.spineRot.x + 0.16 * blowIn},
      chestRot: {...lucasBase.chestRot, x: lucasBase.chestRot.x + 0.20 * blowIn},
      headRot: {x: 0.22 * blowIn, y: 0.08, z: 0},
    };
    if (localFrame >= 56 && localFrame <= 72) {
      lucasMouth = 'F';
      lucasEye = 'smug_closed_eyes';
    } else if (localFrame > 72) {
      lucasMouth = 'smug_smile';
      lucasBrow = 'raised';
    }
  } else if (isBeat8B) {
    // Hold up Royal Magic Academy flyer earnestly
    const liftT = smoothstep01(111, 128, localFrame);
    lucasPos = [-0.86, 0, -1.28];
    lucasRotY = 0.56;
    lucasShowFlyer = true;
    lucasBrow = 'raised';
    lucasGaze = [0.22, 0.04];
    lucasPose = {
      ...lucasBase,
      chestRot: {...lucasBase.chestRot, y: -0.06},
      headRot: {x: -0.04 + Math.sin(tSec * 6.0) * 0.025 * voiceRms, y: 0.18, z: 0.02},
      rightShoulderRot: {
        x: lerp(0.02, -1.18, liftT),
        y: -0.18 * liftT,
        z: lerp(0.09, 0.18, liftT),
      },
      rightForearmRot: {
        x: lerp(-0.13, -0.58, liftT),
        y: 0,
        z: -0.10 * liftT,
      },
      rightWristRot: {x: 0.15 * liftT, y: 0, z: 0},
      rightHandPose: 'open_gesture',
    };
  } else if (isBeat8C) {
    lucasPos = [-0.88, 0, -1.30];
    lucasRotY = 0.62;
    lucasEye = localFrame >= 218 ? 'wide_nervous' : 'neutral';
    lucasBrow = 'raised';
    lucasMouth = localFrame >= 220 ? 'A' : 'X';
  } else if (isExterior) {
    lucasPos = [-0.46, 0, 0.76];
    lucasRotY = 0.76;
    lucasWearBackpack = true;
    braceletGlow = 0.58 + 0.34 * Math.sin(tSec * 2.8);
    if (localFrame <= 494) {
      lucasEye = isDkdBlink(rawFrame, 27, 94) ? 'blink' : 'neutral';
      lucasBrow = 'neutral';
      lucasMouth = 'X';
      lucasPose = {
        ...lucasBase,
        headRot: {x: -0.08 + Math.sin(tSec * 1.9) * 0.03, y: 0.08, z: 0},
      };
    } else if (localFrame <= 534) {
      lucasEye = 'wide_nervous';
      lucasBrow = 'worried';
      lucasMouth = mouths.lucas;
      lucasPose = {
        ...lucasBase,
        headRot: {x: -0.08, y: 0.08, z: -0.09},
      };
    } else {
      lucasEye = localFrame >= 560 && localFrame <= 564 ? 'blink' : 'wide_nervous';
      lucasBrow = 'raised';
      lucasMouth = 'X';
      lucasPose = {
        ...lucasBase,
        headRot: {x: -0.08, y: 0.08, z: 0.04},
      };
    }
  }

  // ==================== VARRETH POSE ====================
  const showVarreth = isBeat8A || isBeat8B || isBeat8C || isBeat8DPack || isExterior;
  let varrethPos: [number, number, number] = [1.12, 0, -1.22];
  let varrethRotY = -0.68;
  let varrethEye: EyeMode = isDkdBlink(rawFrame, 53, 108) ? 'blink' : 'neutral';
  let varrethBrow: BrowMode = 'neutral';
  let varrethMouth: MouthCue = mouths.varreth;
  let varrethGaze: [number, number] = [-0.22, -0.04];

  const varrethPreset = isBeat8B
    ? 'hip_weight_shift_listen'
    : isBeat8DPack
      ? 'two_hand_offer_prop'
      : 'relaxed_idle';
  const varrethBase = evaluateLifeMotionAt({
    preset: varrethPreset,
    tSec,
    seed: 91,
    voiceRms: isExterior ? voiceRms : 0,
    tiltDir: -1,
    propHeight: isBeat8DPack ? -0.25 : 0,
  });
  let varrethPose: ActorPose = {...varrethBase};

  if (isBeat8A) {
    varrethPos = [1.12, 0, -1.22];
    varrethRotY = -0.68;
    varrethMouth = 'smug_smile';
  } else if (isBeat8B) {
    varrethPos = [1.12, 0, -1.22];
    varrethRotY = -0.82;
    varrethGaze = [-0.36, 0.0];
  } else if (isBeat8C) {
    const shockRecoil = smoothstep01(196, 206, localFrame);
    varrethPos = [1.12, 0, -1.22];
    varrethRotY = -0.62;
    varrethEye = 'stunned_jaw_drop';
    varrethBrow = 'raised';
    varrethMouth = 'stunned_jaw_drop';
    varrethGaze = [-0.24, 0.02];
    varrethPose = {
      ...varrethBase,
      chestRot: {x: -0.10 * shockRecoil, y: 0, z: 0},
      headRot: {x: -0.08 * shockRecoil, y: -0.10, z: 0},
      leftShoulderRot: {x: -0.62 * shockRecoil, y: 0, z: -0.32 * shockRecoil},
      leftForearmRot: {x: -0.85 * shockRecoil, y: 0, z: 0},
      rightShoulderRot: {x: -0.62 * shockRecoil, y: 0, z: 0.32 * shockRecoil},
      rightForearmRot: {x: -0.85 * shockRecoil, y: 0, z: 0},
    };
  } else if (isBeat8DPack) {
    // Quiet tender packing of LeatherBackpack on tabletop
    const packBob = Math.sin(tSec * 2.4) * 0.04;
    varrethPos = [0.0, 0, -1.85];
    varrethRotY = 0.0;
    varrethEye = 'shy_softened_eyes';
    varrethBrow = 'worried';
    varrethMouth = 'X';
    varrethGaze = [0, -0.38];
    varrethPose = {
      ...varrethBase,
      spineRot: {x: 0.14, y: 0, z: 0},
      chestRot: {x: 0.14 + packBob * 0.3, y: 0, z: 0},
      headRot: {x: 0.28, y: 0, z: Math.sin(tSec * 1.1) * 0.04},
      leftShoulderRot: {x: -0.82 + packBob, y: 0.18, z: 0.06},
      leftForearmRot: {x: -0.58 - packBob, y: 0.14, z: 0.45},
      rightShoulderRot: {x: -0.82 - packBob, y: -0.18, z: -0.06},
      rightForearmRot: {x: -0.58 + packBob, y: -0.14, z: -0.45},
    };
  } else if (isExterior) {
    varrethPos = [0.36, 0, 0.36];
    varrethRotY = -0.92;
    const reach = smoothstep01(426, 444, localFrame);
    varrethPose = {
      ...varrethBase,
      spineRot: {x: 0.06 * reach, y: 0, z: 0},
      chestRot: {x: 0.06 * reach, y: 0, z: 0},
      headRot: {
        x: 0.08 + (localFrame >= 535 ? 0.02 : -0.01),
        y: -0.08,
        z: localFrame >= 535 ? -0.04 : 0,
      },
      // Hands reaching warmly near teen Lucas's shoulders
      leftShoulderRot: {
        x: lerp(0.02, -1.12, reach),
        y: 0.16 * reach,
        z: lerp(-0.09, -0.18, reach),
      },
      leftForearmRot: {
        x: lerp(-0.13, -0.34, reach),
        y: 0.12 * reach,
        z: 0.18 * reach,
      },
      leftHandPose: 'open_gesture',
      rightShoulderRot: {
        x: lerp(0.02, -1.12, reach),
        y: -0.16 * reach,
        z: lerp(0.09, 0.18, reach),
      },
      rightForearmRot: {
        x: lerp(-0.13, -0.34, reach),
        y: -0.12 * reach,
        z: -0.18 * reach,
      },
      rightHandPose: 'open_gesture',
    };

    if (localFrame <= 494) {
      varrethEye = 'focused_glare';
      varrethBrow = 'furrowed';
      varrethMouth = mouths.varreth;
    } else if (localFrame <= 534) {
      varrethEye = 'half_lidded';
      varrethBrow = 'neutral';
      varrethMouth = 'X';
    } else {
      varrethEye = 'half_lidded';
      varrethBrow = 'skeptical';
      varrethMouth = mouths.varreth;
    }
  }

  return (
    <group visible={visible} name="act08_birthday_cake_and_warning">
      {/* Interior Dining Room Biome (Beats 8A..8D) */}
      <CottageDiningInterior visible={visible && isInterior} tSec={tSec} />

      {/* Exterior Sunlit Mountain Cottage Biome (Beat 8E, barn gone!) */}
      <MountainCottageExterior
        visible={visible && isExterior}
        tSec={tSec}
        showRedBarn={false}
      />

      {/* 17th Birthday Cake (on table 0..211, dropping 212..219, splatted on floor 220..290) */}
      <BirthdayCake17
        visible={cakeVisible}
        tSec={tSec}
        position={cakePos}
        rotation={cakeRot}
        scale={cakeScale}
        candlesLit={candlesLit}
        dropped={cakeDropped}
      />

      {/* Quiet Packing Props on Dining Table (Beat 8D) */}
      <LeatherBackpack
        visible={isInterior && (isBeat8DChart || isBeat8DPack)}
        position={[0.02, 0.80, -0.96]}
        rotation={[0, 0.14, 0]}
        scale={0.92}
      />
      <AcademyFlyer
        visible={isInterior && (isBeat8DChart || isBeat8DPack)}
        position={[-0.60, 0.818, -0.84]}
        rotation={[-Math.PI / 2, 0, 0.28]}
        scale={0.78}
      />

      {/* Biscuit (3-headed Cerberus hound) */}
      <BiscuitRig
        visible={biscuitVisible}
        position={biscuitPos}
        rotationY={biscuitRotY}
        mode={biscuitMode}
        tSec={biscuitTSec}
        scale={biscuitScale}
      />

      {/* Teen Lucas */}
      <CelActorRig
        dna={LUCAS_DNA}
        position={lucasPos}
        rotationY={lucasRotY}
        pose={lucasPose}
        eye={lucasEye}
        brow={lucasBrow}
        mouth={lucasMouth}
        gaze={lucasGaze}
        visible={showLucas}
        warmRimHex={isExterior ? '#fff0c4' : '#ffcf92'}
        headSocketChild={<LucasHairStreak visible />}
        leftHandSocketChild={<SingleWristBracelet side="left" glowIntensity={braceletGlow} />}
        rightHandSocketChild={
          <group>
            <SingleWristBracelet side="right" glowIntensity={braceletGlow} />
            <AcademyFlyer
              visible={lucasShowFlyer}
              position={[0, -0.06, 0.24]}
              rotation={[1.61, -0.26, 0]}
              scale={0.92}
            />
          </group>
        }
        backSocketChild={
          <LeatherBackpack
            visible={lucasWearBackpack}
            position={[0, 0.14, -0.35]}
            rotation={[0, Math.PI, 0]}
            scale={0.90}
          />
        }
      />

      {/* Farmer Varreth */}
      <VarrethFarmerRig
        position={varrethPos}
        rotationY={varrethRotY}
        pose={varrethPose}
        eye={varrethEye}
        brow={varrethBrow}
        mouth={varrethMouth}
        gaze={varrethGaze}
        showHorns
        showSockAndStraw={false}
        visible={showVarreth}
      />
    </group>
  );
};
