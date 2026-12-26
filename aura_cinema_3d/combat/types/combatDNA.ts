export type Vec3Tuple = [number, number, number];

export type ElementThemeId =
  | 'lightning_cyan'
  | 'solar_gold'
  | 'crimson_flame'
  | 'void_purple'
  | 'frost_blue';

export type WeaponId =
  | 'katana_azure'
  | 'royal_greatsword'
  | 'energy_gauntlets'
  | 'iron_spear'
  | 'celestial_jian'
  | 'abyssal_cleaver'
  | 'unarmed';

export type WeaponKind = 'katana' | 'greatsword' | 'gauntlets' | 'spear' | 'unarmed';

export type WeaponState = 'holstered' | 'drawing' | 'wielded' | 'sheathing';

export type WeaponGuardStyle =
  | 'tsuba_round'
  | 'winged_cross'
  | 'rune_knuckle'
  | 'collar_lug'
  | 'none';

export interface WeaponDNA {
  id: WeaponId;
  name: string;
  kind: WeaponKind;
  bladeLength: number;
  bladeWidth: number;
  handleLength: number;
  guardStyle: WeaponGuardStyle;
  primaryHex: string;
  edgeHex: string;
  accentHex: string;
  socket: 'handSocketR' | 'handSocketL';
  holsterSocket: 'hipScabbard' | 'backSocket';
  defaultElement?: ElementThemeId;
  twoHanded?: boolean;
  offhandMesh?: boolean;
}

export type CombatMoveId =
  | 'idle_combat_stance'
  | 'punch_3hit_combo'
  | 'uppercut_launch'
  | 'sword_m1_4hit'
  | 'sword_draw_slash'
  | 'judgment_cut'
  | 'vortex_slash_360'
  | 'dash_blitz'
  | 'guard_block'
  | 'parry_counter'
  | 'dodge_backstep'
  | 'hit_stagger'
  | 'knockback_slide'
  | 'ground_slam'
  | 'power_up_charge'
  | 'beam_cast'
  | 'aura_unleash'
  | 'grandmaster_awakening_rise'
  | 'shadow_severing_step'
  | 'demon_sovereign_cataclysm'
  | 'azure_sword_saint_unleash'
  | 'heaven_splitting_crescent'
  | 'nine_heavens_void_severance';

export const ALL_COMBAT_MOVES: CombatMoveId[] = [
  'idle_combat_stance',
  'punch_3hit_combo',
  'uppercut_launch',
  'sword_m1_4hit',
  'sword_draw_slash',
  'judgment_cut',
  'vortex_slash_360',
  'dash_blitz',
  'guard_block',
  'parry_counter',
  'dodge_backstep',
  'hit_stagger',
  'knockback_slide',
  'ground_slam',
  'power_up_charge',
  'beam_cast',
  'aura_unleash',
  'grandmaster_awakening_rise',
  'shadow_severing_step',
  'demon_sovereign_cataclysm',
  'azure_sword_saint_unleash',
  'heaven_splitting_crescent',
  'nine_heavens_void_severance',
];

export type CombatExpressionId =
  | 'neutral'
  | 'battle_snarl'
  | 'grit_teeth'
  | 'hit_shock'
  | 'focused_glare'
  | 'smirk_half';

export type ImpactFrameStyle =
  | 'crimson_ink'
  | 'inverted_xray'
  | 'halftone_manga'
  | 'electric_cyan_void'
  | 'gold_divine_burst';

export const ALL_IMPACT_STYLES: ImpactFrameStyle[] = [
  'crimson_ink',
  'inverted_xray',
  'halftone_manga',
  'electric_cyan_void',
  'gold_divine_burst',
];

export type CameraCueKind =
  | 'wide_duel'
  | 'whip_pan'
  | 'orbit_hitstop'
  | 'dutch_dash'
  | 'low_hero'
  | 'beam_clash'
  | 'judgment_split'
  | 'aftermath_push';

export type VfxCueKind =
  | 'windup_lightning'
  | 'slash_5layer'
  | 'cel_smoke'
  | 'energy_beam'
  | 'aura_stand'
  | 'fire_vortex'
  | 'solar_orb'
  | 'judgment_cut'
  | 'dash_dust'
  | 'eye_trails'
  | 'speed_lines';

export type CombatOutcome =
  | 'clean_hit'
  | 'blocked'
  | 'parry_clash'
  | 'dodged'
  | 'power_up'
  | 'finisher';

export interface FloorImpactSpec {
  craterRadius: number;
  debrisCount: number;
  lavaGlow: boolean;
  position?: Vec3Tuple;
}

