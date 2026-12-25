import {MoodPreset, QualityProfile} from '../../world/types';
import {SeriesCombatEvent} from '../../series/types/seriesSchema';
import {
  CombatBeat,
  CombatMoveId,
  ElementThemeId,
  ImpactFrameStyle,
  Vec3Tuple,
  WeaponId,
} from './combatDNA';

export interface CombatFighterConfig {
  id: string;
  /** Character DNA filename under aura_cinema_3d/characters/<characterId>.json. */
  characterId: string;
  startPos: Vec3Tuple;
  startRotY: number;
  weapon: WeaponId;
  element: ElementThemeId;
  eyeGlowHex: string;
  scaleOverride?: number;
}

export interface CombatScript {
  id: string;
  name: string;
  biomeId: string;
  mood?: MoodPreset;
  fps: number;
  durationFrames: number;
  qualityProfile: QualityProfile;
  seed?: number;
  fighters: CombatFighterConfig[];
  beats: CombatBeat[];
  audioTrack?: string;
  audioEnvelopeJson?: string;
  beatLockTimestamps?: number[];
}

export interface CombatMovePreviewProps {
  move: CombatMoveId;
  weapon?: WeaponId;
  element?: ElementThemeId;
  impactStyle?: ImpactFrameStyle;
  biomeId?: string;
  characterId?: string;
  qualityProfile?: QualityProfile;
}

export interface CombatAudioEnvelope {
  fps: number;
  durationFrames: number;
  source?: string;
  subBass: number[];
  midEnergy: number[];
  impactSpike: number[];
  bpm?: number;
  beatsSec?: number[];
}

/**
 * Lightweight adapter converting declarative CombatBeats into Wave 2A
 * SeriesCombatEvent markers so CombatForge sequences drop straight into SeriesEpisodeScript.
 */
export function combatBeatsToSeriesEvents(beats: CombatBeat[]): SeriesCombatEvent[] {
  const events: SeriesCombatEvent[] = [];
  for (const b of beats) {
    for (let i = 0; i < b.hitFrames.length; i++) {
      const hf = b.hitFrames[i];
      events.push({
        id: `${b.id}_hit_${i}`,
        kind:
          b.outcome === 'parry_clash'
            ? 'blade_clash'
            : b.outcome === 'finisher'
              ? 'lightning_strike'
              : b.floorImpact
                ? 'shockwave'
                : 'slash_arc',
        frame: hf,
        durationFrames: Math.max(4, b.hitstopFrames + 3),
        origin: b.floorImpact?.position,
        intensity: b.shakeTrauma ?? 0.65,
        attackerId: b.attackerId,
        targetId: b.defenderId,
      });
    }
  }
  return events;
}
