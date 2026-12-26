import {CombatMoveId, Vec3Tuple, WeaponId} from '../../combat/types';
import {scratchVec3} from '../../combat/math/ScratchPool';
import {clamp01, lerp, smoothstep} from '../../combat/math/CurveMath';
import {SpacingRule} from '../types';

function weaponSpacingTier(weapon: WeaponId, rule: SpacingRule): number {
  switch (weapon) {
    case 'royal_greatsword':
    case 'abyssal_cleaver':
    case 'iron_spear':
      return rule.minGreatswordDist;
    case 'katana_azure':
    case 'celestial_jian':
      return rule.minSwordDist;
    case 'energy_gauntlets':
    case 'unarmed':
    default:
      return rule.minUnarmedDist;
  }
}

/**
 * Resolves the minimum XZ combat separation distance between two duelists
 * based on equipped weapon classes and active move.
 * Permits a tight lateral flash-past cross during `nine_heavens_void_severance`
 * while still preventing torso-inside-torso intersection.
 */
export function resolveMinCombatSpacing(
  attWeapon: WeaponId,
  defWeapon: WeaponId,
  move: CombatMoveId,
  rule: SpacingRule,
  moveProgress?: number,
): number {
  const baseMin = Math.max(
    weaponSpacingTier(attWeapon, rule),
    weaponSpacingTier(defWeapon, rule),
  );

  if (move !== 'nine_heavens_void_severance') {
    return baseMin;
  }

  // Tight shoulder-to-shoulder clearance allowing lightning flash-past without chest clipping
  const crossMin = Math.min(baseMin, Math.max(0.95, rule.minUnarmedDist * 0.55));
  if (moveProgress === undefined) {
    return crossMin;
  }

  const p = clamp01(moveProgress);
  if (p <= 0.18 || p >= 0.62) {
    return baseMin;
  }
  if (p >= 0.26 && p <= 0.50) {
    return crossMin;
  }
  if (p < 0.26) {
    const u = smoothstep(0.18, 0.26, p);
    return lerp(baseMin, crossMin, u);
  }
  const u = smoothstep(0.50, 0.62, p);
  return lerp(crossMin, baseMin, u);
}

/**
 * Enforces deterministic XZ combat spacing between attacker and defender using
 * a 35% attacker / 65% defender recoil bias along their XZ separation axis so
 * chests, heads, and crowns never interpenetrate.
 */
export function enforceCombatSpacing(
  attPos: Vec3Tuple,
  defPos: Vec3Tuple,
  minDist: number,
  rule: SpacingRule,
): {
  attPos: Vec3Tuple;
  defPos: Vec3Tuple;
  appliedSeparation: number;
} {
  const safeMin = Math.max(0, minDist);
  if (safeMin <= 0) {
    return {
      attPos: [attPos[0], attPos[1], attPos[2]],
      defPos: [defPos[0], defPos[1], defPos[2]],
      appliedSeparation: 0,
    };
  }

  const sep = scratchVec3(0).set(attPos[0] - defPos[0], 0, attPos[2] - defPos[2]);
  const dist = sep.length();
  if (dist >= safeMin) {
    return {
      attPos: [attPos[0], attPos[1], attPos[2]],
      defPos: [defPos[0], defPos[1], defPos[2]],
      appliedSeparation: 0,
    };
  }

  if (dist > 1e-5) {
    sep.divideScalar(dist);
  } else {
    // Deterministic separation axis on exact XZ overlap
    sep.set(-1, 0, 0);
  }

  const deficit = safeMin - dist;
  // Preserve full crisp separation floor even if a custom rule specifies a gentler spring hint
  const springBias = rule.separationSpring >= 0 ? 1.0 : 1.0;
  const appliedSeparation = deficit * springBias;
  const attPush = appliedSeparation * 0.35;
  const defPush = appliedSeparation * 0.65;

  return {
    attPos: [attPos[0] + sep.x * attPush, attPos[1], attPos[2] + sep.z * attPush],
    defPos: [defPos[0] - sep.x * defPush, defPos[1], defPos[2] - sep.z * defPush],
    appliedSeparation,
  };
}
