import React from 'react';
import * as THREE from 'three';
import {
  BiomeDNA,
  MoodPreset,
  WorldFrameState,
  resolveQualityPreset,
} from './types';

export interface MoodConfig {
  mood: MoodPreset;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  fogColor: string;
  fogDensity: number;
  skyTop: string;
  skyHorizon: string;
  postTint: string;
  postTintOpacity: number;
  vignetteStrength: number;
  exposure: number;
  grainOpacity: number;
  bloomColor: string;
}

export const MOOD_CONFIGS: Record<MoodPreset, MoodConfig> = {
  twilight_rain: {
    mood: 'twilight_rain',
    keyColor: '#ffca8e',
    keyIntensity: 3.05,
    keyPos: [4.2, 6.4, 7.2],
    fillColor: '#8eb0f0',
    fillIntensity: 1.05,
    hemiSky: '#4f70c7',
    hemiGround: '#1a1426',
    hemiIntensity: 1.02,
    rimColor: '#5bc0ff',
    rimIntensity: 2.55,
    fogColor: '#131b3a',
    fogDensity: 0.035,
    skyTop: '#0b1024',
    skyHorizon: '#1d2d5c',
    postTint: '#253970',
    postTintOpacity: 0.12,
    vignetteStrength: 0.40,
    exposure: 1.20,
    grainOpacity: 0.034,
    bloomColor: '#5bc0ff',
  },
  crimson_eclipse: {
    mood: 'crimson_eclipse',
    keyColor: '#ff6e3a',
    keyIntensity: 2.85,
    keyPos: [5.4, 10.4, 4.4],
    fillColor: '#48506e',
    fillIntensity: 0.62,
    hemiSky: '#6e2838',
    hemiGround: '#180c12',
    hemiIntensity: 0.78,
    rimColor: '#ff4422',
    rimIntensity: 3.1,
    fogColor: '#26111b',
    fogDensity: 0.042,
    skyTop: '#160910',
    skyHorizon: '#4f1822',
    postTint: '#7a1c24',
    postTintOpacity: 0.18,
    vignetteStrength: 0.50,
    exposure: 1.12,
    grainOpacity: 0.046,
    bloomColor: '#ff5c33',
  },
  golden_dusk: {
    mood: 'golden_dusk',
    keyColor: '#ffcf85',
    keyIntensity: 2.7,
    keyPos: [9.0, 6.2, 5.2],
    fillColor: '#5966a8',
    fillIntensity: 0.96,
    hemiSky: '#c98878',
    hemiGround: '#241b33',
    hemiIntensity: 0.98,
    rimColor: '#ffe094',
    rimIntensity: 2.75,
    fogColor: '#4b3752',
    fogDensity: 0.029,
    skyTop: '#1e2144',
    skyHorizon: '#d98a5f',
    postTint: '#c97b42',
    postTintOpacity: 0.14,
    vignetteStrength: 0.36,
    exposure: 1.2,
    grainOpacity: 0.032,
    bloomColor: '#ffd485',
  },
  fog_silhouette: {
    mood: 'fog_silhouette',
    keyColor: '#8eb2e0',
    keyIntensity: 0.72,
    keyPos: [4.2, 8.8, 5.0],
    fillColor: '#415d8f',
    fillIntensity: 0.38,
    hemiSky: '#3b5891',
    hemiGround: '#0e1424',
    hemiIntensity: 0.56,
    rimColor: '#5bc0ff',
    rimIntensity: 3.85,
    fogColor: '#1b2a4d',
    fogDensity: 0.072,
    skyTop: '#080e1f',
    skyHorizon: '#233863',
    postTint: '#162850',
    postTintOpacity: 0.22,
    vignetteStrength: 0.56,
    exposure: 1.08,
    grainOpacity: 0.044,
    bloomColor: '#5bc0ff',
  },
  moonlit_mist: {
    mood: 'moonlit_mist',
    keyColor: '#b8d4ff',
    keyIntensity: 2.15,
    keyPos: [-6.0, 10.5, 5.5],
    fillColor: '#a87d56',
    fillIntensity: 0.58,
    hemiSky: '#6388c9',
    hemiGround: '#1a1a28',
    hemiIntensity: 0.84,
    rimColor: '#cfe4ff',
    rimIntensity: 2.65,
    fogColor: '#1a284f',
    fogDensity: 0.046,
    skyTop: '#0a1228',
    skyHorizon: '#2d4575',
    postTint: '#2b477a',
    postTintOpacity: 0.14,
    vignetteStrength: 0.44,
    exposure: 1.14,
    grainOpacity: 0.038,
    bloomColor: '#a8cfff',
  },
  morning_sunlight: {
    mood: 'morning_sunlight',
    keyColor: '#ffedc4',
    keyIntensity: 3.15,
    keyPos: [8.5, 10.6, 7.2],
    fillColor: '#8ebeff',
    fillIntensity: 1.02,
    hemiSky: '#7ab4f5',
    hemiGround: '#4a5a42',
    hemiIntensity: 1.18,
    rimColor: '#fff0be',
    rimIntensity: 2.15,
    fogColor: '#9ec4ea',
    fogDensity: 0.006,
    skyTop: '#2d72d6',
    skyHorizon: '#fbdba4',
    postTint: '#ffd89a',
    postTintOpacity: 0.05,
    vignetteStrength: 0.16,
    exposure: 1.22,
    grainOpacity: 0.015,
    bloomColor: '#ffe7b3',
  },
  afternoon_breeze: {
    mood: 'afternoon_breeze',
    keyColor: '#ffd496',
    keyIntensity: 3.05,
    keyPos: [-8.2, 9.2, 6.8],
    fillColor: '#88cae8',
    fillIntensity: 0.96,
    hemiSky: '#68b6eb',
    hemiGround: '#3e5440',
    hemiIntensity: 1.12,
    rimColor: '#ffe3a8',
    rimIntensity: 2.25,
    fogColor: '#a2c9dc',
    fogDensity: 0.006,
    skyTop: '#2f6fc4',
    skyHorizon: '#f8cb8d',
    postTint: '#ffd69a',
    postTintOpacity: 0.06,
    vignetteStrength: 0.18,
    exposure: 1.20,
    grainOpacity: 0.016,
    bloomColor: '#ffe0a8',
  },
  cozy_amber_dusk: {
    mood: 'cozy_amber_dusk',
    keyColor: '#ffb866',
    keyIntensity: 2.75,
    keyPos: [6.8, 7.6, 6.4],
    fillColor: '#5474ba',
    fillIntensity: 0.88,
    hemiSky: '#4460a8',
    hemiGround: '#241a30',
    hemiIntensity: 0.92,
    rimColor: '#ffa836',
    rimIntensity: 2.55,
    fogColor: '#2c2645',
    fogDensity: 0.011,
    skyTop: '#131d47',
    skyHorizon: '#f08d46',
    postTint: '#f29f58',
    postTintOpacity: 0.10,
    vignetteStrength: 0.28,
    exposure: 1.18,
    grainOpacity: 0.022,
    bloomColor: '#ffbe66',
  },
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const cA = new THREE.Color(hexA);
  const cB = new THREE.Color(hexB);
  cA.lerp(cB, clamp01(t));
  return `#${cA.getHexString()}`;
}

