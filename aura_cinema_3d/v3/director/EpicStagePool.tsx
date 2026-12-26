import React, {useMemo} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';

import {CharacterDNA} from '../../engine/types/characterDNA';
import {MouthCue} from '../../engine/FaceDecalSystem';
import {
  BiomeStage,
  getCinemaToneMappingExposure,
  resolveMoodConfig,
} from '../../world/BiomeComposer';
import {resolveBiomeOrDefault} from '../../world/BiomeRegistry';
import {computeDeterministicLightning} from '../../world/types';

import {CombatAudioEnvelope, CompiledFrameState, Vec3Tuple} from '../../combat/types';
import {CombatActorAdapter} from '../../combat/CombatActorAdapter';
import {evaluateCombatMovePose} from '../../combat/CombatChoreography';
import {DynamicVfxLights} from '../../combat/vfx/DynamicVfxLights';
import {BattleScars} from '../../combat/vfx/BattleScars';
import {CraterAndDebris} from '../../combat/vfx/CraterAndDebris';
import {DashDustRings} from '../../combat/vfx/DashDustRings';
import {WindupLightning} from '../../combat/vfx/WindupLightning';
import {SlashRibbon5Layer} from '../../combat/vfx/SlashRibbon5Layer';
import {HitFlashAndSparks} from '../../combat/vfx/HitFlashAndSparks';
import {CelSmokeExplosion} from '../../combat/vfx/CelSmokeExplosion';
import {AnimeEnergyBeam} from '../../combat/vfx/AnimeEnergyBeam';
import {AuraStandSilhouette} from '../../combat/vfx/AuraStandSilhouette';
import {ElementalVortexAndOrb} from '../../combat/vfx/ElementalVortexAndOrb';
import {JudgmentCutVfx} from '../../combat/vfx/JudgmentCutVfx';

import {Epic45sScript} from '../types';
import {AwakeningPulseWave} from '../vfx/AwakeningPulseWave';
import {FloatingSwordArray} from '../vfx/FloatingSwordArray';
import {BreathMistAndAura} from '../vfx/BreathMistAndAura';
import {BeamSliceSplitVfx} from '../vfx/BeamSliceSplitVfx';
import {DelayedMultiSlashBurst} from '../vfx/DelayedMultiSlashBurst';

import {ResolvedMoodTransition} from './MoodTransitionController';
import {
  HYGIENE_CONSTANTS,
  sampleEnvelopeAtFrame,
  sanitizeDynamicLights,
  useSanitizedCombatBiome,
  useStableWorldFrameState,
} from './ReactHygieneGuard';
import {EpicCameraDirector} from './EpicCameraDirector';

import rennJson from '../../characters/renn.json';
import pipJson from '../../characters/pip.json';
import kingJson from '../../characters/king.json';
import vaelenJson from '../../characters/vaelen_grandmaster.json';
import malakorJson from '../../characters/malakor_demon_king.json';

const CHARACTER_MAP: Record<string, CharacterDNA> = {
  renn: rennJson as unknown as CharacterDNA,
  pip: pipJson as unknown as CharacterDNA,
  king: kingJson as unknown as CharacterDNA,
  vaelen_grandmaster: vaelenJson as unknown as CharacterDNA,
  malakor_demon_king: malakorJson as unknown as CharacterDNA,
};

const MemoBiomeStage = React.memo(BiomeStage);

