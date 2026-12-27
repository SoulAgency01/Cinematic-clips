import type React from 'react';
import type {BrowMode, EyeMode, MouthCue} from '../../engine/FaceDecalSystem';
import type {ActorPose} from '../../engine/ChoreographyLibrary';

export type ActId =
  | 'act1'
  | 'act2'
  | 'act3'
  | 'act4'
  | 'act5'
  | 'act6'
  | 'act7'
  | 'act8'
  | 'act9'
  | 'act10';

export type DkdBiomeKey =
  | 'town_square_night'
  | 'wanted_poster_wall'
  | 'burning_village_flashback'
  | 'space_moon_barn'
  | 'mountain_cottage_exterior'
  | 'lucas_bedroom_interior'
  | 'cottage_dining_interior'
  | 'academy_plaza_statue'
  | 'academy_exam_arena';

export type DkdSpeakerId = 'narrator' | 'varreth' | 'lucas' | 'lucian';

export interface DkdDialogueCue {
  id: string;
  act: ActId;
  speakerId: DkdSpeakerId;
  startFrame: number;
  endFrame: number;
  startSec: number;
  endSec: number;
  text: string;
  captionAccentHex: string;
  wavPath: string;
  lipsyncPath: string;
}

export interface DkdSfxEvent {
  id: string;
  frame: number;
  timeSec: number;
  kind:
    | 'torch_crackle'
    | 'whoosh_cut'
    | 'fire_roar'
    | 'baby_cry'
    | 'magic_fizzle_out'
    | 'spatial_rift'
    | 'wood_chop'
    | 'black_flame_ignite'
    | 'giant_wave_whoosh'
    | 'dog_bark_triple'
    | 'sigh_deadpan'
    | 'mega_sneeze'
    | 'rocket_whoosh'
    | 'bracelet_clink'
    | 'cake_splat'
    | 'cake_chomp_x3'
    | 'rock_boing'
    | 'fireball_charge'
    | 'fireball_boom'
    | 'crowd_cheer'
    | 'candle_blow_soft'
    | 'void_hum_silent'
    | 'void_pop_clear'
    | 'cow_moo_gentle';
  gain: number;
}

export interface DkdCameraPose {
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
  dutchDeg?: number;
}

export interface DkdActorState {
  pos: [number, number, number];
  rotY: number;
  scale?: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  gaze?: [number, number];
  visible: boolean;
}

export interface DkdLightingMood {
  bgHex: string;
  fogHex: string;
  fogDensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
}

export interface ActSceneProps {
  /** Global composition frame [0..4554]. */
  rawFrame: number;
  /** Local frame relative to act startFrame. */
  localFrame: number;
  /** Act duration in frames. */
  durationFrames: number;
  /** Global fps (30). */
  fps: number;
  /** Deterministic seconds (rawFrame / fps). */
  tSec: number;
  /** Current normalized voice RMS [0..1] for expressive nods/gestures. */
  voiceRms: number;
  /** Active lip-sync mouth cues by speaker at rawFrame. */
  mouths: Record<DkdSpeakerId, MouthCue>;
  /** True while this act is on-screen. */
  visible: boolean;
}

export interface ActRenderOutput {
  camera: DkdCameraPose;
  lighting: DkdLightingMood;
  /** Optional 2D screen-space overlay (comic SFX starburst, speed lines, flash). */
  overlay?: React.ReactNode;
}
