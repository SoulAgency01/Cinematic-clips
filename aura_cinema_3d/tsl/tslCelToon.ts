import * as THREE from 'three';
import {
  CelStyleProfile,
  DEFAULT_CEL_STYLE_PROFILE,
  TslShaderPresetId,
} from '../v3/types';

// ============================================================================
// Shared Forward-Compatible TSL AST & Runtime Bridge Types (Three.js r170+)
// ============================================================================

export type TslWgslType =
  | 'f32'
  | 'i32'
  | 'u32'
  | 'bool'
  | 'vec2<f32>'
  | 'vec3<f32>'
  | 'vec4<f32>'
  | 'mat3x3<f32>'
  | 'mat4x4<f32>'
  | 'texture_2d<f32>'
  | 'sampler'
  | 'storage'
  | 'void';

export type TslTargetMaterial =
  | 'MeshBasicNodeMaterial'
  | 'MeshStandardNodeMaterial'
  | 'MeshToonNodeMaterial'
  | 'SpriteNodeMaterial'
  | 'RenderPipelinePass'
  | 'ComputeNode';

export interface TslUniformDescriptor {
  name: string;
  tslType: 'float' | 'int' | 'uint' | 'vec2' | 'vec3' | 'vec4' | 'color' | 'mat4';
  wgslType: TslWgslType;
  defaultValue: number | readonly number[] | string;
  description?: string;
}

export interface TslAttributeDescriptor {
  name: string;
  tslApi: string;
  wgslType: TslWgslType;
  location: number;
  channel?: number;
  instanced?: boolean;
}

export interface TslTextureDescriptor {
  name: string;
  filter: 'NearestFilter' | 'LinearFilter';
  generateMipmaps: boolean;
  colorSpace: 'NoColorSpace' | 'SRGBColorSpace';
  channel: number;
  formatNote: string;
}

export interface TslStorageBufferDescriptor {
  name: string;
  elementType: 'vec4' | 'vec3' | 'float';
  strideFloats: number;
  strideBytes: number;
  count: number;
  access: 'read' | 'read_write';
}

export interface TslNodeDescriptor {
  id: string;
  op: string;
  tslApi: string;
  wgslType: TslWgslType;
  inputs: ReadonlyArray<string | number | boolean | readonly number[]>;
  meta?: Readonly<Record<string, string | number | boolean | readonly number[]>>;
  comment?: string;
}

export interface TslNodeGraphDescriptor {
  presetId: TslShaderPresetId;
  version: 'r170+';
  targetMaterial: TslTargetMaterial;
  entryPoints: {
    vertexNode?: string;
    positionNode?: string;
    normalNode?: string;
    colorNode?: string;
    opacityNode?: string;
    emissiveNode?: string;
    fragmentNode?: string;
    outputNode?: string;
    computeNode?: string;
  };
  uniforms: ReadonlyArray<TslUniformDescriptor>;
  attributes: ReadonlyArray<TslAttributeDescriptor>;
  textures: ReadonlyArray<TslTextureDescriptor>;
  storageBuffers: ReadonlyArray<TslStorageBufferDescriptor>;
  nodes: ReadonlyArray<TslNodeDescriptor>;
  notes: ReadonlyArray<string>;
}

/**
 * Structural duck-type for a dynamically imported `three/tsl` module (r170+).
 * Avoids static module imports against `three@0.169.0` while staying type-safe.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TslRuntimeLike = Record<string, any>;

/**
 * Structural duck-type for a dynamically imported `three/webgpu` module (r170+).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TslWebGpuLike = Record<string, any>;

export interface TslRuntimeBindResult<TUniforms = Record<string, unknown>> {
  bound: boolean;
  presetId: TslShaderPresetId;
  reason: string;
  material: unknown | null;
  computeNode: unknown | null;
  outputNode: unknown | null;
  uniforms: TUniforms | null;
  descriptor: TslNodeGraphDescriptor;
  wgsl: string;
}

// ============================================================================
// Shared Numeric, Color & Capability Utilities
// ============================================================================

export const MAX_VFX_TINT_CEILING = DEFAULT_CEL_STYLE_PROFILE.maxVfxTintBlend; // 0.28

const _scratchColor = new THREE.Color();

/** Clamps a finite number into `[min, max]`, falling back to `min` when non-finite. */
export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

/** Formats a JS number as a valid WGSL `f32` literal (always includes decimal point). */
export function f32Literal(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const fixed = Number(safe.toFixed(6));
  const str = `${fixed}`;
  return str.includes('.') || str.includes('e') || str.includes('E') ? str : `${str}.0`;
}

/** Converts a CSS hex color string into linear RGB `[r, g, b]` matching Three.js working space. */
export function hexToLinearRgb(hex: string): readonly [number, number, number] {
  try {
    _scratchColor.set(hex);
  } catch {
    _scratchColor.set('#ffffff');
  }
  return [_scratchColor.r, _scratchColor.g, _scratchColor.b] as const;
}

