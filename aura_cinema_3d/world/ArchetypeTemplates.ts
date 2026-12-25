import {
  BiomeArchetype,
  BiomeCameraPresets,
  BiomeDNA,
  BiomeStructureSpec,
  GroundSurfaceType,
  HorizonSilhouetteType,
  MoodPreset,
  WeatherKind,
  createSeededRng,
} from './types';

export interface BiomeBuildOptions {
  id: string;
  name: string;
  seed?: number;
  mood?: MoodPreset;
  combatClearRadius?: number;
  radius?: number;
}

export const BIOME_ARCHETYPES: readonly BiomeArchetype[] = [
  'arena',
  'courtyard',
  'street',
  'cavern',
  'throne',
  'forest',
] as const;

export const MOOD_PRESETS: readonly MoodPreset[] = [
  'twilight_rain',
  'crimson_eclipse',
  'golden_dusk',
  'fog_silhouette',
  'moonlit_mist',
] as const;

const GROUND_SURFACE_TYPES: readonly GroundSurfaceType[] = [
  'cobblestone',
  'veined_marble',
  'arena_slabs',
  'obsidian_rock',
  'mossy_earth',
] as const;

const ARCHITECTURE_LAYOUTS = [
  'ring',
  'courtyard',
  'corridor_plaza',
  'cavern_chamber',
  'throne_hall',
  'clearing',
] as const;

const STRUCTURE_KINDS = [
  'pillar',
  'pillar_chipped',
  'gothic_arch',
  'colonnade_span',
  'townhouse',
  'brazier',
  'lantern',
  'banner',
  'dais',
  'steps',
  'spire',
  'arena_tier',
  'cavern_rib',
  'throne_seat',
  'stained_lancet',
  'gnarled_tree',
  'wall_sconce',
] as const;

const MICRO_SCATTER_ITEMS = [
  'chipped_stone',
  'rubble_cluster',
  'cobble_relief',
  'crate',
  'barrel',
  'fallen_leaves',
  'ash_drift',
  'moss_tuft',
  'sword_rack_edge',
] as const;

const CELESTIAL_BODIES = ['moon', 'crimson_eclipse', 'none'] as const;

const WEATHER_KINDS: readonly WeatherKind[] = [
  'rain_streaks',
  'ash_embers',
  'arcane_motes',
  'golden_dust',
  'storm_sparks',
  'none',
] as const;

const HORIZON_TYPES: readonly HorizonSilhouetteType[] = [
  'gothic_rooftops',
  'academy_spires',
  'stadium_tiers',
  'jagged_peaks',
  'forest_canopy',
] as const;

const FOREGROUND_ELEMENTS = [
  'arch_corner',
  'pillar_edge',
  'hanging_chain',
  'branch_silhouette',
] as const;

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function cloneDNA(dna: BiomeDNA): BiomeDNA {
  return JSON.parse(JSON.stringify(dna)) as BiomeDNA;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 99991 + 1;
}

function resolveSeed(opts: BiomeBuildOptions): number {
  return opts.seed !== undefined && Number.isFinite(opts.seed) ? Math.floor(Math.abs(opts.seed)) : hashSeed(opts.id);
}

function makeStandardCameras(radius: number, clearRadius: number, focusY = 2.1): BiomeCameraPresets {
  const estZ = r2(Math.max(clearRadius + 3.2, radius * 0.92));
  const reflZ = r2(Math.max(clearRadius + 2.1, radius * 0.72));
  const fogZ = r2(Math.max(clearRadius + 4.4, radius * 1.08));
  const overDist = r2(Math.max(clearRadius + 3.6, radius * 0.95));
  return {
    establishing: {
      fromPos: [-0.8, 1.55, estZ + 1.1],
      toPos: [0.65, 1.85, estZ - 0.5],
      fromLook: [0.0, focusY, -radius * 0.45],
      toLook: [0.0, focusY + 0.35, -radius * 0.55],
      fov: 48,
      dutchDeg: -0.8,
    },
    low_reflection: {
      fromPos: [0.35, 0.46, reflZ + 0.35],
      toPos: [-0.25, 0.54, reflZ - 0.85],
      fromLook: [0.0, 1.75, -radius * 0.7],
      toLook: [0.0, 2.05, -radius * 0.8],
      fov: 44,
      dutchDeg: 0.6,
    },
    fog_silhouette: {
      fromPos: [0.0, 1.72, fogZ],
      toPos: [0.0, 1.62, fogZ - 1.1],
      fromLook: [0.0, focusY + 0.15, -radius * 0.3],
      toLook: [0.0, focusY + 0.25, -radius * 0.35],
      fov: 38,
    },
    combat_overhead: {
      fromPos: [overDist * 0.42, 7.6, overDist * 0.72],
      toPos: [-overDist * 0.36, 7.1, overDist * 0.68],
      fromLook: [0.0, 0.5, -0.4],
      toLook: [0.0, 0.5, -0.2],
      fov: 46,
    },
  };
}

/**
 * 1. ARENA — Monumental sunken circular stone arena with fluted columns,
 * battle-chipped pillars, wind-whipped banners, blazing braziers & stadium tiers.
 */
