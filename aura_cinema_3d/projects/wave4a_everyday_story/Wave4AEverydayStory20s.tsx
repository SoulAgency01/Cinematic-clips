import React, {useMemo} from 'react';
import {AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import * as THREE from 'three';

import {BiomeDNA} from '../../world/types';
import {resolveBiomeOrDefault} from '../../world/BiomeRegistry';
import {BiomeStage, BiomePostOverlay, getCinemaToneMappingExposure, resolveMoodConfig} from '../../world/BiomeComposer';
import {createWorldFrameState} from '../../world/types';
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
import {evaluateLifeMotionAt, LifeMotionPreset} from '../../v4/motion/LifeMotionLibrary';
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
import audioEnvelopeJson from './wave4a_audio_envelope.json';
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

export interface Wave4AEverydayStoryProps {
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

/** Deterministic blink scheduler keeping eyes naturally lively without jitter. */
function isNaturalBlinkFrame(f: number, seed: number): boolean {
  const period = 92;
  const local = (f + seed * 19) % period;
  return local >= 78 && local <= 81;
}

function getRennBasePosAt(f: number): [number, number, number] {
  if (f < 195) {
    // Scene 1: Casual stroll walking toward front-right camera dolly along sunlit village lane
    const u = f / 195;
    return [-0.72, 0, lerp(-3.2, 2.2, u)];
  }
  if (f < 405) {
    // Scene 2: Resting against low stone bridge railing overlooking creek
    return [-2.05, 0, -1.25];
  }
  // Scene 3: Lantern courtyard terrace
  return [-1.52, 0, -1.05];
}

function getPipBasePosAt(f: number): [number, number, number] {
  if (f < 195) {
    const u = f / 195;
    return [0.76, 0, lerp(-3.0, 2.35, u)];
  }
  if (f < 405) {
    return [-0.42, 0, -0.78];
  }
  // Pip steps gently forward toward King at start of Scene 3
  const stepIn = smoothstep01(405, 434, f);
  return [lerp(-0.22, 0.08, stepIn), 0, -0.82];
}

function getKingBasePosAt(f: number): [number, number, number] {
  if (f < 195) return [0, 0, -20];
  if (f < 405) {
    const walkIn = smoothstep01(285, 315, f);
    return [lerp(2.2, 1.55, walkIn), 0, lerp(-3.0, -1.85, walkIn)];
  }
  return [1.38, 0, -1.12];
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

  // Active speaking line lookup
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

  // --- Positions & Base Orientations ---
  const rennPos = getRennBasePosAt(rawFrame);
  const pipPos = getPipBasePosAt(rawFrame);
  const kingPos = getKingBasePosAt(rawFrame);

  const rennRotY =
    activeBiomeIdx === 0
      ? 0.08
      : activeBiomeIdx === 1
        ? 0.68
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

  // --- Hierarchical Eye -> Head -> Chest LookAt Solvers ---
  const rennLook = solveChainedLookAt({
    actorId: 'renn',
    actorPos: rennPos,
    actorRotY: rennRotY,
    actorScale: RENN_DNA.scale,
    rawFrame,
    weight: rawFrame >= 496 ? 0.35 : 0.85,
    getTargetAtFrame: (f) => {
      if (f >= 495) return [0, 1.55, 2.5]; // Look cleanly into camera lens for "Quality control."
      if (f >= 98 && f <= 165) {
        const pAtF = getPipBasePosAt(f);
        return [pAtF[0], 1.38, pAtF[2] + 0.35]; // Look down at the 10-gold loaf, then back up to Pip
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
        return [kAtF[0], 2.55, kAtF[2]]; // Stare up in shock at the towering King
      }
      if (f >= 430) {
        const rAtF = getRennBasePosAt(f);
        return [rAtF[0], 1.98, rAtF[2]]; // Turn accusingly toward Renn ("Wait—did you take a bite?!")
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

  // --- Liquid Life Motion Poses + Shortest-Path PoseBlender Crossfades ---
  let rennPreset: LifeMotionPreset = 'walk_hands_behind_back';
  let rennPose: ActorPose;
  if (rawFrame < 195) {
    const walkP = evaluateLifeMotionAt({preset: 'walk_hands_behind_back', tSec, seed: 1, walkSpeedScale: 0.9});
    const tiltP = evaluateLifeMotionAt({preset: 'head_tilt_question', tSec: Math.max(0, (rawFrame - 102) / fps), seed: 1, tiltDir: 1});
    const tiltIn = smoothstep01(98, 114, rawFrame) * (1 - smoothstep01(160, 178, rawFrame));
    rennPose = blendPose(walkP, layerUpperBodyPose(walkP, tiltP, 0.85), tiltIn);
  } else if (rawFrame < 405) {
    const leanP = evaluateLifeMotionAt({preset: 'wall_lean_cocky', tSec, seed: 2});
    const listenP = evaluateLifeMotionAt({preset: 'hip_weight_shift_listen', tSec, seed: 2, tiltDir: 1});
    rennPose = blendPose(leanP, listenP, 0.28);
  } else {
    const claspP = evaluateLifeMotionAt({preset: 'hands_clasped_behind_back', tSec, seed: 3});
    const turnP = evaluateLifeMotionAt({preset: 'casual_turn_to_camera', tSec: Math.max(0, (rawFrame - 492) / fps), seed: 3, tiltDir: 1});
    rennPose = blendPose(claspP, turnP, crossfadeWeight(rawFrame, 490, 16));
  }
  rennPose = applyChainedLookAtToPose(rennPose, rennLook, rawFrame >= 495 ? 0.45 : 0.72);

  let pipPose: ActorPose;
  if (rawFrame < 195) {
    const walkPip = evaluateLifeMotionAt({preset: 'casual_walk_stroll', tSec, seed: 4, walkSpeedScale: 0.92});
    const holdLoaf = evaluateLifeMotionAt({preset: 'two_hand_offer_prop', tSec, seed: 4, propHeight: 0.1});
    const talkPip = evaluateLifeMotionAt({preset: 'talking_emphasis_gestures', tSec, seed: 4, voiceRms: rms});
    const walkWithLoaf = layerUpperBodyPose(walkPip, holdLoaf, 0.92);
    const gestWeight = activeCue?.id === 'line_01' ? rms * 0.28 : 0;
    pipPose = layerUpperBodyPose(walkWithLoaf, talkPip, gestWeight);
  } else if (rawFrame < 405) {
    const offerP = evaluateLifeMotionAt({preset: 'two_hand_offer_prop', tSec, seed: 5, propHeight: 0.15});
    const talkP = evaluateLifeMotionAt({preset: 'talking_emphasis_gestures', tSec, seed: 5, voiceRms: rms});
    const listenP = evaluateLifeMotionAt({preset: 'hip_weight_shift_listen', tSec, seed: 5, tiltDir: -1});
    const shockedHold = evaluateLifeMotionAt({preset: 'two_hand_receive_or_lift', tSec, seed: 5});
    if (rawFrame < 290) {
      pipPose = blendPose(offerP, layerUpperBodyPose(offerP, talkP, 0.35), smoothstep01(216, 232, rawFrame));
    } else if (rawFrame < 355) {
      pipPose = blendPose(offerP, listenP, smoothstep01(292, 312, rawFrame) * 0.35);
    } else {
      pipPose = blendPose(offerP, shockedHold, smoothstep01(354, 366, rawFrame));
    }
  } else {
    const offerS3 = evaluateLifeMotionAt({preset: 'two_hand_offer_prop', tSec, seed: 6, propHeight: 0.22});
    const waveTalk = evaluateLifeMotionAt({preset: 'talking_emphasis_gestures', tSec, seed: 6, voiceRms: rms});
    const shrugHold = evaluateLifeMotionAt({preset: 'two_hand_receive_or_lift', tSec, seed: 6});
    if (rawFrame < 432) {
      pipPose = offerS3;
    } else if (rawFrame < 500) {
      pipPose = blendPose(offerS3, waveTalk, smoothstep01(432, 444, rawFrame) * 0.45);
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

  // --- FaceDecalSystem v3 Expressions ---
  let rennEye: EyeMode = isNaturalBlinkFrame(rawFrame, 7) ? 'blink' : 'half_lidded';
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

  // --- Bakery Loaf World Prop Sync & Telekinetic Transfer ---
  const pipFwdX = Math.sin(pipRotY);
  const pipFwdZ = Math.cos(pipRotY);
  let loafPos: [number, number, number] = [pipPos[0] + pipFwdX * 0.44, 1.32, pipPos[2] + pipFwdZ * 0.44];
  let loafRot: [number, number, number] = [0.06, pipRotY, 0.04];
  const loafBitten = rawFrame >= 405;

  if (rawFrame >= 412 && rawFrame < 436) {
    const tr = evaluatePropTransfer(
      [pipPos[0] + pipFwdX * 0.44, 1.32, pipPos[2] + pipFwdZ * 0.44],
      [kingPos[0] + Math.sin(kingRotY) * 0.54, 1.62, kingPos[2] + Math.cos(kingRotY) * 0.54],
      rawFrame,
      412,
      432,
      0.22,
    );
    // Pip snatches it back slightly right as both notice the missing bite!
    const pullBack = smoothstep01(426, 436, rawFrame);
    loafPos = [
      lerp(tr.position[0], pipPos[0] + pipFwdX * 0.44, pullBack),
      lerp(tr.position[1], 1.44, pullBack),
      lerp(tr.position[2], pipPos[2] + pipFwdZ * 0.44, pullBack),
    ];
    loafRot = tr.rotation;
  } else if (rawFrame >= 436) {
    loafPos = [pipPos[0] + pipFwdX * 0.44, 1.44, pipPos[2] + pipFwdZ * 0.44];
    loafRot = [0.14, pipRotY, -0.06];
  }

  // --- 3-Beat Reaction Cut Camera Grammar ---
  let camera = computeTrackingDollyShot(rennPos, pipPos, rawFrame / 195, [2.35, 1.42, 4.95]);
  if (rawFrame < 195) {
    const camWalk = computeTrackingDollyShot(rennPos, pipPos, rawFrame / 195, [2.25, 1.42, 4.85]);
    if (rawFrame >= 98 && rawFrame <= 168) {
      const reactRenn = computePortraitReactionShot(rennPos, rennRotY, RENN_DNA.scale, (rawFrame - 98) / 70, 'witness_reaction_70mm', 0.36);
      const blendIn = smoothstep01(98, 112, rawFrame) * (1 - smoothstep01(152, 168, rawFrame));
      camera = mixCameraPoses(camWalk, reactRenn, blendIn * 0.92);
    } else {
      camera = camWalk;
    }
  } else if (rawFrame < 405) {
    if (rawFrame < 296) {
      // Wide sunlit riverside bridge two-shot framing Renn & Pip with arched bridge, willow trees & creek behind
      const p = (rawFrame - 195) / 101;
      camera = {
        pos: [lerp(0.65, -0.35, p), lerp(2.05, 1.92, p), lerp(4.05, 3.65, p)],
        look: [-0.95, 1.42, -2.65],
        fov: 54,
        dutchDeg: -0.4,
      };
    } else if (rawFrame < 356) {
      // Beat 2: Unobstructed 70mm witness reveal on King arriving cleanly on open right flank
      camera = computePortraitReactionShot(kingPos, kingRotY, KING_DNA.scale, (rawFrame - 296) / 60, 'witness_reaction_70mm', 0.58);
    } else {
      // Beat 3: Tight comedic payoff on Pip stunned_jaw_drop
      camera = computePortraitReactionShot(pipPos, pipRotY, PIP_DNA.scale, (rawFrame - 356) / 48, 'payoff_closeup_75mm', 0.28);
    }
  } else {
    if (rawFrame < 432) {
      // Warm dusk courtyard establishing three-shot with lantern strings above
      const p = (rawFrame - 405) / 27;
      camera = {
        pos: [lerp(-0.35, 0.05, p), 1.68, lerp(3.85, 3.55, p)],
        look: [0.0, 1.68, -1.45],
        fov: 50,
        dutchDeg: 0,
      };
    } else if (rawFrame < 490) {
      // Witness cut on Pip holding bitten loaf with glowing dusk lanterns behind
      camera = computePortraitReactionShot(pipPos, pipRotY, PIP_DNA.scale, (rawFrame - 432) / 58, 'witness_reaction_70mm', 0.22);
    } else if (rawFrame < 542) {
      // Payoff 75mm push-in on Renn ("Quality control." + one_eye_wink!)
      camera = computePortraitReactionShot(rennPos, rennRotY, RENN_DNA.scale, (rawFrame - 490) / 52, 'payoff_closeup_75mm', 0.28);
    } else if (rawFrame < 576) {
      // Quick double reaction cut onto King + Pip
      camera = rawFrame < 559
        ? computePortraitReactionShot(kingPos, kingRotY, KING_DNA.scale, (rawFrame - 542) / 17, 'witness_reaction_70mm', -0.22)
        : computePortraitReactionShot(pipPos, pipRotY, PIP_DNA.scale, (rawFrame - 559) / 17, 'witness_reaction_70mm', 0.26);
    } else {
      // Final warm dusk hold beneath swaying paper lanterns & fireflies
      const p = (rawFrame - 576) / 24;
      camera = {
        pos: [0.05, lerp(1.60, 1.75, p), lerp(3.15, 3.75, p)],
        look: [-0.05, lerp(1.62, 1.88, p), -1.2],
        fov: 48,
        dutchDeg: 0,
      };
    }
  }

  return {
    activeBiomeIdx,
    renn: {pos: rennPos, rotY: rennRotY, pose: rennPose, eye: rennEye, brow: rennBrow, mouth: rennMouth, gaze: rennLook.gazeOffset, visible: true},
    pip: {pos: pipPos, rotY: pipRotY, pose: pipPose, eye: pipEye, brow: pipBrow, mouth: pipMouth, gaze: pipLook.gazeOffset, visible: true},
    king: {pos: kingPos, rotY: kingRotY, pose: kingPose, eye: kingEye, brow: kingBrow, mouth: kingMouth, gaze: kingLook.gazeOffset, visible: rawFrame >= 195},
    loafPos,
    loafRot,
    loafBitten,
    camera,
  };
}

export const Wave4AEverydayStory20s: React.FC<Wave4AEverydayStoryProps> = ({
  qualityProfile = 'studio_laptop',
  muteAudio = false,
}) => {
  const rawFrame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const safeFps = fps || 30;
  const subBass = getSubBassAt(rawFrame);

  const biomes: BiomeDNA[] = useMemo(
    () => [
      resolveBiomeOrDefault('sunlit_village_lane'),
      resolveBiomeOrDefault('whispering_willow_bridge'),
      resolveBiomeOrDefault('lantern_courtyard_dusk'),
    ],
    [],
  );

  const evalState = useMemo(() => evaluateSceneState(rawFrame, safeFps), [rawFrame, safeFps]);
  const activeBiome = biomes[evalState.activeBiomeIdx];
  const worldState = useMemo(
    () =>
      createWorldFrameState(rawFrame, safeFps, {
        subBass,
        moodOverride: activeBiome.mood,
        fogSilhouetteIntensity: 0,
        lightningFlash: 0,
        quality: qualityProfile,
        cameraPos: evalState.camera.pos,
      }),
    [rawFrame, safeFps, subBass, activeBiome.mood, qualityProfile, evalState.camera.pos],
  );

  const activeMood = useMemo(
    () => resolveMoodConfig(activeBiome.mood, activeBiome, 0),
    [activeBiome],
  );

  const exposure = getCinemaToneMappingExposure(activeMood, worldState);
  const fadeAlpha =
    rawFrame < 12
      ? interpolate(rawFrame, [0, 12], [1, 0])
      : rawFrame > 582
        ? interpolate(rawFrame, [582, 600], [0, 1])
        : 0;

  const activeCue = dialogueScript.dialogueCues.find(
    (c) => rawFrame >= c.startFrame && rawFrame <= c.endFrame,
  );
  const speakerLabel =
    activeCue?.speakerId === 'pip'
      ? 'PIP'
      : activeCue?.speakerId === 'king'
        ? 'THE KING'
        : activeCue?.speakerId === 'renn'
          ? 'RENN'
          : '';

  return (
    <AbsoluteFill style={{backgroundColor: activeMood.fogColor}}>
      {!muteAudio && <Audio src={staticFile(dialogueScript.publicAudioSrc)} />}

      <ThreeCanvas
        width={width}
        height={height}
        shadows
        dpr={1}
        gl={{
          antialias: true,
          powerPreference: 'default',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: exposure,
        }}
        camera={{position: [0, 1.55, 5.2], fov: 46, near: 0.12, far: 180}}
      >
        <color attach="background" args={[activeMood.fogColor]} />
        <fogExp2 attach="fog" args={[activeMood.fogColor, activeMood.fogDensity]} />

        <ReactionCutCamera
          pos={evalState.camera.pos}
          look={evalState.camera.look}
          fov={evalState.camera.fov}
          dutchDeg={evalState.camera.dutchDeg}
          rawFrame={rawFrame}
          handheldAmpM={0.008}
        />

        {/* Mount all 3 peaceful biomes concurrently & toggle strictly via visible (zero shader recompile; 1x Reflector pass!) */}
        {biomes.map((b, idx) => (
          <group key={b.id} visible={evalState.activeBiomeIdx === idx}>
            <MemoBiomeStage dna={b} frameState={worldState} />
          </group>
        ))}

        {/* Permanently mounted everyday cel-shaded characters */}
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
          handPose={evalState.pip.pose.rightHandPose ?? 'open_gesture'}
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
            intensity: 0.48,
            time: worldState.time,
          }}
        />

        {/* Physical everyday golden bakery loaf with mid-story comedic bite reveal */}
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

      {/* Warm sunlit/dusk Cinema Finishing Pass */}
      <BiomePostOverlay dna={activeBiome} frameState={worldState} />

      {/* Subtle cinema letterbox framing (light 0.25 bars) */}
      <CinematicLetterbox amount={0.25} />

      {/* 3-Band Manga Split-Eye Impact Cut between King & Pip on ten-gold reveal */}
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
          irisHex: '#2e1b12',
          skinHex: '#9c6642',
          bgHex: '#2f3d4d',
          expression: 'shock',
        }}
        centerLabel="THE ROYAL LOAF?!"
        accentHex="#ffbe55"
      />

      {/* Lower-third location introductions per peaceful biome */}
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
        endFrame={248}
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

      {/* Crisp centered dialogue captions synced with Rhubarb speech windows */}
      <ManhwaCaptions
        cues={dialogueScript.dialogueCues as unknown as DialogueCue[]}
        rawFrame={rawFrame}
        fps={safeFps}
      />

      {/* Smooth warm fade in/out */}
      {fadeAlpha > 0.005 && (
        <AbsoluteFill style={{backgroundColor: `rgba(14, 12, 18, ${fadeAlpha.toFixed(3)})`}} />
      )}
    </AbsoluteFill>
  );
};
