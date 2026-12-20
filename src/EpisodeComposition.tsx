import React, {useMemo} from 'react';
import {AbsoluteFill, Sequence, useVideoConfig} from 'remotion';
import {EpisodeAudioManifest, EpisodeData} from './types/episode';
import {ParallaxScene} from './components/ParallaxScene';
import {RpgHudBanner} from './components/RpgHudBanner';
import {AtmosphereOverlay} from './components/AtmosphereOverlay';
import {KineticCaptions} from './components/KineticCaptions';
import {AudioMixer} from './components/AudioMixer';
import {SafeAreaGuide} from './components/SafeAreaGuide';
import {THEME} from './theme';

export type EpisodeCompositionProps = {
  episode: EpisodeData;
  audioManifest?: EpisodeAudioManifest;
  /** Public-relative directory holding visuals/ and audio/ for this episode */
  publicDir?: string;
  showSafeArea?: boolean;
  /** Disable <Audio> during silent still-frame QA renders */
  muteAudio?: boolean;
};

export const EpisodeComposition: React.FC<EpisodeCompositionProps> = ({
  episode,
  audioManifest,
  publicDir,
  showSafeArea = false,
  muteAudio = false,
}) => {
  const {fps} = useVideoConfig();

  const resolvedPublicDir = publicDir ?? `episodes/${episode.id}`;

  const speakerNameById = useMemo(() => {
    const map: Record<string, string> = {};
    episode.characters.forEach((c) => {
      map[c.id] = c.name;
    });
    return map;
  }, [episode.characters]);

  const masterAudioSrc =
    !muteAudio && audioManifest?.masterAudioFile
      ? `${resolvedPublicDir}/${audioManifest.masterAudioFile}`.replace(/\/+/g, '/')
      : undefined;

  return (
    <AbsoluteFill style={{backgroundColor: THEME.colors.obsidianDeep}}>
      {episode.scenes.map((scene) => {
        const startFrame = Math.round(scene.startSec * fps);
        const endFrame = Math.round(scene.endSec * fps);
        const durationFrames = Math.max(1, endFrame - startFrame);
        const sceneDurationSec = scene.endSec - scene.startSec;

        const imageSrc = scene.imageFile.startsWith('http') || scene.imageFile.startsWith('data:')
          ? scene.imageFile
          : `${resolvedPublicDir}/${scene.imageFile}`.replace(/\/+/g, '/');

        return (
          <Sequence
            key={scene.id}
            from={startFrame}
            durationInFrames={durationFrames}
            name={scene.id}
          >
            <ParallaxScene
              imageSrc={imageSrc}
              cameraMotion={scene.cameraMotion}
              durationInFrames={durationFrames}
              hitStopFrameOffset={scene.hitStopFrameOffset}
            >
              <AtmosphereOverlay
                mode={scene.atmosphere}
                durationInFrames={durationFrames}
              />

              {scene.hudBanner && (
                <RpgHudBanner
                  banner={scene.hudBanner}
                  sceneDurationFrames={durationFrames}
                />
              )}

              <KineticCaptions
                words={audioManifest?.words}
                fallbackLines={scene.dialogue}
                sceneStartSec={scene.startSec}
                sceneDurationSec={sceneDurationSec}
                speakerNameById={speakerNameById}
              />
            </ParallaxScene>
          </Sequence>
        );
      })}

      {!muteAudio && (
        <AudioMixer
          masterAudioSrc={masterAudioSrc}
          scenes={episode.scenes}
          bgmTrack={episode.bgmTrack}
          bgmVolumeDb={episode.bgmVolumeDb}
        />
      )}

      <SafeAreaGuide visible={showSafeArea} />
    </AbsoluteFill>
  );
};
