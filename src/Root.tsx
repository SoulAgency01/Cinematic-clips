import React from 'react';
import {Composition, staticFile} from 'remotion';
import {EpisodeComposition, EpisodeCompositionProps} from './EpisodeComposition';
import {AuraComposition, AuraCompositionProps} from './aura/AuraComposition';
import {AuraEpisodeData} from './aura/types';
import ep01EpisodeJson from '../episodes/ep01_loop14/episode.json';
import defaultAuraJson from '../episodes/aura_clip01_test/episode.json';
import {EpisodeAudioManifest, EpisodeData} from './types/episode';
import {
  AuraCinemaBlueprint,
  AuraCinemaComposition,
  AuraCinemaCompositionProps,
  FALLBACK_AURA_CINEMA_BLUEPRINT,
} from './AuraCinema';
import {Aura3DTestComp} from '../aura_cinema_3d/Aura3DTestComp';
import {Wave2AWorldShowcase} from '../aura_cinema_3d/projects/wave2a_showcase/Wave2AWorldShowcase';
import {BiomeTurntablePreview} from '../aura_cinema_3d/world/BiomeStudio';
import {Wave2BCombatShowcase} from '../aura_cinema_3d/projects/wave2b_combat_showcase/Wave2BCombatShowcase';
import {CombatMovePreview} from '../aura_cinema_3d/combat/CombatStudio';
import type {CombatMovePreviewProps} from '../aura_cinema_3d/combat/types';
import {Wave3BEpic45s} from '../aura_cinema_3d/projects/wave3b_sword_grandmaster/Wave3BEpic45s';
import {Wave4AEverydayStory20s} from '../aura_cinema_3d/projects/wave4a_everyday_story/Wave4AEverydayStory20s';
import {Wave4BPremiumStory20s} from '../aura_cinema_3d/projects/wave4b_premium_story/Wave4BPremiumStory20s';
import {DemonKingDad152s} from '../aura_cinema_3d/projects/demon_king_dad/DemonKingDad152s';
import {Wave5CinemaProof12s} from '../aura_cinema_3d/projects/wave5_cinema_proof/Wave5CinemaProof12s';
import {FrictionZeroEp01} from '../aura_cinema_3d/projects/friction_zero/ep01/FrictionZeroEp01';
import {
  DEFAULT_HYBRID_EDIT_MANIFEST,
  HybridEditManifest,
  HybridLtxTemplate,
  HybridLtxTemplateProps,
} from '../aura_hybrid_ltx/remotion/HybridLtxTemplate';
import smokeTestManifestJson from '../aura_hybrid_ltx/editing/smoke_test_manifest.json';

const hybridSmokeManifest = smokeTestManifestJson as HybridEditManifest;

const CombatMovePreviewEntry: React.FC<Partial<CombatMovePreviewProps>> = (props) => (
  <CombatMovePreview
    move={props.move ?? 'sword_m1_4hit'}
    weapon={props.weapon}
    element={props.element}
    impactStyle={props.impactStyle}
    biomeId={props.biomeId}
    characterId={props.characterId}
    qualityProfile={props.qualityProfile}
  />
);

const defaultEpisode = ep01EpisodeJson as EpisodeData;
const defaultAuraEpisode = defaultAuraJson as unknown as AuraEpisodeData;

export const computeAuraCinemaDurationFrames = (blueprint: AuraCinemaBlueprint): number => {
  if (blueprint.durationFrames && blueprint.durationFrames > 0) {
    return Math.round(blueprint.durationFrames);
  }
  const maxShotEnd = blueprint.shots.reduce((acc, s) => Math.max(acc, s.endFrame), 0);
  return Math.max(30, Math.round(blueprint.durationSec * blueprint.fps) || maxShotEnd);
};

export const computeDurationFrames = (episode: EpisodeData): number => {
  const maxSceneEnd = episode.scenes.reduce((acc, s) => Math.max(acc, s.endSec), 0);
  const totalSec = episode.durationSec ?? (maxSceneEnd > 0 ? maxSceneEnd : 45);
  return Math.max(30, Math.round(totalSec * episode.fps));
};

export const computeAuraDurationFrames = (episode: AuraEpisodeData): number => {
  const maxShotEnd = episode.shots.reduce((acc, s) => Math.max(acc, s.endFrame), 0);
  return Math.max(30, Math.round(episode.durationSec * episode.fps) || maxShotEnd);
};

