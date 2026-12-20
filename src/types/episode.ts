export type VoiceProfile =
  | 'lead_male'
  | 'deep_villain'
  | 'rival_male'
  | 'lead_female'
  | 'system_narrator';

export type LegacyFfmpegProfile =
  | 'protagonist'
  | 'ancient_god'
  | 'system'
  | 'rival'
  | 'female_cultivator';

export type FfmpegProfile = VoiceProfile | LegacyFfmpegProfile;

export type RenderMode = '3d_stage' | 'video_clip' | 'parallax_image';

export type Action3D =
  | 'walk_forward'
  | 'confront_idle'
  | 'punch_strike'
  | 'turn_camera_orbit';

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
  edgeVoice?: string;
  voiceProfile?: VoiceProfile;
  ffmpegProfile?: FfmpegProfile;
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
  /** Hybrid Stage 1.5 scene router (defaults to 'parallax_image' when omitted) */
  renderMode?: RenderMode;
  /** Used in 'parallax_image' mode (or fallback plate) */
  imageFile?: string;
  visualPrompt?: string;
  cameraMotion?: CameraMotion;
  /** Used in 'video_clip' mode */
  videoFile?: string;
  videoMuted?: boolean;
  /** Used in '3d_stage' mode */
  modelGlb?: string;
  animationName?: string;
  action3d?: Action3D;
  cameraOrbit3d?: boolean;
  showRivalRig?: boolean;
  sceneAccent?: HudAccent;
  /** Shared dramatic effects */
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
    profile?: string;
    audioFile: string;
    startSec: number;
    durationSec: number;
  }>;
}
