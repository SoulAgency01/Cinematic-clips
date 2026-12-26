import React, {useMemo} from 'react';
import {AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import * as THREE from 'three';

import {BiomeDNA, createWorldFrameState} from '../../world/types';
import {resolveBiomeOrDefault} from '../../world/BiomeRegistry';
import {BiomeStage, BiomePostOverlay, getCinemaToneMappingExposure, resolveMoodConfig} from '../../world/BiomeComposer';
import {CharacterDNA} from '../../engine/types/characterDNA';
import {ActorPose} from '../../engine/ChoreographyLibrary';
import {BrowMode, EyeMode, LipsyncData, MouthCue, getMouthCueAtTime} from '../../engine/FaceDecalSystem';

import rennJson from '../../characters/renn.json';
import pipJson from '../../characters/pip.json';
import kingJson from '../../characters/king.json';

import {CelActorRig} from '../../v4/actors/CelActorRig';
import {DialogueCue} from '../../v3/types/spacingAndStory';
import {blendPose, crossfadeWeight, layerUpperBodyPose} from '../../v4/motion/PoseBlender';
import {applyChainedLookAtToPose, solveChainedLookAt} from '../../v4/motion/ChainedLookAt';
import {evaluateLifeMotionAt} from '../../v4/motion/LifeMotionLibrary';
import {EverydayPropMesh, evaluatePropTransfer} from '../../v4/story/EverydayProps';
import {SplitEyeCutOverlay} from '../../v4/story/SplitEyeCutOverlay';
import {BiomeTitleCard} from '../../v4/story/StoryVisuals';
import {
  ReactionCutCamera,
  computePortraitReactionShot,
  computeTrackingDollyShot,
  mixCameraPoses,
} from '../../v4/director/ReactionCutCamera';
import {CinematicLetterbox} from '../../hud/CinematicLetterbox';
import {ManhwaCaptions} from '../../hud/ManhwaCaptions';

import dialogueScript from './dialogue_script.json';
import audioEnvelopeJson from './wave4b_audio_envelope.json';
import ls01 from './lipsync/line_01.lipsync.json';
import ls02 from './lipsync/line_02.lipsync.json';
import ls03 from './lipsync/line_03.lipsync.json';
import ls04 from './lipsync/line_04.lipsync.json';
import ls05 from './lipsync/line_05.lipsync.json';
import ls06 from './lipsync/line_06.lipsync.json';

const RENN_DNA = rennJson as unknown as CharacterDNA;
const PIP_DNA = pipJson as unknown as CharacterDNA;
const KING_DNA = kingJson as unknown as CharacterDNA;

const LIPSYNC_MAP: Record<string, LipsyncData> = {
  line_01: ls01 as unknown as LipsyncData,
  line_02: ls02 as unknown as LipsyncData,
  line_03: ls03 as unknown as LipsyncData,
  line_04: ls04 as unknown as LipsyncData,
  line_05: ls05 as unknown as LipsyncData,
  line_06: ls06 as unknown as LipsyncData,
};

interface StoryEnvFrame {
  frame: number;
  voiceRms: number;
  subBass: number;
  inSilenceDrop?: boolean;
}

const ENV_FRAMES = (audioEnvelopeJson.frames as StoryEnvFrame[]) ?? [];

export interface Wave4BPremiumStoryProps {
  qualityProfile?: 'studio_laptop' | 'ultra_cinematic';
  muteAudio?: boolean;
}

interface ActorEval {
  pos: [number, number, number];
  rotY: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  gaze: [number, number];
  visible: boolean;
}

const MemoBiomeStage = React.memo(BiomeStage);

function getVoiceRmsAt(f: number): number {
  const idx = Math.max(0, Math.min(ENV_FRAMES.length - 1, Math.round(f)));
  return ENV_FRAMES[idx]?.voiceRms ?? 0;
}

function getSubBassAt(f: number): number {
  const idx = Math.max(0, Math.min(ENV_FRAMES.length - 1, Math.round(f)));
  return ENV_FRAMES[idx]?.subBass ?? 0;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function smoothstep01(a: number, b: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - a) / Math.max(1e-6, b - a)));
  return u * u * (3 - 2 * u);
}

