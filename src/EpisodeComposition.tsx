import React, {useMemo} from 'react';
import {AbsoluteFill, Sequence, useVideoConfig} from 'remotion';
import {EpisodeAudioManifest, EpisodeData} from './types/episode';
import {ParallaxScene} from './components/ParallaxScene';
import {Scene3D} from './components/Scene3D';
import {VideoClipScene} from './components/VideoClipScene';
import {RpgHudBanner} from './components/RpgHudBanner';
import {AtmosphereOverlay} from './components/AtmosphereOverlay';
import {KineticCaptions} from './components/KineticCaptions';
import {AudioMixer} from './components/AudioMixer';
import {SafeAreaGuide} from './components/SafeAreaGuide';
import {VaultEndCardOverlay, VaultHudOverlay} from './components/VaultHudOverlay';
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

const resolveAsset = (path: string, resolvedPublicDir: string): string => {
  if (path.startsWith('http') || path.startsWith('data:')) {
    return path;
  }
  return `${resolvedPublicDir}/${path}`.replace(/\/+/g, '/');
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
      ? resolveAsset(audioManifest.masterAudioFile, resolvedPublicDir)
      : undefined;

  return (
    <AbsoluteFill style={{backgroundColor: THEME.colors.obsidianDeep}}>
      {episode.scenes.map((scene) => {
        const startFrame = Math.round(scene.startSec * fps);
        const endFrame = Math.round(scene.endSec * fps);
        const durationFrames = Math.max(1, endFrame - startFrame);
        const sceneDurationSec = scene.endSec - scene.startSec;

        const mode = scene.renderMode ?? 'parallax_image';
        const microBadge = scene.topMicroBadge ?? episode.topMicroBadge;

        const overlays = (
          <>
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
            {(microBadge || scene.callout) && (
              <VaultHudOverlay
                topMicroBadge={microBadge}
                callout={scene.callout}
                sceneDurationSec={sceneDurationSec}
              />
            )}
            <KineticCaptions
              words={audioManifest?.words}
              fallbackLines={scene.dialogue}
              sceneStartSec={scene.startSec}
              sceneDurationSec={sceneDurationSec}
              speakerNameById={speakerNameById}
            />
          </>
        );

        let sceneBody: React.ReactNode;
        if (mode === '3d_stage') {
          sceneBody = (
            <Scene3D
              modelGlb={scene.modelGlb}
              animationName={scene.animationName}
              action3d={scene.action3d}
              cameraOrbit3d={scene.cameraOrbit3d}
              showRivalRig={scene.showRivalRig}
              sceneAccent={scene.sceneAccent}
              durationInFrames={durationFrames}
              hitStopFrameOffset={scene.hitStopFrameOffset}
              vaultMode={scene.vaultMode}
              sceneStartSec={scene.startSec}
              cameraBeats={scene.cameraBeats}
              fluorescentFlickers={scene.fluorescentFlickers}
              clockGlitchAtFrame={scene.clockGlitchAtFrame}
              clockMode={scene.clockMode}
            >
              {overlays}
            </Scene3D>
          );
        } else if (mode === 'video_clip' && scene.videoFile) {
          sceneBody = (
            <VideoClipScene
              videoSrc={resolveAsset(scene.videoFile, resolvedPublicDir)}
              muted={scene.videoMuted ?? true}
              durationInFrames={durationFrames}
              hitStopFrameOffset={scene.hitStopFrameOffset}
            >
              {overlays}
            </VideoClipScene>
          );
        } else {
          const imageSrc = scene.imageFile
            ? resolveAsset(scene.imageFile, resolvedPublicDir)
            : '';
          sceneBody = (
            <ParallaxScene
              imageSrc={imageSrc}
              cameraMotion={scene.cameraMotion ?? 'ken_burns_in'}
              durationInFrames={durationFrames}
              hitStopFrameOffset={scene.hitStopFrameOffset}
            >
              {overlays}
            </ParallaxScene>
          );
        }

        return (
          <Sequence
            key={scene.id}
            from={startFrame}
            durationInFrames={durationFrames}
            name={scene.id}
          >
            {sceneBody}
          </Sequence>
        );
      })}

      {episode.endCard && <VaultEndCardOverlay endCard={episode.endCard} />}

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
