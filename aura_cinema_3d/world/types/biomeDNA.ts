export type BiomeArchetype = 'arena' | 'courtyard' | 'street' | 'cavern' | 'throne' | 'forest';

export type MoodPreset =
  | 'twilight_rain'
  | 'crimson_eclipse'
  | 'golden_dusk'
  | 'fog_silhouette'
  | 'moonlit_mist'
  | 'morning_sunlight'
  | 'afternoon_breeze'
  | 'cozy_amber_dusk';

export type GroundSurfaceType =
  | 'cobblestone'
  | 'veined_marble'
  | 'arena_slabs'
  | 'obsidian_rock'
  | 'mossy_earth';

export type ArchitectureLayout =
  | 'ring'
  | 'courtyard'
  | 'corridor_plaza'
  | 'cavern_chamber'
  | 'throne_hall'
  | 'clearing';

export type StructureKind =
  | 'pillar'
  | 'pillar_chipped'
  | 'gothic_arch'
  | 'colonnade_span'
  | 'townhouse'
  | 'brazier'
  | 'lantern'
  | 'banner'
  | 'dais'
  | 'steps'
  | 'spire'
  | 'arena_tier'
  | 'cavern_rib'
  | 'throne_seat'
  | 'stained_lancet'
  | 'gnarled_tree'
  | 'wall_sconce'
  | 'market_awning'
  | 'stone_bridge'
  | 'willow_tree'
  | 'courtyard_bench'
  | 'tea_table'
  | 'lantern_string'
  | 'flower_box';

export type MicroScatterItem =
  | 'chipped_stone'
  | 'rubble_cluster'
  | 'cobble_relief'
  | 'crate'
  | 'barrel'
  | 'fallen_leaves'
  | 'ash_drift'
  | 'moss_tuft'
  | 'sword_rack_edge';

export type CelestialBody = 'moon' | 'crimson_eclipse' | 'sun' | 'none';

export type WeatherKind =
  | 'rain_streaks'
  | 'ash_embers'
  | 'arcane_motes'
  | 'golden_dust'
  | 'storm_sparks'
  | 'blossom_petals'
  | 'warm_fireflies'
  | 'none';

export type HorizonSilhouetteType =
  | 'gothic_rooftops'
  | 'academy_spires'
  | 'stadium_tiers'
  | 'jagged_peaks'
  | 'forest_canopy';

export type ForegroundElementKind =
  | 'arch_corner'
  | 'pillar_edge'
  | 'hanging_chain'
  | 'branch_silhouette';

export interface BiomeStructureSpec {
  id: string;
  kind: StructureKind;
  position: [number, number, number];
  rotationY?: number;
  scale?: [number, number, number];
  colorHex?: string;
  glowHex?: string;
  /** Optional span width for arches/colonnades/steps/arena tiers. */
  width?: number;
  height?: number;
  depth?: number;
  /** Optional variant index for deterministic visual variety. */
  variant?: number;
}

export interface BiomeGroundSpec {
  surfaceType: GroundSurfaceType;
  baseHex: string;
  accentHex: string;
  fbmScale: number;
  /** 0..1 coverage mask where rain puddles / glossy marble sheen appear. */
  puddleCoverage: number;
  /** 0..1 planar mirror reflection strength inside wet/polished zones. */
  reflectionStrength: number;
  /** 0..1 procedural stone crack / weathering depth. */
  crackIntensity: number;
  /** 0..1 animated concentric raindrop ripple perturbation. */
  rippleStrength: number;
  /** Total square world floor span (units). */
  size?: number;
}

export interface BiomeArchitectureSpec {
  layout: ArchitectureLayout;
  radius: number;
  scale: number;
  structures: BiomeStructureSpec[];
  windowGlowHex: string;
  bannerHex: string;
  stoneHex?: string;
  trimHex?: string;
}

export interface BiomeMicroScatterSpec {
  /** Target total instanced prop count (180..380 recommended). */
  density: number;
  items: MicroScatterItem[];
  /** Outer radius margin past combatClearRadius before scatter starts. */
  edgeMargin: number;
  maxRadius?: number;
}

