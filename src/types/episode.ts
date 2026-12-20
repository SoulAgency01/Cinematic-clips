export type VoiceProfile =
  | 'lead_male'
  | 'deep_villain'
  | 'rival_male'
  | 'lead_female'
  | 'system_narrator'
  | 'kael'
  | 'prisoner'
  | 'kael_radio'
  | 'kael_clone_live';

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

export type VaultCameraPreset =
  | 'over_shoulder_kael'
  | 'over_shoulder_prisoner'
  | 'close_face_kael'
  | 'close_face_prisoner'
  | 'wide_vault_dutch'
  | 'clock_closeup'
  | 'wrist_tally_closeup'
  | 'under_table_reveal'
  | 'blast_door_thermal'
  | 'door_breach_smoke';

export type VaultGesture =
  | 'seated_idle'
  | 'reach_holster'
  | 'slam_table'
  | 'lean_forward_calm'
  | 'check_wrist_shock'
  | 'duck_under_table'
  | 'touch_earpiece_dread'
  | 'dark_coat_swap'
  | 'raise_weapon'
  | 'clone_step_through_smoke';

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

export type CaptionColorTag = 'gold' | 'cyan' | 'crimson' | 'normal';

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

export interface VaultCalloutSpec {
  type: 'wrist_tally' | 'table_note' | 'thermal_scanner' | 'radio_waveform' | 'clock_override';
  title: string;
  body: string;
  accent: HudAccent;
  startSec?: number; // relative to scene start (default 0)
  endSec?: number;   // relative to scene start (default scene duration)
}

export interface VaultCameraBeat {
  atSec: number; // relative to scene start
  preset: VaultCameraPreset;
  dolly?: boolean; // smooth drift during beat
  kaelGesture?: VaultGesture;
  prisonerGesture?: VaultGesture;
  showClone?: boolean;
  thermalActive?: boolean;
  doorOpen?: number; // 0..1 target blast door openness
  redStrobe?: boolean;
}

export interface TimeWindow {
  startSec: number; // absolute episode seconds
  endSec: number;   // absolute episode seconds
}

export interface SfxTrigger {
  file: string;
  atSec: number; // offset relative to scene start
  volume?: number; // 0..1 linear gain
}

export interface DialogueLine {
  id: string;
  characterId: string;
  text: string; // supports [gold], [cyan], and [crimson] inline markup
  startOffsetSec: number; // relative to scene start
  durationSec?: number;
  emphasis?: 'normal' | 'intense' | 'whisper';
}

export interface EndCardSpec {
  startSec: number; // absolute episode time to smash cut to black + title card
  title: string;
  subtitle?: string;
  accent?: HudAccent;
}

export interface EpisodeScene {
  id: string;
  startSec: number;
  endSec: number;
  /** Hybrid scene router (defaults to 'parallax_image') */
  renderMode?: RenderMode;
  /** Stage 2 noir-thriller vault mode inside Scene3D */
  vaultMode?: boolean;
  /** Used in 'parallax_image' mode */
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
  /** Vault 45 beat-synced camera & lighting cues */
  cameraBeats?: VaultCameraBeat[];
  fluorescentFlickers?: TimeWindow[]; // absolute episode times when ceiling light dies/flickers
  clockGlitchAtFrame?: number; // e.g., 1020 for Ep 3 -> glitch from 00:00 to cyan 00:46
  clockMode?: 'countdown_45' | 'glitch_to_46';
  callout?: VaultCalloutSpec;
  topMicroBadge?: string;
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
  /** Explicit exact episode duration in seconds (optional; otherwise max scene endSec) */
  durationSec?: number;
  bgmTrack?: string;
  bgmVolumeDb?: number;
  /** Absolute episode windows where BGM drops dead silent before horror reveals */
  bgmMuteWindows?: TimeWindow[];
  topMicroBadge?: string;
  endCard?: EndCardSpec;
  characters: EpisodeCharacter[];
  scenes: EpisodeScene[];
}

export interface WordTimestamp {
  text: string;
  startMs: number;
  endMs: number;
  lineId?: string;
  characterId?: string;
  colorTag?: CaptionColorTag;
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
