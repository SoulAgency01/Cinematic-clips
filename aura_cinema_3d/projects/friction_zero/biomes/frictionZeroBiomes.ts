import type {BiomeDNA} from '../../../world/types/biomeDNA';
import type {BiomeKey} from '../types/frictionZeroTypes';

/** Landmark anchors consumed by Ep 01 staging & camera rig. */
export const ACADEMY_BALCONY_PERCH: [number, number, number] = [0, 3.6, -7.2];
export const ACADEMY_RING_ACCENT_HEX = '#1ccfa0';

export const TWILIGHT_FOUNTAIN_POSITIONS: ReadonlyArray<[number, number, number]> = [
  [-3.85, 0, -3.4],
  [3.85, 0, -3.4],
];

export const TWILIGHT_LANTERN_COLORS = {
  amber: '#ff9c28',
  cyan: '#00e5ff',
  crimson: '#ff2d55',
} as const;

/**
 * Biome 1 — Arcane Academy Courtyard (DAY), matched to turnaround sheet 16675.png:
 *   - Golden-morning sky (#6da4d8 -> #f7d8a8)
 *   - Warm cream flagstones w/ emerald-aqua center ring accent (#1ccfa0)
 *   - Teal-gold academy banners (#1f5a60 / #d8b254)
 *   - Elevated balcony vantage perch at [0, 3.6, -7.2] for Grand Arbiter Veyr
 */
