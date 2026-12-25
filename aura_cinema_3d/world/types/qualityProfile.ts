export type QualityProfile = 'studio_laptop' | 'ultra_cinematic';

export interface QualityPreset {
  profile: QualityProfile;
  /** Planar mirror reflection render target size (square px). */
  reflectionSize: number;
  /** Directional shadow map resolution (square px). */
  shadowMapSize: number;
  /** Multiplier applied to BiomeDNA microScatter.density. */
  maxScatterMultiplier: number;
  /** Radial samples / volumetric slice count for god rays. */
  godRaySamples: number;
  /** Multiplier applied to WeatherParticles count. */
  weatherDensity: number;
  /** Device pixel ratio passed to ThreeCanvas. */
  dpr: number;
  /** Enables subtle horizontal anamorphic lens streaks on hero lights. */
  enableAnamorphic: boolean;
  /** Enables fbm planar puddle ripple perturbation. */
  enableRipples: boolean;
  /** Procedural PBR texture resolution. */
  textureSize: number;
}

export const QUALITY_PRESETS: Record<QualityProfile, QualityPreset> = {
  studio_laptop: {
    profile: 'studio_laptop',
    reflectionSize: 512,
    shadowMapSize: 1024,
    maxScatterMultiplier: 0.85,
    godRaySamples: 12,
    weatherDensity: 0.78,
    dpr: 1,
    enableAnamorphic: true,
    enableRipples: true,
    textureSize: 512,
  },
  ultra_cinematic: {
    profile: 'ultra_cinematic',
    reflectionSize: 1024,
    shadowMapSize: 2048,
    maxScatterMultiplier: 1.0,
    godRaySamples: 24,
    weatherDensity: 1.0,
    dpr: 1.5,
    enableAnamorphic: true,
    enableRipples: true,
    textureSize: 1024,
  },
};

export function resolveQualityPreset(profile: QualityProfile | undefined): QualityPreset {
  return QUALITY_PRESETS[profile ?? 'studio_laptop'];
}
