import React, {useMemo} from 'react';
import {AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';

import {CharacterDNA} from '../engine/types/characterDNA';
import {
  BiomePostOverlay,
  BiomeStage,
  getCinemaToneMappingExposure,
  resolveMoodConfig,
} from '../world/BiomeComposer';
import {resolveBiomeOrDefault} from '../world/BiomeRegistry';
import {
  computeDeterministicLightning,
  createWorldFrameState,
  QualityProfile,
  resolveQualityPreset,
} from '../world/types';

import {CombatAudioEnvelope, CombatScript} from './types';
import {evaluateCombatFrame} from './CombatCore';
import {CombatCamera, CombatDebugZoomTarget} from './CombatCamera';
import {CombatActorAdapter} from './CombatActorAdapter';
import {SlashRibbon5Layer} from './vfx/SlashRibbon5Layer';
import {ImpactFramesOverlay} from './vfx/ImpactFramesShader';
import {HitFlashAndSparks} from './vfx/HitFlashAndSparks';
import {JudgmentCutScreenSplit, JudgmentCutVfx} from './vfx/JudgmentCutVfx';
import {SpeedLinesOverlay} from './vfx/SpeedLinesOverlay';
import {WindupLightning} from './vfx/WindupLightning';
import {CelSmokeExplosion} from './vfx/CelSmokeExplosion';
import {AnimeEnergyBeam} from './vfx/AnimeEnergyBeam';
import {AuraStandSilhouette} from './vfx/AuraStandSilhouette';
import {ElementalVortexAndOrb} from './vfx/ElementalVortexAndOrb';
import {DynamicVfxLights} from './vfx/DynamicVfxLights';
import {CraterAndDebris} from './vfx/CraterAndDebris';
import {BattleScars} from './vfx/BattleScars';
import {DashDustRings} from './vfx/DashDustRings';

import rennJson from '../characters/renn.json';
import pipJson from '../characters/pip.json';
import kingJson from '../characters/king.json';

const CHARACTER_MAP: Record<string, CharacterDNA> = {
  renn: rennJson as unknown as CharacterDNA,
  pip: pipJson as unknown as CharacterDNA,
  king: kingJson as unknown as CharacterDNA,
};

const MemoBiomeStage = React.memo(BiomeStage);

const ToneMappingExposureSync: React.FC<{exposure: number}> = ({exposure}) => {
  const {gl} = useThree();
  if (Math.abs(gl.toneMappingExposure - exposure) > 0.001) {
    gl.toneMappingExposure = exposure;
  }
  return null;
};

export interface CombatComposerProps {
  script: CombatScript;
  audioEnvelope?: CombatAudioEnvelope;
  muteAudio?: boolean;
  qualityOverride?: QualityProfile;
  debugZoomTarget?: CombatDebugZoomTarget;
  overlayChildren?: React.ReactNode;
}

/**
 * Deterministic Remotion + Three.js combat composer mounting:
 * - Memoized <BiomeStage /> (sky dome, mood rig, planar mirror ground, kitbashed architecture)
 * - Permanently mounted <CombatActorAdapter /> rigs and all 3D VFX pools (zero mid-clip shader recompiles)
 * - Pure deterministic <CombatCamera /> with obstacle occlusion guard and hitstop orbit
 * - 2D DOM finishing layers (BiomePostOverlay, SpeedLinesOverlay, JudgmentCutScreenSplit, ImpactFramesOverlay)
 */
export const CombatComposer: React.FC<CombatComposerProps> = ({
  script,
  audioEnvelope,
  muteAudio = false,
  qualityOverride,
  debugZoomTarget = 'none',
  overlayChildren,
}) => {
  const rawFrame = useCurrentFrame();
  const {width, height, fps: videoFps} = useVideoConfig();

  const fps = Math.max(1, script.fps || videoFps || 30);
  const qualityProfile = qualityOverride ?? script.qualityProfile ?? 'studio_laptop';
  const quality = useMemo(() => resolveQualityPreset(qualityProfile), [qualityProfile]);
  const rawBiome = useMemo(() => resolveBiomeOrDefault(script.biomeId), [script.biomeId]);
  // Disable near-lens ForegroundFraming silhouettes inside close-quarters 360-deg combat orbits
  // so foreground pillar_edge / chains never drift in front of duelists (Wave 2A establishers unchanged).
  const biome = useMemo(
    () =>
      rawBiome.foregroundFraming.enabled
        ? {
            ...rawBiome,
            foregroundFraming: {...rawBiome.foregroundFraming, enabled: false},
          }
        : rawBiome,
    [rawBiome],
  );

  const frameState = useMemo(
    () => evaluateCombatFrame(script, rawFrame, audioEnvelope),
    [audioEnvelope, rawFrame, script],
  );

  // Sample deterministic sub-bass energy if envelope is provided
  const subBass = useMemo(() => {
    if (!audioEnvelope || audioEnvelope.subBass.length === 0) return 0;
    const idx = Math.max(0, Math.min(audioEnvelope.subBass.length - 1, Math.floor(rawFrame)));
    return Math.max(0, Math.min(1, audioEnvelope.subBass[idx] ?? 0));
  }, [audioEnvelope, rawFrame]);

  // Boost distant storm lightning pulse subtly during active clashes / finishers
  const stormFlash = useMemo(() => {
    const base = computeDeterministicLightning(
      rawFrame,
      biome.atmosphere.stormLightning,
      script.seed ?? biome.seed,
    );
    const clashBoost =
      frameState.activeClashes.some((c) => c.ageFrames <= 2) || frameState.activeImpactFrame
        ? 0.45
        : 0;
    return Math.max(base, clashBoost);
  }, [
    biome.atmosphere.stormLightning,
    biome.seed,
    frameState.activeClashes,
    frameState.activeImpactFrame,
    rawFrame,
    script.seed,
  ]);

  const activeMood = script.mood ?? biome.mood;
  const worldFrameState = useMemo(
    () =>
      createWorldFrameState(rawFrame, fps, {
        subBass,
        moodOverride: activeMood,
        fogSilhouetteIntensity: 0,
        lightningFlash: stormFlash,
        quality: qualityProfile,
        cameraPos: frameState.cameraTarget.primaryPos,
      }),
    [activeMood, fps, frameState.cameraTarget.primaryPos, qualityProfile, rawFrame, stormFlash, subBass],
  );

  const moodConfig = useMemo(
    () => resolveMoodConfig(activeMood, biome, 0),
    [activeMood, biome],
  );
  const exposure = getCinemaToneMappingExposure(moodConfig, worldFrameState);

  const activeBeat = script.beats[frameState.activeBeatIndex];
  const speedLineElement = activeBeat?.element ?? script.fighters[0]?.element ?? 'lightning_cyan';

  // Resolve fighter DNA once (applying optional scaleOverride cleanly without mutating shared JSON)
  const fighterEntries = useMemo(() => {
    return script.fighters.map((fighter) => {
      const baseDna = CHARACTER_MAP[fighter.characterId] ?? CHARACTER_MAP.renn;
      const dna: CharacterDNA =
        fighter.scaleOverride !== undefined && fighter.scaleOverride !== baseDna.scale
          ? {...baseDna, scale: fighter.scaleOverride}
          : baseDna;
      return {id: fighter.id, dna};
    });
  }, [script.fighters]);

  return (
    <AbsoluteFill style={{backgroundColor: moodConfig.fogColor}}>
      {script.audioTrack && !muteAudio && (
        <Audio src={staticFile(script.audioTrack)} />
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
          far: 120,
          position: [0, 2.0, 6.2],
        }}
      >
        <ToneMappingExposureSync exposure={exposure} />

        <CombatCamera
          frameState={frameState}
          biome={biome}
          debugZoomTarget={debugZoomTarget}
        />

        {/* Memoized BiomeStage stays permanently mounted across beats */}
        <MemoBiomeStage dna={biome} frameState={worldFrameState} />

        {/* Dynamic pooled VFX lights (max 6) illuminating actors & wet puddles */}
        <DynamicVfxLights lights={frameState.dynamicLights} maxLights={6} />

        {/* Persistent grounded battle scars & cooling craters */}
        <BattleScars
          scars={frameState.activeScars}
          vfxAnimTime={frameState.vfxAnimTime}
        />
        <CraterAndDebris
          scars={frameState.activeScars}
          rawFrame={frameState.rawFrame}
          fps={fps}
        />

        {/* Permanently mounted fighters */}
        <group name="combat_fighters">
          {fighterEntries.map(({id, dna}) => {
            const actorState = frameState.actorStates[id];
            if (!actorState) return null;
            return (
              <CombatActorAdapter
                key={id}
                dna={dna}
                state={actorState}
                rawFrame={frameState.rawFrame}
                fps={fps}
                vfxAnimTime={frameState.vfxAnimTime}
                enableTrails
              />
            );
          })}
        </group>

        {/* Permanently mounted 3D VFX pools (visible-toggled, zero shader recompiles) */}
        <DashDustRings
          activeVfx={frameState.activeVfx}
          actorStates={frameState.actorStates}
          vfxAnimTime={frameState.vfxAnimTime}
          rawFrame={frameState.rawFrame}
          fps={fps}
        />
        <WindupLightning
          activeVfx={frameState.activeVfx}
          actorStates={frameState.actorStates}
          vfxAnimTime={frameState.vfxAnimTime}
          rawFrame={frameState.rawFrame}
        />
        <SlashRibbon5Layer
          activeVfx={frameState.activeVfx}
          actorStates={frameState.actorStates}
          vfxAnimTime={frameState.vfxAnimTime}
          rawFrame={frameState.rawFrame}
          fps={fps}
        />
        <HitFlashAndSparks
          clashes={frameState.activeClashes}
          vfxAnimTime={frameState.vfxAnimTime}
          rawFrame={frameState.rawFrame}
          fps={fps}
        />
        <CelSmokeExplosion
          activeScars={frameState.activeScars}
          activeVfx={frameState.activeVfx}
          vfxAnimTime={frameState.vfxAnimTime}
          rawFrame={frameState.rawFrame}
        />
        <AnimeEnergyBeam
          activeVfx={frameState.activeVfx}
          vfxAnimTime={frameState.vfxAnimTime}
          rawFrame={frameState.rawFrame}
        />
        <AuraStandSilhouette
          activeVfx={frameState.activeVfx}
          actorStates={frameState.actorStates}
          vfxAnimTime={frameState.vfxAnimTime}
          rawFrame={frameState.rawFrame}
        />
        <ElementalVortexAndOrb
          activeVfx={frameState.activeVfx}
          vfxAnimTime={frameState.vfxAnimTime}
          rawFrame={frameState.rawFrame}
        />
        <JudgmentCutVfx
          activeVfx={frameState.activeVfx}
          vfxAnimTime={frameState.vfxAnimTime}
          rawFrame={frameState.rawFrame}
          fps={fps}
        />
      </ThreeCanvas>

      {/* 2D DOM Cinema & Anime Finishing Overlays directly above <ThreeCanvas> */}
      <BiomePostOverlay dna={biome} frameState={worldFrameState} />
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
      {overlayChildren}
    </AbsoluteFill>
  );
};
