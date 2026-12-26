import * as THREE from 'three';
import {DEFAULT_CEL_STYLE_PROFILE} from '../v3/types';
import {
  checkTslCapabilities,
  clampNumber,
  f32Literal,
  hexToLinearRgb,
  TslNodeDescriptor,
  TslNodeGraphDescriptor,
  TslRuntimeBindResult,
  TslRuntimeLike,
  TslWebGpuLike,
  vec3Wgsl,
} from './tslCelToon';

export type TslOutlineMode = 'inverted_hull' | 'screen_edge';

export interface TslOutlineConfig {
  thicknessPx: number;
  outlineHex: string;
  depthThreshold: number;
  normalThreshold: number;
  mode: TslOutlineMode;
  viewportWidth?: number;
  viewportHeight?: number;
  minClipW?: number;
  maxClipW?: number;
  useVertexColorThickness?: boolean;
  cameraNear?: number;
  cameraFar?: number;
}

export const DEFAULT_TSL_OUTLINE_CONFIG: TslOutlineConfig = {
  thicknessPx: DEFAULT_CEL_STYLE_PROFILE.outlineThicknessPx,
  outlineHex: DEFAULT_CEL_STYLE_PROFILE.outlineHex,
  depthThreshold: 0.018,
  normalThreshold: 0.38,
  mode: 'inverted_hull',
  viewportWidth: 1920,
  viewportHeight: 1080,
  minClipW: 0.65,
  maxClipW: 14.0,
  useVertexColorThickness: true,
  cameraNear: 0.1,
  cameraFar: 120.0,
};

type ResolvedOutlineConfig = Required<TslOutlineConfig>;

/** Normalizes and validates `TslOutlineConfig`. */
export function resolveTslOutlineConfig(
  cfg: Partial<TslOutlineConfig> = {},
): ResolvedOutlineConfig {
  const minClipW = clampNumber(cfg.minClipW ?? DEFAULT_TSL_OUTLINE_CONFIG.minClipW!, 0.05, 50);
  const maxClipW = clampNumber(
    cfg.maxClipW ?? DEFAULT_TSL_OUTLINE_CONFIG.maxClipW!,
    minClipW,
    250,
  );
  return {
    thicknessPx: clampNumber(cfg.thicknessPx ?? DEFAULT_TSL_OUTLINE_CONFIG.thicknessPx, 0, 24),
    outlineHex: cfg.outlineHex ?? DEFAULT_TSL_OUTLINE_CONFIG.outlineHex,
    depthThreshold: clampNumber(
      cfg.depthThreshold ?? DEFAULT_TSL_OUTLINE_CONFIG.depthThreshold,
      0.0001,
      1.0,
    ),
    normalThreshold: clampNumber(
      cfg.normalThreshold ?? DEFAULT_TSL_OUTLINE_CONFIG.normalThreshold,
      0.01,
      4.0,
    ),
    mode: cfg.mode ?? DEFAULT_TSL_OUTLINE_CONFIG.mode,
    viewportWidth: clampNumber(
      cfg.viewportWidth ?? DEFAULT_TSL_OUTLINE_CONFIG.viewportWidth!,
      64,
      8192,
    ),
    viewportHeight: clampNumber(
      cfg.viewportHeight ?? DEFAULT_TSL_OUTLINE_CONFIG.viewportHeight!,
      64,
      8192,
    ),
    minClipW,
    maxClipW,
    useVertexColorThickness:
      cfg.useVertexColorThickness ?? DEFAULT_TSL_OUTLINE_CONFIG.useVertexColorThickness!,
    cameraNear: clampNumber(cfg.cameraNear ?? DEFAULT_TSL_OUTLINE_CONFIG.cameraNear!, 0.01, 10),
    cameraFar: clampNumber(cfg.cameraFar ?? DEFAULT_TSL_OUTLINE_CONFIG.cameraFar!, 5, 2000),
  };
}