export function buildArenaBiome(opts: BiomeBuildOptions): BiomeDNA {
  const seed = resolveSeed(opts);
  const rng = createSeededRng(seed);
  const combatClearRadius = r2(Math.max(2.4, opts.combatClearRadius ?? 3.5));
  const radius = r2(Math.max(combatClearRadius + 3.6, opts.radius ?? 7.4));
  const structures: BiomeStructureSpec[] = [];

  const columnCount = 10;
  for (let i = 0; i < columnCount; i++) {
    // Shift by half-step so the -Z center sightline opens dramatically onto the eclipse.
    const angle = ((i + 0.5) / columnCount) * Math.PI * 2;
    const x = r2(Math.sin(angle) * radius);
    const z = r2(-Math.cos(angle) * radius);
    const chipped = i % 2 === 1;
    const height = r2(6.5 + rng() * 1.3);
    structures.push({
      id: `arena_col_${i}`,
      kind: chipped ? 'pillar_chipped' : 'pillar',
      position: [x, 0, z],
      rotationY: r2(-angle),
      height,
      width: r2(0.95 + rng() * 0.12),
      variant: i % 3,
    });

    // Wind-whipped crimson banners on inner column faces.
    if (i % 2 === 0 || i === 1 || i === 9) {
      const bRad = radius - 0.58;
      structures.push({
        id: `arena_banner_${i}`,
        kind: 'banner',
        position: [r2(Math.sin(angle) * bRad), r2(3.15 + rng() * 0.45), r2(-Math.cos(angle) * bRad)],
        rotationY: r2(-angle),
        height: r2(2.85 + rng() * 0.35),
        width: 0.78,
        colorHex: '#8f1620',
        glowHex: '#d6a449',
        variant: i % 2,
      });
    }
  }

  // 6 blazing stone braziers ringing outside combatClearRadius.
  const brazierRadius = r2(Math.max(combatClearRadius + 1.5, radius - 2.0));
  const brazierCount = 6;
  for (let i = 0; i < brazierCount; i++) {
    const angle = (i / brazierCount) * Math.PI * 2 + Math.PI / 6;
    structures.push({
      id: `arena_brazier_${i}`,
      kind: 'brazier',
      position: [r2(Math.sin(angle) * brazierRadius), 0, r2(-Math.cos(angle) * brazierRadius)],
      rotationY: r2(-angle),
      height: r2(1.45 + rng() * 0.25),
      glowHex: '#ff7722',
      variant: i % 3,
    });
  }

  // Arched stadium seating tiers encircling the outer bowl.
  const tierRadius = r2(radius + 3.2);
  const tierCount = 8;
  for (let i = 0; i < tierCount; i++) {
    const angle = ((i + 0.5) / tierCount) * Math.PI * 2;
    structures.push({
      id: `arena_tier_${i}`,
      kind: 'arena_tier',
      position: [r2(Math.sin(angle) * tierRadius), 0, r2(-Math.cos(angle) * tierRadius)],
      rotationY: r2(-angle),
      width: r2((2 * Math.PI * tierRadius) / tierCount * 0.96),
      height: r2(4.4 + rng() * 1.1),
      depth: 3.0,
      variant: i % 2,
    });
  }

  // Royal viewing box dais on the north rim framing the skyline.
  structures.push(
    {
      id: 'arena_north_steps',
      kind: 'steps',
      position: [0, 0, r2(-radius - 1.35)],
      rotationY: 0,
      width: 4.8,
      height: 1.0,
      depth: 2.0,
    },
    {
      id: 'arena_north_dais',
      kind: 'dais',
      position: [0, 0, r2(-radius - 3.3)],
      rotationY: 0,
      width: 5.6,
      height: 1.25,
      depth: 2.8,
    },
    {
      id: 'arena_spire_nw',
      kind: 'spire',
      position: [r2(-radius * 0.85), 0, r2(-radius - 5.2)],
      rotationY: 0.2,
      height: 14.5,
      width: 2.2,
      variant: 0,
    },
    {
      id: 'arena_spire_ne',
      kind: 'spire',
      position: [r2(radius * 0.85), 0, r2(-radius - 5.2)],
      rotationY: -0.2,
      height: 15.2,
      width: 2.2,
      variant: 1,
    },
  );

  return {
    id: opts.id,
    name: opts.name,
    archetype: 'arena',
    seed,
    mood: opts.mood ?? 'crimson_eclipse',
    combatClearRadius,
    ground: {
      surfaceType: 'arena_slabs',
      baseHex: '#262328',
      accentHex: '#49373a',
      fbmScale: 1.65,
      puddleCoverage: 0.42,
      reflectionStrength: 0.62,
      crackIntensity: 0.72,
      rippleStrength: 0.12,
      size: 46,
    },
    architecture: {
      layout: 'ring',
      radius,
      scale: 1.0,
      structures,
      windowGlowHex: '#ff6e26',
      bannerHex: '#8f1620',
      stoneHex: '#3a353b',
      trimHex: '#b88f46',
    },
    microScatter: {
      density: 280,
      items: ['chipped_stone', 'rubble_cluster', 'ash_drift', 'sword_rack_edge'],
      edgeMargin: 0.45,
      maxRadius: r2(radius + 4.1),
    },
    atmosphere: {
      fogDensity: 0.036,
      fogHeightFalloff: 0.14,
      fogHex: '#241319',
      skyTopHex: '#120911',
      skyHorizonHex: '#5d1d22',
      celestialBody: 'crimson_eclipse',
      stormLightning: true,
      godRays: {
        enabled: true,
        count: 5,
        colorHex: '#ff8c55',
        intensity: 0.42,
        angleDeg: -24,
      },
      weather: 'ash_embers',
    },
    horizon: {
      silhouetteType: 'stadium_tiers',
      layers: 3,
      hazeHex: '#2b1218',
    },
    foregroundFraming: {
      enabled: true,
      elements: ['pillar_edge', 'hanging_chain'],
    },
    cameraPresets: makeStandardCameras(radius, combatClearRadius, 2.2),
  };
}

/**
 * 2. COURTYARD — Soaring Gothic twilight marble courtyard with pointed arched
 * colonnades, glowing leaded lancets, academy spires, steps/dais & lanterns.
 */
export function buildCourtyardBiome(opts: BiomeBuildOptions): BiomeDNA {
  const seed = resolveSeed(opts);
  const rng = createSeededRng(seed);
  const combatClearRadius = r2(Math.max(2.2, opts.combatClearRadius ?? 3.1));
  const radius = r2(Math.max(combatClearRadius + 3.4, opts.radius ?? 6.8));
  const structures: BiomeStructureSpec[] = [];

  // Flanking west & east colonnades + gothic arches.
  const zPositions = [-4.6, -1.2, 2.2];
  zPositions.forEach((z, idx) => {
    for (const side of [-1, 1] as const) {
      const tag = side < 0 ? 'w' : 'e';
      const x = r2(side * (radius - 0.6));
      structures.push({
        id: `court_colspan_${tag}_${idx}`,
        kind: idx % 2 === 0 ? 'colonnade_span' : 'gothic_arch',
        position: [x, 0, z],
        rotationY: r2(side < 0 ? Math.PI / 2 : -Math.PI / 2),
        width: 3.6,
        height: r2(6.4 + rng() * 0.6),
        depth: 1.15,
        variant: idx % 2,
      });

      structures.push({
        id: `court_lancet_${tag}_${idx}`,
        kind: 'stained_lancet',
        position: [r2(side * (radius + 0.35)), 1.6, z],
        rotationY: r2(side < 0 ? Math.PI / 2 : -Math.PI / 2),
        width: 1.45,
        height: 4.4,
        glowHex: '#ff9c28',
        variant: idx % 3,
      });
    }
  });

  // North sanctuary wall: central gothic arch flanked by glowing lancets.
  structures.push(
    {
      id: 'court_north_arch',
      kind: 'gothic_arch',
      position: [0, 0, r2(-radius - 1.2)],
      rotationY: 0,
      width: 4.6,
      height: 8.2,
      depth: 1.4,
      variant: 0,
    },
    {
      id: 'court_north_lancet_l',
      kind: 'stained_lancet',
      position: [-3.4, 1.8, r2(-radius - 0.9)],
      rotationY: 0.14,
      width: 1.5,
      height: 5.0,
      glowHex: '#ff9c28',
      variant: 1,
    },
    {
      id: 'court_north_lancet_r',
      kind: 'stained_lancet',
      position: [3.4, 1.8, r2(-radius - 0.9)],
      rotationY: -0.14,
      width: 1.5,
      height: 5.0,
      glowHex: '#ff9c28',
      variant: 2,
    },
    {
      id: 'court_steps',
      kind: 'steps',
      position: [0, 0, r2(-combatClearRadius - 2.3)],
      rotationY: 0,
      width: 4.2,
      height: 0.72,
      depth: 1.8,
    },
    {
      id: 'court_dais',
      kind: 'dais',
      position: [0, 0, r2(-combatClearRadius - 3.9)],
      rotationY: 0,
      width: 4.8,
      height: 0.88,
      depth: 2.2,
    },
  );

  // Corner wrought-iron lanterns & banners framing the reflective marble floor.
  const lanternCoords: Array<[number, number]> = [
    [-3.7, -3.5],
    [3.7, -3.5],
    [-3.9, 0.5],
    [3.9, 0.5],
    [-3.5, 3.6],
    [3.5, 3.6],
  ];
  lanternCoords.forEach(([lx, lz], idx) => {
    const dist = Math.hypot(lx, lz);
    const scale = dist < combatClearRadius + 0.6 ? (combatClearRadius + 1.0) / Math.max(0.01, dist) : 1.0;
    const fx = r2(lx * scale);
    const fz = r2(lz * scale);
    structures.push({
      id: `court_lantern_${idx}`,
      kind: 'lantern',
      position: [fx, 0, fz],
      rotationY: r2(Math.atan2(-fx, -fz)),
      height: r2(3.15 + rng() * 0.25),
      glowHex: '#ffaa38',
      variant: idx % 2,
    });
  });

  // Soaring academy spires rising behind the courtyard.
  const spires: Array<[number, number, number]> = [
    [-6.6, -10.8, 15.6],
    [6.6, -10.8, 16.4],
    [-2.8, -14.2, 18.0],
    [3.2, -13.6, 14.2],
  ];
  spires.forEach(([sx, sz, sh], idx) => {
    structures.push({
      id: `court_spire_${idx}`,
      kind: 'spire',
      position: [sx, 0, sz],
      rotationY: r2((rng() - 0.5) * 0.35),
      height: sh,
      width: r2(1.9 + rng() * 0.5),
      variant: idx % 3,
    });
  });

  // Academy banners flanking the north arch.
  for (const side of [-1, 1] as const) {
    structures.push({
      id: `court_banner_${side < 0 ? 'l' : 'r'}`,
      kind: 'banner',
      position: [r2(side * 2.55), 3.6, r2(-radius - 0.35)],
      rotationY: 0,
      width: 0.72,
      height: 3.1,
      colorHex: '#274178',
      glowHex: '#d4b26a',
    });
  }

  return {
    id: opts.id,
    name: opts.name,
    archetype: 'courtyard',
    seed,
    mood: opts.mood ?? 'moonlit_mist',
    combatClearRadius,
    ground: {
      surfaceType: 'veined_marble',
      baseHex: '#232a3b',
      accentHex: '#6f86a8',
      fbmScale: 2.1,
      puddleCoverage: 0.68,
      reflectionStrength: 0.78,
      crackIntensity: 0.24,
      rippleStrength: 0.05,
      size: 44,
    },
    architecture: {
      layout: 'courtyard',
      radius,
      scale: 1.0,
      structures,
      windowGlowHex: '#ff9c28',
      bannerHex: '#274178',
      stoneHex: '#313a4f',
      trimHex: '#c9a868',
    },
    microScatter: {
      density: 220,
      items: ['moss_tuft', 'chipped_stone', 'fallen_leaves', 'cobble_relief'],
      edgeMargin: 0.4,
      maxRadius: r2(radius + 3.7),
    },
    atmosphere: {
      fogDensity: 0.038,
      fogHeightFalloff: 0.16,
      fogHex: '#19253f',
      skyTopHex: '#0b1228',
      skyHorizonHex: '#2a3e6b',
      celestialBody: 'moon',
      stormLightning: false,
      godRays: {
        enabled: true,
        count: 5,
        colorHex: '#ffd699',
        intensity: 0.36,
        angleDeg: 26,
      },
      weather: 'arcane_motes',
    },
    horizon: {
      silhouetteType: 'academy_spires',
      layers: 3,
      hazeHex: '#1b2847',
    },
    foregroundFraming: {
      enabled: true,
      elements: ['arch_corner', 'pillar_edge'],
    },
    cameraPresets: makeStandardCameras(radius, combatClearRadius, 2.35),
  };
}