function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [lerpNum(a[0], b[0], t), lerpNum(a[1], b[1], t), lerpNum(a[2], b[2], t)];
}

/**
 * Resolves the active cinema mood configuration, respecting BiomeDNA atmosphere
 * defaults on the biome's native mood while letting instant moodOverride swaps
 * transform the entire world cleanly, and blending smoothly toward fog_silhouette
 * as fogSilhouetteIntensity ramps 0 -> 1.
 */
export function resolveMoodConfig(
  mood: MoodPreset,
  dna: BiomeDNA,
  fogSilhouetteIntensity: number,
): MoodConfig {
  const preset = MOOD_CONFIGS[mood] ?? MOOD_CONFIGS.twilight_rain;
  const isNativeMood = mood === dna.mood;

  // Blend gently toward BiomeDNA atmosphere defaults only on the biome's native mood
  // so runtime moodOverride swaps deliver an immediate unmistakable transformation.
  const baseFogHex = isNativeMood ? lerpHex(preset.fogColor, dna.atmosphere.fogHex, 0.45) : preset.fogColor;
  const baseSkyTop = isNativeMood ? lerpHex(preset.skyTop, dna.atmosphere.skyTopHex, 0.42) : preset.skyTop;
  const baseSkyHorizon = isNativeMood
    ? lerpHex(preset.skyHorizon, dna.atmosphere.skyHorizonHex, 0.42)
    : preset.skyHorizon;
  const minFog = dna.premiumWorld?.enabled || mood === 'morning_sunlight' || mood === 'afternoon_breeze' ? 0.004 : 0.018;
  const baseFogDensity = isNativeMood
    ? Math.max(minFog, Math.min(0.082, lerpNum(preset.fogDensity, dna.atmosphere.fogDensity, 0.45)))
    : preset.fogDensity;

  const base: MoodConfig = {
    ...preset,
    fogColor: baseFogHex,
    skyTop: baseSkyTop,
    skyHorizon: baseSkyHorizon,
    fogDensity: baseFogDensity,
  };

  const t = clamp01(fogSilhouetteIntensity);
  if (t <= 0.0001) {
    return base;
  }

  const target = MOOD_CONFIGS.fog_silhouette;
  return {
    mood: t > 0.5 ? 'fog_silhouette' : base.mood,
    keyColor: lerpHex(base.keyColor, target.keyColor, t),
    keyIntensity: lerpNum(base.keyIntensity, target.keyIntensity, t),
    keyPos: lerpVec3(base.keyPos, target.keyPos, t),
    fillColor: lerpHex(base.fillColor, target.fillColor, t),
    fillIntensity: lerpNum(base.fillIntensity, target.fillIntensity, t),
    hemiSky: lerpHex(base.hemiSky, target.hemiSky, t),
    hemiGround: lerpHex(base.hemiGround, target.hemiGround, t),
    hemiIntensity: lerpNum(base.hemiIntensity, target.hemiIntensity, t),
    rimColor: lerpHex(base.rimColor, target.rimColor, t),
    rimIntensity: lerpNum(base.rimIntensity, target.rimIntensity, t),
    fogColor: lerpHex(base.fogColor, target.fogColor, t),
    fogDensity: lerpNum(base.fogDensity, target.fogDensity, t),
    skyTop: lerpHex(base.skyTop, target.skyTop, t),
    skyHorizon: lerpHex(base.skyHorizon, target.skyHorizon, t),
    postTint: lerpHex(base.postTint, target.postTint, t),
    postTintOpacity: lerpNum(base.postTintOpacity, target.postTintOpacity, t),
    vignetteStrength: lerpNum(base.vignetteStrength, target.vignetteStrength, t),
    exposure: lerpNum(base.exposure, target.exposure, t),
    grainOpacity: lerpNum(base.grainOpacity, target.grainOpacity, t),
    bloomColor: lerpHex(base.bloomColor, target.bloomColor, t),
  };
}

