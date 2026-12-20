export type FfmpegProfile =
  | 'protagonist'
  | 'ancient_god'
  | 'system'
  | 'rival'
  | 'female_cultivator';

export type CameraMotion =
  | 'ken_burns_in'
  | 'ken_burns_out'
  | 'pan_left'
  | 'pan_right'
  | 'impact_shake';

export type AtmosphereMode =
  | 'normal'
  | 'time_stop'
  | 'tribulation_gold'
  | 'blood_qi';

export type HudAccent = 'gold' | 'cyan' | 'crimson';

export interface EpisodeCharacter {
  id: string;
  name: string;
  role: string;
  edgeVoice: string;
  ffmpegProfile: FfmpegProfile;
  edgeRate?: string;
  edgePitch?: string;
}

export interface HudBannerSpec {
  label: string;
  title: string;
  subtitle: string;
  accent: HudAccent;
  delaySec?: number;
}

export interface SfxTrigger {
  file: string;
  atSec: number; // offset relative to scene start
  volume?: number; // 0..1 linear gain
}

export interface DialogueLine {
  id: string;
  characterId: string;
  text: string; // supports [gold]...[/gold] and [cyan]...[/cyan] inline markup
  startOffsetSec: number; // relative to scene start
  durationSec?: number;
  emphasis?: 'normal' | 'intense' | 'whisper';
}

export interface EpisodeScene {
  id: string;
  startSec: number;
  endSec: number;
  imageFile: string;
  visualPrompt: string;
  cameraMotion: CameraMotion;
  hitStopFrameOffset?: number;
  atmosphere: AtmosphereMode;
  hudBanner?: HudBannerSpec;
  sfxTriggers: SfxTrigger[];
  dialogue: DialogueLine[];
}

export interface EpisodeData {
  id: string;
  title: string;
  fps: 30;
  width: 1080;
  height: 1920;
  bgmTrack?: string;
  bgmVolumeDb?: number;
  characters: EpisodeCharacter[];
  scenes: EpisodeScene[];
}

export interface WordTimestamp {
  text: string;
  startMs: number;
  endMs: number;
  lineId?: string;
  characterId?: string;
  colorTag?: 'gold' | 'cyan' | 'normal';
}

export interface EpisodeAudioManifest {
  episodeId: string;
  masterAudioFile?: string;
  words: WordTimestamp[];
  lines: Array<{
    lineId: string;
    characterId: string;
    audioFile: string;
    startSec: number;
    durationSec: number;
  }>;
}
