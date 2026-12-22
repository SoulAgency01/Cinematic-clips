export type AuraCinemaClipKind = 'video' | 'image';

export type AuraCinemaRankTheme = 'gold_divine' | 'cyan_error' | 'crimson_calamity';

export interface AuraCinemaTitleCard {
  startFrame: number;
  endFrame: number;
  label: string;
  leadText: string;
  heroWord: string;
}

export interface AuraCinemaBassDrop {
  id: string;
  frame: number;
  sec: number;
  shakeIntensity: number;
  flashFrames: number;
  hitStopFrames?: number;
  groundGlowPulse?: boolean;
}

export interface AuraCinemaMuteWindow {
  id: string;
  startSec: number;
  endSec: number;
}

export interface AuraCinemaClip {
  id: string;
  file: string;
  kind: AuraCinemaClipKind;
  genDurationSec: number;
  primaryTool: string;
  fallback1: string;
  fallback2: string;
  shots: string[];
}

export interface AuraCinemaShot {
  id: string;
  clipId: string;
  kind: AuraCinemaClipKind;
  startSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
  clipTrimStartSec?: number;
  clipTrimEndSec?: number;
  cameraNote?: string;
  description?: string;
  hideCaption?: boolean;
  groundGlowPulse?: boolean;
  hitStopFrames?: number;
  shake?: boolean | number;
  flash?: boolean | number;
}

export interface AuraCinemaCaption {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  style?: 'normal' | 'italic';
  speaker?: string;
}

export interface AuraCinemaVoiceLine {
  id: string;
  file: string;
  speaker: string;
  actingTag: string;
  text: string;
  startSec: number;
  endSec: number;
}

export interface AuraCinemaSfxCue {
  id: string;
  type: string;
  atSec: number;
  volume: number;
}

export interface AuraCinemaRankCard {
  startFrame: number;
  endFrame: number;
  title: string;
  rankLabel: string;
  subLabel?: string;
  theme: AuraCinemaRankTheme;
  position?: 'upper_mid' | 'lower_mid';
}

export interface AuraCinemaBlueprint {
  projectId: string;
  title: string;
  fps: number;
  width: number;
  height: number;
  durationSec: number;
  durationFrames: number;
  referenceVideo?: string;
  bgmTrack?: string;
  audioMaster?: string;
  titleCard?: AuraCinemaTitleCard;
  bassDrops: AuraCinemaBassDrop[];
  muteWindows: AuraCinemaMuteWindow[];
  clips: AuraCinemaClip[];
  shots: AuraCinemaShot[];
  captions: AuraCinemaCaption[];
  voiceLines: AuraCinemaVoiceLine[];
  sfxCues: AuraCinemaSfxCue[];
  rankCards?: AuraCinemaRankCard[];
}

export type AuraCinemaCompositionProps = {
  blueprint: AuraCinemaBlueprint;
  projectId?: string;
  availableMedia?: Record<string, string>;
  audioSrc?: string;
  showSafeArea?: boolean;
  muteAudio?: boolean;
};
