import React, {useEffect, useMemo} from 'react';
import {AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import * as THREE from 'three';

import {BiomeDNA, createWorldFrameState} from '../../world/types';
import {resolveBiomeOrDefault} from '../../world/BiomeRegistry';
import {BiomePostOverlay, BiomeStage, getCinemaToneMappingExposure, resolveMoodConfig} from '../../world/BiomeComposer';
import {CharacterDNA} from '../../engine/types/characterDNA';
import {ActorPose} from '../../engine/ChoreographyLibrary';
import {BrowMode, EyeMode, MouthCue, resolveFaceExpressionV4} from '../../engine/FaceDecalSystem';
import {ModularHairStyleId} from '../../engine/hair/ModularHairCatalog';
import {OutfitUVSpec} from '../../engine/materials/UvOutfitPainter';
import {blendPose} from '../../v4/motion/PoseBlender';
import {evaluateLifeMotionAt} from '../../v4/motion/LifeMotionLibrary';
import {evaluateCoupledExchange} from '../../v4/combat/ExchangeChoreographer';
import {ReactionCutCamera} from '../../v4/director/ReactionCutCamera';
import {CinematicLetterbox} from '../../hud/CinematicLetterbox';

import {MotionBlurPass} from '../../v5_cinema/MotionBlurPass';
import {BlackStarGlintOverlay} from '../../v5_cinema/BlackStarGlintOverlay';
import {HorizontalEyeFlare3D, ThinCoreLightning} from '../../v5_cinema/ThinCoreLightning';
import {ShallowBokehOverlay} from '../../v5_cinema/ShallowBokehOverlay';
import {CinemaBeatCameraSpec, evaluateShotReverseShot} from '../../v5_cinema/ShotReverseShotDirector';
import {MultiCharacterActorState, MultiCharacterDirector} from '../../v5_cinema/cast/MultiCharacterDirector';
import {CrowdSpectatorSlot, InstancedStylizedCrowd} from '../../v5_cinema/cast/InstancedStylizedCrowd';

import scriptJson from './wave5_proof_script.json';

interface ScriptCastEntry {
  id: string;
  displayName: string;
  lodTier: 'hero' | 'featured';
  position: [number, number, number];
  rotationY: number;
  scale: number;
  skinHex: string;
  hairStyle: ModularHairStyleId;
  hairHex: string;
  hairTipHex?: string;
  eyePrimary: string;
  eyeSecondary: string;
  browHex: string;
  bladeHex?: string;
  outfitUV: OutfitUVSpec;
}

const MemoBiomeStage = React.memo(BiomeStage);

function buildR15CharacterDNA(entry: ScriptCastEntry): CharacterDNA {
  return {
    id: entry.id,
    displayName: entry.displayName,
    scale: entry.scale,
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: entry.hairStyle,
    modularHairTipHex: entry.hairTipHex,
    outfitUV: entry.outfitUV,
    proportions: {
      headWidth: 0.72,
      headHeight: 0.68,
      headDepth: 0.72,
      torsoWidth: 0.86,
      torsoHeight: 0.90,
      torsoDepth: 0.50,
      handScale: 0.86,
      shoulderWidth: 0.56,
    },
    palette: {
      skin: entry.skinHex,
      torso: entry.outfitUV.baseHex,
      pants: '#1c202c',
      boot: '#181a24',
      accent: entry.outfitUV.trimHex,
      accentDark: '#161a24',
      gold: '#e0bc66',
      hair: entry.hairHex,
      eyePrimary: entry.eyePrimary,
      eyeSecondary: entry.eyeSecondary,
      brow: entry.browHex,
      forearmSkin: false,
    },
    hairPreset: 'swept_wavy',
    hatPreset: 'none',
    outfitPreset: 'knit_scarf_casual',
    accessories: {},
    faceStyle: 'anime_cool',
    materialProfile: {
      torsoFabric: 'wovenLinen',
      torsoRoughness: 0.76,
      torsoBumpScale: 0.014,
      skinRoughness: 0.58,
      rimColor: '#66d2ff',
      rimStrength: 0.36,
      warmBounceStrength: 0.18,
    },
    sockets: {
      headSocketOffset: [0, 0.36, 0],
      leftHandSocketOffset: [0, -0.32, 0.04],
      rightHandSocketOffset: [0, -0.32, 0.04],
      mouthAnchorLocal: [0.055, -0.145, 0.312],
    },
  };
}

/** Razor energy katana mounted cleanly into rightHandSocketChild. */
const CinemaEnergyKatana: React.FC<{
  colorHex: string;
  intensity?: number;
  visible?: boolean;
}> = ({colorHex, intensity = 1.0, visible = true}) => {
  const mats = useMemo(() => {
    const steel = new THREE.MeshStandardMaterial({color: '#cfd8e8', metalness: 0.9, roughness: 0.18});
    const guard = new THREE.MeshStandardMaterial({color: '#d8b458', metalness: 0.82, roughness: 0.28});
    const grip = new THREE.MeshStandardMaterial({color: '#1a1c26', roughness: 0.82});
    const edge = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(1.9),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const core = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffffff').multiplyScalar(2.4),
      toneMapped: false,
      depthWrite: false,
    });
    return {steel, guard, grip, edge, core};
  }, [colorHex]);

  useEffect(() => {
    return () => Object.values(mats).forEach((m) => m.dispose());
  }, [mats]);

  return (
    <group visible={visible} position={[0, -0.06, 0.10]} rotation={[1.38, 0, 0]} userData={{__skipOutline: true, __skipCelOutline: true}}>
      {/* Wrapped hilt */}
      <mesh position={[0, -0.18, 0]} material={mats.grip}>
        <cylinderGeometry args={[0.026, 0.029, 0.38, 10]} />
      </mesh>
      {/* Guard */}
      <mesh position={[0, 0.02, 0]} material={mats.guard}>
        <boxGeometry args={[0.16, 0.028, 0.095]} />
      </mesh>
      {/* Steel blade spine */}
      <mesh position={[0, 0.72, 0]} material={mats.steel}>
        <boxGeometry args={[0.048, 1.38, 0.016]} />
      </mesh>
      {/* Razor thin glowing energy edge */}
      <mesh position={[0.024, 0.72, 0]} material={mats.core} scale={[1, 1, Math.max(0.6, intensity)]}>
        <boxGeometry args={[0.012, 1.40, 0.010]} />
      </mesh>
      {/* Outer additive halo blade aura */}
      <mesh position={[0.014, 0.72, 0]} material={mats.edge} scale={[1, 1, 1.2 + intensity * 0.5]}>
        <boxGeometry args={[0.088, 1.44, 0.022]} />
      </mesh>
    </group>
  );
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function smoothstep01(a: number, b: number, x: number): number {
  const c = Math.max(0, Math.min(1, (x - a) / Math.max(1e-6, b - a)));
  return c * c * (3 - 2 * c);
}