function isNaturalBlinkFrame(f: number, seed: number): boolean {
  const period = 96;
  const local = (f + seed * 19) % period;
  return local >= 78 && local <= 81;
}

function getRennBasePosAt(f: number): [number, number, number] {
  if (f < 195) {
    const u = f / 195;
    return [-0.76, 0, lerp(-3.4, 1.95, u)];
  }
  if (f < 405) {
    return [-2.02, 0, -1.20];
  }
  return [-1.52, 0, -1.02];
}

function getPipBasePosAt(f: number): [number, number, number] {
  if (f < 195) {
    const u = f / 195;
    return [0.80, 0, lerp(-3.2, 2.08, u)];
  }
  if (f < 405) {
    return [-0.36, 0, -0.78];
  }
  const stepIn = smoothstep01(405, 434, f);
  return [lerp(-0.20, 0.08, stepIn), 0, -0.82];
}

function getKingBasePosAt(f: number): [number, number, number] {
  if (f < 195) return [0, 0, -20];
  if (f < 405) {
    const walkIn = smoothstep01(285, 315, f);
    return [lerp(2.2, 1.56, walkIn), 0, lerp(-2.6, -1.78, walkIn)];
  }
  return [1.40, 0, -1.10];
}

function evaluateSceneState(rawFrame: number, fps: number): {
  activeBiomeIdx: 0 | 1 | 2;
  renn: ActorEval;
  pip: ActorEval;
  king: ActorEval;
  loafPos: [number, number, number];
  loafRot: [number, number, number];
  loafBitten: boolean;
  camera: {pos: [number, number, number]; look: [number, number, number]; fov: number; dutchDeg: number};
} {
  const tSec = rawFrame / fps;
  const activeBiomeIdx: 0 | 1 | 2 = rawFrame < 195 ? 0 : rawFrame < 405 ? 1 : 2;
  const rms = getVoiceRmsAt(rawFrame);

  const activeCue = dialogueScript.dialogueCues.find(
    (c) => rawFrame >= c.startFrame && rawFrame <= c.endFrame,
  );
  let rennMouth: MouthCue = 'X';
  let pipMouth: MouthCue = 'X';
  let kingMouth: MouthCue = 'X';
  if (activeCue) {
    const m = getMouthCueAtTime(LIPSYNC_MAP[activeCue.id], (rawFrame - activeCue.startFrame) / fps);
    if (activeCue.speakerId === 'renn') rennMouth = m;
    if (activeCue.speakerId === 'pip') pipMouth = m;
    if (activeCue.speakerId === 'king') kingMouth = m;
  }

  const rennPos = getRennBasePosAt(rawFrame);
  const pipPos = getPipBasePosAt(rawFrame);
  const kingPos = getKingBasePosAt(rawFrame);

  const rennRotY =
    activeBiomeIdx === 0
      ? 0.08
      : activeBiomeIdx === 1
        ? 0.65
        : rawFrame >= 490
          ? lerp(0.42, 0.14, smoothstep01(490, 512, rawFrame))
          : 0.42;

  const pipRotY =
    activeBiomeIdx === 0
      ? -0.14
      : activeBiomeIdx === 1
        ? -0.52
        : rawFrame >= 430
          ? lerp(0.55, -0.58, smoothstep01(426, 444, rawFrame))
          : 0.55;

  const kingRotY = activeBiomeIdx === 1 ? -0.58 : -0.62;

  const rennLook = solveChainedLookAt({
    actorId: 'renn',
    actorPos: rennPos,
    actorRotY: rennRotY,
    actorScale: RENN_DNA.scale,
    rawFrame,
    weight: rawFrame >= 496 ? 0.35 : 0.85,
    getTargetAtFrame: (f) => {
      if (f >= 495) return [0, 1.55, 2.5];
      if (f >= 98 && f <= 165) {
        const pAtF = getPipBasePosAt(f);
        return [pAtF[0], 1.38, pAtF[2] + 0.35];
      }
      const pAtF = getPipBasePosAt(f);
      return [pAtF[0], 1.98, pAtF[2]];
    },
  });

  const pipLook = solveChainedLookAt({
    actorId: 'pip',
    actorPos: pipPos,
    actorRotY: pipRotY,
    actorScale: PIP_DNA.scale,
    rawFrame,
    weight: 0.9,
    getTargetAtFrame: (f) => {
      if (f >= 295 && f <= 405) {
        const kAtF = getKingBasePosAt(f);
        return [kAtF[0], 2.55, kAtF[2]];
      }
      const rAtF = getRennBasePosAt(f);
      return [rAtF[0], 1.98, rAtF[2]];
    },
  });

  const kingLook = solveChainedLookAt({
    actorId: 'king',
    actorPos: kingPos,
    actorRotY: kingRotY,
    actorScale: KING_DNA.scale,
    rawFrame,
    weight: 0.85,
    getTargetAtFrame: (f) => {
      if (f >= 538) {
        const rAtF = getRennBasePosAt(f);
        return [rAtF[0], 2.02, rAtF[2]];
      }
      const pAtF = getPipBasePosAt(f);
      return [pAtF[0], 1.92, pAtF[2]];
    },
  });

  let rennPose: ActorPose;
  if (rawFrame < 195) {
    const walkP = evaluateLifeMotionAt({preset: 'walk_hands_behind_back', tSec, seed: 1, walkSpeedScale: 0.88});
    const tiltP = evaluateLifeMotionAt({preset: 'head_tilt_question', tSec: Math.max(0, (rawFrame - 102) / fps), seed: 1, tiltDir: 1});
    const tiltIn = smoothstep01(98, 114, rawFrame) * (1 - smoothstep01(160, 178, rawFrame));
    rennPose = blendPose(walkP, layerUpperBodyPose(walkP, tiltP, 0.82), tiltIn);
  } else if (rawFrame < 405) {
    const leanP = evaluateLifeMotionAt({preset: 'wall_lean_cocky', tSec, seed: 2});
    const listenP = evaluateLifeMotionAt({preset: 'hip_weight_shift_listen', tSec, seed: 2, tiltDir: 1});
    rennPose = blendPose(leanP, listenP, 0.25);
  } else {
    const claspP = evaluateLifeMotionAt({preset: 'hands_clasped_behind_back', tSec, seed: 3});
    const turnP = evaluateLifeMotionAt({preset: 'casual_turn_to_camera', tSec: Math.max(0, (rawFrame - 492) / fps), seed: 3, tiltDir: 1});
    rennPose = blendPose(claspP, turnP, crossfadeWeight(rawFrame, 490, 16));
  }
  rennPose = applyChainedLookAtToPose(rennPose, rennLook, rawFrame >= 495 ? 0.45 : 0.72);

  let pipPose: ActorPose;
  if (rawFrame < 195) {
    const walkPip = evaluateLifeMotionAt({preset: 'casual_walk_stroll', tSec, seed: 4, walkSpeedScale: 0.9});
    const holdLoaf = evaluateLifeMotionAt({preset: 'two_hand_offer_prop', tSec, seed: 4, propHeight: 0.1});
    const talkPip = evaluateLifeMotionAt({preset: 'talking_emphasis_gestures', tSec, seed: 4, voiceRms: rms});
    const walkWithLoaf = layerUpperBodyPose(walkPip, holdLoaf, 0.94);
    const gestWeight = activeCue?.id === 'line_01' ? rms * 0.22 : 0;
    pipPose = layerUpperBodyPose(walkWithLoaf, talkPip, gestWeight);
  } else if (rawFrame < 405) {
    const offerP = evaluateLifeMotionAt({preset: 'two_hand_offer_prop', tSec, seed: 5, propHeight: 0.14});
    const talkP = evaluateLifeMotionAt({preset: 'talking_emphasis_gestures', tSec, seed: 5, voiceRms: rms});
    const listenP = evaluateLifeMotionAt({preset: 'hip_weight_shift_listen', tSec, seed: 5, tiltDir: -1});
    const shockedHold = evaluateLifeMotionAt({preset: 'two_hand_receive_or_lift', tSec, seed: 5});
    if (rawFrame < 290) {
      pipPose = blendPose(offerP, layerUpperBodyPose(offerP, talkP, 0.30), smoothstep01(216, 232, rawFrame));
    } else if (rawFrame < 355) {
      pipPose = blendPose(offerP, listenP, smoothstep01(292, 312, rawFrame) * 0.32);
    } else {
      pipPose = blendPose(offerP, shockedHold, smoothstep01(354, 366, rawFrame));
    }
  } else {
    const offerS3 = evaluateLifeMotionAt({preset: 'two_hand_offer_prop', tSec, seed: 6, propHeight: 0.20});
    const talkHold = evaluateLifeMotionAt({preset: 'two_hand_offer_prop', tSec, seed: 6, propHeight: 0.24});
    const shrugHold = evaluateLifeMotionAt({preset: 'two_hand_receive_or_lift', tSec, seed: 6});
    if (rawFrame < 432) {
      pipPose = offerS3;
    } else if (rawFrame < 500) {
      // Keep BOTH palms cradling the bitten loaf cleanly clear of Pip's satchel strap
      pipPose = blendPose(offerS3, talkHold, smoothstep01(432, 446, rawFrame));
    } else {
      pipPose = blendPose(shrugHold, evaluateLifeMotionAt({preset: 'relaxed_idle', tSec, seed: 6}), smoothstep01(538, 560, rawFrame));
    }
  }
  pipPose = applyChainedLookAtToPose(pipPose, pipLook, 0.78);

  let kingPose: ActorPose = evaluateLifeMotionAt({preset: 'hands_clasped_behind_back', tSec, seed: 8});
  if (rawFrame >= 300 && rawFrame < 405) {
    const talkK = evaluateLifeMotionAt({preset: 'talking_emphasis_gestures', tSec, seed: 8, voiceRms: rms});
    kingPose = blendPose(kingPose, talkK, activeCue?.id === 'line_04' ? rms * 0.45 : 0);
  } else if (rawFrame >= 405 && rawFrame < 448) {
    const receiveK = evaluateLifeMotionAt({preset: 'two_hand_receive_or_lift', tSec, seed: 8});
    kingPose = blendPose(kingPose, receiveK, smoothstep01(410, 428, rawFrame) * (1 - smoothstep01(438, 452, rawFrame)));
  }
  kingPose = applyChainedLookAtToPose(kingPose, kingLook, 0.75);

  let rennEye: EyeMode = isNaturalBlinkFrame(rawFrame, 11) ? 'blink' : 'half_lidded';
  let rennBrow: BrowMode = 'neutral';
  if (rawFrame >= 98 && rawFrame <= 172) {
    rennEye = 'suspicious_squint';
    rennBrow = 'skeptical';
  } else if (rawFrame >= 496 && rawFrame <= 558) {
    rennEye = 'one_eye_wink';
    rennBrow = 'skeptical';
    if (rennMouth === 'X') rennMouth = 'smug_smile';
  } else if (rawFrame > 558) {
    rennMouth = 'smirk_half';
  }

  let pipEye: EyeMode = isNaturalBlinkFrame(rawFrame, 3) ? 'blink' : 'neutral';
  let pipBrow: BrowMode = 'neutral';
  if (rawFrame >= 162 && rawFrame < 195) {
    pipEye = 'smug_closed_eyes';
    pipMouth = 'smug_smile';
  } else if (rawFrame >= 356 && rawFrame < 405) {
    pipEye = 'stunned_jaw_drop';
    pipBrow = 'raised';
    pipMouth = 'stunned_jaw_drop';
  } else if (rawFrame >= 432 && rawFrame < 492) {
    pipEye = 'shy_softened_eyes';
    pipBrow = 'worried';
  } else if (rawFrame >= 542) {
    pipEye = 'smug_closed_eyes';
    pipMouth = 'smug_smile';
  }

  let kingEye: EyeMode = 'neutral';
  let kingBrow: BrowMode = 'neutral';
  if (rawFrame >= 300 && rawFrame < 358) {
    kingBrow = 'raised';
  } else if (rawFrame >= 538 && rawFrame < 576) {
    kingEye = 'suspicious_squint';
    kingBrow = 'skeptical';
  }

  // World-space golden bakery loaf cleanly centered in Pip's palms (extra +0.08m forward clearance!)
  const pipFwdX = Math.sin(pipRotY);
  const pipFwdZ = Math.cos(pipRotY);
  let loafPos: [number, number, number] = [pipPos[0] + pipFwdX * 0.50, 1.32, pipPos[2] + pipFwdZ * 0.50];
  let loafRot: [number, number, number] = [0.06, pipRotY, 0.03];
  const loafBitten = rawFrame >= 405;

  if (rawFrame >= 412 && rawFrame < 436) {
    const tr = evaluatePropTransfer(
      [pipPos[0] + pipFwdX * 0.50, 1.32, pipPos[2] + pipFwdZ * 0.50],
      [kingPos[0] + Math.sin(kingRotY) * 0.54, 1.62, kingPos[2] + Math.cos(kingRotY) * 0.54],
      rawFrame,
      412,
      432,
      0.22,
    );
    const pullBack = smoothstep01(426, 436, rawFrame);
    loafPos = [
      lerp(tr.position[0], pipPos[0] + pipFwdX * 0.52, pullBack),
      lerp(tr.position[1], 1.40, pullBack),
      lerp(tr.position[2], pipPos[2] + pipFwdZ * 0.52, pullBack),
    ];
    loafRot = tr.rotation;
  } else if (rawFrame >= 436) {
    loafPos = [pipPos[0] + pipFwdX * 0.54, 1.38, pipPos[2] + pipFwdZ * 0.54];
    loafRot = [0.08, pipRotY, -0.02];
  }

  // Scenic widened 3-beat camera framing so displaced peaks, waterfall & dusk lake shine behind cast!
  let camera = computeTrackingDollyShot(rennPos, pipPos, rawFrame / 195, [2.15, 1.56, 5.45]);
  if (rawFrame < 195) {
    const camWalk = {
      ...computeTrackingDollyShot(rennPos, pipPos, rawFrame / 195, [2.05, 1.56, 5.55]),
      look: [((rennPos[0] + pipPos[0]) * 0.5) - 0.15, 1.95, ((rennPos[2] + pipPos[2]) * 0.5) - 2.6] as [number, number, number],
      fov: lerp(56, 52, smoothstep01(0, 195, rawFrame)),
    };
    if (rawFrame >= 98 && rawFrame <= 168) {
      const reactRenn = computePortraitReactionShot(rennPos, rennRotY, RENN_DNA.scale, (rawFrame - 98) / 70, 'witness_reaction_70mm', 0.34);
      const blendIn = smoothstep01(98, 112, rawFrame) * (1 - smoothstep01(152, 168, rawFrame));
      camera = mixCameraPoses(camWalk, reactRenn, blendIn * 0.90);
    } else {
      camera = camWalk;
    }
  } else if (rawFrame < 405) {
    if (rawFrame < 296) {
      const p = (rawFrame - 195) / 101;
      // Wide sunlit valley shot showcasing mirror creek, arched bridge, cliff waterfall, alpine peaks & wildflowers
      camera = {
        pos: [lerp(0.85, -0.25, p), lerp(2.25, 2.08, p), lerp(4.65, 4.15, p)],
        look: [-0.45, 2.15, -5.2],
        fov: 58,
        dutchDeg: -0.35,
      };
    } else if (rawFrame < 356) {
      camera = computePortraitReactionShot(kingPos, kingRotY, KING_DNA.scale, (rawFrame - 296) / 60, 'witness_reaction_70mm', 0.58);
    } else {
      camera = computePortraitReactionShot(pipPos, pipRotY, PIP_DNA.scale, (rawFrame - 356) / 48, 'payoff_closeup_75mm', 0.28);
    }
  } else {
    if (rawFrame < 432) {
      const p = (rawFrame - 405) / 27;
      camera = {
        pos: [lerp(-0.45, -0.05, p), 1.88, lerp(5.15, 4.55, p)],
        look: [0.0, 2.05, -4.4],
        fov: 56,
        dutchDeg: 0.0,
      };
    } else if (rawFrame < 492) {
      camera = computePortraitReactionShot(pipPos, pipRotY, PIP_DNA.scale, (rawFrame - 432) / 60, 'witness_reaction_70mm', 0.26);
    } else if (rawFrame < 540) {
      camera = computePortraitReactionShot(rennPos, rennRotY, RENN_DNA.scale, (rawFrame - 492) / 48, 'payoff_closeup_75mm', 0.22);
    } else {
      const p = (rawFrame - 540) / 60;
      camera = {
        pos: [lerp(0.1, 0.3, p), 2.15, lerp(4.8, 5.8, p)],
        look: [0.0, 2.0, -4.6],
        fov: 56,
        dutchDeg: 0.0,
      };
    }
  }

  return {
    activeBiomeIdx,
    renn: {
      pos: rennPos,
      rotY: rennRotY,
      pose: rennPose,
      eye: rennEye,
      brow: rennBrow,
      mouth: rennMouth,
      gaze: rennLook.gazeOffset,
      visible: true,
    },
    pip: {
      pos: pipPos,
      rotY: pipRotY,
      pose: pipPose,
      eye: pipEye,
      brow: pipBrow,
      mouth: pipMouth,
      gaze: pipLook.gazeOffset,
      visible: true,
    },
    king: {
      pos: kingPos,
      rotY: kingRotY,
      pose: kingPose,
      eye: kingEye,
      brow: kingBrow,
      mouth: kingMouth,
      gaze: kingLook.gazeOffset,
      visible: rawFrame >= 285,
    },
    loafPos,
    loafRot,
    loafBitten,
    camera,
  };
}

