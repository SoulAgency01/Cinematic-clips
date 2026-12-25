#!/usr/bin/env tsx
/**
 * CombatForge Studio CLI
 *
 * Generates validated CombatScript JSON presets (sword_aura_duel, fist_brawl,
 * beam_clash, judgment_finisher), validates via validateCombatScript(), and
 * writes aura_cinema_3d/projects/<id>/combat_script.json.
 *
 * Usage:
 *   .\node_modules\.bin\tsx aura_cinema_3d/scripts/forge_combat.ts --list
 *   .\node_modules\.bin\tsx aura_cinema_3d/scripts/forge_combat.ts --id demo_duel --biome grand_arena --preset sword_aura_duel --dry-run
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  ALL_COMBAT_MOVES,
  ALL_IMPACT_STYLES,
  CombatBeat,
  CombatFighterConfig,
  CombatScript,
  ElementThemeId,
  WeaponId,
} from '../combat/types';
import {validateCombatScript} from '../combat/CombatCore';
import {BIOME_REGISTRY, listBiomes} from '../world/BiomeRegistry';
import {MoodPreset} from '../world/types';
import {listWeapons} from '../combat/weapons/WeaponRegistry';

const PRESET_IDS = [
  'sword_aura_duel',
  'fist_brawl',
  'beam_clash',
  'judgment_finisher',
] as const;

type CombatPresetId = (typeof PRESET_IDS)[number];

const ELEMENT_THEMES: ElementThemeId[] = [
  'lightning_cyan',
  'solar_gold',
  'crimson_flame',
  'void_purple',
  'frost_blue',
];

const MOOD_PRESETS: MoodPreset[] = [
  'twilight_rain',
  'crimson_eclipse',
  'golden_dusk',
  'fog_silhouette',
  'moonlit_mist',
];

interface CharacterPresetDefaults {
  characterId: string;
  eyeGlowHex: string;
  defaultWeapon: WeaponId;
  defaultElement: ElementThemeId;
  scaleOverride?: number;
}

const CHARACTER_DEFAULTS: Record<string, CharacterPresetDefaults> = {
  renn: {
    characterId: 'renn',
    eyeGlowHex: '#5bc0ff',
    defaultWeapon: 'katana_azure',
    defaultElement: 'lightning_cyan',
  },
  king: {
    characterId: 'king',
    eyeGlowHex: '#ff9e18',
    defaultWeapon: 'royal_greatsword',
    defaultElement: 'crimson_flame',
  },
  pip: {
    characterId: 'pip',
    eyeGlowHex: '#ffe07a',
    defaultWeapon: 'energy_gauntlets',
    defaultElement: 'solar_gold',
  },
};

interface CliArgs {
  id?: string;
  name?: string;
  biome: string;
  mood?: MoodPreset;
  fighters: string[];
  preset: CombatPresetId;
  element?: ElementThemeId;
  seed: number;
  dryRun: boolean;
  list: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    biome: 'grand_arena',
    fighters: ['renn', 'king'],
    preset: 'sword_aura_duel',
    seed: 2026,
    dryRun: false,
    list: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    const readVal = () => {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new Error(`Flag "${token}" requires a value.`);
      }
      i++;
      return next;
    };

    switch (token) {
      case '--id':
        args.id = readVal();
        break;
      case '--name':
        args.name = readVal();
        break;
      case '--biome':
        args.biome = readVal();
        break;
      case '--mood': {
        const val = readVal() as MoodPreset;
        if (!MOOD_PRESETS.includes(val)) {
          throw new Error(`Unsupported --mood "${val}". Expected: ${MOOD_PRESETS.join(', ')}`);
        }
        args.mood = val;
        break;
      }
      case '--fighters': {
        const raw = readVal()
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        if (raw.length < 1 || raw.length > 2) {
          throw new Error('--fighters accepts 1 or 2 comma-separated character ids (e.g. renn,king or renn,pip).');
        }
        for (const f of raw) {
          if (!(f in CHARACTER_DEFAULTS)) {
            throw new Error(`Unknown fighter "${f}". Expected one of: ${Object.keys(CHARACTER_DEFAULTS).join(', ')}`);
          }
        }
        args.fighters = raw;
        break;
      }
      case '--preset': {
        const val = readVal() as CombatPresetId;
        if (!(PRESET_IDS as readonly string[]).includes(val)) {
          throw new Error(`Unsupported --preset "${val}". Expected: ${PRESET_IDS.join(', ')}`);
        }
        args.preset = val;
        break;
      }
      case '--element': {
        const val = readVal() as ElementThemeId;
        if (!ELEMENT_THEMES.includes(val)) {
          throw new Error(`Unsupported --element "${val}". Expected: ${ELEMENT_THEMES.join(', ')}`);
        }
        args.element = val;
        break;
      }
      case '--seed': {
        const parsed = Number(readVal());
        if (!Number.isFinite(parsed)) {
          throw new Error('--seed must be a finite number.');
        }
        args.seed = Math.floor(parsed);
        break;
      }
      case '--dry-run':
        args.dryRun = true;
        break;
      case '--list':
        args.list = true;
        break;
      default:
        throw new Error(`Unknown CLI argument: ${token}`);
    }
  }
  return args;
}

function toTitleCase(slug: string): string {
  return slug
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

function buildFighterPair(
  fighterIds: string[],
  preset: CombatPresetId,
  elementOverride?: ElementThemeId,
): CombatFighterConfig[] {
  const f1Id = fighterIds[0] ?? 'renn';
  const f2Id = fighterIds[1] ?? (f1Id === 'king' ? 'renn' : 'king');

  const d1 = CHARACTER_DEFAULTS[f1Id] ?? CHARACTER_DEFAULTS.renn;
  const d2 = CHARACTER_DEFAULTS[f2Id] ?? CHARACTER_DEFAULTS.king;

  const w1: WeaponId =
    preset === 'fist_brawl'
      ? 'energy_gauntlets'
      : preset === 'sword_aura_duel' || preset === 'judgment_finisher'
        ? d1.defaultWeapon === 'energy_gauntlets'
          ? 'katana_azure'
          : d1.defaultWeapon
        : d1.defaultWeapon;

  const w2: WeaponId =
    preset === 'fist_brawl'
      ? 'energy_gauntlets'
      : preset === 'sword_aura_duel' || preset === 'judgment_finisher'
        ? d2.defaultWeapon === 'energy_gauntlets'
          ? 'royal_greatsword'
          : d2.defaultWeapon
        : d2.defaultWeapon;

  const e1: ElementThemeId = elementOverride ?? d1.defaultElement;
  const e2: ElementThemeId =
    d2.defaultElement === e1
      ? e1 === 'crimson_flame'
        ? 'lightning_cyan'
        : 'crimson_flame'
      : d2.defaultElement;

  const fighters: CombatFighterConfig[] = [
    {
      id: f1Id,
      characterId: d1.characterId,
      startPos: [-2.1, 0, 0.35],
      startRotY: Math.PI * 0.5,
      weapon: w1,
      element: e1,
      eyeGlowHex: d1.eyeGlowHex,
    },
  ];

  if (fighterIds.length >= 2) {
    fighters.push({
      id: f2Id === f1Id ? `${f2Id}_b` : f2Id,
      characterId: d2.characterId,
      startPos: [2.1, 0, -0.35],
      startRotY: -Math.PI * 0.5,
      weapon: w2,
      element: e2,
      eyeGlowHex: d2.eyeGlowHex,
    });
  }

  return fighters;
}

function buildPresetBeats(
  preset: CombatPresetId,
  f1: CombatFighterConfig,
  f2?: CombatFighterConfig,
): {durationFrames: number; beats: CombatBeat[]} {
  const a = f1.id;
  const b = f2?.id;
  const e1 = f1.element;
  const e2 = f2?.element ?? (e1 === 'crimson_flame' ? 'solar_gold' : 'crimson_flame');
  const w1 = f1.weapon;
  const w2 = f2?.weapon ?? 'royal_greatsword';

  if (preset === 'fist_brawl') {
    const beats: CombatBeat[] = [
      {
        id: 'brawl_stance',
        startFrame: 0,
        endFrame: 42,
        hitFrames: [],
        attackerId: a,
        defenderId: b,
        move: 'power_up_charge',
        defenderReaction: 'idle_combat_stance',
        outcome: 'power_up',
        element: e1,
        weapon: w1,
        weaponState: 'wielded',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [-1.8, 0, 0.2],
        attackerEndPos: [-1.6, 0, 0.2],
        defenderStartPos: [1.8, 0, -0.2],
        defenderEndPos: [1.7, 0, -0.2],
        hitstopFrames: 0,
        vfxCues: ['windup_lightning', 'eye_trails'],
        cameraCue: 'low_hero',
        shakeTrauma: 0.22,
        label: 'Gauntlet Charge',
      },
      {
        id: 'brawl_dash_combo',
        startFrame: 42,
        endFrame: 112,
        hitFrames: [68, 82, 98],
        attackerId: a,
        defenderId: b,
        move: 'punch_3hit_combo',
        defenderReaction: 'hit_stagger',
        outcome: 'clean_hit',
        element: e1,
        weapon: w1,
        weaponState: 'wielded',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [-1.6, 0, 0.2],
        attackerEndPos: [0.25, 0, 0.0],
        defenderStartPos: [1.7, 0, -0.2],
        defenderEndPos: [1.35, 0, -0.08],
        hitstopFrames: 3,
        impactStyle: 'halftone_manga',
        impactDurationFrames: 2,
        vfxCues: ['dash_dust', 'speed_lines', 'cel_smoke', 'eye_trails'],
        cameraCue: 'dutch_dash',
        shakeTrauma: 0.68,
        label: '3-Hit Gauntlet Rush',
      },
      {
        id: 'brawl_uppercut',
        startFrame: 112,
        endFrame: 174,
        hitFrames: [138],
        attackerId: a,
        defenderId: b,
        move: 'uppercut_launch',
        defenderReaction: 'knockback_slide',
        outcome: 'clean_hit',
        element: e1,
        weapon: w1,
        weaponState: 'wielded',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [0.25, 0, 0.0],
        attackerEndPos: [0.45, 0, 0.05],
        defenderStartPos: [1.35, 0, -0.08],
        defenderEndPos: [2.45, 0, -0.2],
        hitstopFrames: 4,
        slowMoFactor: 0.3,
        slowMoWindow: [142, 162],
        impactStyle: 'inverted_xray',
        impactDurationFrames: 2,
        vfxCues: ['slash_5layer', 'cel_smoke', 'speed_lines'],
        cameraCue: 'orbit_hitstop',
        shakeTrauma: 0.85,
        label: 'Rising Uppercut',
      },
      {
        id: 'brawl_slam_finisher',
        startFrame: 174,
        endFrame: 270,
        hitFrames: [212],
        attackerId: a,
        defenderId: b,
        move: 'ground_slam',
        defenderReaction: 'knockback_slide',
        outcome: 'finisher',
        element: e1,
        weapon: w1,
        weaponState: 'wielded',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [0.45, 0, 0.05],
        attackerEndPos: [0.95, 0, 0.0],
        defenderStartPos: [2.45, 0, -0.2],
        defenderEndPos: [2.65, 0, -0.25],
        hitstopFrames: 5,
        impactStyle: 'gold_divine_burst',
        impactDurationFrames: 3,
        vfxCues: ['windup_lightning', 'cel_smoke', 'aura_stand', 'dash_dust'],
        floorImpact: {craterRadius: 1.55, debrisCount: 16, lavaGlow: true, position: [1.1, 0, 0]},
        cameraCue: 'aftermath_push',
        shakeTrauma: 0.96,
        label: 'Crater Slam Finisher',
      },
    ];
    return {durationFrames: 270, beats};
  }

  if (preset === 'beam_clash') {
    const beats: CombatBeat[] = [
      {
        id: 'beam_powerup',
        startFrame: 0,
        endFrame: 70,
        hitFrames: [],
        attackerId: a,
        defenderId: b,
        move: 'power_up_charge',
        defenderReaction: 'power_up_charge',
        outcome: 'power_up',
        element: e1,
        secondaryElement: e2,
        weapon: w1,
        weaponState: 'wielded',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [-2.25, 0, 0.2],
        attackerEndPos: [-2.25, 0, 0.2],
        defenderStartPos: [2.25, 0, -0.2],
        defenderEndPos: [2.25, 0, -0.2],
        hitstopFrames: 0,
        vfxCues: ['windup_lightning', 'aura_stand', 'eye_trails'],
        cameraCue: 'wide_duel',
        shakeTrauma: 0.3,
        label: 'Dual Aura Ignition',
      },
      {
        id: 'beam_cast_lock',
        startFrame: 70,
        endFrame: 195,
        hitFrames: [120, 152],
        attackerId: a,
        defenderId: b,
        move: 'beam_cast',
        defenderReaction: 'beam_cast',
        outcome: 'parry_clash',
        element: e1,
        secondaryElement: e2,
        weapon: w1,
        weaponState: 'wielded',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [-2.25, 0, 0.2],
        attackerEndPos: [-2.35, 0, 0.2],
        defenderStartPos: [2.25, 0, -0.2],
        defenderEndPos: [2.45, 0, -0.2],
        hitstopFrames: 4,
        impactStyle: 'electric_cyan_void',
        impactDurationFrames: 2,
        vfxCues: ['energy_beam', 'solar_orb', 'windup_lightning', 'speed_lines', 'cel_smoke'],
        cameraCue: 'beam_clash',
        shakeTrauma: 0.88,
        label: 'Beam Deadlock',
      },
      {
        id: 'beam_overload',
        startFrame: 195,
        endFrame: 270,
        hitFrames: [215],
        attackerId: a,
        defenderId: b,
        move: 'aura_unleash',
        defenderReaction: 'knockback_slide',
        outcome: 'finisher',
        element: e1,
        secondaryElement: e2,
        weapon: w1,
        weaponState: 'wielded',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [-2.35, 0, 0.2],
        attackerEndPos: [-1.85, 0, 0.1],
        defenderStartPos: [2.45, 0, -0.2],
        defenderEndPos: [2.85, 0, -0.25],
        hitstopFrames: 5,
        impactStyle: 'gold_divine_burst',
        impactDurationFrames: 3,
        vfxCues: ['cel_smoke', 'solar_orb', 'aura_stand', 'dash_dust'],
        floorImpact: {craterRadius: 1.8, debrisCount: 18, lavaGlow: true, position: [0, 0, 0]},
        cameraCue: 'aftermath_push',
        shakeTrauma: 0.98,
        label: 'Supernova Overload',
      },
    ];
    return {durationFrames: 270, beats};
  }

  if (preset === 'judgment_finisher') {
    const beats: CombatBeat[] = [
      {
        id: 'judge_draw',
        startFrame: 0,
        endFrame: 56,
        hitFrames: [],
        attackerId: a,
        defenderId: b,
        move: 'idle_combat_stance',
        defenderReaction: 'idle_combat_stance',
        outcome: 'power_up',
        element: e1,
        weapon: w1,
        weaponState: 'holstered',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [-1.95, 0, 0.2],
        attackerEndPos: [-1.95, 0, 0.2],
        defenderStartPos: [1.95, 0, -0.2],
        defenderEndPos: [1.95, 0, -0.2],
        hitstopFrames: 0,
        vfxCues: ['windup_lightning', 'eye_trails'],
        cameraCue: 'low_hero',
        shakeTrauma: 0.18,
        label: 'Iai Stance',
      },
      {
        id: 'judge_dash',
        startFrame: 56,
        endFrame: 108,
        hitFrames: [84],
        attackerId: a,
        defenderId: b,
        move: 'sword_draw_slash',
        defenderReaction: 'parry_counter',
        outcome: 'parry_clash',
        element: e1,
        secondaryElement: e2,
        weapon: w1,
        weaponState: 'drawing',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [-1.95, 0, 0.2],
        attackerEndPos: [-0.45, 0, 0.05],
        defenderStartPos: [1.95, 0, -0.2],
        defenderEndPos: [0.85, 0, -0.05],
        hitstopFrames: 4,
        impactStyle: 'crimson_ink',
        impactDurationFrames: 2,
        vfxCues: ['slash_5layer', 'dash_dust', 'speed_lines', 'eye_trails'],
        cameraCue: 'orbit_hitstop',
        shakeTrauma: 0.8,
        label: 'Quickdraw Parry',
      },
      {
        id: 'judge_cut',
        startFrame: 108,
        endFrame: 196,
        hitFrames: [144],
        attackerId: a,
        defenderId: b,
        move: 'judgment_cut',
        defenderReaction: 'hit_stagger',
        outcome: 'finisher',
        element: e1,
        weapon: w1,
        weaponState: 'wielded',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [-0.45, 0, 0.05],
        attackerEndPos: [2.15, 0, -0.15],
        defenderStartPos: [0.85, 0, -0.05],
        defenderEndPos: [0.7, 0, -0.05],
        hitstopFrames: 5,
        slowMoFactor: 0.22,
        slowMoWindow: [128, 143],
        impactStyle: 'inverted_xray',
        impactDurationFrames: 3,
        vfxCues: ['judgment_cut', 'slash_5layer', 'speed_lines', 'aura_stand'],
        floorImpact: {craterRadius: 1.4, debrisCount: 12, lavaGlow: true, position: [0.7, 0, -0.05]},
        cameraCue: 'judgment_split',
        shakeTrauma: 0.94,
        label: 'Judgment Cut',
      },
      {
        id: 'judge_sheathe',
        startFrame: 196,
        endFrame: 256,
        hitFrames: [],
        attackerId: a,
        defenderId: b,
        move: 'idle_combat_stance',
        defenderReaction: 'knockback_slide',
        outcome: 'clean_hit',
        element: e1,
        weapon: w1,
        weaponState: 'sheathing',
        defenderWeapon: w2,
        defenderWeaponState: 'wielded',
        attackerStartPos: [2.15, 0, -0.15],
        attackerEndPos: [2.25, 0, -0.15],
        defenderStartPos: [0.7, 0, -0.05],
        defenderEndPos: [-1.45, 0, 0.15],
        hitstopFrames: 0,
        vfxCues: ['cel_smoke'],
        cameraCue: 'aftermath_push',
        shakeTrauma: 0.15,
        label: 'Aftermath Sheathe',
      },
    ];
    return {durationFrames: 256, beats};
  }

  // Default: sword_aura_duel
  const beats: CombatBeat[] = [
    {
      id: 'duel_staredown',
      startFrame: 0,
      endFrame: 52,
      hitFrames: [],
      attackerId: a,
      defenderId: b,
      move: 'idle_combat_stance',
      defenderReaction: 'idle_combat_stance',
      outcome: 'power_up',
      element: e1,
      weapon: w1,
      weaponState: 'holstered',
      defenderWeapon: w2,
      defenderWeaponState: 'wielded',
      attackerStartPos: [-2.1, 0, 0.3],
      attackerEndPos: [-2.0, 0, 0.25],
      defenderStartPos: [2.1, 0, -0.3],
      defenderEndPos: [2.0, 0, -0.25],
      hitstopFrames: 0,
      vfxCues: ['windup_lightning', 'eye_trails'],
      cameraCue: 'wide_duel',
      shakeTrauma: 0.14,
      label: 'Staredown',
    },
    {
      id: 'duel_draw_dash',
      startFrame: 52,
      endFrame: 122,
      hitFrames: [88, 106],
      attackerId: a,
      defenderId: b,
      move: 'sword_draw_slash',
      defenderReaction: 'guard_block',
      outcome: 'blocked',
      element: e1,
      secondaryElement: e2,
      weapon: w1,
      weaponState: 'drawing',
      defenderWeapon: w2,
      defenderWeaponState: 'wielded',
      attackerStartPos: [-2.0, 0, 0.25],
      attackerEndPos: [-0.55, 0, 0.08],
      defenderStartPos: [2.0, 0, -0.25],
      defenderEndPos: [0.95, 0, -0.05],
      hitstopFrames: 3,
      impactStyle: 'halftone_manga',
      impactDurationFrames: 2,
      vfxCues: ['slash_5layer', 'dash_dust', 'speed_lines', 'eye_trails'],
      cameraCue: 'dutch_dash',
      shakeTrauma: 0.66,
      label: 'Quickdraw Blitz',
    },
    {
      id: 'duel_parry_clash',
      startFrame: 122,
      endFrame: 204,
      hitFrames: [164],
      attackerId: a,
      defenderId: b,
      move: 'sword_m1_4hit',
      defenderReaction: 'parry_counter',
      outcome: 'parry_clash',
      element: e1,
      secondaryElement: e2,
      weapon: w1,
      weaponState: 'wielded',
      defenderWeapon: w2,
      defenderWeaponState: 'wielded',
      attackerStartPos: [-0.55, 0, 0.08],
      attackerEndPos: [-0.4, 0, 0.0],
      defenderStartPos: [0.95, 0, -0.05],
      defenderEndPos: [0.85, 0, 0.0],
      hitstopFrames: 5,
      slowMoFactor: 0.28,
      slowMoWindow: [152, 163],
      impactStyle: 'crimson_ink',
      impactDurationFrames: 2,
      vfxCues: ['slash_5layer', 'fire_vortex', 'windup_lightning', 'cel_smoke'],
      cameraCue: 'orbit_hitstop',
      shakeTrauma: 0.86,
      label: 'Blade Clash Orbit',
    },
    {
      id: 'duel_aura_finisher',
      startFrame: 204,
      endFrame: 280,
      hitFrames: [236],
      attackerId: a,
      defenderId: b,
      move: 'aura_unleash',
      defenderReaction: 'knockback_slide',
      outcome: 'finisher',
      element: e1,
      secondaryElement: e2,
      weapon: w1,
      weaponState: 'wielded',
      defenderWeapon: w2,
      defenderWeaponState: 'wielded',
      attackerStartPos: [-0.4, 0, 0.0],
      attackerEndPos: [0.1, 0, 0.0],
      defenderStartPos: [0.85, 0, 0.0],
      defenderEndPos: [2.45, 0, -0.15],
      hitstopFrames: 5,
      impactStyle: 'electric_cyan_void',
      impactDurationFrames: 3,
      vfxCues: ['aura_stand', 'solar_orb', 'cel_smoke', 'slash_5layer', 'speed_lines'],
      floorImpact: {craterRadius: 1.5, debrisCount: 16, lavaGlow: true, position: [0.8, 0, 0]},
      cameraCue: 'aftermath_push',
      shakeTrauma: 0.96,
      label: 'Aura Stand Finisher',
    },
  ];
  return {durationFrames: 280, beats};
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));

  if (args.list) {
    console.log(
      JSON.stringify(
        {
          presets: PRESET_IDS,
          biomes: listBiomes(),
          moods: MOOD_PRESETS,
          fighters: Object.keys(CHARACTER_DEFAULTS),
          weapons: listWeapons().map((w) => ({id: w.id, name: w.name, kind: w.kind})),
          elements: ELEMENT_THEMES,
          moves: ALL_COMBAT_MOVES,
          impactStyles: ALL_IMPACT_STYLES,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (!args.id || !/^[a-z0-9_]+$/.test(args.id)) {
    throw new Error('Provide a valid lowercase slug via --id (matching /^[a-z0-9_]+$/).');
  }

  if (!(args.biome in BIOME_REGISTRY)) {
    throw new Error(
      `Unknown --biome "${args.biome}". Registered biomes: ${Object.keys(BIOME_REGISTRY).join(', ')}`,
    );
  }

  const fighters = buildFighterPair(args.fighters, args.preset, args.element);
  const {durationFrames, beats} = buildPresetBeats(args.preset, fighters[0], fighters[1]);

  const script: CombatScript = {
    id: args.id,
    name: args.name ?? toTitleCase(args.id),
    biomeId: args.biome,
    mood: args.mood,
    fps: 30,
    durationFrames,
    qualityProfile: 'studio_laptop',
    seed: args.seed,
    fighters,
    beats,
  };

  const validation = validateCombatScript(script);
  if (!validation.ok) {
    console.error('CombatScript validation FAILED:');
    for (const err of validation.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const repoRoot = path.resolve(__dirname, '..', '..');
  const outDir = path.join(repoRoot, 'aura_cinema_3d', 'projects', args.id);
  const outPath = path.join(outDir, 'combat_script.json');

  if (!args.dryRun) {
    fs.mkdirSync(outDir, {recursive: true});
    fs.writeFileSync(outPath, `${JSON.stringify(script, null, 2)}\n`, 'utf8');
  }

  console.log(
    JSON.stringify(
      {
        status: args.dryRun ? 'dry_run_valid' : 'forged',
        id: script.id,
        name: script.name,
        preset: args.preset,
        biomeId: script.biomeId,
        mood: script.mood ?? BIOME_REGISTRY[script.biomeId].mood,
        fps: script.fps,
        durationFrames: script.durationFrames,
        durationSec: Number((script.durationFrames / script.fps).toFixed(2)),
        fighters: script.fighters.map((f) => ({
          id: f.id,
          weapon: f.weapon,
          element: f.element,
        })),
        beatCount: script.beats.length,
        hitFrameCount: script.beats.reduce((acc, b) => acc + b.hitFrames.length, 0),
        outPath: args.dryRun ? null : outPath,
        validationOk: true,
      },
      null,
      2,
    ),
  );
}

main();
