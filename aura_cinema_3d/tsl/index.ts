import {TslShaderPresetId} from '../v3/types';
import {
  createTslCelToonDescriptor,
  DEFAULT_TSL_CEL_TOON_CONFIG,
  emitTslCelToonWgsl,
  tryBindThreeTslCelMaterial,
  TslCelToonBindOptions,
  TslCelToonConfig,
  TslCelToonRuntimeUniforms,
  TslNodeGraphDescriptor,
  TslRuntimeBindResult,
  TslRuntimeLike,
} from './tslCelToon';
import {
  createTslOutlineDescriptor,
  DEFAULT_TSL_OUTLINE_CONFIG,
  emitTslOutlineWgsl,
  tryBindThreeTslOutlinePass,
  TslOutlineBindOptions,
  TslOutlineConfig,
  TslOutlineRuntimeUniforms,
} from './tslOutlinePass';
import {
  createTslVatDescriptor,
  DEFAULT_VAT3_CONFIG,
  emitTslVatWgsl,
  tryBindThreeTslVatMaterial,
  TslVatBindOptions,
  TslVatRuntimeUniforms,
  Vat3Config,
} from './tslVatDecoder';
import {
  createTslComputeSparksSpec,
  DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG,
  emitParticleComputeWgsl,
  tryBindThreeTslComputeSparks,
  TslParticleBindOptions,
  TslParticleComputeConfig,
  TslParticleRuntimeUniforms,
} from './tslParticleCompute';

export * from './tslCelToon';
export * from './tslOutlinePass';
export * from './tslVatDecoder';
export * from './tslParticleCompute';

export interface TslPresetConfigMap {
  tsl_cel_toon: TslCelToonConfig;
  tsl_outline: TslOutlineConfig;
  tsl_vat_cloth: Vat3Config;
  tsl_compute_sparks: TslParticleComputeConfig;
}

export interface TslPresetBindOptionsMap {
  tsl_cel_toon: TslCelToonBindOptions;
  tsl_outline: TslOutlineBindOptions;
  tsl_vat_cloth: TslVatBindOptions;
  tsl_compute_sparks: TslParticleBindOptions;
}

export interface TslPresetUniformsMap {
  tsl_cel_toon: TslCelToonRuntimeUniforms;
  tsl_outline: TslOutlineRuntimeUniforms;
  tsl_vat_cloth: TslVatRuntimeUniforms;
  tsl_compute_sparks: TslParticleRuntimeUniforms;
}

export interface TslPresetBuilder<K extends TslShaderPresetId = TslShaderPresetId> {
  id: K;
  label: string;
  defaultConfig: TslPresetConfigMap[K];
  createDescriptor: (cfg?: Partial<TslPresetConfigMap[K]>) => TslNodeGraphDescriptor;
  emitWgsl: (cfg?: Partial<TslPresetConfigMap[K]>) => string;
  tryBind: (
    tslModule: TslRuntimeLike | null | undefined,
    cfg?: Partial<TslPresetConfigMap[K]>,
    options?: TslPresetBindOptionsMap[K],
  ) => TslRuntimeBindResult<TslPresetUniformsMap[K]>;
}

export type TslPresetRegistry = {
  [K in TslShaderPresetId]: TslPresetBuilder<K>;
};

/**
 * Canonical preset builder registry keyed by `TslShaderPresetId` from `../v3/types`.
 * Compile-time checked to stay 1-to-1 with Phase 0 contracts.
 */
export const TSL_PRESET_BUILDERS: TslPresetRegistry = {
  tsl_cel_toon: {
    id: 'tsl_cel_toon',
    label: '3-Band Nearest Cel Toon + ILM + Fresnel Rim',
    defaultConfig: DEFAULT_TSL_CEL_TOON_CONFIG,
    createDescriptor: createTslCelToonDescriptor,
    emitWgsl: emitTslCelToonWgsl,
    tryBind: tryBindThreeTslCelMaterial,
  },
  tsl_outline: {
    id: 'tsl_outline',
    label: 'Clip-Space W Inverted Hull & Sobel Screen Edge Outline',
    defaultConfig: DEFAULT_TSL_OUTLINE_CONFIG,
    createDescriptor: createTslOutlineDescriptor,
    emitWgsl: emitTslOutlineWgsl,
    tryBind: tryBindThreeTslOutlinePass,
  },
  tsl_vat_cloth: {
    id: 'tsl_vat_cloth',
    label: 'Houdini/Blender VAT 3.0 Half-Float EXR Cloth Decoder',
    defaultConfig: DEFAULT_VAT3_CONFIG,
    createDescriptor: createTslVatDescriptor,
    emitWgsl: emitTslVatWgsl,
    tryBind: tryBindThreeTslVatMaterial,
  },
  tsl_compute_sparks: {
    id: 'tsl_compute_sparks',
    label: 'WebGPU @workgroup_size(64) Deterministic Spark Compute',
    defaultConfig: DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG,
    createDescriptor: createTslComputeSparksSpec,
    emitWgsl: emitParticleComputeWgsl,
    tryBind: tryBindThreeTslComputeSparks,
  },
};
