export {AuraCinemaComposition} from './AuraCinemaComposition';
export {AuraCinemaCaptions} from './AuraCinemaCaptions';
export {AuraCinemaPlaceholder} from './AuraCinemaPlaceholder';
export type {
  AuraCinemaBassDrop,
  AuraCinemaBlueprint,
  AuraCinemaCaption,
  AuraCinemaClip,
  AuraCinemaClipKind,
  AuraCinemaCompositionProps,
  AuraCinemaMuteWindow,
  AuraCinemaRankCard,
  AuraCinemaRankTheme,
  AuraCinemaSfxCue,
  AuraCinemaShot,
  AuraCinemaTitleCard,
  AuraCinemaVoiceLine,
} from './types';

import type {AuraCinemaBlueprint} from './types';

/**
 * Built-in minimal fallback blueprint so `Root.tsx` never races against
 * external blueprint.json generation during parallel development.
 * Live renders pass the full `blueprint.json` via `--props=`.
 */
export const FALLBACK_AURA_CINEMA_BLUEPRINT: AuraCinemaBlueprint = {
  projectId: 'aura_v_20s',
  title: 'Aura V — 20s Parity Recreation',
  fps: 30,
  width: 1080,
  height: 1920,
  durationSec: 20.3,
  durationFrames: 609,
  titleCard: {
    startFrame: 0,
    endFrame: 52,
    label: '— AURA V —',
    leadText: 'In this',
    heroWord: 'TOWN...',
  },
  bassDrops: [
    {
      id: 'drop_01',
      frame: 129,
      sec: 4.3,
      shakeIntensity: 20,
      flashFrames: 2,
      hitStopFrames: 3,
      groundGlowPulse: true,
    },
    {
      id: 'drop_02',
      frame: 348,
      sec: 11.6,
      shakeIntensity: 24,
      flashFrames: 2,
      hitStopFrames: 3,
      groundGlowPulse: false,
    },
  ],
  muteWindows: [],
  clips: [
    {
      id: 'C01',
      file: 'C01.mp4',
      kind: 'video',
      genDurationSec: 5,
      primaryTool: 'video_gen',
      fallback1: 'kling',
      fallback2: 'hailuo',
      shots: ['S01'],
    },
    {
      id: 'M01',
      file: 'M01.png',
      kind: 'image',
      genDurationSec: 0,
      primaryTool: 'image_gen',
      fallback1: 'flux',
      fallback2: 'midjourney',
      shots: ['S11'],
    },
  ],
  shots: [
    {
      id: 'S01',
      clipId: 'C01',
      kind: 'video',
      startSec: 0,
      endSec: 4.3,
      startFrame: 0,
      endFrame: 129,
      clipTrimStartSec: 0,
      clipTrimEndSec: 4.3,
      cameraNote: 'Fallback placeholder — pass live blueprint.json via --props=',
      hideCaption: true,
    },
    {
      id: 'S05',
      clipId: 'C01',
      kind: 'video',
      startSec: 4.3,
      endSec: 11.6,
      startFrame: 129,
      endFrame: 348,
      clipTrimStartSec: 0,
      clipTrimEndSec: 7.3,
      cameraNote: 'Fallback Bass Drop #1 ground glow preview',
      groundGlowPulse: true,
      flash: 2,
    },
    {
      id: 'S11',
      clipId: 'M01',
      kind: 'image',
      startSec: 11.6,
      endSec: 20.3,
      startFrame: 348,
      endFrame: 609,
      cameraNote: 'Fallback M01 keyframe hit-stop flash preview',
      hitStopFrames: 2,
      shake: 14,
      flash: 2,
    },
  ],
  captions: [
    {
      id: 'cap_01',
      startSec: 4.3,
      endSec: 11.6,
      text: 'Wait until you see the [UPPER]FULL[/UPPER] sequence.',
      style: 'normal',
    },
    {
      id: 'cap_02',
      startSec: 11.6,
      endSec: 20.3,
      text: 'Load live [UPPER]BLUEPRINT.JSON[/UPPER] via render_parity_20s.ps1.',
      style: 'italic',
    },
  ],
  voiceLines: [],
  sfxCues: [],
  rankCards: [],
};