/**
 * 3. STREET — Rain-soaked medieval timber-framed square / corridor plaza
 * flanked by warm-lit townhouses, wrought-iron street lanterns & gothic gateway.
 */
export function buildStreetBiome(opts: BiomeBuildOptions): BiomeDNA {
  const seed = resolveSeed(opts);
  const rng = createSeededRng(seed);
  const combatClearRadius = r2(Math.max(2.0, opts.combatClearRadius ?? 2.9));
  const radius = r2(Math.max(combatClearRadius + 3.1, opts.radius ?? 6.2));
  const structures: BiomeStructureSpec[] = [];

  // Flanking timber-framed medieval townhouse facades along west & east curbs.
  const facadeZ = [2.8, -0.8, -4.4, -8.0];
  facadeZ.forEach((z, idx) => {
    for (const side of [-1, 1] as const) {
      const tag = side < 0 ? 'w' : 'e';
      const x = r2(side * (radius - 0.55 + rng() * 0.4));
      const height = r2(7.3 + rng() * 3.1);
      structures.push({
        id: `street_house_${tag}_${idx}`,
        kind: 'townhouse',
        position: [x, 0, z],
        rotationY: r2(side < 0 ? Math.PI / 2 : -Math.PI / 2),
        width: r2(3.3 + rng() * 0.65),
        height,
        depth: r2(3.0 + rng() * 0.5),
        glowHex: '#ff9824',
        variant: (idx + (side > 0 ? 1 : 0)) % 4,
      });

      if (idx <= 2) {
        structures.push({
          id: `street_sconce_${tag}_${idx}`,
          kind: 'wall_sconce',
          position: [r2(side * (radius - 2.05)), r2(2.75 + rng() * 0.2), r2(z + 0.6)],
          rotationY: r2(side < 0 ? Math.PI / 2 : -Math.PI / 2),
          glowHex: '#ff9824',
          variant: idx % 2,
        });
      }
    }
  });

  // Hanging street lanterns casting golden reflections into fbm puddles.
  const lanternZ = [2.2, -1.6, -5.6];
  lanternZ.forEach((z, idx) => {
    for (const side of [-1, 1] as const) {
      const lx = r2(side * Math.max(combatClearRadius + 0.85, 3.75));
      structures.push({
        id: `street_lantern_${side < 0 ? 'w' : 'e'}_${idx}`,
        kind: 'lantern',
        position: [lx, 0, z],
        rotationY: r2(side < 0 ? Math.PI / 2 : -Math.PI / 2),
        height: r2(3.25 + rng() * 0.25),
        glowHex: '#ff9c2a',
        variant: idx % 2,
      });
    }
  });

  // North gothic arch portal, flanking framing houses, guild banners & distant spire.
  structures.push(
    {
      id: 'street_north_arch',
      kind: 'gothic_arch',
      position: [0, 0, -10.4],
      rotationY: 0,
      width: 4.8,
      height: 7.4,
      depth: 1.5,
      variant: 1,
    },
    {
      id: 'street_rear_house_w',
      kind: 'townhouse',
      position: [-4.8, 0, -11.4],
      rotationY: 0.16,
      width: 4.0,
      height: 9.2,
      depth: 3.2,
      glowHex: '#ff9824',
      variant: 2,
    },
    {
      id: 'street_rear_house_e',
      kind: 'townhouse',
      position: [4.8, 0, -11.4],
      rotationY: -0.16,
      width: 4.0,
      height: 8.6,
      depth: 3.2,
      glowHex: '#ff9824',
      variant: 3,
    },
    {
      id: 'street_bell_spire',
      kind: 'spire',
      position: [1.6, 0, -16.8],
      rotationY: 0.1,
      height: 17.5,
      width: 2.5,
      variant: 0,
    },
    {
      id: 'street_banner_w',
      kind: 'banner',
      position: [r2(-radius + 1.4), 4.0, -2.5],
      rotationY: r2(Math.PI / 2),
      width: 0.68,
      height: 2.5,
      colorHex: '#31496e',
      glowHex: '#d4a652',
    },
    {
      id: 'street_banner_e',
      kind: 'banner',
      position: [r2(radius - 1.4), 4.0, -2.5],
      rotationY: r2(-Math.PI / 2),
      width: 0.68,
      height: 2.5,
      colorHex: '#31496e',
      glowHex: '#d4a652',
    },
  );

  return {
    id: opts.id,
    name: opts.name,
    archetype: 'street',
    seed,
    mood: opts.mood ?? 'twilight_rain',
    combatClearRadius,
    ground: {
      surfaceType: 'cobblestone',
      baseHex: '#1d2433',
      accentHex: '#44536f',
      fbmScale: 2.6,
      puddleCoverage: 0.60,
      reflectionStrength: 0.85,
      crackIntensity: 0.48,
      rippleStrength: 0.85,
      size: 42,
    },
    architecture: {
      layout: 'corridor_plaza',
      radius,
      scale: 1.0,
      structures,
      windowGlowHex: '#ff9824',
      bannerHex: '#31496e',
      stoneHex: '#2d3342',
      trimHex: '#5c4a38',
    },
    microScatter: {
      density: 260,
      items: ['crate', 'barrel', 'cobble_relief', 'rubble_cluster', 'chipped_stone'],
      edgeMargin: 0.45,
      maxRadius: r2(radius + 3.6),
    },
    atmosphere: {
      fogDensity: 0.044,
      fogHeightFalloff: 0.18,
      fogHex: '#162038',
      skyTopHex: '#0a1020',
      skyHorizonHex: '#28395e',
      celestialBody: 'moon',
      stormLightning: true,
      godRays: {
        enabled: true,
        count: 4,
        colorHex: '#8fb8ff',
        intensity: 0.30,
        angleDeg: -20,
      },
      weather: 'rain_streaks',
    },
    horizon: {
      silhouetteType: 'gothic_rooftops',
      layers: 3,
      hazeHex: '#18233d',
    },
    foregroundFraming: {
      enabled: true,
      elements: ['arch_corner', 'pillar_edge'],
    },
    cameraPresets: makeStandardCameras(radius, combatClearRadius, 2.2),
  };
}