/** Formats a 3-tuple as a WGSL `vec3<f32>(...)` literal. */
export function vec3Wgsl(v: readonly [number, number, number]): string {
  return `vec3<f32>(${f32Literal(v[0])}, ${f32Literal(v[1])}, ${f32Literal(v[2])})`;
}

/** Checks that a dynamically loaded `three/tsl` runtime exposes all required node builders. */
export function checkTslCapabilities(
  tslModule: TslRuntimeLike | null | undefined,
  requiredSymbols: readonly string[],
): {ok: boolean; missing: string[]} {
  if (!tslModule || typeof tslModule !== 'object') {
    return {ok: false, missing: [...requiredSymbols]};
  }
  const missing = requiredSymbols.filter((sym) => tslModule[sym] === undefined);
  return {ok: missing.length === 0, missing};
}

// ============================================================================
// Cel Toon Configuration & Descriptor
// ============================================================================

export type IlmChannel = 'r' | 'g' | 'b' | 'a';

export interface IlmChannelMask {
  specularIntensityChannel: IlmChannel;
  shadowOffsetChannel: IlmChannel;
  rampOverrideChannel: IlmChannel;
  outlineWeightChannel: IlmChannel;
}

export const DEFAULT_ILM_CHANNEL_MASK: IlmChannelMask = {
  specularIntensityChannel: 'r',
  shadowOffsetChannel: 'g',
  rampOverrideChannel: 'b',
  outlineWeightChannel: 'a',
};

export interface TslCelToonConfig {
  steps: number;
  rampThresholds: readonly number[];
  shadowTintHex: string;
  rimColorHex: string;
  rimPower: number;
  /** Hard ceiling keeping VFX / rim tint <= 0.28 so dark robes & obsidian armor never wash out. */
  maxVfxTintBlend: number;
  ilmChannelMask: IlmChannelMask;
  rimStrength?: number;
  specularThreshold?: number;
  specularBoost?: number;
  faceShadowStability?: number;
  vfxTintHex?: string;
  vfxTintStrength?: number;
  hitFlashMode?: 'rim_preserved' | 'classic_white';
  lightDirection?: readonly [number, number, number];
}

export const DEFAULT_TSL_CEL_TOON_CONFIG: TslCelToonConfig = {
  steps: DEFAULT_CEL_STYLE_PROFILE.rampSteps,
  rampThresholds: [0.18, 0.56],
  shadowTintHex: '#151c2e',
  rimColorHex: '#7fe0ff',
  rimPower: 3.2,
  maxVfxTintBlend: MAX_VFX_TINT_CEILING,
  ilmChannelMask: {...DEFAULT_ILM_CHANNEL_MASK},
  rimStrength: DEFAULT_CEL_STYLE_PROFILE.rimStrength,
  specularThreshold: 0.78,
  specularBoost: 0.52,
  faceShadowStability: DEFAULT_CEL_STYLE_PROFILE.faceShadowStability,
  vfxTintHex: '#3bd6ff',
  vfxTintStrength: 0.22,
  hitFlashMode: DEFAULT_CEL_STYLE_PROFILE.hitFlashMode,
  lightDirection: [0.52, 0.78, 0.35],
};

interface ResolvedCelToonConfig extends Required<TslCelToonConfig> {
  normalizedThresholds: readonly [number, number, number, number];
  normalizedLightDir: readonly [number, number, number];
}

function normalizeThresholds(
  steps: number,
  thresholds: readonly number[],
): readonly [number, number, number, number] {
  const cleaned = [...thresholds]
    .filter((v) => Number.isFinite(v))
    .map((v) => clampNumber(v, 0.02, 0.98))
    .sort((a, b) => a - b);

  const needed = Math.max(1, steps - 1);
  const out: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (i < needed) {
      out.push(cleaned[i] ?? clampNumber((i + 1) / steps, 0.05, 0.95));
    } else {
      out.push(1.5);
    }
  }
  return [out[0], out[1], out[2], out[3]] as const;
}