/**
 * Builds a Three.js r170+ TSL Node Graph Descriptor for either:
 * - `'inverted_hull'`: clip-space `w` screen-constant back-face hull extrusion (`vertexNode`)
 * - `'screen_edge'`: full-screen 3x3 Sobel depth + view-normal edge composite (`RenderPipelinePass`)
 */
export function createTslOutlineDescriptor(
  cfg: Partial<TslOutlineConfig> = {},
): TslNodeGraphDescriptor {
  const c = resolveTslOutlineConfig(cfg);
  const outlineRgb = hexToLinearRgb(c.outlineHex);

  if (c.mode === 'inverted_hull') {
    const nodes: TslNodeDescriptor[] = [
      {
        id: 'clip_pos',
        op: 'mul',
        tslApi: 'modelViewProjection.mul(vec4(positionLocal, 1.0))',
        wgslType: 'vec4<f32>',
        inputs: ['positionLocal'],
      },
      {
        id: 'clip_normal_xy',
        op: 'swizzle',
        tslApi: 'cameraProjectionMatrix.mul(vec4(normalView, 0.0)).xy',
        wgslType: 'vec2<f32>',
        inputs: ['normalView'],
      },
      {
        id: 'safe_clip_normal_xy',
        op: 'normalize',
        tslApi: 'normalize(clip_normal_xy.add(vec2(1e-5, 0.0)))',
        wgslType: 'vec2<f32>',
        inputs: ['clip_normal_xy'],
      },
      {
        id: 'effective_w',
        op: 'clamp',
        tslApi: 'clamp(clip_pos.w, uMinClipW, uMaxClipW)',
        wgslType: 'f32',
        inputs: ['clip_pos', 'uMinClipW', 'uMaxClipW'],
        comment: 'Locks screen-space line weight across close-ups and wide shots',
      },
      {
        id: 'ndc_extrude',
        op: 'mul',
        tslApi: 'safe_clip_normal_xy.mul(uThicknessPx.mul(2.0).div(uViewportSize)).mul(effective_w)',
        wgslType: 'vec2<f32>',
        inputs: ['safe_clip_normal_xy', 'uThicknessPx', 'uViewportSize', 'effective_w'],
      },
      {
        id: 'hull_vertex_out',
        op: 'vec4',
        tslApi: 'vec4(clip_pos.xy.add(ndc_extrude), clip_pos.z, clip_pos.w)',
        wgslType: 'vec4<f32>',
        inputs: ['clip_pos', 'ndc_extrude'],
      },
      {
        id: 'hull_color_out',
        op: 'color',
        tslApi: 'uOutlineColor',
        wgslType: 'vec3<f32>',
        inputs: ['uOutlineColor'],
      },
    ];

    return {
      presetId: 'tsl_outline',
      version: 'r170+',
      targetMaterial: 'MeshBasicNodeMaterial',
      entryPoints: {
        vertexNode: 'hull_vertex_out',
        colorNode: 'hull_color_out',
      },
      uniforms: [
        {name: 'uOutlineColor', tslType: 'color', wgslType: 'vec3<f32>', defaultValue: outlineRgb},
        {name: 'uThicknessPx', tslType: 'float', wgslType: 'f32', defaultValue: c.thicknessPx},
        {
          name: 'uViewportSize',
          tslType: 'vec2',
          wgslType: 'vec2<f32>',
          defaultValue: [c.viewportWidth, c.viewportHeight],
        },
        {name: 'uMinClipW', tslType: 'float', wgslType: 'f32', defaultValue: c.minClipW},
        {name: 'uMaxClipW', tslType: 'float', wgslType: 'f32', defaultValue: c.maxClipW},
      ],
      attributes: [
        {name: 'position', tslApi: 'positionLocal', wgslType: 'vec3<f32>', location: 0},
        {name: 'normal', tslApi: 'normalLocal', wgslType: 'vec3<f32>', location: 1},
        {name: 'color', tslApi: 'attribute("color")', wgslType: 'vec4<f32>', location: 2},
      ],
      textures: [],
      storageBuffers: [],
      nodes,
      notes: [
        'Render with side: THREE.BackSide and depthWrite: true.',
        'vertexNode writes clip-space position directly with w-compensated screen-constant thickness.',
      ],
    };
  }

  return {
    presetId: 'tsl_outline',
    version: 'r170+',
    targetMaterial: 'RenderPipelinePass',
    entryPoints: {
      outputNode: 'screen_edge_composite',
    },
    uniforms: [
      {name: 'uOutlineColor', tslType: 'color', wgslType: 'vec3<f32>', defaultValue: outlineRgb},
      {name: 'uThicknessPx', tslType: 'float', wgslType: 'f32', defaultValue: c.thicknessPx},
      {
        name: 'uViewportSize',
        tslType: 'vec2',
        wgslType: 'vec2<f32>',
        defaultValue: [c.viewportWidth, c.viewportHeight],
      },
      {name: 'uDepthThreshold', tslType: 'float', wgslType: 'f32', defaultValue: c.depthThreshold},
      {name: 'uNormalThreshold', tslType: 'float', wgslType: 'f32', defaultValue: c.normalThreshold},
    ],
    attributes: [{name: 'screenUV', tslApi: 'screenUV', wgslType: 'vec2<f32>', location: 0}],
    textures: [
      {
        name: 'sceneColorTex',
        filter: 'LinearFilter',
        generateMipmaps: false,
        colorSpace: 'SRGBColorSpace',
        channel: 0,
        formatNote: 'scenePass.getTextureNode("output")',
      },
      {
        name: 'depthTex',
        filter: 'NearestFilter',
        generateMipmaps: false,
        colorSpace: 'NoColorSpace',
        channel: 0,
        formatNote: 'scenePass.getTextureNode("depth")',
      },
      {
        name: 'normalViewTex',
        filter: 'NearestFilter',
        generateMipmaps: false,
        colorSpace: 'NoColorSpace',
        channel: 0,
        formatNote: 'scenePass MRT normalView attachment',
      },
    ],
    storageBuffers: [],
    nodes: [
      {
        id: 'sobel_depth_mag',
        op: 'Fn',
        tslApi: 'Fn(([uvNode]) => sobel3x3Depth(depthTex, uvNode, texelStep))',
        wgslType: 'f32',
        inputs: ['depthTex', 'screenUV', 'uThicknessPx', 'uViewportSize'],
      },
      {
        id: 'sobel_normal_mag',
        op: 'Fn',
        tslApi: 'Fn(([uvNode]) => sobel3x3Normal(normalViewTex, uvNode, texelStep))',
        wgslType: 'f32',
        inputs: ['normalViewTex', 'screenUV', 'uThicknessPx', 'uViewportSize'],
      },
      {
        id: 'edge_mask',
        op: 'max',
        tslApi: 'max(step(uDepthThreshold, sobel_depth_mag), step(uNormalThreshold, sobel_normal_mag))',
        wgslType: 'f32',
        inputs: ['sobel_depth_mag', 'sobel_normal_mag', 'uDepthThreshold', 'uNormalThreshold'],
      },
      {
        id: 'screen_edge_composite',
        op: 'mix',
        tslApi: 'mix(sceneColorTex.sample(screenUV), uOutlineColor, clamp(edge_mask, 0.0, 1.0))',
        wgslType: 'vec4<f32>',
        inputs: ['sceneColorTex', 'uOutlineColor', 'edge_mask'],
      },
    ],
    notes: [
      'Requires pass(scene, camera) with mrt({ output, normalView }) on RenderPipeline.',
      'Runs 3x3 Sobel kernels over both linearized depth and view-space normals.',
    ],
  };
}