/**
 * 4. CAVERN — Cathedral basalt cavern chamber with sweeping stone ribs,
 * chipped monoliths, ritual dais, ember braziers & drifting fog shafts.
 */
export function buildCavernBiome(opts: BiomeBuildOptions): BiomeDNA {
  const seed = resolveSeed(opts);
  const rng = createSeededRng(seed);
  const combatClearRadius = r2(Math.max(2.3, opts.combatClearRadius ?? 3.3));
  const radius = r2(Math.max(combatClearRadius + 3.5, opts.radius ?? 7.2));
  const structures: BiomeStructureSpec[] = [];

  // Sweeping cavern ribs framing a vaulted cathedral chamber.
  const ribZ = [2.8, -0.8, -4.4, -8.0];
  ribZ.forEach((z, idx) => {
    for (const side of [-1, 1] as const) {
      const x = r2(side * (radius - 0.3 + rng() * 0.6));
      structures.push({
        id: `cavern_rib_${side < 0 ? 'w' : 'e'}_${idx}`,
        kind: 'cavern_rib',
        position: [x, 0, z],
        rotationY: r2(side < 0 ? Math.PI / 2 : -Math.PI / 2),
        width: 2.2,
        height: r2(8.8 + rng() * 2.2),
        depth: 1.9,
        variant: idx % 3,
      });
    }
  });

  // Battle-worn basalt monolith pillars ringing the outer darkness.
  const monolithCount = 6;
  for (let i = 0; i < monolithCount; i++) {
    const angle = ((i + 0.5) / monolithCount) * Math.PI * 2;
    const mr = r2(radius - 1.15);
    structures.push({
      id: `cavern_monolith_${i}`,
      kind: 'pillar_chipped',
      position: [r2(Math.sin(angle) * mr), 0, r2(-Math.cos(angle) * mr)],
      rotationY: r2(-angle + (rng() - 0.5) * 0.4),
      height: r2(5.4 + rng() * 2.8),
      width: r2(1.05 + rng() * 0.28),
      variant: i % 3,
    });
  }

  // Flickering fire braziers and mineral-glowing wall sconces.
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const br = r2(Math.max(combatClearRadius + 1.4, radius - 2.3));
    structures.push({
      id: `cavern_brazier_${i}`,
      kind: 'brazier',
      position: [r2(Math.sin(angle) * br), 0, r2(-Math.cos(angle) * br)],
      rotationY: r2(-angle),
      height: 1.45,
      glowHex: '#ff6424',
      variant: i % 2,
    });
  }

  structures.push(
    {
      id: 'cavern_steps',
      kind: 'steps',
      position: [0, 0, r2(-combatClearRadius - 2.8)],
      rotationY: 0,
      width: 4.4,
      height: 0.9,
      depth: 2.0,
    },
    {
      id: 'cavern_dais',
      kind: 'dais',
      position: [0, 0, r2(-combatClearRadius - 4.7)],
      rotationY: 0,
      width: 5.2,
      height: 1.15,
      depth: 2.6,
    },
    {
      id: 'cavern_sconce_l',
      kind: 'wall_sconce',
      position: [r2(-radius + 1.2), 2.5, -6.2],
      rotationY: r2(Math.PI / 2),
      glowHex: '#4fd2e8',
    },
    {
      id: 'cavern_sconce_r',
      kind: 'wall_sconce',
      position: [r2(radius - 1.2), 2.5, -6.2],
      rotationY: r2(-Math.PI / 2),
      glowHex: '#4fd2e8',
    },
  );

  return {
    id: opts.id,
    name: opts.name,
    archetype: 'cavern',
    seed,
    mood: opts.mood ?? 'fog_silhouette',
    combatClearRadius,
    ground: {
      surfaceType: 'obsidian_rock',
      baseHex: '#151820',
      accentHex: '#2f3d4d',
      fbmScale: 1.9,
      puddleCoverage: 0.48,
      reflectionStrength: 0.68,
      crackIntensity: 0.82,
      rippleStrength: 0.22,
      size: 46,
    },
    architecture: {
      layout: 'cavern_chamber',
      radius,
      scale: 1.0,
      structures,
      windowGlowHex: '#4fd2e8',
      bannerHex: '#263847',
      stoneHex: '#222630',
      trimHex: '#455464',
    },
    microScatter: {
      density: 290,
      items: ['rubble_cluster', 'chipped_stone', 'ash_drift', 'moss_tuft'],
      edgeMargin: 0.45,
      maxRadius: r2(radius + 3.8),
    },
    atmosphere: {
      fogDensity: 0.052,
      fogHeightFalloff: 0.15,
      fogHex: '#141d29',
      skyTopHex: '#070a10',
      skyHorizonHex: '#1e2c3e',
      celestialBody: 'none',
      stormLightning: false,
      godRays: {
        enabled: true,
        count: 4,
        colorHex: '#7ad8ff',
        intensity: 0.38,
        angleDeg: 18,
      },
      weather: 'ash_embers',
    },
    horizon: {
      silhouetteType: 'jagged_peaks',
      layers: 3,
      hazeHex: '#15202e',
    },
    foregroundFraming: {
      enabled: true,
      elements: ['hanging_chain', 'pillar_edge'],
    },
    cameraPresets: makeStandardCameras(radius, combatClearRadius, 2.0),
  };
}

/**
 * 5. THRONE — Imperial grand throne hall with processional colonnades,
 * stained lancet apse, velvet banners, aisle braziers & elevated throne seat.
 */
