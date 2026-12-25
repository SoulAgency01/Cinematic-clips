import {CharacterDNA} from '../engine/types/characterDNA';
import {BIOME_REGISTRY} from '../world/BiomeRegistry';
import {
  ActiveClashState,
  ActiveImpactFrameState,
  ActiveScarState,
  ActiveVfxWindow,
  ALL_COMBAT_MOVES,
  ALL_IMPACT_STYLES,
  CameraTargetState,
  CombatActorFrameState,
  CombatAudioEnvelope,
  CombatBeat,
  CombatExpressionId,
  CombatFighterConfig,
  CombatMoveId,
  CombatScript,
  CompiledFrameState,
  DynamicVfxLightState,
  ElementThemeId,
  SfxCueEvent,
  Vec3Tuple,
  WeaponId,
  WeaponState,
} from './types';
import {resolveClashPoint} from './ClashResolver';
import {getElementTheme, hashString} from './vfx/ElementalThemes';

import rennJson from '../characters/renn.json';
import pipJson from '../characters/pip.json';
import kingJson from '../characters/king.json';

export const CHARACTER_DNA_MAP: Record<string, CharacterDNA> = {
  renn: rennJson as unknown as CharacterDNA,
  pip: pipJson as unknown as CharacterDNA,
  king: kingJson as unknown as CharacterDNA,
};

const VALID_ELEMENTS = new Set<ElementThemeId>([
  'lightning_cyan',
  'solar_gold',
  'crimson_flame',
  'void_purple',
  'frost_blue',
]);

const VALID_WEAPONS = new Set<WeaponId>([
  'katana_azure',
  'royal_greatsword',
  'energy_gauntlets',
  'iron_spear',
  'unarmed',
]);

const VALID_MOVES = new Set<CombatMoveId>(ALL_COMBAT_MOVES);
const VALID_IMPACT_STYLES = new Set<string>(ALL_IMPACT_STYLES);

const DASH_MOVES = new Set<CombatMoveId>([
  'dash_blitz',
  'knockback_slide',
  'sword_draw_slash',
  'dodge_backstep',
]);

const AFTERIMAGE_MOVES = new Set<CombatMoveId>([
  'dash_blitz',
  'dodge_backstep',
  'judgment_cut',
  'vortex_slash_360',
  'knockback_slide',
  'sword_draw_slash',
]);

const EYE_TRAIL_MOVES = new Set<CombatMoveId>([
  'dash_blitz',
  'sword_draw_slash',
  'judgment_cut',
  'vortex_slash_360',
  'aura_unleash',
  'beam_cast',
]);

const MELEE_STRIKE_MOVES = new Set<CombatMoveId>([
  'punch_3hit_combo',
  'uppercut_launch',
  'sword_m1_4hit',
  'sword_draw_slash',
  'judgment_cut',
  'vortex_slash_360',
  'ground_slam',
  'parry_counter',
]);

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: Vec3Tuple, b: Vec3Tuple, t: number): Vec3Tuple {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutQuart(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 4);
}

function isFiniteVec3(v: unknown): v is Vec3Tuple {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Number.isFinite(v[2])
  );
}

function resolveCharacterDna(characterId: string): CharacterDNA {
  return CHARACTER_DNA_MAP[characterId] ?? CHARACTER_DNA_MAP.renn;
}

function inferDefaultDefenderMove(beat: CombatBeat): CombatMoveId {
  if (beat.defenderReaction) return beat.defenderReaction;
  switch (beat.outcome) {
    case 'parry_clash':
      return 'parry_counter';
    case 'blocked':
      return 'guard_block';
    case 'dodged':
      return 'dodge_backstep';
    case 'clean_hit':
    case 'finisher':
      return 'hit_stagger';
    default:
      return 'idle_combat_stance';
  }
}

function getBeatSpanWeight(beat: CombatBeat): number {
  return Math.max(1, beat.endFrame - beat.startFrame);
}

function findHitstopAtFrame(
  beats: CombatBeat[],
  f: number,
): {isHitstop: boolean; hitstopProgress: number; beat?: CombatBeat; hitFrame?: number} {
  for (const beat of beats) {
    if (beat.hitstopFrames <= 0) continue;
    for (const hf of beat.hitFrames) {
      if (f >= hf && f <= hf + beat.hitstopFrames - 1) {
        const progress =
          beat.hitstopFrames <= 1 ? 1 : clamp01((f - hf) / (beat.hitstopFrames - 1));
        return {isHitstop: true, hitstopProgress: progress, beat, hitFrame: hf};
      }
    }
  }
  return {isHitstop: false, hitstopProgress: 0};
}

function findSlowMoScaleAtFrame(beats: CombatBeat[], f: number): number {
  let scale = 1.0;
  for (const beat of beats) {
    if (!beat.slowMoWindow) continue;
    const [s, e] = beat.slowMoWindow;
    if (f >= s && f <= e) {
      const factor = clamp(beat.slowMoFactor ?? 0.25, 0.05, 1.0);
      if (factor < scale) scale = factor;
    }
  }
  return scale;
}

function frameActorSpeed(beats: CombatBeat[], f: number): {
  speed: number;
  isHitstop: boolean;
  hitstopProgress: number;
  slowMoScale: number;
} {
  const hs = findHitstopAtFrame(beats, f);
  if (hs.isHitstop) {
    return {
      speed: 0.0,
      isHitstop: true,
      hitstopProgress: hs.hitstopProgress,
      slowMoScale: 0.0,
    };
  }
  const slowMoScale = findSlowMoScaleAtFrame(beats, f);
  return {
    speed: slowMoScale,
    isHitstop: false,
    hitstopProgress: 0,
    slowMoScale,
  };
}

function findActiveBeatIndex(beats: CombatBeat[], rawFrame: number): number {
  if (beats.length === 0) return -1;
  // Prefer the latest beat whose [startFrame, endFrame) encloses rawFrame
  for (let i = beats.length - 1; i >= 0; i--) {
    const b = beats[i];
    if (rawFrame >= b.startFrame && rawFrame < b.endFrame) {
      return i;
    }
  }
  // If rawFrame is at or past the last beat end, clamp to last beat
  if (rawFrame >= beats[beats.length - 1].endFrame) {
    return beats.length - 1;
  }
  // Otherwise pick first upcoming beat (or closest preceding beat)
  let fallback = 0;
  for (let i = 0; i < beats.length; i++) {
    if (beats[i].startFrame <= rawFrame) fallback = i;
  }
  return fallback;
}

