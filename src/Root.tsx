import React from 'react';
import {Composition, staticFile} from 'remotion';
import {EpisodeComposition, EpisodeCompositionProps} from './EpisodeComposition';
import ep01EpisodeJson from '../episodes/ep01_loop14/episode.json';
import {EpisodeAudioManifest, EpisodeData} from './types/episode';

const defaultEpisode = ep01EpisodeJson as EpisodeData;

export const computeDurationFrames = (episode: EpisodeData): number => {
  const maxSceneEnd = episode.scenes.reduce((acc, s) => Math.max(acc, s.endSec), 0);
  const totalSec = episode.durationSec ?? (maxSceneEnd > 0 ? maxSceneEnd : 45);
  return Math.max(30, Math.round(totalSec * episode.fps));
};

export const RemotionRoot: React.FC = () => {
  const defaultProps: EpisodeCompositionProps = {
    episode: defaultEpisode,
    publicDir: `episodes/${defaultEpisode.id}`,
    showSafeArea: false, // Clean production output by default (no red debug overlays!)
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
    </>
  );
};
