export type AuraExpression =
  | 'deadpan'
  | 'smirk'
  | 'closed_eyes_calm'
  | 'open_laugh'
  | 'shock'
  | 'talk_open'
  | 'talk_mid'
  | 'glowing_eye_glint'
  | 'sweat_panic'
  | 'smug_wink';

export type AuraAction =
  | 'Idle'
  | 'CasualWalk'
  | 'Sprint'
  | 'Stomp'
  | 'DapClap'
  | 'Kneel'
  | 'BlownBack'
  | 'Talk';

export type AuraCameraPreset =
  | 'backward_walk_dolly'
  | 'tight_deadpan_face'
  | 'towering_giant_low_angle'
  | 'over_shoulder_confrontation'
  | 'sky_beam_wide'
  | 'macro_earth_pullback';

export type AuraSkyActMode =
  | 'golden_sunset'
  | 'purple_eclipse'
  | 'crimson_apocalypse';

export type AuraRankTheme = 'gold_divine' | 'cyan_error' | 'crimson_calamity';

export interface AuraCharacterSpec {
  id: 'hero_white' | 'sidekick_black' | 'giant_titan' | string;
  name: string;
  glb: string; // relative to public/, e.g. 'assets/models/hero_white.glb'
  atlasPng: string; // relative to public/, e.g. 'assets/faces/hero_white_atlas.png'
  voiceProfile: string;
  edgeVoice?: string;
  edgeRate?: string;
  edgePitch?: string;
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
  eyeFlareColor?: string;
  trailColor?: string;
  showCrown?: boolean;
  showCape?: boolean;
  showCoin?: boolean;
}

export interface AuraCharacterBeatState {
  action?: AuraAction;
  expression?: AuraExpression;
  position?: [number, number, number];
  positionEnd?: [number, number, number];
  rotationY?: number;
  shadowVoid?: boolean;
  eyeFlare?: boolean;
  trail?: boolean;
  walkSpeedZ?: number; // linear forward/back drift per second inside shot
}

export interface AuraShot {
  id: string;
  startFrame: number;
  endFrame: number;
  cameraPreset: AuraCameraPreset;
  focusCharacter?: string;
  secondaryCharacter?: string;
  fov?: number;
  cameraOffset?: [number, number, number];
  lookAtOffset?: [number, number, number];
  shakeIntensity?: number;
  shakeStartFrame?: number;
  shakeDurationFrames?: number;
  characters: Record<string, AuraCharacterBeatState>;
  vfx?: {
    groundShatter?: boolean;
    infinityDome?: boolean;
    skyBeam?: boolean;
    shadowHands?: boolean;
    earthShockwave?: boolean;
    groundRuneText?: string;
  };
}

export interface AuraDialogueLine {
  id: string;
  characterId: string;
  speaker?: string;
  text: string; // Supports [UPPER]...[/UPPER] serif emphasis tags
  startSec: number;
  endSec?: number;
  actingTag?: string; // e.g. '[deadpan]', '[gasp_tremble]', '[smug_laugh]', '[booming_echo]'
  style?: 'normal' | 'italic' | 'cold';
}

export interface AuraSkyAct {
  startFrame: number;
  endFrame: number;
  mode: AuraSkyActMode;
  blendFrames?: number;
  showEclipseSun?: boolean;
  ashRain?: boolean;
}

export interface AuraMagicCircleSpec {
  id: string;
  startFrame: number;
  endFrame: number;
  position: [number, number, number];
  radius: number;
  color: 'cyan' | 'violet' | 'gold' | 'crimson';
  rings?: number;
  spinSpeed?: number;
  emissiveIntensity?: number;
}

export interface AuraRankCardSpec {
  startFrame: number;
  endFrame: number;
  title: string;
  rankLabel: string;
  subLabel?: string;
  theme: AuraRankTheme;
  position?: 'upper_mid' | 'lower_mid';
}

export interface AuraMangaImpactSpec {
  startFrame: number;
  durationFrames: number; // 2-4 frames
  hitStopFrames?: number; // ~4-5 frames (0.12-0.18s)
  accentColor?: 'cyan' | 'crimson' | 'gold';
  focalX?: number; // 0..1 screen normalized
  focalY?: number; // 0..1 screen normalized
}

export interface AuraSfxCue {
  file: string;
  atFrame: number;
  volume?: number;
}

export interface AuraLoopTitleCardSpec {
  startFrame: number;
  endFrame: number;
  label: string; // e.g. "— AURA I —"
  leadText: string; // e.g. "In this"
  heroWord: string; // e.g. "TOWN..."
}

export interface AuraEpisodeData {
  id: string;
  title: string;
  fps: 30;
  width: 1080;
  height: 1920;
  durationSec: number;
  dropFrame: number;
  bgmDropStartTimeSec?: number;
  bgmTrack?: string;
  bgmFallbackTrack?: string;
  bgmVolumeDb?: number;
  bgmMuteWindows?: Array<{startSec: number; endSec: number}>;
  chromaticPulseFrames?: number[];
  characters: AuraCharacterSpec[];
  skyActs?: AuraSkyAct[];
  magicCircles?: AuraMagicCircleSpec[];
  mangaImpacts?: AuraMangaImpactSpec[];
  rankCards?: AuraRankCardSpec[];
  shots: AuraShot[];
  dialogue: AuraDialogueLine[];
  sfxCues: AuraSfxCue[];
  loopTitleCard?: AuraLoopTitleCardSpec;
}