export function buildThroneBiome(opts: BiomeBuildOptions): BiomeDNA {
  const seed = resolveSeed(opts);
  const rng = createSeededRng(seed);
  const combatClearRadius = r2(Math.max(2.2, opts.combatClearRadius ?? 3.0));
  const radius = r2(Math.max(combatClearRadius + 3.5, opts.radius ?? 6.8));
  const structures: BiomeStructureSpec[] = [];

  // Processional nave colonnades & banners.
  const zRows = [2.6, -0.8, -4.2, -7.6];
  zRows.forEach((z, idx) => {
    for (const side of [-1, 1] as const) {
      const tag = side < 0 ? 'w' : 'e';
      const x = r2(side * (radius - 1.35));
      structures.push({
        id: `throne_pillar_${tag}_${idx}`,
        kind: 'pillar',
        position: [x, 0, z],
        rotationY: r2(side < 0 ? Math.PI / 2 : -Math.PI / 2),
        height: 8.6,
        width: 1.0,
        variant: idx % 2,
      });

      if (idx < zRows.length - 1) {
        structures.push({
          id: `throne_span_${tag}_${idx}`,
          kind: 'colonnade_span',
          position: [r2(side * (radius - 0.1)), 0, r2(z - 1.7)],
          rotationY: r2(side < 0 ? Math.PI / 2 : -Math.PI / 2),
          width: 3.4,
          height: 7.4,
          depth: 1.1,
        });
      }

      structures.push({
        id: `throne_banner_${tag}_${idx}`,
        kind: 'banner',
        position: [r2(side * (radius - 2.02)), 3.9, z],
        rotationY: r2(side < 0 ? Math.PI / 2 : -Math.PI / 2),
        width: 0.78,
        height: 3.6,
        colorHex: '#7d1522',
        glowHex: '#e3b857',
      });

      if (idx === 1 || idx === 2) {
        structures.push({
          id: `throne_brazier_${tag}_${idx}`,
          kind: 'brazier',
          position: [r2(side * Math.max(combatClearRadius + 0.9, 3.9)), 0, r2(z + 0.5)],
          rotationY: 0,
          height: 1.5,
          glowHex: '#ffaa36',
        });
      }
    }
  });

  // Grand focal apse: elevated steps, dais, monumental throne seat & lancets.
  structures.push(
    {
      id: 'throne_steps',
      kind: 'steps',
      position: [0, 0, r2(-combatClearRadius - 2.4)],
      rotationY: 0,
      width: 4.8,
      height: 0.9,
      depth: 2.0,
    },
    {
      id: 'throne_dais',
      kind: 'dais',
      position: [0, 0, r2(-combatClearRadius - 4.4)],
      rotationY: 0,
      width: 5.8,
      height: 1.15,
      depth: 3.0,
    },
    {
      id: 'throne_seat_hero',
      kind: 'throne_seat',
      position: [0, 1.15, r2(-combatClearRadius - 4.9)],
      rotationY: 0,
      width: 1.9,
      height: 3.4,
      depth: 1.5,
      colorHex: '#7d1522',
      glowHex: '#e3b857',
    },
    {
      id: 'throne_apse_lancet_c',
      kind: 'stained_lancet',
      position: [0, 2.2, -10.4],
      rotationY: 0,
      width: 2.2,
      height: 6.4,
      glowHex: '#ffbc52',
      variant: 0,
    },
    {
      id: 'throne_apse_lancet_l',
      kind: 'stained_lancet',
      position: [-3.1, 2.0, -9.9],
      rotationY: 0.22,
      width: 1.5,
      height: 5.4,
      glowHex: '#ffbc52',
      variant: 1,
    },
    {
      id: 'throne_apse_lancet_r',
      kind: 'stained_lancet',
      position: [3.1, 2.0, -9.9],
      rotationY: -0.22,
      width: 1.5,
      height: 5.4,
      glowHex: '#ffbc52',
      variant: 2,
    },
    {
      id: 'throne_spire_back',
      kind: 'spire',
      position: [r2((rng() - 0.5) * 0.4), 0, -14.8],
      rotationY: 0,
      height: 18.0,
      width: 2.6,
    },
  );

  return {
    id: opts.id,
    name: opts.name,
    archetype: 'throne',
    seed,
    mood: opts.mood ?? 'golden_dusk',
    combatClearRadius,
    ground: {
      surfaceType: 'veined_marble',
      baseHex: '#2c2623',
      accentHex: '#b89457',
      fbmScale: 1.8,
      puddleCoverage: 0.72,
      reflectionStrength: 0.80,
      crackIntensity: 0.2,
      rippleStrength: 0.04,
      size: 44,
    },
    architecture: {
      layout: 'throne_hall',
      radius,
      scale: 1.0,
      structures,
      windowGlowHex: '#ffbc52',
      bannerHex: '#7d1522',
      stoneHex: '#3c342e',
      trimHex: '#d8b058',
    },
    microScatter: {
      density: 190,
      items: ['ash_drift', 'chipped_stone', 'sword_rack_edge', 'cobble_relief'],
      edgeMargin: 0.5,
      maxRadius: r2(radius + 3.2),
    },
    atmosphere: {
      fogDensity: 0.032,
      fogHeightFalloff: 0.14,
      fogHex: '#2d2018',
      skyTopHex: '#181426',
      skyHorizonHex: '#a36532',
      celestialBody: 'moon',
      stormLightning: false,
      godRays: {
        enabled: true,
        count: 6,
        colorHex: '#ffd27d',
        intensity: 0.46,
        angleDeg: 22,
      },
      weather: 'golden_dust',
    },
    horizon: {
      silhouetteType: 'academy_spires',
      layers: 3,
      hazeHex: '#36241b',
    },
    foregroundFraming: {
      enabled: true,
      elements: ['arch_corner', 'pillar_edge'],
    },
    cameraPresets: makeStandardCameras(radius, combatClearRadius, 2.5),
  };
}

/**
 * 6. FOREST — Ancient moonlit forest clearing encircled by gnarled trees,
 * ruined gothic archway, moss-covered shrine steps & hanging rune lanterns.
 */