export const Wave4BPremiumStory20s: React.FC<Wave4BPremiumStoryProps> = ({
  qualityProfile = 'studio_laptop',
  muteAudio = false,
}) => {
  const rawFrame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();
  const safeFps = fps || 30;
  const evalState = evaluateSceneState(rawFrame, safeFps);

  const biomes: BiomeDNA[] = useMemo(
    () => [
      resolveBiomeOrDefault('sunlit_village_lane'),
      resolveBiomeOrDefault('whispering_willow_bridge'),
      resolveBiomeOrDefault('lantern_courtyard_dusk'),
    ],
    [],
  );

  const activeBiome = biomes[evalState.activeBiomeIdx];
  const worldState = useMemo(
    () =>
      createWorldFrameState(rawFrame, safeFps, {
        subBass: getSubBassAt(rawFrame),
        moodOverride: activeBiome.mood,
        fogSilhouetteIntensity: 0,
        lightningFlash: 0,
        quality: qualityProfile,
        cameraPos: evalState.camera.pos,
      }),
    [rawFrame, safeFps, activeBiome.mood, qualityProfile, evalState.camera.pos],
  );

  const activeMood = resolveMoodConfig(activeBiome.mood, activeBiome, 0);
  const exposure = getCinemaToneMappingExposure(activeMood, worldState);

  const fadeIn = interpolate(rawFrame, [0, 12], [1, 0], {extrapolateRight: 'clamp'});
  const fadeOut = interpolate(rawFrame, [582, 599], [0, 1], {extrapolateLeft: 'clamp'});
  const fadeAlpha = Math.max(fadeIn, fadeOut);

  return (
    <AbsoluteFill style={{backgroundColor: '#131d47'}}>
      {!muteAudio && <Audio src={staticFile(dialogueScript.publicAudioSrc)} />}

      <ThreeCanvas
        width={width}
        height={height}
        shadows
        dpr={1}
        camera={{fov: 54, near: 0.12, far: 180, position: [0, 1.8, 5.2]}}
        gl={{
          antialias: true,
          powerPreference: 'default',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: exposure,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
      >
        <ReactionCutCamera
          pos={evalState.camera.pos}
          look={evalState.camera.look}
          fov={evalState.camera.fov}
          dutchDeg={evalState.camera.dutchDeg}
          rawFrame={rawFrame}
        />

        {/* Mount all 3 premium 10-layer valley biomes permanently; inactive ones skip Reflector passes */}
        <group visible={evalState.activeBiomeIdx === 0}>
          <MemoBiomeStage dna={biomes[0]} frameState={worldState} />
        </group>
        <group visible={evalState.activeBiomeIdx === 1}>
          <MemoBiomeStage dna={biomes[1]} frameState={worldState} />
        </group>
        <group visible={evalState.activeBiomeIdx === 2}>
          <MemoBiomeStage dna={biomes[2]} frameState={worldState} />
        </group>

        <CelActorRig
          dna={RENN_DNA}
          position={evalState.renn.pos}
          rotationY={evalState.renn.rotY}
          pose={evalState.renn.pose}
          eye={evalState.renn.eye}
          brow={evalState.renn.brow}
          mouth={evalState.renn.mouth}
          gaze={evalState.renn.gaze}
          handPose={evalState.renn.pose.rightHandPose ?? 'relaxed'}
          warmRimHex={activeMood.rimColor}
          visible={evalState.renn.visible}
        />

        <CelActorRig
          dna={PIP_DNA}
          position={evalState.pip.pos}
          rotationY={evalState.pip.rotY}
          pose={evalState.pip.pose}
          eye={evalState.pip.eye}
          brow={evalState.pip.brow}
          mouth={evalState.pip.mouth}
          gaze={evalState.pip.gaze}
          handPose={evalState.pip.pose.rightHandPose ?? 'relaxed'}
          warmRimHex={activeMood.rimColor}
          visible={evalState.pip.visible}
        />

        <CelActorRig
          dna={KING_DNA}
          position={evalState.king.pos}
          rotationY={evalState.king.rotY}
          pose={evalState.king.pose}
          eye={evalState.king.eye}
          brow={evalState.king.brow}
          mouth={evalState.king.mouth}
          gaze={evalState.king.gaze}
          handPose={evalState.king.pose.rightHandPose ?? 'relaxed'}
          warmRimHex={activeMood.rimColor}
          visible={evalState.king.visible}
          statusRing={{
            enabled: evalState.activeBiomeIdx >= 1,
            colorHex: '#f0b848',
            radius: 1.15,
            intensity: 0.44,
            time: worldState.time,
          }}
        />

        <EverydayPropMesh
          kind="bakery_loaf"
          position={evalState.loafPos}
          rotation={evalState.loafRot}
          scale={1.24}
          visible={rawFrame < 540}
          time={worldState.time}
          bitten={evalState.loafBitten}
        />
      </ThreeCanvas>

      <BiomePostOverlay dna={activeBiome} frameState={worldState} />
      <CinematicLetterbox amount={0.22} />

      <SplitEyeCutOverlay
        rawFrame={rawFrame}
        startFrame={383}
        endFrame={404}
        topActor={{
          label: 'The King',
          irisHex: '#ff9e18',
          skinHex: '#e8c2a4',
          bgHex: '#4f1219',
          expression: 'cool',
        }}
        bottomActor={{
          label: 'Pip',
          irisHex: '#6c3f26',
          skinHex: '#9c6642',
          bgHex: '#2f3d4d',
          expression: 'shock',
        }}
        centerLabel="THE ROYAL LOAF?!"
        accentHex="#ffbe55"
      />

      <BiomeTitleCard
        rawFrame={rawFrame}
        startFrame={6}
        endFrame={58}
        subtitle="Morning"
        title="Sunlit Village Lane"
        accentHex="#ffd27a"
      />
      <BiomeTitleCard
        rawFrame={rawFrame}
        startFrame={198}
        endFrame={266}
        subtitle="Afternoon Breeze"
        title="Whispering Willow Bridge"
        accentHex="#8ce0c6"
      />
      <BiomeTitleCard
        rawFrame={rawFrame}
        startFrame={406}
        endFrame={446}
        subtitle="Twilight"
        title="Lantern Courtyard Dusk"
        accentHex="#ffaa3b"
      />

      <ManhwaCaptions
        cues={dialogueScript.dialogueCues as unknown as DialogueCue[]}
        rawFrame={rawFrame}
        fps={safeFps}
      />

      {fadeAlpha > 0.005 && (
        <AbsoluteFill style={{backgroundColor: `rgba(14, 12, 18, ${fadeAlpha.toFixed(3)})`}} />
      )}
    </AbsoluteFill>
  );
};