interface FighterTrajectoryState {
  position: Vec3Tuple;
  rotationY: number;
  weapon: WeaponId;
  weaponState: WeaponState;
  weaponDrawProgress: number;
  element: ElementThemeId;
}

function computeActorPositionAtFrame(
  fighter: CombatFighterConfig,
  beats: CombatBeat[],
  activeBeatIdx: number,
  rawFrame: number,
  motionT: number,
  beat?: CombatBeat,
): {position: Vec3Tuple; prevPosition: Vec3Tuple; startPos: Vec3Tuple; endPos: Vec3Tuple} {
  let persisted: Vec3Tuple = [...fighter.startPos] as Vec3Tuple;

  // Replay completed beats before activeBeatIdx so trajectories stay seamless
  for (let i = 0; i < activeBeatIdx; i++) {
    const b = beats[i];
    if (b.attackerId === fighter.id && b.attackerEndPos) {
      persisted = [...b.attackerEndPos] as Vec3Tuple;
    } else if (b.defenderId === fighter.id && b.defenderEndPos) {
      persisted = [...b.defenderEndPos] as Vec3Tuple;
    }
  }

  if (!beat) {
    return {position: persisted, prevPosition: persisted, startPos: persisted, endPos: persisted};
  }

  const isAttacker = beat.attackerId === fighter.id;
  const isDefender = beat.defenderId === fighter.id;

  const startPos: Vec3Tuple = isAttacker
    ? (beat.attackerStartPos ?? persisted)
    : isDefender
      ? (beat.defenderStartPos ?? persisted)
      : persisted;
  const endPos: Vec3Tuple = isAttacker
    ? (beat.attackerEndPos ?? startPos)
    : isDefender
      ? (beat.defenderEndPos ?? startPos)
      : startPos;

  const roleMove = isAttacker
    ? beat.move
    : isDefender
      ? inferDefaultDefenderMove(beat)
      : 'idle_combat_stance';
  const ease = DASH_MOVES.has(roleMove) ? easeOutQuart : easeInOutCubic;

  const curPos = lerpVec3(startPos, endPos, ease(motionT));

  // Estimate instantaneous previous-frame motion for velocity vector
  const span = getBeatSpanWeight(beat);
  const prevT =
    rawFrame <= beat.startFrame
      ? 0
      : clamp01(motionT - 1 / span);
  const prevPos = lerpVec3(startPos, endPos, ease(prevT));

  return {position: curPos, prevPosition: prevPos, startPos, endPos};
}

function computeWeaponState(
  fighter: CombatFighterConfig,
  beats: CombatBeat[],
  activeBeatIdx: number,
  motionT: number,
): {weapon: WeaponId; weaponState: WeaponState; drawProgress: number} {
  let weapon: WeaponId = fighter.weapon;
  let drawProgress = weapon === 'unarmed' ? 0 : 1;
  let weaponState: WeaponState = weapon === 'unarmed' ? 'holstered' : 'wielded';

  // If the very first beat starts holstered or drawing for this fighter, respect it immediately
  for (let i = 0; i < activeBeatIdx; i++) {
    const b = beats[i];
    if (b.attackerId === fighter.id) {
      if (b.weapon) weapon = b.weapon;
      if (b.weaponState) {
        weaponState = b.weaponState;
        drawProgress =
          b.weaponState === 'holstered' || b.weaponState === 'sheathing' ? 0 : 1;
      }
    } else if (b.defenderId === fighter.id) {
      if (b.defenderWeapon) weapon = b.defenderWeapon;
      if (b.defenderWeaponState) {
        weaponState = b.defenderWeaponState;
        drawProgress =
          b.defenderWeaponState === 'holstered' || b.defenderWeaponState === 'sheathing'
            ? 0
            : 1;
      }
    }
  }

  const activeBeat = activeBeatIdx >= 0 ? beats[activeBeatIdx] : undefined;
  if (activeBeat) {
    let explicitState: WeaponState | undefined;
    if (activeBeat.attackerId === fighter.id) {
      if (activeBeat.weapon) weapon = activeBeat.weapon;
      explicitState = activeBeat.weaponState;
    } else if (activeBeat.defenderId === fighter.id) {
      if (activeBeat.defenderWeapon) weapon = activeBeat.defenderWeapon;
      explicitState = activeBeat.defenderWeaponState;
    }

    if (weapon === 'unarmed') {
      return {weapon: 'unarmed', weaponState: 'holstered', drawProgress: 0};
    }

    if (explicitState) {
      weaponState = explicitState;
      if (explicitState === 'holstered') {
        drawProgress = 0;
      } else if (explicitState === 'wielded') {
        drawProgress = 1;
      } else if (explicitState === 'drawing') {
        drawProgress = easeOutQuart(clamp01(motionT / 0.36));
      } else if (explicitState === 'sheathing') {
        drawProgress = 1 - easeInOutCubic(clamp01((motionT - 0.5) / 0.48));
      }
    }
  }

  return {weapon, weaponState, drawProgress: clamp01(drawProgress)};
}

function computeHitFlashIntensity(
  fighterId: string,
  beats: CombatBeat[],
  rawFrame: number,
): number {
  const cleanCurve = [0.74, 0.44, 0.18];
  const parryCurve = [0.08, 0.03, 0.0];
  const blockCurve = [0.14, 0.05, 0.0];
  let best = 0;

  for (const b of beats) {
    const isDefender = b.defenderId === fighterId;
    const isAttacker = b.attackerId === fighterId;
    if (!isDefender && !isAttacker) continue;

    for (const hf of b.hitFrames) {
      const delta = rawFrame - hf;
      if (delta < 0 || delta > 2) continue;

      if (isDefender && (b.outcome === 'clean_hit' || b.outcome === 'finisher')) {
        best = Math.max(best, cleanCurve[delta]);
      } else if (b.outcome === 'parry_clash') {
        best = Math.max(best, parryCurve[delta]);
      } else if (isDefender && b.outcome === 'blocked') {
        best = Math.max(best, blockCurve[delta]);
      }
    }
  }

  return clamp01(best);
}

