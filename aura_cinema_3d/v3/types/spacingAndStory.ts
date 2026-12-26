import {MoodPreset} from '../../world/types';
import {CombatScript, ElementThemeId} from '../../combat/types';
import {CelStyleProfile} from './celAndTsl';

export interface SpacingRule {
  minUnarmedDist: number;
  minSwordDist: number;
  minGreatswordDist: number;
  lungeReachBuffer: number;
  separationSpring: number;
}

export const DEFAULT_SPACING_RULE: SpacingRule = {
  minUnarmedDist: 1.85,
  minSwordDist: 2.45,
  minGreatswordDist: 2.95,
  lungeReachBuffer: 0.35,
  separationSpring: 12.0,
};

export type ManhwaMoveId =
  | 'grandmaster_awakening_rise'
  | 'shadow_severing_step'
  | 'demon_sovereign_cataclysm'
  | 'azure_sword_saint_unleash'
  | 'heaven_splitting_crescent'
  | 'nine_heavens_void_severance';

export interface DialogueCue {
  id: string;
  speakerId: string;
  text: string;
  startFrame: number;
  endFrame: number;
  wavPath: string;
  lipsyncPath: string;
  voiceProfile: 'grandmaster' | 'demon_king';
  captionAccentHex: string;
}

export interface TechniqueCardCue {
  id: string;
  formLabel: string;
  title: string;
  sealGlyph: string;
  element: ElementThemeId;
  startFrame: number;
  endFrame: number;
  anchor: 'top_left' | 'top_right';
  style: 'vertical_brush' | 'diagonal_cut';
}

export interface ActTitleCue {
  id: string;
  actLabel: string;
  title: string;
  startFrame: number;
  endFrame: number;
  accentHex: string;
}

export interface MoodKeyframe {
  frame: number;
  mood: MoodPreset;
  fogSilhouetteIntensity: number;
  eclipseTintHex: string;
  letterboxAmount: number;
}

export interface SwordArrayWindow {
  startFrame: number;
  endFrame: number;
  casterId: string;
  count: number;
  radius: number;
  element: ElementThemeId;
}

export interface BeamSliceSplitEvent {
  beamStartFrame: number;
  beamEndFrame: number;
  splitFrame: number;
  casterId: string;
  slicerId: string;
  elementBeam: ElementThemeId;
  elementSlice: ElementThemeId;
}

export interface DelayedMultiSlashEvent {
  sheatheFrame: number;
  clinkFrame: number;
  burstStartFrame: number;
  burstEndFrame: number;
  attackerId: string;
  targetId: string;
  slashCount: number;
  element: ElementThemeId;
}

export interface BreathMistWindow {
  startFrame: number;
  endFrame: number;
  speakerId: string;
  tintHex: string;
}

export interface Epic45sScript extends CombatScript {
  celProfile: CelStyleProfile;
  spacingRule: SpacingRule;
  dialogueCues: DialogueCue[];
  techniqueCards: TechniqueCardCue[];
  actTitles?: ActTitleCue[];
  moodKeyframes: MoodKeyframe[];
  swordArrayWindow: SwordArrayWindow;
  beamSplitEvent: BeamSliceSplitEvent;
  delayedMultiSlashEvent: DelayedMultiSlashEvent;
  breathMistWindow: BreathMistWindow;
  awakeningPulseFrame: number;
}