/** Normalizes and validates a `TslCelToonConfig`, enforcing `maxVfxTintBlend <= 0.28`. */
export function resolveTslCelToonConfig(
  cfg: Partial<TslCelToonConfig> = {},
): ResolvedCelToonConfig {
  const steps = Math.round(clampNumber(cfg.steps ?? DEFAULT_TSL_CEL_TOON_CONFIG.steps, 2, 5));
  const rawThresholds = cfg.rampThresholds ?? DEFAULT_TSL_CEL_TOON_CONFIG.rampThresholds;
  const maxVfxTintBlend = clampNumber(
    cfg.maxVfxTintBlend ?? DEFAULT_TSL_CEL_TOON_CONFIG.maxVfxTintBlend,
    0,
    MAX_VFX_TINT_CEILING,
  );
  const rawDir = cfg.lightDirection ?? DEFAULT_TSL_CEL_TOON_CONFIG.lightDirection!;
  const dirLen = Math.hypot(rawDir[0], rawDir[1], rawDir[2]) || 1;

  return {
    steps,
    rampThresholds: rawThresholds,
    shadowTintHex: cfg.shadowTintHex ?? DEFAULT_TSL_CEL_TOON_CONFIG.shadowTintHex,
    rimColorHex: cfg.rimColorHex ?? DEFAULT_TSL_CEL_TOON_CONFIG.rimColorHex,
    rimPower: clampNumber(cfg.rimPower ?? DEFAULT_TSL_CEL_TOON_CONFIG.rimPower, 0.5, 12.0),
    maxVfxTintBlend,
    ilmChannelMask: {
      ...DEFAULT_ILM_CHANNEL_MASK,
      ...(cfg.ilmChannelMask ?? {}),
    },
    rimStrength: clampNumber(cfg.rimStrength ?? DEFAULT_TSL_CEL_TOON_CONFIG.rimStrength!, 0, 2.0),
    specularThreshold: clampNumber(
      cfg.specularThreshold ?? DEFAULT_TSL_CEL_TOON_CONFIG.specularThreshold!,
      0.2,
      0.99,
    ),
    specularBoost: clampNumber(
      cfg.specularBoost ?? DEFAULT_TSL_CEL_TOON_CONFIG.specularBoost!,
      0,
      2.0,
    ),
    faceShadowStability: clampNumber(
      cfg.faceShadowStability ?? DEFAULT_TSL_CEL_TOON_CONFIG.faceShadowStability!,
      0,
      1.0,
    ),
    vfxTintHex: cfg.vfxTintHex ?? DEFAULT_TSL_CEL_TOON_CONFIG.vfxTintHex!,
    vfxTintStrength: clampNumber(
      cfg.vfxTintStrength ?? DEFAULT_TSL_CEL_TOON_CONFIG.vfxTintStrength!,
      0,
      1.0,
    ),
    hitFlashMode: cfg.hitFlashMode ?? DEFAULT_TSL_CEL_TOON_CONFIG.hitFlashMode!,
    lightDirection: rawDir,
    normalizedThresholds: normalizeThresholds(steps, rawThresholds),
    normalizedLightDir: [rawDir[0] / dirLen, rawDir[1] / dirLen, rawDir[2] / dirLen] as const,
  };
}

/** Bridges a Phase 0 `CelStyleProfile` into a `TslCelToonConfig`. */
export function createCelToonConfigFromProfile(
  profile: CelStyleProfile,
  overrides: Partial<TslCelToonConfig> = {},
): TslCelToonConfig {
  return resolveTslCelToonConfig({
    steps: profile.rampSteps,
    maxVfxTintBlend: profile.maxVfxTintBlend,
    rimStrength: profile.rimStrength,
    faceShadowStability: profile.faceShadowStability,
    hitFlashMode: profile.hitFlashMode,
    ...overrides,
  });
}

/**
 * Creates a NearestFilter 1D cel-ramp `DataTexture` matching `cfg.steps` and `cfg.rampThresholds`.
 * Safe in both WebGL2 (`three@0.169.0`) and WebGPU (`three/webgpu` r170+).
 */
