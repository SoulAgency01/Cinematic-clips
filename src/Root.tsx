import React from 'react';
import {Composition, staticFile} from 'remotion';
import {EpisodeComposition, EpisodeCompositionProps} from './EpisodeComposition';
import ep00EpisodeJson from '../episodes/ep00_test/episode.json';
import {EpisodeAudioManifest, EpisodeData} from './types/episode';

const defaultEpisode = ep00EpisodeJson as EpisodeData;

const computeDurationFrames = (episode: EpisodeData): number => {
  const maxEnd = episode.scenes.reduce((acc, s) => Math.max(acc, s.endSec), 10);
  return Math.max(30, Math.round(maxEnd * episode.fps));
};

export const RemotionRoot: React.FC = () => {
  const defaultProps: EpisodeCompositionProps = {
    episode: defaultEpisode,
    publicDir: `episodes/${defaultEpisode.id}`,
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

          // Attempt to load generated audio/manifest.json from public/ if not supplied via inputProps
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
              ...props,
              episode: ep,
              publicDir: pubDir,
              audioManifest,
            },
          };
        }}
      />
    </>
  );
};