export function buildForestBiome(opts: BiomeBuildOptions): BiomeDNA {
  const seed = resolveSeed(opts);
  const rng = createSeededRng(seed);
  const combatClearRadius = r2(Math.max(2.2, opts.combatClearRadius ?? 3.2));
  const radius = r2(Math.max(combatClearRadius + 3.4, opts.radius ?? 7.0));
  const structures: BiomeStructureSpec[] = [];

  // Ring of gnarled ancient trees outside the clearing edge.
  const treeCount = 12;
  for (let i = 0; i < treeCount; i++) {
    const angle = ((i + 0.5) / treeCount) * Math.PI * 2 + (rng() - 0.5) * 0.18;
    const dist = r2(radius + (rng() - 0.25) * 2.2);
    structures.push({
      id: `forest_tree_${i}`,
      kind: 'gnarled_tree',
      position: [r2(Math.sin(angle) * dist), 0, r2(-Math.cos(angle) * dist)],
      rotationY: r2(rng() * Math.PI * 2),
      height: r2(7.0 + rng() * 3.8),
      width: r2(1.4 + rng() * 0.65),
      variant: i % 4,
    });
  }

  // Ruined gothic arch gateway & weathered stone pillars framing the moon.
  structures.push(
    {
      id: 'forest_ruin_arch',
      kind: 'gothic_arch',
      position: [0, 0, r2(-radius - 0.4)],
      rotationY: 0,
      width: 4.2,
      height: 6.4,
      depth: 1.2,
      variant: 2,
    },
    {
      id: 'forest_ruin_pillar_l',
      kind: 'pillar_chipped',
      position: [r2(-radius * 0.62), 0, r2(-radius * 0.45)],
      rotationY: 0.4,
      height: 4.6,
      width: 0.9,
      variant: 1,
    },
    {
      id: 'forest_ruin_pillar_r',
      kind: 'pillar_chipped',
      position: [r2(radius * 0.62), 0, r2(-radius * 0.45)],
      rotationY: -0.4,
      height: 3.9,
      width: 0.9,
      variant: 2,
    },
    {
      id: 'forest_shrine_steps',
      kind: 'steps',
      position: [0, 0, r2(-combatClearRadius - 2.2)],
      rotationY: 0,
      width: 3.6,
      height: 0.65,
      depth: 1.6,
    },
    {
      id: 'forest_shrine_dais',
      kind: 'dais',
      position: [0, 0, r2(-combatClearRadius - 3.6)],
      rotationY: 0,
      width: 4.0,
      height: 0.85,
      depth: 2.0,
    },
  );

  // Mossy rune lanterns guarding the clearing border.
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const lr = r2(Math.max(combatClearRadius + 1.35, radius - 2.0));
    structures.push({
      id: `forest_lantern_${i}`,
      kind: 'lantern',
      position: [r2(Math.sin(angle) * lr), 0, r2(-Math.cos(angle) * lr)],
      rotationY: r2(-angle),
      height: r2(2.75 + rng() * 0.3),
      glowHex: '#8ef0c0',
      variant: i % 2,
    });
  }

  return {
    id: opts.id,
    name: opts.name,
    archetype: 'forest',
    seed,
    mood: opts.mood ?? 'moonlit_mist',
    combatClearRadius,
    ground: {
      surfaceType: 'mossy_earth',
      baseHex: '#1b241d',
      accentHex: '#3c543f',
      fbmScale: 2.2,
      puddleCoverage: 0.36,
      reflectionStrength: 0.48,
      crackIntensity: 0.38,
      rippleStrength: 0.14,
      size: 46,
    },
    architecture: {
      layout: 'clearing',
      radius,
      scale: 1.0,
      structures,
      windowGlowHex: '#8ef0c0',
      bannerHex: '#254a3a',
      stoneHex: '#323a35',
      trimHex: '#5a6e59',
    },
    microScatter: {
      density: 300,
      items: ['moss_tuft', 'fallen_leaves', 'chipped_stone', 'rubble_cluster'],
      edgeMargin: 0.4,
      maxRadius: r2(radius + 4.4),
    },
    atmosphere: {
      fogDensity: 0.046,
      fogHeightFalloff: 0.18,
      fogHex: '#132422',
      skyTopHex: '#071018',
      skyHorizonHex: '#214245',
      celestialBody: 'moon',
      stormLightning: false,
      godRays: {
        enabled: true,
        count: 5,
        colorHex: '#a5e8da',
        intensity: 0.38,
        angleDeg: -28,
      },
      weather: 'arcane_motes',
    },
    horizon: {
      silhouetteType: 'forest_canopy',
      layers: 3,
      hazeHex: '#11211f',
    },
    foregroundFraming: {
      enabled: true,
      elements: ['branch_silhouette', 'pillar_edge'],
    },
    cameraPresets: makeStandardCameras(radius, combatClearRadius, 2.2),
  };
}

/** Convenience dispatcher building any archetype by name. */
export function buildBiomeFromArchetype(archetype: BiomeArchetype, opts: BiomeBuildOptions): BiomeDNA {
  switch (archetype) {
    case 'arena':
      return buildArenaBiome(opts);
    case 'courtyard':
      return buildCourtyardBiome(opts);
    case 'street':
      return buildStreetBiome(opts);
    case 'cavern':
      return buildCavernBiome(opts);
    case 'throne':
      return buildThroneBiome(opts);
    case 'forest':
      return buildForestBiome(opts);
  }
}

/**
 * Pure keyword steering pass translating descriptive prompt words (e.g.
 * "frozen lava obsidian temple dragon eclipse rain") into cohesive DNA overrides.
 */