function computeExpression(
  move: CombatMoveId,
  isAttacker: boolean,
  weaponState: WeaponState,
  hitFlashIntensity: number,
  motionT: number,
  beatIdx: number,
): CombatExpressionId {
  if (hitFlashIntensity >= 0.4 || move === 'hit_stagger' || move === 'knockback_slide') {
    return 'hit_shock';
  }
  if (weaponState === 'sheathing') {
    return 'smirk_half';
  }
  if (
    move === 'power_up_charge' ||
    move === 'aura_unleash' ||
    move === 'beam_cast' ||
    move === 'judgment_cut'
  ) {
    return 'battle_snarl';
  }
  if (move === 'guard_block' || move === 'parry_counter') {
    return 'grit_teeth';
  }
  if (isAttacker && MELEE_STRIKE_MOVES.has(move) && motionT > 0.12 && motionT < 0.78) {
    return 'grit_teeth';
  }
  if (move === 'idle_combat_stance' && beatIdx <= 0 && !isAttacker) {
    return 'neutral';
  }
  return 'focused_glare';
}

function sampleAudioSpike(envelope: CombatAudioEnvelope | undefined, rawFrame: number): number {
  if (!envelope) return 0;
  const idx = clamp(Math.floor(rawFrame), 0, Math.max(0, envelope.impactSpike.length - 1));
  return clamp01(envelope.impactSpike[idx] ?? 0);
}

function sampleAudioSubBass(envelope: CombatAudioEnvelope | undefined, rawFrame: number): number {
  if (!envelope) return 0;
  const idx = clamp(Math.floor(rawFrame), 0, Math.max(0, envelope.subBass.length - 1));
  return clamp01(envelope.subBass[idx] ?? 0);
}

/**
 * Validates a CombatScript prior to rendering or CLI output.
 */