export const RemotionRoot: React.FC = () => {
  const defaultProps: EpisodeCompositionProps = {
    episode: defaultEpisode,
    publicDir: `episodes/${defaultEpisode.id}`,
    showSafeArea: false, // Clean production output by default (no red debug overlays!)
    muteAudio: false,
  };

  const defaultAuraProps: AuraCompositionProps = {
    episode: defaultAuraEpisode,
    audioSrc: `episodes/${defaultAuraEpisode.id}/audio/master.wav`,
    showSafeArea: false,
    muteAudio: false,
  };

  const defaultAuraCinemaProps: AuraCinemaCompositionProps = {
    blueprint: FALLBACK_AURA_CINEMA_BLUEPRINT,
    projectId: FALLBACK_AURA_CINEMA_BLUEPRINT.projectId,
    availableMedia: {},
    showSafeArea: false,
    muteAudio: false,
  };

  return (
    <>
      <Composition
        id="EpisodeComposition"
        component={EpisodeComposition}
        durationInFrames={computeDurationFrames(defaultEpisode)}
        fps={defaultEpisode.fps}
        width={defaultEpisode.width}
        height={defaultEpisode.height}
        defaultProps={defaultProps}
        calculateMetadata={async ({props}) => {
          const typedProps = props as EpisodeCompositionProps;
          const ep = typedProps.episode ?? defaultEpisode;
          const pubDir = typedProps.publicDir ?? `episodes/${ep.id}`;
          let audioManifest = typedProps.audioManifest;

          // Load generated audio/manifest.json dynamically from public/ if not provided in inputProps
          if (!audioManifest) {
            try {
              const res = await fetch(staticFile(`${pubDir}/audio/manifest.json`));
              if (res.ok) {
                audioManifest = (await res.json()) as EpisodeAudioManifest;
              }
            } catch {
              // Silent fallback when audio manifest hasn't been generated yet
            }
          }

          return {
            durationInFrames: computeDurationFrames(ep),
            fps: ep.fps,
            width: ep.width,
            height: ep.height,
            props: {
              ...typedProps,
              episode: ep,
              publicDir: pubDir,
              audioManifest,
              showSafeArea: typedProps.showSafeArea ?? false,
            },
          };
        }}
      />

      <Composition
        id="AuraComposition"
        component={AuraComposition}
        durationInFrames={computeAuraDurationFrames(defaultAuraEpisode)}
        fps={defaultAuraEpisode.fps}
        width={defaultAuraEpisode.width}
        height={defaultAuraEpisode.height}
        defaultProps={defaultAuraProps}
        calculateMetadata={async ({props}) => {
          const typed = props as AuraCompositionProps;
          const ep = typed.episode ?? defaultAuraEpisode;
          return {
            durationInFrames: computeAuraDurationFrames(ep),
            fps: ep.fps,
            width: ep.width,
            height: ep.height,
            props: {
              ...typed,
              episode: ep,
              audioSrc: typed.audioSrc ?? `episodes/${ep.id}/audio/master.wav`,
              showSafeArea: typed.showSafeArea ?? false,
              muteAudio: typed.muteAudio ?? false,
            },
          };
        }}
      />

      <Composition
        id="AuraCinemaComposition"
        component={AuraCinemaComposition}
        durationInFrames={computeAuraCinemaDurationFrames(FALLBACK_AURA_CINEMA_BLUEPRINT)}
        fps={FALLBACK_AURA_CINEMA_BLUEPRINT.fps}
        width={FALLBACK_AURA_CINEMA_BLUEPRINT.width}
        height={FALLBACK_AURA_CINEMA_BLUEPRINT.height}
        defaultProps={defaultAuraCinemaProps}
        calculateMetadata={async ({props}) => {
          const typed = props as AuraCinemaCompositionProps;
          const bp = typed.blueprint ?? FALLBACK_AURA_CINEMA_BLUEPRINT;
          return {
            durationInFrames: computeAuraCinemaDurationFrames(bp),
            fps: bp.fps,
            width: bp.width,
            height: bp.height,
            props: {
              ...typed,
              blueprint: bp,
              projectId: typed.projectId ?? bp.projectId,
              availableMedia: typed.availableMedia ?? {},
              showSafeArea: typed.showSafeArea ?? false,
              muteAudio: typed.muteAudio ?? false,
            },
          };
        }}
      />

      <Composition
        id="Aura3DTestComp"
        component={Aura3DTestComp}
        durationInFrames={405}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{debugKingHandZoom: false}}
      />

      <Composition
        id="Wave2AWorldShowcase"
        component={Wave2AWorldShowcase}
        durationInFrames={360}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{quality: 'studio_laptop' as const, debugKingHandZoom: false}}
      />

      <Composition
        id="BiomeTurntablePreview"
        component={BiomeTurntablePreview}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{biomeId: 'grand_arena', quality: 'studio_laptop' as const}}
      />

      <Composition
        id="Wave2BCombatShowcase"
        component={Wave2BCombatShowcase}
        durationInFrames={420}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          qualityProfile: 'studio_laptop' as const,
          debugZoomTarget: 'none' as const,
          muteAudio: false,
        }}
      />

      <Composition
        id="CombatMovePreview"
        component={CombatMovePreviewEntry}
        durationInFrames={90}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          move: 'sword_m1_4hit' as const,
          weapon: 'katana_azure' as const,
          element: 'lightning_cyan' as const,
          impactStyle: 'electric_cyan_void' as const,
          biomeId: 'grand_arena',
          characterId: 'renn',
          qualityProfile: 'studio_laptop' as const,
        }}
      />

      <Composition
        id="Wave3BEpic45s"
        component={Wave3BEpic45s}
        durationInFrames={1350}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          qualityProfile: 'studio_laptop' as const,
          muteAudio: false,
        }}
      />

      <Composition
        id="Wave4AEverydayStory20s"
        component={Wave4AEverydayStory20s}
        durationInFrames={600}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          qualityProfile: 'studio_laptop' as const,
          muteAudio: false,
        }}
      />

      <Composition
        id="Wave4BPremiumStory20s"
        component={Wave4BPremiumStory20s}
        durationInFrames={600}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          qualityProfile: 'studio_laptop' as const,
          muteAudio: false,
        }}
      />

      <Composition
        id="DemonKingDad152s"
        component={DemonKingDad152s}
        durationInFrames={4555}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          qualityProfile: 'studio_laptop' as const,
          muteAudio: false,
        }}
      />

      <Composition
        id="Wave5CinemaProof12s"
        component={Wave5CinemaProof12s}
        durationInFrames={360}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          qualityProfile: 'studio_laptop' as const,
          muteAudio: false,
        }}
      />

      <Composition
        id="FrictionZeroEp01"
        component={FrictionZeroEp01}
        durationInFrames={3360}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          qualityProfile: 'studio_laptop' as const,
          muteAudio: false,
        }}
      />

      <Composition
        id="HybridLtxTemplate"
        component={HybridLtxTemplate}
        durationInFrames={DEFAULT_HYBRID_EDIT_MANIFEST.durationFrames}
        fps={DEFAULT_HYBRID_EDIT_MANIFEST.fps}
        width={DEFAULT_HYBRID_EDIT_MANIFEST.width}
        height={DEFAULT_HYBRID_EDIT_MANIFEST.height}
        defaultProps={{
          manifest: DEFAULT_HYBRID_EDIT_MANIFEST,
          muteAudio: false,
        }}
        calculateMetadata={({props}) => {
          const typed = props as HybridLtxTemplateProps;
          const m = typed.manifest ?? DEFAULT_HYBRID_EDIT_MANIFEST;
          return {
            durationInFrames: Math.max(30, Math.round(m.durationFrames)),
            fps: m.fps,
            width: m.width,
            height: m.height,
            props: {
              ...typed,
              manifest: m,
              muteAudio: typed.muteAudio ?? false,
            },
          };
        }}
      />

      <Composition
        id="HybridEditSmokeTest"
        component={HybridLtxTemplate}
        durationInFrames={hybridSmokeManifest.durationFrames}
        fps={hybridSmokeManifest.fps}
        width={hybridSmokeManifest.width}
        height={hybridSmokeManifest.height}
        defaultProps={{
          manifest: hybridSmokeManifest,
          muteAudio: false,
        }}
        calculateMetadata={({props}) => {
          const typed = props as HybridLtxTemplateProps;
          const m = typed.manifest ?? hybridSmokeManifest;
          return {
            durationInFrames: Math.max(30, Math.round(m.durationFrames)),
            fps: m.fps,
            width: m.width,
            height: m.height,
            props: {
              ...typed,
              manifest: m,
              muteAudio: typed.muteAudio ?? false,
            },
          };
        }}
      />
    </>
  );
};
