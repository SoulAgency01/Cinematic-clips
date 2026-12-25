import React, {useMemo} from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {
  CombatBeat,
  CombatMoveId,
  CombatMovePreviewProps,
  CombatScript,
  ElementThemeId,
  WeaponId,
} from './types';
import {CombatComposer} from './CombatComposer';
import {getBiomeById, resolveBiomeOrDefault} from '../world/BiomeRegistry';

const MOVE_DURATION_FRAMES = 90;

const DEFENDER_REACTIONS: Partial<Record<CombatMoveId, CombatMoveId>> = {
  punch_3hit_combo: 'hit_stagger',
  uppercut_launch: 'knockback_slide',
  sword_m1_4hit: 'parry_counter',
  sword_draw_slash: 'guard_block',
  judgment_cut: 'hit_stagger',
  vortex_slash_360: 'guard_block',
  dash_blitz: 'dodge_backstep',
  ground_slam: 'knockback_slide',
  beam_cast: 'beam_cast',
  aura_unleash: 'knockback_slide',
};

function defaultWeaponForMove(move: CombatMoveId): WeaponId {
  if (
    move === 'sword_m1_4hit' ||
    move === 'sword_draw_slash' ||
    move === 'judgment_cut' ||
    move === 'vortex_slash_360' ||
    move === 'parry_counter'
  ) {
    return 'katana_azure';
  }
  if (
    move === 'punch_3hit_combo' ||
    move === 'uppercut_launch' ||
    move === 'ground_slam'
  ) {
    return 'energy_gauntlets';
  }
  return 'katana_azure';
}

function defaultHitFramesForMove(move: CombatMoveId): number[] {
  switch (move) {
    case 'punch_3hit_combo':
      return [24, 38, 54];
    case 'sword_m1_4hit':
      return [20, 32, 46, 60];
    case 'idle_combat_stance':
    case 'power_up_charge':
    case 'dodge_backstep':
      return [];
    case 'beam_cast':
      return [38, 56];
    case 'judgment_cut':
      return [42];
    default:
      return [36];
  }
}

/**
 * 90-frame 4-angle turntable studio previewing any single combat move, weapon,
 * element theme, and impact style inside any registered BiomeDNA world.
 */