export function buildCelRampDataTexture(
  cfg: Partial<TslCelToonConfig> = {},
): THREE.DataTexture {
  const resolved = resolveTslCelToonConfig(cfg);
  const width = resolved.steps;
  const data = new Uint8Array(width * 4);
  for (let i = 0; i < width; i++) {
    const t = width === 1 ? 1 : i / (width - 1);
    const val = Math.round(clampNumber(0.24 + t * 0.76, 0, 1) * 255);
    const base = i * 4;
    data[base] = val;
    data[base + 1] = val;
    data[base + 2] = val;
    data[base + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, width, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a forward-compatible Three.js r170+ TSL Node Graph Descriptor for 3-band
 * Nearest-step Cel Toon shading with ILM masking and albedo-preserving Fresnel rim.
 */
export function createTslCelToonDescriptor(
  cfg: Partial<TslCelToonConfig> = {},
): TslNodeGraphDescriptor {
  const c = resolveTslCelToonConfig(cfg);
  const shadowRgb = hexToLinearRgb(c.shadowTintHex);
  const rimRgb = hexToLinearRgb(c.rimColorHex);
  const vfxRgb = hexToLinearRgb(c.vfxTintHex);

  return {
    presetId: 'tsl_cel_toon',
    version: 'r170+',
    targetMaterial: 'MeshBasicNodeMaterial',
    entryPoints: {
      colorNode: 'cel_final_color',
    },
    uniforms: [
      {
        name: 'uShadowTint',
        tslType: 'color',
        wgslType: 'vec3<f32>',
        defaultValue: shadowRgb,
        description: 'Linear shadow band tint color',
      },
      {
        name: 'uRimColor',
        tslType: 'color',
        wgslType: 'vec3<f32>',
        defaultValue: rimRgb,
        description: 'Linear Fresnel rim highlight color',
      },
      {
        name: 'uRimPower',
        tslType: 'float',
        wgslType: 'f32',
        defaultValue: c.rimPower,
      },
      {
        name: 'uRimStrength',
        tslType: 'float',
        wgslType: 'f32',
        defaultValue: c.rimStrength,
      },
      {
        name: 'uMaxVfxTintBlend',
        tslType: 'float',
        wgslType: 'f32',
        defaultValue: c.maxVfxTintBlend,
        description: 'Hard ceiling (<= 0.28) preventing dark robe/obsidian washout',
      },
      {
        name: 'uVfxTintColor',
        tslType: 'color',
        wgslType: 'vec3<f32>',
        defaultValue: vfxRgb,
      },
      {
        name: 'uVfxTintStrength',
        tslType: 'float',
        wgslType: 'f32',
        defaultValue: c.vfxTintStrength,
      },
      {
        name: 'uLightDir',
        tslType: 'vec3',
        wgslType: 'vec3<f32>',
        defaultValue: c.normalizedLightDir,
      },
      {
        name: 'uRampThresholds',
        tslType: 'vec4',
        wgslType: 'vec4<f32>',
        defaultValue: c.normalizedThresholds,
      },
      {
        name: 'uSpecularThreshold',
        tslType: 'float',
        wgslType: 'f32',
        defaultValue: c.specularThreshold,
      },
      {
        name: 'uSpecularBoost',
        tslType: 'float',
        wgslType: 'f32',
        defaultValue: c.specularBoost,
      },
      {
        name: 'uHitFlash',
        tslType: 'float',
        wgslType: 'f32',
        defaultValue: 0,
      },
    ],
    attributes: [
      {name: 'uv', tslApi: 'uv(0)', wgslType: 'vec2<f32>', location: 0, channel: 0},
      {name: 'normal', tslApi: 'normalView', wgslType: 'vec3<f32>', location: 1},
      {name: 'viewDir', tslApi: 'positionViewDirection', wgslType: 'vec3<f32>', location: 2},
    ],
    textures: [
      {
        name: 'albedoMap',
        filter: 'LinearFilter',
        generateMipmaps: true,
        colorSpace: 'SRGBColorSpace',
        channel: 0,
        formatNote: 'Base color albedo map (sRGB decoded to linear on sample)',
      },
      {
        name: 'ilmMap',
        filter: 'NearestFilter',
        generateMipmaps: false,
        colorSpace: 'NoColorSpace',
        channel: 0,
        formatNote: `Packed ILM: spec=${c.ilmChannelMask.specularIntensityChannel}, shadow=${c.ilmChannelMask.shadowOffsetChannel}, ramp=${c.ilmChannelMask.rampOverrideChannel}, outline=${c.ilmChannelMask.outlineWeightChannel}`,
      },
      {
        name: 'celRampMap',
        filter: 'NearestFilter',
        generateMipmaps: false,
        colorSpace: 'NoColorSpace',
        channel: 0,
        formatNote: `${c.steps}-band NearestFilter 1D step LUT`,
      },
    ],
    storageBuffers: [],
    nodes: [
      {
        id: 'albedo_sample',
        op: 'texture',
        tslApi: 'texture(albedoMap, uv(0))',
        wgslType: 'vec4<f32>',
        inputs: ['albedoMap', 'uv0'],
      },
      {
        id: 'ilm_sample',
        op: 'texture',
        tslApi: 'texture(ilmMap, uv(0))',
        wgslType: 'vec4<f32>',
        inputs: ['ilmMap', 'uv0'],
        meta: {
          specularChannel: c.ilmChannelMask.specularIntensityChannel,
          shadowChannel: c.ilmChannelMask.shadowOffsetChannel,
          rampChannel: c.ilmChannelMask.rampOverrideChannel,
          outlineChannel: c.ilmChannelMask.outlineWeightChannel,
        },
      },
      {
        id: 'half_lambert',
        op: 'dot',
        tslApi: 'dot(normalize(normalView), normalize(uLightDir)).mul(0.5).add(0.5)',
        wgslType: 'f32',
        inputs: ['normalView', 'uLightDir'],
      },
      {
        id: 'ndotl_ilm_biased',
        op: 'clamp',
        tslApi: 'clamp(half_lambert.add(ilm_shadow.sub(0.5).mul(0.42)), 0.0, 1.0)',
        wgslType: 'f32',
        inputs: ['half_lambert', 'ilm_sample'],
        comment: 'Biases shadow terminator with ILM shadow offset channel',
      },
      {
        id: 'cel_step_band',
        op: 'step',
        tslApi: 'step(t0, ndotl_ilm_biased).add(step(t1, ndotl_ilm_biased)).div(steps - 1)',
        wgslType: 'f32',
        inputs: ['ndotl_ilm_biased', 'uRampThresholds'],
        meta: {steps: c.steps, nearestStep: true},
      },
      {
        id: 'ramp_lut_lookup',
        op: 'texture',
        tslApi: 'texture(celRampMap, vec2(cel_step_band, 0.5))',
        wgslType: 'vec4<f32>',
        inputs: ['celRampMap', 'cel_step_band'],
      },
      {
        id: 'cel_shaded_base',
        op: 'mix',
        tslApi: 'mix(albedo_sample.rgb.mul(uShadowTint), albedo_sample.rgb.mul(ramp_lut_lookup.r), cel_step_band)',
        wgslType: 'vec3<f32>',
        inputs: ['albedo_sample', 'uShadowTint', 'ramp_lut_lookup', 'cel_step_band'],
      },
      {
        id: 'ilm_specular',
        op: 'step',
        tslApi: 'step(uSpecularThreshold, max(dot(N, normalize(L.add(V))), 0.0)).mul(ilm_spec).mul(uSpecularBoost)',
        wgslType: 'f32',
        inputs: ['normalView', 'uLightDir', 'positionViewDirection', 'ilm_sample'],
      },
      {
        id: 'fresnel_rim',
        op: 'pow',
        tslApi: 'step(0.52, pow(max(1e-5, 1.0.sub(clamp(dot(N, V), 0.0, 1.0))), uRimPower)).mul(uRimStrength)',
        wgslType: 'f32',
        inputs: ['normalView', 'positionViewDirection', 'uRimPower', 'uRimStrength'],
      },
      {
        id: 'vfx_tint_clamped',
        op: 'min',
        tslApi: 'min(uVfxTintStrength, uMaxVfxTintBlend)',
        wgslType: 'f32',
        inputs: ['uVfxTintStrength', 'uMaxVfxTintBlend'],
        comment: 'Enforces maxVfxTintBlend ceiling so dark robes stay rich',
      },
      {
        id: 'cel_final_color',
        op: 'Fn',
        tslApi: 'Fn(() => mix(cel_shaded_base.add(specular).add(rim), uVfxTintColor, vfx_tint_clamped))',
        wgslType: 'vec4<f32>',
        inputs: ['cel_shaded_base', 'ilm_specular', 'fresnel_rim', 'vfx_tint_clamped'],
      },
    ],
    notes: [
      'Uses NearestFilter ramp quantization (no soft gradient washout).',
      `VFX/rim tint blend hard-capped at maxVfxTintBlend=${c.maxVfxTintBlend}.`,
      `Hit-flash mode: ${c.hitFlashMode}.`,
    ],
  };
}

/**
 * Emits a valid WGSL shader module implementing 3-band Nearest-step cel ramp,
 * ILM specular/shadow channel masking, and albedo-preserving Fresnel rim.
 */
export function emitTslCelToonWgsl(cfg: Partial<TslCelToonConfig> = {}): string {
  const c = resolveTslCelToonConfig(cfg);
  const shadowRgb = hexToLinearRgb(c.shadowTintHex);
  const rimRgb = hexToLinearRgb(c.rimColorHex);
  const vfxRgb = hexToLinearRgb(c.vfxTintHex);
  const t = c.normalizedThresholds;
  const specCh = c.ilmChannelMask.specularIntensityChannel;
  const shadowCh = c.ilmChannelMask.shadowOffsetChannel;
  const rampCh = c.ilmChannelMask.rampOverrideChannel;
  const outlineCh = c.ilmChannelMask.outlineWeightChannel;

  // Build discrete N-band step accumulation deterministically from resolved step count
  const stepLines: string[] = [];
  for (let i = 0; i < c.steps - 1; i++) {
    const comp = ['x', 'y', 'z', 'w'][i];
    stepLines.push(`  band_acc = band_acc + step(u_cel.ramp_thresholds.${comp}, ndotl_biased);`);
  }

  const hitFlashExpr =
    c.hitFlashMode === 'rim_preserved'
      ? `let flash_mask = clamp(u_cel.hit_flash, 0.0, 1.0);
  let flash_col = mix(vec3<f32>(0.96, 0.98, 1.0), rim_col_safe, clamp(rim_mask * 0.85, 0.0, 1.0));
  lit_col = mix(lit_col, flash_col, flash_mask * 0.82);`
      : `lit_col = mix(lit_col, vec3<f32>(1.0, 1.0, 1.0), clamp(u_cel.hit_flash, 0.0, 1.0));`;

  return `// ============================================================================
// AuraCinema3D — TSL Cel Toon Shader (WGSL)
// Preset: tsl_cel_toon | Steps: ${c.steps} | Max VFX Tint Blend: ${f32Literal(c.maxVfxTintBlend)}
// Defaults: shadow=${c.shadowTintHex} rim=${c.rimColorHex} vfx=${c.vfxTintHex}
// ============================================================================

struct CelToonUniforms {
  shadow_tint: vec3<f32>,
  rim_power: f32,
  rim_color: vec3<f32>,
  rim_strength: f32,
  vfx_tint_color: vec3<f32>,
  max_vfx_tint_blend: f32,
  light_dir: vec3<f32>,
  vfx_tint_strength: f32,
  ramp_thresholds: vec4<f32>,
  steps: f32,
  specular_threshold: f32,
  specular_boost: f32,
  face_shadow_stability: f32,
  hit_flash: f32,
  _pad0: f32,
  _pad1: f32,
  _pad2: f32,
};

struct CelVertexOut {
  @builtin(position) clip_pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) view_normal: vec3<f32>,
  @location(2) view_dir: vec3<f32>,
};

@group(0) @binding(0) var<uniform> u_cel: CelToonUniforms;
@group(0) @binding(1) var albedo_tex: texture_2d<f32>;
@group(0) @binding(2) var albedo_sampler: sampler;
@group(0) @binding(3) var ilm_tex: texture_2d<f32>;
@group(0) @binding(4) var nearest_sampler: sampler;
@group(0) @binding(5) var ramp_lut_tex: texture_2d<f32>;

fn cel_default_uniforms_hint() -> CelToonUniforms {
  return CelToonUniforms(
    ${vec3Wgsl(shadowRgb)},
    ${f32Literal(c.rimPower)},
    ${vec3Wgsl(rimRgb)},
    ${f32Literal(c.rimStrength)},
    ${vec3Wgsl(vfxRgb)},
    ${f32Literal(c.maxVfxTintBlend)},
    ${vec3Wgsl(c.normalizedLightDir)},
    ${f32Literal(c.vfxTintStrength)},
    vec4<f32>(${f32Literal(t[0])}, ${f32Literal(t[1])}, ${f32Literal(t[2])}, ${f32Literal(t[3])}),
    ${f32Literal(c.steps)},
    ${f32Literal(c.specularThreshold)},
    ${f32Literal(c.specularBoost)},
    ${f32Literal(c.faceShadowStability)},
    0.0,
    0.0,
    0.0,
    0.0
  );
}

@fragment
fn fs_cel_toon(in: CelVertexOut) -> @location(0) vec4<f32> {
  let albedo_sample = textureSample(albedo_tex, albedo_sampler, in.uv);
  let albedo = albedo_sample.rgb;

  // Nearest-filtered ILM map sample (no mip bleed across UV seams)
  let ilm = textureSampleLevel(ilm_tex, nearest_sampler, in.uv, 0.0);
  let ilm_spec = ilm.${specCh};
  let ilm_shadow = ilm.${shadowCh};
  let ilm_ramp = ilm.${rampCh};
  let ilm_outline_weight = ilm.${outlineCh};

  let n = normalize(in.view_normal + vec3<f32>(0.0, 0.0001, 0.0));
  let v = normalize(in.view_dir + vec3<f32>(0.0, 0.0, 0.0001));
  let l = normalize(u_cel.light_dir + vec3<f32>(0.0, 0.0001, 0.0));

  // Half-Lambert term stabilized for anime facial geometry and shifted by ILM shadow mask
  let raw_ndotl = dot(n, l);
  let stable_ndotl = mix(raw_ndotl, raw_ndotl * 0.85 + 0.15, u_cel.face_shadow_stability);
  let half_lambert = clamp(stable_ndotl * 0.5 + 0.5, 0.0, 1.0);
  let shadow_bias = (ilm_shadow - 0.5) * 0.42 + (ilm_ramp - 0.5) * 0.12;
  let ndotl_biased = clamp(half_lambert + shadow_bias, 0.0, 1.0);

  // Discrete ${c.steps}-band Nearest step cel-ramp
  var band_acc: f32 = 0.0;
${stepLines.join('\n')}
  let denom = max(u_cel.steps - 1.0, 1.0);
  let cel_band = clamp(band_acc / denom, 0.0, 1.0);
  let lut_uv = vec2<f32>((band_acc + 0.5) / max(u_cel.steps, 1.0), 0.5);
  let lut_gain = textureSampleLevel(ramp_lut_tex, nearest_sampler, lut_uv, 0.0).r;

  // Preserve deep shadow ink tint without crushing pure obsidian details
  let shadow_col = albedo * u_cel.shadow_tint * mix(0.88, 1.0, ilm_outline_weight);
  let highlight_col = albedo * max(lut_gain, 0.24);
  var lit_col = mix(shadow_col, highlight_col, cel_band);

  // Hard-stepped ILM specular highlight
  let h_vec = normalize(l + v);
  let ndoth = max(dot(n, h_vec), 0.0);
  let spec_step = step(u_cel.specular_threshold, ndoth) * ilm_spec * u_cel.specular_boost;
  lit_col = lit_col + albedo * spec_step + vec3<f32>(0.95, 0.97, 1.0) * (spec_step * 0.35);

  // Fresnel rim clamped against max_vfx_tint_blend so dark robes & armor never wash out
  let ndotv = clamp(dot(n, v), 0.0, 1.0);
  let fresnel = pow(max(1e-5, 1.0 - ndotv), max(0.5, u_cel.rim_power));
  let rim_dir_gate = 0.35 + 0.65 * clamp(raw_ndotl * 0.5 + 0.5, 0.0, 1.0);
  let rim_mask = step(0.52, fresnel) * u_cel.rim_strength * rim_dir_gate;
  let lum = dot(albedo, vec3<f32>(0.2126, 0.7152, 0.0722));
  let dark_robe_guard = mix(0.32, 1.0, clamp(lum * 2.2, 0.0, 1.0));
  let rim_blend = min(rim_mask * dark_robe_guard, u_cel.max_vfx_tint_blend);
  let rim_col_safe = u_cel.rim_color * (0.65 + 0.35 * lum);
  lit_col = mix(lit_col, lit_col + rim_col_safe * 0.85, rim_blend);

  // Elemental VFX tint capped strictly by max_vfx_tint_blend (<= 0.28)
  let vfx_blend = min(clamp(u_cel.vfx_tint_strength, 0.0, 1.0) * dark_robe_guard, u_cel.max_vfx_tint_blend);
  lit_col = mix(lit_col, u_cel.vfx_tint_color, vfx_blend);

  ${hitFlashExpr}

  return vec4<f32>(lit_col, albedo_sample.a);
}
`;
}

// ============================================================================
// Optional Runtime Binder for Dynamic `three/tsl` + `three/webgpu`
// ============================================================================

export interface TslCelToonBindOptions {
  webgpuModule?: TslWebGpuLike | null;
  baseColorHex?: string;
  albedoMap?: THREE.Texture | null;
  ilmMap?: THREE.Texture | null;
  rampGradientMap?: THREE.DataTexture | null;
}

export interface TslCelToonRuntimeUniforms {
  shadowTint: unknown;
  rimColor: unknown;
  rimPower: unknown;
  rimStrength: unknown;
  maxVfxTintBlend: unknown;
  vfxTintColor: unknown;
  vfxTintStrength: unknown;
  lightDir: unknown;
  specularThreshold: unknown;
  specularBoost: unknown;
  hitFlash: unknown;
}

const CEL_REQUIRED_TSL = [
  'Fn',
  'uniform',
  'color',
  'vec3',
  'float',
  'dot',
  'normalize',
  'max',
  'min',
  'clamp',
  'pow',
  'step',
  'mix',
  'normalView',
  'positionViewDirection',
];

/**
 * Attempts to bind a live Three.js r170+ TSL Cel Toon material from dynamically imported
 * `three/tsl` (and optional `three/webgpu`) modules. Never statically imports `'three/tsl'`.
 */
export function tryBindThreeTslCelMaterial(
  tslModule: TslRuntimeLike | null | undefined,
  cfg: Partial<TslCelToonConfig> = {},
  options: TslCelToonBindOptions = {},
): TslRuntimeBindResult<TslCelToonRuntimeUniforms> {
  const resolved = resolveTslCelToonConfig(cfg);
  const descriptor = createTslCelToonDescriptor(resolved);
  const wgsl = emitTslCelToonWgsl(resolved);

  const cap = checkTslCapabilities(tslModule, CEL_REQUIRED_TSL);
  if (!cap.ok || !tslModule) {
    return {
      bound: false,
      presetId: 'tsl_cel_toon',
      reason: `TSL runtime unavailable or missing symbols [${cap.missing.join(', ')}]; returning descriptor + WGSL fallback.`,
      material: null,
      computeNode: null,
      outputNode: null,
      uniforms: null,
      descriptor,
      wgsl,
    };
  }

  const {
    Fn,
    uniform,
    color,
    vec3,
    float: tslFloat,
    dot,
    normalize,
    max,
    min,
    clamp,
    pow,
    step,
    mix,
    texture,
    uv,
    normalView,
    positionViewDirection,
  } = tslModule;

  const uShadowTint = uniform(new THREE.Color(resolved.shadowTintHex));
  const uRimColor = uniform(new THREE.Color(resolved.rimColorHex));
  const uRimPower = uniform(resolved.rimPower);
  const uRimStrength = uniform(resolved.rimStrength);
  const uMaxVfxTintBlend = uniform(resolved.maxVfxTintBlend);
  const uVfxTintColor = uniform(new THREE.Color(resolved.vfxTintHex));
  const uVfxTintStrength = uniform(resolved.vfxTintStrength);
  const uLightDir = uniform(new THREE.Vector3(...resolved.normalizedLightDir));
  const uSpecularThreshold = uniform(resolved.specularThreshold);
  const uSpecularBoost = uniform(resolved.specularBoost);
  const uHitFlash = uniform(0);

  const baseAlbedoNode = options.albedoMap && typeof texture === 'function' && typeof uv === 'function'
    ? texture(options.albedoMap, uv(0)).rgb
    : color(new THREE.Color(options.baseColorHex ?? '#d8dde8'));

  const ilmNode = options.ilmMap && typeof texture === 'function' && typeof uv === 'function'
    ? texture(options.ilmMap, uv(0))
    : null;

  const celColorNode = Fn(() => {
    const n = normalize(normalView);
    const v = normalize(positionViewDirection);
    const l = normalize(uLightDir);

    const rawNdotL = dot(n, l);
    const halfLambert = clamp(rawNdotL.mul(0.5).add(0.5), 0.0, 1.0);
    const ilmShadow = ilmNode ? ilmNode[resolved.ilmChannelMask.shadowOffsetChannel] : tslFloat(0.5);
    const ilmSpec = ilmNode ? ilmNode[resolved.ilmChannelMask.specularIntensityChannel] : tslFloat(0.5);

    const ndotlBiased = clamp(halfLambert.add(ilmShadow.sub(0.5).mul(0.42)), 0.0, 1.0);

    let bandSum = tslFloat(0.0);
    for (let i = 0; i < resolved.steps - 1; i++) {
      bandSum = bandSum.add(step(tslFloat(resolved.normalizedThresholds[i]), ndotlBiased));
    }
    const celBand = clamp(bandSum.div(Math.max(1, resolved.steps - 1)), 0.0, 1.0);

    const shadowCol = baseAlbedoNode.mul(uShadowTint);
    let litCol = mix(shadowCol, baseAlbedoNode, celBand);

    const halfVec = normalize(l.add(v));
    const ndoth = max(dot(n, halfVec), 0.0);
    const specStep = step(uSpecularThreshold, ndoth).mul(ilmSpec).mul(uSpecularBoost);
    litCol = litCol.add(baseAlbedoNode.mul(specStep));

    const ndotv = clamp(dot(n, v), 0.0, 1.0);
    const fresnel = pow(max(tslFloat(1e-5), tslFloat(1.0).sub(ndotv)), uRimPower);
    const rimMask = step(0.52, fresnel).mul(uRimStrength);
    const rimBlend = min(rimMask, uMaxVfxTintBlend);
    litCol = mix(litCol, litCol.add(uRimColor.mul(0.85)), rimBlend);

    const vfxBlend = min(clamp(uVfxTintStrength, 0.0, 1.0), uMaxVfxTintBlend);
    litCol = mix(litCol, uVfxTintColor, vfxBlend);

    litCol = mix(litCol, vec3(0.98, 0.99, 1.0), clamp(uHitFlash, 0.0, 1.0).mul(0.82));
    return litCol;
  })();

  const NodeMatCtor = options.webgpuModule?.MeshBasicNodeMaterial ?? options.webgpuModule?.MeshStandardNodeMaterial;
  let material: unknown = null;
  if (typeof NodeMatCtor === 'function') {
    const mat = new NodeMatCtor();
    mat.colorNode = celColorNode;
    material = mat;
  }

  return {
    bound: true,
    presetId: 'tsl_cel_toon',
    reason: material
      ? 'Bound TSL Cel Toon colorNode onto WebGPU NodeMaterial.'
      : 'Bound TSL Cel Toon colorNode (pass webgpuModule to instantiate MeshBasicNodeMaterial).',
    material,
    computeNode: null,
    outputNode: celColorNode,
    uniforms: {
      shadowTint: uShadowTint,
      rimColor: uRimColor,
      rimPower: uRimPower,
      rimStrength: uRimStrength,
      maxVfxTintBlend: uMaxVfxTintBlend,
      vfxTintColor: uVfxTintColor,
      vfxTintStrength: uVfxTintStrength,
      lightDir: uLightDir,
      specularThreshold: uSpecularThreshold,
      specularBoost: uSpecularBoost,
      hitFlash: uHitFlash,
    },
    descriptor,
    wgsl,
  };
}