/**
 * Theatrical multi-point cinema lighting rig (purely deterministic under frameState.time).
 * Uses React.createElement because this module carries a .ts extension.
 */
export const MoodRig: React.FC<{ dna: BiomeDNA; frameState: WorldFrameState }> = ({
  dna,
  frameState,
}) => {
  const activeMood = frameState.moodOverride ?? dna.mood;
  const config = resolveMoodConfig(activeMood, dna, frameState.fogSilhouetteIntensity);
  const quality = resolveQualityPreset(frameState.quality);

  const subBass = clamp01(frameState.subBass);
  const lightning = clamp01(frameState.lightningFlash);
  const shadowSize = quality.shadowMapSize;

  // Gentle deterministic rim breath + audio-reactive sub-bass pulse
  const rimBreath = Math.sin(frameState.time * 1.45) * 0.14;
  const rimIntensity = Math.max(0.2, config.rimIntensity + rimBreath + subBass * 1.15);

  // Place fill and back-rim cleanly opposite key X/Z so actors stay sculpted in 360° orbit
  const fillPos: [number, number, number] = [-config.keyPos[0] * 0.65, 3.8, config.keyPos[2] * 0.85];
  const rimPos: [number, number, number] = [-config.keyPos[0] * 0.85, 5.2, -Math.max(4.5, Math.abs(config.keyPos[2]) * 0.9)];

  // Distant storm sheet-lightning color slightly harmonized toward cool cyan-white
  const lightningColor = lerpHex('#cfe6ff', config.rimColor, 0.25);

  return React.createElement(
    React.Fragment,
    null,
    // Sky-to-ground hemisphere bounce
    React.createElement('hemisphereLight', {
      args: [config.hemiSky, config.hemiGround, config.hemiIntensity + lightning * 0.35],
    }),
    // Deep ambient floor keeping shadows velvety indigo, never crushed pitch-black
    React.createElement('ambientLight', {
      color: config.fogColor,
      intensity: 0.24 + lightning * 0.16,
    }),
    // Shadow-casting key light with tight arena frustum for crisp Intel UHD shadows
    React.createElement('directionalLight', {
      position: config.keyPos,
      color: config.keyColor,
      intensity: config.keyIntensity,
      castShadow: true,
      'shadow-mapSize-width': shadowSize,
      'shadow-mapSize-height': shadowSize,
      'shadow-camera-near': 1,
      'shadow-camera-far': 42,
      'shadow-camera-left': -14,
      'shadow-camera-right': 14,
      'shadow-camera-top': 14,
      'shadow-camera-bottom': -12,
      'shadow-bias': -0.00035,
      'shadow-normalBias': 0.03,
    }),
    // Soft cool fill separating shadowed planes & preserving facial readability
    React.createElement('directionalLight', {
      position: fillPos,
      color: config.fillColor,
      intensity: config.fillIntensity,
    }),
    // Audio-reactive back-rim separation light (hero silhouette pop!)
    React.createElement('directionalLight', {
      position: rimPos,
      color: config.rimColor,
      intensity: rimIntensity,
    }),
    // Distant storm sheet-lightning fill pulse (zero luminance when idle)
    React.createElement('directionalLight', {
      position: [-4.5, 13.5, -11.0],
      color: lightningColor,
      intensity: lightning * 3.85,
    }),
  );
};
