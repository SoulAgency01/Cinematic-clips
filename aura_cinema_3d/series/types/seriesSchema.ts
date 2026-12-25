import {BiomeCameraPresets, MoodPreset, QualityProfile} from '../../world/types';

export type CameraAnglePreset = keyof BiomeCameraPresets;

export interface SeriesActorPlacement {
  /** Character DNA id under aura_cinema_3d/characters/<id>.json. */
  characterId: string;
  position: [number, number, number];
  rotationY: number;
  /** Motion clip name from ChoreographyLibrary / MotionEngine. */
  clip: string;
  secondaryClip?: string;
  secondaryStartSec?: number;
  eye?: string;
  brow?: string;
  handPose?: string;
  lipsyncId?: string;
  speechStartSec?: number;
}

export interface SeriesDialogueCue {
  id: string;
  speakerId: string;
  text: string;
  emphasis?: string;
  emphasisColor?: string;
  startFrame: number;
  endFrame: number;
  audioSrc?: string;
  lipsyncJson?: string;
}

export type CombatEventKind =
  | 'slash_arc'
  | 'blade_clash'
  | 'hitstop'
  | 'shockwave'
  | 'aura_burst'
  | 'impact_flash'
  | 'camera_shake'
  | 'lightning_strike';

export interface SeriesCombatEvent {
  id: string;
  kind: CombatEventKind;
  frame: number;
  durationFrames?: number;
  /** World-space origin; keep within BiomeDNA.combatClearRadius for grounded clashes. */
  origin?: [number, number, number];
  colorHex?: string;
  intensity?: number;
  attackerId?: string;
  targetId?: string;
}

export interface SeriesShotCameraOverride {
  preset?: CameraAnglePreset;
  fromPos?: [number, number, number];
  toPos?: [number, number, number];
  fromLook?: [number, number, number];
  toLook?: [number, number, number];
  fov?: number;
  dutchDeg?: number;
  sway?: number;
}

export interface SeriesShot {
  id: string;
  startFrame: number;
  endFrame: number;
  /** Registered BiomeDNA id (e.g. 'grand_arena', 'arcane_academy', 'twilight_square'). */
  biomeId: string;
  /** Optional 1-line runtime mood swap overriding BiomeDNA.mood. */
  moodOverride?: MoodPreset;
  /** 0..1 mist silhouette reveal intensity. */
  fogSilhouetteIntensity?: number;
  camera: SeriesShotCameraOverride;
  actors: SeriesActorPlacement[];
  combatEvents?: SeriesCombatEvent[];
  dialogue?: SeriesDialogueCue[];
  tintHex?: string;
  notes?: string;
}

export interface SeriesArc {
  id: string;
  title: string;
  summary?: string;
  defaultBiomeId: string;
  defaultMood?: MoodPreset;
  shots: SeriesShot[];
}

export interface SeriesAudioConfig {
  masterAudioSrc?: string;
  musicStemSrc?: string;
  sfxStemSrc?: string;
  audioEnvelopeJson?: string;
  bassReactiveFromFrame?: number;
}

export interface SeriesEpisodeScript {
  seriesId: string;
  episodeId: string;
  episodeNumber: number;
  title: string;
  fps: number;
  width: number;
  height: number;
  durationFrames: number;
  qualityProfile: QualityProfile;
  /** Default biome used when an arc/shot omits an override. */
  biomeId: string;
  moodOverride?: MoodPreset;
  audio?: SeriesAudioConfig;
  cast: string[];
  arcs: SeriesArc[];
}