export function applyPromptKeywords(dna: BiomeDNA, promptText: string): BiomeDNA {
  const next = cloneDNA(dna);
  const text = promptText.toLowerCase();
  const has = (pattern: RegExp) => pattern.test(text);

  const recolorGlows = (glowHex: string) => {
    next.architecture.windowGlowHex = glowHex;
    next.atmosphere.godRays.colorHex = glowHex;
    for (const s of next.architecture.structures) {
      if (s.kind === 'brazier' || s.kind === 'lantern' || s.kind === 'wall_sconce' || s.kind === 'stained_lancet') {
        s.glowHex = glowHex;
      }
    }
  };

  if (has(/\b(forest|grove|woods|jungle|moss|druid)\b/)) {
    next.ground.surfaceType = 'mossy_earth';
    next.ground.baseHex = '#1a241c';
    next.ground.accentHex = '#3c5a40';
    next.horizon.silhouetteType = 'forest_canopy';
    next.foregroundFraming.elements = ['branch_silhouette', 'pillar_edge'];
    next.atmosphere.weather = 'arcane_motes';
    recolorGlows('#84e8b2');
  }

  if (has(/\b(temple|shrine|sanctuary|cathedral)\b/)) {
    next.ground.surfaceType = 'veined_marble';
    next.ground.reflectionStrength = clamp01(Math.max(next.ground.reflectionStrength, 0.74));
    next.architecture.trimHex = '#c9a255';
    next.atmosphere.weather = 'golden_dust';
    recolorGlows('#ffb84d');
  }

  if (has(/\b(obsidian|basalt|onyx)\b/)) {
    next.ground.surfaceType = 'obsidian_rock';
    next.ground.baseHex = '#12141c';
    next.ground.accentHex = '#322933';
    next.ground.crackIntensity = clamp01(Math.max(next.ground.crackIntensity, 0.8));
    next.ground.reflectionStrength = clamp01(Math.max(next.ground.reflectionStrength, 0.72));
    next.architecture.stoneHex = '#1f222c';
  }

  if (has(/\b(frozen|ice|frost|snow|glacier|winter)\b/)) {
    next.mood = 'moonlit_mist';
    next.ground.surfaceType = 'veined_marble';
    next.ground.baseHex = '#3a4f66';
    next.ground.accentHex = '#b8dcf5';
    next.ground.puddleCoverage = clamp01(Math.max(next.ground.puddleCoverage, 0.78));
    next.ground.reflectionStrength = clamp01(Math.max(next.ground.reflectionStrength, 0.84));
    next.ground.rippleStrength = clamp01(Math.min(next.ground.rippleStrength, 0.08));
    next.atmosphere.fogHex = '#1e324a';
    next.atmosphere.skyTopHex = '#0b182c';
    next.atmosphere.skyHorizonHex = '#6294b8';
    next.atmosphere.celestialBody = 'moon';
    next.atmosphere.weather = 'arcane_motes';
    next.horizon.hazeHex = '#243c57';
    next.architecture.bannerHex = '#245880';
    recolorGlows('#9ee6ff');
  }

  if (has(/\b(sunset|dusk|dawn|amber)\b/)) {
    next.mood = 'golden_dusk';
    next.atmosphere.fogHex = '#3a2219';
    next.atmosphere.skyTopHex = '#1d1836';
    next.atmosphere.skyHorizonHex = '#c9713b';
    next.horizon.hazeHex = '#4a291f';
    next.atmosphere.weather = 'golden_dust';
    recolorGlows('#ffb347');
  }

  if (has(/\b(gold|gilded|imperial|solar|divine)\b/)) {
    next.mood = has(/\b(eclipse|blood|crimson)\b/) ? next.mood : 'golden_dusk';
    next.architecture.trimHex = '#e0b854';
    next.architecture.bannerHex = '#9e721e';
    next.atmosphere.weather = 'golden_dust';
    next.atmosphere.godRays.colorHex = '#ffd27d';
    next.atmosphere.godRays.intensity = clamp01(Math.max(next.atmosphere.godRays.intensity, 0.44));
    recolorGlows('#ffc452');
  }

  if (has(/\b(cursed|haunted|eldritch|necrotic|abyss|shadow)\b/)) {
    next.mood = 'fog_silhouette';
    next.atmosphere.fogDensity = Math.max(next.atmosphere.fogDensity, 0.048);
    next.atmosphere.fogHex = '#152028';
    next.atmosphere.skyTopHex = '#070a12';
    next.atmosphere.skyHorizonHex = '#243844';
    next.atmosphere.stormLightning = true;
    next.atmosphere.weather = 'arcane_motes';
    next.horizon.hazeHex = '#16242d';
    recolorGlows('#6ae0c2');
  }

  if (has(/\b(dragon|wyrm|draconic)\b/)) {
    next.mood = 'crimson_eclipse';
    next.atmosphere.stormLightning = true;
    next.atmosphere.weather = 'ash_embers';
    next.atmosphere.celestialBody = 'crimson_eclipse';
    next.ground.crackIntensity = clamp01(Math.max(next.ground.crackIntensity, 0.78));
    recolorGlows('#ff6d24');
  }

  if (has(/\b(lava|magma|volcanic|inferno|ember)\b/)) {
    next.mood = 'crimson_eclipse';
    next.ground.surfaceType = 'obsidian_rock';
    next.ground.baseHex = '#1b1111';
    next.ground.accentHex = '#ff5a1a';
    next.ground.crackIntensity = clamp01(Math.max(next.ground.crackIntensity, 0.88));
    next.ground.puddleCoverage = clamp01(Math.max(next.ground.puddleCoverage, 0.46));
    next.atmosphere.fogHex = '#2d120e';
    next.atmosphere.skyTopHex = '#14080a';
    next.atmosphere.skyHorizonHex = '#8c2e14';
    next.atmosphere.celestialBody = 'crimson_eclipse';
    next.atmosphere.weather = 'ash_embers';
    next.horizon.hazeHex = '#381510';
    recolorGlows('#ff5514');
  }

  if (has(/\b(eclipse|crimson|blood|scarlet)\b/)) {
    next.mood = 'crimson_eclipse';
    next.atmosphere.celestialBody = 'crimson_eclipse';
    next.atmosphere.fogHex = '#261117';
    next.atmosphere.skyTopHex = '#11070d';
    next.atmosphere.skyHorizonHex = '#751c24';
    next.horizon.hazeHex = '#301319';
    next.architecture.bannerHex = '#8f1620';
    next.atmosphere.weather = has(/\b(rain|storm)\b/) ? 'rain_streaks' : 'ash_embers';
    recolorGlows('#ff5232');
  }

  if (has(/\b(rain|storm|thunder|tempest|monsoon|wet)\b/)) {
    next.mood = has(/\b(eclipse|blood|crimson|lava)\b/) ? next.mood : 'twilight_rain';
    next.atmosphere.weather = 'rain_streaks';
    next.atmosphere.stormLightning = true;
    next.ground.puddleCoverage = clamp01(Math.max(next.ground.puddleCoverage, 0.62));
    next.ground.reflectionStrength = clamp01(Math.max(next.ground.reflectionStrength, 0.8));
    next.ground.rippleStrength = clamp01(Math.max(next.ground.rippleStrength, 0.8));
  }

  if (has(/\b(night|moon|midnight|lunar)\b/) && !has(/\b(eclipse|lava|sunset)\b/)) {
    next.mood = has(/\b(rain|storm)\b/) ? 'twilight_rain' : 'moonlit_mist';
    next.atmosphere.celestialBody = 'moon';
    next.atmosphere.skyTopHex = '#080e20';
  }

  next.ground.puddleCoverage = clamp01(next.ground.puddleCoverage);
  next.ground.reflectionStrength = clamp01(next.ground.reflectionStrength);
  next.ground.crackIntensity = clamp01(next.ground.crackIntensity);
  next.ground.rippleStrength = clamp01(next.ground.rippleStrength);
  next.atmosphere.godRays.intensity = clamp01(next.atmosphere.godRays.intensity);

  return next;
}

function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v);
}

function isVec3(v: unknown): v is [number, number, number] {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
}

function isUnitNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

/**
 * Runtime structural & semantic validator for BiomeDNA definitions.
 */