export const CombatMovePreview: React.FC<CombatMovePreviewProps> = ({
  move,
  weapon,
  element = 'lightning_cyan',
  impactStyle = 'crimson_ink',
  biomeId = 'grand_arena',
  characterId = 'renn',
  qualityProfile = 'studio_laptop',
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const resolvedBiome = useMemo(() => {
    try {
      return getBiomeById(biomeId);
    } catch {
      return resolveBiomeOrDefault(biomeId);
    }
  }, [biomeId]);

  const script = useMemo<CombatScript>(() => {
    const activeWeapon = weapon ?? defaultWeaponForMove(move);
    const activeElement: ElementThemeId = element;
    const secondaryElement: ElementThemeId =
      activeElement === 'crimson_flame' ? 'lightning_cyan' : 'crimson_flame';
    const hitFrames = defaultHitFramesForMove(move);
    const angleIdx = Math.min(3, Math.floor(frame / 23));
    const cameraCues = ['wide_duel', 'orbit_hitstop', 'dutch_dash', 'low_hero'] as const;

    const beat: CombatBeat = {
      id: `preview_${move}`,
      startFrame: 0,
      endFrame: MOVE_DURATION_FRAMES,
      hitFrames,
      attackerId: 'attacker',
      defenderId: 'target',
      move,
      defenderReaction: DEFENDER_REACTIONS[move] ?? 'idle_combat_stance',
      outcome:
        hitFrames.length === 0
          ? 'power_up'
          : move === 'judgment_cut' || move === 'aura_unleash' || move === 'ground_slam'
            ? 'finisher'
            : move === 'sword_m1_4hit' || move === 'parry_counter' || move === 'beam_cast'
              ? 'parry_clash'
              : 'clean_hit',
      element: activeElement,
      secondaryElement,
      weapon: activeWeapon,
      weaponState: move === 'sword_draw_slash' ? 'drawing' : 'wielded',
      defenderWeapon: 'royal_greatsword',
      defenderWeaponState: 'wielded',
      attackerStartPos: [-1.45, 0, 0.25],
      attackerEndPos: move === 'dash_blitz' || move === 'judgment_cut' ? [1.2, 0, -0.15] : [-0.45, 0, 0.05],
      defenderStartPos: [1.35, 0, -0.25],
      defenderEndPos: move === 'knockback_slide' || move === 'ground_slam' ? [2.15, 0, -0.25] : [1.05, 0, -0.1],
      hitstopFrames: hitFrames.length > 0 ? 4 : 0,
      impactStyle: hitFrames.length > 0 ? impactStyle : undefined,
      impactDurationFrames: 2,
      vfxCues:
        move === 'beam_cast'
          ? ['energy_beam', 'solar_orb', 'windup_lightning', 'speed_lines']
          : move === 'judgment_cut'
            ? ['judgment_cut', 'slash_5layer', 'speed_lines', 'eye_trails']
            : move === 'aura_unleash'
              ? ['aura_stand', 'cel_smoke', 'windup_lightning', 'solar_orb']
              : move === 'power_up_charge'
                ? ['windup_lightning', 'aura_stand', 'eye_trails']
                : move === 'ground_slam'
                  ? ['cel_smoke', 'dash_dust', 'windup_lightning']
                  : move === 'vortex_slash_360'
                    ? ['fire_vortex', 'slash_5layer', 'speed_lines']
                    : ['slash_5layer', 'dash_dust', 'eye_trails'],
      floorImpact:
        move === 'ground_slam' || move === 'aura_unleash'
          ? {craterRadius: 1.4, debrisCount: 14, lavaGlow: true, position: [0.8, 0, 0]}
          : undefined,
      cameraCue: cameraCues[angleIdx],
      shakeTrauma: hitFrames.length > 0 ? 0.78 : 0.18,
      label: move,
    };

    const defenderChar = characterId === 'king' ? 'renn' : 'king';
    return {
      id: `studio_${move}`,
      name: `Studio Preview — ${move}`,
      biomeId: resolvedBiome.id,
      fps: fps || 30,
      durationFrames: MOVE_DURATION_FRAMES,
      qualityProfile,
      seed: 901,
      fighters: [
        {
          id: 'attacker',
          characterId,
          startPos: [-1.45, 0, 0.25],
          startRotY: Math.PI * 0.5,
          weapon: activeWeapon,
          element: activeElement,
          eyeGlowHex: activeElement === 'crimson_flame' ? '#ff7c3a' : '#5bc0ff',
        },
        {
          id: 'target',
          characterId: defenderChar,
          startPos: [1.35, 0, -0.25],
          startRotY: -Math.PI * 0.5,
          weapon: 'royal_greatsword',
          element: secondaryElement,
          eyeGlowHex: defenderChar === 'king' ? '#ff9e18' : '#5bc0ff',
        },
      ],
      beats: [beat],
    };
  }, [characterId, element, fps, frame, impactStyle, move, qualityProfile, resolvedBiome.id, weapon]);

  // Turntable badge showing active preview metadata (zero intrusion on action)
  const label = `${move}  ·  ${weapon ?? defaultWeaponForMove(move)}  ·  ${element}  ·  ${resolvedBiome.id}`;

  return (
    <AbsoluteFill style={{backgroundColor: '#050814'}}>
      <CombatComposer
        script={script}
        muteAudio
        qualityOverride={qualityProfile}
        overlayChildren={
          <div
            style={{
              position: 'absolute',
              top: 44,
              left: 36,
              right: 36,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontFamily: 'monospace',
              fontSize: 22,
              letterSpacing: '0.08em',
              color: 'rgba(235, 245, 255, 0.88)',
              textShadow: '0 2px 10px rgba(0,0,0,0.9)',
              pointerEvents: 'none',
            }}
          >
            <span>{label}</span>
            <span>{`f${String(frame).padStart(2, '0')} / ${MOVE_DURATION_FRAMES}`}</span>
          </div>
        }
      />
    </AbsoluteFill>
  );
};