export interface BiomeGodRaysSpec {
  enabled: boolean;
  count: number;
  colorHex: string;
  intensity: number;
  angleDeg: number;
}

export interface BiomeAtmosphereSpec {
  fogDensity: number;
  fogHeightFalloff: number;
  fogHex: string;
  skyTopHex: string;
  skyHorizonHex: string;
  celestialBody: CelestialBody;
  stormLightning: boolean;
  godRays: BiomeGodRaysSpec;
  weather: WeatherKind;
}

export interface BiomeHorizonSpec {
  silhouetteType: HorizonSilhouetteType;
  layers: number;
  hazeHex: string;
}

export interface BiomeForegroundFramingSpec {
  enabled: boolean;
  elements: ForegroundElementKind[];
}

export interface BiomeCameraPreset {
  fromPos: [number, number, number];
  toPos: [number, number, number];
  fromLook: [number, number, number];
  toLook: [number, number, number];
  fov: number;
  dutchDeg?: number;
}

export interface BiomeCameraPresets {
  establishing: BiomeCameraPreset;
  low_reflection: BiomeCameraPreset;
  fog_silhouette: BiomeCameraPreset;
  combat_overhead: BiomeCameraPreset;
}

export interface BiomePremiumTerrainSpec {
  enabled: boolean;
  valleyRadius: number;
  mountainHeight: number;
  snowLineY: number;
  rockHex: string;
  mossHex: string;
  snowHex: string;
  waterfallCliff?: {
    enabled: boolean;
    position: [number, number, number];
    width: number;
    height: number;
  };
}

export interface BiomePremiumWaterSpec {
  enabled: boolean;
  levelY: number;
  center: [number, number, number];
  size: [number, number];
  shallowHex: string;
  deepHex: string;
  reflectionStrength: number;
  rippleStrength: number;
  waterfall?: {
    enabled: boolean;
    topPos: [number, number, number];
    bottomY: number;
    width: number;
  };
}

export interface BiomePremiumMeadowSpec {
  enabled: boolean;
  grassCount: number;
  flowerCount: number;
  reedCount: number;
  rockCount: number;
  treeCount: number;
  treeStyle: 'pine' | 'blossom' | 'willow' | 'mixed';
  clearCorridorHalfX?: number;
  clearZRange?: [number, number];
  waterExclude?: {
    center: [number, number, number];
    size: [number, number];
  };
  grassBaseHex: string;
  grassTipHex: string;
  flowerHexes: string[];
}

export interface BiomePremiumMistSpec {
  enabled: boolean;
  mistColorHex: string;
  mistOpacity: number;
  mistBaseY: number;
  mistHeight: number;
  bloomPositions?: Array<{
    position: [number, number, number];
    colorHex: string;
    size: number;
    intensity: number;
  }>;
}

export interface BiomePremiumWorldSpec {
  enabled: boolean;
  terrain?: BiomePremiumTerrainSpec;
  water?: BiomePremiumWaterSpec;
  meadow?: BiomePremiumMeadowSpec;
  mist?: BiomePremiumMistSpec;
  disableFlatHorizonRings?: boolean;
  sunDir?: [number, number, number];
}

export interface BiomeDNA {
  id: string;
  name: string;
  archetype: BiomeArchetype;
  seed: number;
  mood: MoodPreset;
  /** Guaranteed obstacle-free center arena radius for actors & Wave 2B combat. */
  combatClearRadius: number;
  ground: BiomeGroundSpec;
  architecture: BiomeArchitectureSpec;
  microScatter: BiomeMicroScatterSpec;
  atmosphere: BiomeAtmosphereSpec;
  horizon: BiomeHorizonSpec;
  foregroundFraming: BiomeForegroundFramingSpec;
  cameraPresets: BiomeCameraPresets;
  premiumWorld?: BiomePremiumWorldSpec;
}
