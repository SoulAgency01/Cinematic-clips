import * as THREE from 'three';
import {CelStyleProfile} from '../types';

export interface ClampedVfxTintResult {
  blend: number;
  emissiveGain: number;
}

export interface RimPreservedHitFlashResult {
  emissiveIntensity: number;
}

const FLASH_COOL_WHITE = new THREE.Color('#f4f7ff');
const FLASH_RIM_WHITE = new THREE.Color('#ffffff');

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function linearLuminance(c: THREE.Color): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/**
 * Hard-clamps VFX point-light / aura tint spill strictly <= celProfile.maxVfxTintBlend
 * (max 0.28 on robes/armor, <= 0.14 on skin/hair) so deep midnight-indigo robes
 * and obsidian armor stay saturated even inside glowing beams and solar orbs.
 */
export function clampVfxTintForMaterial(
  baseColor: THREE.Color,
  tintColor: THREE.Color,
  rawIntensity: number,
  celProfile: CelStyleProfile,
  isSkin: boolean,
): ClampedVfxTintResult {
  const raw = clamp01(rawIntensity);
  if (raw <= 0.0001) {
    return {blend: 0, emissiveGain: 0};
  }

  const profileCeiling = clamp01(celProfile.maxVfxTintBlend);
  const armorMax = Math.min(0.28, profileCeiling);
  const skinMax = Math.min(0.14, profileCeiling * 0.5);
  const maxCap = isSkin ? skinMax : armorMax;

  const baseLum = linearLuminance(baseColor);
  const tintLum = linearLuminance(tintColor);
  const lumExcess = Math.max(0, tintLum - baseLum);

  // Dark indigo robes/obsidian armor need tight flat-emissive gating so Fresnel rims carry energy without teal washout
  const darkProtection = baseLum < 0.08 ? 0.08 + (baseLum / 0.08) * 0.22 : 1.0;
  const contrastGuard = 1.0 / (1.0 + lumExcess * 1.35);

  const blend = Math.min(maxCap, raw * maxCap * (0.28 + 0.72 * darkProtection) * (0.72 + 0.28 * contrastGuard));
  const emissiveGain = Math.min(
    maxCap * 0.18,
    raw * maxCap * 0.18 * darkProtection * contrastGuard,
  );

  return {blend, emissiveGain};
}

/**
 * Rim-preserved anime hit-flash: lifts albedo highlights slightly while keeping
 * dark shadow / armor crease contrast intact so characters never turn into
 * flat white chalk cutouts during hitFlashIntensity > 0.
 *
 * Pair with a bright incandescent white Fresnel rim surge on AnimeCelMaterial.
 */
export function computeRimPreservedHitFlash(
  flashIntensity: number,
  origColor: THREE.Color,
  origEmissiveHex: number,
  origEmissiveIntensity: number,
  outColor: THREE.Color,
  outEmissive: THREE.Color,
): RimPreservedHitFlashResult {
  const flash = clamp01(flashIntensity);
  if (flash <= 0.001) {
    outColor.copy(origColor);
    outEmissive.setHex(origEmissiveHex);
    return {emissiveIntensity: origEmissiveIntensity};
  }

  const baseLum = linearLuminance(origColor);
  // Dark obsidian armor / robes keep deeper mid-shadow contrast while light planes lift cleanly
  const highlightWeight = 0.45 + 0.55 * Math.min(1, baseLum * 2.6);
  const colorLift = flash * (0.16 + 0.24 * highlightWeight);

  outColor.copy(origColor).lerp(FLASH_COOL_WHITE, colorLift);
  outEmissive.setHex(origEmissiveHex).lerp(FLASH_RIM_WHITE, flash * 0.68);

  // Restrained body emissive lift preserves dark shadow terminators & face contrast
  const bodyEmissivePunch = flash * (0.16 + 0.16 * highlightWeight);
  const emissiveIntensity = origEmissiveIntensity + bodyEmissivePunch;

  return {emissiveIntensity};
}