export function validateCombatScript(
  script: CombatScript,
): {ok: boolean; errors: string[]} {
  const errors: string[] = [];

  if (!script || typeof script !== 'object') {
    return {ok: false, errors: ['CombatScript must be a non-null object.']};
  }
  if (!script.id || !/^[a-z0-9_]+$/.test(script.id)) {
    errors.push(`Invalid script.id "${script.id}". Expected lowercase slug matching /^[a-z0-9_]+$/.`);
  }
  if (!script.name || typeof script.name !== 'string') {
    errors.push('script.name must be a non-empty string.');
  }
  if (!Number.isFinite(script.fps) || script.fps <= 0) {
    errors.push(`script.fps must be > 0 (got ${script.fps}).`);
  }
  if (!Number.isInteger(script.durationFrames) || script.durationFrames < 1) {
    errors.push(`script.durationFrames must be an integer >= 1 (got ${script.durationFrames}).`);
  }
  if (!(script.biomeId in BIOME_REGISTRY)) {
    errors.push(
      `Unknown script.biomeId "${script.biomeId}". Registered biomes: ${Object.keys(BIOME_REGISTRY).join(', ')}.`,
    );
  }
  if (script.qualityProfile !== 'studio_laptop' && script.qualityProfile !== 'ultra_cinematic') {
    errors.push(`Invalid script.qualityProfile "${String(script.qualityProfile)}".`);
  }

  if (!Array.isArray(script.fighters) || script.fighters.length === 0) {
    errors.push('script.fighters must contain at least 1 fighter.');
  }
  const fighterIds = new Set<string>();
  for (const f of script.fighters ?? []) {
    if (!f.id || typeof f.id !== 'string') {
      errors.push('Every fighter must have a non-empty string id.');
      continue;
    }
    if (fighterIds.has(f.id)) {
      errors.push(`Duplicate fighter id "${f.id}".`);
    }
    fighterIds.add(f.id);

    if (!f.characterId || !(f.characterId in CHARACTER_DNA_MAP)) {
      errors.push(
        `Fighter "${f.id}" references unknown characterId "${f.characterId}". Known: ${Object.keys(CHARACTER_DNA_MAP).join(', ')}.`,
      );
    }
    if (!isFiniteVec3(f.startPos)) {
      errors.push(`Fighter "${f.id}" has invalid startPos.`);
    }
    if (!Number.isFinite(f.startRotY)) {
      errors.push(`Fighter "${f.id}" has non-finite startRotY.`);
    }
    if (!VALID_WEAPONS.has(f.weapon)) {
      errors.push(`Fighter "${f.id}" has invalid weapon "${f.weapon}".`);
    }
    if (!VALID_ELEMENTS.has(f.element)) {
      errors.push(`Fighter "${f.id}" has invalid element "${f.element}".`);
    }
  }

  if (!Array.isArray(script.beats) || script.beats.length === 0) {
    errors.push('script.beats must contain at least 1 beat.');
  }
  const beatIds = new Set<string>();
  for (const b of script.beats ?? []) {
    if (!b.id || typeof b.id !== 'string') {
      errors.push('Every beat must have a non-empty string id.');
      continue;
    }
    if (beatIds.has(b.id)) {
      errors.push(`Duplicate beat id "${b.id}".`);
    }
    beatIds.add(b.id);

    if (
      !Number.isFinite(b.startFrame) ||
      !Number.isFinite(b.endFrame) ||
      b.startFrame < 0 ||
      b.endFrame <= b.startFrame ||
      b.endFrame > script.durationFrames
    ) {
      errors.push(
        `Beat "${b.id}" has invalid frame range [${b.startFrame}, ${b.endFrame}] for durationFrames=${script.durationFrames}.`,
      );
    }
    if (!fighterIds.has(b.attackerId)) {
      errors.push(`Beat "${b.id}" references unknown attackerId "${b.attackerId}".`);
    }
    if (b.defenderId !== undefined && !fighterIds.has(b.defenderId)) {
      errors.push(`Beat "${b.id}" references unknown defenderId "${b.defenderId}".`);
    }
    if (!VALID_MOVES.has(b.move)) {
      errors.push(`Beat "${b.id}" has unknown move "${b.move}".`);
    }
    if (b.defenderReaction !== undefined && !VALID_MOVES.has(b.defenderReaction)) {
      errors.push(`Beat "${b.id}" has unknown defenderReaction "${b.defenderReaction}".`);
    }
    if (!VALID_ELEMENTS.has(b.element)) {
      errors.push(`Beat "${b.id}" has unknown element "${b.element}".`);
    }
    if (b.secondaryElement !== undefined && !VALID_ELEMENTS.has(b.secondaryElement)) {
      errors.push(`Beat "${b.id}" has unknown secondaryElement "${b.secondaryElement}".`);
    }
    if (b.weapon !== undefined && !VALID_WEAPONS.has(b.weapon)) {
      errors.push(`Beat "${b.id}" has unknown weapon "${b.weapon}".`);
    }
    if (b.defenderWeapon !== undefined && !VALID_WEAPONS.has(b.defenderWeapon)) {
      errors.push(`Beat "${b.id}" has unknown defenderWeapon "${b.defenderWeapon}".`);
    }
    if (!Number.isFinite(b.hitstopFrames) || b.hitstopFrames < 0) {
      errors.push(`Beat "${b.id}" has invalid hitstopFrames (${b.hitstopFrames}).`);
    }
    if (b.impactStyle !== undefined && !VALID_IMPACT_STYLES.has(b.impactStyle)) {
      errors.push(`Beat "${b.id}" has unknown impactStyle "${b.impactStyle}".`);
    }
    if (b.slowMoWindow !== undefined) {
      if (
        !Array.isArray(b.slowMoWindow) ||
        b.slowMoWindow.length !== 2 ||
        !Number.isFinite(b.slowMoWindow[0]) ||
        !Number.isFinite(b.slowMoWindow[1]) ||
        b.slowMoWindow[0] > b.slowMoWindow[1]
      ) {
        errors.push(`Beat "${b.id}" has invalid slowMoWindow.`);
      }
    }
    if (
      b.slowMoFactor !== undefined &&
      (!Number.isFinite(b.slowMoFactor) || b.slowMoFactor <= 0 || b.slowMoFactor > 1)
    ) {
      errors.push(`Beat "${b.id}" has invalid slowMoFactor (${b.slowMoFactor}); expected (0, 1].`);
    }
    for (const hf of b.hitFrames ?? []) {
      if (!Number.isFinite(hf) || hf < b.startFrame || hf > b.endFrame) {
        errors.push(
          `Beat "${b.id}" has hitFrame ${hf} outside [${b.startFrame}, ${b.endFrame}].`,
        );
      }
    }
    if (b.attackerStartPos && !isFiniteVec3(b.attackerStartPos)) {
      errors.push(`Beat "${b.id}" has invalid attackerStartPos.`);
    }
    if (b.attackerEndPos && !isFiniteVec3(b.attackerEndPos)) {
      errors.push(`Beat "${b.id}" has invalid attackerEndPos.`);
    }
    if (b.defenderStartPos && !isFiniteVec3(b.defenderStartPos)) {
      errors.push(`Beat "${b.id}" has invalid defenderStartPos.`);
    }
    if (b.defenderEndPos && !isFiniteVec3(b.defenderEndPos)) {
      errors.push(`Beat "${b.id}" has invalid defenderEndPos.`);
    }
    if (b.floorImpact) {
      if (!Number.isFinite(b.floorImpact.craterRadius) || b.floorImpact.craterRadius <= 0) {
        errors.push(`Beat "${b.id}" floorImpact.craterRadius must be > 0.`);
      }
      if (!Number.isFinite(b.floorImpact.debrisCount) || b.floorImpact.debrisCount < 0) {
        errors.push(`Beat "${b.id}" floorImpact.debrisCount must be >= 0.`);
      }
      if (b.floorImpact.position && !isFiniteVec3(b.floorImpact.position)) {
        errors.push(`Beat "${b.id}" floorImpact.position is invalid.`);
      }
    }
  }

  return {ok: errors.length === 0, errors};
}

/**
 * 100% pure deterministic frame compiler producing all actor, clash, scar,
 * light, VFX, camera, shake, speed-line, and SFX state for a single rawFrame.
 */
