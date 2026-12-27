export const FRICTION_ZERO_EP01 = {
  id: 'FrictionZeroEp01',
  title: 'FRICTION ZERO — Clip 1: 0.00 -> Infinity (The Placement Trial & The Night Duel)',
  seriesName: 'Soul Frames',
  fps: 30,
  width: 1080,
  height: 1920,
  totalFrames: 3360,
  durationSec: 112.0,
  chunkSize: 420,
  numChunks: 8,
  minSwordDuelSpacingM: 2.45,
  maxVfxTintBlend: 0.28,
  silenceDropFrames: [
    [1086, 1093] as const, // 00:36.20 - 0.22s (~7f) dead silence before mu = 0.00 snap
    [2886, 2893] as const, // 01:36.20 - 0.22s (~7f) dead silence before AIR DRAG = infinity snap
  ],
  starGlintWindows: [
    [1548, 1552] as const, // 00:51.60 - 0.13s (4f) pitch-black cyan star-glint before mu = infinity flip
    [3045, 3049] as const, // 01:41.50 - 0.13s (4f) pitch-black cyan star-glint before 3,000C melt
  ],
  inkImpactWindows: [
    [1552, 1554] as const, // 2f crimson_ink flash
    [3049, 3051] as const, // 2f crimson_ink flash
  ],
  /**
   * Stage 2 Continuity Lock (Clip 2 pre-wired physics accuracy):
   * Clip 2's law MUST read: "DRAG LOCK => SHOCK COMPRESSION (3,000C+)"
   * ("Drag turns speed into a wall — the air compresses itself into plasma.")
   */
  clip2ReEntryPhysicsNote:
    'DRAG LOCK => SHOCK COMPRESSION (3,000C+): Drag turns speed into a wall — the air compresses itself into plasma. Darius wears the shared grey medical sling prop built in Clip 1.',
} as const;

export type CastId =
  | 'soren'
  | 'darius'
  | 'mina'
  | 'veyr'
  | 'analytical_student'
  | 'noble_crony'
  | 'bruiser'
  | 'twin_braid_mage'
  | 'proctor'
  | 'witness_extra';

export type SpeakingRoleId = 'soren' | 'darius' | 'mina' | 'veyr' | 'proctor';

export type BiomeKey = 'arcane_academy_day' | 'twilight_square_night';

export type BeatId =
  | 'beat_01_paradox_hook'
  | 'beat_02_world_sweep'
  | 'beat_03_mina_banter'
  | 'beat_04_humiliation'
  | 'beat_05_mu_zero_slip'
  | 'beat_06_mu_inf_torque'
  | 'beat_07_veyr_decree'
  | 'beat_08_night_airborne'
  | 'beat_09_aerial_duel'
  | 'beat_10_drag_thermal_melt'
  | 'beat_11_veyr_cliffhanger';

export interface BeatSpec {
  id: BeatId;
  label: string;
  biome: BiomeKey;
  startFrame: number;
  endFrame: number;
  expectedActors: CastId[];
}

export interface PropState {
  badgeOnGround: boolean;
  badgePos: [number, number, number];
  benchShattered: boolean;
  benchBreakProgress: number;
  sorenHasSword: boolean;
  sorenSleeveTorn: boolean;
  dariusThrustersActive: boolean;
  dariusBladeIgnited: boolean;
  dariusBladeMeltProgress: number;
  dariusBladeDroppedOnGround: boolean;
  dariusMedicalSling: boolean; // False in Clip 1; pre-wired for Stage 2 Clip 2
  muRingMode: 'emerald_idle' | 'cyan_zero' | 'cyan_inf' | 'gold_gravity' | 'off';
  muRingIntensity: number;
  veyrHaloIntensity: number;
  rainSpeedScale: number;
  rainFrozen: boolean;
  crowdExcitement: number;
}

export interface HudEquationFlash {
  id: string;
  startFrame: number;
  endFrame: number;
  title: string;
  formula: string;
  accentHex: string;
  position?: 'top' | 'center' | 'bottom';
}

export interface Ep01DialogueCue {
  id: string;
  speaker: SpeakingRoleId;
  startSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
  text: string;
  isVoiceOver?: boolean;
  emotion:
    | 'deadpan'
    | 'smug'
    | 'scream'
    | 'panic'
    | 'curious'
    | 'command'
    | 'whisper'
    | 'hoarse';
}

export interface Ep01AudioEnvFrame {
  frame: number;
  voiceRms: number;
  subBass: number;
  silenceDrop: boolean;
}

export const QA_STILL_TARGETS: ReadonlyArray<{frame: number; name: string}> = [
  {frame: 30, name: 'f030_hook_badge_darius'},
  {frame: 210, name: 'f210_courtyard_ten_cast'},
  {frame: 430, name: 'f430_mina_sidecast_banter'},
  {frame: 1110, name: 'f1110_zero_friction_slip'},
  {frame: 1240, name: 'f1240_bench_crash_reactions'},
  {frame: 1485, name: 'f1485_split_eye_dodge'},
  {frame: 1550, name: 'f1550_black_star_glint'},
  {frame: 1810, name: 'f1810_veyr_balcony_halo'},
  {frame: 2190, name: 'f2190_night_airborne_darius'},
  {frame: 2610, name: 'f2610_aerial_sword_clash'},
  {frame: 3050, name: 'f3050_thermal_ignition_zoom'},
  {frame: 3275, name: 'f3275_veyr_rain_cliffhanger'},
];

export const EP01_CHUNK_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0, 419],
  [420, 839],
  [840, 1259],
  [1260, 1679],
  [1680, 2099],
  [2100, 2519],
  [2520, 2939],
  [2940, 3359],
];