export const ARCANE_ACADEMY_DAY_DNA: BiomeDNA = {
  id: 'arcane_academy_day',
  name: 'Arcane Academy Courtyard (Morning)',
  archetype: 'courtyard',
  seed: 16675,
  mood: 'morning_sunlight',
  combatClearRadius: 3.4,
  ground: {
    surfaceType: 'arena_slabs',
    baseHex: '#d8ccb4',
    accentHex: '#b8aa90',
    fbmScale: 1.9,
    puddleCoverage: 0.14,
    reflectionStrength: 0.22,
    crackIntensity: 0.26,
    rippleStrength: 0.0,
    size: 48,
  },
  architecture: {
    layout: 'courtyard',
    radius: 7.2,
    scale: 1.0,
    windowGlowHex: '#ffd88a',
    bannerHex: '#1f5a60',
    stoneHex: '#c8bfa8',
    trimHex: '#c9a24e',
    structures: [
      // Flanking sunlit cream colonnades & pointed gothic arches
      {id: 'day_col_w_0', kind: 'colonnade_span', position: [-6.4, 0, -4.6], rotationY: 1.57, width: 3.8, height: 6.9, depth: 1.2, variant: 0},
      {id: 'day_col_e_0', kind: 'colonnade_span', position: [6.4, 0, -4.6], rotationY: -1.57, width: 3.8, height: 6.9, depth: 1.2, variant: 1},
      {id: 'day_arch_w_1', kind: 'gothic_arch', position: [-6.4, 0, -1.0], rotationY: 1.57, width: 3.8, height: 6.8, depth: 1.2, variant: 1},
      {id: 'day_arch_e_1', kind: 'gothic_arch', position: [6.4, 0, -1.0], rotationY: -1.57, width: 3.8, height: 6.8, depth: 1.2, variant: 0},
      {id: 'day_col_w_2', kind: 'colonnade_span', position: [-6.4, 0, 2.6], rotationY: 1.57, width: 3.8, height: 6.6, depth: 1.2, variant: 0},
      {id: 'day_col_e_2', kind: 'colonnade_span', position: [6.4, 0, 2.6], rotationY: -1.57, width: 3.8, height: 6.6, depth: 1.2, variant: 1},

      // Warm golden-amber sunlit lancets
      {id: 'day_lancet_w_0', kind: 'stained_lancet', position: [-7.3, 1.75, -4.6], rotationY: 1.57, width: 1.5, height: 4.7, glowHex: '#ffd88a', variant: 0},
      {id: 'day_lancet_e_0', kind: 'stained_lancet', position: [7.3, 1.75, -4.6], rotationY: -1.57, width: 1.5, height: 4.7, glowHex: '#ffd88a', variant: 1},
      {id: 'day_lancet_w_1', kind: 'stained_lancet', position: [-7.3, 1.75, -1.0], rotationY: 1.57, width: 1.5, height: 4.6, glowHex: '#ffd88a', variant: 2},
      {id: 'day_lancet_e_1', kind: 'stained_lancet', position: [7.3, 1.75, -1.0], rotationY: -1.57, width: 1.5, height: 4.6, glowHex: '#ffd88a', variant: 0},

      // North grand archway framing the elevated balcony vantage perch at [0, 3.6, -7.2]
      {id: 'day_north_arch', kind: 'gothic_arch', position: [0, 0, -9.0], rotationY: 0, width: 5.4, height: 9.8, depth: 1.55, variant: 0},
      {id: 'day_north_steps', kind: 'steps', position: [0, 0, -5.1], rotationY: 0, width: 5.2, height: 1.05, depth: 2.0},
      {id: 'day_balcony_perch', kind: 'dais', position: [0, 0, -7.2], rotationY: 0, width: 6.8, height: 3.6, depth: 2.8, colorHex: '#c8bfa8', variant: 0},
      {id: 'day_balcony_pillar_l', kind: 'pillar', position: [-3.15, 3.6, -6.2], rotationY: 0, width: 0.56, height: 3.6, variant: 0},
      {id: 'day_balcony_pillar_r', kind: 'pillar', position: [3.15, 3.6, -6.2], rotationY: 0, width: 0.56, height: 3.6, variant: 1},
      // Side balcony gallery perches supporting elevated crowd spectators
      {id: 'day_gallery_w', kind: 'dais', position: [-5.3, 0, -3.0], rotationY: 1.57, width: 5.6, height: 3.25, depth: 1.8},
      {id: 'day_gallery_e', kind: 'dais', position: [5.3, 0, -3.0], rotationY: -1.57, width: 5.6, height: 3.25, depth: 1.8},

      // Teal-gold academy banners (#1f5a60 / #d8b254)
      {id: 'day_banner_nl', kind: 'banner', position: [-2.85, 5.2, -6.05], rotationY: 0, width: 0.82, height: 3.4, colorHex: '#1f5a60', glowHex: '#d8b254', variant: 0},
      {id: 'day_banner_nr', kind: 'banner', position: [2.85, 5.2, -6.05], rotationY: 0, width: 0.82, height: 3.4, colorHex: '#1f5a60', glowHex: '#d8b254', variant: 1},
      {id: 'day_banner_wl', kind: 'banner', position: [-5.75, 4.1, -1.0], rotationY: 1.57, width: 0.72, height: 2.9, colorHex: '#1f5a60', glowHex: '#d8b254', variant: 0},
      {id: 'day_banner_el', kind: 'banner', position: [5.75, 4.1, -1.0], rotationY: -1.57, width: 0.72, height: 2.9, colorHex: '#1f5a60', glowHex: '#d8b254', variant: 1},

      // Sunlit bronze-gold courtyard lanterns
      {id: 'day_lantern_0', kind: 'lantern', position: [-3.9, 0, -3.8], rotationY: 0.8, height: 3.25, glowHex: '#ffe29c', variant: 0},
      {id: 'day_lantern_1', kind: 'lantern', position: [3.9, 0, -3.8], rotationY: -0.8, height: 3.25, glowHex: '#ffe29c', variant: 1},
      {id: 'day_lantern_2', kind: 'lantern', position: [-4.2, 0, 2.8], rotationY: 2.2, height: 3.2, glowHex: '#ffe29c', variant: 0},
      {id: 'day_lantern_3', kind: 'lantern', position: [4.2, 0, 2.8], rotationY: -2.2, height: 3.2, glowHex: '#ffe29c', variant: 1},

      // Sunlit academy spires rising cleanly in background
      {id: 'day_spire_nw', kind: 'spire', position: [-7.2, 0, -11.6], rotationY: 0.12, width: 2.3, height: 16.4, variant: 0},
      {id: 'day_spire_ne', kind: 'spire', position: [7.2, 0, -11.6], rotationY: -0.12, width: 2.3, height: 16.9, variant: 1},
      {id: 'day_spire_center', kind: 'spire', position: [0.0, 0, -16.8], rotationY: 0.0, width: 3.0, height: 21.0, variant: 2},
    ],
  },
  microScatter: {
    density: 180,
    items: ['moss_tuft', 'fallen_leaves', 'chipped_stone', 'cobble_relief'],
    edgeMargin: 0.65,
    maxRadius: 11.2,
  },
  atmosphere: {
    fogDensity: 0.011,
    fogHeightFalloff: 0.12,
    fogHex: '#e6d8c0',
    skyTopHex: '#6da4d8',
    skyHorizonHex: '#f7d8a8',
    celestialBody: 'sun',
    stormLightning: false,
    godRays: {
      enabled: true,
      count: 6,
      colorHex: '#ffe4a8',
      intensity: 0.42,
      angleDeg: 28,
    },
    weather: 'golden_dust',
  },
  horizon: {
    silhouetteType: 'academy_spires',
    layers: 3,
    hazeHex: '#dfcfae',
  },
  foregroundFraming: {
    enabled: true,
    elements: ['arch_corner', 'pillar_edge'],
  },
  cameraPresets: {
    establishing: {
      fromPos: [-0.65, 1.85, 8.2],
      toPos: [0.45, 2.05, 6.4],
      fromLook: [0.0, 2.4, -5.6],
      toLook: [0.0, 2.85, -6.8],
      fov: 48,
      dutchDeg: -0.4,
    },
    low_reflection: {
      fromPos: [0.25, 0.52, 5.4],
      toPos: [-0.2, 0.58, 4.3],
      fromLook: [0.0, 2.2, -6.8],
      toLook: [0.0, 3.6, -7.2],
      fov: 44,
    },
    fog_silhouette: {
      fromPos: [0.0, 2.0, 7.6],
      toPos: [0.0, 2.2, 6.2],
      fromLook: [0.0, 3.6, -7.2],
      toLook: [0.0, 3.8, -7.2],
      fov: 39,
    },
    combat_overhead: {
      fromPos: [3.2, 7.8, 5.6],
      toPos: [-2.8, 7.2, 5.2],
      fromLook: [0.0, 0.4, -0.8],
      toLook: [0.0, 0.4, -0.4],
      fov: 47,
    },
  },
};