/**
 * Emits a valid WGSL shader module for either clip-space `w` screen-constant
 * `'inverted_hull'` extrusion or 3x3 Sobel depth/normal `'screen_edge'` detection.
 */
export function emitTslOutlineWgsl(cfg: Partial<TslOutlineConfig> = {}): string {
  const c = resolveTslOutlineConfig(cfg);
  const outlineRgb = hexToLinearRgb(c.outlineHex);

  if (c.mode === 'inverted_hull') {
    return `// ============================================================================
// AuraCinema3D — TSL Outline Pass (WGSL: Inverted Hull Mode)
// Preset: tsl_outline | Thickness: ${f32Literal(c.thicknessPx)} px | Color: ${c.outlineHex}
// ============================================================================

struct OutlineHullUniforms {
  mvp: mat4x4<f32>,
  mv: mat4x4<f32>,
  proj: mat4x4<f32>,
  outline_color: vec3<f32>,
  thickness_px: f32,
  viewport_size: vec2<f32>,
  min_clip_w: f32,
  max_clip_w: f32,
  use_vertex_weight: f32,
  _pad0: f32,
  _pad1: f32,
  _pad2: f32,
};

struct HullVertexIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color_weight: vec4<f32>,
};

struct HullVertexOut {
  @builtin(position) clip_pos: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u_hull: OutlineHullUniforms;

@vertex
fn vs_inverted_hull(in: HullVertexIn) -> HullVertexOut {
  var out: HullVertexOut;
  let clip_pos = u_hull.mvp * vec4<f32>(in.position, 1.0);

  // Project normal into clip XY space so extrusion thickness stays pixel-constant
  let view_normal = normalize((u_hull.mv * vec4<f32>(in.normal, 0.0)).xyz + vec3<f32>(0.0, 0.0, 0.0001));
  let clip_normal_xy = (u_hull.proj * vec4<f32>(view_normal, 0.0)).xy;
  let norm_len = length(clip_normal_xy);
  let dir_xy = select(vec2<f32>(0.0, 1.0), clip_normal_xy / norm_len, norm_len > 1e-5);

  let effective_w = clamp(clip_pos.w, u_hull.min_clip_w, u_hull.max_clip_w);
  let vert_weight = select(1.0, clamp(in.color_weight.a, 0.1, 2.0), u_hull.use_vertex_weight > 0.5);
  let safe_viewport = max(u_hull.viewport_size, vec2<f32>(1.0, 1.0));
  let ndc_offset = dir_xy * (u_hull.thickness_px * vert_weight * 2.0 / safe_viewport) * effective_w;

  out.clip_pos = vec4<f32>(clip_pos.xy + ndc_offset, clip_pos.z, clip_pos.w);
  return out;
}

@fragment
fn fs_inverted_hull(_in: HullVertexOut) -> @location(0) vec4<f32> {
  // Default outline color hint: ${vec3Wgsl(outlineRgb)}
  return vec4<f32>(u_hull.outline_color, 1.0);
}
`;
  }

  return `// ============================================================================
// AuraCinema3D — TSL Outline Pass (WGSL: Sobel Screen-Edge Mode)
// Preset: tsl_outline | Thickness: ${f32Literal(c.thicknessPx)} px | Color: ${c.outlineHex}
// ============================================================================

struct OutlineEdgeUniforms {
  outline_color: vec3<f32>,
  thickness_px: f32,
  viewport_size: vec2<f32>,
  depth_threshold: f32,
  normal_threshold: f32,
  camera_near: f32,
  camera_far: f32,
  _pad0: f32,
  _pad1: f32,
};

struct EdgeVertexOut {
  @builtin(position) clip_pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@group(0) @binding(0) var<uniform> u_edge: OutlineEdgeUniforms;
@group(0) @binding(1) var scene_color_tex: texture_2d<f32>;
@group(0) @binding(2) var scene_sampler: sampler;
@group(0) @binding(3) var depth_tex: texture_2d<f32>;
@group(0) @binding(4) var normal_view_tex: texture_2d<f32>;
@group(0) @binding(5) var nearest_sampler: sampler;

fn linearize_depth(raw_z: f32) -> f32 {
  let z_ndc = raw_z * 2.0 - 1.0;
  let denom = max(u_edge.camera_far + u_edge.camera_near - z_ndc * (u_edge.camera_far - u_edge.camera_near), 1e-4);
  return (2.0 * u_edge.camera_near * u_edge.camera_far) / denom;
}

fn sample_linear_depth(uv_coord: vec2<f32>) -> f32 {
  let raw_d = textureSampleLevel(depth_tex, nearest_sampler, clamp(uv_coord, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).r;
  return linearize_depth(raw_d) / max(u_edge.camera_far, 1.0);
}

fn sample_view_normal(uv_coord: vec2<f32>) -> vec3<f32> {
  return textureSampleLevel(normal_view_tex, nearest_sampler, clamp(uv_coord, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).xyz;
}

@fragment
fn fs_screen_edge(in: EdgeVertexOut) -> @location(0) vec4<f32> {
  let base = textureSample(scene_color_tex, scene_sampler, in.uv);
  let texel = (max(u_edge.thickness_px, 0.5) * 0.5) / max(u_edge.viewport_size, vec2<f32>(1.0, 1.0));

  let d00 = sample_linear_depth(in.uv + vec2<f32>(-texel.x, -texel.y));
  let d10 = sample_linear_depth(in.uv + vec2<f32>(0.0, -texel.y));
  let d20 = sample_linear_depth(in.uv + vec2<f32>(texel.x, -texel.y));
  let d01 = sample_linear_depth(in.uv + vec2<f32>(-texel.x, 0.0));
  let d21 = sample_linear_depth(in.uv + vec2<f32>(texel.x, 0.0));
  let d02 = sample_linear_depth(in.uv + vec2<f32>(-texel.x, texel.y));
  let d12 = sample_linear_depth(in.uv + vec2<f32>(0.0, texel.y));
  let d22 = sample_linear_depth(in.uv + vec2<f32>(texel.x, texel.y));

  let gx_d = -d00 - 2.0 * d01 - d02 + d20 + 2.0 * d21 + d22;
  let gy_d = -d00 - 2.0 * d10 - d20 + d02 + 2.0 * d12 + d22;
  let depth_grad = sqrt(gx_d * gx_d + gy_d * gy_d);

  let n00 = sample_view_normal(in.uv + vec2<f32>(-texel.x, -texel.y));
  let n10 = sample_view_normal(in.uv + vec2<f32>(0.0, -texel.y));
  let n20 = sample_view_normal(in.uv + vec2<f32>(texel.x, -texel.y));
  let n01 = sample_view_normal(in.uv + vec2<f32>(-texel.x, 0.0));
  let n21 = sample_view_normal(in.uv + vec2<f32>(texel.x, 0.0));
  let n02 = sample_view_normal(in.uv + vec2<f32>(-texel.x, texel.y));
  let n12 = sample_view_normal(in.uv + vec2<f32>(0.0, texel.y));
  let n22 = sample_view_normal(in.uv + vec2<f32>(texel.x, texel.y));

  let gx_n = -n00 - 2.0 * n01 - n02 + n20 + 2.0 * n21 + n22;
  let gy_n = -n00 - 2.0 * n10 - n20 + n02 + 2.0 * n12 + n22;
  let normal_grad = sqrt(dot(gx_n, gx_n) + dot(gy_n, gy_n));

  let depth_edge = step(u_edge.depth_threshold, depth_grad);
  let normal_edge = step(u_edge.normal_threshold, normal_grad);
  let edge_mask = clamp(max(depth_edge, normal_edge), 0.0, 1.0);

  // Default outline color hint: ${vec3Wgsl(outlineRgb)}, depth=${f32Literal(c.depthThreshold)}, normal=${f32Literal(c.normalThreshold)}
  let out_rgb = mix(base.rgb, u_edge.outline_color, edge_mask);
  return vec4<f32>(out_rgb, base.a);
}
`;
}

