import React, {useMemo} from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import * as THREE from 'three';

import {evaluateCombatFrame} from '../../combat/CombatCore';
import {CombatAudioEnvelope, ElementThemeId} from '../../combat/types';
import {ImpactFramesOverlay} from '../../combat/vfx/ImpactFramesShader';
import {JudgmentCutScreenSplit} from '../../combat/vfx/JudgmentCutVfx';
import {SpeedLinesOverlay} from '../../combat/vfx/SpeedLinesOverlay';
import {getMouthCueAtTime, LipsyncData, MouthCue} from '../../engine/FaceDecalSystem';
import {
  BiomePostOverlay,
  getCinemaToneMappingExposure,
  resolveMoodConfig,
} from '../../world/BiomeComposer';
import {resolveBiomeOrDefault} from '../../world/BiomeRegistry';
import {
  computeDeterministicLightning,
  QualityProfile,
  resolveQualityPreset,
} from '../../world/types';

import {Epic45sScript} from '../../v3/types';
import {evaluateMoodTransition} from '../../v3/director/MoodTransitionController';
import {
  HYGIENE_CONSTANTS,
  sampleEnvelopeAtFrame,
  useSanitizedCombatBiome,
  useStableWorldFrameState,
} from '../../v3/director/ReactHygieneGuard';
import {EpicStagePool} from '../../v3/director/EpicStagePool';

import {ActTitleCard} from '../../hud/ActTitleCard';
import {CinematicLetterbox} from '../../hud/CinematicLetterbox';
import {ManhwaCaptions} from '../../hud/ManhwaCaptions';
import {TechniqueCardOverlay} from '../../hud/TechniqueCardOverlay';

import rawEpicScript from './wave3b_epic_script.json';
import rawAudioEnvelope from './wave3b_audio_envelope.json';
import ls01 from './lipsync/line_01.lipsync.json';
import ls02 from './lipsync/line_02.lipsync.json';
import ls03 from './lipsync/line_03.lipsync.json';
import ls04 from './lipsync/line_04.lipsync.json';
import ls05 from './lipsync/line_05.lipsync.json';

const EPIC_SCRIPT = rawEpicScript as unknown as Epic45sScript;

const ZERO_ENVELOPE: CombatAudioEnvelope = {
  fps: 30,
  durationFrames: 1350,
  subBass: new Array(1350).fill(0),
  midEnergy: new Array(1350).fill(0),
  impactSpike: new Array(1350).fill(0),
  bpm: 128,
  beatsSec: [],
};

const AUDIO_ENVELOPE: CombatAudioEnvelope =
  rawAudioEnvelope &&
  Array.isArray((rawAudioEnvelope as Partial<CombatAudioEnvelope>).subBass) &&
  Array.isArray((rawAudioEnvelope as Partial<CombatAudioEnvelope>).midEnergy) &&
  Array.isArray((rawAudioEnvelope as Partial<CombatAudioEnvelope>).impactSpike)
    ? (rawAudioEnvelope as CombatAudioEnvelope)
    : ZERO_ENVELOPE;