/**
 * Biome 2 — Twilight Square (NIGHT), matched to turnaround sheet 16681.png:
 *   - Stormy midnight sky (#0d1528)
 *   - Ornate arched stone bridge + twin courtyard fountain plinths + rear clocktower spire
 *   - Wet high-reflection cobblestone puddles (reflectionStrength: 0.92, puddleCoverage: 0.85)
 *   - Tri-color lanterns: amber (#ff9c28), cyan (#00e5ff), crimson (#ff2d55)
 */
export const TWILIGHT_SQUARE_NIGHT_DNA: BiomeDNA = {
  id: 'twilight_square_night',
  name: 'Twilight Rain Square (Midnight Duel)',
  archetype: 'street',
  seed: 16681,
  mood: 'twilight_rain',
  combatClearRadius: 3.1,
  ground: {
    surfaceType: 'cobblestone',
    baseHex: '#161d2c',
    accentHex: '#3f5070',
    fbmScale: 2.5,
    puddleCoverage: 0.85,
    reflectionStrength: 0.92,
    crackIntensity: 0.45,
    rippleStrength: 0.9,
    size: 46,
  },
  architecture: {
    layout: 'corridor_plaza',
    radius: 6.6,
    scale: 1.0,
    windowGlowHex: '#ff9c28',
    bannerHex: '#1d3c4d',
    stoneHex: '#232938',
    trimHex: '#5c4b3a',
    structures: [
      // Flanking gothic townhouses enclosing the wet rain square
      {id: 'night_house_w_0', kind: 'townhouse', position: [-6.1, 0, 3.0], rotationY: 1.57, width: 3.6, height: 8.8, depth: 3.2, glowHex: '#ff9c28', variant: 0},
      {id: 'night_house_e_0', kind: 'townhouse', position: [6.1, 0, 3.0], rotationY: -1.57, width: 3.6, height: 9.4, depth: 3.2, glowHex: '#ff9c28', variant: 1},
      {id: 'night_house_w_1', kind: 'townhouse', position: [-5.9, 0, -0.8], rotationY: 1.57, width: 3.8, height: 10.4, depth: 3.4, glowHex: '#00e5ff', variant: 2},
      {id: 'night_house_e_1', kind: 'townhouse', position: [5.9, 0, -0.8], rotationY: -1.57, width: 3.8, height: 9.2, depth: 3.4, glowHex: '#ff2d55', variant: 3},
      {id: 'night_house_w_2', kind: 'townhouse', position: [-6.0, 0, -4.6], rotationY: 1.57, width: 3.6, height: 9.8, depth: 3.3, glowHex: '#ff9c28', variant: 1},
      {id: 'night_house_e_2', kind: 'townhouse', position: [6.0, 0, -4.6], rotationY: -1.57, width: 3.6, height: 10.6, depth: 3.3, glowHex: '#00e5ff', variant: 0},

      // Tri-color wall sconces (amber #ff9c28, cyan #00e5ff, crimson #ff2d55)
      {id: 'night_sconce_w_0', kind: 'wall_sconce', position: [-4.35, 2.8, 2.4], rotationY: 1.57, glowHex: '#ff9c28', variant: 0},
      {id: 'night_sconce_e_0', kind: 'wall_sconce', position: [4.35, 2.8, 2.4], rotationY: -1.57, glowHex: '#00e5ff', variant: 1},
      {id: 'night_sconce_w_1', kind: 'wall_sconce', position: [-4.2, 2.95, -1.2], rotationY: 1.57, glowHex: '#ff2d55', variant: 1},
      {id: 'night_sconce_e_1', kind: 'wall_sconce', position: [4.2, 2.95, -1.2], rotationY: -1.57, glowHex: '#ff9c28', variant: 0},

      // Tri-color street lanterns painting wet puddle streaks
      {id: 'night_lantern_amber_w', kind: 'lantern', position: [-3.9, 0, 2.2], rotationY: 1.57, height: 3.35, glowHex: '#ff9c28', variant: 0},
      {id: 'night_lantern_cyan_e', kind: 'lantern', position: [3.9, 0, 2.2], rotationY: -1.57, height: 3.35, glowHex: '#00e5ff', variant: 1},
      {id: 'night_lantern_crimson_w', kind: 'lantern', position: [-4.05, 0, -1.5], rotationY: 1.57, height: 3.4, glowHex: '#ff2d55', variant: 1},
      {id: 'night_lantern_amber_e', kind: 'lantern', position: [4.05, 0, -1.5], rotationY: -1.57, height: 3.4, glowHex: '#ff9c28', variant: 0},
      {id: 'night_lantern_cyan_w', kind: 'lantern', position: [-3.9, 0, -5.6], rotationY: 1.57, height: 3.35, glowHex: '#00e5ff', variant: 0},
      {id: 'night_lantern_crimson_e', kind: 'lantern', position: [3.9, 0, -5.6], rotationY: -1.57, height: 3.35, glowHex: '#ff2d55', variant: 1},

      // Twin courtyard fountain plinths framing the duel corridor
      {id: 'night_fountain_base_w', kind: 'dais', position: [-3.85, 0, -3.4], rotationY: 0, width: 1.55, height: 0.62, depth: 1.55, colorHex: '#2c3448'},
      {id: 'night_fountain_base_e', kind: 'dais', position: [3.85, 0, -3.4], rotationY: 0, width: 1.55, height: 0.62, depth: 1.55, colorHex: '#2c3448'},

      // Ornate arched stone bridge spanning rear vista + flanking arches
      {id: 'night_stone_bridge', kind: 'stone_bridge', position: [0, 0, -9.2], rotationY: 0, width: 9.2, height: 3.5, depth: 2.8, variant: 0},
      {id: 'night_north_arch', kind: 'gothic_arch', position: [0, 0, -11.4], rotationY: 0, width: 5.2, height: 8.2, depth: 1.6, variant: 1},
      {id: 'night_rear_house_w', kind: 'townhouse', position: [-5.4, 0, -12.0], rotationY: 0.14, width: 4.2, height: 9.6, depth: 3.2, glowHex: '#00e5ff', variant: 2},
      {id: 'night_rear_house_e', kind: 'townhouse', position: [5.4, 0, -12.0], rotationY: -0.14, width: 4.2, height: 9.2, depth: 3.2, glowHex: '#ff2d55', variant: 3},

      // Towering rear clocktower spire overlooking the stormy duel
      {id: 'night_clocktower_spire', kind: 'spire', position: [0.0, 0, -16.2], rotationY: 0.0, width: 3.4, height: 21.5, variant: 0},
      {id: 'night_banner_w', kind: 'banner', position: [-4.45, 4.35, -2.5], rotationY: 1.57, width: 0.72, height: 2.75, colorHex: '#1d3c4d', glowHex: '#00e5ff', variant: 0},
      {id: 'night_banner_e', kind: 'banner', position: [4.45, 4.35, -2.5], rotationY: -1.57, width: 0.72, height: 2.75, colorHex: '#4f1b2b', glowHex: '#ff2d55', variant: 1},
    ],
  },
  microScatter: {
    density: 230,
    items: ['cobble_relief', 'rubble_cluster', 'chipped_stone', 'barrel', 'crate'],
    edgeMargin: 0.5,
    maxRadius: 10.4,
  },
  atmosphere: {
    fogDensity: 0.036,
    fogHeightFalloff: 0.18,
    fogHex: '#111b32',
    skyTopHex: '#0d1528',
    skyHorizonHex: '#203156',
    celestialBody: 'moon',
    stormLightning: true,
    godRays: {
      enabled: true,
      count: 5,
      colorHex: '#7cb4ff',
      intensity: 0.32,
      angleDeg: -22,
    },
    weather: 'rain_streaks',
  },
  horizon: {
    silhouetteType: 'gothic_rooftops',
    layers: 3,
    hazeHex: '#131d36',
  },
  foregroundFraming: {
    enabled: true,
    elements: ['arch_corner', 'pillar_edge'],
  },
  cameraPresets: {
    establishing: {
      fromPos: [-0.55, 1.56, 7.3],
      toPos: [0.42, 1.92, 5.6],
      fromLook: [0.0, 2.45, -6.4],
      toLook: [0.0, 3.05, -7.8],
      fov: 49,
      dutchDeg: -0.8,
    },
    low_reflection: {
      fromPos: [0.3, 0.38, 5.1],
      toPos: [-0.22, 0.48, 3.9],
      fromLook: [0.0, 2.1, -6.2],
      toLook: [0.0, 2.55, -7.4],
      fov: 45,
      dutchDeg: 0.6,
    },
    fog_silhouette: {
      fromPos: [0.0, 1.72, 7.4],
      toPos: [0.0, 1.65, 6.2],
      fromLook: [0.0, 2.5, -5.0],
      toLook: [0.0, 2.8, -6.2],
      fov: 38,
    },
    combat_overhead: {
      fromPos: [2.4, 7.8, 5.4],
      toPos: [-2.2, 7.2, 5.0],
      fromLook: [0.0, 0.85, -1.5],
      toLook: [0.0, 0.9, -1.1],
      fov: 48,
    },
  },
};

export const FRICTION_ZERO_BIOMES: Record<BiomeKey, BiomeDNA> = {
  arcane_academy_day: ARCANE_ACADEMY_DAY_DNA,
  twilight_square_night: TWILIGHT_SQUARE_NIGHT_DNA,
};
