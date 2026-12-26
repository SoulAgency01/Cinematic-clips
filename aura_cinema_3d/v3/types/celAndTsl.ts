export interface CelStyleProfile {
  enabled: boolean;
  rampSteps: number;
  outlineThicknessPx: number;
  outlineHex: string;
  /** Hard ceiling keeping VFX point-light / rim tint <= 0.28 so dark robes & obsidian armor never wash out. */
  maxVfxTintBlend: number;
  rimStrength: number;
  faceShadowStability: number;
  hitFlashMode: 'rim_preserved' | 'classic_white';
}

export const DEFAULT_CEL_STYLE_PROFILE: CelStyleProfile = {
  enabled: true,
  rampSteps: 3,
  outlineThicknessPx: 2.0,
  outlineHex: '#0b0e17',
  maxVfxTintBlend: 0.28,
  rimStrength: 0.65,
  faceShadowStability: 0.78,
  hitFlashMode: 'rim_preserved',
};

export interface ActorRigV3Extensions {
  hornStyle?: 'demon_curved' | 'none';
  robeHemStyle?: 'martial_split' | 'tattered_cape' | 'none';
  pauldronStyle?: 'obsidian_spiked' | 'none';
  magmaCrackHex?: string;
  sideLockLength?: number;
}

export type TslShaderPresetId =
  | 'tsl_cel_toon'
  | 'tsl_outline'
  | 'tsl_vat_cloth'
  | 'tsl_compute_sparks';