// ============================================================================
// Optional Runtime Binder for Dynamic `three/tsl` + `three/webgpu`
// ============================================================================

export interface TslOutlineBindOptions {
  webgpuModule?: TslWebGpuLike | null;
  sceneColorNode?: unknown;
  depthTextureNode?: unknown;
  normalTextureNode?: unknown;
}

export interface TslOutlineRuntimeUniforms {
  outlineColor: unknown;
  thicknessPx: unknown;
  viewportSize: unknown;
  depthThreshold: unknown;
  normalThreshold: unknown;
}

const OUTLINE_REQUIRED_TSL = [
  'Fn',
  'uniform',
  'color',
  'vec2',
  'vec4',
  'clamp',
  'step',
  'max',
  'mix',
  'normalize',
  'length',
];

/**
 * Attempts to bind a live Three.js r170+ TSL Outline material (`inverted_hull`)
 * or post-processing composite node (`screen_edge`) from a dynamically imported `three/tsl`.
 */
export function tryBindThreeTslOutlinePass(
  tslModule: TslRuntimeLike | null | undefined,
  cfg: Partial<TslOutlineConfig> = {},
  options: TslOutlineBindOptions = {},
): TslRuntimeBindResult<TslOutlineRuntimeUniforms> {
  const resolved = resolveTslOutlineConfig(cfg);
  const descriptor = createTslOutlineDescriptor(resolved);
  const wgsl = emitTslOutlineWgsl(resolved);

  const cap = checkTslCapabilities(tslModule, OUTLINE_REQUIRED_TSL);
  if (!cap.ok || !tslModule) {
    return {
      bound: false,
      presetId: 'tsl_outline',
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
    vec2,
    vec4,
    float: tslFloat,
    clamp,
    step,
    max,
    mix,
    normalize,
    sqrt,
    dot,
    positionLocal,
    normalView,
    modelViewProjection,
    cameraProjectionMatrix,
    screenUV,
  } = tslModule;

  const uOutlineColor = uniform(new THREE.Color(resolved.outlineHex));
  const uThicknessPx = uniform(resolved.thicknessPx);
  const uViewportSize = uniform(new THREE.Vector2(resolved.viewportWidth, resolved.viewportHeight));
  const uDepthThreshold = uniform(resolved.depthThreshold);
  const uNormalThreshold = uniform(resolved.normalThreshold);

  const uniforms: TslOutlineRuntimeUniforms = {
    outlineColor: uOutlineColor,
    thicknessPx: uThicknessPx,
    viewportSize: uViewportSize,
    depthThreshold: uDepthThreshold,
    normalThreshold: uNormalThreshold,
  };

  if (resolved.mode === 'inverted_hull') {
    const canBuildHull = Boolean(modelViewProjection && cameraProjectionMatrix && positionLocal && normalView);
    if (!canBuildHull) {
      return {
        bound: false,
        presetId: 'tsl_outline',
        reason: 'TSL runtime lacks modelViewProjection/cameraProjectionMatrix/positionLocal/normalView.',
        material: null,
        computeNode: null,
        outputNode: null,
        uniforms: null,
        descriptor,
        wgsl,
      };
    }

    const hullVertexNode = Fn(() => {
      const clipPos = modelViewProjection.mul(vec4(positionLocal, 1.0));
      const clipNormal = cameraProjectionMatrix.mul(vec4(normalView, 0.0)).xy;
      const safeDir = normalize(clipNormal.add(vec2(1e-5, 0.0)));
      const effectiveW = clamp(clipPos.w, tslFloat(resolved.minClipW), tslFloat(resolved.maxClipW));
      const ndcOffset = safeDir.mul(uThicknessPx.mul(2.0).div(uViewportSize)).mul(effectiveW);
      return vec4(clipPos.xy.add(ndcOffset), clipPos.z, clipPos.w);
    })();

    const hullColorNode = color(new THREE.Color(resolved.outlineHex));
    const NodeMatCtor = options.webgpuModule?.MeshBasicNodeMaterial;
    let material: unknown = null;
    if (typeof NodeMatCtor === 'function') {
      const mat = new NodeMatCtor({side: THREE.BackSide});
      mat.vertexNode = hullVertexNode;
      mat.colorNode = hullColorNode;
      material = mat;
    }

    return {
      bound: true,
      presetId: 'tsl_outline',
      reason: material
        ? 'Bound inverted-hull outline vertexNode onto BackSide MeshBasicNodeMaterial.'
        : 'Bound inverted-hull vertexNode (pass webgpuModule to instantiate MeshBasicNodeMaterial).',
      material,
      computeNode: null,
      outputNode: hullVertexNode,
      uniforms,
      descriptor,
      wgsl,
    };
  }

  // Screen-edge Sobel mode
  if (!options.sceneColorNode || !options.depthTextureNode || !options.normalTextureNode || !screenUV) {
    return {
      bound: false,
      presetId: 'tsl_outline',
      reason: 'screen_edge mode requires sceneColorNode, depthTextureNode, and normalTextureNode in options.',
      material: null,
      computeNode: null,
      outputNode: null,
      uniforms: null,
      descriptor,
      wgsl,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sampleAt = (texNode: any, uvNode: unknown) =>
    typeof texNode.sample === 'function' ? texNode.sample(uvNode) : texNode;

  const screenEdgeNode = Fn(() => {
    const texel = uThicknessPx.mul(0.5).div(uViewportSize);
    const offsets: Array<[number, number]> = [
      [-1, -1],
      [0, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
    ];
    const dSamples = offsets.map(([ox, oy]) =>
      sampleAt(options.depthTextureNode, screenUV.add(vec2(texel.x.mul(ox), texel.y.mul(oy)))).r,
    );
    const nSamples = offsets.map(([ox, oy]) =>
      sampleAt(options.normalTextureNode, screenUV.add(vec2(texel.x.mul(ox), texel.y.mul(oy)))).xyz,
    );

    const gxD = dSamples[2].add(dSamples[4].mul(2)).add(dSamples[7]).sub(dSamples[0]).sub(dSamples[3].mul(2)).sub(dSamples[5]);
    const gyD = dSamples[5].add(dSamples[6].mul(2)).add(dSamples[7]).sub(dSamples[0]).sub(dSamples[1].mul(2)).sub(dSamples[2]);
    const depthMag = sqrt(gxD.mul(gxD).add(gyD.mul(gyD)));

    const gxN = nSamples[2].add(nSamples[4].mul(2)).add(nSamples[7]).sub(nSamples[0]).sub(nSamples[3].mul(2)).sub(nSamples[5]);
    const gyN = nSamples[5].add(nSamples[6].mul(2)).add(nSamples[7]).sub(nSamples[0]).sub(nSamples[1].mul(2)).sub(nSamples[2]);
    const normalMag = sqrt(dot(gxN, gxN).add(dot(gyN, gyN)));

    const edge = clamp(
      max(step(uDepthThreshold, depthMag), step(uNormalThreshold, normalMag)),
      0.0,
      1.0,
    );
    const baseCol = sampleAt(options.sceneColorNode, screenUV);
    return vec4(mix(baseCol.rgb, uOutlineColor, edge), baseCol.a);
  })();

  return {
    bound: true,
    presetId: 'tsl_outline',
    reason: 'Bound 3x3 Sobel depth/normal screen_edge composite node.',
    material: null,
    computeNode: null,
    outputNode: screenEdgeNode,
    uniforms,
    descriptor,
    wgsl,
  };
}
