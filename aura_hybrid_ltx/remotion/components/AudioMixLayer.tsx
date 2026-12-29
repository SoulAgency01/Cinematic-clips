import React from 'react';
import {Audio, Sequence, staticFile, useVideoConfig} from 'remotion';
import {getSilenceDropSec} from '../../editing/editManifestSchema';
import type {AudioStemCue, HybridAudioTrack, SilenceDropWindow} from '../../editing/editManifestSchema';

/**
 * Multi-stem Audio Mix Layer with frame-accurate BGM ducking under dialogue
 * and literal ZERO-volume cutouts across every 0.22s silenceDrop window.
 */

const isInSilenceDrop = (frame: number, fps: number, drops: SilenceDropWindow[]): boolean => {
  const t = frame / fps;
  for (const d of drops) {
    const dur = getSilenceDropSec(d);
    if (t >= d.startSec && t < d.startSec + dur) return true;
  }
  return false;
};

const renderStem = (cue: AudioStemCue, key: string, drops: SilenceDropWindow[], fps: number) => {
  if (!cue.assetReady || !cue.src) return null;
  const baseVol = cue.volume ?? 1.0;
  const from = Math.max(0, cue.startFrame ?? 0);
  const durationInFrames =
    cue.endFrame !== undefined ? Math.max(1, cue.endFrame - from) : undefined;

  const node = (
    <Audio
      src={staticFile(cue.src)}
      loop={cue.loop}
      volume={(localF) => {
        const absFrame = from + localF;
        return isInSilenceDrop(absFrame, fps, drops) ? 0 : baseVol;
      }}
    />
  );

  return durationInFrames ? (
    <Sequence key={key} from={from} durationInFrames={durationInFrames}>
      {node}
    </Sequence>
  ) : from > 0 ? (
    <Sequence key={key} from={from}>
      {node}
    </Sequence>
  ) : (
    <React.Fragment key={key}>{node}</React.Fragment>
  );
};

export interface AudioMixLayerProps {
  audio?: HybridAudioTrack;
  muteAudio?: boolean;
}

export const AudioMixLayer: React.FC<AudioMixLayerProps> = ({audio, muteAudio = false}) => {
  const {fps} = useVideoConfig();

  if (muteAudio || !audio) return null;

  // Preferred final delivery path: pre-mastered single track from finish_hybrid_edit.py
  if (audio.masterReady && audio.masterSrc) {
    return <Audio src={staticFile(audio.masterSrc)} volume={1.0} />;
  }

  const drops = audio.silenceDrops ?? [];
  const dialogue = audio.dialogue ?? [];
  const duckDb = audio.bgmDuckDb ?? -16;
  const duckGain = Math.pow(10, duckDb / 20);

  return (
    <>
      {audio.bgm && audio.bgm.assetReady && audio.bgm.src && (
        <Audio
          src={staticFile(audio.bgm.src)}
          loop={audio.bgm.loop ?? true}
          volume={(f) => {
            if (isInSilenceDrop(f, fps, drops)) return 0; // literal 0 silence drop
            const underDialogue = dialogue.some((d) => {
              const s = d.startFrame ?? 0;
              const e = d.endFrame ?? Number.MAX_SAFE_INTEGER;
              return f >= s && f <= e;
            });
            const base = audio.bgm?.volume ?? 0.5;
            return underDialogue ? base * duckGain : base;
          }}
        />
      )}

      {dialogue.map((cue, idx) => renderStem(cue, `dlg-${idx}`, drops, fps))}
      {(audio.ltxSfx ?? []).map((cue, idx) => renderStem(cue, `ltx-${idx}`, drops, fps))}
      {(audio.sfxCues ?? []).map((cue, idx) => renderStem(cue, `sfx-${idx}`, drops, fps))}
    </>
  );
};