export function evaluateCombatFrame(
  script: CombatScript,
  rawFrameInput: number,
  audioEnvelope?: CombatAudioEnvelope,
): CompiledFrameState {
  const fps = Math.max(1, script.fps || 30);
  const maxFrame = Math.max(0, (script.durationFrames || 1) - 1);
  const rawFrame = clamp(Math.floor(rawFrameInput), 0, maxFrame);

  // Split-clock real-time axes (never freeze during hitstop or slow-mo!)
  const cameraAnimTime = rawFrame / fps;
  const vfxAnimTime = rawFrame / fps;

  const beats = script.beats;
  const activeBeatIndex = findActiveBeatIndex(beats, rawFrame);
  const activeBeat = activeBeatIndex >= 0 ? beats[activeBeatIndex] : undefined;

  // Split-clock actor animation axis: deterministically integrate [0..rawFrame]
  let actorAnimFrame = 0;
  for (let f = 0; f < rawFrame; f++) {
    actorAnimFrame += frameActorSpeed(beats, f).speed;
  }

  const curClock = frameActorSpeed(beats, rawFrame);
  const isHitstop = curClock.isHitstop;
  const hitstopProgress = curClock.hitstopProgress;
  const slowMoScale = isHitstop ? 0.0 : curClock.slowMoScale;

  // Beat-local dilated time (freezes during hitstop, scales during slowMoWindow)
  let activeBeatLocalFrame = 0;
  let activeBeatTotalDilated = 1;
  if (activeBeat) {
    activeBeatTotalDilated = 0;
    for (let f = activeBeat.startFrame; f < activeBeat.endFrame; f++) {
      const s = frameActorSpeed(beats, f).speed;
      activeBeatTotalDilated += s;
      if (f < rawFrame) {
        activeBeatLocalFrame += s;
      }
    }
    if (activeBeatTotalDilated <= 0.001) {
      activeBeatTotalDilated = getBeatSpanWeight(activeBeat);
      activeBeatLocalFrame = clamp(rawFrame - activeBeat.startFrame, 0, activeBeatTotalDilated);
    }
  }

  const beatRawProgress = activeBeat
    ? clamp01((rawFrame - activeBeat.startFrame) / getBeatSpanWeight(activeBeat))
    : 0;
  const beatMotionT = activeBeat
    ? clamp01(activeBeatLocalFrame / Math.max(0.001, activeBeatTotalDilated))
    : 0;

  // First pass: positions, weapon states, hit flash, base fields
  const trajectoryById = new Map<string, FighterTrajectoryState>();
  const posResultById = new Map<
    string,
    {position: Vec3Tuple; prevPosition: Vec3Tuple; startPos: Vec3Tuple; endPos: Vec3Tuple}
  >();
  const weaponResultById = new Map<
    string,
    {weapon: WeaponId; weaponState: WeaponState; drawProgress: number}
  >();

  for (const fighter of script.fighters) {
    const posRes = computeActorPositionAtFrame(
      fighter,
      beats,
      activeBeatIndex,
      rawFrame,
      beatMotionT,
      activeBeat,
    );
    const wRes = computeWeaponState(fighter, beats, activeBeatIndex, beatMotionT);
    posResultById.set(fighter.id, posRes);
    weaponResultById.set(fighter.id, wRes);
    trajectoryById.set(fighter.id, {
      position: posRes.position,
      rotationY: fighter.startRotY,
      weapon: wRes.weapon,
      weaponState: wRes.weaponState,
      weaponDrawProgress: wRes.drawProgress,
      element:
        activeBeat && activeBeat.attackerId === fighter.id
          ? activeBeat.element
          : activeBeat && activeBeat.defenderId === fighter.id && activeBeat.secondaryElement
            ? activeBeat.secondaryElement
            : fighter.element,
    });
  }

  const subBass = sampleAudioSubBass(audioEnvelope, rawFrame);
  const audioSpike = sampleAudioSpike(audioEnvelope, rawFrame);

  // Build dynamic element rim tint from active beat
  const secondaryTheme = getElementTheme(
    activeBeat?.secondaryElement ?? activeBeat?.element ?? script.fighters[0]?.element,
  );

  // Build complete CombatActorFrameState per fighter
  const actorStates: Record<string, CombatActorFrameState> = {};
  for (const fighter of script.fighters) {
    const posRes = posResultById.get(fighter.id)!;
    const wRes = weaponResultById.get(fighter.id)!;
    const traj = trajectoryById.get(fighter.id)!;

    // Nearest opponent position (for facing & clash alignment)
    let opponentPos: Vec3Tuple = [
      posRes.position[0] + Math.sin(fighter.startRotY) * 2.0,
      posRes.position[1],
      posRes.position[2] + Math.cos(fighter.startRotY) * 2.0,
    ];
    let bestDist = Infinity;
    for (const other of script.fighters) {
      if (other.id === fighter.id) continue;
      const oPos = posResultById.get(other.id)!.position;
      const d = Math.hypot(oPos[0] - posRes.position[0], oPos[2] - posRes.position[2]);
      if (d < bestDist) {
        bestDist = d;
        opponentPos = oPos;
      }
    }

    const dx = opponentPos[0] - posRes.position[0];
    const dz = opponentPos[2] - posRes.position[2];
    const rotationY = bestDist > 0.05 && bestDist < Infinity ? Math.atan2(dx, dz) : fighter.startRotY;

    const isAttacker = activeBeat ? activeBeat.attackerId === fighter.id : false;
    const isDefender = activeBeat ? activeBeat.defenderId === fighter.id : false;

    const move: CombatMoveId = activeBeat
      ? isAttacker
        ? activeBeat.move
        : isDefender
          ? inferDefaultDefenderMove(activeBeat)
          : 'idle_combat_stance'
      : 'idle_combat_stance';

    const velX = isHitstop ? 0 : (posRes.position[0] - posRes.prevPosition[0]) * fps;
    const velY = isHitstop ? 0 : (posRes.position[1] - posRes.prevPosition[1]) * fps;
    const velZ = isHitstop ? 0 : (posRes.position[2] - posRes.prevPosition[2]) * fps;
    const speed = Math.hypot(velX, velZ);

    const hitFlashIntensity = computeHitFlashIntensity(fighter.id, beats, rawFrame);
    const expression = computeExpression(
      move,
      isAttacker,
      wRes.weaponState,
      hitFlashIntensity,
      beatMotionT,
      activeBeatIndex,
    );

    const hasEyeTrailCue = Boolean(activeBeat?.vfxCues?.includes('eye_trails'));
    const eyeTrailActive =
      EYE_TRAIL_MOVES.has(move) || speed > 1.85 || (isAttacker && hasEyeTrailCue) || isHitstop;

    const afterimageIntensity = AFTERIMAGE_MOVES.has(move)
      ? clamp01(0.55 + Math.sin(beatMotionT * Math.PI) * 0.4 + (isHitstop ? 0.15 : 0))
      : speed > 2.2
        ? clamp01((speed - 2.0) * 0.25)
        : 0;

    // Smear peaks right across strike apex around each hitFrame
    let smearIntensity = 0;
    if (isAttacker && activeBeat && MELEE_STRIKE_MOVES.has(move)) {
      for (const hf of activeBeat.hitFrames) {
        const d = rawFrame - hf;
        if (d >= -3 && d <= 2) {
          smearIntensity = Math.max(smearIntensity, 1 - Math.abs(d + 0.5) / 3.5);
        }
      }
      if (smearIntensity === 0 && move === 'vortex_slash_360') {
        smearIntensity = Math.sin(beatMotionT * Math.PI) * 0.72;
      }
    }

    const baseCharge =
      move === 'power_up_charge' ||
      move === 'aura_unleash' ||
      move === 'beam_cast' ||
      move === 'judgment_cut' ||
      move === 'vortex_slash_360'
        ? 0.92
        : isAttacker && wRes.drawProgress > 0.3
          ? 0.62
          : wRes.drawProgress > 0.3
            ? 0.32
            : 0.18;
    const elementCharge = clamp01(baseCharge + subBass * 0.12 + (isHitstop ? 0.18 : 0));

    const fighterTheme = getElementTheme(traj.element);
    const rimTintHex = isAttacker ? fighterTheme.primaryHex : secondaryTheme.primaryHex;
    const rimTintIntensity = clamp01(
      0.34 + elementCharge * 0.42 + (isHitstop ? 0.28 : 0) + audioSpike * 0.14,
    );

    const eyeGlowIntensity = clamp(
      0.85 +
        elementCharge * 0.75 +
        (eyeTrailActive ? 0.35 : 0) +
        (isHitstop ? 0.3 : 0) +
        subBass * 0.2,
      0.5,
      2.3,
    );

    const grounded = move !== 'uppercut_launch' || beatMotionT < 0.18 || beatMotionT > 0.85;

    actorStates[fighter.id] = {
      id: fighter.id,
      characterId: fighter.characterId,
      position: posRes.position,
      rotationY,
      velocity: [velX, velY, velZ],
      move,
      moveProgress: beatMotionT,
      localFrame: activeBeatLocalFrame,
      beatDurationFrames: activeBeat ? getBeatSpanWeight(activeBeat) : 30,
      weapon: wRes.weapon,
      weaponState: wRes.weaponState,
      weaponDrawProgress: wRes.drawProgress,
      element: traj.element,
      elementCharge,
      expression,
      eyeGlowEnabled: true,
      eyeGlowHex: fighter.eyeGlowHex,
      eyeGlowIntensity,
      eyeTrailActive,
      hitFlashIntensity,
      afterimageIntensity,
      smearIntensity: clamp01(smearIntensity),
      rimTintHex,
      rimTintIntensity,
      isAttacker,
      opponentPosition: opponentPos,
      grounded,
    };
  }

  // Resolve active clashes using ClashResolver (exact ActorRig FK blade-to-blade midpoint!)
  const activeClashes: ActiveClashState[] = [];
  for (const b of beats) {
    if (
      b.outcome !== 'parry_clash' &&
      b.outcome !== 'clean_hit' &&
      b.outcome !== 'blocked' &&
      b.outcome !== 'finisher'
    ) {
      continue;
    }

    const att = actorStates[b.attackerId];
    if (!att) continue;
    const def = b.defenderId ? actorStates[b.defenderId] : undefined;
    const attDna = resolveCharacterDna(att.characterId);
    const defDna = def ? resolveCharacterDna(def.characterId) : undefined;
    const clashKind: 'parry_clash' | 'clean_hit' | 'blocked' =
      b.outcome === 'finisher' ? 'clean_hit' : b.outcome;

    for (let hi = 0; hi < b.hitFrames.length; hi++) {
      const hf = b.hitFrames[hi];
      const ageFrames = rawFrame - hf;
      const keepAlive = Math.max(24, b.hitstopFrames + 18);
      if (ageFrames < 0 || ageFrames > keepAlive) continue;

      const resolved = resolveClashPoint(att, attDna, def, defDna, clashKind);
      const decay = 1 - clamp01(ageFrames / keepAlive);
      const intensity = clamp01(
        (b.outcome === 'finisher' ? 1.0 : b.outcome === 'parry_clash' ? 0.96 : 0.85) *
          (0.38 + decay * 0.62),
      );

      activeClashes.push({
        id: `${b.id}_clash_${hi}`,
        beatId: b.id,
        kind: clashKind,
        point: resolved.point,
        normal: resolved.normal,
        startFrame: hf,
        localFrame: Math.min(ageFrames, Math.max(0, b.hitstopFrames)),
        ageFrames,
        element: b.element,
        secondaryElement: b.secondaryElement,
        intensity,
        attackerId: b.attackerId,
        defenderId: b.defenderId,
      });

      // Expose resolved clash anchor back onto participating actorStates for IK/FX locking
      if (rawFrame >= hf - 1 && rawFrame <= hf + b.hitstopFrames + 2) {
        att.clashTargetWorld = resolved.point;
        if (def) def.clashTargetWorld = resolved.point;
      }
    }
  }

  // Active Impact Frame:
  // For parry_clash beats with hitstopFrames >= 3, start at hf + 2 so hf shows crisp
  // crossing blade sparks first, then the ink impact frame punches right inside hitstop!
  let activeImpactFrame: ActiveImpactFrameState | undefined;
  for (const b of beats) {
    if (!b.impactStyle) continue;
    const dur = Math.max(1, b.impactDurationFrames ?? 2);
    const delay = b.outcome === 'parry_clash' && b.hitstopFrames >= 3 ? 2 : 0;

    for (let hi = 0; hi < b.hitFrames.length; hi++) {
      const hf = b.hitFrames[hi];
      const start = hf + delay;
      if (rawFrame >= start && rawFrame < start + dur) {
        const local = rawFrame - start;
        const matchingClash = activeClashes.find((c) => c.beatId === b.id && c.startFrame === hf);
        const attPos = actorStates[b.attackerId]?.position ?? [0, 0, 0];
        const defPos = (b.defenderId && actorStates[b.defenderId]?.position) || attPos;
        const focusPoint: Vec3Tuple = matchingClash
          ? matchingClash.point
          : [
              (attPos[0] + defPos[0]) * 0.5,
              Math.max(attPos[1], defPos[1]) + 1.25,
              (attPos[2] + defPos[2]) * 0.5,
            ];
        activeImpactFrame = {
          style: b.impactStyle,
          intensity: clamp01(1 - (local / Math.max(1, dur)) * 0.22),
          focusPoint,
          element: b.element,
          localFrame: local,
          durationFrames: dur,
        };
      }
    }
  }

  // Persistent Battle Scars (cooling molten lava cracks over ~90 frames)
  const activeScars: ActiveScarState[] = [];
  for (let bi = 0; bi < beats.length; bi++) {
    const b = beats[bi];
    if (!b.floorImpact) continue;
    const triggerFrame = b.hitFrames[0] ?? b.endFrame;
    if (rawFrame < triggerFrame) continue;

    const ageFrames = rawFrame - triggerFrame;
    const defPos = b.defenderId ? actorStates[b.defenderId]?.position : undefined;
    const attPos = actorStates[b.attackerId]?.position ?? [0, 0, 0];
    const rawPos: Vec3Tuple = b.floorImpact.position ?? defPos ?? attPos;
    const heat = clamp01(1 - ageFrames / 90);

    activeScars.push({
      id: `${b.id}_scar`,
      createdAtFrame: triggerFrame,
      ageFrames,
      position: [rawPos[0], 0, rawPos[2]],
      craterRadius: b.floorImpact.craterRadius,
      debrisCount: b.floorImpact.debrisCount,
      lavaGlow: b.floorImpact.lavaGlow,
      element: b.element,
      seed: (script.seed ?? 1337) + hashString(b.id) % 10000 + bi * 97,
      heat,
    });
  }

  // Active VFX windows across active beat (and brief lingering window for slashes/explosions)
  const activeVfx: ActiveVfxWindow[] = [];
  for (const b of beats) {
    if (!b.vfxCues || b.vfxCues.length === 0) continue;
    const linger = b.floorImpact ? 45 : 8;
    if (rawFrame < b.startFrame || rawFrame > b.endFrame + linger) continue;

    const span = getBeatSpanWeight(b);
    const progress = clamp01((rawFrame - b.startFrame) / span);
    const ageFrames = rawFrame - b.startFrame;
    const att = actorStates[b.attackerId];
    const def = b.defenderId ? actorStates[b.defenderId] : undefined;
    const origin: Vec3Tuple = att ? [...att.position] as Vec3Tuple : [0, 0, 0];
    const target: Vec3Tuple = def
      ? [...def.position] as Vec3Tuple
      : att
        ? [...att.opponentPosition] as Vec3Tuple
        : [0, 0, -2];
    const isLinger = rawFrame > b.endFrame;
    const fadeOut = isLinger ? clamp01(1 - (rawFrame - b.endFrame) / linger) : 1;

    for (const cue of b.vfxCues) {
      if (isLinger && cue !== 'cel_smoke' && cue !== 'dash_dust') continue;
      activeVfx.push({
        beatId: b.id,
        cue,
        startFrame: b.startFrame,
        endFrame: b.endFrame,
        hitFrames: b.hitFrames,
        progress,
        ageFrames,
        element: b.element,
        secondaryElement: b.secondaryElement,
        origin,
        target,
        attackerId: b.attackerId,
        defenderId: b.defenderId,
        intensity: clamp01((b.shakeTrauma ?? 0.75) * 0.45 + 0.55) * fadeOut,
        move: b.move,
      });
    }
  }

  // Dynamic pooled VFX lights (capped at 6, prioritized by visual brightness)
  const candidateLights: DynamicVfxLightState[] = [];
  for (const c of activeClashes) {
    if (c.intensity < 0.08) continue;
    const theme = getElementTheme(c.element);
    candidateLights.push({
      id: `light_${c.id}`,
      position: [c.point[0], Math.max(0.4, c.point[1]), c.point[2]],
      colorHex: c.ageFrames <= 2 ? theme.coreHex : theme.primaryHex,
      intensity: c.intensity * (c.ageFrames <= 3 ? 3.8 : 2.1),
      distance: 10.5,
      decay: 1.75,
    });
  }

  for (const v of activeVfx) {
    const theme = getElementTheme(v.element);
    const mid: Vec3Tuple = [
      (v.origin[0] + v.target[0]) * 0.5,
      Math.max(1.1, (v.origin[1] + v.target[1]) * 0.5 + 1.2),
      (v.origin[2] + v.target[2]) * 0.5,
    ];
    if (
      v.cue === 'windup_lightning' ||
      v.cue === 'fire_vortex' ||
      v.cue === 'solar_orb' ||
      v.cue === 'aura_stand' ||
      v.cue === 'energy_beam' ||
      v.cue === 'judgment_cut'
    ) {
      const lPos: Vec3Tuple =
        v.cue === 'windup_lightning' || v.cue === 'aura_stand'
          ? [v.origin[0], v.origin[1] + (v.cue === 'aura_stand' ? 2.1 : 1.15), v.origin[2]]
          : v.cue === 'solar_orb'
            ? [mid[0], mid[1] + 0.65, mid[2]]
            : mid;
      const flicker =
        v.cue === 'windup_lightning'
          ? 0.72 + Math.abs(Math.sin(rawFrame * 1.9 + hashString(v.beatId) * 0.1)) * 0.58
          : 1.0;
      candidateLights.push({
        id: `light_${v.beatId}_${v.cue}`,
        position: lPos,
        colorHex: v.cue === 'solar_orb' ? theme.lightHex : theme.primaryHex,
        intensity: clamp(v.intensity * (v.cue === 'energy_beam' ? 3.4 : 2.4) * flicker, 0, 4.4),
        distance: v.cue === 'aura_stand' || v.cue === 'solar_orb' ? 14 : 11,
        decay: 1.75,
      });
    }
  }

  for (const s of activeScars) {
    if (!s.lavaGlow || s.heat <= 0.08) continue;
    const theme = getElementTheme(s.element);
    candidateLights.push({
      id: `light_${s.id}`,
      position: [s.position[0], 0.45, s.position[2]],
      colorHex: s.heat > 0.5 ? '#ff7a28' : theme.secondaryHex,
      intensity: s.heat * 3.4,
      distance: 8.5,
      decay: 1.8,
    });
  }

  candidateLights.sort((a, b) => b.intensity - a.intensity);
  const dynamicLights = candidateLights.slice(0, 6);

  // Camera shake trauma & snappy Impact FOV Punch
  let shakeTrauma = 0;
  let fovPunch = 0;
  for (const b of beats) {
    const baseTrauma = b.shakeTrauma ?? (b.outcome === 'finisher' ? 0.92 : b.outcome === 'parry_clash' ? 0.8 : 0.65);
    for (const hf of b.hitFrames) {
      const delta = rawFrame - hf;
      if (delta >= 0 && delta < 30) {
        shakeTrauma += baseTrauma * Math.exp(-delta / 7.5);
      }
      if (delta >= 0 && delta < 8) {
        const peakDeg =
          b.outcome === 'finisher' ? 10.0 : b.outcome === 'parry_clash' ? 9.0 : 7.5;
        fovPunch = Math.max(fovPunch, peakDeg * Math.pow(1 - delta / 8, 1.75));
      }
    }
  }
  if (
    activeBeat &&
    (activeBeat.move === 'power_up_charge' ||
      activeBeat.move === 'beam_cast' ||
      activeBeat.move === 'aura_unleash')
  ) {
    shakeTrauma += 0.16 + subBass * 0.18;
  }
  shakeTrauma = clamp01(shakeTrauma);

  // Speed line intensity
  let speedLineIntensity = 0;
  if (activeBeat) {
    if (activeBeat.vfxCues?.includes('speed_lines')) {
      speedLineIntensity = Math.max(speedLineIntensity, 0.58 + Math.sin(beatRawProgress * Math.PI) * 0.34);
    }
    if (activeBeat.move === 'dash_blitz' || activeBeat.move === 'judgment_cut' || activeBeat.move === 'beam_cast') {
      speedLineIntensity = Math.max(speedLineIntensity, 0.72);
    }
    if (isHitstop) {
      speedLineIntensity = Math.max(speedLineIntensity, 0.9);
    }
    if (activeBeat.move === 'idle_combat_stance' && !activeBeat.vfxCues?.includes('speed_lines')) {
      speedLineIntensity = 0;
    }
  }
  speedLineIntensity = clamp01(speedLineIntensity);

  // Camera Target framing
  const primaryActor =
    (activeBeat && actorStates[activeBeat.attackerId]) ||
    actorStates[script.fighters[0].id];
  const secondaryActor =
    (activeBeat?.defenderId && actorStates[activeBeat.defenderId]) ||
    script.fighters.map((f) => actorStates[f.id]).find((a) => a.id !== primaryActor.id) ||
    primaryActor;

  const matchingBeatClash = activeBeat
    ? activeClashes.find((c) => c.beatId === activeBeat.id)
    : undefined;
  const focusPoint: Vec3Tuple = matchingBeatClash
    ? matchingBeatClash.point
    : [
        (primaryActor.position[0] + secondaryActor.position[0]) * 0.5,
        Math.max(primaryActor.position[1], secondaryActor.position[1]) + 1.18,
        (primaryActor.position[2] + secondaryActor.position[2]) * 0.5,
      ];

  const cue = activeBeat?.cameraCue ?? 'wide_duel';
  const dutchDeg =
    cue === 'dutch_dash'
      ? (activeBeatIndex % 2 === 0 ? 7.5 : -7.5)
      : cue === 'judgment_split'
        ? 5.0
        : cue === 'orbit_hitstop'
          ? -3.5
          : 0;

  const cameraTarget: CameraTargetState = {
    cue,
    beatId: activeBeat?.id ?? 'default',
    beatProgress: beatRawProgress,
    beatStartFrame: activeBeat?.startFrame ?? 0,
    beatEndFrame: activeBeat?.endFrame ?? Math.max(1, script.durationFrames),
    primaryPos: primaryActor.position,
    secondaryPos: secondaryActor.position,
    focusPoint,
    attackerForward: [Math.sin(primaryActor.rotationY), 0, Math.cos(primaryActor.rotationY)],
    fovPunch,
    dutchDeg,
    hitstopProgress,
    isHitstop,
    slowMoScale,
  };

  // Deterministic SFX cue list scoped to the active beat up to rawFrame
  const sfxCues: SfxCueEvent[] = [];
  if (activeBeat) {
    if (activeBeat.weaponState === 'drawing') {
      sfxCues.push({
        frame: activeBeat.startFrame,
        kind: 'blade_draw',
        intensity: 0.72,
        element: activeBeat.element,
      });
    } else if (activeBeat.weaponState === 'sheathing') {
      sfxCues.push({
        frame: Math.min(activeBeat.endFrame - 1, activeBeat.startFrame + Math.round(getBeatSpanWeight(activeBeat) * 0.85)),
        kind: 'sheathe_click',
        intensity: 0.65,
        element: activeBeat.element,
      });
    }
    if (activeBeat.vfxCues?.includes('windup_lightning')) {
      sfxCues.push({
        frame: activeBeat.startFrame + 2,
        kind: 'lightning_charge',
        intensity: 0.78,
        element: activeBeat.element,
      });
    }
    if (activeBeat.vfxCues?.includes('energy_beam')) {
      sfxCues.push({
        frame: activeBeat.startFrame + 4,
        kind: 'beam_roar',
        intensity: 0.92,
        element: activeBeat.element,
      });
    }
    for (const hf of activeBeat.hitFrames) {
      if (hf > rawFrame) continue;
      sfxCues.push({
        frame: hf,
        kind:
          activeBeat.outcome === 'parry_clash'
            ? 'parry_clang'
            : activeBeat.outcome === 'finisher'
              ? 'finisher_boom'
              : activeBeat.outcome === 'blocked'
                ? 'guard_thud'
                : 'hit_impact',
        intensity: clamp01(activeBeat.shakeTrauma ?? 0.82),
        element: activeBeat.element,
      });
    }
    if (activeBeat.floorImpact) {
      const trigger = activeBeat.hitFrames[0] ?? activeBeat.endFrame;
      if (trigger <= rawFrame) {
        sfxCues.push({
          frame: trigger,
          kind: 'crater_slam',
          intensity: 0.95,
          element: activeBeat.element,
        });
      }
    }
  }

  return {
    rawFrame,
    actorAnimFrame,
    vfxAnimTime,
    cameraAnimTime,
    isHitstop,
    hitstopProgress,
    slowMoScale,
    activeBeatId: activeBeat?.id ?? 'default',
    activeBeatIndex,
    activeImpactFrame,
    activeClashes,
    activeScars,
    activeVfx,
    actorStates,
    dynamicLights,
    cameraTarget,
    shakeTrauma,
    speedLineIntensity,
    sfxCues,
  };
}