/** Deterministic blink cadence for live background students. */
function isBlink(frame: number, seed: number): boolean {
  const local = (frame + seed * 23) % 88;
  return local >= 76 && local <= 79;
}

/** Build 24 stylized background R15 spectators flanking courtyard colonnades & rear dais. */
function buildAcademyCrowdSlots(): CrowdSpectatorSlot[] {
  const out: CrowdSpectatorSlot[] = [];
  // West colonnade aisle (6 spectators facing inward)
  for (let i = 0; i < 6; i++) {
    out.push({position: [-4.65 - (i % 2) * 0.45, 0, -4.1 + i * 1.25], rotationY: 1.38});
  }
  // East colonnade aisle (6 spectators facing inward)
  for (let i = 0; i < 6; i++) {
    out.push({position: [4.65 + (i % 2) * 0.45, 0, -4.1 + i * 1.25], rotationY: -1.38});
  }
  // North raised dais back row behind Doran & Elena (8 spectators)
  for (let i = 0; i < 8; i++) {
    const x = -2.45 + (i / 7) * 4.9;
    out.push({position: [x, 0.90, -7.45], rotationY: -x * 0.08});
  }
  // Upper corner wing alcoves (4 spectators)
  out.push({position: [-3.85, 0, -5.0], rotationY: 0.65});
  out.push({position: [3.85, 0, -5.0], rotationY: -0.65});
  out.push({position: [-3.95, 0, 2.25], rotationY: 1.85});
  out.push({position: [3.95, 0, 2.25], rotationY: -1.85});
  return out;
}