export function validateBiomeDNA(dna: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!dna || typeof dna !== 'object') {
    return { ok: false, errors: ['BiomeDNA must be a non-null object.'] };
  }
  const d = dna as Record<string, any>;

  if (typeof d.id !== 'string' || !/^[a-z0-9_]+$/.test(d.id)) {
    errors.push(`Invalid "id": expected lowercase slug [a-z0-9_], got ${JSON.stringify(d.id)}.`);
  }
  if (typeof d.name !== 'string' || d.name.trim().length < 2) {
    errors.push('Invalid "name": must be a non-empty string.');
  }
  if (!(BIOME_ARCHETYPES as readonly string[]).includes(d.archetype)) {
    errors.push(`Invalid "archetype": ${JSON.stringify(d.archetype)}.`);
  }
  if (typeof d.seed !== 'number' || !Number.isFinite(d.seed)) {
    errors.push('Invalid "seed": must be a finite number.');
  }
  if (!(MOOD_PRESETS as readonly string[]).includes(d.mood)) {
    errors.push(`Invalid "mood": ${JSON.stringify(d.mood)}.`);
  }
  if (typeof d.combatClearRadius !== 'number' || !Number.isFinite(d.combatClearRadius) || d.combatClearRadius <= 0) {
    errors.push('Invalid "combatClearRadius": must be a positive number.');
  }

  // ground
  const g = d.ground;
  if (!g || typeof g !== 'object') {
    errors.push('Missing "ground" object.');
  } else {
    if (!(GROUND_SURFACE_TYPES as readonly string[]).includes(g.surfaceType)) {
      errors.push(`Invalid "ground.surfaceType": ${JSON.stringify(g.surfaceType)}.`);
    }
    if (!isHexColor(g.baseHex)) errors.push('Invalid "ground.baseHex".');
    if (!isHexColor(g.accentHex)) errors.push('Invalid "ground.accentHex".');
    if (typeof g.fbmScale !== 'number' || !Number.isFinite(g.fbmScale) || g.fbmScale <= 0) {
      errors.push('Invalid "ground.fbmScale".');
    }
    for (const k of ['puddleCoverage', 'reflectionStrength', 'crackIntensity', 'rippleStrength'] as const) {
      if (!isUnitNumber(g[k])) errors.push(`Invalid "ground.${k}": must be in [0, 1].`);
    }
  }

  // architecture
  const arch = d.architecture;
  if (!arch || typeof arch !== 'object') {
    errors.push('Missing "architecture" object.');
  } else {
    if (!(ARCHITECTURE_LAYOUTS as readonly string[]).includes(arch.layout)) {
      errors.push(`Invalid "architecture.layout": ${JSON.stringify(arch.layout)}.`);
    }
    if (typeof arch.radius !== 'number' || arch.radius <= 0) errors.push('Invalid "architecture.radius".');
    if (typeof arch.scale !== 'number' || arch.scale <= 0) errors.push('Invalid "architecture.scale".');
    if (!isHexColor(arch.windowGlowHex)) errors.push('Invalid "architecture.windowGlowHex".');
    if (!isHexColor(arch.bannerHex)) errors.push('Invalid "architecture.bannerHex".');
    if (arch.stoneHex !== undefined && !isHexColor(arch.stoneHex)) errors.push('Invalid "architecture.stoneHex".');
    if (arch.trimHex !== undefined && !isHexColor(arch.trimHex)) errors.push('Invalid "architecture.trimHex".');

    if (!Array.isArray(arch.structures) || arch.structures.length === 0) {
      errors.push('"architecture.structures" must be a non-empty array.');
    } else {
      const seen = new Set<string>();
      const clearR = typeof d.combatClearRadius === 'number' ? d.combatClearRadius : 0;
      arch.structures.forEach((s: any, idx: number) => {
        if (!s || typeof s !== 'object') {
          errors.push(`Structure[${idx}] must be an object.`);
          return;
        }
        if (typeof s.id !== 'string' || s.id.trim().length === 0) {
          errors.push(`Structure[${idx}] missing valid "id".`);
        } else if (seen.has(s.id)) {
          errors.push(`Duplicate structure id "${s.id}".`);
        } else {
          seen.add(s.id);
        }
        if (!(STRUCTURE_KINDS as readonly string[]).includes(s.kind)) {
          errors.push(`Structure "${s.id ?? idx}" has invalid kind: ${JSON.stringify(s.kind)}.`);
        }
        if (!isVec3(s.position)) {
          errors.push(`Structure "${s.id ?? idx}" has invalid position tuple.`);
        } else if (clearR > 0) {
          const dist = Math.hypot(s.position[0], s.position[2]);
          if (dist < clearR - 0.01) {
            errors.push(
              `Structure "${s.id ?? idx}" at dist=${dist.toFixed(2)} intrudes inside combatClearRadius (${clearR}).`,
            );
          }
        }
        if (s.colorHex !== undefined && !isHexColor(s.colorHex)) {
          errors.push(`Structure "${s.id ?? idx}" has invalid colorHex.`);
        }
        if (s.glowHex !== undefined && !isHexColor(s.glowHex)) {
          errors.push(`Structure "${s.id ?? idx}" has invalid glowHex.`);
        }
      });
    }
  }

  // microScatter
  const ms = d.microScatter;
  if (!ms || typeof ms !== 'object') {
    errors.push('Missing "microScatter" object.');
  } else {
    if (typeof ms.density !== 'number' || !Number.isFinite(ms.density) || ms.density < 0) {
      errors.push('Invalid "microScatter.density".');
    }
    if (!Array.isArray(ms.items) || ms.items.length === 0) {
      errors.push('"microScatter.items" must be a non-empty array.');
    } else {
      for (const item of ms.items) {
        if (!(MICRO_SCATTER_ITEMS as readonly string[]).includes(item)) {
          errors.push(`Invalid "microScatter.items" entry: ${JSON.stringify(item)}.`);
        }
      }
    }
    if (typeof ms.edgeMargin !== 'number' || !Number.isFinite(ms.edgeMargin) || ms.edgeMargin < 0) {
      errors.push('Invalid "microScatter.edgeMargin".');
    }
  }

  // atmosphere
  const at = d.atmosphere;
  if (!at || typeof at !== 'object') {
    errors.push('Missing "atmosphere" object.');
  } else {
    if (typeof at.fogDensity !== 'number' || at.fogDensity < 0) errors.push('Invalid "atmosphere.fogDensity".');
    if (typeof at.fogHeightFalloff !== 'number' || at.fogHeightFalloff < 0) {
      errors.push('Invalid "atmosphere.fogHeightFalloff".');
    }
    if (!isHexColor(at.fogHex)) errors.push('Invalid "atmosphere.fogHex".');
    if (!isHexColor(at.skyTopHex)) errors.push('Invalid "atmosphere.skyTopHex".');
    if (!isHexColor(at.skyHorizonHex)) errors.push('Invalid "atmosphere.skyHorizonHex".');
    if (!(CELESTIAL_BODIES as readonly string[]).includes(at.celestialBody)) {
      errors.push(`Invalid "atmosphere.celestialBody": ${JSON.stringify(at.celestialBody)}.`);
    }
    if (typeof at.stormLightning !== 'boolean') errors.push('Invalid "atmosphere.stormLightning".');
    if (!(WEATHER_KINDS as readonly string[]).includes(at.weather)) {
      errors.push(`Invalid "atmosphere.weather": ${JSON.stringify(at.weather)}.`);
    }
    if (!at.godRays || typeof at.godRays !== 'object') {
      errors.push('Missing "atmosphere.godRays" object.');
    } else {
      if (typeof at.godRays.enabled !== 'boolean') errors.push('Invalid "atmosphere.godRays.enabled".');
      if (typeof at.godRays.count !== 'number' || at.godRays.count < 0) errors.push('Invalid "atmosphere.godRays.count".');
      if (!isHexColor(at.godRays.colorHex)) errors.push('Invalid "atmosphere.godRays.colorHex".');
      if (!isUnitNumber(at.godRays.intensity)) errors.push('Invalid "atmosphere.godRays.intensity".');
      if (typeof at.godRays.angleDeg !== 'number' || !Number.isFinite(at.godRays.angleDeg)) {
        errors.push('Invalid "atmosphere.godRays.angleDeg".');
      }
    }
  }

  // horizon
  const h = d.horizon;
  if (!h || typeof h !== 'object') {
    errors.push('Missing "horizon" object.');
  } else {
    if (!(HORIZON_TYPES as readonly string[]).includes(h.silhouetteType)) {
      errors.push(`Invalid "horizon.silhouetteType": ${JSON.stringify(h.silhouetteType)}.`);
    }
    if (typeof h.layers !== 'number' || h.layers < 1) errors.push('Invalid "horizon.layers".');
    if (!isHexColor(h.hazeHex)) errors.push('Invalid "horizon.hazeHex".');
  }

  // foregroundFraming
  const ff = d.foregroundFraming;
  if (!ff || typeof ff !== 'object') {
    errors.push('Missing "foregroundFraming" object.');
  } else {
    if (typeof ff.enabled !== 'boolean') errors.push('Invalid "foregroundFraming.enabled".');
    if (!Array.isArray(ff.elements)) {
      errors.push('"foregroundFraming.elements" must be an array.');
    } else {
      for (const el of ff.elements) {
        if (!(FOREGROUND_ELEMENTS as readonly string[]).includes(el)) {
          errors.push(`Invalid "foregroundFraming.elements" entry: ${JSON.stringify(el)}.`);
        }
      }
    }
  }

  // cameraPresets
  const cp = d.cameraPresets;
  if (!cp || typeof cp !== 'object') {
    errors.push('Missing "cameraPresets" object.');
  } else {
    for (const key of ['establishing', 'low_reflection', 'fog_silhouette', 'combat_overhead'] as const) {
      const p = cp[key];
      if (!p || typeof p !== 'object') {
        errors.push(`Missing camera preset "${key}".`);
        continue;
      }
      if (!isVec3(p.fromPos)) errors.push(`Camera preset "${key}" invalid fromPos.`);
      if (!isVec3(p.toPos)) errors.push(`Camera preset "${key}" invalid toPos.`);
      if (!isVec3(p.fromLook)) errors.push(`Camera preset "${key}" invalid fromLook.`);
      if (!isVec3(p.toLook)) errors.push(`Camera preset "${key}" invalid toLook.`);
      if (typeof p.fov !== 'number' || !Number.isFinite(p.fov) || p.fov <= 5 || p.fov >= 140) {
        errors.push(`Camera preset "${key}" invalid fov.`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