const LIPSYNC_MAP: Record<string, LipsyncData> = {
  line_01: ls01 as unknown as LipsyncData,
  line_02: ls02 as unknown as LipsyncData,
  line_03: ls03 as unknown as LipsyncData,
  line_04: ls04 as unknown as LipsyncData,
  line_05: ls05 as unknown as LipsyncData,
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function computeAwakeningPulseFlash(rawFrame: number, pulseFrame: number): number {
  if (!Number.isFinite(pulseFrame)) return 0;
  const delta = rawFrame - pulseFrame;
  if (delta >= -4 && delta <= 0) {
    const u = (delta + 4) / 4;
    return u * u * (3 - 2 * u);
  }
  if (delta > 0 && delta <= 28) {
    return clamp01(Math.exp(-delta / 6.0) * (1 - delta / 30));
  }
  return 0;
}

export interface Wave3BEpic45sProps {
  qualityProfile?: QualityProfile;
  muteAudio?: boolean;
}

/**
 * Aura 3D Engine v3.0 — Wave 3B 45-Second Manhwa Sword-Grandmaster Epic (`1,350 frames @ 30fps`).
 * Stars Grandmaster Vaelen (`celestial_jian` / `lightning_cyan`) vs Demon King Malakor
 * (`abyssal_cleaver` / `crimson_flame`) in `grand_arena`, integrating cel-shading, SpacingGuard,
 * smooth fog->eclipse->azure mood transitions, Rhubarb lip-sync, all 5 Wave 3A sword-intent VFX,
 * and 5 Manhwa HUD overlays.
 */
export const Wave3BEpic45s: React.FC<Wave3BEpic45sProps> = ({
  qualityProfile,
  muteAudio = false,
}) => {
  const rawFrame = useCurrentFrame();
  const {width, height, fps: videoFps} = useVideoConfig();

  const resolvedQualityProfile =
    qualityProfile ?? EPIC_SCRIPT.qualityProfile ?? 'studio_laptop';
  const quality = useMemo(
    () => resolveQualityPreset(resolvedQualityProfile),
    [resolvedQualityProfile],
  );

  const effectiveScript = useMemo<Epic45sScript>(
    () =>
      resolvedQualityProfile === EPIC_SCRIPT.qualityProfile
        ? EPIC_SCRIPT
        : {...EPIC_SCRIPT, qualityProfile: resolvedQualityProfile},
    [resolvedQualityProfile],
  );

  const fps = Math.max(1, effectiveScript.fps || videoFps || 30);
  const rawBiome = useMemo(
    () => resolveBiomeOrDefault(effectiveScript.biomeId),
    [effectiveScript.biomeId],
  );
  const biome = useSanitizedCombatBiome(rawBiome);

  const frameState = useMemo(
    () => evaluateCombatFrame(effectiveScript, rawFrame, AUDIO_ENVELOPE),
    [effectiveScript, rawFrame],
  );

  const moodState = useMemo(
    () =>
      evaluateMoodTransition(
        effectiveScript.moodKeyframes,
        rawFrame,
        effectiveScript.mood ?? biome.mood,
      ),
    [biome.mood, effectiveScript.mood, effectiveScript.moodKeyframes, rawFrame],
  );

  const envelopeSample = useMemo(
    () => sampleEnvelopeAtFrame(AUDIO_ENVELOPE, rawFrame),
    [rawFrame],
  );

  const awakeningFlash = useMemo(
    () => computeAwakeningPulseFlash(rawFrame, effectiveScript.awakeningPulseFrame),
    [effectiveScript.awakeningPulseFrame, rawFrame],
  );

  const stormFlash = useMemo(() => {
    const base = computeDeterministicLightning(
      rawFrame,
      biome.atmosphere.stormLightning,
      effectiveScript.seed ?? biome.seed,
    );
    const clashBoost =
      frameState.activeClashes.some((c) => c.ageFrames <= 2) ||
      frameState.activeImpactFrame
        ? 0.45
        : 0;
    const awakeningBoost = awakeningFlash > 0.65 ? 0.35 : 0;
    return Math.max(base, clashBoost, awakeningBoost);
  }, [
    awakeningFlash,
    biome.atmosphere.stormLightning,
    biome.seed,
    effectiveScript.seed,
    frameState.activeClashes,
    frameState.activeImpactFrame,
    rawFrame,
  ]);

  const worldFrameState = useStableWorldFrameState(rawFrame, fps, {
    subBass: envelopeSample.subBass,
    moodOverride: moodState.mood,
    fogSilhouetteIntensity: moodState.fogSilhouetteIntensity,
    lightningFlash: stormFlash,
    quality: resolvedQualityProfile,
    cameraPos: frameState.cameraTarget.primaryPos,
  });

  const moodConfig = useMemo(
    () => resolveMoodConfig(moodState.mood, biome, moodState.fogSilhouetteIntensity),
    [biome, moodState.fogSilhouetteIntensity, moodState.mood],
  );
  const exposure = getCinemaToneMappingExposure(moodConfig, worldFrameState);

  const dialogueMouths = useMemo<Record<string, MouthCue>>(() => {
    const mouths: Record<string, MouthCue> = {};
    const activeCue = effectiveScript.dialogueCues.find(
      (cue) => rawFrame >= cue.startFrame && rawFrame < cue.endFrame,
    );
    if (activeCue) {
      const lipsync = LIPSYNC_MAP[activeCue.id];
      if (lipsync) {
        const localTimeSec = (rawFrame - activeCue.startFrame) / fps;
        const cueMouth = getMouthCueAtTime(lipsync, localTimeSec);
        mouths[activeCue.speakerId] =
          activeCue.id === 'line_05' && cueMouth === 'X' ? 'smirk_half' : cueMouth;
      }
    } else if (rawFrame >= 1308) {
      mouths.vaelen = 'smirk_half';
    }
    return mouths;
  }, [effectiveScript.dialogueCues, fps, rawFrame]);

  const activeBeat = effectiveScript.beats[frameState.activeBeatIndex];
  const speedLineElement: ElementThemeId =
    activeBeat?.element ?? effectiveScript.fighters[0]?.element ?? 'lightning_cyan';

  const fadeToBlackOpacity =
    rawFrame >= 1332
      ? interpolate(rawFrame, [1332, 1349], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: Easing.inOut(Easing.cubic),
        })
      : 0;

  return (
    <AbsoluteFill style={{backgroundColor: moodConfig.fogColor}}>
      {effectiveScript.audioTrack && !muteAudio && (
        <Audio src={staticFile(effectiveScript.audioTrack)} />
      )}

      <ThreeCanvas
        width={width}
        height={height}
        shadows
        dpr={quality.dpr}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: exposure,
          preserveDrawingBuffer: true,
        }}
        camera={{
          fov: 46,
          near: 0.1,
          far: HYGIENE_CONSTANTS.SAFE_FAR_PLANE,
          position: [0, 2.0, 6.2],
        }}
      >
        <EpicStagePool
          script={effectiveScript}
          frameState={frameState}
          rawFrame={rawFrame}
          fps={fps}
          moodState={moodState}
          audioEnvelope={AUDIO_ENVELOPE}
          dialogueMouths={dialogueMouths}
          awakeningFlash={awakeningFlash}
        />
      </ThreeCanvas>

      {/* 2D Cinema & Anime Finishing Overlays above <ThreeCanvas> */}
      <BiomePostOverlay dna={biome} frameState={worldFrameState} />

      {moodState.azureOverlayAlpha > 0.01 && (
        <AbsoluteFill
          style={{
            mixBlendMode: 'screen',
            opacity: clamp01(moodState.azureOverlayAlpha * 0.14),
            pointerEvents: 'none',
            background: `radial-gradient(ellipse 85% 65% at 50% 34%, ${moodState.eclipseTintHex}66 0%, ${moodState.eclipseTintHex}22 52%, rgba(0, 0, 0, 0) 100%)`,
          }}
        />
      )}

      <SpeedLinesOverlay
        intensity={frameState.speedLineIntensity}
        rawFrame={frameState.rawFrame}
        element={speedLineElement}
      />
      <JudgmentCutScreenSplit
        activeVfx={frameState.activeVfx}
        rawFrame={frameState.rawFrame}
      />
      <ImpactFramesOverlay
        activeImpact={frameState.activeImpactFrame}
        rawFrame={frameState.rawFrame}
      />

      {/* Widescreen Letterbox & Manhwa HUD Overlays */}
      <CinematicLetterbox amount={moodState.letterboxAmount} />
      <ActTitleCard
        cues={effectiveScript.actTitles}
        rawFrame={frameState.rawFrame}
        fps={fps}
      />
      <TechniqueCardOverlay
        cards={effectiveScript.techniqueCards}
        rawFrame={frameState.rawFrame}
        fps={fps}
      />
      <ManhwaCaptions
        cues={effectiveScript.dialogueCues}
        rawFrame={frameState.rawFrame}
        fps={fps}
      />

      {/* Smooth finale curtain fade-to-black (1332..1350) */}
      {fadeToBlackOpacity > 0.001 && (
        <AbsoluteFill
          style={{
            backgroundColor: '#000000',
            opacity: clamp01(fadeToBlackOpacity),
            pointerEvents: 'none',
          }}
        />
      )}
    </AbsoluteFill>
  );
};