export interface Wave5CinemaProofProps {
  qualityProfile?: 'studio_laptop' | 'ultra_cinematic';
  muteAudio?: boolean;
}

export const Wave5CinemaProof12s: React.FC<Wave5CinemaProofProps> = ({
  qualityProfile = 'studio_laptop',
  muteAudio = false,
}) => {
  const rawFrame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const safeFps = fps || 30;
  const tSec = rawFrame / safeFps;

  const activeBiome: BiomeDNA = useMemo(() => resolveBiomeOrDefault(scriptJson.biomeId), []);
  const mood = useMemo(() => resolveMoodConfig(activeBiome.mood, activeBiome, 0.08), [activeBiome]);

  const heroEntries = scriptJson.heroes as unknown as ScriptCastEntry[];
  const studentEntries = scriptJson.students as unknown as ScriptCastEntry[];
  const beats = scriptJson.beats as unknown as CinemaBeatCameraSpec[];

  const castDnas = useMemo(() => {
    const map = new Map<string, CharacterDNA>();
    for (const e of [...heroEntries, ...studentEntries]) {
      map.set(e.id, buildR15CharacterDNA(e));
    }
    return map;
  }, [heroEntries, studentEntries]);

  const crowdSlots = useMemo(() => buildAcademyCrowdSlots(), []);
  const camState = evaluateShotReverseShot(rawFrame, beats, 707);

  // World frame state driving lanterns, drifting motes, and reflective veined marble
  const worldState = useMemo(
    () =>
      createWorldFrameState(rawFrame, safeFps, {
        quality: qualityProfile,
        subBass: rawFrame >= 232 && rawFrame < 260 ? 1.0 : rawFrame >= 144 && rawFrame < 172 ? 0.55 : 0.15,
        lightningFlash:
          (rawFrame >= 232 && rawFrame < 238) || (rawFrame >= 144 && rawFrame < 149) ? 0.85 : 0,
      }),
    [rawFrame, safeFps, qualityProfile],
  );

  // Evaluate duelists' dynamic choreography (wired directly to ExchangeChoreographer!)
  const kaelBase = heroEntries[0];
  const vexBase = heroEntries[1];

  const exchangeP = smoothstep01(126, 174, rawFrame);
  const exFrame = evaluateCoupledExchange({
    pattern: 'SlashToSwordBlock',
    progress: exchangeP,
    attackerOrigin: vexBase.position,
    defenderOrigin: kaelBase.position,
    seed: 19,
  });

  const kaelCalm = evaluateLifeMotionAt({preset: 'hip_weight_shift_listen', tSec, seed: 11});
  const vexCalm = evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 27});
  const kaelWindup = evaluateLifeMotionAt({preset: 'hip_weight_shift_listen', tSec, seed: 13});

  // Determine exact hero poses, positions, and FaceDecalSystem v4 expressions
  let kaelPos: [number, number, number] = [...kaelBase.position];
  let vexPos: [number, number, number] = [...vexBase.position];
  let kaelRotY = kaelBase.rotationY;
  let vexRotY = vexBase.rotationY;
  let kaelPose: ActorPose = kaelCalm;
  let vexPose: ActorPose = vexCalm;

  let kaelEye: EyeMode = 'focused_glare';
  let kaelBrow: BrowMode = 'neutral';
  let kaelMouth: MouthCue = 'X';
  let vexEye: EyeMode = 'focused_glare';
  let vexBrow: BrowMode = 'furrowed';
  let vexMouth: MouthCue = 'battle_snarl';
  let kaelEyeFlare = false;
  let vexAngryGlow = false;

  if (rawFrame < 78) {
    // Establishing face-off across Academy courtyard
    kaelPose = kaelCalm;
    vexPose = vexCalm;
    const cold = resolveFaceExpressionV4('cold_smirk_rival');
    kaelEye = cold.eye;
    kaelBrow = cold.brow;
    kaelMouth = cold.mouth;
  } else if (rawFrame < 104) {
    // Beat 2: Vex screaming wind-up close-up (blade lowered cleanly out of face!)
    const scream = resolveFaceExpressionV4('screaming_rage');
    vexEye = scream.eye;
    vexBrow = scream.brow;
    vexMouth = scream.mouth;
    vexAngryGlow = true;
    vexRotY = -1.12;
    vexPose = {
      ...blendPose(vexCalm, exFrame.attackerPose, 0.35),
      headRot: {x: -0.06, y: 0.24, z: -0.05},
      rightShoulderRot: {x: 0.35, y: 0.22, z: 0.42},
      rightForearmRot: {x: -0.22, y: 0, z: 0},
    };
  } else if (rawFrame < 126) {
    // Beat 3: Kael eye-flare awakening reverse-shot facing squarely into lens!
    const flare = resolveFaceExpressionV4('eye_flare_awakening');
    kaelEye = flare.eye;
    kaelBrow = flare.brow;
    kaelMouth = 'gritting_strain';
    kaelEyeFlare = true;
    kaelRotY = 1.08;
    kaelPose = {
      ...blendPose(kaelCalm, kaelWindup, 0.55),
      headRot: {x: -0.04, y: -0.26, z: 0.04},
      rightShoulderRot: {x: 0.28, y: -0.18, z: 0.38},
      rightForearmRot: {x: -0.18, y: 0, z: 0},
    };
  } else if (rawFrame < 194) {
    // Beats 4-6: Dash blur + linked SlashToSwordBlock exchange with crisp X blade clash!
    kaelPos = [
      -0.88 + exFrame.defenderOffset[0] * 0.45,
      kaelBase.position[1] + exFrame.defenderOffset[1],
      0.35 + exFrame.defenderOffset[2],
    ];
    vexPos = [
      0.88 + exFrame.attackerOffset[0] * 0.45,
      vexBase.position[1] + exFrame.attackerOffset[1],
      0.35 + exFrame.attackerOffset[2],
    ];
    const isBlockHold = rawFrame >= 144 && rawFrame < 174;
    kaelPose = isBlockHold
      ? {
          ...exFrame.defenderPose,
          spineRot: {x: 0.14, y: 0.18, z: -0.04},
          rightShoulderRot: {x: -1.18, y: -0.24, z: -0.45},
          rightForearmRot: {x: -0.52, y: 0, z: 0.38},
          rightWristRot: {x: -0.18, y: 0.22, z: -0.62},
        }
      : exFrame.defenderPose;
    vexPose = isBlockHold
      ? {
          ...exFrame.attackerPose,
          spineRot: {x: 0.18, y: -0.22, z: 0.05},
          rightShoulderRot: {x: -1.24, y: 0.24, z: 0.42},
          rightForearmRot: {x: -0.46, y: 0, z: -0.35},
          rightWristRot: {x: -0.22, y: -0.20, z: 0.62},
        }
      : exFrame.attackerPose;
    const strain = resolveFaceExpressionV4('gritting_strain');
    kaelEye = strain.eye;
    kaelBrow = strain.brow;
    kaelMouth = strain.mouth;
    const scream = resolveFaceExpressionV4('screaming_rage');
    vexEye = scream.eye;
    vexBrow = scream.brow;
    vexMouth = rawFrame < 150 ? scream.mouth : 'gritting_strain';
    kaelEyeFlare = rawFrame >= 144 && rawFrame < 172;
    vexAngryGlow = true;
  } else if (rawFrame < 235) {
    // Beat 7: Kael coils low drawing crackling cyan blade
    kaelPos = [-0.85, 0, 0.35];
    vexPos = [0.95, 0, 0.35];
    kaelPose = blendPose(kaelWindup, exFrame.defenderPose, 0.45);
    kaelPose = {
      ...kaelPose,
      spineRot: {x: 0.22, y: -0.45, z: 0.05},
      chestRot: {x: 0.14, y: -0.35, z: 0},
      rightShoulderRot: {x: -0.55, y: 0.35, z: 0.72},
      rightForearmRot: {x: -0.95, y: 0.0, z: 0.0},
    };
    const flare = resolveFaceExpressionV4('eye_flare_awakening');
    kaelEye = flare.eye;
    kaelBrow = flare.brow;
    kaelMouth = 'gritting_strain';
    kaelEyeFlare = true;
    const shock = resolveFaceExpressionV4('shocked_counter');
    vexEye = shock.eye;
    vexBrow = shock.brow;
    vexMouth = shock.mouth;
  } else if (rawFrame < 296) {
    // Beat 10: Explosive radial-blur knockback launch (kept heroically inside 9:16 frame!)
    const kP = smoothstep01(235, 290, rawFrame);
    kaelPos = [lerp(-0.85, -0.55, kP), 0, 0.35];
    const arcY = Math.sin(kP * Math.PI) * 0.65;
    vexPos = [lerp(0.55, 2.05, kP), arcY * (1 - kP * 0.25), 0.35];
    kaelPose = {
      ...exFrame.defenderPose,
      spineRot: {x: 0.16, y: 0.48, z: -0.06},
      chestRot: {x: 0.10, y: 0.38, z: 0},
      rightShoulderRot: {x: -1.15, y: -0.25, z: -0.68},
      rightForearmRot: {x: -0.22, y: 0, z: 0},
      leftShoulderRot: {x: 0.45, y: 0, z: -0.52},
    };
    vexPose = {
      ...exFrame.attackerPose,
      hipsRot: {x: -0.45 * kP, y: 0.22, z: 0.16},
      spineRot: {x: -0.38, y: -0.20, z: 0.10},
      leftShoulderRot: {x: -1.25, y: 0, z: -0.65},
      rightShoulderRot: {x: -1.15, y: 0, z: 0.65},
      leftHipRot: {x: -0.65, y: 0, z: -0.15},
      rightHipRot: {x: -0.35, y: 0, z: 0.15},
    };
    const cold = resolveFaceExpressionV4('cold_smirk_rival');
    kaelEye = 'focused_glare';
    kaelBrow = 'furrowed';
    kaelMouth = cold.mouth;
    kaelEyeFlare = rawFrame < 268;
    const shock = resolveFaceExpressionV4('shocked_counter');
    vexEye = shock.eye;
    vexBrow = shock.brow;
    vexMouth = 'hit_shock';
  } else {
    // Beat 11: Victory landing & crowd eruption!
    kaelPos = [-0.55, 0, 0.35];
    vexPos = [2.15, 0, 0.35];
    const settle = smoothstep01(296, 326, rawFrame);
    kaelPose = blendPose(kaelCalm, exFrame.defenderPose, (1 - settle) * 0.25);
    kaelRotY = lerp(1.50, 0.55, settle);
    vexPose = {
      ...vexCalm,
      hipsPos: {x: 0, y: -0.24, z: 0},
      spineRot: {x: 0.28, y: 0, z: 0},
      headRot: {x: 0.15, y: -0.18, z: 0},
      leftHipRot: {x: -0.78, y: 0, z: -0.10},
      leftShinRot: {x: 1.05, y: 0, z: 0},
      rightHipRot: {x: 0.35, y: 0, z: 0.10},
      rightShinRot: {x: 0.92, y: 0, z: 0},
    };
    const cold = resolveFaceExpressionV4('cold_smirk_rival');
    kaelEye = cold.eye;
    kaelBrow = cold.brow;
    kaelMouth = 'smirk_half';
    const strain = resolveFaceExpressionV4('gritting_strain');
    vexEye = strain.eye;
    vexBrow = strain.brow;
    vexMouth = strain.mouth;
  }

  // Build full 10-character actor list for MultiCharacterDirector
  const actors: MultiCharacterActorState[] = useMemo(() => {
    const shockActive = rawFrame >= 170 && rawFrame < 260;
    const cheerActive = rawFrame >= 296;

    const list: MultiCharacterActorState[] = [
      {
        id: kaelBase.id,
        dna: castDnas.get(kaelBase.id)!,
        lodTier: 'hero',
        position: kaelPos,
        rotationY: kaelRotY,
        pose: kaelPose,
        eye: kaelEye,
        brow: kaelBrow,
        mouth: kaelMouth,
        handPose: 'sword_grip',
        emissiveEyes: kaelEyeFlare
          ? {enabled: true, colorHex: '#4ef2ff', intensity: 1.85}
          : undefined,
        headSocketChild: (
          <HorizontalEyeFlare3D
            visible={kaelEyeFlare}
            colorHex="#48f0ff"
            streakWidth={1.25}
            intensity={rawFrame >= 104 && rawFrame < 126 ? 1.15 : 0.85}
          />
        ),
        rightHandSocketChild: (
          <CinemaEnergyKatana colorHex="#3eeeff" intensity={kaelEyeFlare ? 1.55 : 0.95} />
        ),
      },
      {
        id: vexBase.id,
        dna: castDnas.get(vexBase.id)!,
        lodTier: 'hero',
        position: vexPos,
        rotationY: vexRotY,
        pose: vexPose,
        eye: vexEye,
        brow: vexBrow,
        mouth: vexMouth,
        handPose: 'sword_grip',
        emissiveEyes: vexAngryGlow
          ? {enabled: true, colorHex: '#ff3c6e', intensity: 1.45}
          : undefined,
        rightHandSocketChild: (
          <CinemaEnergyKatana colorHex="#ff3868" intensity={vexAngryGlow ? 1.35 : 0.85} />
        ),
      },
    ];

    studentEntries.forEach((st, idx) => {
      const basePose = evaluateLifeMotionAt({
        preset: idx % 2 === 0 ? 'hip_weight_shift_listen' : 'hands_clasped_behind_back',
        tSec,
        seed: 40 + idx * 13,
      });
      const waveY = cheerActive ? Math.abs(Math.sin(tSec * 6.5 + idx * 1.1)) * 0.14 : 0;
      const studentPose: ActorPose = cheerActive
        ? {
            ...basePose,
            hipsPos: {x: 0, y: waveY, z: 0},
            leftShoulderRot: {x: -2.45 + Math.sin(tSec * 7 + idx) * 0.25, y: 0, z: -0.25},
            rightShoulderRot: {x: -2.45 + Math.cos(tSec * 7 + idx) * 0.25, y: 0, z: 0.25},
          }
        : shockActive
          ? {
              ...basePose,
              spineRot: {x: -0.12, y: basePose.spineRot.y, z: 0},
              leftShoulderRot: {x: -0.95, y: 0, z: -0.10},
              leftForearmRot: {x: -0.85, y: 0, z: 0.18},
              rightShoulderRot: {x: -0.95, y: 0, z: 0.10},
              rightForearmRot: {x: -0.85, y: 0, z: -0.18},
            }
          : basePose;

      const shockFace = resolveFaceExpressionV4('shocked_counter');
      const eye: EyeMode = isBlink(rawFrame, idx + 3)
        ? 'blink'
        : shockActive
          ? shockFace.eye
          : cheerActive
            ? 'smug_closed_eyes'
            : 'neutral';
      const brow: BrowMode = shockActive ? 'raised' : cheerActive ? 'raised' : 'neutral';
      const mouth: MouthCue = shockActive ? 'D' : cheerActive ? 'smug_smile' : 'X';

      list.push({
        id: st.id,
        dna: castDnas.get(st.id)!,
        lodTier: 'featured',
        position: st.position,
        rotationY: st.rotationY,
        pose: studentPose,
        eye,
        brow,
        mouth,
        gaze: [0, shockActive ? -0.1 : 0],
      });
    });

    return list;
  }, [
    castDnas, kaelBase, vexBase, studentEntries, rawFrame, tSec,
    kaelPos, vexPos, kaelRotY, vexRotY, kaelPose, vexPose,
    kaelEye, kaelBrow, kaelMouth, vexEye, vexBrow, vexMouth,
    kaelEyeFlare, vexAngryGlow,
  ]);

  const crowdExcitement =
    rawFrame >= 296 ? 1.0 : rawFrame >= 172 && rawFrame < 260 ? 0.55 : 0.22;

  // Lightning visibility toggles (permanently mounted — zero shader recompilation!)
  const showVexLightning = rawFrame >= 78 && rawFrame < 110;
  const showBlockLightning = rawFrame >= 144 && rawFrame < 176;
  const showKaelCharge = rawFrame >= 194 && rawFrame < 235;
  const showKnockbackArcs = rawFrame >= 235 && rawFrame < 292;

  return (
    <AbsoluteFill style={{backgroundColor: '#090e1c'}}>
      {!muteAudio && <Audio src={staticFile('aura_3d_test/wave5_cinema_master_12s.wav')} volume={1.0} />}

      <ThreeCanvas
        width={width}
        height={height}
        shadows="percentage"
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: getCinemaToneMappingExposure(mood, worldState),
          powerPreference: 'high-performance',
        }}
        camera={{fov: camState.fov, near: 0.1, far: 180, position: camState.pos}}
      >
        <ReactionCutCamera
          pos={camState.pos}
          look={camState.look}
          fov={camState.fov}
          dutchDeg={camState.dutchDeg}
          rawFrame={rawFrame}
          handheldAmpM={rawFrame >= 235 && rawFrame < 296 ? 0.012 : 0.006}
        />

        <MemoBiomeStage dna={activeBiome} frameState={worldState}>
          {/* 10 unique full r15_cinema characters (2 heroes + 8 students w/ 8 non-spiky hair styles) */}
          <MultiCharacterDirector actors={actors} warmRimHex={mood.rimColor} />

          {/* 24 stylized background R15 spectators in 4 GPU draw calls */}
          <InstancedStylizedCrowd slots={crowdSlots} frame={rawFrame} excitement={crowdExcitement} seed={505} />

          {/* Thin-core high-bloom lightning pool (permanently mounted, visibility-toggled!) */}
          <ThinCoreLightning
            visible={showVexLightning}
            start={[vexPos[0] - 0.1, 0.2, vexPos[2] + 0.2]}
            end={[vexPos[0] + 0.2, 3.2, vexPos[2] - 0.25]}
            frame={rawFrame}
            colorHex="#ff3868"
            coreRadius={0.016}
            seed={11}
          />
          <ThinCoreLightning
            visible={showBlockLightning}
            start={[-0.95, 2.25, 0.65]}
            end={[0.95, 0.85, 0.45]}
            frame={rawFrame}
            colorHex="#52f2ff"
            coreRadius={0.018}
            jitter={0.34}
            seed={22}
          />
          <ThinCoreLightning
            visible={showKaelCharge}
            start={[kaelPos[0] - 0.3, 0.3, kaelPos[2] + 0.3]}
            end={[kaelPos[0] + 0.2, 2.85, kaelPos[2] - 0.2]}
            frame={rawFrame}
            colorHex="#3ceeff"
            coreRadius={0.017}
            seed={33}
          />
          <ThinCoreLightning
            visible={showKnockbackArcs}
            start={[kaelPos[0] + 0.35, 1.35, 0.25]}
            end={[vexPos[0] - 0.1, vexPos[1] + 1.25, 0.15]}
            frame={rawFrame}
            colorHex="#48f0ff"
            coreRadius={0.022}
            haloMultiplier={5.0}
            jitter={0.55}
            seed={44}
          />
          <ThinCoreLightning
            visible={showKnockbackArcs}
            start={[vexPos[0] - 0.4, vexPos[1] + 0.2, 0.3]}
            end={[vexPos[0] + 0.6, vexPos[1] + 2.6, -0.35]}
            frame={rawFrame}
            colorHex="#ff4274"
            coreRadius={0.016}
            jitter={0.44}
            seed={55}
          />
        </MemoBiomeStage>
      </ThreeCanvas>

      {/* Atmospheric bloom/vignette finishing */}
      <BiomePostOverlay dna={activeBiome} frameState={worldState} />

      {/* 65-75mm Shallow DOF Bokeh on tight scream/eyeflare cuts */}
      <ShallowBokehOverlay
        strength={camState.bokehStrength}
        orbHex="#ffaa48"
        secondaryHex={rawFrame >= 104 && rawFrame < 126 ? '#48f0ff' : '#ff4678'}
        frame={rawFrame}
      />

      {/* Screen-space radial & directional dash motion blur */}
      <MotionBlurPass
        mode={camState.motionBlurMode}
        intensity={camState.motionBlurIntensity}
        angleDeg={camState.beat.kind === 'dash_blur_low' ? -12 : -8}
        tintHex={rawFrame >= 126 && rawFrame < 144 ? '#ff3c70' : '#4df0ff'}
        seed={Math.floor(rawFrame / 2) + 5}
      />

      {/* 0.13s Pitch-Black Star-Glint & 0.10s B&W/Cyan Ink Impact Cut */}
      <BlackStarGlintOverlay
        mode={camState.starGlintMode}
        progress={camState.starGlintProgress}
        center={camState.glintCenter}
        accentHex="#4df0ff"
        seed={232}
      />

      {/* Clean Cinema Letterbox bars */}
      <CinematicLetterbox amount={0.28} />
    </AbsoluteFill>
  );
};