export interface CombatBeat {
  id: string;
  startFrame: number;
  endFrame: number;
  hitFrames: number[];
  attackerId: string;
  defenderId?: string;
  move: CombatMoveId;
  defenderReaction?: CombatMoveId;
  outcome: CombatOutcome;
  element: ElementThemeId;
  secondaryElement?: ElementThemeId;
  weapon?: WeaponId;
  weaponState?: WeaponState;
  defenderWeapon?: WeaponId;
  defenderWeaponState?: WeaponState;
  /** World anchor start/end overrides for deterministic choreography staging. */
  attackerStartPos?: Vec3Tuple;
  attackerEndPos?: Vec3Tuple;
  defenderStartPos?: Vec3Tuple;
  defenderEndPos?: Vec3Tuple;
  hitstopFrames: number;
  slowMoFactor?: number;
  slowMoWindow?: [number, number];
  impactStyle?: ImpactFrameStyle;
  impactDurationFrames?: number;
  vfxCues?: VfxCueKind[];
  floorImpact?: FloorImpactSpec;
  cameraCue: CameraCueKind;
  shakeTrauma?: number;
  label?: string;
}

export interface CombatActorFrameState {
  id: string;
  characterId: string;
  position: Vec3Tuple;
  rotationY: number;
  velocity: Vec3Tuple;
  move: CombatMoveId;
  moveProgress: number;
  /** Local animation frame inside the current beat (freezes during hitstop, scales during slow-mo). */
  localFrame: number;
  beatDurationFrames: number;
  weapon: WeaponId;
  weaponState: WeaponState;
  /** 0 = fully holstered, 1 = fully wielded. */
  weaponDrawProgress: number;
  element: ElementThemeId;
  /** 0..1 intensity of elemental blade/fist imbue. */
  elementCharge: number;
  expression: CombatExpressionId;
  eyeGlowEnabled: boolean;
  eyeGlowHex: string;
  eyeGlowIntensity: number;
  eyeTrailActive: boolean;
  /** 0..1 pure-white emissive hit-flash intensity (peaks for 3 frames on strike). */
  hitFlashIntensity: number;
  afterimageIntensity: number;
  smearIntensity: number;
  /** Dynamic elemental bounce tint applied to actor rim light. */
  rimTintHex: string;
  rimTintIntensity: number;
  isAttacker: boolean;
  opponentPosition: Vec3Tuple;
  clashTargetWorld?: Vec3Tuple;
  grounded: boolean;
}

export interface ActiveClashState {
  id: string;
  beatId: string;
  kind: 'parry_clash' | 'clean_hit' | 'blocked';
  point: Vec3Tuple;
  normal: Vec3Tuple;
  startFrame: number;
  localFrame: number;
  ageFrames: number;
  element: ElementThemeId;
  secondaryElement?: ElementThemeId;
  intensity: number;
  attackerId: string;
  defenderId?: string;
}

export interface ActiveScarState {
  id: string;
  createdAtFrame: number;
  ageFrames: number;
  position: Vec3Tuple;
  craterRadius: number;
  debrisCount: number;
  lavaGlow: boolean;
  element: ElementThemeId;
  seed: number;
  /** 1.0 freshly molten -> 0.0 cooled charred cracks over ~90 frames. */
  heat: number;
}

export interface DynamicVfxLightState {
  id: string;
  position: Vec3Tuple;
  colorHex: string;
  intensity: number;
  distance: number;
  decay: number;
}

export interface ActiveImpactFrameState {
  style: ImpactFrameStyle;
  intensity: number;
  focusPoint: Vec3Tuple;
  element: ElementThemeId;
  localFrame: number;
  durationFrames: number;
}

export interface ActiveVfxWindow {
  beatId: string;
  cue: VfxCueKind;
  startFrame: number;
  endFrame: number;
  hitFrames: number[];
  progress: number;
  ageFrames: number;
  element: ElementThemeId;
  secondaryElement?: ElementThemeId;
  origin: Vec3Tuple;
  target: Vec3Tuple;
  attackerId: string;
  defenderId?: string;
  intensity: number;
  move: CombatMoveId;
}

export interface CameraTargetState {
  cue: CameraCueKind;
  beatId: string;
  beatProgress: number;
  beatStartFrame: number;
  beatEndFrame: number;
  primaryPos: Vec3Tuple;
  secondaryPos: Vec3Tuple;
  focusPoint: Vec3Tuple;
  attackerForward: Vec3Tuple;
  fovPunch: number;
  dutchDeg: number;
  hitstopProgress: number;
  isHitstop: boolean;
  slowMoScale: number;
}

export interface SfxCueEvent {
  frame: number;
  kind: string;
  intensity: number;
  element: ElementThemeId;
}

export interface CompiledFrameState {
  rawFrame: number;
  actorAnimFrame: number;
  vfxAnimTime: number;
  cameraAnimTime: number;
  isHitstop: boolean;
  hitstopProgress: number;
  slowMoScale: number;
  activeBeatId: string;
  activeBeatIndex: number;
  activeImpactFrame?: ActiveImpactFrameState;
  activeClashes: ActiveClashState[];
  activeScars: ActiveScarState[];
  activeVfx: ActiveVfxWindow[];
  actorStates: Record<string, CombatActorFrameState>;
  dynamicLights: DynamicVfxLightState[];
  cameraTarget: CameraTargetState;
  shakeTrauma: number;
  speedLineIntensity: number;
  sfxCues: SfxCueEvent[];
}