const ToneMappingExposureSync: React.FC<{exposure: number}> = ({exposure}) => {
  const {gl} = useThree();
  if (Math.abs(gl.toneMappingExposure - exposure) > 0.001) {
    gl.toneMappingExposure = exposure;
  }
  return null;
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function computeAwakeningPulseCurve(rawFrame: number, pulseFrame: number): number {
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

function resolveWorldTransform(
  actorId: string,
  frameState: CompiledFrameState,
  dnaMap: Record<string, CharacterDNA>,
  rawFrame: number,
  fps: number,
): {pos: Vec3Tuple; rotY: number; scale: number} {
  const actor = frameState.actorStates[actorId];
  if (!actor) {
    return {pos: [0, 0, 0], rotY: 0, scale: 1};
  }
  const dna = dnaMap[actor.characterId] ?? CHARACTER_MAP.renn;
  const {bodyOffset, bodyRotYOffset} = evaluateCombatMovePose(
    actor,
    dna,
    rawFrame,
    Math.max(1, fps),
  );
  return {
    pos: [
      actor.position[0] + bodyOffset[0],
      actor.position[1] + bodyOffset[1],
      actor.position[2] + bodyOffset[2],
    ],
    rotY: actor.rotationY + bodyRotYOffset,
    scale: dna.scale > 0 ? dna.scale : 1,
  };
}

export interface EpicStagePoolProps {
  script: Epic45sScript;
  frameState: CompiledFrameState;
  rawFrame: number;
  fps: number;
  moodState: ResolvedMoodTransition;
  audioEnvelope?: CombatAudioEnvelope;
  dialogueMouths?: Record<string, MouthCue>;
  awakeningFlash?: number;
}

/**
 * Permanently mounted deterministic `<ThreeCanvas>` stage pool mounting:
 * - Memoized `<BiomeStage />` with `foregroundFraming.enabled: false`
 * - Subtle azure finale sky/ground rim fill directional light fading in with `moodState.azureOverlayAlpha`
 * - Pooled `DynamicVfxLights` (max 6), `BattleScars`, `CraterAndDebris`
 * - Both `<CombatActorAdapter>` rigs with `celProfile`, `mouthOverride`, and `awakeningFlash`
 * - All Wave 2B VFX pools (`AnimeEnergyBeam` filtered outside `beamSplitEvent` window)
 * - All 5 Wave 3A sword-intent & cleave VFX components (permanently mounted, visible-toggled)
 * - `<EpicCameraDirector />` and `<ToneMappingExposureSync />`
 */
export const EpicStagePool: React.FC<EpicStagePoolProps> = ({
  script,
  frameState,
  rawFrame,
  fps,
  moodState,
  audioEnvelope,
  dialogueMouths,
  awakeningFlash,
}) => {
  const safeFps = Math.max(1, fps || script.fps || 30);
  const rawBiome = useMemo(() => resolveBiomeOrDefault(script.biomeId), [script.biomeId]);
  const biome = useSanitizedCombatBiome(rawBiome);

  const envelopeSample = useMemo(
    () => sampleEnvelopeAtFrame(audioEnvelope, rawFrame),
    [audioEnvelope, rawFrame],
  );

  const computedPulseFlash = useMemo(
    () => computeAwakeningPulseCurve(rawFrame, script.awakeningPulseFrame),
    [rawFrame, script.awakeningPulseFrame],
  );
  const resolvedAwakeningFlash = clamp01(
    awakeningFlash !== undefined ? Math.max(awakeningFlash, computedPulseFlash) : computedPulseFlash,
  );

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
    const awakeningBoost = resolvedAwakeningFlash > 0.65 ? 0.35 : 0;
    return Math.max(base, clashBoost, awakeningBoost);
  }, [
    biome.atmosphere.stormLightning,
    biome.seed,
    frameState.activeClashes,
    frameState.activeImpactFrame,
    rawFrame,
    resolvedAwakeningFlash,
    script.seed,
  ]);

  const worldFrameState = useStableWorldFrameState(rawFrame, safeFps, {
    subBass: envelopeSample.subBass,
    moodOverride: moodState.mood,
    fogSilhouetteIntensity: moodState.fogSilhouetteIntensity,
    lightningFlash: stormFlash,
    quality: script.qualityProfile ?? 'studio_laptop',
    cameraPos: frameState.cameraTarget.primaryPos,
  });

  const moodConfig = useMemo(
    () => resolveMoodConfig(moodState.mood, biome, moodState.fogSilhouetteIntensity),
    [biome, moodState.fogSilhouetteIntensity, moodState.mood],
  );
  const exposure = getCinemaToneMappingExposure(moodConfig, worldFrameState);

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

  const fighterDnaMap = useMemo(() => {
    const map: Record<string, CharacterDNA> = {};
    for (const entry of fighterEntries) {
      map[entry.id] = entry.dna;
    }
    return map;
  }, [fighterEntries]);

  const safeDynamicLights = useMemo(
    () => sanitizeDynamicLights(frameState.dynamicLights, HYGIENE_CONSTANTS.MAX_VFX_POINT_LIGHTS),
    [frameState.dynamicLights],
  );

  // Exclude active beamSplitEvent frames so Wave 2B AnimeEnergyBeam never overlaps BeamSliceSplitVfx
  const beamSplitActive =
    rawFrame >= script.beamSplitEvent.beamStartFrame &&
    rawFrame <= script.beamSplitEvent.beamEndFrame;
  const wave2bBeamVfx = useMemo(
    () =>
      beamSplitActive
        ? frameState.activeVfx.filter((v) => v.cue !== 'energy_beam')
        : frameState.activeVfx,
    [beamSplitActive, frameState.activeVfx],
  );

  // Resolve exact world transforms for Wave 3A set-piece VFX anchors
  const awakeningBeat = useMemo(
    () => script.beats.find((b) => b.move === 'grandmaster_awakening_rise'),
    [script.beats],
  );
  const awakeningCasterId =
    awakeningBeat?.attackerId ?? script.swordArrayWindow.casterId ?? script.fighters[0]?.id ?? '';
  const awakeningAnchor = resolveWorldTransform(
    awakeningCasterId,
    frameState,
    fighterDnaMap,
    rawFrame,
    safeFps,
  );
  const awakeningOrigin: Vec3Tuple = [awakeningAnchor.pos[0], 0, awakeningAnchor.pos[2]];
  const awakeningElement =
    awakeningBeat?.element ??
    frameState.actorStates[awakeningCasterId]?.element ??
    'frost_blue';

  const swordCaster = resolveWorldTransform(
    script.swordArrayWindow.casterId,
    frameState,
    fighterDnaMap,
    rawFrame,
    safeFps,
  );

  const mistSpeaker = resolveWorldTransform(
    script.breathMistWindow.speakerId,
    frameState,
    fighterDnaMap,
    rawFrame,
    safeFps,
  );

  const beamCaster = resolveWorldTransform(
    script.beamSplitEvent.casterId,
    frameState,
    fighterDnaMap,
    rawFrame,
    safeFps,
  );
  const beamSlicer = resolveWorldTransform(
    script.beamSplitEvent.slicerId,
    frameState,
    fighterDnaMap,
    rawFrame,
    safeFps,
  );

  const multiAttacker = resolveWorldTransform(
    script.delayedMultiSlashEvent.attackerId,
    frameState,
    fighterDnaMap,
    rawFrame,
    safeFps,
  );
  const multiTarget = resolveWorldTransform(
    script.delayedMultiSlashEvent.targetId,
    frameState,
    fighterDnaMap,
    rawFrame,
    safeFps,
  );

  const azureFillIntensity =
    moodState.azureOverlayAlpha > 0.01 ? moodState.azureOverlayAlpha * 0.42 : 0;

  return (
    <>
      <ToneMappingExposureSync exposure={exposure} />

      <EpicCameraDirector
        script={script}
        frameState={frameState}
        biome={biome}
        rawFrame={rawFrame}
        fps={safeFps}
      />

      {/* Memoized BiomeStage permanently mounted (foregroundFraming disabled) */}
      <MemoBiomeStage dna={biome} frameState={worldFrameState} />

      {/* Permanently mounted azure finale sky/ground rim fill directional light (zero shader recompile) */}
      <directionalLight
        position={[-4.2, 6.4, -5.2]}
        color="#4578cc"
        intensity={azureFillIntensity}
        castShadow={false}
      />

      {/* Dynamic pooled VFX point lights (max 6) */}
      <DynamicVfxLights
        lights={safeDynamicLights}
        maxLights={HYGIENE_CONSTANTS.MAX_VFX_POINT_LIGHTS}
      />

      {/* Persistent grounded battle scars & cooling craters */}
      <BattleScars
        scars={frameState.activeScars}
        vfxAnimTime={frameState.vfxAnimTime}
      />
      <CraterAndDebris
        scars={frameState.activeScars}
        rawFrame={frameState.rawFrame}
        fps={safeFps}
      />

      {/* Permanently mounted fighter rigs */}
      <group name="epic_combat_fighters">
        {fighterEntries.map(({id, dna}) => {
          const actorState = frameState.actorStates[id];
          if (!actorState) return null;
          const actorAwakeningFlash =
            id === awakeningCasterId ? resolvedAwakeningFlash : resolvedAwakeningFlash * 0.35;
          return (
            <CombatActorAdapter
              key={id}
              dna={dna}
              state={actorState}
              rawFrame={frameState.rawFrame}
              fps={safeFps}
              vfxAnimTime={frameState.vfxAnimTime}
              enableTrails
              celProfile={script.celProfile}
              mouthOverride={dialogueMouths?.[id]}
              awakeningFlash={actorAwakeningFlash}
            />
          );
        })}
      </group>

      {/* Permanently mounted Wave 2B 3D VFX pools */}
      <DashDustRings
        activeVfx={frameState.activeVfx}
        actorStates={frameState.actorStates}
        vfxAnimTime={frameState.vfxAnimTime}
        rawFrame={frameState.rawFrame}
        fps={safeFps}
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
        fps={safeFps}
      />
      <HitFlashAndSparks
        clashes={frameState.activeClashes}
        vfxAnimTime={frameState.vfxAnimTime}
        rawFrame={frameState.rawFrame}
        fps={safeFps}
      />
      <CelSmokeExplosion
        activeScars={frameState.activeScars}
        activeVfx={frameState.activeVfx}
        vfxAnimTime={frameState.vfxAnimTime}
        rawFrame={frameState.rawFrame}
      />
      <AnimeEnergyBeam
        activeVfx={wave2bBeamVfx}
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
        fps={safeFps}
      />

      {/* Permanently mounted Wave 3A sword-intent & cleave VFX pools */}
      <AwakeningPulseWave
        rawFrame={frameState.rawFrame}
        pulseFrame={script.awakeningPulseFrame}
        origin={awakeningOrigin}
        element={awakeningElement}
        vfxAnimTime={frameState.vfxAnimTime}
      />
      <FloatingSwordArray
        rawFrame={frameState.rawFrame}
        window={script.swordArrayWindow}
        casterPos={swordCaster.pos}
        casterRotY={swordCaster.rotY}
        vfxAnimTime={frameState.vfxAnimTime}
      />
      <BreathMistAndAura
        rawFrame={frameState.rawFrame}
        window={script.breathMistWindow}
        speakerPos={mistSpeaker.pos}
        speakerRotY={mistSpeaker.rotY}
        speakerScale={mistSpeaker.scale}
        vfxAnimTime={frameState.vfxAnimTime}
      />
      <BeamSliceSplitVfx
        rawFrame={frameState.rawFrame}
        event={script.beamSplitEvent}
        casterPos={beamCaster.pos}
        slicerPos={beamSlicer.pos}
        vfxAnimTime={frameState.vfxAnimTime}
      />
      <DelayedMultiSlashBurst
        rawFrame={frameState.rawFrame}
        event={script.delayedMultiSlashEvent}
        targetPos={multiTarget.pos}
        vfxAnimTime={frameState.vfxAnimTime}
        attackerPos={multiAttacker.pos}
        attackerRotY={multiAttacker.rotY}
      />
    </>
  );
};
